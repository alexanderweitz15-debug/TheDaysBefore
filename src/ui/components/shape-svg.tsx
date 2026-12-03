// Zombie silhouettes as inline SVG for the codex. Mirrors the sprite shapes of render/layers/shapes.ts (GDD 5).
import type { ZombieShape } from '../../data/render';

const P = (pts: Array<[number, number]>): string =>
  `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
const ring = (n: number, r: (i: number) => number, rot = 0): string =>
  P(
    Array.from({ length: n }, (_, i): [number, number] => {
      const a = (i / n) * Math.PI * 2 + rot;
      return [16 + Math.cos(a) * r(i), 16 + Math.sin(a) * r(i)];
    }),
  );
const circle = (cx: number, cy: number, r: number): string =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

const SHAPES: Record<ZombieShape, string> = {
  diamond: 'M16 1 31 16 16 31 1 16Z',
  ellipse: 'M7 16a9 15 0 1 0 18 0a9 15 0 1 0 -18 0Z',
  notched: 'M1 16 11 1 16 9 21 1 31 16 16 31Z',
  rimmed: 'M2 2h28v28H2ZM5 5v22h22V5ZM11 11h10v10H11Z',
  star: ring(16, (i) => (i % 2 === 0 ? 15 : 7.5), -Math.PI / 2),
  triangle: 'M16 1 31 29H1Z',
  bloated: `${ring(20, (i) => (i % 2 === 0 ? 15 : 12))}${circle(16, 16, 4)}`,
  spore: `M16 7 25 16 16 25 7 16Z${[0, 1, 2, 3, 4, 5, 6].map((i) => circle(16 + Math.cos((i / 7) * Math.PI * 2) * 13, 16 + Math.sin((i / 7) * Math.PI * 2) * 13, 2.2)).join('')}`,
  asterisk: 'M15 1h2v30h-2ZM2 8l1-1.7 27 15.4-1 1.7ZM30 8l-1-1.7L2 21.7l1 1.7Z',
  fruit: `${ring(8, () => 15, Math.PI / 8)}${ring(8, () => 12, Math.PI / 8)}${ring(8, () => 8, Math.PI / 8)}`,
  hexagon: ring(6, () => 15),
  swarm: [
    [16, 16],
    [6, 10],
    [25, 8],
    [27, 20],
    [14, 27],
    [5, 22],
    [19, 4],
    [10, 17],
  ]
    .map(([x, y]) => circle(x as number, y as number, 2.6))
    .join(''),
  cross: 'M12 1h8v11h11v8H20v11h-8V20H1v-8h11Z',
  crescent: 'M18 1A15 15 0 1 0 18 31 11 11 0 0 1 18 1Z',
  plate: 'M8 1h16l7 7v16l-7 7H8l-7-7V8ZM13 10v12h6V10Z',
  arrow: 'M16 1 31 31 16 22 1 31Z',
  wing: 'M1 6 16 17 31 6 16 31Z',
  drop: `M16 1 27 17 16 31 5 17Z${circle(16, 20, 4)}`,
};

export function ShapeSvg({ shape, color, size = 48 }: { shape: ZombieShape; color: string; size?: number }) {
  return (
    <svg
      class="sz-shape"
      viewBox="0 0 32 32"
      width={`${size / 16}rem`}
      height={`${size / 16}rem`}
      aria-hidden="true"
    >
      <path d={SHAPES[shape]} fill={color} fill-rule="evenodd" />
    </svg>
  );
}
