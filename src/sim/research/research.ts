// In-mission research (GDD 6): a queue of projects paid from the research resource each economy pass, pathogen
// samples (dropped by special zombies, collected by medics), the three vaccine stages and the codex. Missions
// only; effects are applied once when a project completes.
import type { PathogenFamily } from '../../core/commands';
import { TICK_RATE } from '../../core/loop';
import {
  DAMAGE_TYPES,
  type DamageTypeId,
  MUTATIONS,
  type MutationId,
  type MutationView,
  type ResearchProjectView,
  type ResearchView,
} from '../../core/types/research';
import { ZOMBIE_TYPES } from '../../core/types/zones';
import { CODEX_ALWAYS_OPEN } from '../../data/codex';
import { SUPPLY } from '../../data/economy/economy';
import { MUTATION_RULES } from '../../data/mutations';
import { FAMILY_ORDER } from '../../data/pathogens/families';
import {
  CODEX_IDS,
  RESEARCH,
  RESEARCH_IDS,
  type ResearchProject,
  SAMPLES,
  VACCINE,
} from '../../data/research';
import { UNIT_ENVIRONMENT } from '../../data/units/present';
import { DT_INDEX } from '../combat/explosion';
import { NR, R } from '../economy/economy';
import type { SimState } from '../state';

const NP = RESEARCH_IDS.length;
const NF = FAMILY_ORDER.length;
/** Project states. */
export const RS_OPEN = 0;
export const RS_DONE = 1;

export class Research {
  enabled = false;
  /** Points paid per project, state per project. */
  readonly paid = new Float64Array(NP);
  readonly state = new Uint8Array(NP);
  /** Samples consumed already for the project (paid at its start). */
  readonly started = new Uint8Array(NP);
  /** Queue of project indices, head runs. */
  readonly queue = new Int16Array(NP).fill(-1);
  queueLen = 0;
  /** Samples in stock per family. */
  readonly samples = new Int32Array(NF);
  /** Dropped samples on the map: x, y, family, spoil tick; alive flag. */
  readonly sx = new Float32Array(SAMPLES.capacity);
  readonly sy = new Float32Array(SAMPLES.capacity);
  readonly sFamily = new Uint8Array(SAMPLES.capacity);
  readonly sUntil = new Int32Array(SAMPLES.capacity);
  readonly sAlive = new Uint8Array(SAMPLES.capacity);
  samplesOut = 0;
  vaccineStage = 0;
  vaccinatedShare = 0;
  genome = false;
  acidProof = false;
  structureHpFactor = 1;
  resupplyFactor = 1;
  spotFactor = 1;

  index(id: string): number {
    return RESEARCH_IDS.indexOf(id);
  }

  done(id: string): boolean {
    const k = this.index(id);
    return k >= 0 && this.state[k] === RS_DONE;
  }

  /** Vaccine efficacy after mutations (GDD 8: -15 points each). */
  vaccineEfficacy(s: SimState): number {
    return Math.max(0, VACCINE.baseEfficacy - MUTATION_RULES.vaccinePenalty * s.mutation.activeCount);
  }

  /** Soldiers are vaccinated from the prototype on: an infection is blocked with the efficacy. */
  protectsSoldier(s: SimState): boolean {
    if (this.vaccineStage < 2) return false;
    return s.rng.nextFloat() < this.vaccineEfficacy(s);
  }

  /** A special zombie died at (x, y): its sample lies there until it spoils. */
  dropSample(s: SimState, x: number, y: number): void {
    if (!this.enabled) return;
    let k = -1;
    for (let i = 0; i < SAMPLES.capacity; i++) {
      if (!this.sAlive[i]) {
        k = i;
        break;
      }
    }
    if (k < 0) return;
    this.sAlive[k] = 1;
    this.sx[k] = x;
    this.sy[k] = y;
    this.sFamily[k] = s.outbreak.familyIndex;
    this.sUntil[k] = s.tick + SAMPLES.spoilS * TICK_RATE;
    this.samplesOut++;
    s.markExtended();
  }

