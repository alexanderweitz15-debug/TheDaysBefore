// HUD values for regiments (decision 2026-12-03): buying, placing, list, map markers. Display only.
import type { RegimentMode, RegimentTypeId } from '../core/commands';

export const REGIMENT_ORDER: readonly RegimentTypeId[] = [
  'garrison',
  'machineGuns',
  'snipers',
  'mortars',
  'engineers',
  'police',
  'medics',
  'flamers',
  'cbrn',
];
/** Glyph id (icons.tsx) per regiment type. */
export const REGIMENT_GLYPH: Record<RegimentTypeId, string> = {
  garrison: 'infantry',
  machineGuns: 'mgTeam',
  snipers: 'sniperTeam',
  mortars: 'mortar',
  engineers: 'engineers',
  police: 'riotPolice',
  medics: 'medics',
  flamers: 'incendiary',
  cbrn: 'cbrn',
};
export const REGIMENT_MODES: readonly RegimentMode[] = ['hold', 'seekDestroy'];
export const DEFAULT_REGIMENT_MODE: RegimentMode = 'hold';
export const MAX_REGIMENT_LEVEL = 4;
/** Strength below this share shows the regiment as endangered. */
export const REGIMENT_WEAK = 0.4;
/** Map markers: line width, level dot radius, dash and open-spot marker size (screen px). */
export const REGIMENT_LINE_PX = 3;
export const LEVEL_DOT_PX = 3;
export const REGIMENT_DASH_PX = 9;
export const SPOT_MARKER_PX = 9;
/** Hunt radius ring is drawn only when the regiment hunts. */
export const HUNT_RING_ALPHA = 0.07;
