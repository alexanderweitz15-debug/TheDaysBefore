import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { STRUCTURES } from '../../data/buildings/defense';
import {
  ECONOMY_BUILDINGS,
  PHASES,
  POPULATION,
  START_RESOURCES,
  STRUCTURE_MATERIAL,
  SUPPLY,
  SUPPLY_START,
} from '../../data/economy/economy';
import { RESEARCH } from '../../data/research';
import { ECONOMY_M3, UNIT_TYPE_ORDER, UNITS } from '../../data/units/present';
import { spawnZombie, ZT_WALKER } from '../horde/zombie-traits';
import { CityWorld } from '../world';
import { EB_KINDS, R, SUPPLIES } from './economy';
import { buildingCentre, PASS_MIN } from './production';
import {
  buildingIn,
  bview,
  missionWorld,
  passes,
  run,
  SEED,
  send,
  view,
  withoutBaseSupply,
} from './test-fixtures';

/** Rules about stocks running dry: the HQ base supply would refill them, so it is off here. */
const itNoBase = (name: string, fn: () => void) => it(name, () => withoutBaseSupply(fn));
const repurpose = (w: CityWorld, buildingId: number, kind: (typeof EB_KINDS)[number]) =>
  send(w, { playerId: 0, type: 'RepurposeBuilding', payload: { buildingId, kind } });
const assign = (w: CityWorld, workers: number, conscripts = 0, helpers = 0) =>
  send(w, { playerId: 0, type: 'AssignWorkers', payload: { workers, conscripts, helpers } });

describe('economy: setup and free mode', () => {
  it('missions start with scenario stocks and an HQ next to the centre; free mode keeps the M3 budget', () => {
    const w = missionWorld({ startResources: { money: 5000, material: 99_999, personnel: 50 } });
    const m = view(w);
    expect(Object.keys(m.resources).sort()).toEqual(['material', 'money', 'personnel']);
    expect(m.resources.money.amount).toBe(5000);
    // Clamped to the HQ storage.
    expect(m.resources.material.amount).toBe(ECONOMY_BUILDINGS.hq.storage.material);
    expect(m.resources.personnel.amount).toBe(50);
    // Supplies are internal buffers from data, shown only as coverage (1 = met).
    const e = w.s.eco;
    for (const id of SUPPLIES) expect(m.supply[id]).toBe(1);
    expect(e.amount[R.ammo]).toBe(Math.min(SUPPLY_START.ammo, ECONOMY_BUILDINGS.hq.storage.ammo as number));
    expect(e.amount[R.food]).toBe(SUPPLY_START.food);
    const d = missionWorld({ startResources: {} });
    expect(d.counters.budget).toBe(START_RESOURCES.money);
    expect(d.s.eco.amount[R.personnel]).toBe(START_RESOURCES.personnel);
    expect(m.buildings).toHaveLength(1);
    expect(m.buildings[0]).toMatchObject({ kind: 'hq', progress: 1 });
    const free = new CityWorld(SEED, { size: 'small' });
    expect(free.counters.budget).toBe(ECONOMY_M3.startBudget);
    expect(free.s.eco.active).toBe(false);
    expect(free.mission()).toMatchObject({ phase: 'defense', countdownTicks: null, buildings: [] });
  });
});

describe('economy: HQ base supply (M5d)', () => {
  it('the HQ delivers ammo, fuel and food from data, so empty stocks refill; an overrun HQ delivers nothing', () => {
    const w = missionWorld();
    const e = w.s.eco;
    const out = ECONOMY_BUILDINGS.hq.outputsPerMin;
    const base = { ammo: out.ammo ?? 0, fuel: out.fuel ?? 0, food: out.food ?? 0 };
    expect(base.ammo).toBeGreaterThan(0);
    expect(base.fuel).toBeGreaterThan(0);
    expect(base.food).toBeGreaterThan(0);
    e.amount[R.ammo] = 0;
    e.amount[R.fuel] = 0;
    e.amount[R.food] = 0;
    passes(w, 3);
    // Nothing draws ammo or fuel yet: three passes of output stay in the stock.
    expect(e.amount[R.ammo]).toBeCloseTo(3 * base.ammo * PASS_MIN, 6);
    expect(e.amount[R.fuel]).toBeCloseTo(3 * base.fuel * PASS_MIN, 6);
    // Food is eaten in the same pass: coverage = base / need (capped at 1), never 0.
    const need = e.population * POPULATION.foodPerResidentPerMin * w.s.env.foodUse;
    expect(view(w).supply.food).toBeCloseTo(Math.min(1, base.food / need), 6);
    expect(view(w).supply.food).toBeGreaterThan(0);
    // Overrun: zombies at the HQ walls stop the base supply.
    const a0 = e.amount[R.ammo] as number;
    for (let k = 0; k < 20; k++) spawnZombie(w.s, e.hqX, e.hqY, ZT_WALKER);
    passes(w, 1);
    expect(e.overrun[e.hq]).toBe(1);
    expect(e.amount[R.ammo]).toBe(a0);
  });
});

