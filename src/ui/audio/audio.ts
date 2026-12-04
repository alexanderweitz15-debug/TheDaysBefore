// Procedural sound with Web Audio (GDD 5 Audio): UI click, shots, explosions, horde carpet per pathogen, ambient,
// adaptive music, radio. Mixer: master, music, effects, ambient, radio, ui (+ horde). Starts after the first gesture.
import { effect } from '@preact/signals';
import type { SimView } from '../../core/types/app';
import { FX_TYPES } from '../../core/types/combat';
import type { MissionView } from '../../core/types/mission';
import {
  AMBIENT_MIX,
  HORDE_TIMBRE,
  MUSIC,
  MUSIC_LAYERS,
  type MusicLayer,
  RADIO_SOUND,
} from '../../data/audio';
import { AUDIO } from '../../data/game';
import { cameraView } from '../../render/view-state';
import { settings } from '../settings/store';
import { activeScenario } from '../ui-state';
import { hordeLevel, layerTargets, newRadio, pickMusicLayer, smoothIntensity } from './mix';
import { type Buffers, buildCarpet, buildMusic, makeBuffers, noiseLoop, type Running } from './synth';

const SHOT = FX_TYPES.indexOf('shot');
const EXPLOSION = FX_TYPES.indexOf('explosion');
const MINE = FX_TYPES.indexOf('mineBlast');
const HORDE_SMOOTH = 0.4;