  /** Medics at (x, y), once per second: pick up samples within reach, drop spoiled ones. */
  collectSamples(s: SimState, x: number, y: number): void {
    const r = UNIT_ENVIRONMENT.sampleRadiusM;
    for (let k = 0; k < SAMPLES.capacity; k++) {
      if (!this.sAlive[k]) continue;
      if ((this.sUntil[k] as number) <= s.tick) {
        this.sAlive[k] = 0;
        this.samplesOut--;
        continue;
      }
      const dx = (this.sx[k] as number) - x;
      const dy = (this.sy[k] as number) - y;
      if (dx * dx + dy * dy > r * r) continue;
      this.sAlive[k] = 0;
      this.samplesOut--;
      const f = this.sFamily[k] as number;
      this.samples[f] = (this.samples[f] as number) + 1;
      s.codex.unlock(s, FAMILY_ORDER[f] as string);
    }
  }

  /** Locked: prerequisite missing, wrong family, or samples missing for a project not yet started. */
  available(s: SimState, k: number): boolean {
    const id = RESEARCH_IDS[k] as string;
    const p = RESEARCH[id];
    if (!p || this.state[k] === RS_DONE) return false;
    const fam = FAMILY_ORDER[s.outbreak.familyIndex];
    if (p.families && !p.families.includes(fam ?? 'viral')) return false;
    for (const r of p.requires) if (!this.done(r)) return false;
    return this.started[k] === 1 || (this.samples[s.outbreak.familyIndex] as number) >= p.samples;
  }

  /** May be queued: not done, right family, every prerequisite done or queued (samples are checked at start). */
  queueable(s: SimState, k: number): boolean {
    const id = RESEARCH_IDS[k] as string;
    const p = RESEARCH[id];
    if (!p || this.state[k] === RS_DONE) return false;
    const fam = FAMILY_ORDER[s.outbreak.familyIndex];
    if (p.families && !p.families.includes(fam ?? 'viral')) return false;
    for (const req of p.requires) {
      if (this.done(req)) continue;
      const q = this.index(req);
      let queued = false;
      for (let i = 0; i < this.queueLen; i++) if (this.queue[i] === q) queued = true;
      if (!queued) return false;
    }
    return true;
  }

  hashArrays(): ArrayBufferView[] {
    return [
      this.paid,
      this.state,
      this.started,
      this.queue,
      this.samples,
      this.sx,
      this.sy,
      this.sFamily,
      this.sUntil,
      this.sAlive,
      Float64Array.of(
        this.queueLen,
        this.samplesOut,
        this.vaccineStage,
        this.vaccinatedShare,
        this.genome ? 1 : 0,
        this.acidProof ? 1 : 0,
        this.structureHpFactor,
        this.resupplyFactor,
        this.spotFactor,
      ),
    ];
  }
}

/** SetResearch: starts a project (queue false: put first) or appends it (queue true). Unknown ids are ignored. */
export function setResearch(s: SimState, projectId: string, queue: boolean): boolean {
  const r = s.research;
  if (!r.enabled) return false;
  const k = r.index(projectId);
  if (k < 0 || !r.queueable(s, k)) return false;
  // Already queued: move it.
  let at = -1;
  for (let q = 0; q < r.queueLen; q++) if (r.queue[q] === k) at = q;
  if (at >= 0) {
    for (let q = at; q < r.queueLen - 1; q++) r.queue[q] = r.queue[q + 1] as number;
    r.queueLen--;
  }
  if (queue) r.queue[r.queueLen++] = k;
  else {
    for (let q = r.queueLen; q > 0; q--) r.queue[q] = r.queue[q - 1] as number;
    r.queue[0] = k;
    r.queueLen++;
  }
  s.markExtended();
  s.codex.unlock(s, 'research');
  return true;
}