describe('economy: repurposing and production', () => {
  it('repurposing needs a matching district and the cost, takes repurposeS, then produces', () => {
    const w = missionWorld();
    const budget = w.counters.budget;
    const res = buildingIn(w, 'residential');
    repurpose(w, res, 'scrapyard');
    repurpose(w, 1e9, 'scrapyard');
    repurpose(w, buildingIn(w, 'harbor'), 'hq');
    expect(view(w).buildings).toHaveLength(1);
    const b = buildingIn(w, 'harbor');
    repurpose(w, b, 'scrapyard');
    repurpose(w, b, 'warehouse');
    expect(view(w).buildings).toHaveLength(2);
    expect(w.counters.budget).toBe(budget - (ECONOMY_BUILDINGS.scrapyard.repurposeCost.money as number));
    assign(w, 100);
    const helperBonus = w.s.eco.helperBonus();
    passes(w, Math.floor(ECONOMY_BUILDINGS.scrapyard.repurposeS / helperBonus) - 1);
    expect(bview(w, b)?.progress).toBeLessThan(1);
    passes(w, 2);
    expect(bview(w, b)?.progress).toBe(1);
    const before = view(w).resources.material.amount;
    passes(w, 30);
    const m = view(w);
    expect(m.resources.material.amount).toBeCloseTo(
      before + (ECONOMY_BUILDINGS.scrapyard.outputsPerMin.material as number) / 2,
      0,
    );
    expect(m.resources.material.perMin).toBeGreaterThan(0);
    expect(bview(w, b)).toMatchObject({ workers: 40, bottleneck: null });
  });

  it('too few workers: output scales down and the bottleneck is workers', () => {
    const w = missionWorld();
    const b = buildingIn(w, 'harbor');
    repurpose(w, b, 'scrapyard');
    w.s.eco.progress[w.s.eco.slotOf[b] as number] = 1;
    assign(w, 0);
    passes(w, 2);
    expect(bview(w, b)).toMatchObject({ workers: 0, bottleneck: 'workers', outputPerMin: {} });
  });

  itNoBase(
    'power: consumers without supply stop (bottleneck power); a fuelled generator powers them, no fuel = input',
    () => {
      const w = missionWorld();
      const e = w.s.eco;
      e.amount[R.fuel] = 0;
      const lab = buildingIn(w, 'hospital');
      repurpose(w, lab, 'lab');
      const gen = buildingIn(w, 'residential');
      repurpose(w, gen, 'generator');
      for (const b of [lab, gen]) e.progress[e.slotOf[b] as number] = 1;
      assign(w, 100);
      passes(w, 2);
      expect(bview(w, gen)?.bottleneck).toBe('input');
      expect(bview(w, lab)).toMatchObject({ bottleneck: 'power', powered: false });
      expect(e.amount[R.power]).toBeLessThan(0);
      expect(view(w).supply.power).toBe(0);
      e.amount[R.fuel] = 100;
      passes(w, 2);
      // A generator (30) covers a lab (20).
      expect(bview(w, lab)).toMatchObject({ bottleneck: null, powered: true });
      expect(e.amount[R.power]).toBeCloseTo(
        -ECONOMY_BUILDINGS.generator.power - ECONOMY_BUILDINGS.lab.power,
        3,
      );
      expect(view(w).supply.power).toBe(1);
      expect(e.amount[R.fuel]).toBeLessThan(100);
    },
  );

  it('chains have at most two stages: every input is produced by a building without inputs', () => {
    for (const k of EB_KINDS) {
      for (const r of Object.keys(ECONOMY_BUILDINGS[k].inputsPerMin)) {
        const raw = EB_KINDS.some(
          (p) =>
            (ECONOMY_BUILDINGS[p].outputsPerMin as Record<string, number>)[r] &&
            Object.keys(ECONOMY_BUILDINGS[p].inputsPerMin).length === 0,
        );
        expect(raw, `${k} needs ${r}`).toBe(true);
      }
    }
  });

  it('full storage: output is clipped at capacity and the bottleneck is storage', () => {
    const cap = ECONOMY_BUILDINGS.hq.storage.food as number;
    const w = missionWorld();
    w.s.eco.amount[R.food] = cap;
    const b = buildingIn(w, 'suburb');
    repurpose(w, b, 'farm');
    w.s.eco.progress[w.s.eco.slotOf[b] as number] = 1;
    assign(w, 100);
    passes(w, 3);
    expect(w.s.eco.amount[R.food]).toBeLessThanOrEqual(cap);
    expect(bview(w, b)?.bottleneck).toBe('storage');
  });

  it('zombies at the walls shut a building down', () => {
    const w = missionWorld();
    const b = buildingIn(w, 'harbor');
    repurpose(w, b, 'scrapyard');
    w.s.eco.progress[w.s.eco.slotOf[b] as number] = 1;
    assign(w, 100);
    passes(w, 2);
    expect(bview(w, b)?.workers).toBe(40);
    const p = buildingCentre(w.s, b);
    for (let k = 0; k < 20; k++) spawnZombie(w.s, p.x, p.y, ZT_WALKER);
    w.s.density.build(w.s.zombies);
    passes(w, 1);
    expect(bview(w, b)).toMatchObject({ workers: 0, bottleneck: 'workers', outputPerMin: {} });
  });
});

