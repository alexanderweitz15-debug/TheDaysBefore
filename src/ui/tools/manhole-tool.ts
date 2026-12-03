// Seal tool (GDD 8, parasitic counter): click a manhole to order SealManhole. Shift keeps the tool armed.
import type { CommandSink, SimView } from '../../core/types/app';
import { ManholeLayer } from '../../render/layers/manholes';
import { activeTool, buildArm, cameraView, manholeState, screenToWorld } from '../../render/view-state';
import { cancelTool } from './zone-tools';

const LOCAL_PLAYER = 0;

export function armSealManhole(): void {
  cancelTool();
  buildArm.value = null;
  activeTool.value = 'sealManhole';
}

export function installManholeTool(sim: SimView, commands: CommandSink): () => void {
  const pick = (e: PointerEvent): number => {
    const map = sim.map;
    if (!map) return -1;
    const p = screenToWorld(e.clientX, e.clientY);
    return ManholeLayer.pick(map, p.x, p.y, cameraView.zoom);
  };
  const onMove = (e: PointerEvent): void => {
    if (activeTool.value !== 'sealManhole') {
      if (manholeState.hover !== -1) {
        manholeState.hover = -1;
        manholeState.version++;
      }
      return;
    }
    if (!(e.target instanceof HTMLCanvasElement)) return;
    const id = pick(e);
    if (id !== manholeState.hover) {
      manholeState.hover = id;
      manholeState.version++;
    }
  };
  const onDown = (e: PointerEvent): void => {
    if (activeTool.value !== 'sealManhole' || e.button !== 0 || !(e.target instanceof HTMLCanvasElement))
      return;
    const id = pick(e);
    if (id < 0 || manholeState.requested.has(id)) return;
    commands.submit({ playerId: LOCAL_PLAYER, type: 'SealManhole', payload: { manholeId: id } });
    manholeState.requested.add(id);
    manholeState.version++;
    if (!e.shiftKey) cancelTool();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerdown', onDown);
  return () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onDown);
  };
}
