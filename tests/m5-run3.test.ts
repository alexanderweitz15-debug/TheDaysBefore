// M5 acceptance run 3 (UI playthrough, stand c7ef02d): findings that can be checked without a browser.
// Each it.fails documents an open defect; remove .fails once the defect is fixed and the assertion holds.
// Fixed in M5d-B: save list names, menu z-index, lesson 2 end condition (now normal tests).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SimHost } from '../src/core/sim-host';
import { TERRAIN } from '../src/core/types/map';
import { ZONES } from '../src/data/agents/civilians';
import { de } from '../src/data/i18n/de';
import { makeSkirmish } from '../src/data/scenarios';
import { LESSONS } from '../src/data/tutorial';
import { createWorld } from '../src/sim/world';
import { scenarioName } from '../src/ui/saves';

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('M5 run 3: save list shows translated scenario names', () => {
  // scenarioName resolves ids through def.textKey (ids and text keys differ, e.g. tutorial-1 vs tutorial1).
  it('every lesson scenario id resolves to a translated name', () => {
    const defs = [...LESSONS.map((l) => l.scenario), makeSkirmish(0)];
    for (const def of defs) {
      expect(de, `scenario.${def.textKey}.name`).toHaveProperty(`scenario.${def.textKey}.name`);
      const name = scenarioName(def.id);
      expect(name).not.toBe(def.id);
      expect(name).not.toMatch(/^scenario\./);
    }
  });
});

describe('M5 run 3: pause menu stays clickable above the regiment list', () => {
  // The regiment list (.sz-regs) must not cover the centred pause menu (.sz-menu) or dialogs: layers come from --sz-z-*.
  const css = read('src/ui/styles.css');
  const layer = (selector: string): number => {
    const escaped = selector.replace(/[.]/g, '\\.');
    const block = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    const value = /z-index\s*:\s*([^;]+);/.exec(block)?.[1]?.trim() ?? '';
    const variable = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value)?.[1];
    const resolved = variable ? new RegExp(`${variable}\\s*:\\s*(\\d+)`).exec(css)?.[1] : value;
    return Number(resolved);
  };

  it('.sz-menu has an explicit z-index above the HUD panels', () => {
    expect(layer('.sz-menu')).toBeGreaterThan(layer('.sz-regs'));
  });

  it('the saves dialog sits above the menu', () => {
    expect(layer('.sz-saves')).toBeGreaterThan(layer('.sz-menu'));
  });
});

describe('M5 run 3: lesson 1 text matches the safe zone capacity rule', () => {
  // GDD 7 and zones.ts safeCapacity: capacity counts building area only (0,5 per m2). Step 8 explains that; the
  // goal (sheltered condition of the lesson) must be reachable with the buildings around the lesson site (the HQ).
  const REACH_M = 240;

  it('buildings within reach of the lesson site hold at least the target capacity', () => {
    const def = LESSONS[0]!.scenario;
    const goalStep = LESSONS[0]!.steps.find((st) => st.done.kind === 'sheltered');
    const goal = goalStep?.done.kind === 'sheltered' ? goalStep.done.min : 0;
    expect(goal).toBeGreaterThan(0);
    const host = new SimHost(def.seed, { size: def.size, scenario: def }, createWorld);
    host.runTick();
    const { map } = host.world;
    const cm = map.cellSizeM;
    const hq = host.world.mission().buildings.find((b) => b.kind === 'hq');
    const B = map.buildings;
    const id = hq?.buildingId ?? -1;
    const cx = id >= 0 ? ((B.x[id] as number) + (B.w[id] as number) / 2) * cm : (map.widthCells * cm) / 2;
    const cy = id >= 0 ? ((B.y[id] as number) + (B.h[id] as number) / 2) * cm : (map.heightCells * cm) / 2;
    let cells = 0;
    for (let y = 0; y < map.heightCells; y++)
      for (let x = 0; x < map.widthCells; x++) {
        if (map.terrain[y * map.widthCells + x] !== TERRAIN.building) continue;
        if (Math.abs((x + 0.5) * cm - cx) <= REACH_M && Math.abs((y + 0.5) * cm - cy) <= REACH_M) cells++;
      }
    expect(cells * cm * cm * ZONES.safeZoneCapacityPerM2).toBeGreaterThanOrEqual(goal);
  });
});

describe('M5 run 3: lesson 2 last step does not report success on a lost lesson', () => {
  // The last step must not complete on the bare phase "ended" (also true after total loss); it needs a victory.
  it('the final step condition is a victory', () => {
    const last = LESSONS[1]!.steps[LESSONS[1]!.steps.length - 1]!;
    expect(last.done).toEqual({ kind: 'victory' });
  });
});
