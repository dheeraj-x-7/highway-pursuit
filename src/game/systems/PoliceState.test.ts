import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import {
  clampPoliceAggression,
  isLostContact,
  nextPoliceState,
  policeChaseSpeed,
  policeSpeedTarget,
  type PoliceTransitionInput,
} from './PoliceState';

const P = BALANCE.police;

function input(overrides: Partial<PoliceTransitionInput> = {}): PoliceTransitionInput {
  return {
    state: 'pursuing',
    health: 100,
    gap: 60,
    overshoot: -60,
    stateTimer: 0,
    invulnerableTimer: 0,
    ...overrides,
  };
}

describe('police state transitions', () => {
  it('spawning joins the pursuit after invulnerability and closing to the join gap', () => {
    expect(nextPoliceState(input({ state: 'spawning', gap: 90, invulnerableTimer: 0.5 }))).toBe(
      'spawning',
    );
    expect(
      nextPoliceState(input({ state: 'spawning', gap: P.spawnJoinGap + 1, invulnerableTimer: 0 })),
    ).toBe('spawning');
    expect(
      nextPoliceState(input({ state: 'spawning', gap: P.spawnJoinGap, invulnerableTimer: 0 })),
    ).toBe('pursuing');
    expect(nextPoliceState(input({ state: 'spawning', gap: 90, invulnerableTimer: 0 }))).toBe(
      'spawning',
    );
    expect(nextPoliceState(input({ state: 'spawning', gap: 100, invulnerableTimer: 0 }))).toBe(
      'spawning',
    );
  });

  it('pursuing attacks within 25 m and gives up beyond 250 m', () => {
    expect(nextPoliceState(input({ gap: P.attackRange }))).toBe('attacking');
    expect(nextPoliceState(input({ gap: P.attackRange + 1 }))).toBe('pursuing');
    expect(nextPoliceState(input({ gap: P.loseRange + 1 }))).toBe('recovering');
    expect(isLostContact('pursuing', P.loseRange + 1)).toBe(true);
    expect(isLostContact('spawning', P.loseRange + 1)).toBe(false);
  });

  it('attacking recovers on overshoot or after the 6 s timeout', () => {
    expect(nextPoliceState(input({ state: 'attacking', gap: 5, overshoot: -5 }))).toBe('attacking');
    expect(
      nextPoliceState(input({ state: 'attacking', gap: -10, overshoot: P.attackOvershoot + 1 })),
    ).toBe('recovering');
    expect(
      nextPoliceState(input({ state: 'attacking', gap: 5, stateTimer: P.attackTimeout })),
    ).toBe('recovering');
  });

  it('recovering re-enters pursuing only inside the 30-60 m window after 2 s', () => {
    expect(nextPoliceState(input({ state: 'recovering', gap: 45, stateTimer: 1.9 }))).toBe(
      'recovering',
    );
    expect(nextPoliceState(input({ state: 'recovering', gap: 29, stateTimer: 2.1 }))).toBe(
      'recovering',
    );
    expect(nextPoliceState(input({ state: 'recovering', gap: 61, stateTimer: 2.1 }))).toBe(
      'recovering',
    );
    expect(nextPoliceState(input({ state: 'recovering', gap: 45, stateTimer: 2 }))).toBe(
      'pursuing',
    );
  });

  it('zero health disables a unit from any active state', () => {
    for (const state of ['spawning', 'pursuing', 'attacking', 'recovering'] as const) {
      expect(nextPoliceState(input({ state, health: 0 }))).toBe('disabled');
    }
    expect(nextPoliceState(input({ state: 'disabled', health: 100 }))).toBe('disabled');
  });
});

describe('police speed targets', () => {
  it('chases at top speed when far and matches the player when close', () => {
    expect(policeSpeedTarget('pursuing', 60, 50)).toBe(P.topSpeed);
    expect(policeSpeedTarget('pursuing', 15, 60)).toBe(Math.min(P.topSpeed, 64));
    expect(policeSpeedTarget('pursuing', 5, 60)).toBe(60);
    expect(policeSpeedTarget('spawning', 100, 55)).toBe(70);
    expect(policeSpeedTarget('spawning', 100, 62)).toBe(P.topSpeed);
    expect(policeSpeedTarget('recovering', 40, 20)).toBe(25);
    expect(policeSpeedTarget('disabled', 10, 50)).toBe(0);
  });

  it('stays at or below 255 km/h, slightly above player top speed and below nitro speed', () => {
    expect(P.topSpeed * 3.6).toBeLessThanOrEqual(255.01);
    expect(P.topSpeed).toBeGreaterThan(BALANCE.player.topSpeed);
    expect(P.topSpeed).toBeLessThan(BALANCE.player.nitroTopSpeed);
  });

  it('chases faster than the base target while closing, capped below player nitro speed', () => {
    const base = policeSpeedTarget('pursuing', 55, 60);
    const chase = policeChaseSpeed('pursuing', 55, 60, 1, false);
    expect(chase).toBeGreaterThan(base);
    expect(chase).toBeLessThanOrEqual(BALANCE.player.nitroTopSpeed - 0.5 + 1e-9);
    // Close to the player the plain target applies again.
    expect(policeChaseSpeed('pursuing', 10, 60)).toBe(policeSpeedTarget('pursuing', 10, 60));
    // With nitro active the bonus stops at police top speed so nitro opens a gap.
    const nitroChase = policeChaseSpeed('pursuing', 55, 80, 1, true);
    expect(nitroChase).toBeLessThanOrEqual(P.topSpeed + 1e-9);
    // Recovering and disabled units never get the catch-up bonus.
    expect(policeChaseSpeed('recovering', 55, 20)).toBe(policeSpeedTarget('recovering', 55, 20));
    expect(policeChaseSpeed('disabled', 55, 20)).toBe(0);
  });

  it('clamps aggression to the 0.8-1.2 band', () => {
    expect(clampPoliceAggression(0.2)).toBe(0.8);
    expect(clampPoliceAggression(1.0)).toBe(1.0);
    expect(clampPoliceAggression(2)).toBe(1.2);
  });
});
