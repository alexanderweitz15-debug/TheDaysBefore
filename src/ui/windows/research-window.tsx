// Research window (GDD 6 Forschung in der Mission, 14 Fenster): samples, vaccine, queue, projects per branch.
import type { CommandSink } from '../../core/types/app';
import type { MissionView } from '../../core/types/mission';
import { RESEARCH_BRANCHES, SAMPLE_FAMILIES } from '../../data/research-ui';
import { palette, toCss } from '../../render/palette';
import { clock, hasKey, numberLocale, t, tryT } from '../i18n';

const LOCAL_PLAYER = 0;

export function ResearchWindow({ mission, commands }: { mission: MissionView; commands: CommandSink }) {
  const r = mission.research;
  if (!r) return null;
  const fmt = new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: 0 });
  const anyRunning = r.projects.some((p) => p.state === 'running');
  const send = (projectId: string, queue: boolean): void =>
    commands.submit({ playerId: LOCAL_PLAYER, type: 'SetResearch', payload: { projectId, queue } });
  const hasSamples = SAMPLE_FAMILIES.some((f) => (r.samples[f] ?? 0) > 0);
  return (
    <div class="sz-research" data-tutorial-id="research-window">
      <section>
        <h3>{t('research.points')}</h3>
        <p class="sz-mono">{t('supply.coverage', { pct: fmt.format(mission.supply.research * 100) })}</p>
      </section>
      <section>
        <h3>{t('research.samples')}</h3>
        {hasSamples ? (
          <ul class="sz-research__samples">
            {SAMPLE_FAMILIES.map((f) => {
              const n = r.samples[f] ?? 0;
              if (n === 0) return null;
              const inf = palette.infection[f];
              return (
                <li key={f} class="sz-badge" style={{ borderColor: toCss(inf.color) }}>
                  <span
                    class="sz-research__chip"
                    style={{ background: toCss(inf.color) }}
                    aria-hidden="true"
                  />
                  {t(`codex.${f}.title`)} <span class="sz-mono">{n}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p class="sz-dim">{t('research.samples.none')}</p>
        )}
      </section>
      <section data-tutorial-id="research-vaccine">
        <h3>{t('research.vaccine')}</h3>
        <p>{t(`research.vaccine.stage.${r.vaccineStage}`)}</p>
        <div class="sz-research__row">
          <span>{t('research.vaccine.efficacy')}</span>
          <span class="sz-mono">{Math.round(r.vaccineEfficacy * 100)} %</span>
        </div>
        <div class="sz-bar" aria-hidden="true">
          <div class="sz-bar__fill" style={{ width: `${Math.min(1, r.vaccineEfficacy) * 100}%` }} />
        </div>
        <div class="sz-research__row">
          <span>{t('research.vaccine.share')}</span>
          <span class="sz-mono">{Math.round(r.vaccinatedShare * 100)} %</span>
        </div>
      </section>
      <section>
        <h3>{t('research.queue')}</h3>
        {r.queue.length === 0 ? (
          <p class="sz-dim">{t('research.queue.empty')}</p>
        ) : (
          <ol>
            {r.queue.map((id, i) => (
              <li key={`${id}-${i}`}>{tryT(`research.${id}`)}</li>
            ))}
          </ol>
        )}
      </section>
      {RESEARCH_BRANCHES.map((b) => {
        const list = r.projects.filter((p) => p.branch === b);
        if (list.length === 0) return null;
        return (
          <section key={b}>
            <h3>{t(`research.branch.${b}`)}</h3>
            <ul class="sz-research__list">
              {list.map((p) => (
                <li
                  key={p.id}
                  class={`sz-research__item sz-research__item--${p.state}`}
                  data-tutorial-id={`research-${p.id}`}
                >
                  <div class="sz-research__row">
                    <strong>{tryT(`research.${p.id}`)}</strong>
                    <span class="sz-badge">{t(`research.state.${p.state}`)}</span>
                  </div>
                  {hasKey(`research.${p.id}.desc`) && <p class="sz-dim">{tryT(`research.${p.id}.desc`)}</p>}
                  <p class="sz-dim sz-mono">
                    {t('research.cost')}: {p.cost} · {t('research.duration')}: {clock(p.durationS)}
                  </p>
                  {p.state === 'running' && (
                    <div
                      class="sz-bar"
                      role="progressbar"
                      aria-valuenow={Math.round(p.progress * 100)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div class="sz-bar__fill" style={{ width: `${Math.min(1, p.progress) * 100}%` }} />
                    </div>
                  )}
                  {p.state === 'available' && (
                    <button
                      type="button"
                      class="sz-btn sz-btn--compact"
                      onClick={() => send(p.id, anyRunning)}
                    >
                      {anyRunning ? t('research.enqueue') : t('research.start')}
                    </button>
                  )}
                  {p.state === 'locked' && <p class="sz-dim">{t('research.locked.tip')}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
