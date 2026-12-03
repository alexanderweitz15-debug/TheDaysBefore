// Command bar tab "Regiments": one card per regiment type with cost in the three resources.
import type { RegimentTypeId, ResourceId, UnitTypeId } from '../../core/commands';
import type { MissionView } from '../../core/types/mission';
import { RESOURCE_ORDER } from '../../data/hud-economy';
import { REGIMENT_GLYPH, REGIMENT_ORDER } from '../../data/hud-regiments';
import { REGIMENTS } from '../../data/regiments';
import { regimentDraft } from '../../render/view-state';
import { Glyph, ResourceIcon } from '../components/icons';
import { numberLocale, t } from '../i18n';
import { armRegiment, lackingResource } from '../tools/regiment-tool';

/** Cost line with icons; resources the stock cannot pay are marked. */
export function CostChips({
  cost,
  mission,
}: {
  cost: Record<ResourceId, number>;
  mission: MissionView | null;
}) {
  const fmt = new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: 0 });
  return (
    <span class="sz-cost">
      {RESOURCE_ORDER.filter((r) => cost[r] > 0).map((r) => {
        const short = mission !== null && cost[r] > (mission.resources[r]?.amount ?? 0);
        return (
          <span key={r} class={`sz-cost__chip sz-mono${short ? ' sz-cost__chip--short' : ''}`}>
            <ResourceIcon id={r} />
            {fmt.format(cost[r])}
            {short && <span aria-hidden="true">!</span>}
          </span>
        );
      })}
    </span>
  );
}

export function costText(cost: Record<ResourceId, number>): string {
  const fmt = new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: 0 });
  return RESOURCE_ORDER.filter((r) => cost[r] > 0)
    .map((r) => `${fmt.format(cost[r])} ${t(`res.${r}`)}`)
    .join(', ');
}

function composition(type: RegimentTypeId): string {
  const sq = REGIMENTS[type].squads[0] ?? {};
  return (Object.entries(sq) as [UnitTypeId, number][]).map(([u, n]) => `${n}x ${t(`unit.${u}`)}`).join(', ');
}

export function RegimentCards({ mission }: { mission: MissionView | null }) {
  const armed = regimentDraft.value?.type ?? null;
  return (
    <>
      {REGIMENT_ORDER.map((type) => {
        const spec = REGIMENTS[type];
        const cost = spec.cost[0] as Record<ResourceId, number>;
        const lacking = lackingResource(mission, cost);
        const hunt =
          spec.huntRadiusM > 0
            ? t('cmd.regiment.radius', { m: spec.huntRadiusM })
            : t('cmd.regiment.radiusCity');
        const tip = [
          t(`regiment.${type}`),
          t(`regiment.${type}.tip`),
          t('cmd.regiment.squads', { squads: composition(type) }),
          spec.garrison ? t('cmd.regiment.garrison') : t('cmd.regiment.free'),
          hunt,
          lacking ? t('cmd.regiment.lacking', { resource: t(`res.${lacking}`) }) : costText(cost),
        ].join('\n');
        return (
          <button
            key={type}
            type="button"
            class="sz-btn sz-cmd sz-cmd--regiment"
            aria-disabled={lacking ? 'true' : undefined}
            aria-pressed={armed === type}
            title={tip}
            data-tutorial-id={`cmd-regiment-${type}`}
            onClick={() => !lacking && armRegiment(type)}
          >
            <Glyph id={REGIMENT_GLYPH[type]} />
            <span class="sz-cmd__label">{t(`regiment.${type}`)}</span>
            <CostChips cost={cost} mission={mission} />
          </button>
        );
      })}
    </>
  );
}
