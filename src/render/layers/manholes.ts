// Sewer manholes on the map (GDD 8, parasitic counter "Kanaldeckel versiegeln"): rings at the manhole positions,
// schematic tunnels while the seal tool is armed. Sealed state is shown for orders given this mission.
import { Container, Graphics } from 'pixi.js';
import type { CityMapData } from '../../core/types/map';
import {
  MANHOLE_MIN_ZOOM,
  MANHOLE_PICK_PX,
  MANHOLE_RADIUS_PX,
  MANHOLE_TUNNEL_ALPHA,
} from '../../data/render';
import { palette } from '../palette';
import { cameraView, manholeState } from '../view-state';

export class ManholeLayer {
  readonly view = new Container();
  private readonly tunnels = new Graphics();
  private readonly marks = new Graphics();
  private map: CityMapData | null = null;
  private key = '';

  constructor() {
    this.view.addChild(this.tunnels, this.marks);
    this.view.visible = false;
  }

  setMap(map: CityMapData): void {
    this.map = map;
    manholeState.requested.clear();
    manholeState.hover = -1;
    this.key = '';
    const { sewer } = map;
    const g = this.tunnels;
    g.clear();
    for (let i = 0; i < sewer.edgeCount; i++) {
      const a = sewer.edgeA[i] as number;
      const b = sewer.edgeB[i] as number;
      g.moveTo(sewer.x[a] as number, sewer.y[a] as number).lineTo(sewer.x[b] as number, sewer.y[b] as number);
    }
    g.stroke({ width: 1, color: palette.sewer.open.color, alpha: MANHOLE_TUNNEL_ALPHA, pixelLine: true });
  }

  update(
    zoom: number,
    armed: boolean,
    patterns: boolean,
    sewer: { sealed: number[]; sealing: number[] } | undefined,
  ): void {
    const map = this.map;
    const show = map !== null && (armed || zoom >= MANHOLE_MIN_ZOOM);
    this.view.visible = show;
    this.tunnels.visible = armed;
    if (!show || !map) return;
    const sealedN = sewer?.sealed.length ?? 0;
    const key = `${sealedN}|${sewer?.sealing.length ?? 0}|${zoom.toFixed(3)}|${manholeState.version}|${manholeState.hover}|${Math.round(cameraView.cx / 20)}|${Math.round(cameraView.cy / 20)}|${patterns}`;
    if (key === this.key) return;
    this.key = key;
    const sealedSet = new Set(sewer?.sealed ?? []);
    const sealingSet = new Set(sewer?.sealing ?? []);
    const sw = map.sewer;
    const g = this.marks;
    g.clear();
    const r = MANHOLE_RADIUS_PX / zoom;
    const hw = cameraView.width / 2 / zoom + r + 25;
    const hh = cameraView.height / 2 / zoom + r + 25;
    const px = 1 / zoom;
    for (let i = 0; i < sw.manholeCount; i++) {
      const x = sw.x[i] as number;
      const y = sw.y[i] as number;
      if (Math.abs(x - cameraView.cx) > hw || Math.abs(y - cameraView.cy) > hh) continue;
      const sealed = sealedSet.has(i);
      const _working = !sealed && (sealingSet.has(i) || manholeState.requested.has(i));
      const hover = manholeState.hover === i;
      const color = hover
        ? palette.sewer.pick.color
        : sealed
          ? palette.sewer.sealed.color
          : palette.sewer.open.color;
      g.circle(x, y, r);
      if (sealed) {
        g.fill(color);
        g.moveTo(x - r * 0.6, y - r * 0.6).lineTo(x + r * 0.6, y + r * 0.6);
        g.moveTo(x + r * 0.6, y - r * 0.6).lineTo(x - r * 0.6, y + r * 0.6);
        g.stroke({ width: 1.5 * px, color: palette.map.ground });
      } else {
        g.stroke({ width: (hover ? 2.5 : 1.5) * px, color });
        // Pattern mode: a second inner ring tells open covers from sealed ones without hue.
        if (patterns) g.circle(x, y, r * 0.5).stroke({ width: px, color });
      }
    }
  }

  /** Nearest manhole to a world point within the pick tolerance, or -1. */
  static pick(map: CityMapData, x: number, y: number, zoom: number): number {
    const tol = MANHOLE_PICK_PX / zoom;
    let best = -1;
    let bestD = tol;
    const { sewer } = map;
    for (let i = 0; i < sewer.manholeCount; i++) {
      const d = Math.hypot((sewer.x[i] as number) - x, (sewer.y[i] as number) - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }
}
