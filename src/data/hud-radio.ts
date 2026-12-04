// Radio log HUD values (M7): visible lines, priority marks (text symbols so color is never the only cue).
import type { RadioMessage } from '../core/types/environment';

export const RADIO_HUD = {
  visibleLines: 6,
  mark: { critical: '!!', warning: '!', info: '-' } satisfies Record<RadioMessage['priority'], string>,
} as const;