class Engine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private effects!: GainNode;
  private ambient!: GainNode;
  private ui!: GainNode;
  private horde!: GainNode;
  private music!: GainNode;
  private radio!: GainNode;
  private carpet: Running | null = null;
  private carpetFamily = '';
  private city!: Running;
  private wind!: Running;
  private rain!: Running;
  private layers!: ReturnType<typeof buildMusic>;
  private noise!: AudioBuffer;
  private bufs!: Buffers;
  private soundsThisSecond = 0;
  private windowStart = 0;

  /** Creates the context on the first user gesture (browser autoplay rules). */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.shouldMute()) void this.ctx.resume();
      return;
    }
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const mk = (to: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.connect(to);
      return g;
    };
    this.master = mk(ctx.destination);
    this.effects = mk(this.master);
    this.ambient = mk(this.master);
    this.ui = mk(this.master);
    this.horde = mk(this.master);
    this.music = mk(this.master);
    this.radio = mk(this.master);
    this.bufs = makeBuffers(ctx);
    this.noise = this.bufs.white;
    this.buildAmbient();
    this.layers = buildMusic(ctx, this.music);
    this.applyMix();
    if (this.shouldMute()) void ctx.suspend();
  }

  private shouldMute(): boolean {
    return settings.muteInBackground.peek() && document.hidden;
  }

  private buildAmbient(): void {
    const ctx = this.ctx as AudioContext;
    const { city, wind, rain } = AMBIENT_MIX;
    this.city = noiseLoop(ctx, this.noise, 'lowpass', city.freq, 0.5, this.ambient, {
      filterLfo: [0.12, city.freq * 0.2],
    });
    this.wind = noiseLoop(ctx, this.noise, 'bandpass', wind.freq, wind.q, this.ambient, {
      filterLfo: [wind.gustHz, wind.freq * wind.gustDepth],
      ampLfo: [wind.gustHz, wind.gustDepth],
    });
    this.rain = noiseLoop(ctx, this.noise, 'highpass', rain.freq, rain.q, this.ambient);
  }

  /** Swaps the horde carpet when the pathogen family changes. */
  private setPathogen(family: keyof typeof HORDE_TIMBRE): void {
    if (family === this.carpetFamily || !this.ctx) return;
    const old = this.carpet;
    if (old) {
      old.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
      window.setTimeout(() => old.stop(), 800);
    }
    this.carpetFamily = family;
    this.carpet = buildCarpet(this.ctx, this.bufs, HORDE_TIMBRE[family], this.horde);
  }

  applyMix(): void {
    if (!this.ctx) return;
    const v = (p: number): number => (p / 100) ** 2;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v(settings.volMaster.peek()), t, 0.05);
    this.effects.gain.setTargetAtTime(v(settings.volEffects.peek()), t, 0.05);
    this.ambient.gain.setTargetAtTime(v(settings.volAmbient.peek()), t, 0.05);
    this.ui.gain.setTargetAtTime(v(settings.volUi.peek()), t, 0.05);
    this.horde.gain.setTargetAtTime(v(settings.volHorde.peek()), t, 0.05);
    this.music.gain.setTargetAtTime(v(settings.volMusic.peek()), t, 0.05);
    this.radio.gain.setTargetAtTime(v(settings.volRadio.peek()), t, 0.05);
  }

  /** Horde carpet, city hum, wind, rain and music layer for the current scene. */
  setScene(sc: {
    visibleZombies: number;
    family: keyof typeof HORDE_TIMBRE;
    cityOn: boolean;
    windMps: number;
    rainLevel: number;
    layer: MusicLayer;
  }): void {
    if (!this.ctx) return;
    this.setPathogen(sc.family);
    const t = this.ctx.currentTime;
    const { city, wind, rain } = AMBIENT_MIX;
    this.carpet?.out.gain.setTargetAtTime(hordeLevel(sc.visibleZombies), t, HORDE_SMOOTH);
    this.city.out.gain.setTargetAtTime(
      sc.cityOn ? city.gain : 0,
      t,
      sc.cityOn ? city.fadeInS : city.fadeOutS,
    );
    this.wind.out.gain.setTargetAtTime(Math.min(1, sc.windMps / wind.maxMps) * wind.gain, t, wind.smoothS);
    this.rain.out.gain.setTargetAtTime(sc.rainLevel * rain.gain, t, rain.smoothS);
    const targets = layerTargets(sc.layer);
    for (const l of MUSIC_LAYERS) {
      const on = targets[l] > 0;
      this.layers[l].gain.setTargetAtTime(targets[l], t, on ? MUSIC.fadeInS : MUSIC.fadeOutS);
    }
  }

  /** Radio static burst followed by beeps; louder for critical. */
  radioMessage(priority: 'critical' | 'warning' | 'info'): void {
    const ctx = this.ctx;
    if (ctx?.state !== 'running') return;
    const p = RADIO_SOUND[priority];
    const t = ctx.currentTime;
    const noiseS = RADIO_SOUND.noiseMs / 1000;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = RADIO_SOUND.noiseFreq;
    f.Q.value = RADIO_SOUND.noiseQ;
    const g = ctx.createGain();
    g.gain.setValueAtTime(p.gain * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + noiseS);
    src.connect(f).connect(g).connect(this.radio);
    src.start(t, Math.random(), noiseS + 0.05);
    let at = t + noiseS;
    for (const hz of p.beepHz) {
      const o = ctx.createOscillator();
      o.frequency.value = hz;
      const bg = ctx.createGain();
      const dur = RADIO_SOUND.beepMs / 1000;
      bg.gain.setValueAtTime(p.gain, at);
      bg.gain.setValueAtTime(0.0001, at + dur);
      o.connect(bg).connect(this.radio);
      o.start(at);
      o.stop(at + dur + 0.01);
      at += dur + RADIO_SOUND.gapMs / 1000;
    }
  }

  private allowed(): boolean {
    const ctx = this.ctx;
    if (ctx?.state !== 'running') return false;
    const now = ctx.currentTime;
    if (now - this.windowStart > 1) {
      this.windowStart = now;
      this.soundsThisSecond = 0;
    }
    return ++this.soundsThisSecond <= AUDIO.maxSoundsPerSecond;
  }

  /** Output node with distance attenuation and pan for a world position; null when out of earshot. */
  private spatial(x: number, y: number, bus: GainNode): AudioNode | null {
    const ctx = this.ctx as AudioContext;
    const halfW = cameraView.width / 2 / cameraView.zoom;
    const range = Math.max(AUDIO.hearingRangeM, halfW * 2);
    const dx = x - cameraView.cx;
    const dist = Math.hypot(dx, y - cameraView.cy);
    if (dist > range) return null;
    const g = ctx.createGain();
    g.gain.value = (1 - dist / range) ** 1.5;
    let out: AudioNode = g;
    if (!settings.monoAudio.peek() && 'createStereoPanner' in ctx) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, dx / Math.max(1, halfW * 1.5)));
      g.connect(p);
      out = p;
    }
    out.connect(bus);
    return g;
  }

  private burst(dest: AudioNode, dur: number, freq0: number, freq1: number, gain: number): void {
    const ctx = this.ctx as AudioContext;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loopStart = 0;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, freq1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random(), dur + 0.05);
  }

  shot(x: number, y: number, gain = 0.5): void {
    if (!this.allowed()) return;
    const out = this.spatial(x, y, this.effects);
    if (out) this.burst(out, 0.07, 3800, 600, gain);
  }

  explosion(x: number, y: number, radius: number): void {
    if (!this.allowed()) return;
    const out = this.spatial(x, y, this.effects);
    if (!out) return;
    const dur = 0.5 + Math.min(1, radius / 30) * 0.7;
    this.burst(out, dur, 1400, 60, 1);
    const ctx = this.ctx as AudioContext;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(30, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.8, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur);
  }

  click(): void {
    const ctx = this.ctx;
    if (ctx?.state !== 'running') return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(900, t);
    o.frequency.exponentialRampToValueAtTime(500, t + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    o.connect(g).connect(this.ui);
    o.start(t);
    o.stop(t + 0.07);
  }

  /** Faint distant shot or siren. */
  distant(kind: 'shot' | 'siren'): void {
    const ctx = this.ctx;
    if (ctx?.state !== 'running') return;
    if (kind === 'shot') {
      const g = ctx.createGain();
      g.gain.value = AMBIENT_MIX.distantShot.gain;
      g.connect(this.ambient);
      this.burst(g, 0.25, 700, 120, 0.6);
      return;
    }
    const t = ctx.currentTime;
    const sr = AMBIENT_MIX.siren;
    const total = sr.cycleS * sr.cycles;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    for (let i = 0; i < sr.cycles; i++) {
      o.frequency.setValueAtTime(sr.lowHz, t + i * sr.cycleS);
      o.frequency.linearRampToValueAtTime(sr.highHz, t + i * sr.cycleS + sr.cycleS / 2);
      o.frequency.linearRampToValueAtTime(sr.lowHz, t + (i + 1) * sr.cycleS);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(sr.gain, t + total * 0.2);
    g.gain.linearRampToValueAtTime(0.0001, t + total);
    o.connect(f).connect(g).connect(this.ambient);
    o.start(t);
    o.stop(t + total + 0.1);
  }

  onVisibility(): void {
    if (!this.ctx) return;
    if (this.shouldMute()) void this.ctx.suspend();
    else void this.ctx.resume();
  }
}

const rand = (r: readonly [number, number] | readonly number[]): number =>
  (r[0] as number) + Math.random() * ((r[1] as number) - (r[0] as number));

const WEATHER_RAIN: Record<string, number> = AMBIENT_MIX.rain.byWeather;

/** Installs the audio: gesture unlock, mix effect, FX listener, scene updates. Returns a cleanup. */
export function installAudio(sim: SimView): () => void {
  const engine = new Engine();
  const unlock = (): void => engine.start();
  const onClick = (e: Event): void => {
    engine.start();
    if (e.target instanceof Element && e.target.closest('button')) engine.click();
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('click', onClick, true);
  const onVis = (): void => engine.onVisibility();
  document.addEventListener('visibilitychange', onVis);
  const stopMix = effect(() => {
    settings.volMaster.value;
    settings.volEffects.value;
    settings.volAmbient.value;
    settings.volUi.value;
    settings.volHorde.value;
    settings.volMusic.value;
    settings.volRadio.value;
    engine.applyMix();
  });
  const stopMute = effect(() => {
    settings.muteInBackground.value;
    engine.onVisibility();
  });
  let shotsSince = 0;
  let explosionsSince = 0;
  const off = sim.onSnapshot((s) => {
    for (let i = 0; i < s.fxCount; i++) {
      const k = s.fx[i * 4] as number;
      const x = s.fx[i * 4 + 1] as number;
      const y = s.fx[i * 4 + 2] as number;
      if (k === SHOT) {
        shotsSince++;
        engine.shot(x, y);
      } else if (k === EXPLOSION || k === MINE) {
        explosionsSince++;
        engine.explosion(x, y, s.fx[i * 4 + 3] as number);
      }
    }
  });
  const seenRadio = new Set<string>();
  let radioPrimed = false;
  let lastTick = 0;
  let intensity = 0;
  let layer: MusicLayer = 'calm';
  let lastScene = performance.now();
  let nextShot = lastScene + rand(AMBIENT_MIX.distantShot.farmMs);
  let nextSiren = lastScene + rand(AMBIENT_MIX.siren.everyMs);
  const scene = window.setInterval(() => {
    const s = sim.curr;
    const m = sim.mission;
    const now = performance.now();
    const dt = (now - lastScene) / 1000;
    lastScene = now;
    let visible = 0;
    if (s) {
      if (s.tick < lastTick) {
        radioPrimed = false;
        intensity = 0;
        layer = 'calm';
      }
      lastTick = s.tick;
      const hw = cameraView.width / 2 / cameraView.zoom;
      const hh = cameraView.height / 2 / cameraView.zoom;
      const z = s.zombies;
      for (let i = 0; i < z.count; i++) {
        const x = z.pos[i * 2] as number;
        const y = z.pos[i * 2 + 1] as number;
        if (Math.abs(x - cameraView.cx) < hw && Math.abs(y - cameraView.cy) < hh) visible++;
      }
    }
    const phase = m?.phase ?? 'ended';
    const w = MUSIC.weights;
    const rate = dt > 0 ? (shotsSince * w.shot + explosionsSince * w.explosion) / dt + visible * w.zombie : 0;
    shotsSince = 0;
    explosionsSince = 0;
    intensity = smoothIntensity(intensity, rate, dt);
    layer = pickMusicLayer(
      {
        phase,
        pressure: m?.outbreakPressure ?? 0,
        warnings: m?.warnings.filter((x) => !x.investigated).length ?? 0,
        intensity,
        morale: m?.morale ?? 100,
      },
      layer,
    );
    // Environment arrives from the sim in M7; read defensively until then.
    const env = (m as { environment?: Partial<MissionView['environment']> } | null)?.environment;
    const rainBase = WEATHER_RAIN[env?.weather ?? ''] ?? 0;
    const farm = phase === 'farm';
    engine.setScene({
      visibleZombies: visible,
      family: activeScenario.value?.pathogen ?? 'viral',
      cityOn: farm,
      windMps: env?.wind?.speedMps ?? 0,
      rainLevel: rainBase * (env?.intensity ?? 1),
      layer,
    });
    // Radio: only messages that appear after the first read make noise.
    const list = (m as { radio?: MissionView['radio'] } | null)?.radio;
    if (list) {
      const fresh = newRadio(list, seenRadio);
      if (radioPrimed) {
        const top = fresh
          .sort((a, b) => PRIO[b.priority] - PRIO[a.priority])
          .slice(0, RADIO_SOUND.maxPerBurst);
        for (const r of top) engine.radioMessage(r.priority);
      }
      radioPrimed = true;
    }
    const sr = AMBIENT_MIX.siren;
    if ((farm || phase === 'outbreak' || phase === 'defense') && now > nextShot) {
      engine.distant('shot');
      nextShot = now + rand(farm ? AMBIENT_MIX.distantShot.farmMs : AMBIENT_MIX.distantShot.outbreakMs);
    }
    if (now > nextSiren) {
      if ((m?.outbreakPressure ?? 0) >= sr.minPressure || phase === 'outbreak') engine.distant('siren');
      nextSiren = now + rand(sr.everyMs);
    }
  }, AUDIO.hordeUpdateMs);
  return () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('click', onClick, true);
    document.removeEventListener('visibilitychange', onVis);
    stopMix();
    stopMute();
    off();
    window.clearInterval(scene);
  };
}

const PRIO = { info: 0, warning: 1, critical: 2 } as const;
