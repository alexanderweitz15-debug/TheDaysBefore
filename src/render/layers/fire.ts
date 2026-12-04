// Fire, smoke and building states (GDD 5, 8 rule 6). Fire and smoke come as sim fields (0..255 per cell):
// a smooth glow and smoke texture from the grid, flame sprites on burning cells, rising smoke puffs at full detail.
// Building states (damaged, burning, ruin) are drawn over the baked map; burning is derived from the fire field.
import { Container, Graphics, Sprite } from 'pixi.js';
import type { EnvironmentView } from '../../core/types/environment';
import type { CityMapData } from '../../core/types/map';
import { BUILDING_STATE, FIRE_RENDER } from '../../data/render-atmosphere';
import { settings } from '../../ui/settings/store';
import { palette } from '../palette';
import { atmosphereFields, buildingStates, cameraView } from '../view-state';
import { DensitySprite } from './density';
import { flameTexture, softDisc } from './soft-textures';

const F = FIRE_RENDER;

export class FireLayer {
  /** Building states and the fire glow; drawn above structures, below agents. */
  readonly ground = new Container();
  /** Flames and smoke; drawn above units. */
  readonly view = new Container();
  private readonly states = new Graphics();
  private readonly glowGrid = new DensitySprite(
    (palette.atmo.flame >> 16) & 255,
    (palette.atmo.flame >> 8) & 255,
    palette.atmo.flame & 255,
  );
  private readonly smokeGrid = new DensitySprite(
    (palette.atmo.smoke >> 16) & 255,
    (palette.atmo.smoke >> 8) & 255,
    palette.atmo.smoke & 255,
  );
  private readonly flames = new Container();
  private readonly puffs = new Container();
  private readonly flamePool: Sprite[] = [];
  private readonly corePool: Sprite[] = [];
  private readonly puffPool: Sprite[] = [];
  private readonly puffData = {
    x: new Float32Array(F.maxPuffs),
    y: new Float32Array(F.maxPuffs),
    born: new Float64Array(F.maxPuffs).fill(-1e9),
  };
  private puffNext = 0;
  private lastField = -1;
  private lastRefresh = -1e9;
  private lastMap: CityMapData | null = null;
  private burning = new Set<number>();
  private lastDrawKey = '';
  private hasFire = false;

  constructor() {
    this.flames.blendMode = 'add';
    this.ground.addChild(this.states, this.glowGrid.view);
    this.view.addChild(this.smokeGrid.view, this.puffs, this.flames);
  }

  setMap(m: CityMapData): void {
    this.lastMap = m;
    this.lastField = -1;
  }

  private pool(list: Sprite[], parent: Container, i: number, tex: () => Sprite): Sprite {
    let s = list[i];
    if (!s) {
      s = tex();
      list.push(s);
      parent.addChild(s);
    }
    return s;
  }

  update(env: EnvironmentView | null, zoom: number, nowMs: number, thermal: boolean): void {
    const level = settings.fireSmoke.peek();
    const fire = atmosphereFields.fire;
    const smoke = atmosphereFields.smoke;
    this.ground.visible = level !== 'off';
    this.view.visible = level !== 'off';
    this.refreshFields(level, fire, smoke, nowMs);
    this.drawStates(level, nowMs);
    this.states.alpha = 1;
    this.smokeGrid.view.visible = level !== 'off' && smoke !== null;
    this.glowGrid.view.visible = level !== 'off' && fire !== null;
    if (level === 'off' || !fire || !this.hasFire) {
      for (const s of this.flamePool) s.visible = false;
      for (const s of this.corePool) s.visible = false;
      for (const s of this.puffPool) s.visible = false;
      return;
    }
    this.drawFlames(level, fire, zoom, nowMs, thermal);
    this.drawPuffs(level, env, nowMs);
  }

