// Novice bot (M5d): plays only with what lessons 1 and 2 teach and spends by fixed, simple rules. It reads what the
// player sees (map, MissionView, zones, walls, HUD counters), never internal sim state.
// Lesson 1: regiments on buildings (garrison, machine guns, snipers), hold / seek & destroy, upgrade, wall ring around
// the core, gate on the side away from the zombies, safe zone over buildings. Lesson 2: one repurposed building,
// conscription slider, countdown.
import type {
  Command,
  CommandInput,
  EconomyBuildingKind,
  RegimentTypeId,
  ResourceId,
} from '../../core/commands';
import { TICK_RATE } from '../../core/loop';
import { DISTRICTS, KEY_SITES, TERRAIN } from '../../core/types/map';
import type { MissionView } from '../../core/types/mission';
import type { RegimentView } from '../../core/types/regiments';
import { ZONES } from '../../data/agents/civilians';
import { STRUCTURES } from '../../data/buildings/defense';
import { ECONOMY_BUILDINGS, PHASES, STRUCTURE_MATERIAL } from '../../data/economy/economy';
import { REGIMENTS } from '../../data/regiments';
import type { Bot, BotView } from './harness';

/** Fixed rules of the novice. Shares refer to the resources at the moment of building. */
const RULES = {
  /** Conscription slider as lesson 2 shows it (workers / conscripts / helpers in %). */
  assignment: { workers: 30, conscripts: 20, helpers: 10 },
  /** Repurposing: the first kind the nearest suitable building allows (lesson 2: one building). */
  repurpose: ['scrapyard', 'market', 'generator'] as EconomyBuildingKind[],
  /** Ring: at most this share of money and material, half side from min to max (m). */
  ringMoneyShare: 0.6,
  ringMaterialShare: 0.75,
  ringMinM: 24,
  ringMaxM: 160,
  /** Safe zone: this far inside the wall (m). */
  zoneInsetM: 6,
  /** The HQ stays at least this far inside the ring; ring centres are tried on this grid. */
  coreMarginM: 12,
  /** Without a ring the posts stand this far round the HQ. */
  noRingPostM: 50,
  /** Without a ring the safe zone still covers this half side round the core. */
  noRingZoneM: 50,
  /** Further safe zones while the capacity is short of the goal: half side, search range round the HQ, cap. */
  extraZoneM: 40,
  extraZoneRangeM: 240,
  maxZones: 12,
  /** If the walled zone cannot hold the goal, open zones until they hold this many places per person to save. */
  zoneReserve: 2,
  centreStepM: 8,
  /** Purchase cycle: garrison, machine guns, garrison, snipers ... */
  buyOrder: ['garrison', 'machineGuns', 'garrison', 'snipers', 'machineGuns', 'garrison'] as RegimentTypeId[],
  /** Seconds between spending rounds. */
  spendEveryS: 5,
  /** Upgrade every regiment to this level before buying the next. */
  minLevel: 2,
  /** Lesson 1 (classic start): trigger the outbreak once everything is placed, not before this second. */
  triggerAfterS: 45,
} as const;

export type NoviceStrategy = 'core' | 'edge';

/** What the player knows from lesson and briefing texts. */
export interface NoviceOptions {
  /** Key site the outbreak comes from (lesson 1 marks it, a briefing may name it), or null. */
  sourceSite: string | null;
  /** People the safe zones must hold (lesson goal); 0 = one zone round the core. */
  shelterGoal?: number;
  /** Or the evacuation share from the briefing, times the population in the population window. */
  shelterShare?: number;
  strategy?: NoviceStrategy;
}

type Square = [number, number, number, number, number, number, number, number];

interface Building {
  id: number;
  x: number;
  y: number;
  floors: number;
}

/**
 * strategy 'core' follows the tutorial (ring around the HQ, regiments around it). 'edge' is the deliberate mistake
 * for the control test: same ring and zones, but every regiment on the western edge of the map.
 */
export class NoviceBot implements Bot {
  private hq: { x: number; y: number } | null = null;
  private pz: { x: number; y: number } | null = null;
  private buildings: Building[] = [];
  private ring = 0;
  private ringTries = 0;
  private stage = 0;
  private bought = 0;
  private used = new Set<number>();
  private triggered = false;
  private outbreakSeen = false;
  /** Eradication among the objectives: garrisons hunt once zombies are about (lesson 1: seek & destroy). */
  private hunt = false;
  private huntSet = false;
  /** The source site (marked in lesson 1, named in the briefing): the first garrison holds it. */
  private pzSite: Building | null = null;
  private pzHeld = false;

