// Bootstrap: worker-backed simulation, renderer, UI overlay.
import { SimClient } from './core/sim-client';
import { FREE_MODE } from './data/scenarios';
import { createRenderer } from './render/renderer';
import { type BuildingState, setAtmosphereField, setBuildingStates } from './render/view-state';
import { mountUi } from './ui/app';

/** Sim building state index (0 intact, 1 damaged, 2 burning, 3 ruin) to the render state; intact is absent. */
const BUILDING_STATE_BY_INDEX: readonly (BuildingState | undefined)[] = [
  undefined,
  'damaged',
  'burning',
  'ruin',
];

async function boot(): Promise<void> {
  const mapHost = document.getElementById('map');
  const uiRoot = document.getElementById('ui');
  if (!mapHost || !uiRoot) throw new Error('index.html is missing #map or #ui');
  const sim = new SimClient(FREE_MODE.seed, FREE_MODE.size, (err) => {
    console.error('Simulation crashed', err.message, { seed: err.seed, commands: err.commandLog.length });
  });
  // M7: atmosphere grids and building states go straight to the render view state.
  sim.onAtmosphere((fields) => {
    for (const f of fields)
      if (f.kind === 'fire' || f.kind === 'smoke' || f.kind === 'light') setAtmosphereField(f.kind, f);
  });
  sim.onBuildingStates((states) => {
    const map = new Map<number, BuildingState>();
    for (let i = 0; i < states.length; i++) {
      const st = BUILDING_STATE_BY_INDEX[states[i] as number];
      if (st) map.set(i, st);
    }
    setBuildingStates(map);
  });
  const renderer = await createRenderer(mapHost, sim);
  mountUi(uiRoot, { sim, commands: sim, session: sim, renderer });
}

void boot();
