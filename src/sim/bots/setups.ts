// Novice bot setups per scenario (M5d): what the lesson and briefing texts tell the player.
import type { ScenarioDef } from '../../core/types/mission';
import { SCENARIO as QUELLBACH } from '../../data/scenarios/quellbach';
import { parseScenario } from '../../data/scenarios/schema';
import { LESSONS } from '../../data/tutorial';
import type { Condition } from '../../data/tutorial/types';
import type { NoviceOptions } from './novice';

const L1 = LESSONS[0]?.scenario as ScenarioDef;
const L2 = LESSONS[1]?.scenario as ScenarioDef;
export const Q = parseScenario('quellbach', QUELLBACH);
/** Game seconds before a run counts as not won. */
export const MAX_S = 1800;

/** The rescue goal the lesson shows ("Bringe 200 Zivilisten ..."), read from the lesson's last step. */
function lessonShelterGoal(): number {
  const done = LESSONS[0]?.steps.at(-1)?.done as Condition;
  return done.kind === 'sheltered' ? done.min : 0;
}

/** What each text tells the player: lesson 1 marks the school, the Quellbach briefing names the waterworks. */
export const NOVICE_SETUP: { name: string; def: ScenarioDef; opts: NoviceOptions }[] = [
  { name: 'lesson 1', def: L1, opts: { sourceSite: 'school', shelterGoal: lessonShelterGoal() } },
  { name: 'lesson 2', def: L2, opts: { sourceSite: null } },
  { name: 'quellbach', def: Q, opts: { sourceSite: 'waterworks', shelterShare: Q.evacuationShare } },
];
