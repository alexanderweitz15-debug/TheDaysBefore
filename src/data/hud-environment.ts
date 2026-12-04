// Environment HUD values (M7): day-phase thresholds, forecast chips and weather glyph paths (16x16 viewBox).
import type { WeatherKind } from '../core/types/environment';

export const ENV_HUD = {
  /** Daylight below this is night, above dayAbove is day, between is dawn or dusk. */
  nightBelow: 0.2,
  dayAbove: 0.8,
  forecastShown: 2,
  glyph: {
    clear:
      'M8 3v2M8 11v2M3 8h2M11 8h2M4.5 4.5l1.4 1.4M10.1 10.1l1.4 1.4M4.5 11.5l1.4-1.4M10.1 5.9l1.4-1.4M8 6a2 2 0 100 4 2 2 0 000-4',
    rain: 'M4 6a3 3 0 015.5-1.5A2.5 2.5 0 0112 9H5M5 11l-1 2M8 11l-1 2M11 11l-1 2',
    fog: 'M2 5h12M3 8h10M2 11h12',
    snow: 'M8 2v12M3 5l10 6M13 5L3 11',
    storm: 'M2 5h8M4 8h10M2 11h8M12 4l2 1-2 1',
    heat: 'M3 11c2-2 3 2 5 0s3 2 5 0M3 7c2-2 3 2 5 0s3 2 5 0M8 2v2',
    thunderstorm: 'M4 6a3 3 0 015.5-1.5A2.5 2.5 0 0112 9H5M8 9l-2 3h3l-1 3',
  } satisfies Record<WeatherKind, string>,
} as const;
