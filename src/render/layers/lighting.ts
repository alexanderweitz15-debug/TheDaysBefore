// Day and night (GDD 5): a screen-space darkness layer rendered at low resolution. Light sources erase it:
// the sim 'light' field (street lamps, vehicles, flares), fire cells and short combat flashes.
// Own colors stay readable: the layer only dims, it never tints agents.
import { Container, Graphics, type Renderer, RenderTexture, Sprite } from 'pixi.js';
import type { EnvironmentView } from '../../core/types/environment';
import { LIGHT, LIGHTING_SCALE, NIGHT_ALPHA } from '../../data/render-atmosphere';
import { settings } from '../../ui/settings/store';
import { palette } from '../palette';
import { atmosphereFields, cameraShake, cameraView, LIGHT_FLASH_CAPACITY, lightFlashes } from '../view-state';
import { softDisc } from './soft-textures';

export class LightingLayer {
  /** Dark layer shown above the world. */
  readonly view = new Sprite();
  /** Warm additive glow around lamps and fires, shown above the darkness. */
  readonly glow = new Container();
  private readonly scene = new Container();
  private readonly fill = new Graphics();
  private readonly lights = new Container();
  private readonly pool: Sprite[] = [];
  private readonly glowPool: Sprite[] = [];
  private rt: RenderTexture | null = null;
  private w = 0;
  private h = 0;
  private used = 0;
  private glowUsed = 0;
  /** Current night alpha, exposed for other layers (glow strength, rain visibility). */
  night = 0;

  constructor(private readonly renderer: Renderer) {
    this.scene.addChild(this.fill, this.lights);
    this.view.visible = false;
    this.glow.blendMode = 'add';
  }

  private spriteAt(i: number): Sprite {
    let s = this.pool[i];
    if (!s) {
      s = new Sprite(softDisc(LIGHT.texPx));
      s.anchor.set(0.5);
      s.blendMode = 'erase';
      this.pool.push(s);
      this.lights.addChild(s);
    }
    return s;
  }

  private glowAt(i: number): Sprite {
    let s = this.glowPool[i];
    if (!s) {
      s = new Sprite(softDisc(LIGHT.texPx));
      s.anchor.set(0.5);
      this.glowPool.push(s);
      this.glow.addChild(s);
    }
    return s;
  }

