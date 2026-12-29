import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import {
  DifficultyDirector,
  policeTargetFor,
  pursuitStageFor,
  trafficTargetFor,
} from './DifficultyDirector';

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

  it('ignores negative distance', () => {
    expect(trafficTargetFor(-50, 8)).toBe(6);
  });
});

describe('DifficultyDirector pursuit stages', () => {
  it('raises the stage at 30 s or 1,500 m, then 60 s or 3,500 m', () => {
    expect(pursuitStageFor(0, 0)).toBe(1);
    expect(pursuitStageFor(29.9, 1499)).toBe(1);
    expect(pursuitStageFor(30, 0)).toBe(2);
    expect(pursuitStageFor(0, 1500)).toBe(2);
    expect(pursuitStageFor(59.9, 3499)).toBe(2);
    expect(pursuitStageFor(60, 0)).toBe(3);
    expect(pursuitStageFor(0, 3500)).toBe(3);
  });

  it('targets 1, 2 and 3 police and caps them by the profile limit', () => {
    expect(policeTargetFor(1, 3)).toBe(1);
    expect(policeTargetFor(2, 3)).toBe(2);
    expect(policeTargetFor(3, 3)).toBe(3);
    expect(policeTargetFor(3, 2)).toBe(2);
    expect(policeTargetFor(2, 2)).toBe(2);
    expect(policeTargetFor(3, 0)).toBe(0);
  });

  it('updates through step and resets', () => {
    const director = new DifficultyDirector();
    expect(director.step(1, 1200, 8, 3)).toEqual({
      stage: 1,
      trafficTarget: 7,
      policeTarget: 1,
    });
    expect(director.step(29, 3000, 8, 3)).toEqual({
      stage: 2,
      trafficTarget: 8,
      policeTarget: 2,
    });
    expect(director.step(30, 3600, 8, 2)).toEqual({
      stage: 3,
      trafficTarget: 8,
      policeTarget: 2,
    });
    director.reset();
    expect(director.getTrafficTarget()).toBe(0);
    expect(director.getPoliceTarget()).toBe(0);
    expect(director.stage).toBe(1);
  });
});
