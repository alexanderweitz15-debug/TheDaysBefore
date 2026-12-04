// Weather on screen (GDD 5, 7): rain with streaks and wet gloss, fog, snow with a white layer, storm particles along the
// wind, heat shimmer and thunder flashes. Everything is screen space and scales with the weather setting.
// Flashes are skipped with the photosensitivity setting (GDD 13); heat shimmer and flashes stop with reduced motion.
import { Container, DisplacementFilter, Particle, ParticleContainer, Sprite, Texture } from 'pixi.js';
import type { EnvironmentView } from '../../core/types/environment';
import { LIGHTNING, WEATHER_FX } from '../../data/render-atmosphere';
import { settings } from '../../ui/settings/store';
import { palette } from '../palette';
import { cameraView } from '../view-state';
import { noiseTexture, ringTexture, softDisc, streakTexture } from './soft-textures';

const FX = WEATHER_FX;
const MARGIN = 40;

let seed = 0x1234567;
function rnd(): number {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
}

function rect(color: number): Sprite {
  const s = new Sprite(Texture.WHITE);
  s.tint = color;
  s.alpha = 0;
  return s;
}

export class WeatherLayer {
  /** Tints and fog, drawn below the night layer so the dark also dims them. */
  readonly ground = new Container();
  /** Falling particles, flashes and ripples, drawn above the night layer. */
  readonly sky = new Container();
  private readonly tintRain = rect(palette.atmo.rainWet);
  private readonly tintSnow = rect(palette.atmo.snowLayer);
  private readonly tintFog = rect(palette.atmo.fog);
  private readonly tintHeat = rect(palette.atmo.heat);
  private readonly flash = rect(palette.atmo.lightning);
  private readonly fogBlobs: { s: Sprite; x: number; y: number; vx: number; vy: number }[] = [];
  private readonly drops: ParticleContainer;
  private readonly flakes: ParticleContainer;
  private readonly dropParts: Particle[] = [];
  private readonly flakeParts: Particle[] = [];
  private readonly px = new Float32Array(FX.capacity);
  private readonly py = new Float32Array(FX.capacity);
  private readonly pr = new Float32Array(FX.capacity);
  private readonly ripples: { s: Sprite; born: number }[] = [];
  private nextFlash = 0;
  private flashAt = -1e9;
  private doubleAt = -1e9;
  private heatFilter: DisplacementFilter | null = null;
  private heatSprite: Sprite | null = null;
  private heatTarget: Container | null = null;
  private lastNow = 0;

  constructor(texFlake: Texture = softDisc(16)) {
    this.drops = new ParticleContainer({
      texture: streakTexture(),
      dynamicProperties: { position: true, rotation: true, vertex: true, color: true },
    });
    this.flakes = new ParticleContainer({
      texture: texFlake,
      dynamicProperties: { position: true, vertex: true, color: true },
    });
    for (let i = 0; i < FX.capacity; i++) {
      const d = new Particle({ texture: streakTexture(), anchorX: 1, anchorY: 0.5, alpha: 0 });
      this.dropParts.push(d);
      this.drops.addParticle(d);
      const f = new Particle({ texture: texFlake, anchorX: 0.5, anchorY: 0.5, alpha: 0 });
      this.flakeParts.push(f);
      this.flakes.addParticle(f);
      this.px[i] = rnd();
      this.py[i] = rnd();
      this.pr[i] = rnd();
    }
    for (let i = 0; i < FX.fogBlobs; i++) {
      const s = new Sprite(softDisc(64));
      s.anchor.set(0.5);
      s.tint = palette.atmo.fog;
      s.alpha = 0;
      this.fogBlobs.push({ s, x: rnd(), y: rnd(), vx: (rnd() - 0.5) * 0.02, vy: (rnd() - 0.5) * 0.01 });
    }
    for (let i = 0; i < 24; i++) {
      const s = new Sprite(ringTexture());
      s.anchor.set(0.5);
      s.tint = palette.atmo.rain;
      s.alpha = 0;
      this.ripples.push({ s, born: -1e9 });
    }
    this.ground.addChild(
      this.tintRain,
      this.tintSnow,
      this.tintHeat,
      ...this.fogBlobs.map((b) => b.s),
      this.tintFog,
    );
    this.sky.addChild(...this.ripples.map((r) => r.s), this.drops, this.flakes, this.flash);
  }

  /** The container the heat shimmer distorts (the world). */
  attachHeat(target: Container): void {
    this.heatTarget = target;
  }

