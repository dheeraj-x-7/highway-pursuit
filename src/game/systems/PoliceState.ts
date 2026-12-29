import { BALANCE } from '../config/balance';

export type PoliceState = 'spawning' | 'pursuing' | 'attacking' | 'recovering' | 'disabled';

export interface PoliceTransitionInput {
  state: PoliceState;
  health: number;
  /** Player track position minus police track position (positive = player ahead). */
  gap: number;
  /** Police track position minus player track position (positive = police overshoot). */
  overshoot: number;
  stateTimer: number;
  invulnerableTimer: number;
}

/** Pure state transition for one police unit (TECHNICAL_ARCHITECTURE.md §9.2). */
export function nextPoliceState(input: PoliceTransitionInput): PoliceState {
  const p = BALANCE.police;
  if (input.health <= 0) return 'disabled';
  switch (input.state) {
    case 'spawning':
      if (input.invulnerableTimer <= 0 && input.gap <= p.spawnJoinGap) return 'pursuing';
      return 'spawning';
    case 'pursuing':
      if (input.gap > p.loseRange) return 'recovering';
      if (input.gap <= p.attackRange) return 'attacking';
      return 'pursuing';
    case 'attacking':
      if (input.gap > p.loseRange) return 'recovering';
      if (input.overshoot > p.attackOvershoot) return 'recovering';
      if (input.stateTimer >= p.attackTimeout) return 'recovering';
      return 'attacking';
    case 'recovering':
      if (input.gap > p.loseRange) return 'recovering';
      if (
        input.stateTimer >= p.recoverTime &&
        input.gap >= p.recoverMinGap &&
        input.gap <= p.recoverMaxGap
      ) {
        return 'pursuing';
      }
      return 'recovering';
    case 'disabled':
      return 'disabled';
  }
}

/** Target speed (m/s) for the current police state. */
export function policeSpeedTarget(state: PoliceState, gap: number, playerSpeed: number): number {
  const p = BALANCE.police;
  switch (state) {
    case 'spawning':
      return Math.min(p.topSpeed, playerSpeed + 15);
    case 'pursuing':
      if (gap > 20) return p.topSpeed;
      if (gap >= 8) return Math.min(p.topSpeed, playerSpeed + 4);
      return playerSpeed;
    case 'attacking':
      if (gap > 2) return playerSpeed + 2;
      if (gap < -2) return playerSpeed - 2;
      return playerSpeed;
    case 'recovering':
      return Math.max(25, playerSpeed - 8);
    case 'disabled':
      return 0;
  }
}

/** Gap condition that removes a lost police unit and returns its slot to the pool. */
export function isLostContact(state: PoliceState, gap: number): boolean {
  return state !== 'disabled' && state !== 'spawning' && gap > BALANCE.police.loseRange;
}

export function clampPoliceAggression(value: number): number {
  return Math.min(BALANCE.police.aggressionMax, Math.max(BALANCE.police.aggressionMin, value));
}