describe('economy: income and purchases', () => {
  it('taxes follow population x morale; conscripts pay none', () => {
    const income = (conscripts: number, morale: number): number => {
      const w = missionWorld();
      assign(w, 30, conscripts, 0);
      w.s.eco.morale = morale;
      const b0 = w.counters.budget;
      passes(w, 1);
      return w.counters.budget + (w.s.eco.amount[R.money] as number) - b0;
    };
    const base = income(0, 50);
    expect(base).toBeGreaterThan(0);
    expect(income(0, 100)).toBeGreaterThan(base * 1.9);
    expect(income(50, 50)).toBeCloseTo(base * (1 - 0.5 * POPULATION.conscriptTaxPenalty), 1);
  });

  itNoBase('food is eaten every pass; without food the population goes hungry and the coverage drops', () => {
    const w = missionWorld();
    const e = w.s.eco;
    e.amount[R.food] = 100;
    passes(w, 1);
    expect(e.amount[R.food]).toBeLessThan(100);
    expect(e.hungry).toBe(false);
    expect(view(w).supply.food).toBe(1);
    e.amount[R.food] = 0;
    passes(w, 1);
    expect(e.hungry).toBe(true);
    expect(view(w).supply.food).toBe(0);
  });

  itNoBase('coverage is delivered / demanded per pass: half the food eaten covers one half', () => {
    const w = missionWorld();
    const e = w.s.eco;
    passes(w, 1);
    const need = e.population * POPULATION.foodPerResidentPerMin * e.decreeFactor('foodFactor') * PASS_MIN;
    expect(need).toBeGreaterThan(0);
    e.amount[R.food] = need / 2;
    passes(w, 1);
    expect(view(w).supply.food).toBeCloseTo(0.5, 3);
    expect(e.amount[R.food]).toBe(0);
  });

  it('structures cost budget and material (x1.25 after the outbreak); refused without material', () => {
    const w = missionWorld({ startResources: { money: 100_000, material: 1000, personnel: 30 } });
    const s = w.s;
    // Open ground on the SEED map (see combat/test-fixtures OPEN).
    const x = 50;
    const y = 20;
    const place = (px: number, py: number) =>
      send(w, {
        playerId: 0,
        type: 'PlaceStructure',
        payload: { kind: 'watchtower', points: [px, py], rotation: 0 },
      });
    place(x, y);
    expect(w.structures()).toHaveLength(1);
    expect(w.counters.budget).toBe(100_000 - STRUCTURES.watchtower.cost);
    expect(s.eco.amount[R.material]).toBeCloseTo(1000 - STRUCTURE_MATERIAL.watchtower, 3);
    s.eco.postOutbreak = true;
    place(x + 20, y);
    place(x - 20, y);
    const built = w.structures().length - 1;
    expect(built).toBeGreaterThan(0);
    expect(w.counters.budget).toBe(
      100_000 -
        STRUCTURES.watchtower.cost -
        built * Math.ceil(STRUCTURES.watchtower.cost * PHASES.postOutbreakCostFactor),
    );
    s.eco.amount[R.material] = 0;
    const n = w.structures().length;
    place(x, y + 20);
    expect(w.structures()).toHaveLength(n);
  });

  it('buying 12 squads (4 infantry, 1 MG, ...) leaves the ammo stock untouched', () => {
    const w = missionWorld();
    const s = w.s;
    const e = s.eco;
    const ammo0 = e.amount[R.ammo] as number;
    const n = s.n;
    let c = s.cellOf(e.hqX, e.hqY);
    while (!s.walkable[c]) c++;
    const at = { x: ((c % n) + 0.5) * s.cellM, y: (Math.floor(c / n) + 0.5) * s.cellM };
    const types = ['infantry', 'infantry', 'infantry', 'infantry', 'mgTeam'] as const;
    for (let k = 0; k < 12; k++) {
      send(w, {
        playerId: 0,
        type: 'PlaceUnit',
        payload: { unitType: types[k % types.length] ?? 'infantry', ...at },
      });
    }
    expect(w.unitCount).toBe(12);
    expect(e.amount[R.ammo]).toBe(ammo0);
  });

  itNoBase(
    'purchase includes the full loadout without touching the stock; refill at depot/HQ draws from the stock',
    () => {
      const w = missionWorld({ startResources: { money: 100_000, material: 400, personnel: 30 } });
      const s = w.s;
      const e = s.eco;
      e.amount[R.ammo] = 100;
      const n = s.n;
      const c0 = s.cellOf(e.hqX, e.hqY);
      let c = c0;
      while (!s.walkable[c]) c++;
      send(w, {
        playerId: 0,
        type: 'PlaceUnit',
        payload: {
          unitType: 'infantry',
          x: ((c % n) + 0.5) * s.cellM,
          y: (Math.floor(c / n) + 0.5) * s.cellM,
        },
      });
      let u = 0;
      while (!s.units.pool.alive[u]) u++;
      expect(w.unitCount).toBe(1);
      expect(s.units.ammo[u]).toBe(UNITS.infantry.ammo);
      expect(e.amount[R.ammo]).toBe(100);
      s.units.ammo[u] = 0;
      e.amount[R.ammo] = 50;
      run(w, 40);
      expect(s.units.ammo[u]).toBeGreaterThan(0);
      expect((s.units.ammo[u] as number) + (e.amount[R.ammo] as number)).toBeCloseTo(50, 3);
    },
  );

  itNoBase(
    'perMin is running income minus running use; purchases, building and repurposing do not count',
    () => {
      const w = missionWorld({ startResources: { money: 100_000, material: 5000, personnel: 30 } });
      const s = w.s;
      const e = s.eco;
      assign(w, 30, 20, 10);
      passes(w, 10);
      const r0 = view(w).resources;
      expect(r0.money.perMin).toBeGreaterThan(0);
      expect(r0.personnel.perMin).toBeGreaterThan(0);
      const n = s.n;
      let c = s.cellOf(e.hqX, e.hqY);
      while (!s.walkable[c]) c++;
      const x = ((c % n) + 0.5) * s.cellM;
      const y = (Math.floor(c / n) + 0.5) * s.cellM;
      for (let k = 0; k < 10; k++)
        send(w, { playerId: 0, type: 'PlaceUnit', payload: { unitType: 'infantry', x, y } });
      repurpose(w, buildingIn(w, 'harbor'), 'scrapyard');
      send(w, {
        playerId: 0,
        type: 'PlaceStructure',
        payload: { kind: 'wall', points: [x, y + 20, x + 40, y + 20], rotation: 0 },
      });
      const spent = 100_000 - w.counters.budget;
      expect(spent).toBeGreaterThan(3000);
      passes(w, 1);
      const r1 = view(w).resources;
      expect(r1.money.perMin).toBeCloseTo(r0.money.perMin, -1);
      expect(r1.material.perMin).toBeGreaterThanOrEqual(0);
      // Refilling at the HQ is running use of the internal ammo buffer.
      let u = 0;
      while (!s.units.pool.alive[u]) u++;
      s.units.ammo[u] = 0;
      const a0 = e.amount[R.ammo] as number;
      passes(w, 2);
      expect(e.amount[R.ammo]).toBeLessThan(a0);
      expect(e.flow[R.ammo]).toBeLessThan(0);
    },
  );
});

