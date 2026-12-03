// Radio messages per event and tone preset (GDD 5 Ton-Presets). Missing presets fall back to 'sober'.
// Texts are i18n keys: radio.<event>.<preset>.<variant>; the number of variants per preset is given here.
export const TONE_PRESETS = ['sober', 'dry', 'horror', 'bmovie'] as const;
export type TonePreset = (typeof TONE_PRESETS)[number];

export const RADIO_EVENTS = {
  wallBreached: { sober: 2, dry: 2, horror: 1, bmovie: 1 },
  hordeIncoming: { sober: 2, dry: 1, horror: 1, bmovie: 1 },
  sectorThreatened: { sober: 1, dry: 1 },
  sectorLost: { sober: 2, dry: 1, horror: 1, bmovie: 1 },
  outbreak: { sober: 1, dry: 1, horror: 1, bmovie: 1 },
  mutation: { sober: 1, dry: 1, horror: 1 },
  radioLost: { sober: 1, horror: 1 },
  ammoLow: { sober: 1, dry: 1 },
  evacuationDeparted: { sober: 1, dry: 1, bmovie: 1 },
  sectorReclaimed: { sober: 1, dry: 1, bmovie: 1 },
} as const satisfies Record<string, Partial<Record<TonePreset, number>>>;

export type RadioEvent = keyof typeof RADIO_EVENTS;
export const DEFAULT_TONE: Record<'campaign' | 'scenario' | 'sandbox' | 'challenge', TonePreset> = {
  campaign: 'dry',
  scenario: 'dry',
  sandbox: 'bmovie',
  challenge: 'bmovie',
};