  private refreshFields(
    level: string,
    fire: typeof atmosphereFields.fire,
    smoke: typeof atmosphereFields.smoke,
    nowMs: number,
  ): void {
    if (level === 'off') return;
    if (atmosphereFields.version === this.lastField && nowMs - this.lastRefresh < F.fieldRefreshMs * 4)
      return;
    if (nowMs - this.lastRefresh < F.fieldRefreshMs) return;
    this.lastField = atmosphereFields.version;
    this.lastRefresh = nowMs;
    const smokeMax = level === 'full' ? F.smokeMax : F.smokeMaxSimple;
    if (fire) {
      this.glowGrid.ensure(fire.widthCells, fire.heightCells, fire.cellSizeM);
      const d = fire.data;
      let any = false;
      this.glowGrid.fill((i) => {
        const v = d[i] as number;
        if (v >= F.fireMin) any = true;
        return v < F.fireMin ? 0 : (v / 255) * 0.5;
      });
      this.hasFire = any;
      this.deriveBurning(fire);
    } else {
      this.hasFire = false;
    }
    if (smoke) {
      this.smokeGrid.ensure(smoke.widthCells, smoke.heightCells, smoke.cellSizeM);
      const d = smoke.data;
      this.smokeGrid.fill((i) => ((d[i] as number) / 255) * smokeMax);
    }
  }

  /** A building counts as burning when enough of its footprint cells are on fire. */
  private deriveBurning(fire: NonNullable<typeof atmosphereFields.fire>): void {
    const m = this.lastMap;
    this.burning = new Set();
    if (!m || m.widthCells !== fire.widthCells) return;
    const hits = new Map<number, number>();
    for (let i = 0; i < fire.data.length; i++) {
      if ((fire.data[i] as number) < F.fireMin) continue;
      const b = m.buildingId[i] as number;
      if (b >= 0) hits.set(b, (hits.get(b) ?? 0) + 1);
    }
    for (const [b, n] of hits) {
      const area = (m.buildings.w[b] as number) * (m.buildings.h[b] as number);
      if (n / area >= F.burningShare) this.burning.add(b);
    }
  }

  private drawStates(level: string, nowMs: number): void {
    const m = this.lastMap;
    if (!m || level === 'off') {
      this.states.clear();
      return;
    }
    const key = `${buildingStates.version}:${[...this.burning].join(',')}:${settings.patternMode.peek()}`;
    if (key !== this.lastDrawKey) {
      this.lastDrawKey = key;
      this.redrawStates(m);
    }
    // Burning buildings glow with a slow flicker.
    this.states.alpha = 0.85 + 0.15 * Math.sin(nowMs / 160);
  }

  private redrawStates(m: CityMapData): void {
    const g = this.states.clear();
    const cs = m.cellSizeM;
    const rectOf = (b: number): [number, number, number, number] => [
      (m.buildings.x[b] as number) * cs,
      (m.buildings.y[b] as number) * cs,
      (m.buildings.w[b] as number) * cs,
      (m.buildings.h[b] as number) * cs,
    ];
    const pattern = settings.patternMode.peek();
    for (const [b, st] of buildingStates.map) {
      if (b >= m.buildings.count) continue;
      const [x, y, w, h] = rectOf(b);
      if (st === 'ruin') {
        g.rect(x, y, w, h).fill({ color: palette.atmo.ruin, alpha: BUILDING_STATE.ruinAlpha });
        // Rubble: diagonal slashes, so the state reads without color.
        for (let k = 1; k < 5; k++) g.moveTo(x + (w * k) / 5, y).lineTo(x, y + (h * k) / 5);
        g.stroke({ width: 0.5, color: palette.atmo.crack, alpha: 0.8 });
      } else if (st === 'damaged') {
        g.rect(x, y, w, h).fill({ color: palette.atmo.crack, alpha: BUILDING_STATE.damagedAlpha });
        for (let k = 0; k < BUILDING_STATE.crackCount; k++) {
          const t = (k + 0.5) / BUILDING_STATE.crackCount;
          g.moveTo(x + w * t, y)
            .lineTo(x + w * (t + 0.12), y + h * 0.5)
            .lineTo(x + w * (t - 0.05), y + h);
        }
        g.stroke({ width: 0.4, color: palette.atmo.crack, alpha: 0.9 });
      }
    }
    for (const b of this.burning) {
      const [x, y, w, h] = rectOf(b);
      g.rect(x, y, w, h).fill({ color: palette.atmo.flame, alpha: 0.28 });
      g.rect(x, y, w, h).stroke({ width: pattern ? 1.2 : 0.8, color: palette.atmo.flameCore, alpha: 0.9 });
    }
  }

