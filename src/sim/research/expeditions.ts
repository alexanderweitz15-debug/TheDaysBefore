// Expeditions (GDD 6): squads from the reserve leave the city map for an outskirts target, an event card may ask
// for a decision on the way, and on return the team brings resources, survivors and samples, or losses,
// infected members and (before the outbreak) noise that pulls the outbreak forward. After the outbreak only by
// helicopter: expensive, faster, riskier. Fixed slots; missions only.
import type { Command, UnitTypeId } from '../../core/commands';
import { TICK_RATE } from '../../core/loop';
import type { ExpeditionTargetView, ExpeditionView } from '../../core/types/research';
import type { StockId } from '../../data/economy/economy';
import {
  EXPEDITION_CARDS,
  EXPEDITION_IDS,
  EXPEDITION_RULES,
  EXPEDITION_TARGETS,
  type ExpeditionTarget,
} from '../../data/expeditions';
import { UNIT_TYPE_ORDER } from '../../data/units/present';
import { infectMember, removeUnit } from '../combat/unit-damage';
import { placeUnit, UT_HP } from '../combat/units';
import { NR, R, STOCKS } from '../economy/economy';
import { PH_ENDED, PH_FARM } from '../economy/mission';
import { addBudget } from '../economy/production';
import { nearestCell } from '../map/grid';
import type { SimState } from '../state';
import { placeCivilians } from '../world-setup';

const MAX = EXPEDITION_RULES.maxActive * 2;
const SQ = EXPEDITION_RULES.maxSquads;
const NT = UNIT_TYPE_ORDER.length;
const CARD_IDS = Object.keys(EXPEDITION_CARDS);

export const EX_OUTBOUND = 0;
export const EX_EVENT = 1;
export const EX_RETURNING = 2;
export const EX_RETURNED = 3;
export const EX_LOST = 4;
const STATUS: readonly ExpeditionView['status'][] = ['outbound', 'event', 'returning', 'returned', 'lost'];

export class Expeditions {
  readonly alive = new Uint8Array(MAX);
  readonly id = new Int32Array(MAX);
  readonly target = new Int8Array(MAX);
  readonly status = new Uint8Array(MAX);
  readonly heli = new Uint8Array(MAX);
  /** Ticks travelled and total ticks. */
  readonly elapsed = new Int32Array(MAX);
  readonly duration = new Int32Array(MAX);
  readonly risk = new Float64Array(MAX);
  /** Card index (CARD_IDS) or -1; tick the card appeared; card drawn already. */
  readonly card = new Int8Array(MAX).fill(-1);
  readonly cardAt = new Int32Array(MAX);
  readonly cardDrawn = new Uint8Array(MAX);
  /** Choice effects. */
  readonly rewardFactor = new Float64Array(MAX);
  readonly extraSurvivors = new Int32Array(MAX);
  readonly extraSamples = new Int32Array(MAX);
  /** Team: type, members, kills per squad slot. */
  readonly sqType = new Int8Array(MAX * SQ).fill(-1);
  readonly sqMembers = new Uint8Array(MAX * SQ);
  readonly sqKills = new Int32Array(MAX * SQ);
  readonly request = new Uint8Array(MAX * NT);
  /** Regiment on the expedition: slot and id (the id tells whether it still exists on return). */
  readonly regiment = new Int16Array(MAX).fill(-1);
  readonly regimentId = new Int32Array(MAX);
  /** Result: resources per resource, survivors, samples, members lost; report shown until reportUntil. */
  readonly gained = new Float64Array(MAX * NR);
  readonly survivors = new Int32Array(MAX);
  readonly samples = new Int32Array(MAX);
  readonly losses = new Int32Array(MAX);
  readonly reportUntil = new Int32Array(MAX);
  /** Targets visited (each once per mission). */
  readonly visited = new Uint8Array(EXPEDITION_IDS.length);
  nextId = 1;

