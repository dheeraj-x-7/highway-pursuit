import { describe, expect, it } from 'vitest';
import { ADAPTIVE, GRAPHICS_PROFILES } from '../config/graphicsProfiles';
import { AdaptiveResolution } from './AdaptiveResolution';

const DT = 1 / 60;

/** Feeds frames for `seconds` at a fixed frame time and returns the sample results. */
function runFrames(adaptive: AdaptiveResolution, seconds: number, frameMs: number) {
  const results = [];
  const frames = Math.round(seconds / DT);
  for (let i = 0; i < frames; i++) {
    results.push(adaptive.sample(frameMs, DT, true));
  }
  return results;
}

describe('AdaptiveResolution', () => {
  it('keeps full resolution at a steady 60 FPS without downgrading', () => {
    const adaptive = new AdaptiveResolution(GRAPHICS_PROFILES.medium, false);
    const results = runFrames(adaptive, 8, 1000 / 60);
    expect(adaptive.currentScale).toBe(1);
    expect(results.some((r) => r.scaleChanged)).toBe(false);
    expect(results.some((r) => r.qualityStepDown)).toBe(false);
  });

  it('ignores a startup hitch during the warm-up window', () => {
    const adaptive = new AdaptiveResolution(GRAPHICS_PROFILES.medium, false);
    runFrames(adaptive, 0.5, 60);
    runFrames(adaptive, 6, 1000 / 60);
    expect(adaptive.currentScale).toBe(1);
  });

  it('lowers the scale within 2 s of a frame-time spike', () => {
    const adaptive = new AdaptiveResolution(GRAPHICS_PROFILES.medium, false);
    runFrames(adaptive, 1.5, 1000 / 60);
    const before = adaptive.currentScale;
    let elapsed = 0;
    let droppedAt = -1;
    for (let i = 0; i < 120; i++) {
      const result = adaptive.sample(45, DT, true);
      elapsed += DT;
      if (result.scaleChanged && droppedAt < 0) droppedAt = elapsed;
    }
    expect(before).toBe(1);
    expect(droppedAt).toBeGreaterThan(0);
    expect(droppedAt).toBeLessThanOrEqual(2);
    expect(adaptive.currentScale).toBeLessThan(1);
    expect(adaptive.currentScale).toBeGreaterThanOrEqual(GRAPHICS_PROFILES.medium.minResolutionScale);
  });

  it('recovers only after the recover delay of light frames', () => {
    const adaptive = new AdaptiveResolution(GRAPHICS_PROFILES.medium, false);
    runFrames(adaptive, 1.5, 1000 / 60);
    // Sustained load drops the scale to the profile minimum.
    let guard = 0;
    while (adaptive.currentScale > GRAPHICS_PROFILES.medium.minResolutionScale && guard++ < 1200) {
      adaptive.sample(45, DT, true);
    }
    const lowScale = adaptive.currentScale;
    expect(lowScale).toBeCloseTo(GRAPHICS_PROFILES.medium.minResolutionScale, 6);

    // Light frames for 4 s: still inside the 5 s recovery delay.
    runFrames(adaptive, 4, 1000 / 60);
    expect(adaptive.currentScale).toBe(lowScale);

    // After 5 s or more, the scale recovers at upgradePerSecond.
    runFrames(adaptive, 2, 1000 / 60);
    expect(adaptive.currentScale).toBeGreaterThan(lowScale);
    expect(adaptive.currentScale).toBeLessThanOrEqual(1);
  });

  it('reports a quality step down when stuck at minimum scale', () => {
    const adaptive = new AdaptiveResolution(GRAPHICS_PROFILES.low, false);
    runFrames(adaptive, 1.5, 1000 / 60);
    let guard = 0;
    let stepDown = false;
    while (!stepDown && guard++ < 1200) {
      stepDown = adaptive.sample(60, DT, true).qualityStepDown;
    }
    expect(stepDown).toBe(true);
    expect(adaptive.currentScale).toBeCloseTo(GRAPHICS_PROFILES.low.minResolutionScale, 6);
  });

  it('uses looser frame budgets on touch devices', () => {
    const adaptive = new AdaptiveResolution(GRAPHICS_PROFILES.low, true);
    runFrames(adaptive, 1.5, 30);
    const calm = runFrames(adaptive, 4, 30);
    expect(adaptive.currentScale).toBe(1);
    expect(calm.some((r) => r.qualityStepDown || r.scaleChanged)).toBe(false);
    expect(33).toBeLessThan(ADAPTIVE.mobileUpperFrameMs);
    let guard = 0;
    let stepDown = false;
    while (!stepDown && guard++ < 1800) {
      stepDown = adaptive.sample(48, DT, true).qualityStepDown;
    }
    expect(stepDown).toBe(true);
    expect(adaptive.currentScale).toBeCloseTo(GRAPHICS_PROFILES.low.minResolutionScale, 6);
  });

  it('resets to full scale and syncs cleanly when disabled', () => {
    const adaptive = new AdaptiveResolution(GRAPHICS_PROFILES.high, false);
    runFrames(adaptive, 1.5, 1000 / 60);
    runFrames(adaptive, 3, 45);
    expect(adaptive.currentScale).toBeLessThan(1);
    adaptive.sample(45, DT, false);
    adaptive.reset(GRAPHICS_PROFILES.low);
    expect(adaptive.currentScale).toBe(1);
    // Frames are ignored while the simulation is not active.
    const disabled = adaptive.sample(80, DT, false);
    expect(disabled.scaleChanged).toBe(false);
  });
});