  private drawFlames(
    level: 'simple' | 'full',
    fire: NonNullable<typeof atmosphereFields.fire>,
    zoom: number,
    nowMs: number,
    thermal: boolean,
  ): void {
    const cap = F.maxFlames[level];
    const cs = fire.cellSizeM;
    const hw = cameraView.width / 2 / zoom;
    const hh = cameraView.height / 2 / zoom;
    const x0 = Math.max(0, Math.floor((cameraView.cx - hw) / cs));
    const x1 = Math.min(fire.widthCells - 1, Math.ceil((cameraView.cx + hw) / cs));
    const y0 = Math.max(0, Math.floor((cameraView.cy - hh) / cs));
    const y1 = Math.min(fire.heightCells - 1, Math.ceil((cameraView.cy + hh) / cs));
    let n = 0;
    const sizeM = Math.max(F.flameM, 2.5 / zoom);
    for (let y = y0; y <= y1 && n < cap; y++)
      for (let x = x0; x <= x1 && n < cap; x++) {
        const v = fire.data[y * fire.widthCells + x] as number;
        if (v < F.fireMin) continue;
        const ph = nowMs / F.flameFlickerMs + x * 2.3 + y * 1.1;
        const f = 0.75 + 0.25 * Math.sin(ph) * Math.sin(ph * 0.37 + 1);
        const k = (0.5 + (v / 255) * 0.5) * f;
        const wx = (x + 0.5) * cs + Math.sin(ph * 0.5) * cs * 0.15;
        const wy = (y + 0.5) * cs;
        const outer = this.pool(this.flamePool, this.flames, n, () => this.flame(palette.atmo.flame));
        const core = this.pool(this.corePool, this.flames, n, () => this.flame(palette.atmo.flameCore));
        outer.visible = core.visible = true;
        outer.position.set(wx, wy);
        core.position.set(wx, wy + sizeM * 0.1);
        outer.width = sizeM * 1.5 * k;
        outer.height = sizeM * 2.1 * k;
        core.width = sizeM * 0.8 * k;
        core.height = sizeM * 1.2 * k;
        outer.alpha = thermal ? 1 : 0.9;
        core.alpha = 0.9;
        n++;
      }
    for (let i = n; i < this.flamePool.length; i++) {
      (this.flamePool[i] as Sprite).visible = false;
      (this.corePool[i] as Sprite).visible = false;
    }
    this.flameCount = n;
  }

  private flameCount = 0;

  private flame(color: number): Sprite {
    const s = new Sprite(flameTexture());
    s.anchor.set(0.5, 0.8);
    s.tint = color;
    return s;
  }

  private drawPuffs(level: 'simple' | 'full', env: EnvironmentView | null, nowMs: number): void {
    const fire = atmosphereFields.fire;
    const on = level === 'full' && fire !== null && !settings.reducedMotion.peek();
    const wind = env?.wind;
    const wx = wind ? Math.cos(wind.dirRad) * (2 + wind.speedMps) : 0;
    const wy = wind ? Math.sin(wind.dirRad) * (2 + wind.speedMps) : -2;
    // Spawn at flame positions (one puff per few flames per frame).
    if (on && this.flameCount > 0) {
      const spawn = Math.min(3, 1 + Math.floor(this.flameCount / 40));
      for (let k = 0; k < spawn; k++) {
        const i = this.puffNext;
        const f = this.flamePool[Math.floor(Math.random() * this.flameCount)] as Sprite;
        this.puffNext = (i + 1) % F.maxPuffs;
        this.puffData.x[i] = f.x;
        this.puffData.y[i] = f.y;
        this.puffData.born[i] = nowMs;
      }
    }
    for (let i = 0; i < F.maxPuffs; i++) {
      const age = nowMs - (this.puffData.born[i] as number);
      const alive = on && age >= 0 && age < F.puffLifeMs;
      if (!alive) {
        const p = this.puffPool[i];
        if (p) p.visible = false;
        continue;
      }
      const s = this.pool(this.puffPool, this.puffs, i, () => {
        const sp = new Sprite(softDisc(64));
        sp.anchor.set(0.5);
        sp.tint = palette.atmo.smoke;
        return sp;
      });
      const t = age / F.puffLifeMs;
      const sec = age / 1000;
      s.visible = true;
      s.position.set(
        (this.puffData.x[i] as number) + wx * sec * 0.6,
        (this.puffData.y[i] as number) + wy * sec * 0.6 - sec * 2.5,
      );
      s.width = s.height = F.puffSizeM * (0.6 + t * 1.6);
      s.alpha = 0.5 * (1 - t);
    }
  }

  destroy(): void {
    this.ground.destroy({ children: true });
    this.view.destroy({ children: true });
  }
}