  /** Summed-area table of building cells ((n + 1)^2). */
  private builtSum = new Int32Array(0);
  private centre = { x: 0, y: 0 };
  private mapW = 0;
  private readonly strategy: NoviceStrategy;
  private goal = 0;

  constructor(private readonly opts: NoviceOptions) {
    this.strategy = opts.strategy ?? 'core';
  }

  decide(v: BotView): CommandInput[] {
    const out: CommandInput[] = [];
    const m = v.mission;
    if (!this.hq) this.init(v, out);
    const s = v.tick / TICK_RATE;
    if (this.stage < 3) this.fortify(v, out);
    if (this.stage >= 3) this.moreZones(v, out);
    if (this.stage >= 3 && Math.floor(s) % RULES.spendEveryS === 0) this.spend(v, out);
    if (
      m.classicStart &&
      m.phase === 'farm' &&
      !this.triggered &&
      this.stage >= 3 &&
      s >= RULES.triggerAfterS
    ) {
      this.triggered = true;
      out.push(cmd('TriggerOutbreak', {}));
    }
    // Lesson 1: seek & destroy hunts, hold stays inside. If all infected must die, garrisons hunt once zombies are about.
    if (!this.outbreakSeen && m.phase !== 'farm') {
      this.outbreakSeen = true;
      this.hunt = m.objectives.some((o) => o.kind === 'eradication');
    }
    // A breached zone (marked on the map) is set again: the people nearby come back in.
    for (const z of v.world.zones())
      if (z.kind === 'safeZone' && z.breached) {
        out.push(cmd('RemoveZone', { id: z.id }));
        const [x0, y0, x1, y1] = z.shape as [number, number, number, number];
        out.push(cmd('PlaceSafeZone', { x0, y0, x1, y1 }));
      }
    if (this.hunt && !this.huntSet) {
      this.huntSet = true;
      for (const r of m.regiments)
        if (r.type === 'garrison' && r.mode === 'hold' && r.post.buildingId !== this.pzSite?.id)
          out.push(cmd('SetRegimentMode', { regimentId: r.id, mode: 'seekDestroy' }));
    }
    return out;
  }

  private init(v: BotView, out: CommandInput[]): void {
    const map = v.world.map;
    this.mapW = v.world.widthM;
    const B = map.buildings;
    const cm = map.cellSizeM;
    for (let b = 0; b < B.count; b++)
      this.buildings.push({
        id: b,
        x: ((B.x[b] as number) + (B.w[b] as number) / 2) * cm,
        y: ((B.y[b] as number) + (B.h[b] as number) / 2) * cm,
        floors: B.floors[b] as number,
      });
    const hq = v.mission.buildings.find((b) => b.kind === 'hq');
    const hb = hq ? this.buildings[hq.buildingId] : undefined;
    this.hq = hb ? { x: hb.x, y: hb.y } : { x: v.world.widthM / 2, y: v.world.heightM / 2 };
    // Lesson 1 marks the patient zero site, the briefing names it otherwise.
    const site = this.opts.sourceSite ? KEY_SITES.indexOf(this.opts.sourceSite as never) : -1;
    if (site >= 0) {
      const p = this.buildings.find((b) => B.keySite[b.id] === site);
      if (p) {
        this.pz = { x: p.x, y: p.y };
        this.pzSite = p;
      }
    }
    out.push(cmd('AssignWorkers', RULES.assignment));
    // One repurposed building near the HQ.
    for (const kind of RULES.repurpose) {
      const ok = ECONOMY_BUILDINGS[kind].fromDistricts.map((d) => DISTRICTS.indexOf(d));
      const taken = new Set(v.mission.buildings.map((b) => b.buildingId));
      const near = this.nearest(this.hq, (b) => ok.includes(B.district[b.id] as number) && !taken.has(b.id));
      if (near) {
        out.push(cmd('RepurposeBuilding', { buildingId: near.id, kind }));
        break;
      }
    }
    const n = map.widthCells;
    this.builtSum = new Int32Array((n + 1) * (n + 1));
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        this.builtSum[(y + 1) * (n + 1) + x + 1] =
          (map.terrain[y * n + x] === TERRAIN.building ? 1 : 0) +
          (this.builtSum[y * (n + 1) + x + 1] as number) +
          (this.builtSum[(y + 1) * (n + 1) + x] as number) -
          (this.builtSum[y * (n + 1) + x] as number);
    this.goal =
      this.opts.shelterGoal ?? Math.ceil((this.opts.shelterShare ?? 0) * v.mission.population.total);
    this.ring = this.pickRing(v);
  }