  active(): number {
    let k = 0;
    for (let e = 0; e < MAX; e++) if (this.alive[e] && (this.status[e] as number) < EX_RETURNED) k++;
    return k;
  }

  hashArrays(): ArrayBufferView[] {
    return [
      this.alive,
      this.id,
      this.regiment,
      this.regimentId,
      this.target,
      this.status,
      this.heli,
      this.elapsed,
      this.duration,
      this.risk,
      this.card,
      this.cardAt,
      this.cardDrawn,
      this.rewardFactor,
      this.extraSurvivors,
      this.extraSamples,
      this.sqType,
      this.sqMembers,
      this.sqKills,
      this.gained,
      this.survivors,
      this.samples,
      this.losses,
      this.reportUntil,
      this.visited,
      Int32Array.of(this.nextId),
    ];
  }
}

const afterOutbreak = (s: SimState): boolean => s.mission.phase !== PH_FARM;

type Cost = Partial<Record<StockId, number>>;

function costOf(s: SimState, squads: number): Cost {
  if (afterOutbreak(s)) return EXPEDITION_RULES.heliCost as Cost;
  const out: Cost = {};
  for (const [r, v] of Object.entries(EXPEDITION_RULES.costPerSquad))
    out[r as StockId] = (v as number) * squads;
  return out;
}

/** Money from counters.budget, every other id from its stock; unknown ids cannot be paid. */
function canPay(s: SimState, cost: Cost): boolean {
  for (const [r, v] of Object.entries(cost)) {
    const k = R[r as StockId];
    if (k === undefined) return false;
    const have = k === R.money ? s.counters.budget : (s.eco.amount[k] as number);
    if (have < (v as number)) return false;
  }
  return true;
}

function pay(s: SimState, cost: Cost): void {
  for (const [r, v] of Object.entries(cost)) {
    const k = R[r as StockId] as number;
    if (k === R.money) s.counters.budget -= v as number;
    else s.eco.amount[k] = (s.eco.amount[k] as number) - (v as number);
  }
}

/** Risk for a team of `members` soldiers (GDD 6 Risiko-Anzeige). */
export function riskOf(s: SimState, t: ExpeditionTarget, members: number): number {
  const X = EXPEDITION_RULES;
  const team = Math.min(
    X.maxTeamFactor,
    Math.max(X.minTeamFactor, X.riskReferenceMembers / Math.max(1, members)),
  );
  const heli = afterOutbreak(s) ? X.heliRiskFactor : 1;
  return Math.min(X.maxRisk, t.risk * team * heli);
}

