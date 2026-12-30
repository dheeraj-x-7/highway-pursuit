import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { DAMAGE_STAGE_LABELS, damageLevel, damagePerformance, damageStage } from './damage';

describe('damage stages', () => {
  it('maps damage to none, light, moderate, severe and critical', () => {
    expect(damageLevel(100)).toBe(0);
    expect(damageStage(100)).toBe('none');
    expect(damageLevel(99)).toBe(1);
    expect(damageStage(90)).toBe('light');
    expect(damageLevel(BALANCE.damage.stageModerate)).toBe(2);
    expect(damageStage(60)).toBe('moderate');
    expect(damageLevel(BALANCE.damage.stageSevere)).toBe(3);
    expect(damageStage(30)).toBe('severe');
    expect(damageLevel(BALANCE.damage.stageCritical)).toBe(4);
    expect(damageStage(10)).toBe('critical');
    expect(damageStage(0)).toBe('critical');
    for (const level of [0, 1, 2, 3, 4]) {
      expect(DAMAGE_STAGE_LABELS[damageStage(100 - level * 1)]).toBeTruthy();
    }
  });

  it('applies handling loss only at severe and critical damage', () => {
    expect(damagePerformance(0)).toEqual({ accelFactor: 1, topSpeedFactor: 1 });
    expect(damagePerformance(1)).toEqual({ accelFactor: 1, topSpeedFactor: 1 });
    expect(damagePerformance(2)).toEqual({ accelFactor: 1, topSpeedFactor: 1 });
    expect(damagePerformance(3).accelFactor).toBeLessThan(1);
    expect(damagePerformance(4).accelFactor).toBeLessThan(damagePerformance(3).accelFactor);
    expect(damagePerformance(4).topSpeedFactor).toBeLessThan(1);
  });
});
