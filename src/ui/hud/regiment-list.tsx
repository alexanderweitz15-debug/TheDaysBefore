// Regiment list (left, under the top bar): type, level, strength, status, Hold / Seek & Destroy, upgrade, disband.
import type { RegimentMode, ResourceId } from '../../core/commands';
import type { CommandSink, SimView } from '../../core/types/app';
import type { RegimentView } from '../../core/types/regiments';
import { MAX_REGIMENT_LEVEL, REGIMENT_GLYPH, REGIMENT_MODES, REGIMENT_WEAK } from '../../data/hud-regiments';
import { REGIMENTS } from '../../data/regiments';
import { jumpCamera } from '../../render/view-state';
import { Glyph } from '../components/icons';
import { t } from '../i18n';
import { lackingResource } from '../tools/regiment-tool';
import { disbandConfirm, regimentsCollapsed, sidePanel } from '../ui-state';
import { CostChips, costText } from './regiment-cards';
import { usePoll } from './use-poll';

const LOCAL_PLAYER = 0;
const STATUS_MARK: Record<RegimentView['status'], string> = {
  moving: '→',
  holding: '●',
  hunting: '◆',
  broken: '×',
  expedition: '↗',
};

/** Map point of the post in meters. */
export function postPoint(sim: SimView, r: RegimentView): { x: number; y: number } {
  const m = sim.map;
  const b = r.post.buildingId;
  if (m && b >= 0 && b < m.buildings.count)
    return {
      x: ((m.buildings.x[b] as number) + (m.buildings.w[b] as number) / 2) * m.cellSizeM,
      y: ((m.buildings.y[b] as number) + (m.buildings.h[b] as number) / 2) * m.cellSizeM,
    };
  return { x: r.post.x, y: r.post.y };
}

