// Compact panel while a regiment is being placed: cost, mode (Hold default), target info and hint.
import type { ResourceId } from '../../core/commands';
import type { SimView } from '../../core/types/app';
import { REGIMENT_MODES } from '../../data/hud-regiments';
import { REGIMENTS } from '../../data/regiments';
import { placeHover, regimentDraft } from '../../render/view-state';
import { t } from '../i18n';
import { checkPlacement, setDraftMode } from '../tools/regiment-tool';
import { cancelTool } from '../tools/zone-tools';
import { CostChips } from './regiment-cards';
import { usePoll } from './use-poll';

export function RegimentDialog({ sim }: { sim: SimView }) {
  usePoll(100);
  const d = regimentDraft.value;
  if (!d) return null;
  const spec = REGIMENTS[d.type];
  const check = checkPlacement(sim, d.type);
  const hovering = Number.isFinite(placeHover.x);
  const reason = check.params?.resource
    ? t(check.key, { resource: t(`res.${check.params.resource as ResourceId}`) })
    : check.room
      ? `${t('regiment.place.floors', { floors: check.room.floors, squads: check.room.capacity, free: check.room.free })}${check.ok ? '' : ` ${t(check.key)}`}`
      : t(check.key);
  return (
    <section
      class="sz-panel sz-regdlg"
      data-tutorial-id="regiment-dialog"
      aria-label={t(`regiment.${d.type}`)}
    >
      <header>
        <h3>{t(`regiment.${d.type}`)}</h3>
        <CostChips cost={spec.cost[0] as Record<ResourceId, number>} mission={sim.mission} />
        <button type="button" class="sz-btn sz-btn--compact" onClick={() => cancelTool()}>
          {t('regiment.place.cancel')}
        </button>
      </header>
      <p class="sz-regdlg__hint">{t(spec.garrison ? 'tool.regiment.building' : 'tool.regiment.spot')}</p>
      <fieldset class="sz-context__group" data-tutorial-id="regiment-draft-mode">
        <legend class="sz-hud__label">{t('regiment.mode')}</legend>
        {REGIMENT_MODES.map((m) => (
          <button
            key={m}
            type="button"
            class="sz-btn sz-btn--compact"
            aria-pressed={d.mode === m}
            title={t(`regiment.mode.${m}.tip`)}
            data-tutorial-id={`regiment-draft-${m}`}
            onClick={() => setDraftMode(m)}
          >
            {t(`regiment.mode.${m}`)}
          </button>
        ))}
      </fieldset>
      <p class={`sz-mono sz-regdlg__info${hovering && !check.ok ? ' sz-level--crit' : ''}`}>{reason}</p>
    </section>
  );
}
