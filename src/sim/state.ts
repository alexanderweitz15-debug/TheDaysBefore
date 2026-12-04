// Shared simulation state: map buffers, agent pools, spatial structures, counters. Systems read and write it;
// CityWorld (world.ts) owns one instance and runs the systems in GDD 4 order.
import { createRng, deriveSeed, type Rng } from '../core/rng';
import { CELL_SIZE_M, type CityMapData } from '../core/types/map';
import { DAMAGE_TYPES } from '../core/types/research';
import type { SimCounters } from '../core/types/sim';
import { AGENT_CAPACITY, SPATIAL_HASH } from '../data/agents/horde';
import { ECONOMY_M3, UNIT_ENGINE } from '../data/units/present';
import { FxBuffer } from './combat/fx';
import { Projectiles } from './combat/projectiles';
import { CombatScratch } from './combat/targeting';
import { PathPlanner } from './combat/unit-path';
import { Units } from './combat/units';
import { Economy } from './economy/economy';
import { Mission } from './economy/mission';
import { Environment } from './environment/environment';
import { Fires } from './environment/fires';
import { LightField } from './environment/light';
import { Radio } from './environment/radio';
import { FlowField } from './horde/flow-field';
import type { ZombieGoals } from './horde/goals';
import { AgentPool } from './horde/pool';
import { Reach } from './horde/reach';
import { CellBuckets, SpatialHash } from './horde/spatial-hash';
import { ZombieDensity } from './horde/zombie-density';
import { ZombieTraits } from './horde/zombie-traits';
import { Corpses } from './infection/corpses';
import { Hazards } from './infection/hazards';
import { Outbreak } from './infection/outbreak';
import { Sewer } from './infection/sewer';
import { isWalkable } from './map/grid';
import { Mutation } from './mutation/mutation';
import { Orders } from './orders/orders';
import { Regiments } from './orders/regiments';
import { DebriefRecorder } from './outcome/recorder';
import { MissionResult } from './outcome/result';
import { SafetyField } from './pathing/safety-field';
import { CivilianTraits } from './population/civilian-traits';
import { CivilianRoutine } from './population/routine';
import { Zones } from './population/zones';
import { Expeditions } from './research/expeditions';
import { Codex, Research } from './research/research';
import { Structures } from './structures/structures';
import { NoiseField } from './systems/noise';

/** RNG stream of the running simulation, independent of the map generator stream. */
const SIM_STREAM = 1;

