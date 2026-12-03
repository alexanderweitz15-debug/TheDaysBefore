// Mutating horde (GDD 8): exposure, pressure, activation, effects, limits, vaccine penalty. Fixed seeds.
import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { MUTATIONS } from '../../core/types/research';
import { MUTATION_RULES, MUTATION_SPECS } from '../../data/mutations';
import { VACCINE } from '../../data/research';
import { DT_INDEX, hitZombie } from '../combat/explosion';
import { emptyWorld, zombieAt } from '../combat/test-fixtures';
import { missionWorld } from '../economy/test-fixtures';
import { ZT_WALKER } from '../horde/zombie-traits';
import type { CityWorld } from '../world';
import { MUT_MINE_SENSE, updateMutation } from './mutation';

const EVAL = MUTATION_RULES.evaluateEveryS * TICK_RATE;
const bit = (id: (typeof MUTATIONS)[number]): number => 1 << MUTATIONS.indexOf(id);

/** Deals `amount` damage of type dt per evaluation window step and evaluates `evals` times. */
function expose(w: CityWorld, dt: number, evals: number, amount = 1000): void {
  const s = w.s;
  for (let e = 0; e < evals; e++) {
    s.mutation.record(dt, amount);
    s.tick += EVAL;
    updateMutation(s, s.tick);
  }
}

function horde(w: CityWorld, n: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < n; k++)
    out.push(zombieAt(w, 400 + (k % 20) * 2, 400 + Math.floor(k / 20) * 2, ZT_WALKER));
  return out;
}

