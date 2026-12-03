// Expedition window (GDD 6 Expeditionen, 14 Fenster): outskirts map, regiment, running expeditions.
import type { CommandSink, SimView } from '../../core/types/app';
import type { MissionView } from '../../core/types/mission';
import type { ExpeditionView } from '../../core/types/research';
import { RISK_BANDS } from '../../data/research-ui';
import { clock, hasKey, t, tryT } from '../i18n';
import { expeditionRegiment, expeditionTarget } from '../ui-state';

const LOCAL_PLAYER = 0;

export const riskLabel = (risk: number): 'low' | 'medium' | 'high' =>
  risk < RISK_BANDS.low ? 'low' : risk < RISK_BANDS.high ? 'medium' : 'high';

/** Event card of a running expedition with its decisions. Not blocking: the game keeps running. */
export function ExpeditionCard({
  expedition,
  commands,
}: {
  expedition: ExpeditionView;
  commands: CommandSink;
}) {
  const card = expedition.card;
  if (!card) return null;
  return (
    <section class="sz-panel sz-excard" data-tutorial-id="expedition-card" aria-label={t('expedition.card')}>
      <h3>{t('expedition.card.title', { id: expedition.id })}</h3>
      <p>{tryT(card.key)}</p>
      <div class="sz-excard__choices">
        {card.choices.map((c, i) => (
          <button
            key={c}
            type="button"
            class="sz-btn sz-btn--compact"
            data-tutorial-id={`expedition-choice-${i}`}
            onClick={() =>
              commands.submit({
                playerId: LOCAL_PLAYER,
                type: 'ExpeditionChoice',
                payload: { expeditionId: expedition.id, choice: i },
              })
            }
          >
            {tryT(c)}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Floating cards for all expeditions that wait for a decision. */
export function ExpeditionCards({ sim, commands }: { sim: SimView; commands: CommandSink }) {
  const list = (sim.mission?.expeditions ?? []).filter((e) => e.status === 'event' && e.card);
  if (list.length === 0) return null;
  return (
    <div class="sz-excards">
      {list.map((e) => (
        <ExpeditionCard key={e.id} expedition={e} commands={commands} />
      ))}
    </div>
  );
}

function regimentLabel(mission: MissionView, id: number): string {
  const r = mission.regiments.find((x) => x.id === id);
  return r ? `${tryT(`regiment.${r.type}`)} ${t('regiment.level', { level: r.level })}` : `#${id}`;
}

function Result({ e }: { e: ExpeditionView }) {
  const r = e.result;
  if (!r) return null;
  return (
    <dl class="sz-excard__result" aria-label={t('expedition.result')}>
      <div>
        <dt>{t('expedition.result.survivors')}</dt>
        <dd class="sz-mono">{r.survivors}</dd>
      </div>
      <div>
        <dt>{t('expedition.result.samples')}</dt>
        <dd class="sz-mono">{r.samples}</dd>
      </div>
      <div>
        <dt>{t('expedition.result.losses')}</dt>
        <dd class="sz-mono">{r.losses}</dd>
      </div>
      {Object.entries(r.resources).map(([k, v]) => (
        <div key={k}>
          <dt>{tryT(`res.${k}`)}</dt>
          <dd class="sz-mono">{v > 0 ? `+${v}` : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ExpeditionWindow({ mission, commands }: { mission: MissionView; commands: CommandSink }) {
  const target = expeditionTarget.value;
  const running = mission.expeditions ?? [];
  const outbreak = mission.phase !== 'farm';
  const targetView = (mission.expeditionTargets ?? []).find((tg) => tg.id === target);
  const regiments = mission.regiments.filter((r) => r.status !== 'broken' && r.status !== 'expedition');
  const chosen = regiments.find((r) => r.id === expeditionRegiment.value);
  const launch = (): void => {
    if (!target || !chosen) return;
    commands.submit({
      playerId: LOCAL_PLAYER,
      type: 'LaunchExpedition',
      payload: { targetId: target, regimentId: chosen.id },
    });
    expeditionRegiment.value = null;
  };
  return (
    <div class="sz-expedition" data-tutorial-id="expedition-window">
      {outbreak && <p class="sz-dim">{t('expedition.air')}</p>}
      <section>
        <h3>{t('expedition.map')}</h3>
        <div class="sz-exmap" data-tutorial-id="expedition-map">
          <span class="sz-exmap__city" aria-hidden="true" />
          {(mission.expeditionTargets ?? []).map((tg) => {
            const sel = target === tg.id;
            const busy = running.some((e) => e.targetId === tg.id && e.status !== 'returned');
            return (
              <button
                key={tg.id}
                type="button"
                disabled={!tg.available}
                title={`${t('expedition.duration')}: ${clock(tg.durationS)} · ${t('expedition.risk')}: ${t(`expedition.risk.${riskLabel(tg.risk)}`)} ${Math.round(tg.risk * 100)} %`}
                class={`sz-exmap__target${busy ? ' sz-exmap__target--busy' : ''}`}
                aria-pressed={sel}
                style={{ left: `${tg.x * 100}%`, top: `${tg.y * 100}%` }}
                data-tutorial-id={`expedition-target-${tg.id}`}
                onClick={() => {
                  expeditionTarget.value = tg.id;
                }}
              >
                {tryT(`expedition.target.${tg.id}`)}
              </button>
            );
          })}
        </div>
        <p class="sz-dim">
          {target
            ? hasKey(`expedition.target.${target}.desc`)
              ? tryT(`expedition.target.${target}.desc`)
              : ''
            : t('expedition.map.hint')}
        </p>
      </section>
      <section>
        <h3>{t('expedition.regiment')}</h3>
        <p class="sz-dim">{t('expedition.regiment.hint')}</p>
        {targetView && (
          <p class="sz-mono" data-tutorial-id="expedition-info">
            {t('expedition.duration')}: {clock(targetView.durationS)} · {t('expedition.risk')}:{' '}
            {t(`expedition.risk.${riskLabel(targetView.risk)}`)} {Math.round(targetView.risk * 100)} % ·{' '}
            {t('expedition.cost')}:{' '}
            {Object.entries(targetView.cost)
              .filter(([, v]) => v > 0)
              .map(([k, v]) => `${v} ${tryT(`res.${k}`)}`)
              .join(', ') || '–'}
          </p>
        )}
        {regiments.length === 0 && <p class="sz-dim">{t('expedition.regiment.none')}</p>}
        <ul class="sz-orderdlg__types">
          {regiments.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                class="sz-btn sz-btn--compact"
                aria-pressed={chosen?.id === r.id}
                data-tutorial-id={`expedition-regiment-${r.id}`}
                onClick={() => {
                  expeditionRegiment.value = r.id;
                }}
              >
                {tryT(`regiment.${r.type}`)}
              </button>
              <span class="sz-dim sz-mono">
                {t('regiment.level', { level: r.level })} ·{' '}
                {t('regiment.strength', { pct: Math.round(r.strength * 100) })}
              </span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          class="sz-btn sz-btn--primary"
          aria-disabled={!target || !chosen ? 'true' : undefined}
          title={!target ? t('expedition.target.none') : !chosen ? t('expedition.regiment.pick') : undefined}
          data-tutorial-id="expedition-launch"
          onClick={launch}
        >
          {t('expedition.launch')}
        </button>
      </section>
      <section>
        <h3>{t('expedition.running')}</h3>
        {running.length === 0 && <p class="sz-dim">{t('expedition.none')}</p>}
        <ul class="sz-expedition__list">
          {running.map((e) => (
            <li key={e.id}>
              <div class="sz-research__row">
                <strong>{tryT(`expedition.target.${e.targetId}`)}</strong>
                <span class="sz-dim">{regimentLabel(mission, e.regimentId)}</span>
                <span class="sz-badge">{t(`expedition.status.${e.status}`)}</span>
              </div>
              <div class="sz-research__row">
                <span>{t('expedition.risk')}</span>
                <span>
                  {t(`expedition.risk.${riskLabel(e.risk)}`)}{' '}
                  <span class="sz-mono">{Math.round(e.risk * 100)} %</span>
                </span>
              </div>
              <div
                class="sz-bar"
                role="progressbar"
                aria-valuenow={Math.round(e.progress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div class="sz-bar__fill" style={{ width: `${Math.min(1, e.progress) * 100}%` }} />
              </div>
              {e.status === 'event' && e.card && <ExpeditionCard expedition={e} commands={commands} />}
              <Result e={e} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
