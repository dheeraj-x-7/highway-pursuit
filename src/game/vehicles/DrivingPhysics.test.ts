import { describe, expect, it } from 'vitest';
import { BALANCE, HANDLING, SIM } from '../config/balance';
import { kmhToMs } from '../core/math';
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

function makeBody(speed = 0, x = 0): VehicleBody {
  const body = new VehicleBody(BALANCE.player.width, BALANCE.player.length);
  body.reset(x, 0, speed);
  return body;
}

function run(
  body: VehicleBody,
  seconds: number,
  stepInput: ReturnType<typeof input>,
  nitro = false,
): void {
  const steps = Math.round(seconds / SIM.FIXED_DT);
  for (let i = 0; i < steps; i++) body.driveStep(SIM.FIXED_DT, stepInput, nitro);
}

function radiusAt(speed: number): number {
  const body = makeBody(speed);
  run(body, 0.7, input({ steer: 1 }));
  return Math.abs(body.speed / body.angularVelocity);
}

describe('Phase 2 acceleration, braking and reverse', () => {
  it('accelerates progressively and caps at the configured top speed', () => {
    const body = makeBody();
    run(body, 0.5, input({ throttle: 1 }));
    const early = body.speed;
    expect(early).toBeGreaterThan(2);
    expect(early).toBeLessThan(HANDLING.maxSpeed * 0.3);
    expect(early / 0.5).toBeLessThan(HANDLING.acceleration * 1.1);
    run(body, 20, input({ throttle: 1 }));
    expect(body.speed).toBeCloseTo(HANDLING.maxSpeed, 4);
    expect(body.speed).toBeLessThanOrEqual(HANDLING.maxSpeed + 1e-9);
  });

  it('coasts down with speed-dependent drag and rolling resistance', () => {
    const fast = makeBody(60);
    run(fast, 1, input());
    const fastLoss = 60 - fast.speed;
    const slow = makeBody(8);
    run(slow, 1, input());
    const slowLoss = 8 - slow.speed;
    expect(fast.speed).toBeLessThan(60);
    expect(fast.speed).toBeGreaterThan(40);
    expect(fastLoss).toBeGreaterThan(slowLoss);
    expect(slowLoss).toBeGreaterThan(0.2);
  });

  it('brakes progressively without instant stopping or instant reversal', () => {
    const body = makeBody(kmhToMs(120));
    const before = body.speed;
    run(body, SIM.FIXED_DT, input({ brake: 1 }));
    expect(body.speed).toBeCloseTo(before - HANDLING.braking * SIM.FIXED_DT, 3);
    expect(body.speed).toBeGreaterThan(0);
    run(body, 0.4, input({ brake: 1 }));
    expect(body.speed).toBeGreaterThan(0);
    run(body, 4, input({ brake: 1 }));
    expect(body.speed).toBeLessThan(0);
    expect(body.speed).toBeGreaterThanOrEqual(-HANDLING.reverseSpeed - 1e-6);
  });

  it('reverses at low speed and limits reverse speed', () => {
    const body = makeBody();
    run(body, 0.5, input({ brake: 1 }));
    expect(body.speed).toBeLessThan(0);
    run(body, 5, input({ brake: 1 }));
    expect(body.speed).toBeCloseTo(-HANDLING.reverseSpeed, 3);
    expect(body.s).toBeLessThan(0);
    // Throttle slows the reverse motion to a stop before accelerating forward.
    run(body, 0.2, input({ throttle: 1 }));
    expect(body.speed).toBeLessThan(0);
    run(body, 3, input({ throttle: 1 }));
    expect(body.speed).toBeGreaterThan(0);
  });
});