  /**
   * Ring around the core (the HQ stays at least coreMarginM inside): the smallest ring whose safe zone holds the
   * shelter goal (the lesson shows "capacity now / needed"), placed where it holds most; if no affordable ring
   * reaches the goal, the affordable ring with the most capacity. Sets this.centre; returns the half side (0 = none).
   */
  private pickRing(v: BotView): number {
    const m = v.mission;
    const money = m.resources.money.amount * RULES.ringMoneyShare;
    const material = m.resources.material.amount * RULES.ringMaterialShare;
    const hq = this.hq as { x: number; y: number };
    const goal = this.goal;
    let best = 0;
    let bestCap = -1;
    let bestC = hq;
    for (let r = RULES.ringMinM; r <= RULES.ringMaxM; r += 4) {
      const span = r - RULES.coreMarginM;
      for (let dy = -span; dy <= span; dy += RULES.centreStepM) {
        for (let dx = -span; dx <= span; dx += RULES.centreStepM) {
          const c = { x: hq.x + dx, y: hq.y + dy };
          const len = this.wallLength(v, c, r);
          const cost = STRUCTURES.wall.cost * len + STRUCTURES.gate.cost;
          const mat = STRUCTURE_MATERIAL.wall * len + STRUCTURE_MATERIAL.gate;
          if (cost > money || mat > material) continue;
          const cap = this.zoneCapacity(v, c, r - RULES.zoneInsetM);
          const reached = goal > 0 && cap >= goal;
          const bestReached = goal > 0 && bestCap >= goal;
          if (bestReached && !reached) continue;
          if (cap > bestCap || (reached && !bestReached)) {
            best = r;
            bestCap = cap;
            bestC = c;
          }
        }
      }
      if (goal > 0 && bestCap >= goal) break;
    }
    this.centre = bestC;
    return best;
  }

  /**
   * Safe zones cost nothing: if the walled zone cannot hold the goal, one more zone per second over the best built-up
   * spot near the core that no zone covers yet (lesson 1: capacity comes from the buildings), up to zoneReserve x goal.
   */
  private moreZones(v: BotView, out: CommandInput[]): void {
    const goal = this.goal;
    if (goal <= 0) return;
    const zones = v.world.zones().filter((z) => z.kind === 'safeZone');
    if (zones.length === 0 || zones.length >= RULES.maxZones) return;
    // The zone behind the wall holds the goal: done. Otherwise spread zones until they hold zoneReserve x the goal.
    const first = zones[0] as (typeof zones)[number];
    if (this.ring > 0 && first.capacity >= goal) return;
    let cap = 0;
    for (const z of zones) cap += z.capacity;
    if (cap >= goal * RULES.zoneReserve) return;
    const hq = this.hq as { x: number; y: number };
    const r = RULES.extraZoneM;
    const free = (x0: number, y0: number, x1: number, y1: number): boolean =>
      zones.every((z) => {
        const [a, b, c, d] = z.shape as [number, number, number, number];
        return x1 <= a || x0 >= c || y1 <= b || y0 >= d;
      });
    let best: Square | null = null;
    let bestCap = 0;
    const R = RULES.extraZoneRangeM;
    for (let dy = -R; dy <= R; dy += RULES.centreStepM)
      for (let dx = -R; dx <= R; dx += RULES.centreStepM) {
        const c = { x: hq.x + dx, y: hq.y + dy };
        const p = this.square(c, r);
        if (!free(p[0] as number, p[1] as number, p[4] as number, p[5] as number)) continue;
        const k = this.zoneCapacity(v, c, r);
        if (k > bestCap) {
          bestCap = k;
          best = p;
        }
      }
    if (best) out.push(cmd('PlaceSafeZone', { x0: best[0], y0: best[1], x1: best[4], y1: best[5] }));
  }

  /** Centre (HQ inside, coreMarginM from the edge) where a square of half side r holds most. */
  private bestCentre(v: BotView, r: number): { x: number; y: number } {
    const hq = this.hq as { x: number; y: number };
    let best = hq;
    let bestCap = -1;
    const span = r - RULES.coreMarginM;
    for (let dy = -span; dy <= span; dy += RULES.centreStepM)
      for (let dx = -span; dx <= span; dx += RULES.centreStepM) {
        const c = { x: hq.x + dx, y: hq.y + dy };
        const cap = this.zoneCapacity(v, c, r);
        if (cap > bestCap) {
          bestCap = cap;
          best = c;
        }
      }
    return best;
  }

