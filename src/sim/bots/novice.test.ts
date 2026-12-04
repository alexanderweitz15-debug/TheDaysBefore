// M5d: a player without prior knowledge wins after the tutorial. The novice bot uses only what lessons 1 and 2
// teach and must win lesson 1, lesson 2 and Quellbach (normal) on the scenario seed and one more seed.
import { describe, expect, it } from 'vitest';
import { playMission } from './harness';
import { NoviceBot } from './novice';
import { MAX_S, NOVICE_SETUP } from './setups';

describe('novice bot wins after the tutorial', () => {
  for (const { name, def, opts } of NOVICE_SETUP) {
    for (const seed of [def.seed, def.seed + 1]) {
      it(`${name}, seed ${seed}`, { timeout: 120_000 }, () => {
        const run = playMission(def, seed, new NoviceBot(opts), MAX_S);
        expect(run.outcome?.result, JSON.stringify(run)).toBe('victory');
      });
    }
  }
});