  update(env: EnvironmentView | null, nowMs: number): void {
    const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastNow) / 1000));
    this.lastNow = nowMs;
    const level = settings.weatherFx.peek();
    const scale = FX.scale[level];
    const kind = env?.weather ?? 'clear';
    const k = env && scale > 0 ? env.intensity * scale : 0;
    const W = cameraView.width;
    const H = cameraView.height;
    for (const t of [this.tintRain, this.tintSnow, this.tintFog, this.tintHeat, this.flash]) {
      t.width = W;
      t.height = H;
    }
    const still = settings.reducedMotion.peek();
    const rain = kind === 'rain' || kind === 'thunderstorm';
    this.tintRain.alpha = rain ? FX.rainTint * k : 0;
    this.tintSnow.alpha = kind === 'snow' ? FX.snowLayer * k : 0;
    this.tintHeat.alpha = kind === 'heat' ? FX.heatTint * k : 0;
    this.tintFog.alpha = kind === 'fog' ? FX.fogAlpha * 0.35 * k : 0;
    this.updateFog(kind === 'fog' ? k : 0, dt, W, H, env, still);
    const mega = (W * H) / 1e6;
    const windX = env ? Math.cos(env.wind.dirRad) : 0;
    const windY = env ? Math.sin(env.wind.dirRad) : 0;
    const wind = env?.wind.speedMps ?? 0;
    // Rain falls down; the wind pushes it sideways. Storm streaks fly along the wind.
    const rainN = rain ? Math.min(FX.capacity, FX.rain.perMegaPx * mega * k) : 0;
    const stormN =
      kind === 'storm' ? Math.min(FX.capacity, FX.storm.perMegaPx * mega * k * (0.5 + wind / 12)) : 0;
    const dropN = Math.floor(rain ? rainN : stormN);
    const flakeN = Math.floor(kind === 'snow' ? Math.min(FX.capacity, FX.snow.perMegaPx * mega * k) : 0);
    this.moveDrops(dropN, rain, dt, W, H, windX, windY, wind);
    this.moveFlakes(flakeN, dt, W, H, windX, wind, nowMs, still);
    this.moveRipples(kind === 'rain' || kind === 'thunderstorm' ? k : 0, level === 'full', nowMs, W, H);
    this.lightning(kind === 'thunderstorm' && k > 0, nowMs);
    this.heat(kind === 'heat' && k > 0 && level === 'full' && !still, nowMs, W, H);
  }

  private moveDrops(
    n: number,
    rain: boolean,
    dt: number,
    W: number,
    H: number,
    windX: number,
    windY: number,
    wind: number,
  ): void {
    const cfg = rain ? FX.rain : FX.storm;
    const speed = cfg.speedPx;
    let vx: number;
    let vy: number;
    if (rain) {
      vx = windX * wind * FX.windDriftPx * 3;
      vy = speed;
    } else {
      vx = windX * speed;
      vy = windY * speed + speed * 0.15;
    }
    const rot = Math.atan2(vy, vx);
    const wScale = cfg.lenPx / 32;
    for (let i = 0; i < FX.capacity; i++) {
      const p = this.dropParts[i] as Particle;
      if (i >= n) {
        p.alpha = 0;
        continue;
      }
      const r = this.pr[i] as number;
      const sp = 0.8 + r * 0.4;
      this.px[i] = ((this.px[i] as number) + (vx * sp * dt) / (W + 2 * MARGIN) + 1) % 1;
      this.py[i] = ((this.py[i] as number) + (vy * sp * dt) / (H + 2 * MARGIN) + 1) % 1;
      p.x = (this.px[i] as number) * (W + 2 * MARGIN) - MARGIN;
      p.y = (this.py[i] as number) * (H + 2 * MARGIN) - MARGIN;
      p.rotation = rot;
      p.scaleX = wScale * (0.7 + r * 0.6);
      p.scaleY = cfg.widthPx / 2;
      p.tint = rain ? palette.atmo.rain : palette.atmo.stormDust;
      p.alpha = cfg.alpha * (0.5 + r * 0.5);
    }
  }

  private moveFlakes(
    n: number,
    dt: number,
    W: number,
    H: number,
    windX: number,
    wind: number,
    nowMs: number,
    still: boolean,
  ): void {
    const cfg = FX.snow;
    const wobble = still ? 0 : 1;
    for (let i = 0; i < FX.capacity; i++) {
      const p = this.flakeParts[i] as Particle;
      if (i >= n) {
        p.alpha = 0;
        continue;
      }
      const r = this.pr[i] as number;
      const vy = cfg.speedPx * (0.6 + r * 0.8);
      const vx = windX * wind * FX.windDriftPx + wobble * Math.sin(nowMs / 900 + r * 40) * cfg.driftPx;
      this.px[i] = ((this.px[i] as number) + (vx * dt) / (W + 2 * MARGIN) + 1) % 1;
      this.py[i] = ((this.py[i] as number) + (vy * dt) / (H + 2 * MARGIN) + 1) % 1;
      p.x = (this.px[i] as number) * (W + 2 * MARGIN) - MARGIN;
      p.y = (this.py[i] as number) * (H + 2 * MARGIN) - MARGIN;
      const size = cfg.sizePx * (0.6 + r * 0.8);
      p.scaleX = p.scaleY = size / 16;
      p.tint = palette.atmo.snow;
      p.alpha = cfg.alpha * (0.6 + r * 0.4);
    }
  }

  private updateFog(
    k: number,
    dt: number,
    W: number,
    H: number,
    env: EnvironmentView | null,
    still: boolean,
  ): void {
    const wx = env ? Math.cos(env.wind.dirRad) * (1 + env.wind.speedMps * 0.15) : 0;
    const wy = env ? Math.sin(env.wind.dirRad) * (1 + env.wind.speedMps * 0.15) : 0;
    for (const b of this.fogBlobs) {
      if (k <= 0) {
        b.s.alpha = 0;
        continue;
      }
      if (!still) {
        b.x = (b.x + (b.vx + wx * 0.01) * dt + 1) % 1;
        b.y = (b.y + (b.vy + wy * 0.01) * dt + 1) % 1;
      }
      b.s.position.set(b.x * W, b.y * H);
      b.s.width = b.s.height = Math.max(W, H) * 0.9;
      b.s.alpha = FX.fogAlpha * k * 0.55;
    }
  }

  private moveRipples(k: number, on: boolean, nowMs: number, W: number, H: number): void {
    const maxLife = FX.ripples.lifeMs;
    const spawnPerFrame = on ? (FX.ripples.perMegaPx * ((W * H) / 1e6) * k) / 60 : 0;
    let spawn = Math.floor(spawnPerFrame) + (rnd() < spawnPerFrame % 1 ? 1 : 0);
    for (const r of this.ripples) {
      const age = nowMs - r.born;
      if (age > maxLife) {
        r.s.alpha = 0;
        if (spawn > 0) {
          spawn--;
          r.born = nowMs;
          r.s.position.set(rnd() * W, rnd() * H);
        }
      } else {
        const t = age / maxLife;
        r.s.alpha = 0.35 * (1 - t);
        r.s.scale.set(0.3 + t * (FX.ripples.maxPx / 16));
      }
    }
  }

  private lightning(on: boolean, nowMs: number): void {
    const allowed = on && !settings.noFlashes.peek() && !settings.reducedMotion.peek();
    if (!allowed) {
      this.flash.alpha = 0;
      this.nextFlash = 0;
      return;
    }
    if (this.nextFlash === 0)
      this.nextFlash = nowMs + LIGHTNING.minGapMs + rnd() * (LIGHTNING.maxGapMs - LIGHTNING.minGapMs);
    if (nowMs >= this.nextFlash) {
      this.flashAt = nowMs;
      this.doubleAt = nowMs + 160;
      this.nextFlash = nowMs + LIGHTNING.minGapMs + rnd() * (LIGHTNING.maxGapMs - LIGHTNING.minGapMs);
    }
    const fade = (at: number, peak: number): number =>
      Math.max(0, peak * (1 - (nowMs - at) / LIGHTNING.fadeMs));
    this.flash.alpha =
      nowMs >= this.doubleAt
        ? fade(this.doubleAt, LIGHTNING.peakAlpha * 0.6)
        : fade(this.flashAt, LIGHTNING.peakAlpha);
  }

  private heat(on: boolean, nowMs: number, W: number, H: number): void {
    const target = this.heatTarget;
    if (!target) return;
    if (!on) {
      if (this.heatFilter) {
        target.filters = [];
        this.heatSprite?.destroy();
        this.heatFilter = null;
        this.heatSprite = null;
      }
      return;
    }
    if (!this.heatFilter) {
      this.heatSprite = new Sprite(noiseTexture());
      this.heatSprite.texture.source.addressMode = 'repeat';
      this.heatFilter = new DisplacementFilter({ sprite: this.heatSprite, scale: FX.heatDisplaceScale });
      this.sky.addChild(this.heatSprite);
      this.heatSprite.alpha = 0;
      target.filters = [this.heatFilter];
    }
    const sp = this.heatSprite as Sprite;
    sp.width = W / 2;
    sp.height = H / 2;
    sp.position.set(0, (nowMs / 40) % (H / 2));
  }

  destroy(): void {
    this.ground.destroy({ children: true });
    this.sky.destroy({ children: true });
  }
}
