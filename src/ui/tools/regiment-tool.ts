// Regiment placement (decision 2026-12-03): a card in the command bar arms the tool; a click on a building sets up a
// garrison, a click on open ground places types without garrison. Shift keeps the tool armed.
import type { RegimentMode, RegimentTypeId, ResourceId } from '../../core/commands';
import type { CommandSink, SimView } from '../../core/types/app';
import type { MissionView } from '../../core/types/mission';
import { RESOURCE_ORDER } from '../../data/hud-economy';
import { DEFAULT_REGIMENT_MODE } from '../../data/hud-regiments';
import type { MessageKey } from '../../data/i18n/de';
import { garrisonCapacity } from '../../data/orders';
import { REGIMENTS } from '../../data/regiments';
import { activeTool, placeHover, regimentDraft, screenToWorld } from '../../render/view-state';
import { menuVisible, settingsOpen } from '../ui-state';
import { buildingAt } from './select-tool';
import { cancelTool } from './zone-tools';

const LOCAL_PLAYER = 0;

/** First resource the stock cannot pay, or null. */
export function lackingResource(
  mission: MissionView | null,
  cost: Record<ResourceId, number>,
): ResourceId | null {
  if (!mission) return null;
  return RESOURCE_ORDER.find((r) => cost[r] > (mission.resources[r]?.amount ?? 0)) ?? null;
}

export function squadCount(type: RegimentTypeId, level: number): number {
  const sq = REGIMENTS[type].squads[Math.max(0, Math.min(3, level - 1))] ?? {};
  return Object.values(sq).reduce((a, n) => a + (n ?? 0), 0);
}

/** Garrison room of a map building: floors, capacity in squads and squads already used by regiments. */
export function buildingRoom(
  sim: SimView,
  id: number,
): { floors: number; capacity: number; free: number } | null {
  const m = sim.map;
  if (!m || id < 0 || id >= m.buildings.count) return null;
  const floors = m.buildings.floors[id] as number;
  const capacity = garrisonCapacity(floors, (m.buildings.w[id] as number) * (m.buildings.h[id] as number));
  let used = 0;
  for (const r of sim.mission?.regiments ?? [])
    if (r.post.buildingId === id) used += squadCount(r.type, r.level);
  return { floors, capacity, free: Math.max(0, capacity - used) };
}

export interface PlaceCheck {
  ok: boolean;
  /** Message key explaining the state (hint or reason). */
  key: MessageKey;
  params?: Record<string, string | number>;
  room?: { floors: number; capacity: number; free: number };
}

/** Whether the draft can be placed at the current hover target. */
export function checkPlacement(sim: SimView, type: RegimentTypeId): PlaceCheck {
  const spec = REGIMENTS[type];
  const miss = lackingResource(sim.mission, spec.cost[0] as Record<ResourceId, number>);
  if (miss) return { ok: false, key: 'regiment.place.noFunds', params: { resource: miss } };
  const b = placeHover.buildingId;
  if (spec.garrison) {
    if (b < 0) return { ok: false, key: 'regiment.place.noBuilding' };
    const room = buildingRoom(sim, b);
    if (!room) return { ok: false, key: 'regiment.place.noBuilding' };
    if (room.free < squadCount(type, 1)) return { ok: false, key: 'regiment.place.full', room };
    return { ok: true, key: 'regiment.place.ok', room };
  }
  if (!Number.isFinite(placeHover.x)) return { ok: false, key: 'tool.regiment.spot' };
  if (b >= 0) return { ok: false, key: 'regiment.place.onBuilding' };
  return { ok: true, key: 'regiment.place.ok' };
}

export function armRegiment(type: RegimentTypeId): void {
  cancelTool();
  regimentDraft.value = { type, mode: DEFAULT_REGIMENT_MODE };
  activeTool.value = 'placeRegiment';
}

export function setDraftMode(mode: RegimentMode): void {
  const d = regimentDraft.value;
  if (d) regimentDraft.value = { ...d, mode };
}

export function installRegimentTool(sim: SimView, commands: CommandSink): () => void {
  const active = (): boolean => activeTool.value === 'placeRegiment' && regimentDraft.value !== null;
  const onCanvas = (e: Event): boolean => e.target instanceof HTMLCanvasElement;
  const hover = (e: PointerEvent): void => {
    if (!onCanvas(e)) {
      placeHover.buildingId = -1;
      placeHover.x = Number.NaN;
      placeHover.y = Number.NaN;
      placeHover.valid = false;
      return;
    }
    const p = screenToWorld(e.clientX, e.clientY);
    placeHover.x = p.x;
    placeHover.y = p.y;
    placeHover.buildingId = buildingAt(sim, p.x, p.y);
    const d = regimentDraft.peek();
    placeHover.valid = d ? checkPlacement(sim, d.type).ok : false;
  };
  const onMove = (e: PointerEvent): void => {
    if (active()) hover(e);
  };
  const onDown = (e: PointerEvent): void => {
    const d = regimentDraft.peek();
    if (!active() || !d || e.button !== 0 || !onCanvas(e) || menuVisible.value || settingsOpen.value) return;
    hover(e);
    const c = checkPlacement(sim, d.type);
    if (!c.ok) return;
    const target =
      placeHover.buildingId >= 0 && REGIMENTS[d.type].garrison
        ? { buildingId: placeHover.buildingId }
        : { x: placeHover.x, y: placeHover.y };
    commands.submit({
      playerId: LOCAL_PLAYER,
      type: 'PlaceRegiment',
      payload: { regimentType: d.type, target, mode: d.mode },
    });
    if (!e.shiftKey) cancelTool();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerdown', onDown);
  return () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onDown);
  };
}