describe('Phase 2 steering and speed-dependent handling', () => {
  it('turns tighter at low speed and uses a larger radius at medium and high speed', () => {
    const low = radiusAt(5);
    const medium = radiusAt(25);
    const high = radiusAt(60);
    expect(low).toBeLessThan(8);
    expect(medium).toBeGreaterThan(low * 3);
    expect(high).toBeGreaterThan(medium * 3);
    // High speed gyrates far less than the low-speed kinematic steering rate.
    expect(high).toBeGreaterThan(250);
  });

  it('responds strongly at low speed, moderately at medium speed and gently at high speed', () => {
    const headingAfter = (speed: number): number => {
      const body = makeBody(speed, -BALANCE.road.lateralLimit + 0.2);
      run(body, 0.55, input({ steer: 1 }));
      return Math.abs(body.heading);
    };
    const low = headingAfter(6);
    const medium = headingAfter(25);
    const high = headingAfter(60);
    expect(low).toBeGreaterThan(medium);
    expect(medium).toBeGreaterThan(high);
    expect(high).toBeGreaterThan(0.02);
  });

  it('reduces the front wheel angle at high speed', () => {
    const low = makeBody(5);
    run(low, 0.8, input({ steer: 1 }));
    const high = makeBody(60);
    run(high, 0.8, input({ steer: 1 }));
    expect(low.steeringAngle).toBeGreaterThan(high.steeringAngle * 2);
    expect(low.steeringAngle).toBeLessThanOrEqual(HANDLING.maxSteerAngle + 1e-9);
  });

  it('allows a controlled lane change at high speed', () => {
    const body = makeBody(kmhToMs(180));
    run(body, 0.7, input({ steer: 0.35, throttle: 1 }));
    run(body, 0.7, input({ steer: -0.35, throttle: 1 }));
    expect(Math.abs(body.x)).toBeGreaterThan(1.5);
    expect(Math.abs(body.x)).toBeLessThan(BALANCE.road.lateralLimit);
    expect(Math.abs(body.heading)).toBeLessThan(0.12);
    expect(body.speed).toBeGreaterThan(kmhToMs(150));
  });

  it('needs braking before a tight high-speed corner', () => {
    const fast = makeBody(60, -BALANCE.road.lateralLimit + 0.2);
    run(fast, 0.5, input({ steer: 1, throttle: 1 }));
    const fastYaw = Math.abs(fast.angularVelocity);
    const slow = makeBody(60, -BALANCE.road.lateralLimit + 0.2);
    run(slow, 1.5, input({ brake: 1 }));
    expect(slow.speed).toBeLessThan(40);
    run(slow, 0.5, input({ steer: 1, throttle: 1 }));
    const slowYaw = Math.abs(slow.angularVelocity);
    expect(slowYaw).toBeGreaterThan(fastYaw * 1.4);
  });

  it('has gradual directional response and real momentum', () => {
    const body = makeBody(30, -BALANCE.road.lateralLimit + 0.2);
    run(body, SIM.FIXED_DT, input({ steer: 1, throttle: 1 }));
    expect(Math.abs(body.heading)).toBeLessThan(0.01);
    expect(Math.abs(body.lateralVelocity)).toBeLessThan(0.1);
    expect(body.worldVs).toBeGreaterThan(29);
    run(body, 0.5, input({ steer: 1, throttle: 1 }));
    expect(body.heading).toBeGreaterThan(0.03);
    expect(body.x).toBeGreaterThan(-BALANCE.road.lateralLimit + 0.5);
    // Releasing the steering stops the yaw rate and lets sideways slip decay; the car keeps
    // its momentum along the heading.
    const headingBefore = body.heading;
    run(body, 0.5, input({ throttle: 1 }));
    expect(body.heading).toBeGreaterThanOrEqual(headingBefore - 0.02);
    expect(Math.abs(body.angularVelocity)).toBeLessThan(0.05);
    expect(Math.abs(body.lateralVelocity)).toBeLessThan(0.5);
  });
});

describe('Phase 2 grip, understeer and drifting', () => {
  it('resists sideways slip in normal cornering (understeer at the limit)', () => {
    const body = makeBody(55, -BALANCE.road.lateralLimit + 0.2);
    run(body, 0.55, input({ steer: 1, throttle: 1 }));
    const slipRad = Math.abs(body.slipAngle);
    expect(slipRad).toBeLessThan(0.07);
    expect(Math.abs(body.angularVelocity)).toBeLessThanOrEqual(
      (HANDLING.maxLateralAccel / Math.abs(body.speed)) * 1.25,
    );
    expect(Math.abs(body.angularVelocity)).toBeGreaterThan(0.05);
    expect(body.x).toBeLessThan(BALANCE.road.lateralLimit);
  });

  it('initiates a drift with the handbrake and steering', () => {
    const normal = makeBody(kmhToMs(100), -BALANCE.road.lateralLimit + 0.2);
    run(normal, 0.8, input({ steer: 1, throttle: 1 }));
    const normalSlip = Math.abs(normal.slipAngle);

    const drift = makeBody(kmhToMs(100), -BALANCE.road.lateralLimit + 0.2);
    run(drift, 0.8, input({ steer: 1, handbrake: true }));
    const driftSlip = Math.abs(drift.slipAngle);
    expect(driftSlip).toBeGreaterThan(0.16);
    expect(driftSlip).toBeGreaterThan(normalSlip * 3);
    expect(Math.abs(drift.heading)).toBeGreaterThan(0.12);
    expect(drift.lateralVelocity).toBeLessThan(0);
    expect(drift.groundSpeed).toBeGreaterThan(15);
  });

  it('recovers grip smoothly after the handbrake is released', () => {
    const body = makeBody(kmhToMs(100), -BALANCE.road.lateralLimit + 0.2);
    run(body, 0.6, input({ steer: 1, handbrake: true }));
    expect(Math.abs(body.slipAngle)).toBeGreaterThan(0.16);
    run(body, 0.8, input({ steer: 0, throttle: 1 }));
    expect(Math.abs(body.lateralVelocity)).toBeLessThan(1.5);
    expect(Math.abs(body.slipAngle)).toBeLessThan(0.06);
    expect(Math.abs(body.angularVelocity)).toBeLessThan(0.05);
    expect(body.speed).toBeGreaterThan(18);
    expect(Math.abs(body.x)).toBeLessThanOrEqual(BALANCE.road.lateralLimit);
  });

  it('recovers from a slide with counter-steering', () => {
    const counter = makeBody(kmhToMs(100), -BALANCE.road.lateralLimit + 0.2);
    run(counter, 0.6, input({ steer: 1, handbrake: true }));
    run(counter, 0.5, input({ steer: -1, throttle: 1 }));
    run(counter, 0.35, input({ steer: 0, throttle: 1 }));
    expect(Math.abs(counter.slipAngle)).toBeLessThan(0.06);
    expect(Math.abs(counter.lateralVelocity)).toBeLessThan(0.8);
    // Counter-steering reverses the yaw and points the car back along its travel direction.
    expect(counter.angularVelocity).toBeLessThan(0.02);
    expect(counter.groundSpeed).toBeGreaterThan(12);
    expect(Math.abs(counter.x)).toBeLessThanOrEqual(BALANCE.road.lateralLimit);
  });
});

