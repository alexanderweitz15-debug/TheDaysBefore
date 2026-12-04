// Economy pass (GDD 4 step 4, every passTicks; GDD 6): HQ at mission start, repurposing, workers in slot order,
// power balance, two-stage chains with inputs, storage limits, bottleneck reason, taxes and food. Buildings with
// zombies at their walls stop producing. Allocation-free in the pass.
import type { EconomyBuildingKind, ResourceId } from '../../core/commands';
import { TICK_RATE } from '../../core/loop';
import { DISTRICTS } from '../../core/types/map';
import { STRUCTURE_RULES } from '../../data/buildings/defense';
import {
  ECONOMY_BUILDINGS,
  ECONOMY_RULES,
  MORALE,
  PERSONNEL,
  POPULATION,
  START_RESOURCES,
  type StockId,
  SUPPLY_START,
} from '../../data/economy/economy';
import { BS_BURNING, BS_RUIN } from '../environment/fires';
import type { SimState } from '../state';
import {
  BN_INPUT,
  BN_NONE,
  BN_POWER,
  BN_STORAGE,
  BN_WORKERS,
  EB,
  EB_KINDS,
  type Economy,
  NR,
  R,
  RESOURCES,
  STOCKS,
  SUPPLIES,
} from './economy';

/** Minutes per pass. */
export const PASS_MIN = ECONOMY_RULES.passTicks / TICK_RATE / 60;
const SPECS = EB_KINDS.map((k) => ECONOMY_BUILDINGS[k]);
const perRes = (f: (s: (typeof SPECS)[number]) => Partial<Record<StockId, number>>): Float32Array => {
  const out = new Float32Array(SPECS.length * NR);
  SPECS.forEach((s, k) => {
    for (const r of STOCKS) out[k * NR + (R[r] as number)] = f(s)[r] ?? 0;
  });
  return out;
};
export const EB_IN = perRes((s) => s.inputsPerMin);
export const EB_OUT = perRes((s) => s.outputsPerMin);
const EB_STORE = perRes((s) => s.storage);
export const EB_WORKERS = Float32Array.from(SPECS, (s) => s.workers);
export const EB_POWER = Float32Array.from(SPECS, (s) => s.power);
const EB_REPURPOSE_S = Float32Array.from(SPECS, (s) => s.repurposeS);
/** Resources some building stores; the others are unlimited. */
const HAS_STORE = Uint8Array.from(STOCKS, (_, r) =>
  SPECS.some((_s, k) => (EB_STORE[k * NR + r] as number) > 0) ? 1 : 0,
);

function addBuilding(e: Economy, building: number, kind: number): number {
  const i = e.allocSlot();
  if (i < 0) return -1;
  e.alive[i] = 1;
  e.id[i] = e.nextId++;
  e.kind[i] = kind;
  e.building[i] = building;
  e.progress[i] = 0;
  e.workers[i] = 0;
  e.bottleneck[i] = BN_NONE;
  e.overrun[i] = 0;
  e.output.fill(0, i * NR, (i + 1) * NR);
  e.slotOf[building] = i;
  return i;
}

/** Building centre in meters. */
export function buildingCentre(s: SimState, b: number): { x: number; y: number } {
  const B = s.map.buildings;
  const cm = s.cellM;
  return {
    x: ((B.x[b] as number) + (B.w[b] as number) / 2) * cm,
    y: ((B.y[b] as number) + (B.h[b] as number) / 2) * cm,
  };
}

