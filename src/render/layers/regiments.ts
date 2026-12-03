// Regiments on the map (decision 2026-12-03): post marker (building outline or diamond on open ground), level dots,
// strength bar, hunt radius while hunting, plus the placement preview. Status is coded by line style as well as color:
// holding solid, hunting dashed, moving dotted, broken thin.
import { Graphics } from 'pixi.js';
import type { RegimentMode, RegimentTypeId } from '../../core/commands';
import type { CityMapData } from '../../core/types/map';
import type { RegimentView } from '../../core/types/regiments';
import {
  HUNT_RING_ALPHA,
  LEVEL_DOT_PX,
  REGIMENT_DASH_PX,
  REGIMENT_LINE_PX,
  REGIMENT_WEAK,
  SPOT_MARKER_PX,
} from '../../data/hud-regiments';
import { REGIMENTS } from '../../data/regiments';
import { palette } from '../palette';
import { activeTool, placeHover, regimentDraft } from '../view-state';
import { dashed } from './zones';

type Rect = [number, number, number, number];
const RING_STEPS = 64;

export class RegimentsLayer {
  readonly view = new Graphics();
  private map: CityMapData | null = null;

  setMap(map: CityMapData): void {
    this.map = map;
    this.view.clear();
  }

  /** Footprint of a city building in meters. */
  private rect(b: number): Rect | null {
    const m = this.map;
    if (!m || b < 0 || b >= m.buildings.count) return null;
    const cs = m.cellSizeM;
    return [
      (m.buildings.x[b] as number) * cs,
      (m.buildings.y[b] as number) * cs,
      (m.buildings.w[b] as number) * cs,
      (m.buildings.h[b] as number) * cs,
    ];
  }

  update(regiments: readonly RegimentView[], zoom: number): void {
    const g = this.view;
    g.clear();
    if (!this.map) return;
    const px = 1 / zoom;
    for (const r of regiments) this.regiment(g, r, px);
    this.preview(g, px);
  }

  private regiment(g: Graphics, r: RegimentView, px: number): void {
    const weak = r.strength < REGIMENT_WEAK || r.status === 'broken';
    const hunting = r.mode === 'seekDestroy';
    const color = weak
      ? palette.orders.failing.color
      : r.status === 'broken'
        ? palette.orders.lost.color
        : hunting
          ? palette.orders.hunt.color
          : palette.orders.active.color;
    const w = REGIMENT_LINE_PX * px;
    const rect = r.post.buildingId >= 0 ? this.rect(r.post.buildingId) : null;
    // Anchor of dots and bar: top edge of the building or above the spot marker.
    let ax: number;
    let ay: number;
    let aw: number;
    if (rect) {
      const pad = 1.5 * px;
      const box = [
        rect[0] - pad,
        rect[1] - pad,
        rect[0] + rect[2] + pad,
        rect[1] - pad,
        rect[0] + rect[2] + pad,
        rect[1] + rect[3] + pad,
        rect[0] - pad,
        rect[1] + rect[3] + pad,
        rect[0] - pad,
        rect[1] - pad,
      ];
      this.line(g, box, r.status, hunting, px, color);
      [ax, ay, aw] = [rect[0], rect[1] - pad, rect[2]];
      if (r.status === 'holding' && !hunting)
        g.rect(rect[0], rect[1], rect[2], rect[3]).fill({ color, alpha: 0.08 });
    } else {
      const s = SPOT_MARKER_PX * px;
      const { x, y } = r.post;
      g.poly([x, y - s, x + s, y, x, y + s, x - s, y]).fill({ color: 0x0f161e, alpha: 0.7 });
      g.poly([x, y - s, x + s, y, x, y + s, x - s, y]).stroke({ width: w, color });
      [ax, ay, aw] = [x - s * 1.4, y - s, s * 2.8];
    }
    // Hunt radius around the post while hunting (radius 0 = whole city: no ring).
    const radius = REGIMENTS[r.type].huntRadiusM;
    if (hunting && radius > 0 && r.status !== 'broken') {
      const cx = rect ? rect[0] + rect[2] / 2 : r.post.x;
      const cy = rect ? rect[1] + rect[3] / 2 : r.post.y;
      this.ring(g, cx, cy, radius, px, palette.orders.hunt.color);
    }
    // Strength bar and level dots above the post.
    const bh = 4 * px;
    const by = ay - bh - 2 * px;
    g.rect(ax, by, aw, bh).fill({ color: 0x0f161e, alpha: 0.8 });
    g.rect(ax, by, aw * Math.max(0, Math.min(1, r.strength)), bh).fill({ color });
    const dr = LEVEL_DOT_PX * px;
    for (let i = 0; i < 4; i++) {
      const x = ax + dr + i * dr * 2.8;
      g.circle(x, by - dr * 1.6, dr);
      if (i < r.level) g.fill({ color });
      else g.stroke({ width: px, color });
    }
  }

  private line(
    g: Graphics,
    pts: readonly number[],
    status: RegimentView['status'],
    hunting: boolean,
    px: number,
    color: number,
  ): void {
    const w = REGIMENT_LINE_PX * px;
    if (status === 'holding' && !hunting) {
      g.moveTo(pts[0] as number, pts[1] as number);
      for (let i = 2; i + 1 < pts.length; i += 2) g.lineTo(pts[i] as number, pts[i + 1] as number);
      g.stroke({ width: w, color });
      return;
    }
    const moving = status === 'moving';
    dashed(g, pts, (moving ? 2 : REGIMENT_DASH_PX) * px, (moving ? 5 : 6) * px);
    g.stroke({ width: status === 'broken' ? w / 2 : w, color });
  }

  private ring(g: Graphics, cx: number, cy: number, radius: number, px: number, color: number): void {
    const pts: number[] = [];
    for (let i = 0; i <= RING_STEPS; i++) {
      const a = (i / RING_STEPS) * Math.PI * 2;
      pts.push(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    }
    g.circle(cx, cy, radius).fill({ color, alpha: HUNT_RING_ALPHA });
    dashed(g, pts, REGIMENT_DASH_PX * px, REGIMENT_DASH_PX * 0.7 * px);
    g.stroke({ width: 2 * px, color });
  }

  private preview(g: Graphics, px: number): void {
    const d = regimentDraft.value;
    if (activeTool.value !== 'placeRegiment' || !d) return;
    const spec = REGIMENTS[d.type];
    const col = placeHover.valid ? palette.orders.draft.color : palette.orders.failing.color;
    const w = REGIMENT_LINE_PX * px;
    const r = spec.garrison ? this.rect(placeHover.buildingId) : null;
    if (r) {
      g.rect(r[0], r[1], r[2], r[3]).fill({ color: col, alpha: 0.18 }).stroke({ width: w, color: col });
      this.previewRing(g, r[0] + r[2] / 2, r[1] + r[3] / 2, d.type, d.mode, px, col);
    } else if (!spec.garrison && Number.isFinite(placeHover.x)) {
      const s = SPOT_MARKER_PX * px;
      const { x, y } = placeHover;
      g.poly([x, y - s, x + s, y, x, y + s, x - s, y])
        .fill({ color: col, alpha: 0.18 })
        .stroke({ width: w, color: col });
      this.previewRing(g, x, y, d.type, d.mode, px, col);
    }
  }

  private previewRing(
    g: Graphics,
    cx: number,
    cy: number,
    type: RegimentTypeId,
    mode: RegimentMode,
    px: number,
    color: number,
  ): void {
    const radius = REGIMENTS[type].huntRadiusM;
    if (mode === 'seekDestroy' && radius > 0) this.ring(g, cx, cy, radius, px, color);
  }
}
