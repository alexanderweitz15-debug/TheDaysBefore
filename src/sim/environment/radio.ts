// Radio log (GDD 5 Ton-Presets, GDD 7 Funklog): a ring of the latest RADIO_LOG_SIZE messages with key, priority,
// sector, place and template numbers. Systems push events directly (wall breached, regiment lost, fire spreading,
// weather, power, mutation); horde, sector lost/reclaimed, outbreak and ammo are polled here. Text is chosen by
// the UI from the key and the tone preset. Only active in missions (or when the environment is set up).
import { TICK_RATE } from '../../core/loop';
import type { RadioMessage } from '../../core/types/environment';
import { NONE_U8 } from '../../core/types/map';
import {
  RADIO_DETECT,
  RADIO_EVENTS,
  RADIO_LOG_SIZE,
  RADIO_RULES,
  type RadioEvent,
} from '../../data/radio/messages';
import { R } from '../economy/economy';
import type { SimState } from '../state';

const SEC = TICK_RATE;
const RADIO_PHASE = 15;
const PRIORITIES = ['critical', 'warning', 'info'] as const;
export const RADIO_KEYS = Object.keys(RADIO_EVENTS) as RadioEvent[];
/** Event index by key. */
export const RE = Object.fromEntries(RADIO_KEYS.map((k, i) => [k, i])) as Record<RadioEvent, number>;
const PRIO = Uint8Array.from(RADIO_KEYS, (k) => PRIORITIES.indexOf(RADIO_RULES[k].priority));
const COOLDOWN = Int32Array.from(RADIO_KEYS, (k) => RADIO_RULES[k].cooldownS * SEC);
const N = RADIO_LOG_SIZE;
const SF_HORDE = 1;
const SF_LOST = 2;

export class Radio {
  enabled = false;
  readonly tick = new Int32Array(N);
  readonly key = new Uint8Array(N);
  readonly sector = new Int16Array(N);
  readonly x = new Float32Array(N);
  readonly y = new Float32Array(N);
  readonly p0 = new Float64Array(N);
  readonly p1 = new Float64Array(N);
  /** Next write slot and number of entries. */
  head = 0;
  count = 0;
  /** Messages pushed so far (UI change detection). */
  total = 0;
  /** Per event: tick of the last message, -1 never. */
  readonly lastAt = new Int32Array(RADIO_KEYS.length).fill(-1);
  /** Polled state per sector: zombies, humans, peak humans, flags, zombie centroid sums. */
  readonly secZ: Int32Array;
  readonly secH: Int32Array;
  readonly secPeak: Int32Array;
  readonly secFlag: Uint8Array;
  readonly secSx: Float64Array;
  readonly secSy: Float64Array;
  outbreakSent = false;
  ammoLow = false;

  constructor(sectors: number) {
    this.secZ = new Int32Array(sectors);
    this.secH = new Int32Array(sectors);
    this.secPeak = new Int32Array(sectors);
    this.secFlag = new Uint8Array(sectors);
    this.secSx = new Float64Array(sectors);
    this.secSy = new Float64Array(sectors);
  }

  hashArrays(): ArrayBufferView[] {
    return [
      this.tick,
      this.key,
      this.sector,
      this.x,
      this.y,
      this.p0,
      this.p1,
      this.lastAt,
      this.secPeak,
      this.secFlag,
      Float64Array.of(this.head, this.count, this.total, this.outbreakSent ? 1 : 0, this.ammoLow ? 1 : 0),
    ];
  }
}

/** Sector at (x, y) in meters, -1 outside sectors. */
function sectorAt(s: SimState, x: number, y: number): number {
  const v = s.map.sector[s.cellOf(x, y)] as number;
  return v === NONE_U8 ? -1 : v;
}

/** Adds a message (event index k) unless the radio is off or the event is cooling down. */
export function pushRadio(s: SimState, k: number, x: number, y: number, p0 = 0, p1 = 0): void {
  const r = s.radio;
  if (!r.enabled) return;
  const tick = s.tick;
  const last = r.lastAt[k] as number;
  if (last >= 0 && tick - last < (COOLDOWN[k] as number)) return;
  r.lastAt[k] = tick;
  const i = r.head;
  r.tick[i] = tick;
  r.key[i] = k;
  r.sector[i] = sectorAt(s, x, y);
  r.x[i] = x;
  r.y[i] = y;
  r.p0[i] = p0;
  r.p1[i] = p1;
  r.head = (i + 1) % N;
  if (r.count < N) r.count++;
  r.total++;
}

