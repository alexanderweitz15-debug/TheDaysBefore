// Per-zombie combat state and per-type tables (GDD 8: types 1-15, 18 and patient zero). Type = pool.kind.
import { TICK_RATE } from '../../core/loop';
import { ZOMBIE_TYPES, type ZombieType } from '../../core/types/zones';
import { ZOMBIE_MOVEMENT } from '../../data/agents/horde';
import { NOISE } from '../../data/agents/noise';
import { PATIENT_ZERO } from '../../data/pathogens/viral';
import { SPECIAL_BEHAVIOUR, SPECIAL_TYPES, type SpecialTypeSpec } from '../../data/zombies/types';
import { ZOMBIE_TYPE_SPECS, type ZombieTypeSpec } from '../../data/zombies/viral-types';
import type { SimState } from '../state';
import { onDeathSpecial, onSpawnSpecial } from './specials';

export const ZT_WALKER = ZOMBIE_TYPES.indexOf('walker');
export const ZT_SPRINTER = ZOMBIE_TYPES.indexOf('sprinter');
export const ZT_SCREAMER = ZOMBIE_TYPES.indexOf('screamer');
export const ZT_COLOSSUS = ZOMBIE_TYPES.indexOf('colossus');
export const ZT_PATIENT_ZERO = ZOMBIE_TYPES.indexOf('patientZero');
export const ZT_BLOATER = ZOMBIE_TYPES.indexOf('bloater');
export const ZT_ACID_SPITTER = ZOMBIE_TYPES.indexOf('acidSpitter');
export const ZT_PLAGUE_HOST = ZOMBIE_TYPES.indexOf('plagueHost');
export const ZT_SPORE_CARRIER = ZOMBIE_TYPES.indexOf('sporeCarrier');
export const ZT_MYCELIUM = ZOMBIE_TYPES.indexOf('myceliumGrower');
export const ZT_FRUITING_BODY = ZOMBIE_TYPES.indexOf('fruitingBody');
export const ZT_HOST = ZOMBIE_TYPES.indexOf('host');
export const ZT_LARVA = ZOMBIE_TYPES.indexOf('larvaSwarm');
export const ZT_PUPPETEER = ZOMBIE_TYPES.indexOf('puppeteer');
export const ZT_GAS_WRAITH = ZOMBIE_TYPES.indexOf('gasWraith');
export const ZT_ARMOR_SKIN = ZOMBIE_TYPES.indexOf('armorSkin');
export const ZT_RAT = ZOMBIE_TYPES.indexOf('rat');
export const ZT_DOG = ZOMBIE_TYPES.indexOf('dog');
export const ZT_CROW = ZOMBIE_TYPES.indexOf('crow');

const specOf = (t: number): SpecialTypeSpec => {
  if (t === ZT_PATIENT_ZERO) return ZOMBIE_TYPE_SPECS.walker;
  const name = ZOMBIE_TYPES[t] as ZombieType;
  const spec =
    (ZOMBIE_TYPE_SPECS as Partial<Record<ZombieType, ZombieTypeSpec>>)[name] ?? SPECIAL_TYPES[name];
  if (!spec) throw new Error(`zombie type ${name} has no spec`);
  return spec;
};

const table = (f: (s: SpecialTypeSpec, t: number) => number): Float32Array =>
  Float32Array.from(ZOMBIE_TYPES, (_, t) => f(specOf(t), t));

/** Per type: speed m/s, max HP, damage per hit, ticks between hits, noise share 0..1, separation diameter. */
export const TYPE_SPEED = table((s, t) => (t === ZT_PATIENT_ZERO ? PATIENT_ZERO.speedMps : s.speedMps));
export const TYPE_HP = table((s, t) => (t === ZT_PATIENT_ZERO ? s.hp * PATIENT_ZERO.hpFactor : s.hp));
export const TYPE_DAMAGE = table((s) => s.attackDamage);
export const TYPE_ATTACK_TICKS = table((s) => Math.max(1, Math.round(TICK_RATE / s.attacksPerS)));
export const TYPE_NOISE_SHARE = table((s) => Math.min(1, NOISE.attraction * s.noiseWeight));
export const TYPE_DIAMETER = table((s) => 2 * s.radiusM);
/** Armor 0..1 (scaled by the damage type's penetration) and extra armor against small arms only. */
export const TYPE_ARMOR = table((s) => s.armor);
export const TYPE_SMALL_ARMS_ARMOR = table((s) => s.smallArmsArmor ?? 0);
/** Ranged attack reach (acid spitter), 0 none. */
export const TYPE_RANGED = table((s) => s.rangedM ?? 0);
/** Max damage of a single (non-area) hit: one larva of a swarm; 0 = uncapped. */
export const TYPE_HIT_CAP = table((s) => (s.swarmSize ? s.hp / s.swarmSize : 0));
/** Special types: snipers prefer them; base types are walkers, hosts, animals and SPECIAL_BEHAVIOUR.sniperSkips. */
export const TYPE_SPECIAL = Uint8Array.from(ZOMBIE_TYPES, (t) =>
  t === 'walker' ||
  t === 'host' ||
  t === 'rat' ||
  t === 'dog' ||
  t === 'crow' ||
  (SPECIAL_BEHAVIOUR.sniperSkips as readonly string[]).includes(t)
    ? 0
    : 1,
);
/** Drops a pathogen sample on death (missions). */
export const TYPE_SAMPLE = Uint8Array.from(ZOMBIE_TYPES, (t) =>
  (SPECIAL_BEHAVIOUR.sampleTypes as readonly string[]).includes(t) ? 1 : 0,
);
/** Type flags: sewer user, flies over walls, immune to gas, flees from squads. */
export const TF_SEWER = 1;
export const TF_FLY = 2;
export const TF_GAS_IMMUNE = 4;
export const TF_FLEES = 8;
export const TYPE_FLAGS = Uint8Array.from(ZOMBIE_TYPES, (_, t) => {
  const s = specOf(t);
  return (
    (s.usesSewer ? TF_SEWER : 0) |
    (s.fliesOverWalls ? TF_FLY : 0) |
    (s.gasImmune ? TF_GAS_IMMUNE : 0) |
    (s.auraM ? TF_FLEES : 0)
  );
});
/** Types with a per-second behaviour in horde/specials.ts. */
export const TYPE_ACTIVE = Uint8Array.from(ZOMBIE_TYPES, (_, t) => {
  const s = specOf(t);
  return s.sporeIntervalS || s.nestAfterS || s.contaminates || s.usesSewer || s.auraM ? 1 : 0;
});
export const TYPE_SPEC: readonly SpecialTypeSpec[] = ZOMBIE_TYPES.map((_, t) => specOf(t));

