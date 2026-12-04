// Economy state (GDD 6 Ressourcen, Wirtschaft aufbauen, Bevölkerung; decision 2026-12-03): three player resources
// (money, material, personnel) and automatic supplies (ammo, fuel, food, power, medicine, research) with internal
// buffers and a coverage per supply; economy buildings on repurposed city buildings, population assignment,
// morale and decrees. Fixed slots in typed arrays. Inactive without a scenario (free mode): costs, ammo and build
// rates then behave as in M3.
import type { EconomyBuildingKind, ResourceId, SupplyId } from '../../core/commands';
import {
  DECREES,
  ECONOMY_BUILDINGS,
  ECONOMY_RULES,
  MORALE,
  PHASES,
  POPULATION,
  STRUCTURE_MATERIAL,
  type StockId,
} from '../../data/economy/economy';
import { STRUCTURE_KINDS } from '../structures/kinds';

/** Player resources (MissionView.resources). */
export const RESOURCES: readonly ResourceId[] = ['money', 'material', 'personnel'];
/** Automatic supplies (MissionView.supply). */
export const SUPPLIES: readonly SupplyId[] = ['ammo', 'fuel', 'food', 'power', 'medicine', 'research'];
/** All stocks: resources first, then supplies. */
export const STOCKS: readonly StockId[] = [...RESOURCES, ...SUPPLIES];
export const R = Object.fromEntries(STOCKS.map((r, i) => [r, i])) as Record<StockId, number>;
export const NR = STOCKS.length;
export const EB_KINDS = Object.keys(ECONOMY_BUILDINGS) as EconomyBuildingKind[];
export const EB = Object.fromEntries(EB_KINDS.map((k, i) => [k, i])) as Record<EconomyBuildingKind, number>;
export const DECREE_IDS = Object.keys(DECREES);
export const MORALE_FACTORS = [
  'base',
  'food',
  'safety',
  'losses',
  'collateral',
  'conscription',
  'success',
  'decrees',
];
export const BOTTLENECKS = [null, 'workers', 'power', 'input', 'storage'] as const;
export const BN_NONE = 0;
export const BN_WORKERS = 1;
export const BN_POWER = 2;
export const BN_INPUT = 3;
export const BN_STORAGE = 4;
const MAX = ECONOMY_RULES.maxBuildings;
const TREND = ECONOMY_RULES.trendPasses;

export class Economy {
  active = false;
  /** Stock per id (STOCKS); money lives in counters.budget, amount[money] keeps its fraction. */
  readonly amount = new Float64Array(NR);
  readonly capacity = new Float64Array(NR);
  /** Cumulative running flow per resource: income and production minus consumption (inputs, food, resupply). */
  readonly flow = new Float64Array(NR);
  /** Ring of flow samples, one per pass (trend without purchases; power: balance). */
  readonly history = new Float64Array(TREND * NR);
  /** Per stock and pass: demanded and delivered amounts (reset after each pass), coverage 0..1 of the last pass. */
  readonly demand = new Float64Array(NR);
  readonly delivered = new Float64Array(NR);
  readonly coverage = new Float64Array(NR).fill(1);
  /** Personnel recruited from the population so far (the recruitable pool shrinks by it). */
  recruited = 0;
  passes = 0;
  readonly alive = new Uint8Array(MAX);
  readonly id = new Int32Array(MAX);
  readonly kind = new Uint8Array(MAX);
  /** City building index (map.buildings). */
  readonly building = new Int32Array(MAX);
  readonly progress = new Float32Array(MAX);
  readonly workers = new Int32Array(MAX);
  readonly bottleneck = new Uint8Array(MAX);
  /** Last actual output per minute (MAX x NR). */
  readonly output = new Float32Array(MAX * NR);
  readonly overrun = new Uint8Array(MAX);
  /** 1 while the building burns (derived at each pass from the fire state, not hashed). */
  readonly burning = new Uint8Array(MAX);
  highWater = 0;
  nextId = 1;
  /** Per city building: economy slot, -1 none. */
  readonly slotOf: Int32Array;
  hq = -1;
  hqX = 0;
  hqY = 0;
  powerSupply = 0;
  powerDemand = 0;
  /** Assignment in percent. */
  workersPct: number = POPULATION.defaultAssignment.workers;
  conscriptsPct: number = POPULATION.defaultAssignment.conscripts;
  helpersPct: number = POPULATION.defaultAssignment.helpers;
  /** Residents counted at the last pass and volunteers among them. */
  population = 0;
  volunteers = 0;
  morale: number = MORALE.start;
  readonly factors = new Float64Array(MORALE_FACTORS.length);
  readonly decrees = new Uint8Array(DECREE_IDS.length);
  /** Civilians saved by early evacuation. */
  evacuated = 0;
  evacUsed = false;
  hungry = false;
  /** Set after the outbreak (GDD 6: building costs +25 %). */
  postOutbreak = false;
  quoteBudget = 0;
  quoteMaterial = 0;

