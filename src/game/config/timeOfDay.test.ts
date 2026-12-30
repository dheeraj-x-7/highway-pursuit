import { describe, expect, it } from 'vitest';
import {
  advancePhase,
  clockLabel,
  paletteAtPhase,
  paletteDelta,
  phaseForSetting,
  TIME_OF_DAY,
} from './timeOfDay';

describe('time of day palettes', () => {
  it('day is bright, night is dark and both hold a fixed phase', () => {
    const day = paletteAtPhase(phaseForSetting('day'));
    const night = paletteAtPhase(phaseForSetting('night'));
    expect(day.nightFactor).toBe(0);
    expect(day.moon).toBe(0);
    expect(day.sunIntensity).toBeGreaterThan(2);
    expect(night.nightFactor).toBe(1);
    expect(night.moon).toBe(1);
    expect(night.sunIntensity).toBeLessThan(1);
    expect(night.hemiIntensity).toBeGreaterThan(0.4);
    expect(advancePhase(0.2, 30, 'day')).toBe(TIME_OF_DAY.dayPhase);
    expect(advancePhase(0.2, 30, 'night')).toBe(TIME_OF_DAY.nightPhase);
  });

  it('dynamic advances one full cycle in cycleSeconds and wraps', () => {
    let phase = 0;
    for (let i = 0; i < 150; i++) phase = advancePhase(phase, 1, 'dynamic');
    expect(phase).toBeCloseTo(0, 4);
    const later = advancePhase(0.5, 7.5, 'dynamic');
    expect(later).toBeCloseTo(0.55, 5);
  });

  it('blends between keyframes and reports palette changes', () => {
    const a = paletteAtPhase(0.42);
    const b = paletteAtPhase(0.47);
    expect(paletteDelta(a, a)).toBe(0);
    expect(paletteDelta(a, b)).toBeGreaterThan(0.05);
    const sunset = paletteAtPhase(0.42);
    expect(sunset.nightFactor).toBeGreaterThan(0);
    expect(sunset.nightFactor).toBeLessThan(0.5);
    expect(clockLabel(0.1)).toBe('Day');
    expect(clockLabel(0.45)).toBe('Sunset');
    expect(clockLabel(0.55)).toBe('Dusk');
    expect(clockLabel(0.72)).toBe('Night');
    expect(clockLabel(0.93)).toBe('Dawn');
  });
});
