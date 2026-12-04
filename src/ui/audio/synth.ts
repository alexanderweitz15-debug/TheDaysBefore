// Web Audio builders for the continuous layers: horde carpets, music layers, noise sources. All numbers from data.
import { type CarpetTimbre, MUSIC, type MusicLayer } from '../../data/audio';

export interface Buffers {
  white: AudioBuffer;
  crackle: AudioBuffer;
  ticks: AudioBuffer;
}

export function makeBuffers(ctx: AudioContext): Buffers {
  const len = ctx.sampleRate * 2;
  const mk = (fill: (d: Float32Array) => void): AudioBuffer => {
    const b = ctx.createBuffer(1, len, ctx.sampleRate);
    fill(b.getChannelData(0));
    return b;
  };
  return {
    white: mk((d) => {
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }),
    crackle: mk((d) => {
      for (let i = 0; i < d.length; i++) d[i] = Math.random() < 0.004 ? (Math.random() * 2 - 1) * 1.5 : 0;
    }),
    ticks: mk((d) => {
      const step = Math.floor(ctx.sampleRate / 11);
      for (let i = 0; i < d.length; i += step) {
        d[i] = 1;
        d[i + 1] = -1;
      }
    }),
  };
}

export interface Running {
  out: GainNode;
  stop(): void;
}

function lfo(ctx: AudioContext, hz: number, depth: number, target: AudioParam, stops: (() => void)[]): void {
  const o = ctx.createOscillator();
  o.frequency.value = hz;
  const g = ctx.createGain();
  g.gain.value = depth;
  o.connect(g).connect(target);
  o.start();
  stops.push(() => o.stop());
}

/** Looping filtered noise (optionally modulated); output gain starts at 0. */
export function noiseLoop(
  ctx: AudioContext,
  buf: AudioBuffer,
  type: BiquadFilterType,
  freq: number,
  q: number,
  to: AudioNode,
  mod?: { filterLfo?: readonly [number, number]; ampLfo?: readonly [number, number] },
): Running {
  const stops: (() => void)[] = [];
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const amp = ctx.createGain();
  amp.gain.value = 1;
  const out = ctx.createGain();
  out.gain.value = 0;
  src.connect(f).connect(amp).connect(out).connect(to);
  src.start();
  stops.push(() => src.stop());
  if (mod?.filterLfo) lfo(ctx, mod.filterLfo[0], mod.filterLfo[1], f.frequency, stops);
  if (mod?.ampLfo) {
    amp.gain.value = 1 - mod.ampLfo[1] / 2;
    lfo(ctx, mod.ampLfo[0], mod.ampLfo[1] / 2, amp.gain, stops);
  }
  return {
    out,
    stop: () => {
      for (const s of stops) s();
      out.disconnect();
    },
  };
}

/** Horde carpet for one pathogen timbre; `out` gain is driven by the horde level. */
export function buildCarpet(ctx: AudioContext, bufs: Buffers, t: CarpetTimbre, to: AudioNode): Running {
  const trim = ctx.createGain();
  trim.gain.value = t.gain;
  trim.connect(to);
  const base = noiseLoop(ctx, bufs[t.source], t.filter, t.freq, t.q, trim, {
    filterLfo: t.filterLfo,
    ampLfo: t.ampLfo,
  });
  const stops: (() => void)[] = [base.stop];
  const out = base.out;
  if (t.tone) {
    const o = ctx.createOscillator();
    o.type = t.tone.type;
    o.frequency.value = t.tone.freq;
    if (t.tone.vibrato) lfo(ctx, t.tone.vibrato[0], t.tone.vibrato[1], o.frequency, stops);
    const g = ctx.createGain();
    g.gain.value = t.tone.gain;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    o.connect(lp).connect(g).connect(out);
    o.start();
    stops.push(() => o.stop());
  }
  return {
    out,
    stop: () => {
      for (const s of stops) s();
      trim.disconnect();
    },
  };
}

/** All four music layers, running continuously with gains at 0. */
export function buildMusic(
  ctx: AudioContext,
  to: AudioNode,
): Record<MusicLayer, GainNode> & { stop(): void } {
  const stops: (() => void)[] = [];
  const layer = (cutoff: number): { gain: GainNode; input: BiquadFilterNode } => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(to);
    const input = ctx.createBiquadFilter();
    input.type = 'lowpass';
    input.frequency.value = cutoff;
    input.connect(gain);
    return { gain, input };
  };
  const osc = (
    type: OscillatorType,
    hz: number,
    detune: number,
    dest: AudioNode,
    level: number,
  ): OscillatorNode => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.value = level;
    o.connect(g).connect(dest);
    o.start();
    stops.push(() => o.stop());
    return o;
  };

  const c = MUSIC.calm;
  const calm = layer(c.cutoff);
  c.freqs.forEach((f, i) => {
    const level = 0.22 / c.freqs.length;
    osc(c.type, f, -c.detune, calm.input, level);
    osc(c.type, f, c.detune, calm.input, level);
    if (i === 0) lfo(ctx, c.lfoHz, c.cutoff * 0.4, calm.input.frequency, stops);
  });

  const tn = MUSIC.tension;
  const tension = layer(tn.cutoff);
  const pulse = ctx.createGain();
  pulse.gain.value = 1 - tn.pulseDepth / 2;
  pulse.connect(tension.input);
  lfo(ctx, tn.pulseHz, tn.pulseDepth / 2, pulse.gain, stops);
  for (const f of tn.freqs) osc(tn.type, f, 0, pulse, 0.3 / tn.freqs.length);

  const cb = MUSIC.combat;
  const combat = layer(cb.cutoff);
  const beat = ctx.createGain();
  beat.gain.value = 0.5;
  beat.connect(combat.input);
  lfo(ctx, (cb.bpm / 60) * 2, 0.5, beat.gain, stops);
  osc(cb.type, cb.bassHz, 0, beat, 0.3);
  osc('sawtooth', cb.stabHz, 0, beat, cb.stabGain * 0.3);

  const r = MUSIC.retreat;
  const retreat = layer(r.cutoff);
  r.freqs.forEach((f, i) => {
    osc(r.type, f, 0, retreat.input, 0.3 / r.freqs.length);
    if (i === 0) lfo(ctx, r.lfoHz, r.cutoff * 0.5, retreat.input.frequency, stops);
  });
  const wail = osc('sine', r.wailHz, 0, retreat.input, r.wailGain);
  lfo(ctx, r.lfoHz * 3, 12, wail.frequency, stops);

  return {
    calm: calm.gain,
    tension: tension.gain,
    combat: combat.gain,
    retreat: retreat.gain,
    stop: () => {
      for (const s of stops) s();
    },
  };
}
