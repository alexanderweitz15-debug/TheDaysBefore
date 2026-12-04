import { describe, expect, it } from 'vitest';
import { HORDE_CURVE, MUSIC } from '../../data/audio';
import { hordeLevel, layerTargets, type MusicInput, newRadio, pickMusicLayer } from './mix';

const base: MusicInput = { phase: 'defense', pressure: 0, warnings: 0, intensity: 0, morale: 70 };

describe('hordeLevel', () => {
  it('is silent below the minimum and full at the top', () => {
    expect(hordeLevel(0)).toBe(0);
    expect(hordeLevel(HORDE_CURVE.minCount - 1)).toBe(0);
    expect(hordeLevel(HORDE_CURVE.fullCount)).toBeCloseTo(HORDE_CURVE.maxGain);
    expect(hordeLevel(HORDE_CURVE.fullCount * 10)).toBeCloseTo(HORDE_CURVE.maxGain);
  });
  it('rises monotonically', () => {
    let last = -1;
    for (const n of [20, 50, 200, 800, 2000]) {
      const v = hordeLevel(n);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
  it('handles NaN', () => expect(hordeLevel(Number.NaN)).toBe(0));
});

describe('pickMusicLayer', () => {
  it('farm: calm, tense with warnings or pressure', () => {
    expect(pickMusicLayer({ ...base, phase: 'farm' }, 'calm')).toBe('calm');
    expect(pickMusicLayer({ ...base, phase: 'farm', warnings: 1 }, 'calm')).toBe('tension');
    expect(pickMusicLayer({ ...base, phase: 'farm', pressure: MUSIC.tensionPressure }, 'calm')).toBe(
      'tension',
    );
  });
  it('defense: combat by intensity with hysteresis', () => {
    expect(pickMusicLayer({ ...base, intensity: MUSIC.combatOn }, 'tension')).toBe('combat');
    const mid = (MUSIC.combatOn + MUSIC.combatOff) / 2;
    expect(pickMusicLayer({ ...base, intensity: mid }, 'tension')).toBe('tension');
    expect(pickMusicLayer({ ...base, intensity: mid }, 'combat')).toBe('combat');
    expect(pickMusicLayer({ ...base, intensity: 0 }, 'combat')).toBe('tension');
  });
  it('low morale means retreat, with hysteresis, and beats combat', () => {
    expect(pickMusicLayer({ ...base, morale: MUSIC.retreatMorale, intensity: 9 }, 'combat')).toBe('retreat');
    const m = MUSIC.retreatMorale + 1;
    expect(pickMusicLayer({ ...base, morale: m }, 'combat')).toBe('tension');
    expect(pickMusicLayer({ ...base, morale: m }, 'retreat')).toBe('retreat');
  });
  it('ended is calm; exactly one layer is audible', () => {
    expect(pickMusicLayer({ ...base, phase: 'ended', morale: 0 }, 'retreat')).toBe('calm');
    const t = layerTargets('combat');
    expect(Object.values(t).filter((v) => v > 0)).toHaveLength(1);
  });
});

describe('newRadio', () => {
  const m = (tick: number) => ({ tick, key: 'wallBreached', sector: 1, priority: 'info' as const });
  it('reports only unseen messages', () => {
    const seen = new Set<string>();
    expect(newRadio([m(1)], seen)).toHaveLength(1);
    expect(newRadio([m(1)], seen)).toHaveLength(0);
    expect(newRadio([m(1), m(2)], seen).map((x) => x.tick)).toEqual([2]);
  });
});
