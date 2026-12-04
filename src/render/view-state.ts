// View state shared between renderer and UI: debug overlay mode and camera transform for screen-to-world mapping.
import { signal } from '@preact/signals';
import type { RegimentMode, RegimentTypeId } from '../core/commands';

export const OVERLAY_MODES = [
  'off',
  'flow',
  'density',
  'infection',
  'noise',
  'safety',
  'sectors',
  'grid',
] as const;
export type OverlayMode = (typeof OVERLAY_MODES)[number];

export const overlayMode = signal<OverlayMode>('off');

/** Written by the camera every time it moves. Plain object so it can be read without reactivity. */
export const cameraView = { cx: 0, cy: 0, zoom: 1, width: 1, height: 1 };

export function screenToWorld(sx: number, sy: number): { x: number; y: number } {
  return {
    x: cameraView.cx + (sx - cameraView.width / 2) / cameraView.zoom,
    y: cameraView.cy + (sy - cameraView.height / 2) / cameraView.zoom,
  };
}

export type ToolName =
  | 'none'
  | 'corridor'
  | 'safeZone'
  | 'rallyPoint'
  | 'build'
  | 'attackArea'
  | 'placeRegiment'
  | 'sealManhole';

/** Active civil tool (keys K, Z, V). Set by the UI, drawn as a preview by the renderer. */
export const activeTool = signal<ToolName>('none');

/** Draft of the shape being drawn, in meters. Plain object, mutated by the UI, read by the renderer each frame. */
export const toolDraft = {
  /** Corridor points, flat x,y. */
  points: [] as number[],
  /** Safe zone drag start; NaN when not dragging. */
  startX: Number.NaN,
  startY: Number.NaN,
  /** Pointer position in world meters; NaN while the pointer is off the map. */
  cursorX: Number.NaN,
  cursorY: Number.NaN,
};

/** Structure selected by the player, or null. */
export const selectedStructure = signal<number | null>(null);

/** Regiment being placed (tool 'placeRegiment'): type and the mode chosen before placing. */
export const regimentDraft = signal<{ type: RegimentTypeId; mode: RegimentMode } | null>(null);
/** Pointer target of the placement tool: building under the pointer (-1 none), world position, placeable. */
export const placeHover = { buildingId: -1, x: Number.NaN, y: Number.NaN, valid: false };

/** What the build tool (tool 'build') places. */
export type BuildArm = { kind: 'structure'; structure: string };
export const buildArm = signal<BuildArm | null>(null);
/** Rotation for point structures, radians. */
export const buildState = { rotation: 0 };

/** One-shot camera request: the camera moves to (x, y) on its next update. */
export const cameraRequest = { pending: false, x: 0, y: 0, zoom: 0 };
/** zoom 0 keeps the current zoom. */
export function jumpCamera(x: number, y: number, zoom = 0): void {
  cameraRequest.x = x;
  cameraRequest.y = y;
  cameraRequest.zoom = zoom;
  cameraRequest.pending = true;
}

/** Screen shake offset in px, written by the effects layer, added by the camera. */
export const cameraShake = { x: 0, y: 0 };

/** City building (map.buildings index) picked for repurposing in the economy window, or null. */
export const repurposeTarget = signal<number | null>(null);

/** Baking progress of the current map, written by the renderer; the loading screen polls it. */
export const mapBake: { map: object | null; progress: number } = { map: null, progress: 0 };

/** Manhole under the pointer while the seal tool is armed (map.sewer index), -1 if none; plus seals ordered this mission. */
export const manholeState = { hover: -1, requested: new Set<number>(), version: 0 };

/** Thermal view (key T, GDD 5). Always available for now; the research lock comes later. */
export const thermalView = signal(false);

/** Atmosphere grids (0..255 per cell) for fire, smoke and light. Written by whoever receives the sim fields; read by the renderer. */
export interface AtmosphereGrid {
  widthCells: number;
  heightCells: number;
  cellSizeM: number;
  data: Uint8Array;
}
export const atmosphereFields: {
  fire: AtmosphereGrid | null;
  smoke: AtmosphereGrid | null;
  light: AtmosphereGrid | null;
  /** Bumped by setAtmosphereField so layers know to refresh. */
  version: number;
} = { fire: null, smoke: null, light: null, version: 0 };
export function setAtmosphereField(kind: 'fire' | 'smoke' | 'light', grid: AtmosphereGrid | null): void {
  atmosphereFields[kind] = grid;
  atmosphereFields.version++;
}

/** City building state for the map overlay (GDD 5: intact, damaged, burning, ruin). Missing index = intact. Filled when the sim delivers states. */
export type BuildingState = 'damaged' | 'burning' | 'ruin';
export const buildingStates = { map: new Map<number, BuildingState>(), version: 0 };
export function setBuildingStates(states: ReadonlyMap<number, BuildingState>): void {
  buildingStates.map = new Map(states);
  buildingStates.version++;
}

/** Short-lived light sources from combat events (muzzle flash, explosion). Ring buffer written by the FX layer, read by the lighting layer. */
export const LIGHT_FLASH_CAPACITY = 48;
export const lightFlashes = {
  x: new Float32Array(LIGHT_FLASH_CAPACITY),
  y: new Float32Array(LIGHT_FLASH_CAPACITY),
  /** Radius in meters. */
  r: new Float32Array(LIGHT_FLASH_CAPACITY),
  /** performance.now() of birth and duration in ms; born < 0 means unused. */
  born: new Float64Array(LIGHT_FLASH_CAPACITY).fill(-1),
  dur: new Float32Array(LIGHT_FLASH_CAPACITY),
  next: 0,
};
export function pushLightFlash(x: number, y: number, radiusM: number, nowMs: number, durMs: number): void {
  const i = lightFlashes.next;
  lightFlashes.next = (i + 1) % LIGHT_FLASH_CAPACITY;
  lightFlashes.x[i] = x;
  lightFlashes.y[i] = y;
  lightFlashes.r[i] = radiusM;
  lightFlashes.born[i] = nowMs;
  lightFlashes.dur[i] = durMs;
}
