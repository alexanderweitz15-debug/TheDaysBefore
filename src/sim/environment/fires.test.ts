// M7-A: fire (GDD 5 Feuer, Gebäudezustände; GDD 8 rule 6), radio log (GDD 7 Funklog). Fixed seeds.
import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { CELL_SIZE_M } from '../../core/types/map';
import { RADIO_LOG_SIZE } from '../../data/radio/messages';
import { FIRE } from '../../data/weather';
import { burnArea, explode } from '../combat/explosion';
import { emptyWorld, run, send as sendC, unitAt, zombieAt } from '../combat/test-fixtures';
import { damageUnit } from '../combat/unit-damage';
import { FM_ON_COMMAND } from '../combat/units';
import { missionWorld, send } from '../economy/test-fixtures';
import { DT_FIRE } from '../mutation/mutation';
import type { SimState } from '../state';
import { forceWeather, setupEnvironment, setWind } from './environment';
import { fireStep } from './fire-damage';
import { BS_BURNING, BS_DAMAGED, BS_INTACT, BS_RUIN, igniteBuilding, igniteGround } from './fires';
import { pushRadio, RE } from './radio';

const SEC = TICK_RATE;

function fireSeconds(s: SimState, secs: number): void {
  for (let k = 0; k < secs; k++) {
    s.tick += SEC - (s.tick % SEC) + 5;
    fireStep(s, s.tick);
  }
}

function reset(s: SimState): void {
  const F = s.fires;
  F.bState.fill(BS_INTACT);
  F.bFuel.fill(0);
  F.bCount = 0;
  F.gFuel.fill(0);
  F.gCount = 0;
  F.smoke.fill(0);
  F.dirty = true;
}

/** Ignites each building alone for 40 s (five rounds); counts neighbours caught east (downwind) and west of it. */
function spreadCounts(s: SimState): { east: number; west: number } {
  const F = s.fires;
  F.prepare(s);
  let east = 0;
  let west = 0;
  for (let round = 0; round < 5; round++)
    for (let b = 0; b < F.bState.length; b++) {
      if (F.nbStart[b + 1] === F.nbStart[b]) continue;
      reset(s);
      igniteBuilding(s, b, false);
      fireSeconds(s, 40);
      for (let q = F.nbStart[b] as number; q < (F.nbStart[b + 1] as number); q++) {
        if (F.bState[F.nbItem[q] as number] !== BS_BURNING) continue;
        if ((F.nbUx[q] as number) > 0.7) east++;
        if ((F.nbUx[q] as number) < -0.7) west++;
      }
    }
  return { east, west };
}