/** Mission start: resources from the scenario, supply buffers from data, HQ in the building nearest the centre. */
export function setupEconomy(s: SimState, start: Partial<Record<ResourceId, number>>): void {
  const e = s.eco;
  e.active = true;
  for (const r of RESOURCES) e.amount[R[r] as number] = start[r] ?? START_RESOURCES[r];
  for (const r of SUPPLIES) e.amount[R[r] as number] = SUPPLY_START[r];
  s.counters.budget = Math.floor(e.amount[R.money] as number);
  e.amount[R.money] = 0;
  e.amount[R.power] = 0;
  const n = s.n;
  const c = s.goals.centerCell;
  const cx = ((c % n) + 0.5) * s.cellM;
  const cy = (Math.floor(c / n) + 0.5) * s.cellM;
  let best = -1;
  let bestD = Number.POSITIVE_INFINITY;
  for (let b = 0; b < s.map.buildings.count; b++) {
    const p = buildingCentre(s, b);
    const d = (p.x - cx) * (p.x - cx) + (p.y - cy) * (p.y - cy);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  if (best >= 0) {
    const i = addBuilding(e, best, EB.hq);
    e.progress[i] = 1;
    e.hq = i;
    const p = buildingCentre(s, best);
    e.hqX = p.x;
    e.hqY = p.y;
  }
  updateCapacity(e);
  for (let r = 0; r < NR; r++) e.amount[r] = Math.min(e.amount[r] as number, e.capacity[r] as number);
}

/** RepurposeBuilding: district must match, costs (x costFactor) are paid up front. */
export function repurpose(s: SimState, building: number, kind: EconomyBuildingKind): boolean {
  const e = s.eco;
  const k = EB[kind];
  const B = s.map.buildings;
  if (!e.active || k === undefined || kind === 'hq' || !Number.isInteger(building)) return false;
  if (building < 0 || building >= B.count || (e.slotOf[building] as number) >= 0) return false;
  if ((s.fires.bState[building] as number) >= BS_BURNING) return false;
  const spec = ECONOMY_BUILDINGS[kind];
  if (!spec.fromDistricts.includes(DISTRICTS[B.district[building] as number] as never)) return false;
  const f = e.costFactor;
  if (!e.canPay(s.counters.budget, spec.repurposeCost, f)) return false;
  const i = addBuilding(e, building, k);
  if (i < 0) return false;
  s.counters.budget -= e.pay(spec.repurposeCost, f);
  if (spec.repurposeS <= 0) e.progress[i] = 1;
  return true;
}

function updateCapacity(e: Economy): void {
  e.capacity.fill(0);
  for (let i = 0; i < e.highWater; i++) {
    if (!e.alive[i] || (e.progress[i] as number) < 1) continue;
    const k = e.kind[i] as number;
    for (let r = 0; r < NR; r++) e.capacity[r] = (e.capacity[r] as number) + (EB_STORE[k * NR + r] as number);
  }
  for (let r = 0; r < NR; r++) if (!HAS_STORE[r]) e.capacity[r] = ECONOMY_RULES.unlimited;
}

/** Zombies in the coarse cells touching the building (one 4 m cell around it). */
function markOverrun(s: SimState): void {
  const e = s.eco;
  const B = s.map.buildings;
  const d = s.density;
  const cm = s.cellM;
  for (let i = 0; i < e.highWater; i++) {
    if (!e.alive[i]) continue;
    const b = e.building[i] as number;
    const x0 = d.coord(((B.x[b] as number) - 1) * cm);
    const x1 = d.coord(((B.x[b] as number) + (B.w[b] as number) + 1) * cm);
    const y0 = d.coord(((B.y[b] as number) - 1) * cm);
    const y1 = d.coord(((B.y[b] as number) + (B.h[b] as number) + 1) * cm);
    let z = 0;
    for (let gy = y0; gy <= y1; gy++)
      for (let gx = x0; gx <= x1; gx++) z += d.count[gy * d.side + gx] as number;
    e.overrun[i] = z >= ECONOMY_RULES.overrunZombies ? 1 : 0;
  }
}

/** Strike, high-morale bonus and decrees. */
export function productionFactor(e: Economy): number {
  let f = e.decreeFactor('productionFactor');
  if (e.morale < MORALE.strikeBelow) f *= MORALE.strikeProductionFactor;
  else if (e.morale > MORALE.volunteersAbove) f *= 1 + MORALE.productionBonusAbove80;
  return f;
}

const operating = (e: Economy, i: number): boolean =>
  e.alive[i] === 1 && e.burning[i] === 0 && (e.progress[i] as number) >= 1;
const staffShare = (e: Economy, i: number): number => {
  const need = EB_WORKERS[e.kind[i] as number] as number;
  if (e.overrun[i]) return 0;
  return need > 0 ? (e.workers[i] as number) / need : 1;
};

/** Runs building i for one pass at factor prod x power ratio pr; returns the factor actually achieved. */
function run(s: SimState, i: number, prod: number, pr: number): number {
  const e = s.eco;
  const k = e.kind[i] as number;
  const staff = staffShare(e, i);
  let f = staff * prod * pr;
  let bn = staff < 1 ? BN_WORKERS : pr < 1 ? BN_POWER : BN_NONE;
  let inR = 1;
  // Heat raises fuel use (GDD 7).
  const fuelUse = s.env.fuelUse;
  for (let r = 0; r < NR; r++) {
    const need = (EB_IN[k * NR + r] as number) * f * PASS_MIN * (r === R.fuel ? fuelUse : 1);
    if (need > 0) inR = Math.min(inR, (e.amount[r] as number) / need);
  }
  if (inR < 1 && bn === BN_NONE) bn = BN_INPUT;
  const f0 = f;
  f *= inR;
  for (let r = 0; r < NR; r++) {
    const fu = r === R.fuel ? fuelUse : 1;
    const want = (EB_IN[k * NR + r] as number) * f0 * PASS_MIN * fu;
    const use = (EB_IN[k * NR + r] as number) * f * PASS_MIN * fu;
    if (want > 0) {
      const a = e.amount[r] as number;
      e.amount[r] = Math.max(0, a - use);
      e.flow[r] = (e.flow[r] as number) - (a - (e.amount[r] as number));
      e.demand[r] = (e.demand[r] as number) + want;
      e.delivered[r] = (e.delivered[r] as number) + (a - (e.amount[r] as number));
    }
  }
  for (let r = 0; r < NR; r++) {
    const v = (EB_OUT[k * NR + r] as number) * f * PASS_MIN;
    let got = v;
    if (v > 0) {
      if (r === R.money) addBudget(s, v);
      else got = e.store(r, v);
      e.flow[r] = (e.flow[r] as number) + got;
      if (got < v - 1e-9 && bn === BN_NONE) bn = BN_STORAGE;
    }
    e.output[i * NR + r] = got / PASS_MIN;
  }
  e.bottleneck[i] = bn;
  return f;
}

/** Money income: whole units go to counters.budget, the fraction stays in amount[money]. */
export function addBudget(s: SimState, v: number): void {
  const e = s.eco;
  const a = (e.amount[R.money] as number) + v;
  const whole = Math.floor(a);
  s.counters.budget += whole;
  e.amount[R.money] = a - whole;
}

/** Personnel inflow: share of the remaining recruitable pool per minute, scaled by morale (decision 2026-12-03). */
function recruit(e: Economy): void {
  const pool =
    Math.floor((e.population * (e.conscriptsPct + PERSONNEL.helperWeight * e.helpersPct)) / 100) +
    e.volunteers -
    e.recruited;
  if (pool <= 0) return;
  const add = pool * PERSONNEL.inflowSharePerMin * (e.morale / 100) * PASS_MIN;
  e.recruited += add;
  e.amount[R.personnel] = (e.amount[R.personnel] as number) + add;
  e.flow[R.personnel] = (e.flow[R.personnel] as number) + add;
}

/** Ends the pass: coverage per supply from demand and delivery (power: supply / demand), counters reset. */
function closeSupplies(e: Economy, ratio: number): void {
  for (const id of SUPPLIES) {
    const r = R[id] as number;
    const d = e.demand[r] as number;
    e.coverage[r] = r === R.power ? ratio : d > 1e-9 ? Math.min(1, (e.delivered[r] as number) / d) : 1;
  }
  e.demand.fill(0);
  e.delivered.fill(0);
}

/** Burning buildings stand idle; a ruin loses its repurposing (the HQ stays). */
function scanFires(s: SimState): void {
  const e = s.eco;
  e.burning.fill(0);
  const F = s.fires;
  if (!F.used) return;
  for (let i = 0; i < e.highWater; i++) {
    if (!e.alive[i]) continue;
    const st = F.bState[e.building[i] as number] as number;
    if (st === BS_BURNING) e.burning[i] = 1;
    else if (st === BS_RUIN && i !== e.hq) e.release(i);
  }
}

export function economyPass(s: SimState): void {
  const e = s.eco;
  e.passes++;
  e.population = s.civilians.count;
  const bonus = e.helperBonus();
  scanFires(s);
  for (let i = 0; i < e.highWater; i++) {
    if (!e.alive[i] || e.burning[i] || (e.progress[i] as number) >= 1) continue;
    const t = EB_REPURPOSE_S[e.kind[i] as number] as number;
    e.progress[i] = Math.min(1, (e.progress[i] as number) + ((PASS_MIN * 60) / t) * bonus);
  }
  updateCapacity(e);
  markOverrun(s);
  // Workers in slot order, power producers first (they keep the rest running).
  let pool = Math.floor((e.population * e.workersPct) / 100);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < e.highWater; i++) {
      if (!operating(e, i) || (EB_POWER[e.kind[i] as number] as number) < 0 !== (pass === 0)) continue;
      const w = Math.min(pool, EB_WORKERS[e.kind[i] as number] as number);
      e.workers[i] = e.overrun[i] ? 0 : w;
      pool -= e.workers[i] as number;
    }
  }
  const prod = productionFactor(e);
  e.powerSupply = 0;
  e.powerDemand = 0;
  for (let i = 0; i < e.highWater; i++) {
    if (!operating(e, i)) continue;
    const p = EB_POWER[e.kind[i] as number] as number;
    if (p < 0) e.powerSupply += -p * run(s, i, prod, 1);
    else if (p > 0) e.powerDemand += p * staffShare(e, i);
  }
  // Fungicide plants draw power too (GDD 9).
  e.powerDemand += s.structures.countDone('fungicide') * STRUCTURE_RULES.fungicide.powerDemand;
  // Cold raises the demand; a thunderstorm power cut drops the grid (GDD 7).
  e.powerDemand *= s.env.powerUse;
  const ratio = s.env.powerCut ? 0 : e.powerDemand > 0 ? Math.min(1, e.powerSupply / e.powerDemand) : 1;
  for (let i = 0; i < e.highWater; i++) {
    if (!operating(e, i)) continue;
    const p = EB_POWER[e.kind[i] as number] as number;
    if (p >= 0) run(s, i, prod, p > 0 ? ratio : 1);
  }
  e.amount[R.power] = e.powerSupply - e.powerDemand;
  // Taxes (population x morale; conscripts pay none) and food.
  const taxShare = 1 - (e.conscriptsPct / 100) * POPULATION.conscriptTaxPenalty;
  const tax =
    e.population *
    POPULATION.taxPerResidentPerMin *
    (e.morale / 100) *
    taxShare *
    e.decreeFactor('taxFactor') *
    PASS_MIN;
  addBudget(s, tax);
  e.flow[R.money] = (e.flow[R.money] as number) + tax;
  const food =
    e.population * POPULATION.foodPerResidentPerMin * e.decreeFactor('foodFactor') * PASS_MIN * s.env.foodUse;
  e.hungry = e.draw(R.food, food) < food;
  recruit(e);
  closeSupplies(e, ratio);
  // Trend ring: running flow per pass (purchases, building and repurposing excluded); power: its balance.
  const h = (e.passes % ECONOMY_RULES.trendPasses) * NR;
  for (let r = 0; r < NR; r++)
    e.history[h + r] = r === R.power ? (e.amount[r] as number) : (e.flow[r] as number);
}