describe('economy: automatic supplies', () => {
  const firstUnit = (w: CityWorld): number => {
    let u = 0;
    while (!w.s.units.pool.alive[u]) u++;
    return u;
  };

  itNoBase(
    'field resupply: in missions squads refill anywhere at fieldResupplyShare of the depot rate',
    () => {
      const w = missionWorld({ startResources: { money: 100_000, material: 400, personnel: 30 } });
      const s = w.s;
      const e = s.eco;
      // Open ground far from the HQ (combat/test-fixtures OPEN).
      send(w, { playerId: 0, type: 'PlaceUnit', payload: { unitType: 'infantry', x: 50, y: 50 } });
      const u = firstUnit(w);
      s.units.order[u] = -1;
      s.units.pool.posX[u] = 50;
      s.units.pool.posY[u] = 50;
      s.units.pool.cell[u] = s.cellOf(50, 50);
      s.units.moving[u] = 0;
      expect(Math.hypot(e.hqX - 50, e.hqY - 50)).toBeGreaterThan(s.structures.depotRadius + 10);
      s.units.ammo[u] = 0;
      const a0 = e.amount[R.ammo] as number;
      run(w, TICK_RATE);
      const rate = UNITS.infantry.ammo * ECONOMY_M3.depotResupplyPerS;
      expect(s.units.ammo[u]).toBeCloseTo(rate * SUPPLY.fieldResupplyShare, 3);
      expect(a0 - (e.amount[R.ammo] as number)).toBeCloseTo(rate * SUPPLY.fieldResupplyShare, 3);
      // Empty buffer: nothing to refill, the ammo coverage drops.
      e.amount[R.ammo] = 0;
      s.units.ammo[u] = 0;
      passes(w, 2);
      expect(s.units.ammo[u]).toBe(0);
      expect(view(w).supply.ammo).toBe(0);
    },
  );

  it('medics heal with medicine (medicinePerHp); without medicine they do not heal', () => {
    const w = missionWorld({ startResources: { money: 100_000, material: 400, personnel: 30 } });
    const s = w.s;
    const e = s.eco;
    send(w, { playerId: 0, type: 'PlaceUnit', payload: { unitType: 'infantry', x: 50, y: 50 } });
    send(w, { playerId: 0, type: 'PlaceUnit', payload: { unitType: 'medics', x: 52, y: 50 } });
    const p = s.units.pool;
    for (let u = 0; u < p.highWater; u++) {
      if (!p.alive[u]) continue;
      s.units.order[u] = -1;
      s.units.moving[u] = 0;
      p.posX[u] = 50 + 2 * (u % 2);
      p.posY[u] = 50;
      p.cell[u] = s.cellOf(p.posX[u] as number, 50);
    }
    let inf = -1;
    for (let u = 0; u < p.highWater; u++)
      if (p.alive[u] && p.kind[u] === UNIT_TYPE_ORDER.indexOf('infantry')) inf = u;
    const full = p.hp[inf] as number;
    p.hp[inf] = full - 30;
    const m0 = e.amount[R.medicine] as number;
    run(w, 2 * TICK_RATE);
    const healed = (p.hp[inf] as number) - (full - 30);
    expect(healed).toBeGreaterThan(0);
    expect(m0 - (e.amount[R.medicine] as number)).toBeCloseTo(healed * SUPPLY.medicinePerHp, 6);
    e.amount[R.medicine] = 0;
    p.hp[inf] = full - 30;
    run(w, 2 * TICK_RATE);
    expect(p.hp[inf]).toBe(full - 30);
    passes(w, 1);
    expect(view(w).supply.medicine).toBe(0);
  });

  it('research costs money at the start of a project: cost x researchMoneyPerPoint, waits until affordable', () => {
    const w = missionWorld({ startResources: { money: 0, material: 400, personnel: 30 } });
    const cost = RESEARCH.hollowPoint?.cost ?? 0;
    const money = Math.ceil(cost * SUPPLY.researchMoneyPerPoint);
    send(w, { playerId: 0, type: 'SetResearch', payload: { projectId: 'hollowPoint', queue: false } });
    w.s.eco.amount[R.research] = cost;
    passes(w, 2);
    expect(w.s.research.started.some((v) => v === 1)).toBe(false);
    expect(w.s.eco.amount[R.research]).toBe(cost);
    w.s.counters.budget = money + 10;
    passes(w, 1);
    expect(w.s.research.started.some((v) => v === 1)).toBe(true);
    // Paid once (taxes of the pass come on top).
    expect(w.counters.budget).toBeGreaterThanOrEqual(10);
    expect(w.counters.budget).toBeLessThan(10 + money / 2);
  });
});
