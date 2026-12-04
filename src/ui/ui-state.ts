// Transient UI state shared between screens.
import { signal } from '@preact/signals';
import type { GameSpeed } from '../core/commands';
import type { ScenarioDef } from '../core/types/mission';
import type { DebriefData } from '../core/types/outcome';
import type { CodexId, CodexRubric } from '../data/codex';
import type { MessageKey } from '../data/i18n/de';

export const menuVisible = signal(true);
export const settingsOpen = signal(false);

export const debugOpen = signal(false);
/** True while the debug panel waits for a click on the map to place zombies. */
export const spawnArmed = signal(false);
/** True while the debug panel waits for a click on the map to start an outbreak. */
/** Zone id whose removal waits for the undo window, or null. */
export const pendingRemoval = signal<number | null>(null);
/** Short tool message key (e.g. corridor point limit), or null. */
export const toolNotice = signal<MessageKey | null>(null);
/** Active tab of the command bar. */
export const commandTab = signal<'regiments' | 'defense' | 'civil'>('regiments');
/** Structure id waiting for the second press to confirm demolition, or null. */
export const demolishConfirm = signal<number | null>(null);
export const outbreakArmed = signal(false);

/** Side window (GDD 14 Fenster). The game keeps running while one is open. */
export type SidePanelId = 'economy' | 'population' | 'decrees' | 'research' | 'expeditions';
export const sidePanel = signal<SidePanelId | null>(null);
/** Briefing screen visible (scenario chosen in the main menu). */
export const briefingOpen = signal(false);
/** Id of the scenario shown in the briefing. */
export const briefingScenarioId = signal<string | null>(null);
/** Scenario of the running mission, null in free mode (menu background). */
export const activeScenario = signal<ScenarioDef | null>(null);
/** Loading screen state: set from "start" until the map is drawn and the first mission state arrived. */
export const loadingState = signal<{ startedAt: number; scenario: ScenarioDef | null } | null>(null);
/** Warning sign whose popover is open, or null. */
export const openWarning = signal<number | null>(null);

/** Active tab of the settings panel. */
export const settingsTab = signal<'game' | 'graphics' | 'audio' | 'controls' | 'interface'>('game');

/** Save/load panel mode inside the pause menu, or null. */
export const savesMode = signal<'save' | 'load' | null>(null);
/** Pending confirmation in the pause menu. */
export const confirmAction = signal<'restart' | 'surrender' | 'main' | null>(null);
/** Debrief screen (GDD 10) with its data. */
export const debriefOpen = signal(false);
/** Tutorial lesson list visible in the main menu. */
export const tutorialMenuOpen = signal(false);
/** Running lesson id, null outside the tutorial. */
export const activeLessonId = signal<string | null>(null);
/** Short feedback line of the saves panel (i18n key), or null. */
export const saveNotice = signal<string | null>(null);
/** Debrief data of the finished mission. */
export const debriefData = signal<DebriefData | null>(null);

/** Regiment list panel folded to its header. */
export const regimentsCollapsed = signal(false);
/** Regiment id waiting for the disband confirmation, or null. */
export const disbandConfirm = signal<number | null>(null);

/** Codex screen (GDD 15) with the selected rubric and entry. */
export const codexOpen = signal(false);
export const codexRubric = signal<CodexRubric>('pathogens');
export const codexSelected = signal<CodexId | null>(null);

/** Expedition window: chosen target id and the regiment to send. */
export const expeditionTarget = signal<string | null>(null);
export const expeditionRegiment = signal<number | null>(null);

/** Speed to return to when the player resumes with the pause key (also after an autopause). */
export const resumeSpeed = { value: 1 as GameSpeed };
/** Phase that triggered the current autopause, null for a manual pause. */
export const autoPauseReason = signal<'outbreak' | 'defense' | null>(null);