function complete(s: SimState, k: number): void {
  const r = s.research;
  r.state[k] = RS_DONE;
  const id = RESEARCH_IDS[k] as string;
  const e = RESEARCH[id]?.effect;
  if (!e) return;
  switch (e.kind) {
    case 'analysis':
      s.codex.unlock(s, FAMILY_ORDER[s.outbreak.familyIndex] as string);
      return;
    case 'genome':
      r.genome = true;
      return;
    case 'vaccine':
      r.vaccineStage = Math.max(r.vaccineStage, e.stage);
      s.codex.unlock(s, 'vaccine');
      return;
    case 'infectFactor':
      s.outbreak.infectFactor *= e.factor;
      return;
    case 'damage': {
      const dt = DT_INDEX[e.damageType];
      s.dmgFactor[dt] = (s.dmgFactor[dt] as number) * e.factor;
      return;
    }
    case 'acidProof':
      r.acidProof = true;
      s.structures.corrosion.fill(0);
      return;
    case 'structureHp':
      r.structureHpFactor *= e.factor;
      return;
    case 'depotRadius':
      s.structures.depotRadius *= e.factor;
      return;
    case 'resupply':
      r.resupplyFactor *= e.factor;
      return;
    case 'spotRadius':
      r.spotFactor *= e.factor;
      return;
  }
}

/** Economy pass (once per second): research points flow into the queue head; vaccination runs. */
export function researchPass(s: SimState, passS: number): void {
  const r = s.research;
  if (!r.enabled) return;
  const e = s.eco;
  let asked = false;
  while (r.queueLen > 0) {
    const k = r.queue[0] as number;
    const id = RESEARCH_IDS[k] as string;
    const p = RESEARCH[id];
    if (!p || r.state[k] === RS_DONE || !r.available(s, k)) {
      dequeue(r);
      continue;
    }
    if (!r.started[k]) {
      // Research costs money too (decision 2026-12-03), paid at the start; the project waits until affordable.
      const money = Math.ceil(p.cost * SUPPLY.researchMoneyPerPoint);
      if (s.counters.budget < money) break;
      s.counters.budget -= money;
      const f = s.outbreak.familyIndex;
      r.samples[f] = (r.samples[f] as number) - p.samples;
      r.started[k] = 1;
    }
    const have = e.amount[R.research] as number;
    const take = Math.min(have, p.cost - (r.paid[k] as number));
    e.amount[R.research] = have - take;
    r.paid[k] = (r.paid[k] as number) + take;
    if (!asked) {
      // Supply coverage: the running project asks for researchDemandPerMin (or what is left of it).
      asked = true;
      const want = Math.min(
        p.cost - (r.paid[k] as number) + take,
        (SUPPLY.researchDemandPerMin * passS) / 60,
      );
      e.demand[R.research] = (e.demand[R.research] as number) + want;
      e.delivered[R.research] = (e.delivered[R.research] as number) + Math.min(take, want);
    }
    if ((r.paid[k] as number) < p.cost - 1e-9) break;
    complete(s, k);
    dequeue(r);
  }
  if (r.vaccineStage >= 3 && r.vaccinatedShare < VACCINE.maxShare) {
    const want = Math.min(VACCINE.maxShare - r.vaccinatedShare, (VACCINE.sharePerMin * passS) / 60);
    const cost = want * 100 * VACCINE.medicinePerPct;
    const f = cost > 0 ? e.draw(R.medicine, cost) / cost : 0;
    r.vaccinatedShare += want * f;
  }
}

function dequeue(r: Research): void {
  for (let q = 0; q < r.queueLen - 1; q++) r.queue[q] = r.queue[q + 1] as number;
  r.queueLen--;
  r.queue[r.queueLen] = -1;
}

/** Codex (GDD 15): entries unlocked by encounter (first own hit on a type), samples, research and mutations. */
export class Codex {
  enabled = false;
  /** Unlock order (CODEX_IDS indices). */
  readonly list = new Int16Array(CODEX_IDS.length).fill(-1);
  readonly unlocked = new Uint8Array(CODEX_IDS.length);
  count = 0;
  /** Per zombie type: met already (fast path for hits). */
  readonly met = new Uint8Array(ZOMBIE_TYPES.length);

