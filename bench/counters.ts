// Counter comparison (GDD 17 M6): every pathogen family has a different best counter.
// `pnpm tsx bench/counters.ts [family,...] [seed,...]` runs every regiment mix against every family on fixed seeds and
// prints the scores (formula in src/sim/combat/counter-scenario.ts). Exit 1 if a target counter is not the best by
// at least COUNTER_MIN_MARGIN on every seed.
import {
  COUNTER_FAMILIES,
  COUNTER_MIN_MARGIN,
  COUNTER_MIXES,
  COUNTER_SEEDS,
  COUNTER_TARGET,
  type CounterFamily,
  type CounterResult,
  rankCounters,
  runCounter,
} from '../src/sim/combat/counter-scenario';

const families = (process.argv[2]?.split(',') ?? COUNTER_FAMILIES) as CounterFamily[];
const seeds = process.argv[3]?.split(',').map(Number) ?? [...COUNTER_SEEDS];

let failed = 0;
const summary: string[] = [];
for (const family of families) {
  for (const seed of seeds) {
    const t0 = performance.now();
    const { sorted: rows, margin: m } = rankCounters(
      COUNTER_MIXES.map((mix) => runCounter(family, mix, seed)),
    );
    console.log(`\n${family} seed ${seed} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
    console.log('  mix          spent  kills  lost  inf  brk  left   score');
    for (const r of rows)
      console.log(
        `  ${r.mix.padEnd(11)} ${String(r.spent).padStart(6)} ${String(r.kills).padStart(6)} ${String(r.losses).padStart(5)} ${String(r.infected).padStart(4)} ${String(r.breakthroughs).padStart(4)} ${String(r.left).padStart(5)} ${r.score.toFixed(0).padStart(7)}`,
      );
    const [a, b] = rows as [CounterResult, CounterResult];
    const ok = a.mix === COUNTER_TARGET[family] && m >= COUNTER_MIN_MARGIN;
    if (!ok) failed++;
    summary.push(
      `${family.padEnd(9)} ${seed}  best ${a.mix.padEnd(11)} second ${b.mix.padEnd(11)} margin ${(m * 100).toFixed(1).padStart(6)} %  target ${COUNTER_TARGET[family]}${ok ? '' : '  FAIL'}`,
    );
  }
}
console.log(`\n${summary.join('\n')}`);
if (failed > 0) {
  console.log(`\n${failed} comparison(s) without the target counter ahead by ${COUNTER_MIN_MARGIN * 100} %`);
  process.exit(1);
}