  private resize(): void {
    const w = Math.max(1, Math.ceil(cameraView.width / LIGHT.divisor));
    const h = Math.max(1, Math.ceil(cameraView.height / LIGHT.divisor));
    if (this.rt && w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    if (this.rt) this.rt.resize(w, h);
    else {
      this.rt = RenderTexture.create({ width: w, height: h, resolution: 1 });
      this.view.texture = this.rt;
    }
    this.fill.clear().rect(0, 0, w, h).fill(palette.atmo.night);
    this.view.width = cameraView.width;
    this.view.height = cameraView.height;
  }

  /** Light sprite in RT space; radius in meters, strength 0..1. */
  private light(x: number, y: number, radiusM: number, strength: number, zoom: number): void {
    const sx = ((x - cameraView.cx) * zoom + cameraView.width / 2 + cameraShake.x) / LIGHT.divisor;
    const sy = ((y - cameraView.cy) * zoom + cameraView.height / 2 + cameraShake.y) / LIGHT.divisor;
    const r = (radiusM * zoom) / LIGHT.divisor;
    if (sx + r < 0 || sy + r < 0 || sx - r > this.w || sy - r > this.h) return;
    const s = this.spriteAt(this.used++);
    s.position.set(sx, sy);
    s.width = s.height = r * 2;
    s.alpha = strength;
  }

  private glowSprite(x: number, y: number, radiusM: number, alpha: number, color: number): void {
    const s = this.glowAt(this.glowUsed++);
    s.position.set(x, y);
    s.width = s.height = radiusM * 2;
    s.alpha = alpha;
    s.tint = color;
  }

  update(env: EnvironmentView | null, zoom: number, nowMs: number, thermal: boolean): void {
    const level = settings.lighting.peek();
    const preset = settings.tonePreset.peek();
    const dark = env && !thermal ? 1 - env.daylight : 0;
    this.night = dark * NIGHT_ALPHA[preset] * LIGHTING_SCALE[level];
    const on = level !== 'off' && this.night > LIGHT.hideBelow;
    this.view.visible = on;
    this.glow.visible = false;
    if (!on) return;
    this.resize();
    this.view.alpha = this.night;
    this.used = 0;
    this.glowUsed = 0;
    const cap = LIGHT.maxSprites[level];
    const full = level === 'full';
    const cellR = LIGHT.radiusCells[full ? 'full' : 'simple'];
    const hw = cameraView.width / 2 / zoom;
    const hh = cameraView.height / 2 / zoom;
    this.fieldLights(atmosphereFields.light, hw, hh, zoom, cap, cellR, full, nowMs, 'lamp');
    this.fieldLights(atmosphereFields.fire, hw, hh, zoom, cap, cellR * 1.4, full, nowMs, 'fire');
    for (let i = 0; i < LIGHT_FLASH_CAPACITY && this.used < cap + 40; i++) {
      const b = lightFlashes.born[i] as number;
      if (b < 0) continue;
      const age = nowMs - b;
      const dur = lightFlashes.dur[i] as number;
      if (age > dur) {
        lightFlashes.born[i] = -1;
        continue;
      }
      this.light(
        lightFlashes.x[i] as number,
        lightFlashes.y[i] as number,
        lightFlashes.r[i] as number,
        1 - age / dur,
        zoom,
      );
    }
    for (let i = this.used; i < this.pool.length; i++) (this.pool[i] as Sprite).visible = false;
    for (let i = 0; i < this.used; i++) (this.pool[i] as Sprite).visible = true;
    for (let i = this.glowUsed; i < this.glowPool.length; i++) (this.glowPool[i] as Sprite).visible = false;
    this.glow.visible = full && this.glowUsed > 0;
    if (this.rt) this.renderer.render({ container: this.scene, target: this.rt, clear: true });
  }

  private fieldLights(
    f: { widthCells: number; heightCells: number; cellSizeM: number; data: Uint8Array } | null,
    hw: number,
    hh: number,
    zoom: number,
    cap: number,
    radiusCells: number,
    full: boolean,
    nowMs: number,
    kind: 'lamp' | 'fire',
  ): void {
    if (!f) return;
    const cs = f.cellSizeM;
    const x0 = Math.max(0, Math.floor((cameraView.cx - hw) / cs) - 3);
    const x1 = Math.min(f.widthCells - 1, Math.ceil((cameraView.cx + hw) / cs) + 3);
    const y0 = Math.max(0, Math.floor((cameraView.cy - hh) / cs) - 3);
    const y1 = Math.min(f.heightCells - 1, Math.ceil((cameraView.cy + hh) / cs) + 3);
    // Count lit cells; a stride keeps the sprite count under the cap when many are lit.
    let lit = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) if ((f.data[y * f.widthCells + x] as number) >= LIGHT.minValue) lit++;
    const budget = Math.max(1, cap - this.used);
    const stride = lit <= budget ? 1 : Math.ceil(Math.sqrt(lit / budget));
    const rM = kind === 'fire' ? LIGHT.fireCellM : cs * radiusCells * stride;
    for (let y = y0; y <= y1; y += stride)
      for (let x = x0; x <= x1; x += stride) {
        if (this.used >= cap) return;
        let v = f.data[y * f.widthCells + x] as number;
        if (v < LIGHT.minValue) continue;
        const flicker = kind === 'fire' ? 0.8 + 0.2 * Math.sin(nowMs / 90 + x * 3.1 + y * 1.7) : 1;
        v = (v / 255) * flicker;
        const wx = (x + 0.5) * cs;
        const wy = (y + 0.5) * cs;
        this.light(wx, wy, rM * (kind === 'fire' ? radiusCells / 2 : 1), Math.min(1, v * 1.2), zoom);
        if (full && this.glowUsed < cap / 2) {
          const sx = (wx - cameraView.cx) * zoom + cameraView.width / 2 + cameraShake.x;
          const sy = (wy - cameraView.cy) * zoom + cameraView.height / 2 + cameraShake.y;
          this.glowSprite(
            sx,
            sy,
            rM * zoom * 0.6,
            LIGHT.glowAlpha * Math.min(1, v) * Math.min(1, this.night * 1.6),
            kind === 'fire' ? palette.atmo.glowWarm : palette.atmo.glowStreet,
          );
        }
      }
  }

  destroy(): void {
    this.rt?.destroy(true);
    this.view.destroy();
    this.glow.destroy({ children: true });
  }
}