/** Sector counts: zombies (with centroid), humans (civilians and squad members). */
function countSectors(s: SimState): void {
  const r = s.radio;
  r.secZ.fill(0);
  r.secH.fill(0);
  r.secSx.fill(0);
  r.secSy.fill(0);
  const sec = s.map.sector;
  const z = s.zombies;
  for (let i = 0; i < z.highWater; i++) {
    if (!z.alive[i]) continue;
    const k = sec[z.cell[i] as number] as number;
    if (k === NONE_U8) continue;
    r.secZ[k] = (r.secZ[k] as number) + 1;
    r.secSx[k] = (r.secSx[k] as number) + (z.posX[i] as number);
    r.secSy[k] = (r.secSy[k] as number) + (z.posY[i] as number);
  }
  const c = s.civilians;
  for (let i = 0; i < c.highWater; i++) {
    if (!c.alive[i]) continue;
    const k = sec[c.cell[i] as number] as number;
    if (k !== NONE_U8) r.secH[k] = (r.secH[k] as number) + 1;
  }
  const p = s.units.pool;
  for (let u = 0; u < p.highWater; u++) {
    if (!p.alive[u]) continue;
    const k = sec[p.cell[u] as number] as number;
    if (k !== NONE_U8) r.secH[k] = (r.secH[k] as number) + (s.units.members[u] as number);
  }
}

function sectors(s: SimState): void {
  const r = s.radio;
  const D = RADIO_DETECT;
  const S = s.map.sectors;
  countSectors(s);
  for (let k = 0; k < r.secZ.length; k++) {
    const zc = r.secZ[k] as number;
    const hc = r.secH[k] as number;
    const f = r.secFlag[k] as number;
    if (hc > (r.secPeak[k] as number)) r.secPeak[k] = hc;
    if (!(f & SF_HORDE) && zc >= D.hordeMin && hc > 0) {
      r.secFlag[k] = f | SF_HORDE;
      pushRadio(s, RE.hordeIncoming, (r.secSx[k] as number) / zc, (r.secSy[k] as number) / zc, zc);
    } else if (f & SF_HORDE && zc < D.hordeMin / 2) r.secFlag[k] = f & ~SF_HORDE;
    const peak = r.secPeak[k] as number;
    const g = r.secFlag[k] as number;
    if (!(g & SF_LOST) && peak >= D.lostMinPeak && hc <= peak * D.lostHumanShare && zc > hc) {
      r.secFlag[k] = g | SF_LOST;
      pushRadio(s, RE.sectorLost, S.centerX[k] as number, S.centerY[k] as number);
    } else if (g & SF_LOST && zc === 0 && hc > 0) {
      r.secFlag[k] = g & ~SF_LOST;
      r.secPeak[k] = hc;
      pushRadio(s, RE.sectorReclaimed, S.centerX[k] as number, S.centerY[k] as number);
    }
  }
}

/** Polled events, once per second (sector scan every RADIO_DETECT.scanS). */
export function updateRadio(s: SimState, tick: number): void {
  const r = s.radio;
  if (!r.enabled || tick % SEC !== RADIO_PHASE) return;
  const o = s.outbreak;
  if (!r.outbreakSent && o.started) {
    r.outbreakSent = true;
    pushRadio(s, RE.outbreak, o.x, o.y);
  }
  const e = s.eco;
  if (e.active) {
    const cap = e.capacity[R.ammo] as number;
    const share = cap > 0 ? (e.amount[R.ammo] as number) / cap : 1;
    if (!r.ammoLow && share < RADIO_DETECT.ammoLowShare) {
      r.ammoLow = true;
      pushRadio(s, RE.ammoLow, e.hqX, e.hqY, Math.round(share * 100));
    } else if (r.ammoLow && share > RADIO_DETECT.ammoRearmShare) r.ammoLow = false;
  }
  if (o.started && (tick / SEC) % RADIO_DETECT.scanS < 1) sectors(s);
}

/** Radio log for the MissionView, oldest first. */
export function radioView(s: SimState): RadioMessage[] {
  const r = s.radio;
  const out: RadioMessage[] = [];
  for (let j = 0; j < r.count; j++) {
    const i = (r.head - r.count + j + N) % N;
    const k = r.key[i] as number;
    const key = RADIO_KEYS[k] as RadioEvent;
    const names = RADIO_RULES[key].params;
    const params: Record<string, number> = {};
    if (names[0] !== undefined) params[names[0]] = r.p0[i] as number;
    if (names[1] !== undefined) params[names[1]] = r.p1[i] as number;
    out.push({
      tick: r.tick[i] as number,
      key,
      priority: PRIORITIES[PRIO[k] as number] as RadioMessage['priority'],
      sector: r.sector[i] as number,
      x: r.x[i] as number,
      y: r.y[i] as number,
      params,
    });
  }
  return out;
}
