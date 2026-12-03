// Placement of structures while tool 'build' is armed (GDD 14, Bauen). Points: click. Wire: drag. Wall/barricade:
// corner clicks, double-click closes the outline (PlaceWallPerimeter). Gate: click on an existing wall.

import type { StructureKind } from '../../core/commands';
import type { CommandSink, SimView } from '../../core/types/app';
import { STRUCTURES } from '../../data/buildings/defense';
import {
  MIN_LINE_LENGTH_M,
  PERIMETER_DEDUPE_M,
  PERIMETER_KINDS,
  PERIMETER_MIN_POINTS,
  ROTATE_STEP,
} from '../../data/hud';
import { PREVIEW_SAMPLE_M } from '../../data/render-combat';
import { nearestWall, perimeterQuote, placeable } from '../../render/layers/build-preview';
import {
  activeTool,
  buildArm,
  buildState,
  cameraView,
  screenToWorld,
  toolDraft,
} from '../../render/view-state';
import { cancelTool, notify } from './zone-tools';

const LOCAL_PLAYER = 0;

/** Share of free samples along a line; the sim builds the free parts of a partly blocked line. */
function lineFreeShare(sim: SimView, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / PREVIEW_SAMPLE_M));
  let free = 0;
  for (let i = 0; i <= n; i++)
    if (placeable(sim.map, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) free++;
  return free / (n + 1);
}

/** Wall and barricade are drawn as a closed outline. */
export const isPerimeter = (structure: string): boolean =>
  (PERIMETER_KINDS as readonly string[]).includes(structure);

export function installBuildTool(sim: SimView, commands: CommandSink): () => void {
  let lineStart: { x: number; y: number } | null = null;
  const onCanvas = (e: Event): boolean => e.target instanceof HTMLCanvasElement;
  const arm = () => (activeTool.value === 'build' ? buildArm.value : null);

  const onDown = (e: PointerEvent): void => {
    const a = arm();
    if (!a || e.button !== 0 || !onCanvas(e)) return;
    const p = screenToWorld(e.clientX, e.clientY);
    // Invalid ground (off map, water, building): no command, the red preview is the hint.
    const spec = STRUCTURES[a.structure as StructureKind];
    if (isPerimeter(a.structure)) {
      const pts = toolDraft.points;
      const n = pts.length;
      const near =
        n >= 2 && Math.hypot(p.x - (pts[n - 2] as number), p.y - (pts[n - 1] as number)) < PERIMETER_DEDUPE_M;
      if (!near) pts.push(p.x, p.y);
      return;
    }
    if (a.structure === 'gate') {
      const hit = nearestWall(sim, p.x, p.y, cameraView.zoom);
      if (!hit) {
        notify('tool.gate.noWall');
        return;
      }
      commands.submit({
        playerId: LOCAL_PLAYER,
        type: 'PlaceStructure',
        payload: { kind: 'gate', points: [hit.x, hit.y], rotation: hit.angle },
      });
      if (!e.shiftKey) cancelTool();
      return;
    }
    // Lines may start on blocked ground: the sim builds the free stretches only.
    if (!spec.line && !placeable(sim.map, p.x, p.y)) {
      notify('tool.build.blocked');
      return;
    }
    if (spec.line) {
      lineStart = p;
      toolDraft.startX = p.x;
      toolDraft.startY = p.y;
    } else {
      commands.submit({
        playerId: LOCAL_PLAYER,
        type: 'PlaceStructure',
        payload: { kind: a.structure as StructureKind, points: [p.x, p.y], rotation: buildState.rotation },
      });
      if (!e.shiftKey) cancelTool();
    }
  };
  const onUp = (e: PointerEvent): void => {
    const a = arm();
    if (!lineStart || !a || a.kind !== 'structure' || e.button !== 0) return;
    const p = screenToWorld(e.clientX, e.clientY);
    const s = lineStart;
    lineStart = null;
    toolDraft.startX = Number.NaN;
    if (Math.hypot(p.x - s.x, p.y - s.y) < MIN_LINE_LENGTH_M) {
      notify('tool.build.lineShort');
      return;
    }
    const share = lineFreeShare(sim, s, p);
    if (share <= 0) notify('tool.build.lineBlocked');
    else {
      if (share < 1) notify('tool.build.linePartial');
      commands.submit({
        playerId: LOCAL_PLAYER,
        type: 'PlaceStructure',
        payload: { kind: a.structure as StructureKind, points: [s.x, s.y, p.x, p.y], rotation: 0 },
      });
      if (!e.shiftKey) cancelTool();
    }
  };
  const onDouble = (e: MouseEvent): void => {
    const a = arm();
    if (!a || !isPerimeter(a.structure) || !onCanvas(e)) return;
    const pts = toolDraft.points;
    if (pts.length / 2 < PERIMETER_MIN_POINTS) {
      notify('tool.wall.min');
      return;
    }
    const q = perimeterQuote(sim, a.structure as StructureKind, pts);
    if (q.lacks) {
      notify(q.lacks === 'money' ? 'tool.wall.noMoney' : 'tool.wall.noMaterial');
      return;
    }
    commands.submit({
      playerId: LOCAL_PLAYER,
      type: 'PlaceWallPerimeter',
      payload: { points: [...pts], kind: a.structure as 'wall' | 'barricade' },
    });
    cancelTool();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.code === 'Backspace' && arm() && isPerimeter(arm()?.structure ?? '')) {
      toolDraft.points.splice(Math.max(0, toolDraft.points.length - 2), 2);
      return;
    }
    if (e.code === 'KeyR' && !e.repeat && !e.ctrlKey && !e.metaKey && arm())
      buildState.rotation = (buildState.rotation + ROTATE_STEP) % (Math.PI * 2);
  };
  window.addEventListener('pointerdown', onDown);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('keydown', onKey);
  window.addEventListener('dblclick', onDouble);
  return () => {
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('dblclick', onDouble);
  };
}