  unlock(s: SimState, id: string): void {
    if (!this.enabled || CODEX_ALWAYS_OPEN.includes(id as never)) return;
    const k = CODEX_IDS.indexOf(id);
    if (k < 0 || this.unlocked[k]) return;
    this.unlocked[k] = 1;
    this.list[this.count++] = k;
    s.markExtended();
  }

  encounter(s: SimState, type: number): void {
    if (this.met[type]) return;
    this.met[type] = 1;
    this.unlock(s, ZOMBIE_TYPES[type] as string);
  }

  /** Always-open entries (data/codex.ts) first, then the unlock order. */
  ids(): string[] {
    const out: string[] = this.enabled ? [...CODEX_ALWAYS_OPEN] : [];
    for (let q = 0; q < this.count; q++) out.push(CODEX_IDS[this.list[q] as number] as string);
    return out;
  }

  hashArrays(): ArrayBufferView[] {
    return [this.list, this.unlocked, this.met, Int32Array.of(this.count)];
  }
}

export function researchView(s: SimState): ResearchView {
  const r = s.research;
  const running = r.queueLen > 0 ? (r.queue[0] as number) : -1;
  // Research income per minute from the running economy buildings.
  const e = s.eco;
  let perMin = 0;
  for (let i = 0; i < e.highWater; i++) if (e.alive[i]) perMin += e.output[i * NR + R.research] as number;
  const fam = FAMILY_ORDER[s.outbreak.familyIndex] as PathogenFamily;
  const projects = RESEARCH_IDS.map((id, k): ResearchProjectView => {
    const p = RESEARCH[id] as ResearchProject;
    const state: ResearchProjectView['state'] =
      r.state[k] === RS_DONE
        ? 'done'
        : k === running
          ? 'running'
          : r.available(s, k)
            ? 'available'
            : 'locked';
    const left = Math.max(0, p.cost - (r.paid[k] as number));
    return {
      id,
      branch: p.branch,
      cost: p.cost,
      // -1: no research income at the moment.
      durationS: left <= 0 ? 0 : perMin > 0 ? (left * 60) / perMin : -1,
      requires: [...p.requires],
      needsSample: p.samples > 0 ? fam : null,
      state,
      progress: Math.min(1, (r.paid[k] as number) / p.cost),
    };
  });
  const queue: string[] = [];
  for (let q = 0; q < r.queueLen; q++) queue.push(RESEARCH_IDS[r.queue[q] as number] as string);
  const samples: ResearchView['samples'] = {};
  for (let f = 0; f < NF; f++)
    if ((r.samples[f] as number) > 0) samples[FAMILY_ORDER[f] as PathogenFamily] = r.samples[f] as number;
  return {
    projects,
    queue,
    samples,
    vaccineStage: r.vaccineStage as ResearchView['vaccineStage'],
    vaccineEfficacy: r.vaccineStage > 0 ? r.vaccineEfficacy(s) : 0,
    vaccinatedShare: r.vaccinatedShare,
  };
}

export function mutationView(s: SimState): MutationView {
  const M = s.mutation;
  const active: MutationView['active'] = [];
  for (let q = 0; q < M.activeCount; q++) {
    const m = M.order[q] as number;
    active.push({ id: MUTATIONS[m] as MutationId, tick: M.activeTick[m] as number });
  }
  const pressure = {} as Record<MutationId, number>;
  // GDD 8: the pressure bars need the research "genomeSequencing".
  MUTATIONS.forEach((id, m) => {
    pressure[id] = s.research.genome ? (M.pressure[m] as number) : 0;
  });
  const exposure = {} as Record<DamageTypeId, number>;
  DAMAGE_TYPES.forEach((id, dt) => {
    exposure[id] = M.exposure[dt] as number;
  });
  return { active, pressure, exposure, maxActive: M.maxActive };
}
