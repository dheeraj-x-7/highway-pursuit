import { describe, expect, it } from 'vitest';
import { BALANCE, SIM } from './balance';
import {
  GRAPHICS_PROFILES,
  autoQualityLadder,
  resolveGraphicsProfile,
} from './graphicsProfiles';

describe('project configuration', () => {
  it('uses a 60 Hz fixed step', () => {
    expect(SIM.FIXED_DT).toBeCloseTo(1 / 60, 10);
  });

  it('keeps three lanes centered at -3.6, 0 and +3.6 meters', () => {
    expect(BALANCE.road.laneCount).toBe(3);
    expect(BALANCE.road.laneCenters).toEqual([-3.6, 0, 3.6]);
    expect(BALANCE.road.asphaltWidth).toBe(BALANCE.road.laneWidth * BALANCE.road.laneCount);
  });

  it('defines all three graphics profiles and a safe Auto default', () => {
    expect(Object.keys(GRAPHICS_PROFILES)).toEqual(['low', 'medium', 'high']);
    expect(GRAPHICS_PROFILES.low.maxTraffic).toBe(6);
    expect(GRAPHICS_PROFILES.medium.maxPolice).toBe(3);
    expect(resolveGraphicsProfile('auto', true)).toBe('low');
    expect(resolveGraphicsProfile('auto', false)).toBe('medium');
    expect(resolveGraphicsProfile('high', true)).toBe('high');
  });

  it('builds a one-way Auto quality ladder', () => {
    expect(autoQualityLadder('high')).toEqual(['high', 'medium', 'low']);
    expect(autoQualityLadder('low')).toEqual(['low']);
  });
});
