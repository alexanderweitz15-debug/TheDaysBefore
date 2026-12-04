// Mood effects (GDD 5): a vignette that grows as morale falls. Pulse stops with reduced motion; the setting switches it off.
import { Sprite } from 'pixi.js';
import { MOOD } from '../../data/render-atmosphere';
import { settings } from '../../ui/settings/store';
import { palette } from '../palette';
import { cameraView } from '../view-state';
import { vignetteTexture } from './soft-textures';

export class MoodLayer {
  readonly view = new Sprite(vignetteTexture());

  constructor() {
    this.view.tint = palette.atmo.vignette;
    this.view.alpha = 0;
  }

  update(morale: number | null, nowMs: number): void {
    const on = settings.vignette.peek() && morale !== null;
    if (!on) {
      this.view.alpha = 0;
      return;
    }
    const k = Math.min(
      1,
      Math.max(0, (MOOD.vignetteFrom - (morale as number)) / (MOOD.vignetteFrom - MOOD.vignetteFull)),
    );
    const pulse = settings.reducedMotion.peek()
      ? 0
      : Math.sin((nowMs / MOOD.pulseMs) * Math.PI * 2) * MOOD.pulseDepth;
    this.view.alpha = k * MOOD.maxAlpha * (1 + pulse);
    this.view.width = cameraView.width;
    this.view.height = cameraView.height;
  }
}
