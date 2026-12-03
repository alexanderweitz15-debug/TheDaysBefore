// Top bar, left: money (large), material and personnel as labeled blocks (icon, value, trend).
// Automatic supplies appear only as small warning symbols with a tooltip (decision 2026-12-03).
import type { ResourceId, SupplyId } from '../../core/commands';
import type { ResourceView } from '../../core/types/mission';
import {
  CRIT_FRACTION,
  RESOURCE_ORDER,
  SUPPLY_CRIT,
  SUPPLY_ORDER,
  SUPPLY_WARN,
  UNLIMITED_CAPACITY,
  WARN_FRACTION,
} from '../../data/hud-economy';
import { ResourceIcon } from '../components/icons';
import { numberLocale, t } from '../i18n';

export type Level = 'ok' | 'warn' | 'crit';

/** Critical colors (GDD 14): yellow at 25 % of capacity, red at 10 %; an empty stock is critical. */
export function levelOf(r: ResourceView): Level {
  if (r.capacity <= 0 || r.capacity >= UNLIMITED_CAPACITY) return r.amount <= 0 ? 'crit' : 'ok';
  const f = r.amount / r.capacity;
  return f <= CRIT_FRACTION ? 'crit' : f <= WARN_FRACTION ? 'warn' : 'ok';
}

export function supplyLevel(coverage: number): Level {
  return coverage < SUPPLY_CRIT ? 'crit' : coverage < SUPPLY_WARN ? 'warn' : 'ok';
}

export function ResourceBar({
  resources,
  supply,
}: {
  resources: Record<ResourceId, ResourceView>;
  supply: Record<SupplyId, number>;
}) {
  const fmt = new Intl.NumberFormat(numberLocale(), { maximumFractionDigits: 0 });
  const signed = new Intl.NumberFormat(numberLocale(), {
    maximumFractionDigits: 0,
    signDisplay: 'exceptZero',
  });
  const short = SUPPLY_ORDER.filter((id) => supplyLevel(supply[id] ?? 1) !== 'ok');
  return (
    <>
      <ul class="sz-resources" data-tutorial-id="hud-resources">
        {RESOURCE_ORDER.map((id) => {
          const r = resources[id];
          if (!r) return null;
          const level = levelOf(r);
          const trend = Math.round(r.perMin);
          const cap =
            r.capacity > 0 && r.capacity < UNLIMITED_CAPACITY
              ? `\n${t('hud.capacity', { value: fmt.format(r.capacity) })}`
              : '';
          return (
            <li
              key={id}
              class={`sz-res sz-level--${level}${id === 'money' ? ' sz-res--main' : ''}`}
              title={`${t(`res.${id}`)}\n${t(`res.${id}.tip`)}${cap}\n${t('hud.perMin', { value: signed.format(trend) })}`}
              data-tutorial-id={`hud-res-${id}`}
            >
              <span class="sz-res__label">
                <ResourceIcon id={id} />
                {t(`res.${id}`)}
              </span>
              <span class="sz-res__line">
                <span class="sz-mono sz-res__value">{fmt.format(r.amount)}</span>
                <span
                  class="sz-mono sz-res__trend"
                  data-sign={trend > 0 ? 'up' : trend < 0 ? 'down' : 'flat'}
                >
                  {trend > 0 ? '▲' : trend < 0 ? '▼' : ''}
                  {trend !== 0 && fmt.format(Math.abs(trend))}
                </span>
              </span>
              {level !== 'ok' && (
                <span class="sz-sr">{level === 'crit' ? t('hud.critical') : t('hud.low')}</span>
              )}
            </li>
          );
        })}
      </ul>
      {short.length > 0 && (
        <ul class="sz-supply" aria-label={t('supply.group')} data-tutorial-id="hud-supply">
          {short.map((id) => {
            const c = supply[id] ?? 1;
            const level = supplyLevel(c);
            return (
              <li
                key={id}
                class={`sz-supply__item sz-level--${level}`}
                title={`${t(`supply.${id}`)}: ${t('supply.coverage', { pct: Math.round(c * 100) })}\n${t(`supply.${id}.tip`)}`}
                data-tutorial-id={`hud-supply-${id}`}
              >
                <ResourceIcon id={id} />
                <span class="sz-level__mark" aria-hidden="true">
                  {level === 'crit' ? '!!' : '!'}
                </span>
                <span class="sz-sr">
                  {t(`supply.${id}`)}, {t('supply.coverage', { pct: Math.round(c * 100) })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
