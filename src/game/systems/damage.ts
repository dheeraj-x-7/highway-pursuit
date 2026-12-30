import { BALANCE } from '../config/balance';

export type DamageStage = 'none' | 'light' | 'moderate' | 'severe' | 'critical';

/** Visual damage level: 0 = clean, 1 light, 2 moderate, 3 severe, 4 critical. */
export function damageLevel(damage: number): number {
  const d = BALANCE.damage;
  if (damage <= d.stageCritical) return 4;
  if (damage <= d.stageSevere) return 3;
  if (damage <= d.stageModerate) return 2;
  if (damage < BALANCE.player.startDamage) return 1;
  return 0;
}

const STAGES: readonly DamageStage[] = ['none', 'light', 'moderate', 'severe', 'critical'];

export function damageStage(damage: number): DamageStage {
  return STAGES[damageLevel(damage)];
}

export const DAMAGE_STAGE_LABELS: Record<DamageStage, string> = {
  none: 'Clean',
  light: 'Light',
  moderate: 'Moderate',
  severe: 'Severe',
  critical: 'Critical',
};

export interface DamagePerformance {
  accelFactor: number;
  topSpeedFactor: number;
}

/** Handling loss applies only at severe and critical damage, never at full health. */
export function damagePerformance(level: number): DamagePerformance {
  const d = BALANCE.damage;
  if (level >= 4) {
    return { accelFactor: d.criticalAccelFactor, topSpeedFactor: d.criticalTopSpeedFactor };
  }
  if (level >= 3) {
    return { accelFactor: d.severeAccelFactor, topSpeedFactor: d.severeTopSpeedFactor };
  }
  return { accelFactor: 1, topSpeedFactor: 1 };
}
