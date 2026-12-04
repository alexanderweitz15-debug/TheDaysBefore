// Thermal view (key T, GDD 5): the map turns dark blue, warm bodies stay bright. Zombie heat per pathogen is set in
// AgentsLayer; this layer dims the map under the agents and turns own units into bright warm blobs.
import { ColorMatrixFilter, type Container, Graphics } from 'pixi.js';
import { THERMAL } from '../../data/render-atmosphere';
import { palette } from '../palette';

export class ThermalLayer {
  /** Dark-blue sheet drawn between the map and the agents. */
  readonly overlay = new Graphics();
  private readonly filter = new ColorMatrixFilter();
  private w = 0;
  private h = 0;
  private on = false;

  constructor() {
    this.overlay.visible = false;
    const k = THERMAL.unitBoost;
    // Luma to a warm white: soldiers and vehicles glow.
    const r = 0.3 * k;
    const g = 0.59 * k;
    const b = 0.11 * k;
    // biome-ignore format: 4x5 matrix
    this.filter.matrix = [
      r * 1.0, g * 1.0, b * 1.0, 0, 0.15,
      r * 0.9, g * 0.9, b * 0.9, 0, 0.1,
      r * 0.6, g * 0.6, b * 0.6, 0, 0.0,
      0, 0, 0, 1, 0,
    ];
  }

  update(on: boolean, worldW: number, worldH: number, unitsView: Container): void {
    if (on !== this.on) {
      this.on = on;
      this.overlay.visible = on;
      unitsView.filters = on ? [this.filter] : [];
    }
    if (on && (worldW !== this.w || worldH !== this.h)) {
      this.w = worldW;
      this.h = worldH;
      this.overlay
        .clear()
        .rect(0, 0, worldW, worldH)
        .fill({ color: palette.atmo.thermalMap, alpha: THERMAL.mapAlpha });
    }
  }
}
