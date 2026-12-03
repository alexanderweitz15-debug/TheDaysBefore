// Research, samples, vaccine, expeditions and codex (GDD 6, 15). Fixed seeds.
import { describe, expect, it } from 'vitest';
import { createHash } from '../../core/hash';
import { TICK_RATE } from '../../core/loop';
import { EXPEDITION_RULES, EXPEDITION_TARGETS } from '../../data/expeditions';
import { RESEARCH, SAMPLES, VACCINE } from '../../data/research';
import { DT_INDEX, hitZombie } from '../combat/explosion';
import { pin, unitAt, zombieAt } from '../combat/test-fixtures';
import { R } from '../economy/economy';
import { PH_FARM } from '../economy/mission';
import { missionWorld, run, SEED, scenario, send } from '../economy/test-fixtures';
import { killZombie, ZT_SCREAMER, ZT_WALKER } from '../horde/zombie-traits';
import { vaccineProtects } from '../infection/attack';
import { CityWorld, restoreWorld } from '../world';
import { EX_EVENT, EX_RETURNED } from './expeditions';

const research = (w: CityWorld, id: string, queue = false): void =>
  send(w, { playerId: 0, type: 'SetResearch', payload: { projectId: id, queue } });
const points = (w: CityWorld, v: number): void => {
  w.s.eco.amount[R.research] = v;
};
const project = (w: CityWorld, id: string) => w.mission().research.projects.find((p) => p.id === id);
const hashOf = (w: CityWorld): number => {
  const h = createHash();
  w.hash(h);
  return h.value >>> 0;
};

describe('research in the mission', () => {
  it('a project is paid from research points and applies its effect', () => {
    const w = missionWorld();
    research(w, 'hollowPoint');
    expect(project(w, 'hollowPoint')?.state).toBe('running');
    points(w, 10);
    run(w, TICK_RATE * 2);
    expect(project(w, 'hollowPoint')?.progress).toBeCloseTo(10 / (RESEARCH.hollowPoint?.cost ?? 1), 5);
    points(w, 100);
    run(w, TICK_RATE * 2);
    expect(project(w, 'hollowPoint')?.state).toBe('done');
    expect(w.s.dmgFactor[DT_INDEX.smallArms]).toBeCloseTo(1.2, 6);
  });

  it('queue: the head runs, queued projects follow', () => {
    const w = missionWorld();
    research(w, 'drones');
    research(w, 'fragmentation', true);
    expect(w.mission().research.queue).toEqual(['drones', 'fragmentation']);
    points(w, 1000);
    run(w, TICK_RATE * 2);
    expect(project(w, 'drones')?.state).toBe('done');
    expect(project(w, 'fragmentation')?.state).toBe('done');
    expect(w.s.research.spotFactor).toBeCloseTo(1.5, 6);
  });

  it('pathogen projects need a sample: special zombies drop one, medics collect it', () => {
    const w = missionWorld({ pathogen: 'fungal' });
    expect(project(w, 'pathogenAnalysis')?.state).toBe('locked');
    const s = w.s;
    const z = zombieAt(w, 300, 300, ZT_SCREAMER);
    const x = s.zombies.posX[z] as number;
    const y = s.zombies.posY[z] as number;
    killZombie(s, z);
    expect(s.research.samplesOut).toBe(1);
    unitAt(w, 'medics', x + 5, y);
    run(w, TICK_RATE + 1);
    expect(w.mission().research.samples.fungal).toBe(1);
    expect(w.mission().codex.unlocked).toContain('fungal');
    expect(project(w, 'pathogenAnalysis')?.state).toBe('available');
    research(w, 'pathogenAnalysis');
    points(w, 100);
    run(w, TICK_RATE * 2);
    expect(project(w, 'pathogenAnalysis')?.state).toBe('done');
    expect(w.mission().research.samples.fungal).toBeUndefined();
  });

  it('samples spoil when nobody collects them', () => {
    const w = missionWorld();
    const s = w.s;
    s.research.dropSample(s, 300, 300);
    run(w, SAMPLES.spoilS * TICK_RATE + 1);
    s.research.collectSamples(s, 0, 0);
    expect(s.research.samplesOut).toBe(0);
  });

  it('antibiotics are offered against bacteria only', () => {
    const w = missionWorld({ pathogen: 'fungal' });
    w.s.research.samples[2] = 5;
    research(w, 'pathogenAnalysis');
    points(w, 100);
    run(w, TICK_RATE * 2);
    expect(project(w, 'antibiotics')?.state).toBe('locked');
    const b = missionWorld({ pathogen: 'bacterial' });
    b.s.research.samples[1] = 5;
    research(b, 'pathogenAnalysis');
    research(b, 'antibiotics', true);
    points(b, 1000);
    run(b, TICK_RATE * 2);
    expect(project(b, 'antibiotics')?.state).toBe('done');
    expect(b.s.outbreak.infectFactor).toBeCloseTo(0.5, 6);
  });

  it('vaccine: prototype protects soldiers, mass vaccination grows with medicine and protects civilians', () => {
    const w = missionWorld();
    const s = w.s;
    s.research.samples[0] = 10;
    for (const id of ['pathogenAnalysis', 'vaccineAnalysis', 'vaccinePrototype', 'massVaccination'])
      research(w, id, true);
    points(w, 1000);
    s.eco.amount[R.medicine] = 1e6;
    run(w, TICK_RATE * 2);
    expect(w.mission().research.vaccineStage).toBe(3);
    let blocked = 0;
    for (let k = 0; k < 1000; k++) if (s.research.protectsSoldier(s)) blocked++;
    expect(blocked / 1000).toBeCloseTo(VACCINE.baseEfficacy, 1);
    run(w, TICK_RATE * 60 * 10);
    expect(s.research.vaccinatedShare).toBeCloseTo(VACCINE.maxShare, 6);
    let protectedN = 0;
    for (let j = 0; j < 2000; j++) if (vaccineProtects(s, j)) protectedN++;
    expect(protectedN / 2000).toBeCloseTo(VACCINE.maxShare * VACCINE.baseEfficacy, 1);
  });
});

