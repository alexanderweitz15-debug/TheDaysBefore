// Day/night, weather, fire and radio messages (GDD 5 Atmosphäre, 7 Wetter und Tageszeit). Wired into
// MissionView/Snapshot when M7 starts; kept separate until then so M5c/M6 work is not disturbed.

export const WEATHER_KINDS = ['clear', 'rain', 'fog', 'snow', 'storm', 'heat', 'thunderstorm'] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export interface WindView {
  /** Direction the wind blows TO, radians (0 = east, sim trig convention). */
  dirRad: number;
  /** Meters per second; spores, gas and fire drift with it (GDD 7). */
  speedMps: number;
}

export interface EnvironmentView {
  /** 0..1 over one game day (0 = midnight, 0.5 = noon); day length from settings/scenario (GDD 5: 16 min default). */
  dayPhase: number;
  /** 0 = full night, 1 = full daylight; drives lighting and sight. */
  daylight: number;
  weather: WeatherKind;
  /** 0..1 intensity of the current weather. */
  intensity: number;
  wind: WindView;
  /** Forecast for the next two game hours (GDD 7), coarser without research. */
  forecast: { atDayPhase: number; weather: WeatherKind; confidence: number }[];
  /** City power grid up (street lights, GDD 5). */
  gridPowered: boolean;
}

/** Burning cells for render (fire, smoke). Sent as debug-style field 'fire' / 'smoke' (0..255 per 8 m cell). */
export type AtmosphereFieldKind = 'fire' | 'smoke' | 'light';

/** Radio log entry (GDD 5 Ton-Presets, 7 Funklog). Text comes from src/data/radio/ by key and tone preset. */
export interface RadioMessage {
  tick: number;
  /** Radio event key, e.g. wallBreached, hordeIncoming, sectorLost. */
  key: string;
  priority: 'critical' | 'warning' | 'info';
  sector: number;
  x: number;
  y: number;
  /** Numbers for the template (sector numbers, counts). */
  params: Record<string, number>;
}