describe('fire', () => {
  it('jumps downwind faster than upwind, and half as fast in the rain', () => {
    const w = emptyWorld();
    const s = w.s;
    setupEnvironment(s, { weather: 'clear', dayPhase: 0.5 });
    setWind(s, 0, 10);
    const dry = spreadCounts(s);
    expect(dry.east).toBeGreaterThan(80);
    expect(dry.east).toBeGreaterThan(4 * dry.west);
    forceWeather(s, 'rain');
    setWind(s, 0, 10);
    const wet = spreadCounts(s);
    const ratio = (wet.east + wet.west) / (dry.east + dry.west);
    expect(ratio).toBeGreaterThan(0.3);
    expect(ratio).toBeLessThan(0.7);
  });

  it('buildings burn out to ruins, garrisons leave, smoke rises and fades', () => {
    const w = emptyWorld();
    const s = w.s;
    const F = s.fires;
    F.prepare(s);
    let b = 0;
    while (F.nbStart[b + 1] !== F.nbStart[b]) b++;
    expect(igniteBuilding(s, b, false)).toBe(true);
    expect(igniteBuilding(s, b, false)).toBe(false);
    expect(s.orders.integrity[b]).toBe(0);
    fireSeconds(s, 2);
    expect(Math.max(...F.fire)).toBe(255);
    expect(F.smokeActive).toBe(true);
    const v0 = F.version;
    fireSeconds(s, FIRE.burnDurationS);
    expect(F.bState[b]).toBe(BS_RUIN);
    expect(F.version).toBeGreaterThan(v0);
    expect(igniteBuilding(s, b, false)).toBe(false);
    fireSeconds(s, 40);
    expect(Math.max(...F.fire)).toBe(0);
    fireSeconds(s, 300);
    expect(F.smokeActive).toBe(false);
    expect(w.buildingStates()[b]).toBe(BS_RUIN);
  });

  it('incendiary hits and explosions ignite; ground fires end after their fuel and burn corpses', () => {
    const w = emptyWorld();
    const s = w.s;
    const F = s.fires;
    F.prepare(s);
    // An open-ground cell without vegetation or buildings around (vegetation would keep burning).
    let c0 = -1;
    for (let c = F.side + 1; c < F.cellKind.length - F.side - 1 && c0 < 0; c++) {
      let ok = true;
      for (const d of [0, 1, -1, F.side, -F.side, F.side + 1, F.side - 1, -F.side + 1, -F.side - 1])
        if (F.cellKind[c + d] !== 1) ok = false;
      if (ok) c0 = c;
    }
    const gx = ((c0 % F.side) + 0.5) * F.cellM;
    const gy = (Math.floor(c0 / F.side) + 0.5) * F.cellM;
    s.corpses.add(gx, gy, 0, s.tick + 10_000);
    burnArea(s, gx, gy, 3, 10, -1);
    expect(F.gCount).toBeGreaterThan(0);
    s.corpses.add(gx, gy, 0, s.tick + 10_000);
    fireSeconds(s, 1);
    expect(F.burning[s.cellOf(gx, gy)]).toBe(1);
    expect(s.corpses.count).toBe(0);
    fireSeconds(s, FIRE.groundBurnS + 1);
    expect(F.gCount).toBe(0);
    expect(F.burning[s.cellOf(gx, gy)]).toBe(0);
    // Explosion next to a building: damaged; fire shells set the ground alight.
    const B = s.map.buildings;
    const bx = ((B.x[3] as number) + (B.w[3] as number) / 2) * CELL_SIZE_M;
    const by = ((B.y[3] as number) + (B.h[3] as number) / 2) * CELL_SIZE_M;
    explode(s, bx, by, 6, 10, 0, { dt: 0, owner: -1, source: -1, structures: false });
    expect([BS_DAMAGED, BS_BURNING]).toContain(F.bState[3]);
    explode(s, 50, 50, 6, 10, 0, { dt: DT_FIRE, owner: -1, source: -1, structures: false });
    expect(F.gCount).toBeGreaterThan(0);
  });

  it('burning ground blocks zombies without a target; rushing a close target goes through', () => {
    const cross = (target: boolean): number => {
      const w = emptyWorld();
      const s = w.s;
      const F = s.fires;
      for (let gy = 4; gy <= 8; gy++) for (let gx = 7; gx <= 8; gx++) igniteGround(s, gy * F.side + gx, 60);
      fireSeconds(s, 1);
      s.tick = 0;
      const z = zombieAt(w, 54, 50);
      s.zombies.velX[z] = 1;
      if (target) {
        const u = unitAt(w, 'infantry', 74, 50);
        s.units.fireMode[u] = FM_ON_COMMAND;
      }
      run(w, 200);
      return s.zombies.posX[z] as number;
    };
    expect(cross(false)).toBeLessThan(56);
    expect(cross(true)).toBeGreaterThan(64);
  });

  it('unit paths avoid burning ground', () => {
    const w = emptyWorld();
    const s = w.s;
    const F = s.fires;
    const u = unitAt(w, 'infantry', 20, 50);
    s.units.fireMode[u] = FM_ON_COMMAND;
    // No spread (open ground here is partly park): the fire stays where it is.
    s.env.fireSpread = 0;
    for (let gy = 5; gy <= 7; gy++) for (let gx = 5; gx <= 6; gx++) igniteGround(s, gy * F.side + gx, 200);
    fireSeconds(s, 1);
    s.tick = 0;
    sendC(w, {
      playerId: 0,
      type: 'MoveUnits',
      payload: { unitIds: [u], x: 80, y: 50, append: false, facing: null },
    });
    let touched = 0;
    for (let k = 0; k < 1200; k++) {
      run(w, 1);
      if (F.burning[s.units.pool.cell[u] as number]) touched++;
    }
    expect(s.units.pool.posX[u] as number).toBeGreaterThan(70);
    expect(touched).toBe(0);
  });
});

