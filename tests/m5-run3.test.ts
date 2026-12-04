// M5 acceptance run 3 (UI playthrough, stand c7ef02d): findings that can be checked without a browser.
// Each it.fails documents an open defect; remove .fails once the defect is fixed and the assertion holds.
// Fixed in M5d-B: save list names, menu z-index, lesson 2 end condition (now normal tests).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Command } from '../src/core/commands';
import { SimHost } from '../src/core/sim-host';
import type { WorldOptions } from '../src/core/types/sim';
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
  // GDD 7 and zones.ts safeCapacity: capacity counts building cells only. Lesson text tutorial.l1.safeZone promises
  // "0,5 Menschen je m2, fuer 200 Gerettete mindestens 400 m2, etwa 20 mal 20 m". On a normal street grid a 20x20 m
  // zone holds far less than 200 (UI run: 24x22 m gave 0/72), so a player who follows the text cannot reach the goal.
  it.fails('a 20 x 20 m zone placed on built-up ground holds 200 on average', () => {
    const def = LESSONS[0]!.scenario;
    const options: WorldOptions = { size: def.size, scenario: def };
    const host = new SimHost(def.seed, options, createWorld);
    const cmd = (type: Command['type'], payload: unknown): void =>
      host.enqueue({ tick: host.tick, playerId: 0, type, payload } as Command);
    const caps: number[] = [];
    const size = 20;
    const { widthCells, cellSizeM } = host.world.map;
    const mapM = widthCells * cellSizeM;
    for (let x = 100; x < mapM - 100 && caps.length < 12; x += 80) {
      const y = mapM / 2 + (caps.length % 3) * 60 - 60;
      cmd('PlaceSafeZone', { x0: x, y0: y, x1: x + size, y1: y + size });
      host.runTick();
      const zones = host.world.zones();
      const z = zones[zones.length - 1];
      if (z) caps.push(z.capacity);
      if (z) cmd('RemoveZone', { id: z.id });
      host.runTick();
    }
    expect(caps.length).toBeGreaterThan(5);
    const mean = caps.reduce((a, b) => a + b, 0) / caps.length;
    expect(mean).toBeGreaterThanOrEqual(200);
  });
});

describe('M5 run 3: lesson 2 last step does not report success on a lost lesson', () => {
  // The last step must not complete on the bare phase "ended" (also true after total loss); it needs a victory.
  it('the final step condition is a victory', () => {
    const last = LESSONS[1]!.steps[LESSONS[1]!.steps.length - 1]!;
    expect(last.done).toEqual({ kind: 'victory' });
  });
});