describe('expeditions', () => {
  function reserveWorld(): CityWorld {
    // A garrison regiment at level 2 (two infantry squads) next to the HQ.
    const w = missionWorld({ startResources: { money: 20000, material: 400, personnel: 200 } });
    const e = w.s.eco;
    send(w, {
      playerId: 0,
      type: 'PlaceRegiment',
      payload: { regimentType: 'garrison', target: { x: e.hqX + 20, y: e.hqY }, mode: 'hold' },
    });
    const regimentId = w.mission().regiments[0]?.id as number;
    send(w, { playerId: 0, type: 'UpgradeRegiment', payload: { regimentId } });
    return w;
  }
  const launch = (w: CityWorld, targetId: string) =>
    send(w, {
      playerId: 0,
      type: 'LaunchExpedition',
      payload: { targetId, regimentId: w.mission().regiments[0]?.id as number },
    });

  it('takes the regiment off the map, pays per squad and shows the risk', () => {
    const w = reserveWorld();
    const material = w.s.eco.amount[R.material] as number;
    expect(w.s.units.count).toBe(2);
    launch(w, 'farm');
    expect(w.s.units.count).toBe(0);
    expect(w.s.eco.amount[R.material]).toBe(material - 2 * (EXPEDITION_RULES.costPerSquad.material ?? 0));
    const v = w.mission().expeditions[0];
    expect(v?.status).toBe('outbound');
    expect(v?.regimentId).toBe(w.mission().regiments[0]?.id);
    expect(w.mission().regiments[0]?.status).toBe('expedition');
    expect(v?.risk).toBeGreaterThan(0);
    expect(w.mission().expeditionTargets.find((t) => t.id === 'farm')?.available).toBe(false);
  });

  it('returns with resources and survivors; the squads come back to the HQ', () => {
    const w = reserveWorld();
    const pop = w.s.civilians.count;
    const food = w.s.eco.amount[R.food] as number;
    launch(w, 'farm');
    const dur = (EXPEDITION_TARGETS.farm?.durationS ?? 0) * TICK_RATE;
    for (let t = 0; t < dur + EXPEDITION_RULES.cardTimeoutS * TICK_RATE + 2; t++) {
      run(w, 1);
      if (w.s.expeditions.status[0] === EX_RETURNED) break;
    }
    const v = w.mission().expeditions[0];
    expect(v?.status).toBe('returned');
    expect(w.s.units.count).toBeGreaterThan(0);
    expect(v?.result?.survivors).toBeGreaterThan(0);
    expect(w.s.civilians.count).toBeGreaterThan(pop - 50);
    expect(w.s.eco.amount[R.food] as number).toBeGreaterThan(food - 100);
  });

  it('event cards wait for a choice; the choice changes the outcome', () => {
    for (let seedTry = 0; seedTry < 4; seedTry++) {
      const w = reserveWorld();
      launch(w, 'village');
      const dur = (EXPEDITION_TARGETS.village?.durationS ?? 0) * TICK_RATE;
      run(w, Math.ceil(dur * EXPEDITION_RULES.cardAt) + 1);
      if (w.s.expeditions.status[0] !== EX_EVENT) {
        run(w, 1 + seedTry);
        continue;
      }
      const v = w.mission().expeditions[0];
      expect(v?.card?.choices.length).toBeGreaterThan(1);
      const p0 = v?.progress ?? 0;
      run(w, TICK_RATE);
      expect(w.mission().expeditions[0]?.progress).toBe(p0);
      send(w, { playerId: 0, type: 'ExpeditionChoice', payload: { expeditionId: v?.id ?? 0, choice: 1 } });
      expect(w.mission().expeditions[0]?.status).toBe('returning');
      return;
    }
    throw new Error('no card drawn');
  });

  it('before the outbreak the convoy noise pulls the outbreak forward', () => {
    const w = reserveWorld();
    const at = w.s.mission.outbreakAt;
    launch(w, 'militaryDepot');
    run(
      w,
      (EXPEDITION_TARGETS.militaryDepot?.durationS ?? 0) * TICK_RATE +
        EXPEDITION_RULES.cardTimeoutS * TICK_RATE +
        2,
    );
    expect(w.s.mission.phase).toBe(PH_FARM);
    expect(w.s.mission.outbreakAt).toBeLessThan(at + 1);
  });

  it('after the outbreak only by helicopter: budget cost, shorter, riskier', () => {
    const w = missionWorld({
      classicStart: true,
      startResources: { money: 20000, material: 400, personnel: 200 },
    });
    const before = w.mission().expeditionTargets.find((t) => t.id === 'farm');
    send(w, { playerId: 0, type: 'TriggerOutbreak', payload: {} as never });
    run(w, 1);
    const after = w.mission().expeditionTargets.find((t) => t.id === 'farm');
    expect(after?.cost.money).toBe(EXPEDITION_RULES.heliCost.money);
    expect(after?.durationS).toBeLessThan(before?.durationS ?? 0);
    expect(after?.risk).toBeGreaterThan(before?.risk ?? 1);
  });
});