/** LaunchExpedition: a whole regiment leaves the map for the target (cost paid now) and returns to its post. */
export function launchExpedition(s: SimState, targetId: string, regimentId: number): boolean {
  const X = s.expeditions;
  const G = s.regiments;
  if (!s.mission.active || s.mission.phase === PH_ENDED) return false;
  const ti = EXPEDITION_IDS.indexOf(targetId);
  const t = EXPEDITION_TARGETS[targetId];
  if (ti < 0 || !t || X.visited[ti] || X.active() >= EXPEDITION_RULES.maxActive) return false;
  const r = G.find(regimentId);
  if (r < 0 || G.away[r]) return false;
  const req = new Uint8Array(NT);
  const picked: number[] = [];
  const p = s.units.pool;
  for (let u = 0; u < p.highWater; u++) {
    if (!p.alive[u] || G.regOf[u] !== r) continue;
    picked.push(u);
    req[p.kind[u] as number] = (req[p.kind[u] as number] as number) + 1;
  }
  if (picked.length === 0 || picked.length > SQ) return false;
  const cost = costOf(s, picked.length);
  if (!canPay(s, cost)) return false;
  let e = -1;
  for (let k = 0; k < MAX; k++) {
    if (!X.alive[k] || (X.status[k] as number) >= EX_RETURNED) {
      e = k;
      break;
    }
  }
  if (e < 0) return false;
  pay(s, cost);
  G.away[r] = 1;
  G.version++;
  X.regiment[e] = r;
  X.regimentId[e] = G.id[r] as number;
  const U = s.units;
  let members = 0;
  for (let q = 0; q < SQ; q++) X.sqType[e * SQ + q] = -1;
  picked.forEach((u, q) => {
    X.sqType[e * SQ + q] = U.pool.kind[u] as number;
    X.sqMembers[e * SQ + q] = U.members[u] as number;
    X.sqKills[e * SQ + q] = U.kills[u] as number;
    members += U.members[u] as number;
    removeUnit(s, u);
  });
  X.alive[e] = 1;
  X.id[e] = X.nextId++;
  X.target[e] = ti;
  X.status[e] = EX_OUTBOUND;
  X.heli[e] = afterOutbreak(s) ? 1 : 0;
  X.elapsed[e] = 0;
  X.duration[e] = Math.round(t.durationS * (X.heli[e] ? EXPEDITION_RULES.heliDurationFactor : 1) * TICK_RATE);
  X.risk[e] = riskOf(s, t, members);
  X.card[e] = -1;
  X.cardDrawn[e] = 0;
  X.rewardFactor[e] = 1;
  X.extraSurvivors[e] = 0;
  X.extraSamples[e] = 0;
  X.request.set(req, e * NT);
  X.gained.fill(0, e * NR, (e + 1) * NR);
  X.survivors[e] = 0;
  X.samples[e] = 0;
  X.losses[e] = 0;
  X.visited[ti] = 1;
  s.markExtended();
  s.codex.unlock(s, 'expeditions');
  return true;
}

/** ExpeditionChoice: answers the open card of expedition `id`. */
export function chooseCard(s: SimState, id: number, choice: number): boolean {
  const X = s.expeditions;
  for (let e = 0; e < MAX; e++) {
    if (!X.alive[e] || X.id[e] !== id || X.status[e] !== EX_EVENT) continue;
    const c = EXPEDITION_CARDS[CARD_IDS[X.card[e] as number] as string];
    if (!c || !Number.isInteger(choice) || choice < 0 || choice >= c.length) return false;
    applyChoice(s, e, choice);
    return true;
  }
  return false;
}

function applyChoice(s: SimState, e: number, choice: number): void {
  const X = s.expeditions;
  const ch = EXPEDITION_CARDS[CARD_IDS[X.card[e] as number] as string]?.[choice];
  if (ch) {
    if (ch.rewardFactor) X.rewardFactor[e] = (X.rewardFactor[e] as number) * ch.rewardFactor;
    X.extraSurvivors[e] = (X.extraSurvivors[e] as number) + (ch.survivors ?? 0);
    X.extraSamples[e] = (X.extraSamples[e] as number) + (ch.samples ?? 0);
    if (ch.risk) X.risk[e] = Math.min(EXPEDITION_RULES.maxRisk, Math.max(0, (X.risk[e] as number) + ch.risk));
    if (ch.durationS) X.duration[e] = (X.duration[e] as number) + ch.durationS * TICK_RATE;
    if (ch.resources)
      for (const [r, v] of Object.entries(ch.resources)) {
        const k = R[r as StockId];
        if (k !== undefined) X.gained[e * NR + k] = (X.gained[e * NR + k] as number) + (v as number);
      }
  }
  // Cards come at the turning point: the team heads home (a longer way if the choice says so).
  X.status[e] = EX_RETURNING;
}

