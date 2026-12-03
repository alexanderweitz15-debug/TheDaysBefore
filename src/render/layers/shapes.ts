// Sprite textures drawn from code (GDD 5, "Formen statt Assets"). All are white and tinted per set.
import { Graphics, type Renderer, type Texture } from 'pixi.js';
import type { ZombieShape } from '../../data/render';
import { palette } from '../palette';

export type ShapeName =
  | ZombieShape
  | 'dot'
  | 'ring'
  | 'bar'
  | 'shock'
  | 'hatchBar'
  | 'wave'
  | 'cloud'
  | 'gridSq';

function draw(shape: ShapeName, s: number): Graphics {
  const h = s / 2;
  const base = palette.spriteBase;
  const g = new Graphics();
  switch (shape) {
    case 'dot':
      return g.circle(h, h, h).fill(base);
    case 'ring':
      // Dot with a clear gap and an outer ring: panic in pattern mode.
      return g
        .circle(h, h, h * 0.45)
        .fill(base)
        .circle(h, h, h * 0.92)
        .stroke({ width: s * 0.12, color: base });
    case 'diamond':
      return g.poly([h, 0, s, h, h, s, 0, h]).fill(base);
    case 'ellipse':
      return g.ellipse(h, h, h * 0.55, h).fill(base);
    case 'notched':
      // Diamond with a bite taken out of the top.
      return g.poly([0, h, h * 0.7, 0, h, h * 0.45, h * 1.3, 0, s, h, h, s]).fill(base);
    case 'rimmed':
      // Large square with a clear gap between body and rim.
      return g
        .roundRect(s * 0.06, s * 0.06, s * 0.88, s * 0.88, s * 0.12)
        .stroke({ width: s * 0.1, color: base })
        .rect(s * 0.28, s * 0.28, s * 0.44, s * 0.44)
        .fill(base);
    case 'star': {
      const pts: number[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? h : h * 0.5;
        pts.push(h + Math.cos(a) * r, h + Math.sin(a) * r);
      }
      return g.poly(pts).fill(base);
    }
    case 'hatchBar': {
      // Corpse marker of bacterial infection: bar cut by diagonal slashes.
      g.roundRect(0, s * 0.25, s, s * 0.5, s * 0.25).fill(base);
      for (const x of [0.3, 0.6])
        g.poly([
          s * x,
          s * 0.2,
          s * (x + 0.1),
          s * 0.2,
          s * (x - 0.1),
          s * 0.8,
          s * (x - 0.2),
          s * 0.8,
        ]).cut();
      return g;
    }
    case 'wave':
      return g
        .moveTo(0, s * 0.6)
        .lineTo(s * 0.25, s * 0.35)
        .lineTo(s * 0.5, s * 0.65)
        .lineTo(s * 0.75, s * 0.35)
        .lineTo(s, s * 0.6)
        .stroke({ width: s * 0.2, color: base, join: 'round', cap: 'round' });
    case 'cloud':
      return g
        .circle(s * 0.3, s * 0.6, s * 0.22)
        .circle(s * 0.55, s * 0.4, s * 0.26)
        .circle(s * 0.75, s * 0.62, s * 0.2)
        .fill(base);
    case 'gridSq':
      return g
        .rect(s * 0.1, s * 0.1, s * 0.8, s * 0.8)
        .fill(base)
        .rect(s * 0.45, s * 0.1, s * 0.1, s * 0.8)
        .rect(s * 0.1, s * 0.45, s * 0.8, s * 0.1)
        .cut();
    case 'triangle':
      return g.poly([h, 0, s, s * 0.92, 0, s * 0.92]).fill(base);
    case 'bloated': {
      // Swollen body: scalloped disc with a dark core gap.
      const pts: number[] = [];
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const r = i % 2 === 0 ? h : h * 0.8;
        pts.push(h + Math.cos(a) * r, h + Math.sin(a) * r);
      }
      return g
        .poly(pts)
        .fill(base)
        .circle(h, h, h * 0.28)
        .cut();
    }
    case 'spore': {
      // Core diamond inside a cloud of small spores.
      g.poly([h, h * 0.45, h * 1.55, h, h, h * 1.55, h * 0.45, h]).fill(base);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        g.circle(h + Math.cos(a) * h * 0.82, h + Math.sin(a) * h * 0.82, s * 0.085).fill(base);
      }
      return g;
    }
    case 'asterisk': {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        g.moveTo(h - Math.cos(a) * h * 0.95, h - Math.sin(a) * h * 0.95).lineTo(
          h + Math.cos(a) * h * 0.95,
          h + Math.sin(a) * h * 0.95,
        );
      }
      return g
        .stroke({ width: s * 0.16, color: base, cap: 'round' })
        .circle(h, h, h * 0.3)
        .fill(base);
    }
    case 'fruit': {
      // Large octagon, hollow ring with a solid cap.
      const oct = (r: number): number[] =>
        Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
          return [h + Math.cos(a) * r, h + Math.sin(a) * r];
        }).flat();
      return g
        .poly(oct(h * 0.96))
        .stroke({ width: s * 0.1, color: base })
        .poly(oct(h * 0.5))
        .fill(base);
    }
    case 'hexagon':
      return g
        .poly(
          Array.from({ length: 6 }, (_, i) => {
            const a = (i / 6) * Math.PI * 2;
            return [h + Math.cos(a) * h, h + Math.sin(a) * h];
          }).flat(),
        )
        .fill(base);
    case 'swarm': {
      // Point cloud of larvae, deterministic scatter.
      const pts = [
        [0.5, 0.5],
        [0.2, 0.3],
        [0.78, 0.25],
        [0.85, 0.62],
        [0.45, 0.85],
        [0.15, 0.7],
        [0.6, 0.12],
        [0.33, 0.55],
      ] as const;
      for (const [px, py] of pts) g.circle(px * s, py * s, s * 0.09).fill(base);
      return g;
    }
    case 'cross':
      return g
        .poly([
          s * 0.38,
          0,
          s * 0.62,
          0,
          s * 0.62,
          s * 0.38,
          s,
          s * 0.38,
          s,
          s * 0.62,
          s * 0.62,
          s * 0.62,
          s * 0.62,
          s,
          s * 0.38,
          s,
          s * 0.38,
          s * 0.62,
          0,
          s * 0.62,
          0,
          s * 0.38,
          s * 0.38,
          s * 0.38,
        ])
        .fill(base);
    case 'crescent':
      return g
        .circle(h, h, h * 0.95)
        .fill(base)
        .circle(h * 1.4, h * 0.8, h * 0.78)
        .cut();
    case 'plate':
      // Chamfered slab with a thick edge: calcified skin.
      return g
        .poly([
          s * 0.25,
          0,
          s * 0.75,
          0,
          s,
          s * 0.25,
          s,
          s * 0.75,
          s * 0.75,
          s,
          s * 0.25,
          s,
          0,
          s * 0.75,
          0,
          s * 0.25,
        ])
        .fill(base)
        .poly([s * 0.4, s * 0.3, s * 0.6, s * 0.3, s * 0.6, s * 0.7, s * 0.4, s * 0.7])
        .cut();
    case 'arrow':
      return g.poly([h, 0, s, s, h, s * 0.7, 0, s]).fill(base);
    case 'wing':
      return g.poly([0, s * 0.2, h, s * 0.55, s, s * 0.2, h, s]).fill(base);
    case 'drop':
      return g
        .poly([h, 0, s * 0.85, s * 0.55, h, s, s * 0.15, s * 0.55])
        .fill(base)
        .circle(h, s * 0.62, s * 0.14)
        .cut();
    case 'shock':
      // Thin ring for pressure waves.
      return g.circle(h, h, h * 0.94).stroke({ width: s * 0.07, color: base });
    case 'bar':
      return g.roundRect(0, s * 0.25, s, s * 0.5, s * 0.25).fill(base);
  }
}

const cache = new WeakMap<Renderer, Map<string, Texture>>();

/** Texture for a shape, generated once per renderer and size. */
export function shapeTexture(renderer: Renderer, shape: ShapeName, size: number): Texture {
  let m = cache.get(renderer);
  if (!m) {
    m = new Map();
    cache.set(renderer, m);
  }
  const key = `${shape}:${size}`;
  let tex = m.get(key);
  if (!tex) {
    const g = draw(shape, size);
    tex = renderer.generateTexture({ target: g, resolution: 2 });
    g.destroy();
    m.set(key, tex);
  }
  return tex;
}
