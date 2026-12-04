// Headless mission runner for bots (M5d): a bot sees what the player sees (map, MissionView, zones, HUD counters)
// once per second and answers with commands. Deterministic for a seed.
import type { CommandInput } from '../../core/commands';
import { TICK_RATE } from '../../core/loop';
import { SimHost } from '../../core/sim-host';
import type { MissionView, ScenarioDef } from '../../core/types/mission';
import type { MissionOutcome } from '../../core/types/outcome';
import type { SimWorld } from '../../core/types/sim';
import { createWorld } from '../world';

/** Everything visible on screen: the city map, the mission view (HUD, windows), zones and the HUD counters. */
export interface BotView {
  tick: number;
  world: Pick<SimWorld, 'map' | 'widthM' | 'heightM' | 'counters' | 'zombieCount' | 'zones' | 'structures'>;
  mission: MissionView;
}

export interface Bot {
  /** Called once per second of game time; returns the commands to give now. */
  decide(view: BotView): CommandInput[];
}

export interface MissionRun {
  outcome: MissionOutcome | null;
  /** Game seconds played. */
  seconds: number;
  sheltered: number;
  zombiesKilled: number;
  civiliansDead: number;
  zombiesLeft: number;
  score: number;
  commands: number;
}

const DECIDE_TICKS = TICK_RATE;

/** Plays `def` on map/sim seed `seed` until the mission ends or maxS game seconds pass. */
export function playMission(def: ScenarioDef, seed: number, bot: Bot, maxS: number): MissionRun {
  const sc = { ...def, seed };
  const host = new SimHost(seed, { size: sc.size, scenario: sc }, createWorld);
  const w = host.world;
  const end = maxS * TICK_RATE;
  let commands = 0;
  let view = w.mission();
  while (host.tick < end) {
    if (host.tick % DECIDE_TICKS === 0) {
      view = w.mission();
      if (view.outcome) break;
      for (const c of bot.decide({ tick: host.tick, world: w, mission: view })) {
        host.submit(c);
        commands++;
      }
    }
    host.runTick();
  }
  view = w.mission();
  return {
    outcome: view.outcome,
    seconds: host.tick / TICK_RATE,
    sheltered: w.counters.sheltered,
    zombiesKilled: w.counters.zombiesKilled,
    civiliansDead: w.counters.civiliansDead,
    zombiesLeft: w.zombieCount,
    score: view.score.total,
    commands,
  };
}

/** Does nothing: the control for "the scenario is not won by waiting". */
export const IDLE_BOT: Bot = { decide: () => [] };
