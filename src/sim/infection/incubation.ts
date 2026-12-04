// Infection progress (GDD 4 step 12): incubating civilians turn, corpses rise, patient zero starts the outbreak,
// the infection density field follows the horde.
import { TICK_RATE } from '../../core/loop';
import { DAMAGE_TYPES } from '../../core/types/research';
import { ZOMBIE_TYPES, type ZombieType } from '../../core/types/zones';
import { ENVIRONMENT, FAMILY_ORDER } from '../../data/pathogens/families';
import { INFECTION_FIELD } from '../../data/pathogens/viral';
import { ANIMALS } from '../../data/zombies/types';
import { spawnZombie, ZT_GAS_WRAITH, ZT_PATIENT_ZERO } from '../horde/zombie-traits';
import { ANGLE_UNITS, cosU, sinU } from '../math/trig';
import type { SimState } from '../state';
import { removeCivilian } from './attack';
import { HZ_GAS } from './hazards';
import { FAMILY_VIRAL } from './outbreak';
import { seedSewer } from './sewer';

/** Family setup at the outbreak: weaknesses, gas leak, sewer seed, infected animals (missions). */
function familySetup(s: SimState, x: number, y: number): void {
  const o = s.outbreak;
  o.x = x;
  o.y = y;
  const f = o.spec;
  if (o.familyIndex !== FAMILY_VIRAL) s.markExtended();
  for (let dt = 0; dt < DAMAGE_TYPES.length; dt++) {
    const w = (f.weakness as Partial<Record<string, number>>)[DAMAGE_TYPES[dt] as string];
    if (w !== undefined) s.dmgFactor[dt] = (s.dmgFactor[dt] as number) * w;
  }
  if (f.routes.includes('gas')) {
    s.hazards.leakUntil = s.tick + ENVIRONMENT.chemicalLeak.durationS * TICK_RATE;
    s.hazards.nextLeak = s.tick;
  }
  if (f.routes.includes('sewer')) seedSewer(s, x, y);
  if (!s.mission.active) return;
  // GDD 8 type 18: infected animals carry the family's pathogen; they turn up once it has reached the animals
  // (missions only, free mode keeps the M2 outbreak).
  const name = FAMILY_ORDER[o.familyIndex] as keyof typeof ANIMALS.mix;
  if (!ANIMALS.mix[name] || ANIMALS.perOutbreak <= 0) return;
  s.markExtended();
  o.animalsAt = s.tick + Math.floor(ANIMALS.releaseAfterS * TICK_RATE);
}

/** Releases the infected animals of the outbreak around its site once their time has come. */
function releaseAnimals(s: SimState): void {
  const o = s.outbreak;
  if (o.animalsAt < 0 || s.tick < o.animalsAt) return;
  o.animalsAt = -1;
  const name = FAMILY_ORDER[o.familyIndex] as keyof typeof ANIMALS.mix;
  const mix = ANIMALS.mix[name] as Partial<Record<ZombieType, number>> | undefined;
  if (!mix) return;
  const kinds = Object.keys(mix) as ZombieType[];
  let total = 0;
  for (const k of kinds) total += mix[k] as number;
  for (let a = 0; a < ANIMALS.perOutbreak; a++) {
    let r = s.rng.nextFloat() * total;
    let type = ZOMBIE_TYPES.indexOf(kinds[0] as ZombieType);
    for (const k of kinds) {
      r -= mix[k] as number;
      if (r < 0) {
        type = ZOMBIE_TYPES.indexOf(k);
        break;
      }
    }
    const ang = s.rng.nextInt(0, ANGLE_UNITS);
    const d = ANIMALS.spreadM * s.rng.nextFloat();
    const ax = Math.min(Math.max(o.x + cosU(ang) * d, 1), s.sizeM - 1);
    const ay = Math.min(Math.max(o.y + sinU(ang) * d, 1), s.sizeM - 1);
    spawnZombie(s, ax, ay, type);
  }
}

/** StartOutbreak: patient zero at the nearest walkable cell. Ignored once an outbreak runs. */
export function startOutbreak(s: SimState, x: number, y: number): boolean {
  const o = s.outbreak;
  if (o.started) return false;
  const slot = spawnZombie(s, x, y, ZT_PATIENT_ZERO);
  if (slot < 0) return false;
  o.startTick = s.tick;
  o.pzSlot = slot;
  familySetup(s, x, y);
  s.counters.outbreakTick = s.tick;
  s.markInfection(s.zombies.cell[slot] as number, INFECTION_FIELD.turn);
  s.stats.moment('outbreak', s.tick, x, y);
  s.stats.squadsAtOutbreak = s.units.count;
  return true;
}

/** Type of a turning human; chemical: inside a gas cloud a gas wraith with wraithChance. */
function turnType(s: SimState, x: number, y: number, tick: number): number {
  const o = s.outbreak;
  if (
    o.spec.routes.includes('gas') &&
    s.hazards.active &&
    s.hazards.at(HZ_GAS, x, y) >= ENVIRONMENT.wraithGasLevel &&
    s.rng.nextFloat() < ENVIRONMENT.wraithChance
  )
    return ZT_GAS_WRAITH;
  return o.pickType(s.rng, tick);
}

export function advanceInfection(s: SimState): void {
  releaseAnimals(s);
  const c = s.civilians;
  const turn = s.ct.turnTick;
  const tick = s.tick;
  for (let j = 0; j < c.highWater; j++) {
    if (!c.alive[j]) continue;
    const t = turn[j] as number;
    if (t < 0 || t > tick) continue;
    const x = c.posX[j] as number;
    const y = c.posY[j] as number;
    const z = s.ct.zone[j] as number;
    s.markInfection(c.cell[j] as number, INFECTION_FIELD.turn);
    removeCivilian(s, j);
    // Turning inside a shelter breaks the zone open (GDD 7).
    if (z >= 0) {
      s.zones.breach(s, z);
      s.stats.moment('firstZoneBreached', tick, x, y);
    }
    spawnZombie(s, x, y, turnType(s, x, y, tick));
  }
  const d = s.corpses;
  const p = d.pool;
  for (let k = 0; k < p.highWater; k++) {
    if (!p.alive[k]) continue;
    const t = d.riseTick[k] as number;
    if (t < 0 || t > tick) continue;
    spawnZombie(
      s,
      p.posX[k] as number,
      p.posY[k] as number,
      s.outbreak.corpseType(s.rng, tick, p.kind[k] as number),
    );
    p.release(k);
  }
  if (tick % TICK_RATE === 0 && s.outbreak.started) {
    const zc = s.zombieCells;
    for (let cell = 0; cell < zc.length; cell++) {
      const m = zc[cell] as number;
      if (m === 0) continue;
      const v = Math.min(255, INFECTION_FIELD.base + m * INFECTION_FIELD.perZombie);
      if (v > (s.infection[cell] as number)) s.infection[cell] = v;
    }
  }
}
