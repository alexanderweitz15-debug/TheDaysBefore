// Canvas-drawn soft textures for light, fog, smoke, flames, rain and the vignette (GDD 5: shapes from code, no assets).
import { Texture } from 'pixi.js';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d') as CanvasRenderingContext2D];
}

const cache = new Map<string, Texture>();
function cached(key: string, make: () => Texture): Texture {
  let t = cache.get(key);
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

/** White disc with a soft edge: light, glow, fog and smoke puffs. */
export function softDisc(px = 64): Texture {
  return cached(`disc${px}`, () => {
    const [c, g] = canvas(px, px);
    const h = px / 2;
    const grad = g.createRadialGradient(h, h, 0, h, h, h);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.7)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, px, px);
    return Texture.from(c);
  });
}

/** Tall flame blob: bright core at the bottom, fading upward. */
export function flameTexture(): Texture {
  return cached('flame', () => {
    const [c, g] = canvas(32, 48);
    g.setTransform(1, 0, 0, 1.5, 0, 0);
    const grad = g.createRadialGradient(16, 20, 0, 16, 20, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return Texture.from(c);
  });
}

/** Horizontal streak, bright at the head (right end), transparent tail: rain and storm. Draw along +x. */
export function streakTexture(): Texture {
  return cached('streak', () => {
    const [c, g] = canvas(32, 4);
    const grad = g.createLinearGradient(0, 0, 32, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.fillRect(0, 1, 32, 2);
    return Texture.from(c);
  });
}

/** Thin ring for ground ripples. */
export function ringTexture(): Texture {
  return cached('ring', () => {
    const [c, g] = canvas(32, 32);
    g.strokeStyle = 'rgba(255,255,255,1)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(16, 16, 13, 7, 0, 0, Math.PI * 2);
    g.stroke();
    return Texture.from(c);
  });
}

/** Transparent middle, dark edge. Tint is black; the sprite alpha sets the strength. */
export function vignetteTexture(): Texture {
  return cached('vignette', () => {
    const [c, g] = canvas(256, 256);
    const grad = g.createRadialGradient(128, 128, 60, 128, 128, 182);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    return Texture.from(c);
  });
}

/** Tileable-ish smooth noise for the heat displacement map. */
export function noiseTexture(): Texture {
  return cached('noise', () => {
    const n = 64;
    const [c, g] = canvas(n, n);
    const img = g.createImageData(n, n);
    let s = 12345;
    const rnd = (): number => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const base = new Float32Array(8 * 8).map(rnd);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * 8;
        const fy = (y / n) * 8;
        const x0 = Math.floor(fx) % 8;
        const y0 = Math.floor(fy) % 8;
        const x1 = (x0 + 1) % 8;
        const y1 = (y0 + 1) % 8;
        const tx = fx - Math.floor(fx);
        const ty = fy - Math.floor(fy);
        const a = (base[y0 * 8 + x0] as number) * (1 - tx) + (base[y0 * 8 + x1] as number) * tx;
        const b = (base[y1 * 8 + x0] as number) * (1 - tx) + (base[y1 * 8 + x1] as number) * tx;
        const v = Math.round((a * (1 - ty) + b * ty) * 255);
        const o = (y * n + x) * 4;
        img.data[o] = v;
        img.data[o + 1] = 255 - v;
        img.data[o + 2] = 128;
        img.data[o + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    const tex = Texture.from(c);
    tex.source.addressMode = 'repeat';
    return tex;
  });
}