  constructor(buildings: number) {
    this.slotOf = new Int32Array(buildings).fill(-1);
  }

  /** Cost factor for structures and repurposing. */
  get costFactor(): number {
    return this.active && this.postOutbreak ? PHASES.postOutbreakCostFactor : 1;
  }

  decree(name: string): boolean {
    const k = DECREE_IDS.indexOf(name);
    return k >= 0 && this.decrees[k] === 1;
  }

  /** Product of a decree field over active decrees (1 without). */
  decreeFactor(
    field: 'taxFactor' | 'productionFactor' | 'foodFactor' | 'panicFactor' | 'outbreakPressureFactor',
  ): number {
    let f = 1;
    for (let k = 0; k < DECREE_IDS.length; k++) {
      if (!this.decrees[k]) continue;
      const v = DECREES[DECREE_IDS[k] as string]?.[field];
      if (v !== undefined) f *= v;
    }
    return f;
  }

  /** Civilian panic rise factor (missions): panic decrees (curfew, martial law) and low morale (GDD 6). */
  panicRiseFactor(): number {
    if (!this.active) return 1;
    return (
      this.decreeFactor('panicFactor') * (this.morale < MORALE.strikeBelow ? MORALE.lowMoralePanicFactor : 1)
    );
  }

  helperBonus(): number {
    return 1 + (POPULATION.helperBuildBonusPer10Pct * this.helperShare() * 100) / 10;
  }

  /** Helpers incl. volunteers as share of the population. */
  helperShare(): number {
    const p = this.population;
    return p > 0 ? Math.min(1, (Math.floor((p * this.helpersPct) / 100) + this.volunteers) / p) : 0;
  }

  /** Whether the stock covers budget b and material m (free mode: budget only). */
  afford(budget: number, b: number, m: number): boolean {
    return budget >= b && (!this.active || (this.amount[R.material] as number) >= m);
  }

  /** Price of `units` meters or pieces of structure kind k: returns the budget part, keeps the material part. */
  quote(k: number, unitCost: number, units: number): number {
    const f = this.costFactor;
    const kind = STRUCTURE_KINDS[k];
    this.quoteMaterial = this.active && kind ? STRUCTURE_MATERIAL[kind] * units * f : 0;
    this.quoteBudget = Math.ceil(unitCost * units * f);
    return this.quoteBudget;
  }

  canPayQuote(budget: number): boolean {
    return this.afford(budget, this.quoteBudget, this.quoteMaterial);
  }

  /** Pays the last quote; returns the budget part (the caller deducts it from counters.budget). */
  payQuote(): number {
    this.amount[R.material] = (this.amount[R.material] as number) - this.quoteMaterial;
    return this.quoteBudget;
  }

