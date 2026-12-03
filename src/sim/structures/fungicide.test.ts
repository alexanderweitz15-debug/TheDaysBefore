// Fungicide plant (GDD 9): lowers spores around it once per second, scaled by the power coverage; draws power.
import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { STRUCTURE_RULES } from '../../data/buildings/defense';
import { STRUCTURE_MATERIAL } from '../../data/economy/economy';
import { emptyWorld, run, send } from '../combat/test-fixtures';
import { R } from '../economy/economy';
import { missionWorld } from '../economy/test-fixtures';
import { HZ_SPORES } from '../infection/hazards';
import type { CityWorld } from '../world';
import { SK, SS_DONE } from './kinds';
import { finishStructure } from './structure-system';

const F = STRUCTURE_RULES.fungicide;

/** Places a fungicide plant at (x, y), finishes it and returns its slot. */
function plant(w: CityWorld, x: number, y: number): number {
  send(w, {
    playerId: 0,
    type: 'PlaceStructure',
    payload: { kind: 'fungicide', points: [x, y], rotation: 0 },
  });
  const S = w.s.structures;
  for (let i = 0; i < S.highWater; i++)
    if (S.alive[i] && S.kind[i] === SK.fungicide) {
      finishStructure(w.s, i, w.s.tick);
      return i;
    }
  return -1;
}

describe('fungicide plant', () => {
  it('lowers spores within radiusM by sporesPerS per second; spores farther away stay', () => {
    const w = emptyWorld();
    const s = w.s;
    const i = plant(w, 50, 50);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(s.structures.state[i]).toBe(SS_DONE);
    const far = 50 + F.radiusM + 40;
    s.hazards.emit(HZ_SPORES, 60, 50, 1, 200);
    s.hazards.emit(HZ_SPORES, far, 50, 1, 200);
    run(w, TICK_RATE);
    // Both decay naturally; the plant takes sporesPerS more near it.
    expect(s.hazards.at(HZ_SPORES, far, 50) - s.hazards.at(HZ_SPORES, 60, 50)).toBeCloseTo(F.sporesPerS, 3);
    run(w, 10 * TICK_RATE);
    expect(s.hazards.at(HZ_SPORES, 60, 50)).toBe(0);
    expect(s.hazards.at(HZ_SPORES, far, 50)).toBeGreaterThan(0);
  });

  it('missions: costs material, draws power; without power supply it does nothing', () => {
    const w = missionWorld({ startResources: { money: 100_000, material: 1000, personnel: 100 } });
    const s = w.s;
    const e = s.eco;
    const m0 = e.amount[R.material] as number;
    const x = e.hqX + 40;
    const y = e.hqY;
    const i = plant(w, x, y);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(m0 - (e.amount[R.material] as number)).toBe(STRUCTURE_MATERIAL.fungicide);
    const d0 = e.powerDemand;
    run(w, 2 * TICK_RATE);
    expect(e.powerDemand - d0).toBeGreaterThanOrEqual(F.powerDemand);
    // No power plant at the start: demand without supply, coverage 0; the spores stay (natural decay only).
    expect(e.coverage[R.power]).toBe(0);
    s.hazards.emit(HZ_SPORES, x + 10, y, 1, 200);
    s.hazards.emit(HZ_SPORES, x + F.radiusM + 40, y, 1, 200);
    run(w, TICK_RATE - (s.tick % TICK_RATE));
    expect(s.hazards.at(HZ_SPORES, x + 10, y)).toBeCloseTo(s.hazards.at(HZ_SPORES, x + F.radiusM + 40, y), 3);
  });
});
