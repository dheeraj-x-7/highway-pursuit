import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { DifficultyDirector, trafficTargetFor } from './DifficultyDirector';

describe('DifficultyDirector traffic target', () => {
  it('starts at 6 and grows by 1 per 1000 m', () => {
    expect(trafficTargetFor(0, 10)).toBe(6);
    expect(trafficTargetFor(999, 10)).toBe(6);
    expect(trafficTargetFor(1000, 10)).toBe(7);
    expect(trafficTargetFor(2500, 10)).toBe(8);
  });

  it('caps at the profile maximum', () => {
    expect(trafficTargetFor(10_000, BALANCE.traffic.maxByProfile.low)).toBe(6);
    expect(trafficTargetFor(10_000, BALANCE.traffic.maxByProfile.medium)).toBe(8);
    expect(trafficTargetFor(10_000, BALANCE.traffic.maxByProfile.high)).toBe(10);
    expect(trafficTargetFor(1500, BALANCE.traffic.maxByProfile.low)).toBe(6);
  });

  it('ignores negative distance and updates through step', () => {
    expect(trafficTargetFor(-50, 8)).toBe(6);
    const director = new DifficultyDirector();
    expect(director.getTrafficTarget()).toBe(0);
    expect(director.step(1200, 8)).toBe(7);
    expect(director.getTrafficTarget()).toBe(7);
    director.reset();
    expect(director.getTrafficTarget()).toBe(0);
  });
});
