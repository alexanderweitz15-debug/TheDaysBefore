// Regiments (decision 2026-12-03): buy, post, hold / seek & destroy, upgrade, disband, losses not replaced.
import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { PERSONNEL } from '../../data/economy/economy';
import { DISBAND_PERSONNEL_RETURN, REGIMENTS } from '../../data/regiments';
import { UNITS } from '../../data/units/present';
import { emptyWorld, pin, run, send, zombieAt } from '../combat/test-fixtures';
import { removeUnit } from '../combat/unit-damage';
import { US_FREE, US_POSTED } from '../combat/units';
import { R } from '../economy/economy';
import { missionWorld } from '../economy/test-fixtures';
import type { CityWorld } from '../world';

const place = (w: CityWorld, x: number, y: number, mode: 'hold' | 'seekDestroy' = 'hold') =>
  send(w, {
    playerId: 0,
    type: 'PlaceRegiment',
    payload: { regimentType: 'garrison', target: { x, y }, mode },
  });
const reg = (w: CityWorld) => w.mission().regiments[0];

describe('regiments', () => {
  it('PlaceRegiment pays level 1 and posts its squads on the spot (hold)', () => {
    const w = emptyWorld(10_000);
    place(w, 50, 50);
    expect(w.s.counters.budget).toBe(10_000 - (REGIMENTS.garrison.cost[0]?.money ?? 0));
    run(w, TICK_RATE * 20);
    const r = reg(w);
    expect(r?.level).toBe(1);
    expect(r?.unitIds.length).toBe(1);
    expect(r?.status).toBe('holding');
    const u = r?.unitIds[0] as number;
    expect(w.s.units.ostate[u]).toBe(US_POSTED);
    expect(
      Math.hypot((w.s.units.pool.posX[u] as number) - 50, (w.s.units.pool.posY[u] as number) - 50),
    ).toBeLessThan(6);
    // Regiment orders are not listed as plain orders.
    expect(w.orders().orders).toEqual([]);
  });

  it('missions charge money, material and personnel; refused without personnel', () => {
    const w = missionWorld();
    const e = w.s.eco;
    const c = REGIMENTS.garrison.cost[0] as { money: number; material: number; personnel: number };
    const hx = e.hqX + 20;
    const p0 = e.amount[R.personnel] as number;
    const m0 = e.amount[R.material] as number;
    place(w, hx, e.hqY);
    expect(w.mission().regiments.length).toBe(1);
    expect(e.amount[R.personnel]).toBe(p0 - c.personnel);
    expect(e.amount[R.material]).toBe(m0 - c.material);
    e.amount[R.personnel] = 0;
    place(w, hx, e.hqY + 20);
    expect(w.mission().regiments.length).toBe(1);
  });

  it('upgrade adds the squads of the next level; losses are not replaced automatically', () => {
    const w = emptyWorld(100_000);
    place(w, 50, 50);
    run(w, 2);
    const id = reg(w)?.id as number;
    send(w, { playerId: 0, type: 'UpgradeRegiment', payload: { regimentId: id } });
    expect(reg(w)?.level).toBe(2);
    expect(reg(w)?.unitIds.length).toBe(2);
    removeUnit(w.s, reg(w)?.unitIds[0] as number);
    run(w, TICK_RATE * 5);
    expect(reg(w)?.unitIds.length).toBe(1);
    expect(reg(w)?.strength).toBeCloseTo(0.5, 5);
    // The next upgrade fills up to level 3 (3 squads).
    send(w, { playerId: 0, type: 'UpgradeRegiment', payload: { regimentId: id } });
    expect(reg(w)?.unitIds.length).toBe(3);
  });

  it('seek & destroy leaves the post for zombies in range and returns when none are left', () => {
    const w = emptyWorld();
    place(w, 20, 20, 'seekDestroy');
    run(w, TICK_RATE * 10);
    const u = reg(w)?.unitIds[0] as number;
    expect(w.s.units.ostate[u]).toBe(US_POSTED);
    const z = zombieAt(w, 85, 85);
    for (let t = 0; t < TICK_RATE * 2; t++) {
      pin(w, z, 85, 85);
      run(w, 1);
    }
    expect(w.s.units.ostate[u]).toBe(US_FREE);
    expect(reg(w)?.status).toBe('hunting');
    for (let t = 0; t < TICK_RATE * 60 && w.s.zombies.count > 0; t++) {
      if (w.s.zombies.alive[z]) pin(w, z, 85, 85);
      run(w, 1);
    }
    expect(w.s.zombies.count).toBe(0);
    run(w, TICK_RATE * 60);
    expect(w.s.units.ostate[u]).toBe(US_POSTED);
    expect(reg(w)?.status).toBe('holding');
  });

  it('seek & destroy walks up to zombies in range but out of sight (behind a building corner)', () => {
    const w = emptyWorld();
    const s = w.s;
    place(w, 20, 20, 'seekDestroy');
    run(w, TICK_RATE * 10);
    // An opaque column at x = 32..36 m between post and zombie (walkable, blocks only the line of sight).
    for (let y = 0; y < 12; y++) s.combat.sightClear[y * s.n + 8] = 0;
    const z = zombieAt(w, 50, 20);
    for (let t = 0; t < TICK_RATE * 60 && s.zombies.alive[z]; t++) {
      pin(w, z, 50, 20);
      run(w, 1);
    }
    expect(s.zombies.alive[z]).toBe(0);
  });

  it('seek & destroy regiments spread over separate clusters instead of chasing the same one', () => {
    const w = emptyWorld();
    const s = w.s;
    place(w, 50, 50, 'seekDestroy');
    place(w, 52, 50, 'seekDestroy');
    run(w, TICK_RATE * 10);
    // Both out of weapon range; every regiment's nearest cluster would be a.
    const a = zombieAt(w, 95, 95);
    const b = zombieAt(w, 50, 220);
    const ax = s.zombies.posX[a] as number;
    const ay = s.zombies.posY[a] as number;
    const bx = s.zombies.posX[b] as number;
    const by = s.zombies.posY[b] as number;
    for (let t = 0; t < TICK_RATE * 2; t++) {
      pin(w, a, ax, ay);
      pin(w, b, bx, by);
      run(w, 1);
    }
    const G = s.regiments;
    expect(G.huntCell[0]).toBeGreaterThanOrEqual(0);
    expect(G.huntCell[1]).toBeGreaterThanOrEqual(0);
    expect(G.huntCell[0]).not.toBe(G.huntCell[1]);
    for (let t = 0; t < TICK_RATE * 120 && s.zombies.count > 0; t++) {
      if (s.zombies.alive[a]) pin(w, a, ax, ay);
      if (s.zombies.alive[b]) pin(w, b, bx, by);
      run(w, 1);
    }
    expect(s.zombies.count).toBe(0);
  });

  it('hold mode never leaves the post for distant zombies', () => {
    const w = emptyWorld();
    place(w, 20, 20, 'hold');
    run(w, TICK_RATE * 10);
    const u = reg(w)?.unitIds[0] as number;
    const z = zombieAt(w, 90, 90);
    for (let t = 0; t < TICK_RATE * 3; t++) {
      pin(w, z, 90, 90);
      run(w, 1);
    }
    expect(w.s.units.ostate[u]).toBe(US_POSTED);
  });

  it('disband removes the squads and returns DISBAND_PERSONNEL_RETURN of the personnel by strength', () => {
    const w = missionWorld();
    const e = w.s.eco;
    place(w, e.hqX + 20, e.hqY);
    const p1 = e.amount[R.personnel] as number;
    const id = reg(w)?.id as number;
    send(w, { playerId: 0, type: 'DisbandRegiment', payload: { regimentId: id } });
    expect(w.mission().regiments).toEqual([]);
    expect(w.s.units.count).toBe(0);
    const spent = REGIMENTS.garrison.cost[0]?.personnel ?? 0;
    expect(e.amount[R.personnel]).toBe(p1 + Math.floor(spent * DISBAND_PERSONNEL_RETURN));
    expect(UNITS.infantry.size).toBeGreaterThan(0);
    expect(PERSONNEL.start).toBeGreaterThan(0);
  });
});