describe('Phase 2 stability, boundaries and invalid values', () => {
  it('stays stable over a long mixed-input run at the fixed timestep', () => {
    const body = makeBody();
    const inputs = [
      input({ throttle: 1 }),
      input({ throttle: 1, steer: 1 }),
      input({ throttle: 1, steer: -1, handbrake: true }),
      input({ brake: 1 }),
      input({ brake: 1, steer: 0.5 }),
      input({ throttle: 1, steer: -0.4, nitro: true }),
    ];
    for (let i = 0; i < 60 * 120; i++) {
      const stepInput = inputs[Math.floor(i / 240) % inputs.length];
      body.driveStep(SIM.FIXED_DT, stepInput, stepInput.nitro && !stepInput.handbrake);
      expect(Number.isFinite(body.x)).toBe(true);
      expect(Number.isFinite(body.s)).toBe(true);
      expect(Number.isFinite(body.heading)).toBe(true);
      expect(Number.isFinite(body.speed)).toBe(true);
      expect(Number.isFinite(body.lateralVelocity)).toBe(true);
      expect(Math.abs(body.x)).toBeLessThanOrEqual(BALANCE.road.lateralLimit + 1e-9);
      expect(body.groundSpeed).toBeLessThan(HANDLING.nitroMaxSpeed + 5);
    }
  });

  it('keeps the car on the road and handles angled barrier contact', () => {
    const body = makeBody(kmhToMs(140), BALANCE.road.lateralLimit - 0.4);
    let edges = 0;
    let speedBeforeEdge = body.groundSpeed;
    for (let i = 0; i < 120; i++) {
      const edge = body.driveStep(SIM.FIXED_DT, input({ steer: 1, throttle: 1 }), false);
      if (edge !== 0) {
        edges++;
        break;
      }
      speedBeforeEdge = body.groundSpeed;
    }
    expect(edges).toBeGreaterThan(0);
    expect(body.x).toBeCloseTo(BALANCE.road.lateralLimit, 6);
    // Outward motion is removed at the contact and the car keeps moving along the road.
    expect(body.worldVx).toBeLessThanOrEqual(0.01);
    expect(body.groundSpeed).toBeLessThanOrEqual(speedBeforeEdge + 1e-6);
  });

  it('sanitizes NaN and infinite inputs and state without breaking physics', () => {
    const body = makeBody(30);
    const bad = {
      steer: Number.NaN,
      throttle: Number.POSITIVE_INFINITY,
      brake: Number.NaN,
      handbrake: false,
      nitro: false,
    };
    body.driveStep(Number.NaN, bad, false);
    body.driveStep(1 / 60, bad, false);
    expect(Number.isFinite(body.speed)).toBe(true);
    expect(Number.isFinite(body.x)).toBe(true);
    expect(Number.isFinite(body.heading)).toBe(true);

    body.heading = Number.NaN;
    body.speed = Number.POSITIVE_INFINITY;
    body.lateralVelocity = Number.NEGATIVE_INFINITY;
    body.angularVelocity = Number.NaN;
    body.x = Number.NaN;
    body.driveStep(SIM.FIXED_DT, input({ throttle: 1 }), false);
    expect(Number.isFinite(body.speed)).toBe(true);
    expect(Number.isFinite(body.lateralVelocity)).toBe(true);
    expect(Number.isFinite(body.heading)).toBe(true);
    expect(Number.isFinite(body.angularVelocity)).toBe(true);
    expect(Number.isFinite(body.x)).toBe(true);
    expect(Number.isFinite(body.s)).toBe(true);
  });

  it('uses the same result for the same fixed-step sequence', () => {
    const a = makeBody(20);
    const b = makeBody(20);
    for (let i = 0; i < 300; i++) {
      const stepInput = input({ throttle: 1, steer: i % 120 < 60 ? 0.7 : -0.5 });
      a.driveStep(SIM.FIXED_DT, stepInput, false);
      b.driveStep(SIM.FIXED_DT, stepInput, false);
    }
    expect(a.x).toBe(b.x);
    expect(a.s).toBe(b.s);
    expect(a.heading).toBe(b.heading);
    expect(a.speed).toBe(b.speed);
  });
});
