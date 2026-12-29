import { describe, expect, it } from 'vitest';
import { BALANCE, SIM } from '../config/balance';
import { PlayerVehicle } from './PlayerVehicle';

const input = (overrides: Partial<{ steer: number; throttle: number; brake: number; nitro: boolean }> = {}) => ({
  steer: 0,
  throttle: 0,
  brake: 0,
  nitro: false,
  ...overrides,
});

describe('PlayerVehicle nitro', () => {
  it('starts at 50 and drains at 25 per second', () => {
    const player = new PlayerVehicle();
    player.reset();
    expect(player.nitro).toBe(50);
    for (let i = 0; i < 60; i++) player.step(SIM.FIXED_DT, input({ throttle: 1, nitro: true }));
    expect(player.nitro).toBeCloseTo(25, 4);
    expect(player.nitroActive).toBe(true);
  });

  it('burns a full meter in 4 seconds and locks out when empty', () => {
    const player = new PlayerVehicle();
    player.reset();
    player.nitro = BALANCE.nitro.capacity;
    let activeSteps = 0;
    for (let i = 0; i < 60 * 4; i++) {
      player.step(SIM.FIXED_DT, input({ throttle: 1, nitro: true }));
      if (player.nitroActive) activeSteps++;
    }
    expect(player.nitro).toBe(0);
    expect(player.nitroActive).toBe(false);
    expect(activeSteps).toBeGreaterThanOrEqual(239);
    expect(activeSteps).toBeLessThanOrEqual(240);
    expect(player.nitroLockout).toBeGreaterThan(0);
  });

  it('does not activate below the minimum nitro', () => {
    const player = new PlayerVehicle();
    player.reset();
    player.nitro = 9;
    player.step(SIM.FIXED_DT, input({ throttle: 1, nitro: true }));
    expect(player.nitroActive).toBe(false);
    expect(player.nitro).toBe(9);
  });

  it('clamps nitro gains at 100', () => {
    const player = new PlayerVehicle();
    player.nitro = 98;
    player.addNitro(10);
    expect(player.nitro).toBe(100);
  });
});

describe('PlayerVehicle damage and mercy time', () => {
  it('applies damage once and ignores damage during the 0.6 s mercy window', () => {
    const player = new PlayerVehicle();
    player.reset();
    expect(player.applyHit(20, 0, 1)).toBe(true);
    expect(player.damage).toBe(80);
    expect(player.mercyTimer).toBeCloseTo(BALANCE.damage.mercyTime, 6);
    expect(player.applyHit(20, 0, 1)).toBe(false);
    expect(player.damage).toBe(80);

    for (let i = 0; i < 36; i++) player.step(SIM.FIXED_DT, input());
    expect(player.mercyTimer).toBe(0);
    expect(player.applyHit(20, 0, 1)).toBe(true);
    expect(player.damage).toBe(60);
  });

  it('still applies push and speed loss during mercy time', () => {
    const player = new PlayerVehicle();
    player.reset();
    player.body.speed = 50;
    player.applyHit(10, 0, 0.8);
    const speedAfterFirst = player.body.speed;
    player.applyHit(10, 0.5, 0.8);
    expect(player.body.x).toBeCloseTo(0.5, 6);
    expect(player.body.speed).toBeCloseTo(speedAfterFirst * 0.8, 5);
    expect(player.damage).toBe(90);
  });
});