/** The team is back: losses, rewards, survivors, samples, infected, noise; squads respawn at the HQ. */
function resolve(s: SimState, e: number): void {
  const X = s.expeditions;
  const rng = s.rng;
  const R0 = EXPEDITION_RULES;
  const t = EXPEDITION_TARGETS[EXPEDITION_IDS[X.target[e] as number] as string] as ExpeditionTarget;
  const risk = X.risk[e] as number;
  X.reportUntil[e] = s.tick + R0.reportS * TICK_RATE;
  // Before the outbreak the convoy's noise pulls it forward (GDD 6 Risiken).
  if (!afterOutbreak(s) && s.mission.active)
    s.mission.outbreakAt = Math.max(
      s.tick + 1,
      s.mission.outbreakAt - Math.round(risk * R0.noiseOutbreakS * TICK_RATE),
    );
  let lost = 0;
  if (rng.nextFloat() < risk * R0.wipePerRisk) {
    for (let q = 0; q < SQ; q++) lost += X.sqMembers[e * SQ + q] as number;
    X.losses[e] = lost;
    s.counters.soldiersLost += lost;
    X.status[e] = EX_LOST;
    return;
  }
  const f = X.rewardFactor[e] as number;
  for (const [r, v] of Object.entries(t.resources)) {
    const k = R[r as StockId];
    if (k === undefined) continue;
    const amount = (v as number) * f + (X.gained[e * NR + k] as number);
    if (k === R.money) addBudget(s, amount);
    else X.gained[e * NR + k] = s.eco.store(k, amount);
  }
  const fam = s.outbreak.familyIndex;
  const samples = Math.floor(t.samples * f) + (X.extraSamples[e] as number);
  s.research.samples[fam] = (s.research.samples[fam] as number) + samples;
  X.samples[e] = samples;
  const e0 = s.eco;
  // Back at the HQ: the nearest walkable cell (the HQ itself is a building).
  const n = s.n;
  const c0 = s.cellOf(e0.hq >= 0 ? e0.hqX : s.sizeM / 2, e0.hq >= 0 ? e0.hqY : s.sizeM / 2);
  const c = Math.max(
    0,
    nearestCell(n, c0 % n, Math.floor(c0 / n), (i) => s.walkable[i] === 1),
  );
  const hx = ((c % n) + 0.5) * s.cellM;
  const hy = (Math.floor(c / n) + 0.5) * s.cellM;
  X.survivors[e] = placeCivilians(s, hx, hy, t.survivors + (X.extraSurvivors[e] as number), TICK_RATE * 20);
  for (let q = 0; q < SQ; q++) {
    const type = X.sqType[e * SQ + q] as number;
    if (type < 0) continue;
    let m = X.sqMembers[e * SQ + q] as number;
    for (let k = m; k > 0; k--) if (rng.nextFloat() < risk * R0.memberLossPerRisk) m--;
    lost += (X.sqMembers[e * SQ + q] as number) - m;
    if (m === 0) continue;
    const u = placeUnit(s, UNIT_TYPE_ORDER[type] as UnitTypeId, hx, hy, 0);
    if (u < 0) continue;
    const U = s.units;
    U.members[u] = m;
    s.units.pool.hp[u] = m * (UT_HP[type] as number);
    U.kills[u] = X.sqKills[e * SQ + q] as number;
    // Kills were banked by the regiment when the squad left.
    const r = X.regiment[e] as number;
    if (r >= 0 && s.regiments.alive[r] && s.regiments.id[r] === X.regimentId[e]) {
      s.regiments.regOf[u] = r;
      U.kills[u] = 0;
    }
    if (rng.nextFloat() < risk * R0.infectedPerRisk) infectMember(s, u);
  }
  const r = X.regiment[e] as number;
  if (r >= 0 && s.regiments.alive[r] && s.regiments.id[r] === X.regimentId[e]) {
    s.regiments.away[r] = 0;
    s.regiments.version++;
  }
  s.counters.soldiersLost += lost;
  X.losses[e] = lost;
  X.status[e] = EX_RETURNED;
}

