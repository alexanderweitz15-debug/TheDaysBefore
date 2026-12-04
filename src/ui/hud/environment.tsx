// Weather, time of day and wind with forecast, compact, in the top bar (GDD 5, 7).
import type { EnvironmentView, WeatherKind } from '../../core/types/environment';
import { ENV_HUD } from '../../data/hud-environment';
import { t } from '../i18n';

function timeOfDay(dayPhase: number): string {
  const minutes = Math.floor(dayPhase * 24 * 60) % (24 * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

function dayLabel(env: EnvironmentView): 'night' | 'dawn' | 'day' | 'dusk' {
  if (env.daylight < ENV_HUD.nightBelow) return 'night';
  if (env.daylight < ENV_HUD.dayAbove) return env.dayPhase < 0.5 ? 'dawn' : 'dusk';
  return 'day';
}

/** Weather glyph: a distinct shape per kind, not hue alone. */
function WeatherGlyph({ kind }: { kind: WeatherKind }) {
  const d = ENV_HUD.glyph[kind];
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" class="sz-env__glyph">
      <path d={d} stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" />
    </svg>
  );
}

function WindArrow({ dirRad }: { dirRad: number }) {
  // Sim angle: 0 = east, y down on screen, so the screen rotation is the same angle.
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      style={{ transform: `rotate(${dirRad}rad)` }}
    >
      <path
        d="M2 8h11M9 4l4 4-4 4"
        stroke="currentColor"
        stroke-width="1.6"
        fill="none"
        stroke-linecap="round"
      />
    </svg>
  );
}

export function EnvironmentIndicator({ env }: { env: EnvironmentView }) {
  const forecast = env.forecast.slice(0, ENV_HUD.forecastShown);
  const tip = [
    t('env.tip'),
    ...env.forecast.map(
      (f) =>
        `${timeOfDay(f.atDayPhase)} ${t(`weather.${f.weather}`)} (${t('env.forecast.confidence', { n: Math.round(f.confidence * 100) })})`,
    ),
  ].join('\n');
  return (
    <section class="sz-env" title={tip} data-tutorial-id="hud-environment" aria-label={t('env.title')}>
      <span class="sz-env__now">
        <WeatherGlyph kind={env.weather} />
        <span>{t(`weather.${env.weather}`)}</span>
      </span>
      <span class="sz-mono sz-env__time">
        {timeOfDay(env.dayPhase)} <span class="sz-env__phase">{t(`env.phase.${dayLabel(env)}`)}</span>
      </span>
      <span class="sz-env__wind" title={t('env.wind')}>
        <WindArrow dirRad={env.wind.dirRad} />
        <span class="sz-mono">{t('env.windValue', { speed: env.wind.speedMps.toFixed(0) })}</span>
      </span>
      <span class="sz-env__forecast" title={t('env.forecast')}>
        {forecast.length === 0 ? (
          <span class="sz-env__dim">{t('env.forecast.none')}</span>
        ) : (
          forecast.map((f) => (
            <span
              key={`${f.atDayPhase}-${f.weather}`}
              class="sz-env__fc"
              style={{ opacity: 0.55 + f.confidence * 0.45 }}
            >
              <WeatherGlyph kind={f.weather} />
              <span class="sz-mono">{timeOfDay(f.atDayPhase)}</span>
            </span>
          ))
        )}
      </span>
      {!env.gridPowered && <span class="sz-badge sz-badge--warn">{t('env.gridDown')}</span>}
    </section>
  );
}