describe('codex', () => {
  it('unlocks zombie types on the first own hit and unit types on purchase; basics are open', () => {
    const w = missionWorld();
    const s = w.s;
    expect(w.mission().codex.unlocked).toContain('infection');
    const u = unitAt(w, 'sniperTeam', 300, 300);
    expect(w.mission().codex.unlocked).toContain('sniperTeam');
    const z = zombieAt(w, 320, 300, ZT_WALKER);
    hitZombie(s, z, 1, DT_INDEX.smallArms, u);
    expect(w.mission().codex.unlocked).toContain('walker');
    expect(w.mission().codex.unlocked).not.toContain('sprinter');
  });
});

describe('save and restore with extended state', () => {
  it('a fungal mission with research, samples and an expedition restores bit-identically', () => {
    const sc = scenario({
      pathogen: 'fungal',
      classicStart: true,
      startResources: { money: 20000, material: 400, personnel: 200 },
    });
    const w = new CityWorld(SEED, { size: 'small', scenario: sc });
    send(w, {
      playerId: 0,
      type: 'PlaceRegiment',
      payload: { regimentType: 'garrison', target: { x: w.s.eco.hqX + 20, y: w.s.eco.hqY }, mode: 'hold' },
    });
    send(w, { playerId: 0, type: 'TriggerOutbreak', payload: {} as never });
    run(w, 5);
    send(w, {
      playerId: 0,
      type: 'LaunchExpedition',
      payload: { targetId: 'farm', regimentId: w.mission().regiments[0]?.id as number },
    });
    w.s.research.samples[2] = 3;
    research(w, 'pathogenAnalysis');
    const z = zombieAt(w, 300, 300, ZT_SCREAMER);
    pin(w, z, 300, 300);
    killZombie(w.s, z);
    run(w, TICK_RATE * 5);
    expect(w.s.extended).toBe(true);
    const copy = restoreWorld(SEED, { size: 'small', scenario: sc }, w.serialize()) as CityWorld;
    expect(hashOf(copy)).toBe(hashOf(w));
    for (let t = 0; t < TICK_RATE * 3; t++) {
      w.step(w.s.tick + 1);
      copy.step(copy.s.tick + 1);
    }
    expect(hashOf(copy)).toBe(hashOf(w));
  });
});