  /** Building area inside the square times the capacity per m² (the rule the lesson text states). */
  private zoneCapacity(v: BotView, c: { x: number; y: number }, r: number): number {
    const cm = v.world.map.cellSizeM;
    const n = v.world.map.widthCells + 1;
    const p = this.square(c, r);
    const x0 = Math.floor((p[0] as number) / cm);
    const y0 = Math.floor((p[1] as number) / cm);
    const x1 = Math.ceil((p[4] as number) / cm);
    const y1 = Math.ceil((p[5] as number) / cm);
    const S = this.builtSum;
    const cells =
      (S[y1 * n + x1] as number) -
      (S[y0 * n + x1] as number) -
      (S[y1 * n + x0] as number) +
      (S[y0 * n + x0] as number);
    return cells * cm * cm * ZONES.safeZoneCapacityPerM2;
  }

  /** Wall length the preview prices: the walkable stretches of the square. */
  private wallLength(v: BotView, c: { x: number; y: number }, r: number): number {
    const { terrain, widthCells: n, cellSizeM: cm } = v.world.map;
    let len = 0;
    const pts = this.square(c, r);
    for (let k = 0; k < 4; k++) {
      const ax = pts[2 * k] as number;
      const ay = pts[2 * k + 1] as number;
      const bx = pts[(2 * k + 2) % 8] as number;
      const by = pts[(2 * k + 3) % 8] as number;
      const steps = Math.ceil(Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) / cm);
      for (let q = 0; q < steps; q++) {
        const x = Math.floor((ax + ((bx - ax) * q) / steps) / cm);
        const y = Math.floor((ay + ((by - ay) * q) / steps) / cm);
        const t = terrain[y * n + x];
        if (t !== TERRAIN.building && t !== TERRAIN.water) len += cm;
      }
    }
    return len;
  }

  /** Square ring corners [x0, y0, x1, y0, x1, y1, x0, y1], kept off the map border. */
  private square(c: { x: number; y: number }, r: number): Square {
    const lo = 8;
    const hi = this.mapW - 8;
    const x0 = Math.max(lo, c.x - r);
    const x1 = Math.min(hi, c.x + r);
    const y0 = Math.max(lo, c.y - r);
    const y1 = Math.min(hi, c.y + r);
    return [x0, y0, x1, y0, x1, y1, x0, y1];
  }

  /** Ring, then the gate, then the safe zone, one step per second (the player sees each result). */
  private fortify(v: BotView, out: CommandInput[]): void {
    const walls = v.world.structures().filter((st) => st.kind === 'wall');
    if (this.stage === 0 && this.ring === 0) this.stage = 2;
    if (this.stage === 0) {
      if (walls.length > 0) {
        this.stage = 1;
      } else if (this.ringTries > 0 && this.ringTries < 8) {
        this.ring = Math.max(RULES.ringMinM, this.ring - 8);
      }
      if (this.stage === 0) {
        this.ringTries++;
        if (this.ringTries > 8) {
          this.ring = 0;
          this.stage = 2;
          return;
        }
        out.push(cmd('PlaceWallPerimeter', { points: this.square(this.centre, this.ring), kind: 'wall' }));
        return;
      }
    }
    if (this.stage === 1) {
      // Gate: the wall piece farthest from the zombie side (patient zero site), else the one nearest the map centre.
      const away = this.pz ?? { x: v.world.widthM / 2, y: v.world.heightM / 2 };
      const sign = this.pz ? 1 : -1;
      let best: number[] | null = null;
      let bestD = Number.NEGATIVE_INFINITY;
      for (const w of walls) {
        const x = ((w.shape[0] as number) + (w.shape[w.shape.length - 2] as number)) / 2;
        const y = ((w.shape[1] as number) + (w.shape[w.shape.length - 1] as number)) / 2;
        const d = sign * Math.sqrt((x - away.x) * (x - away.x) + (y - away.y) * (y - away.y));
        if (d > bestD) {
          bestD = d;
          best = [x, y];
        }
      }
      if (best) out.push(cmd('PlaceStructure', { kind: 'gate', points: best, rotation: 0 }));
      this.stage = 2;
      return;
    }
    if (this.stage === 2) {
      // Without a wall the zone still goes over the buildings round the core (lesson 1: capacity from buildings).
      if (this.ring === 0) this.centre = this.bestCentre(v, RULES.noRingZoneM);
      const p = this.square(this.centre, this.ring > 0 ? this.ring - RULES.zoneInsetM : RULES.noRingZoneM);
      out.push(cmd('PlaceSafeZone', { x0: p[0], y0: p[1], x1: p[4], y1: p[5] }));
      this.stage = 3;
    }
  }

  /** Spending round: replace broken regiments, buy the next one, else upgrade the weakest. One purchase per round. */
  private spend(v: BotView, out: CommandInput[]): void {
    const m = v.mission;
    for (const r of m.regiments) {
      if (r.status !== 'broken') continue;
      out.push(cmd('DisbandRegiment', { regimentId: r.id }));
      if (r.post.buildingId === this.pzSite?.id) this.pzHeld = false;
      if (r.post.buildingId >= 0) this.used.delete(r.post.buildingId);
      return;
    }
    if (this.pzSite && !this.pzHeld && this.strategy === 'core') {
      if (this.affords(m, REGIMENTS.garrison.cost[0])) {
        this.pzHeld = true;
        this.used.add(this.pzSite.id);
        out.push(
          cmd('PlaceRegiment', {
            regimentType: 'garrison',
            target: { buildingId: this.pzSite.id },
            mode: 'hold',
          }),
        );
      }
      return;
    }
    // Lesson 1 teaches upgrading: every regiment reaches minLevel before the next one is bought.
    for (const r of m.regiments) {
      if (r.level >= RULES.minLevel || r.status === 'expedition') continue;
      if (this.affords(m, REGIMENTS[r.type].cost[r.level]))
        out.push(cmd('UpgradeRegiment', { regimentId: r.id }));
      return;
    }
    const type = RULES.buyOrder[this.bought % RULES.buyOrder.length] as RegimentTypeId;
    if (this.affords(m, REGIMENTS[type].cost[0])) {
      const b = this.postFor(v, this.bought);
      if (b) {
        this.used.add(b.id);
        this.bought++;
        const mode = type === 'garrison' && this.hunt ? 'seekDestroy' : 'hold';
        out.push(cmd('PlaceRegiment', { regimentType: type, target: { buildingId: b.id }, mode }));
        return;
      }
    }
    let low: RegimentView | null = null;
    for (const r of m.regiments)
      if (r.level < 4 && r.status !== 'broken' && r.status !== 'expedition' && (!low || r.level < low.level))
        low = r;
    if (low && this.affords(m, REGIMENTS[low.type].cost[low.level]))
      out.push(cmd('UpgradeRegiment', { regimentId: low.id }));
  }

  /** Prices as the UI shows them: +25 % after the outbreak (GDD 6). */
  private affords(m: MissionView, c: Record<ResourceId, number> | undefined): boolean {
    if (!c) return false;
    const f = m.phase === 'farm' ? 1 : PHASES.postOutbreakCostFactor;
    return (
      m.resources.money.amount >= c.money * f &&
      m.resources.material.amount >= c.material * f &&
      m.resources.personnel.amount >= c.personnel * f
    );
  }

  /** Posts go round the ring: side midpoints, then corners, then nearer the HQ. 'edge': all on the west edge. */
  private postFor(v: BotView, k: number): Building | null {
    const hq = this.ring > 0 ? this.centre : (this.hq as { x: number; y: number });
    let at: { x: number; y: number };
    if (this.strategy === 'edge') {
      at = { x: 40, y: v.world.heightM / 2 + ((k % 5) - 2) * 30 };
    } else {
      const r = Math.max(16, (this.ring > 0 ? this.ring : RULES.noRingPostM) - 10 - 12 * Math.floor(k / 8));
      const dirs = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ];
      const d = dirs[k % 8] as number[];
      at = { x: hq.x + (d[0] as number) * r, y: hq.y + (d[1] as number) * r };
    }
    return this.nearest(at, (b) => !this.used.has(b.id) && b.floors >= 1);
  }

  private nearest(p: { x: number; y: number }, ok: (b: Building) => boolean): Building | null {
    let best: Building | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (const b of this.buildings) {
      if (!ok(b)) continue;
      const d = (b.x - p.x) * (b.x - p.x) + (b.y - p.y) * (b.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }
}

function cmd<T extends Command['type']>(
  type: T,
  payload: Extract<Command, { type: T }>['payload'],
): CommandInput {
  return { playerId: 0, type, payload } as CommandInput;
}
