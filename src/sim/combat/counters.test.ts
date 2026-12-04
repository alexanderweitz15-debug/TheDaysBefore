// Counter comparison (GDD 17 M6): every family has a different best counter; one-sided weapons mutate the horde,
// mixed weapons do not. Scenario and score in counter-scenario.ts; the full table (both seeds) via bench/counters.ts.
import { describe, expect, it } from 'vitest';
import { MUTATIONS } from '../../core/types/research';
import {
  COUNTER_FAMILIES,
  COUNTER_MIN_MARGIN,
  COUNTER_MIXES,
  COUNTER_SEEDS,
  COUNTER_TARGET,
  rankCounters,
  runCounter,
} from './counter-scenario';

const SEED = COUNTER_SEEDS[0];

/** Open: snipers cannot reach the throughput of area weapons against a parasitic horde (decision pending). */
const OPEN = new Set(['parasitic']);

describe('counter comparison (fixed seed)', () => {
  for (const family of COUNTER_FAMILIES)
    (OPEN.has(family) ? it.fails : it)(
      `${family}: ${COUNTER_TARGET[family]} is the best counter by at least 10 %`,
      () => {
        const { sorted, margin } = rankCounters(COUNTER_MIXES.map((mix) => runCounter(family, mix, SEED)));
        expect(sorted[0]?.mix).toBe(COUNTER_TARGET[family]);
        expect(margin).toBeGreaterThanOrEqual(COUNTER_MIN_MARGIN);
      },
      300_000,
    );
});

describe('mutation under real fire (fixed seed)', () => {
  const opts = { mutation: true, durationS: 330 };
  it('one-sided small arms (machine guns) activate keratinized, mixed regiments activate nothing', () => {
    const one = runCounter('viral', 'machineGuns', SEED, opts);
    expect(one.mutations).toBe(1 << MUTATIONS.indexOf('keratinized'));
    expect(runCounter('viral', 'machineGuns', SEED, opts).mutations).toBe(one.mutations);
    expect(runCounter('viral', 'mixed', SEED, opts).mutations).toBe(0);
  }, 300_000);
});