/** Per-zombie flags: rooted nest, climbs walls (mutation), flies over walls. */
export const ZF_ROOTED = 1;
export const ZF_CLIMB = 2;

export class ZombieTraits {
  /** Ticks until the next attack is possible. */
  readonly cooldown: Uint16Array;
  /** Scream speed boost lasts until this tick (exclusive). */
  readonly boostUntil: Int32Array;
  /** Screamers: next tick a scream is possible. */
  readonly screamAt: Int32Array;
  /** Squad slot chased (pool.target holds civilians), -1 none. */
  readonly unitTarget: Int32Array;
  /** ZF_* flags. */
  readonly flags: Uint8Array;
  /** Bit mask of carried mutations (MUTATIONS order). */
  readonly mut: Uint8Array;
  /** Speed factor (nests, mutations); 1 by default. */
  readonly speedMul: Float32Array;
  /** Next tick of the type's periodic action (spores, nest growth, sewer trip). */
  readonly nextAt: Int32Array;
  /** Type counter: seconds without target (mycelium), fruits grown (nest). */
  readonly counter: Int32Array;

  constructor(capacity: number) {
    this.cooldown = new Uint16Array(capacity);
    this.boostUntil = new Int32Array(capacity);
    this.screamAt = new Int32Array(capacity);
    this.unitTarget = new Int32Array(capacity).fill(-1);
    this.flags = new Uint8Array(capacity);
    this.mut = new Uint8Array(capacity);
    this.speedMul = new Float32Array(capacity).fill(1);
    this.nextAt = new Int32Array(capacity);
    this.counter = new Int32Array(capacity);
  }

  /** Extended state (M6), hashed only once in use. */
  hashArrays(hw: number): ArrayBufferView[] {
    return [
      this.flags.subarray(0, hw),
      this.mut.subarray(0, hw),
      this.speedMul.subarray(0, hw),
      this.nextAt.subarray(0, hw),
      this.counter.subarray(0, hw),
    ];
  }
}

/** Spawns one zombie of `type` on the nearest cell with room around (x, y). Returns the slot or -1. */
export function spawnZombie(s: SimState, x: number, y: number, type: number): number {
  if (s.placeAround(s.zombies, s.zombieCells, ZOMBIE_MOVEMENT.maxPerCell, x, y, 1, s.zombieWalk) !== 1)
    return -1;
  const i = s.placed[0] as number;
  initZombie(s, i, type);
  return i;
}

export function initZombie(s: SimState, i: number, type: number): void {
  s.zombies.kind[i] = type;
  s.zombies.hp[i] = TYPE_HP[type] as number;
  s.zt.cooldown[i] = 0;
  s.zt.boostUntil[i] = 0;
  s.zt.screamAt[i] = 0;
  s.zt.unitTarget[i] = -1;
  s.zt.flags[i] = 0;
  s.zt.mut[i] = 0;
  s.zt.speedMul[i] = 1;
  s.zt.nextAt[i] = 0;
  s.zt.counter[i] = 0;
  if (TYPE_ACTIVE[type] || s.mutation.activeMask !== 0) onSpawnSpecial(s, i, type);
  if (type === ZT_COLOSSUS)
    s.stats.moment('firstColossus', s.tick, s.zombies.posX[i] as number, s.zombies.posY[i] as number);
}

/** Removes a zombie. Leaves a corpse; it rises only where the family says so (fungal), never for fruiting bodies. */
export function killZombie(s: SimState, i: number): void {
  const z = s.zombies;
  if (!z.alive[i]) return;
  onDeathSpecial(s, i, z.kind[i] as number);
  const c = z.cell[i] as number;
  s.zombieCells[c] = (s.zombieCells[c] as number) - 1;
  const kind = z.kind[i] as number;
  const rise = kind === ZT_FRUITING_BODY ? -1 : s.outbreak.killedRiseTick(s.rng, s.tick);
  s.corpses.add(z.posX[i] as number, z.posY[i] as number, s.outbreak.familyIndex, rise);
  s.outbreak.onZombieKilled(i, s.tick);
  z.release(i);
  s.counters.zombiesKilled++;
}