describe('mutating horde', () => {
  it('one-sided small arms build pressure and activate keratinized reproducibly', () => {
    const ticks: number[] = [];
    for (let rep = 0; rep < 2; rep++) {
      const w = missionWorld();
      horde(w, 200);
      const needed = Math.ceil(1 / MUTATION_RULES.pressurePerEvaluation);
      expose(w, DT_INDEX.smallArms, needed - 1);
      expect(w.s.mutation.activeMask).toBe(0);
      expect(w.s.mutation.pressure[MUTATIONS.indexOf('keratinized')]).toBeGreaterThan(0.8);
      expose(w, DT_INDEX.smallArms, 1);
      expect(w.s.mutation.activeMask).toBe(bit('keratinized'));
      ticks.push(w.mission().mutation.active[0]?.tick ?? -1);
    }
    expect(ticks[0]).toBe(ticks[1]);
  });

  it('mixed weapons below the threshold build no pressure', () => {
    const w = missionWorld();
    for (let e = 0; e < 12; e++) {
      w.s.mutation.record(DT_INDEX.smallArms, 350);
      w.s.mutation.record(DT_INDEX.explosive, 350);
      w.s.mutation.record(DT_INDEX.fire, 300);
      w.s.tick += EVAL;
      updateMutation(w.s, w.s.tick);
    }
    expect(Math.max(...w.s.mutation.pressure)).toBe(0);
  });

  it('the window forgets damage older than three minutes', () => {
    const w = missionWorld();
    w.s.mutation.record(DT_INDEX.fire, 1000);
    for (let e = 0; e <= MUTATION_RULES.windowS / MUTATION_RULES.evaluateEveryS; e++) {
      w.s.mutation.record(DT_INDEX.smallArms, 100);
      w.s.tick += EVAL;
      updateMutation(w.s, w.s.tick);
    }
    expect(w.s.mutation.exposure[DT_INDEX.fire]).toBe(0);
    expect(w.s.mutation.exposure[DT_INDEX.smallArms]).toBe(1);
  });

  it('on activation 25 % of the horde and every new zombie carry it, with its damage profile', () => {
    const w = missionWorld();
    const s = w.s;
    const ids = horde(w, 400);
    expose(w, DT_INDEX.smallArms, Math.ceil(1 / MUTATION_RULES.pressurePerEvaluation));
    const k = bit('keratinized');
    const carriers = ids.filter((i) => (s.zt.mut[i] as number) & k).length;
    expect(carriers / ids.length).toBeCloseTo(MUTATION_RULES.existingShare, 1);
    const z = zombieAt(w, 300, 300, ZT_WALKER);
    expect((s.zt.mut[z] as number) & k).toBe(k);
    const hp0 = s.zombies.hp[z] as number;
    hitZombie(s, z, 10, DT_INDEX.smallArms, -1);
    expect(hp0 - (s.zombies.hp[z] as number)).toBeCloseTo(
      10 * (MUTATION_SPECS.keratinized.damageTaken.smallArms ?? 1),
      4,
    );
    const hp1 = s.zombies.hp[z] as number;
    hitZombie(s, z, 10, DT_INDEX.fire, -1);
    expect(hp1 - (s.zombies.hp[z] as number)).toBeCloseTo(
      10 * (MUTATION_SPECS.keratinized.damageTaken.fire ?? 1),
      4,
    );
  });

  it('speed drawback applies to carriers (pressure proof)', () => {
    const w = missionWorld();
    const s = w.s;
    expose(w, DT_INDEX.explosive, Math.ceil(1 / MUTATION_RULES.pressurePerEvaluation));
    const z = zombieAt(w, 300, 300, ZT_WALKER);
    expect(s.zt.speedMul[z]).toBeCloseTo(MUTATION_SPECS.pressureProof.speedFactor ?? 1, 5);
  });

  it('at most maxActive mutations (normal 3)', () => {
    const w = missionWorld();
    // The window still holds the previous weapon for three minutes: run long enough per weapon.
    const n = Math.ceil(1 / MUTATION_RULES.pressurePerEvaluation) + 6;
    for (const dt of ['smallArms', 'fire', 'explosive', 'gas'] as const) expose(w, DT_INDEX[dt], n);
    expect(w.s.mutation.activeCount).toBe(MUTATION_RULES.maxActive.normal);
    expect(w.mission().mutation.active.map((a) => a.id)).toEqual([
      'keratinized',
      'fireSkin',
      'pressureProof',
    ]);
  });

  it('mine kills trigger mine sense: carriers do not set off mines', () => {
    const w = missionWorld();
    const s = w.s;
    for (let e = 0; e < Math.ceil(1 / MUTATION_RULES.pressurePerEvaluation); e++) {
      for (let k = 0; k < 10; k++) s.mutation.kill(true, false);
      s.tick += EVAL;
      updateMutation(s, s.tick);
    }
    expect(s.mutation.activeMask & MUT_MINE_SENSE).toBe(MUT_MINE_SENSE);
  });

  it('long wall contact triggers climbers, sniper kills trigger swarm sense', () => {
    const w = missionWorld();
    const s = w.s;
    for (let e = 0; e < Math.ceil(1 / MUTATION_RULES.pressurePerEvaluation); e++) {
      for (let k = 0; k < 10; k++) {
        s.mutation.wallSample(true);
        s.mutation.kill(false, true);
      }
      s.tick += EVAL;
      updateMutation(s, s.tick);
    }
    expect(s.mutation.activeMask).toBe(bit('climber') | bit('swarmSense'));
  });

  it('squad fire in a mission is measured by damage type', () => {
    const w = missionWorld();
    const s = w.s;
    const z = zombieAt(w, 300, 300, ZT_WALKER);
    hitZombie(s, z, 30, DT_INDEX.smallArms, -1);
    hitZombie(s, z, 10, DT_INDEX.fire, -1);
    s.tick = EVAL;
    updateMutation(s, s.tick);
    expect(s.mutation.exposure[DT_INDEX.smallArms]).toBeCloseTo(0.75, 6);
  });

  it('each mutation lowers the vaccine efficacy by 15 points', () => {
    const w = missionWorld();
    expect(w.s.research.vaccineEfficacy(w.s)).toBeCloseTo(VACCINE.baseEfficacy, 6);
    expose(w, DT_INDEX.smallArms, Math.ceil(1 / MUTATION_RULES.pressurePerEvaluation));
    expect(w.s.research.vaccineEfficacy(w.s)).toBeCloseTo(
      VACCINE.baseEfficacy - MUTATION_RULES.vaccinePenalty,
      6,
    );
  });

  it('pressure is hidden in the view without genome sequencing; exposure is shown', () => {
    const w = missionWorld();
    expose(w, DT_INDEX.smallArms, 2);
    const v = w.mission().mutation;
    expect(v.pressure.keratinized).toBe(0);
    expect(v.exposure.smallArms).toBe(1);
    w.s.research.genome = true;
    expect(w.mission().mutation.pressure.keratinized).toBeGreaterThan(0);
  });

  it('free mode does not mutate', () => {
    const w = emptyWorld();
    expose(w, DT_INDEX.smallArms, 20);
    expect(w.s.mutation.activeMask).toBe(0);
    expect(w.s.extended).toBe(false);
  });
});
