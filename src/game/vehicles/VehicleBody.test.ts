import { describe, expect, it } from 'vitest';
import { BALANCE, HANDLING, SIM } from '../config/balance';
import { msToKmh } from '../core/math';
import { VehicleBody } from './VehicleBody';

const input = (
  overrides: Partial<{ steer: number; throttle: number; brake: number; handbrake: boolean; nitro: boolean }> = {},
) => ({
  steer: 0,
  throttle: 0,
  brake: 0,
  handbrake: false,
  nitro: false,
  ...overrides,
});

function driveFor(seconds: number, stepInput = input({ throttle: 1 }), nitro = false): VehicleBody {
  const body = new VehicleBody(BALANCE.player.width, BALANCE.player.length);
  const steps = Math.round(seconds / SIM.FIXED_DT);
  for (let i = 0; i < steps; i++) body.driveStep(SIM.FIXED_DT, stepInput, nitro);
  return body;
}

describe('VehicleBody arcade motion', () => {
  it('reaches 100 km/h in about 3.5 s', () => {
    const body = driveFor(3.5);
    expect(msToKmh(body.speed)).toBeGreaterThan(95);
    expect(msToKmh(body.speed)).toBeLessThan(110);
  });

  it('reaches 240 km/h within 12 s without nitro', () => {
    const body = driveFor(12);
    expect(msToKmh(body.speed)).toBeGreaterThanOrEqual(239);
    expect(body.speed).toBeLessThanOrEqual(HANDLING.maxSpeed + 1e-6);
  });

  it('brakes to a stop and then reverses at low speed with the brake held', () => {
    const body = new VehicleBody(BALANCE.player.width, BALANCE.player.length);
    body.reset(0, 0, 50);
    let stoppedAt = -1;
    for (let i = 0; i < 60 * 10; i++) {
      body.driveStep(SIM.FIXED_DT, input({ brake: 1 }), false);
      if (stoppedAt < 0 && Math.abs(body.speed) < 1e-6) stoppedAt = i;
    }
    expect(stoppedAt).toBeGreaterThan(0);
    expect(body.speed).toBeCloseTo(-HANDLING.reverseSpeed, 4);
  });

  it('boosts beyond normal top speed with nitro and bleeds back after nitro ends', () => {
    const fast = driveFor(8, input({ throttle: 1 }), true);
    expect(fast.speed).toBeGreaterThan(HANDLING.maxSpeed);
    expect(msToKmh(fast.speed)).toBeLessThanOrEqual(301);
    for (let i = 0; i < 60; i++) fast.driveStep(SIM.FIXED_DT, input({ throttle: 1 }), false);
    expect(fast.speed).toBeCloseTo(HANDLING.maxSpeed, 1);
  });

  it('clamps lateral position to the road limit and scrubs speed at the edge', () => {
    const body = new VehicleBody(BALANCE.player.width, BALANCE.player.length);
    body.reset(0, 0, 66);
    let hitEdge = 0;
    let maxX = 0;
    for (let i = 0; i < 60 * 4; i++) {
      hitEdge += body.driveStep(SIM.FIXED_DT, input({ throttle: 1, steer: 1 }), false);
      maxX = Math.max(maxX, body.x);
    }
    expect(maxX).toBeCloseTo(BALANCE.road.lateralLimit, 6);
    expect(body.x).toBeLessThanOrEqual(BALANCE.road.lateralLimit + 1e-9);
    expect(hitEdge).toBeGreaterThan(0);
    expect(body.groundSpeed).toBeLessThan(HANDLING.maxSpeed);
  });

  it('does not rotate or move sideways while stationary', () => {
    const body = new VehicleBody(BALANCE.player.width, BALANCE.player.length);
    body.reset(0, 0, 0);
    for (let i = 0; i < 60; i++) body.driveStep(SIM.FIXED_DT, input({ steer: 1 }), false);
    expect(body.x).toBeCloseTo(0, 6);
    expect(body.heading).toBeCloseTo(0, 6);
  });

  it('steers smoothly toward full lock in about 0.18 s', () => {
    const body = new VehicleBody(BALANCE.player.width, BALANCE.player.length);
    body.reset(0, 0, 50);
    for (let i = 0; i < 11; i++) body.driveStep(SIM.FIXED_DT, input({ throttle: 1, steer: 1 }), false);
    expect(body.steerAmount).toBeCloseTo(1, 2);
  });
});