export function RegimentList({ sim, commands }: { sim: SimView; commands: CommandSink }) {
  usePoll();
  const shifted = sidePanel.value !== null;
  const collapsed = regimentsCollapsed.value;
  const regiments = sim.mission?.regiments ?? [];
  const send = (type: 'SetRegimentMode' | 'UpgradeRegiment' | 'DisbandRegiment', payload: object): void =>
    commands.submit({ playerId: LOCAL_PLAYER, type, payload } as Parameters<CommandSink['submit']>[0]);
  return (
    <aside
      class={`sz-panel sz-regs${shifted ? ' sz-regs--shifted' : ''}`}
      data-tutorial-id="regiment-list"
      aria-label={t('regiment.title')}
    >
      <button
        type="button"
        class="sz-regs__head"
        aria-expanded={!collapsed}
        title={t('regiment.fold')}
        onClick={() => (regimentsCollapsed.value = !collapsed)}
      >
        <span>{t('regiment.title')}</span>
        <span class="sz-mono">{regiments.length}</span>
      </button>
      {!collapsed && regiments.length === 0 && <p class="sz-dim">{t('regiment.empty')}</p>}
      {!collapsed && (
        <ul>
          {regiments.map((r) => {
            const spec = REGIMENTS[r.type];
            const next = r.level < MAX_REGIMENT_LEVEL ? spec.cost[r.level] : undefined;
            const lacking = next ? lackingResource(sim.mission, next as Record<ResourceId, number>) : null;
            const weak = r.strength < REGIMENT_WEAK || r.status === 'broken';
            const pct = Math.round(r.strength * 100);
            return (
              <li
                key={r.id}
                class={`sz-reg sz-reg--${r.status}${weak ? ' sz-reg--weak' : ''}`}
                data-tutorial-id={`regiment-${r.id}`}
              >
                <button
                  type="button"
                  class="sz-reg__title"
                  title={t('regiment.jump')}
                  onClick={() => {
                    const p = postPoint(sim, r);
                    jumpCamera(p.x, p.y);
                  }}
                >
                  <Glyph id={REGIMENT_GLYPH[r.type]} size={18} />
                  <span>{t(`regiment.${r.type}`)}</span>
                  <span class="sz-reg__status">
                    <span aria-hidden="true">{STATUS_MARK[r.status]}</span> {t(`regiment.status.${r.status}`)}
                  </span>
                </button>
                <div class="sz-reg__meta sz-mono">
                  <span title={t('regiment.level', { level: r.level })}>
                    {'●'.repeat(r.level)}
                    <span class="sz-dim">{'○'.repeat(MAX_REGIMENT_LEVEL - r.level)}</span>{' '}
                    {t('regiment.level', { level: r.level })}
                  </span>
                  <span title={t('regiment.kills', { n: r.kills })}>
                    {t('regiment.kills', { n: r.kills })}
                  </span>
                </div>
                <div
                  class="sz-bar"
                  role="progressbar"
                  aria-label={t('regiment.strength', { pct })}
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  title={t('regiment.strength', { pct })}
                >
                  <div class={`sz-bar__fill${weak ? ' sz-level--crit' : ''}`} style={{ width: `${pct}%` }} />
                </div>
                <fieldset class="sz-reg__modes" data-tutorial-id={`regiment-mode-${r.id}`}>
                  <legend class="sz-sr">{t('regiment.mode')}</legend>
                  {REGIMENT_MODES.map((m: RegimentMode) => (
                    <button
                      key={m}
                      type="button"
                      class="sz-btn sz-btn--compact"
                      aria-pressed={r.mode === m}
                      title={t(`regiment.mode.${m}.tip`)}
                      onClick={() => r.mode !== m && send('SetRegimentMode', { regimentId: r.id, mode: m })}
                    >
                      <Glyph id={m === 'hold' ? 'modeHold' : 'modeSeekDestroy'} size={14} />{' '}
                      {m === 'seekDestroy' ? t('regiment.mode.short.seekDestroy') : t(`regiment.mode.${m}`)}
                    </button>
                  ))}
                </fieldset>
                <div class="sz-reg__actions">
                  <button
                    type="button"
                    class="sz-btn sz-btn--compact"
                    aria-disabled={!next || lacking ? 'true' : undefined}
                    title={
                      next
                        ? `${t('regiment.upgrade.cost', { level: r.level + 1, cost: costText(next as Record<ResourceId, number>) })}${lacking ? `\n${t('cmd.regiment.lacking', { resource: t(`res.${lacking}`) })}` : ''}`
                        : t('regiment.upgrade.max')
                    }
                    data-tutorial-id={`regiment-upgrade-${r.id}`}
                    onClick={() => next && !lacking && send('UpgradeRegiment', { regimentId: r.id })}
                  >
                    {next ? (
                      <>
                        {t('regiment.upgrade')}{' '}
                        <CostChips cost={next as Record<ResourceId, number>} mission={sim.mission} />
                      </>
                    ) : (
                      t('regiment.upgrade.max')
                    )}
                  </button>
                  {disbandConfirm.value === r.id ? (
                    <span class="sz-reg__confirm" role="alertdialog" aria-label={t('regiment.disband.ask')}>
                      <span>{t('regiment.disband.ask')}</span>
                      <button
                        type="button"
                        class="sz-btn sz-btn--compact sz-btn--danger"
                        data-tutorial-id={`regiment-disband-yes-${r.id}`}
                        onClick={() => {
                          disbandConfirm.value = null;
                          send('DisbandRegiment', { regimentId: r.id });
                        }}
                      >
                        {t('regiment.disband.yes')}
                      </button>
                      <button
                        type="button"
                        class="sz-btn sz-btn--compact"
                        onClick={() => (disbandConfirm.value = null)}
                      >
                        {t('regiment.disband.no')}
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      class="sz-btn sz-btn--compact sz-btn--danger"
                      data-tutorial-id={`regiment-disband-${r.id}`}
                      onClick={() => (disbandConfirm.value = r.id)}
                    >
                      {t('regiment.disband')}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