  /** Takes up to n of an internal supply r (counts as demand for its coverage). Free mode: unlimited. */
  draw(r: number, n: number): number {
    if (!this.active || n <= 0) return n;
    const a = Math.min(n, this.amount[r] as number);
    this.amount[r] = (this.amount[r] as number) - a;
    this.flow[r] = (this.flow[r] as number) - a;
    this.demand[r] = (this.demand[r] as number) + n;
    this.delivered[r] = (this.delivered[r] as number) + a;
    return a;
  }

  /** Takes up to n ammo from the global stock (free mode: unlimited). */
  drawAmmo(n: number): number {
    return this.draw(R.ammo, n);
  }

  /** Coverage 0..1 of supply r in the last pass (1 in free mode). */
  supply(r: number): number {
    return this.active ? (this.coverage[r] as number) : 1;
  }

  /** Whether money (counters.budget), material and personnel cover the cost (free mode: money only). */
  canPay(budget: number, cost: Partial<Record<ResourceId, number>>, f = 1): boolean {
    if (budget < Math.ceil((cost.money ?? 0) * f)) return false;
    if (!this.active) return true;
    return (
      (this.amount[R.material] as number) >= Math.ceil((cost.material ?? 0) * f) &&
      (this.amount[R.personnel] as number) >= (cost.personnel ?? 0)
    );
  }

  /** Pays material and personnel of a cost (check canPay first); returns the money part for counters.budget. */
  pay(cost: Partial<Record<ResourceId, number>>, f = 1): number {
    if (this.active) {
      this.amount[R.material] = (this.amount[R.material] as number) - Math.ceil((cost.material ?? 0) * f);
      this.amount[R.personnel] = (this.amount[R.personnel] as number) - (cost.personnel ?? 0);
    }
    return Math.ceil((cost.money ?? 0) * f);
  }

  /** Within resupply range of the HQ. */
  nearHq(x: number, y: number, r: number): boolean {
    if (this.hq < 0) return false;
    const dx = x - this.hqX;
    const dy = y - this.hqY;
    return dx * dx + dy * dy <= r * r;
  }

  /** Adds to a stock up to capacity; returns what was stored. */
  store(r: number, v: number): number {
    const a = this.amount[r] as number;
    const add = Math.max(0, Math.min(v, (this.capacity[r] as number) - a));
    this.amount[r] = a + add;
    return add;
  }

  /** Drops economy building i (repurposing lost): the city building is free again. */
  release(i: number): void {
    this.alive[i] = 0;
    this.slotOf[this.building[i] as number] = -1;
    this.workers[i] = 0;
    this.progress[i] = 0;
    this.overrun[i] = 0;
    this.burning[i] = 0;
    this.bottleneck[i] = 0;
    this.output.fill(0, i * NR, (i + 1) * NR);
  }

  allocSlot(): number {
    for (let i = 0; i < this.highWater; i++) if (!this.alive[i]) return i;
    return this.highWater < MAX ? this.highWater++ : -1;
  }

  hashArrays(): ArrayBufferView[] {
    const hw = this.highWater;
    return [
      this.amount,
      this.capacity,
      this.history,
      this.flow,
      this.demand,
      this.delivered,
      this.coverage,
      this.alive.subarray(0, hw),
      this.id.subarray(0, hw),
      this.kind.subarray(0, hw),
      this.building.subarray(0, hw),
      this.progress.subarray(0, hw),
      this.workers.subarray(0, hw),
      this.bottleneck.subarray(0, hw),
      this.overrun.subarray(0, hw),
      this.factors,
      this.decrees,
      Float64Array.of(
        this.workersPct,
        this.conscriptsPct,
        this.helpersPct,
        this.morale,
        this.powerSupply,
        this.powerDemand,
        this.recruited,
      ),
    ];
  }

  hashValues(): number[] {
    return [
      this.active ? 1 : 0,
      this.passes,
      this.highWater,
      this.nextId,
      this.hq,
      this.population,
      this.volunteers,
      this.evacuated,
      this.evacUsed ? 1 : 0,
      this.hungry ? 1 : 0,
      this.postOutbreak ? 1 : 0,
    ];
  }
}
