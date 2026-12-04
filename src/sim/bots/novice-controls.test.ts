// M5d controls for the novice bot: waiting does not win Quellbach, and the deliberate mistake (every regiment on
// one map edge) loses lesson 2 or wins it with less than half the score of the tutorial strategy on the same seeds.
import { describe, expect, it } from 'vitest';
import { IDLE_BOT, playMission } from './harness';
import { NoviceBot } from './novice';
import { MAX_S, NOVICE_SETUP, Q } from './setups';

/** A bad strategy that still wins must score below this share of the tutorial strategy. */
const CLEARLY_WORSE = 0.5;

describe('novice bot controls', () => {
  for (const seed of [Q.seed, Q.seed + 1]) {
    it(`doing nothing loses Quellbach, seed ${seed}`, { timeout: 120_000 }, () => {
      const run = playMission(Q, seed, IDLE_BOT, MAX_S);
      expect(run.outcome?.result, JSON.stringify(run)).toBe('defeat');
    });
  }

  // Lesson 1 is a shelter lesson (regiment placement barely matters), so the mistake is checked on lesson 2.
  const l2 = NOVICE_SETUP[1];
  if (!l2) throw new Error('lesson 2 setup missing');
  for (const seed of [l2.def.seed, l2.def.seed + 1]) {
    it(`all regiments on the west edge lose or win lesson 2 clearly worse, seed ${seed}`, {
      timeout: 120_000,
    }, () => {
      const good = playMission(l2.def, seed, new NoviceBot(l2.opts), MAX_S);
      const bad = playMission(l2.def, seed, new NoviceBot({ ...l2.opts, strategy: 'edge' }), MAX_S);
      expect(good.outcome?.result).toBe('victory');
      const msg = JSON.stringify({ good, bad });
      if (bad.outcome?.result === 'victory') expect(bad.score, msg).toBeLessThan(good.score * CLEARLY_WORSE);
    });
  }
});