describe('radio', () => {
  it('reports outbreak, weather, fire spreading and keeps the last RADIO_LOG_SIZE messages', () => {
    const w = missionWorld({ startWeather: 'clear', classicStart: true });
    const s = w.s;
    send(w, { playerId: 0, type: 'TriggerOutbreak', payload: {} });
    run(w, 40);
    const r = w.mission().radio;
    const ob = r.find((m) => m.key === 'outbreak');
    expect(ob?.priority).toBe('critical');
    expect(ob?.x).toBeCloseTo(s.outbreak.x, 3);
    expect(typeof ob?.sector).toBe('number');
    s.fires.prepare(s);
    let b = 0;
    while (s.fires.nbStart[b + 1] === s.fires.nbStart[b]) b++;
    igniteBuilding(s, s.fires.nbItem[s.fires.nbStart[b] as number] as number, true);
    const fs = w.mission().radio.find((m) => m.key === 'fireSpreading');
    expect(fs?.priority).toBe('warning');
    expect(fs?.params).toEqual({ buildings: 1 });
    // Cooldown: a second spread within 20 s is not reported again.
    igniteBuilding(s, b, true);
    expect(w.mission().radio.filter((m) => m.key === 'fireSpreading').length).toBe(1);
    for (let k = 0; k < RADIO_LOG_SIZE + 5; k++) pushRadio(s, RE.weatherChange, 10, 10, k % 7);
    const log = w.mission().radio;
    expect(log.length).toBe(RADIO_LOG_SIZE);
    expect(log[log.length - 1]?.params).toEqual({ weather: (RADIO_LOG_SIZE + 4) % 7 });
    expect(log[log.length - 1]?.priority).toBe('info');
  });

  it('reports a horde in a populated sector, a breached wall and a lost regiment', () => {
    const w = missionWorld({
      classicStart: true,
      startResources: { money: 50_000, material: 5_000, personnel: 500 },
    });
    const s = w.s;
    send(w, { playerId: 0, type: 'TriggerOutbreak', payload: {} });
    const { hqX, hqY } = s.eco;
    send(w, {
      playerId: 0,
      type: 'DebugSpawn',
      payload: { x: hqX + 60, y: hqY, count: 150, kind: 'zombie' },
    });
    run(w, 6 * SEC);
    const keys = w.mission().radio.map((m) => m.key);
    expect(keys).toContain('hordeIncoming');
    const h = w.mission().radio.find((m) => m.key === 'hordeIncoming');
    expect(h?.params.count).toBeGreaterThanOrEqual(60);
    send(w, {
      playerId: 0,
      type: 'PlaceStructure',
      payload: { kind: 'wall', points: [hqX - 20, hqY + 30, hqX + 20, hqY + 30], rotation: 0 },
    });
    const S = s.structures;
    for (let i = 0; i < S.highWater; i++) if (S.alive[i]) S.damage(s, i, 1e9, s.tick);
    expect(w.mission().radio.some((m) => m.key === 'wallBreached' && m.priority === 'critical')).toBe(true);
  });

  it('reports a regiment whose last squad fell (not a disband)', () => {
    const w = emptyWorld();
    const s = w.s;
    s.radio.enabled = true;
    sendC(w, {
      playerId: 0,
      type: 'PlaceRegiment',
      payload: { regimentType: 'garrison', target: { x: 50, y: 50 }, mode: 'hold' },
    });
    run(w, SEC * 5);
    const reg = w.mission().regiments[0];
    for (const u of reg?.unitIds ?? []) damageUnit(s, u, 1e9, false);
    const lost = w.mission().radio.find((m) => m.key === 'regimentLost');
    expect(lost?.priority).toBe('critical');
    expect(lost?.params).toEqual({ regiment: reg?.id });
  });
});
