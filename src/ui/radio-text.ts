// Radio text lookup (GDD 5 Ton-Presets): radio.<event>.<preset>.<n>, falls back to the sober preset; a missing key shows the key.
import { type RadioMessage, WEATHER_KINDS } from '../core/types/environment';
import { MUTATIONS } from '../core/types/research';
import { RADIO_EVENTS, type TonePreset } from '../data/radio/messages';
import { hasKey, tryT } from './i18n';

type VariantTable = Partial<Record<string, Partial<Record<TonePreset, number>>>>;

function variantKey(event: string, preset: TonePreset, tick: number): string | null {
  const variants = (RADIO_EVENTS as VariantTable)[event]?.[preset];
  if (!variants || variants < 1) return null;
  // Variants are numbered from 0 or 1; the first key that exists decides.
  const base = hasKey(`radio.${event}.${preset}.0`) ? 0 : 1;
  return `radio.${event}.${preset}.${base + (tick % variants)}`;
}

/** The sim sends enum params as indices; the text needs the translated name. */
function namedParams(msg: RadioMessage): Record<string, string | number> {
  const out: Record<string, string | number> = { sector: msg.sector, ...msg.params };
  const w = WEATHER_KINDS[msg.params.weather ?? -1];
  if (w) out.weather = tryT(`weather.${w}`);
  const m = MUTATIONS[msg.params.mutation ?? -1];
  if (m) out.mutation = tryT(`codex.${m}.title`);
  return out;
}

/** Text of a radio message in the given tone preset. */
export function radioText(msg: RadioMessage, preset: TonePreset): string {
  const params = namedParams(msg);
  const key =
    variantKey(msg.key, preset, msg.tick) ??
    variantKey(msg.key, 'sober', msg.tick) ??
    `radio.${msg.key}.sober.0`;
  if (!hasKey(key)) {
    // The chosen preset text is missing: try sober before showing the key.
    const sober = variantKey(msg.key, 'sober', msg.tick);
    if (sober && sober !== key && hasKey(sober)) return tryT(sober, params);
  }
  return tryT(key, params);
}