export class SimState {
  readonly n: number;
  readonly cells: number;
  readonly cellM = CELL_SIZE_M;
  readonly sizeM: number;
  /** Terrain only (no water, no buildings); static. */
  readonly terrainWalk: Uint8Array;
  /** Pathing for humans (civilian fields, safety field, unit A*): terrain minus blocking structures, gates open. */
  readonly walkable: Uint8Array;
  /** Movement of humans: walkable minus closed gates. */
  readonly civWalk: Uint8Array;
  /** Zombie movement: walkable minus gates (the hunting field uses terrainWalk). */
  readonly zombieWalk: Uint8Array;
  /** Per cell: structure slot occupying it, -1 none. */
  readonly structAt: Int32Array;
  /** Per cell: zombie slow factor (wire). */
  readonly slowAt: Float32Array;
  /** Per cell: MG suppression lasts until this tick (exclusive). */
  readonly suppressUntil: Int32Array;
  readonly rng: Rng;
  readonly zombies = new AgentPool(AGENT_CAPACITY.zombies);
  readonly zombieCells: Uint16Array;
  readonly zt = new ZombieTraits(AGENT_CAPACITY.zombies);
  readonly civilians = new AgentPool(AGENT_CAPACITY.civilians);
  readonly civilianCells: Uint16Array;
  readonly ct = new CivilianTraits(AGENT_CAPACITY.civilians);
  readonly corpses = new Corpses();
  readonly routine: CivilianRoutine;
  /** Zombies per map cell, for separation, attacks and screams. */
  readonly zombieBuckets: CellBuckets;
  /** Civilians per 8 m cell, for the zombie target search. */
  readonly civilianHash: SpatialHash;
  /** Zombie counts and centroids per coarse noise cell (civilian perception, safety repulsion). */
  readonly density: ZombieDensity;
  readonly noise: NoiseField;
  /** Zombie hunting field towards the nearest human; structures count as passable (breakable). */
  readonly flow: FlowField;
  /** Terrain components (stranded victory, direct-target reachability). */
  readonly reach: Reach;
  readonly outbreak = new Outbreak();
  readonly zones: Zones;
  /** Shared flight field towards open shelters (GDD 7 Flucht). */
  readonly safety: SafetyField;
  /** Per map cell: infection density 0..255 (overlay, statistics; GDD 7 Infektion). */
  readonly infection: Uint8Array;
  readonly counters: SimCounters = {
    sheltered: 0,
    incubating: 0,
    civiliansDead: 0,
    zombiesKilled: 0,
    outbreakTick: -1,
    collateralKills: 0,
    soldiersLost: 0,
    budget: ECONOMY_M3.startBudget,
  };
  readonly units = new Units(UNIT_ENGINE.capacity);
  /** Squads per coarse cell, rebuilt every tick while squads exist (zombie target search). */
  readonly unitHash: SpatialHash;
  readonly planner: PathPlanner;
  readonly projectiles = new Projectiles(UNIT_ENGINE.projectileCapacity);
  readonly fx = new FxBuffer(UNIT_ENGINE.fxCapacity);
  readonly structures = new Structures();
  /** Orders, reserve bookkeeping and building integrity (no RTS). */
  readonly orders: Orders;
  /** Regiments on top of the orders (decision 2026-12-03). */
  readonly regiments = new Regiments(UNIT_ENGINE.capacity);
  /** Economy and population (missions only; inactive in free mode). */
  readonly eco: Economy;
  readonly mission = new Mission();
  readonly combat: CombatScratch;
  /** Victory, defeat and score inputs (missions only). */
  readonly result: MissionResult;
  /** Debrief statistics (GDD 10 Auswertung). */
  readonly stats: DebriefRecorder;
  /** Environment hazards (spores, gas, ground, mycelium, water) and puppeteer auras (GDD 7, 8). */
  readonly hazards: Hazards;
  readonly sewer: Sewer;
  readonly mutation = new Mutation();
  readonly research = new Research();
  readonly codex = new Codex();
  readonly expeditions = new Expeditions();
  /** Time of day, weather, wind (GDD 5, 7; M7). */
  readonly env: Environment;
  /** Building and ground fires, smoke (GDD 5 Feuer). */
  readonly fires: Fires;
  /** Light and sight factors per 8 m cell. */
  readonly light: LightField;
  /** Radio log (GDD 7 Funklog). */
  readonly radio: Radio;
  /** Damage factor per damage type against zombies: family weakness x research (DAMAGE_TYPES order). */
  readonly dmgFactor = new Float64Array(DAMAGE_TYPES.length).fill(1);
  /** Zombies with a per-second behaviour exist (horde/specials.ts runs). */
  specialsLive = false;
  /** Extended (M6) state is in use: folded into the hash from then on, so older worlds keep their hash. */
  extended = false;
  /** Zombie flow goals; set by the world after setup. */
  goals!: ZombieGoals;
  /** Set when squads appear or vanish. */
  unitsDirty = false;
  /** Slots allocated by the last placeAround call. */
  readonly placed: Int32Array;
  /** Set when civilians appear or vanish; the civilian hash is rebuilt then. */
  civiliansDirty = true;
  tick = 0;

