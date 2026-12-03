// Mutation panel (GDD 8, 14): active mutations of the horde; pressure bars only with research "genomeSequencing".
import type { SimView } from '../../core/types/app';
import { MUTATIONS } from '../../core/types/research';
import { MUTATION_PRESSURE_MIN, MUTATION_PRESSURE_WARN, PRESSURE_BAR_RESEARCH } from '../../data/hud';
import { t } from '../i18n';
import { usePoll } from './use-poll';

export function MutationPanel({ sim }: { sim: SimView }) {
  usePoll(500);
  const m = sim.mission;
  if (!m?.mutation) return null;
  const { active, pressure, maxActive } = m.mutation;
  const known = m.research.projects.some((p) => p.id === PRESSURE_BAR_RESEARCH && p.state === 'done');
  const activeIds = new Set(active.map((a) => a.id));
  const rising = known
    ? MUTATIONS.filter((id) => !activeIds.has(id) && pressure[id] >= MUTATION_PRESSURE_MIN).sort(
        (a, b) => pressure[b] - pressure[a],
      )
    : [];
  return (
    <section class="sz-panel sz-mutation" data-tutorial-id="hud-mutation" title={t('hud.mutation.tip')}>
      <h3>
        {t('hud.mutation')}{' '}
        <span class="sz-mono sz-mutation__slots">
          {t('hud.mutation.slots', { n: active.length, max: maxActive })}
        </span>
      </h3>
      {active.length === 0 && <p class="sz-mutation__none">{t('hud.mutation.none')}</p>}
      <ul>
        {active.map((a) => (
          <li key={a.id} class="sz-mutation__active">
            <span aria-hidden="true">▲</span> {t(`codex.${a.id}.title`)}
          </li>
        ))}
        {rising.map((id) => (
          <li key={id} aria-label={`${t(`codex.${id}.title`)} ${Math.round(pressure[id] * 100)} %`}>
            <span>{t(`codex.${id}.title`)}</span>
            <span class="sz-mono">{Math.round(pressure[id] * 100)} %</span>
            <div class="sz-bar" aria-hidden="true">
              <div
                class={`sz-bar__fill${pressure[id] >= MUTATION_PRESSURE_WARN ? ' sz-level--warn' : ''}`}
                style={{ width: `${Math.min(1, pressure[id]) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      {!known && <p class="sz-mutation__none">{t('hud.mutation.unknown')}</p>}
    </section>
  );
}