/** Once per tick in missions: travel, event cards, return, report expiry. */
export function updateExpeditions(s: SimState, tick: number): void {
  const X = s.expeditions;
  const R0 = EXPEDITION_RULES;
  for (let e = 0; e < MAX; e++) {
    if (!X.alive[e]) continue;
    const st = X.status[e] as number;
    if (st >= EX_RETURNED) {
      if (tick >= (X.reportUntil[e] as number)) X.alive[e] = 0;
      continue;
    }
    if (st === EX_EVENT) {
      if (tick - (X.cardAt[e] as number) >= R0.cardTimeoutS * TICK_RATE) applyChoice(s, e, 0);
      continue;
    }
    const el = (X.elapsed[e] as number) + 1;
    X.elapsed[e] = el;
    const dur = X.duration[e] as number;
    if (!X.cardDrawn[e] && el >= dur * R0.cardAt) {
      X.cardDrawn[e] = 1;
      X.status[e] = EX_RETURNING;
      const t = EXPEDITION_TARGETS[EXPEDITION_IDS[X.target[e] as number] as string];
      if (t && t.cards.length > 0 && s.rng.nextFloat() < R0.cardChance) {
        const c = t.cards[s.rng.nextInt(0, t.cards.length)] as string;
        X.card[e] = CARD_IDS.indexOf(c);
        X.cardAt[e] = tick;
        X.status[e] = EX_EVENT;
      }
      continue;
    }
    if (el >= dur) resolve(s, e);
  }
}

export function applyExpeditionCommand(s: SimState, cmd: Command): boolean {
  if (cmd.type === 'LaunchExpedition') {
    if (typeof cmd.payload.targetId === 'string')
      launchExpedition(s, cmd.payload.targetId, cmd.payload.regimentId);
    return true;
  }
  if (cmd.type === 'ExpeditionChoice') {
    chooseCard(s, cmd.payload.expeditionId, cmd.payload.choice);
    return true;
  }
  return false;
}

export function expeditionViews(s: SimState): ExpeditionView[] {
  const X = s.expeditions;
  const out: ExpeditionView[] = [];
  for (let e = 0; e < MAX; e++) {
    if (!X.alive[e]) continue;
    const st = X.status[e] as number;
    const cardId = st === EX_EVENT ? CARD_IDS[X.card[e] as number] : undefined;
    const choices = cardId ? (EXPEDITION_CARDS[cardId] ?? []) : [];
    let result: ExpeditionView['result'] = null;
    if (st >= EX_RETURNED) {
      const resources: Record<string, number> = {};
      for (let r = 0; r < NR; r++) {
        const v = X.gained[e * NR + r] as number;
        if (v > 0 && st === EX_RETURNED) resources[STOCKS[r] as string] = v;
      }
      result = {
        resources,
        survivors: X.survivors[e] as number,
        samples: X.samples[e] as number,
        losses: X.losses[e] as number,
      };
    }
    out.push({
      id: X.id[e] as number,
      targetId: EXPEDITION_IDS[X.target[e] as number] as string,
      regimentId: X.regimentId[e] as number,
      progress: Math.min(1, (X.elapsed[e] as number) / Math.max(1, X.duration[e] as number)),
      status: STATUS[st] as ExpeditionView['status'],
      risk: X.risk[e] as number,
      card: cardId ? { key: `card.${cardId}`, choices: choices.map((_, k) => `card.${cardId}.${k}`) } : null,
      result,
    });
  }
  return out;
}

/** Targets with duration, risk for a standard team, cost of a one-squad launch and availability. */
export function expeditionTargetViews(s: SimState): ExpeditionTargetView[] {
  const X = s.expeditions;
  const heli = afterOutbreak(s);
  const open = s.mission.active && s.mission.phase !== PH_ENDED && X.active() < EXPEDITION_RULES.maxActive;
  return EXPEDITION_IDS.map((id, k) => {
    const t = EXPEDITION_TARGETS[id] as ExpeditionTarget;
    const cost = costOf(s, 1) as Record<string, number>;
    return {
      id,
      x: t.x,
      y: t.y,
      durationS: t.durationS * (heli ? EXPEDITION_RULES.heliDurationFactor : 1),
      risk: riskOf(s, t, EXPEDITION_RULES.riskReferenceMembers),
      cost: { ...cost },
      available: open && !X.visited[k] && canPay(s, cost),
    };
  });
}