  constructor(
    readonly map: CityMapData,
    seed: number,
  ) {
    const n = map.widthCells;
    this.n = n;
    this.cells = n * n;
    this.sizeM = n * CELL_SIZE_M;
    this.terrainWalk = new Uint8Array(this.cells);
    for (let i = 0; i < this.cells; i++) this.terrainWalk[i] = isWalkable(map.terrain[i] as number) ? 1 : 0;
    this.walkable = this.terrainWalk.slice();
    this.civWalk = this.terrainWalk.slice();
    this.zombieWalk = this.terrainWalk.slice();
    this.structAt = new Int32Array(this.cells).fill(-1);
    this.slowAt = new Float32Array(this.cells);
    this.suppressUntil = new Int32Array(this.cells);
    this.zombieCells = new Uint16Array(this.cells);
    this.civilianCells = new Uint16Array(this.cells);
    this.infection = new Uint8Array(this.cells);
    this.rng = createRng(deriveSeed(seed, SIM_STREAM));
    this.flow = new FlowField(n, this.terrainWalk);
    this.reach = new Reach(n, this.terrainWalk);
    this.routine = new CivilianRoutine(map, this.walkable, AGENT_CAPACITY.civilians);
    this.zombieBuckets = new CellBuckets(this.cells, AGENT_CAPACITY.zombies);
    this.civilianHash = new SpatialHash(this.sizeM, SPATIAL_HASH.cellM, AGENT_CAPACITY.civilians);
    this.noise = new NoiseField(this.sizeM);
    this.density = new ZombieDensity(this.sizeM, this.noise.cellM);
    this.zones = new Zones(n, this.noise.side, this.noise.cellM);
    this.safety = new SafetyField(this);
    this.unitHash = new SpatialHash(this.sizeM, this.noise.cellM, UNIT_ENGINE.capacity);
    this.planner = new PathPlanner(n, UNIT_ENGINE.capacity);
    this.combat = new CombatScratch(this);
    this.result = new MissionResult(this.density.side * this.density.side);
    this.stats = new DebriefRecorder(this.sizeM);
    this.eco = new Economy(map.buildings.count);
    this.orders = new Orders(map.buildings.count);
    this.placed = new Int32Array(Math.max(AGENT_CAPACITY.zombies, AGENT_CAPACITY.civilians));
    this.hazards = new Hazards(this);
    this.sewer = new Sewer(this);
    this.env = new Environment(seed);
    this.fires = new Fires(this);
    this.light = new LightField(this);
    this.radio = new Radio(map.sectors.count);
  }

  markExtended(): void {
    this.extended = true;
  }

  /** (x, y) in meters lies on the map. */
  inMap(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.sizeM && y < this.sizeM;
  }

  cellOf(x: number, y: number): number {
    const n = this.n;
    const cx = Math.min(Math.max(Math.floor(x / CELL_SIZE_M), 0), n - 1);
    const cy = Math.min(Math.max(Math.floor(y / CELL_SIZE_M), 0), n - 1);
    return cy * n + cx;
  }

  /** Raises the infection density of a cell (saturating). */
  markInfection(cell: number, amount: number): void {
    this.infection[cell] = Math.min(255, (this.infection[cell] as number) + amount);
  }

  /**
   * Places up to `count` agents on walkable cells around (x, y), filling each cell up to `cap` and moving
   * outwards ring by ring. Records the slots in `placed`. Returns the number placed.
   */
  placeAround(
    pool: AgentPool,
    cells: Uint16Array,
    cap: number,
    x: number,
    y: number,
    count: number,
    walk: Uint8Array = this.civWalk,
  ): number {
    const n = this.n;
    const c0 = this.cellOf(x, y);
    const cx = c0 % n;
    const cy = (c0 - cx) / n;
    let placed = 0;
    for (let r = 0; r < n && placed < count; r++) {
      for (let dy = -r; dy <= r && placed < count; dy++) {
        const yy = cy + dy;
        if (yy < 0 || yy >= n) continue;
        const step = dy === -r || dy === r ? 1 : 2 * r;
        for (let dx = -r; dx <= r && placed < count; dx += step) {
          const xx = cx + dx;
          if (xx < 0 || xx >= n) continue;
          const c = yy * n + xx;
          if (!walk[c]) continue;
          while ((cells[c] as number) < cap && placed < count) {
            const slot = pool.alloc();
            if (slot < 0) return placed;
            // Keep a margin so float32 rounding never moves the agent into a neighbor cell.
            pool.posX[slot] = (xx + 0.05 + 0.9 * this.rng.nextFloat()) * CELL_SIZE_M;
            pool.posY[slot] = (yy + 0.05 + 0.9 * this.rng.nextFloat()) * CELL_SIZE_M;
            pool.cell[slot] = c;
            cells[c] = (cells[c] as number) + 1;
            this.placed[placed++] = slot;
          }
        }
      }
    }
    return placed;
  }
}
