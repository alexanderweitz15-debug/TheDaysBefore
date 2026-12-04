// Global keys: O cycles the debug overlay and requests the matching field from the sim; T toggles the thermal view.
import type { SimView } from '../core/types/app';
import { OVERLAY_MODES, overlayMode, thermalView } from '../render/view-state';
import { keyOf } from './settings/store';

export function installOverlayHotkey(sim: SimView): () => void {
  const onKey = (e: KeyboardEvent): void => {
    if ((e.code !== keyOf('overlay') && e.code !== keyOf('thermal')) || e.ctrlKey || e.metaKey || e.altKey)
      return;
    const el = document.activeElement;
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement
    )
      return;
    if (e.code === keyOf('thermal')) {
      if (!e.repeat) thermalView.value = !thermalView.value;
      return;
    }
    const next =
      OVERLAY_MODES[(OVERLAY_MODES.indexOf(overlayMode.value) + 1) % OVERLAY_MODES.length] ?? 'off';
    overlayMode.value = next;
    sim.requestDebugField(
      next === 'flow' || next === 'density' || next === 'infection' || next === 'noise' || next === 'safety'
        ? next
        : null,
    );
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
