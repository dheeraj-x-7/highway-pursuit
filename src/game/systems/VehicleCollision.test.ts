import { describe, expect, it } from 'vitest';
import { BALANCE, SIM } from '../config/balance';
import { EventBus, type GameplayEvents } from '../core/EventBus';
import { Rng } from '../core/Rng';
import { PlayerVehicle } from '../vehicles/PlayerVehicle';
import { satOverlap, type Collider } from './CollisionRules';
import { CollisionSystem, type CollisionPolice } from './CollisionSystem';
import type { PoliceContactView } from './PoliceSystem';

const DT = SIM.FIXED_DT;
const IDLE = { steer: 0, throttle: 0, brake: 0, handbrake: false, nitro: false };

interface Fixture {
  bus: EventBus;
  player: PlayerVehicle;
  view: PoliceContactView;
  collisions: CollisionSystem;
  impacts: Array<{ dvx: number; dvs: number; yawKick: number }>;
  damageCalls: number[];
  recoverCalls: number[];
  hits: GameplayEvents['playerHit'][];
  sparks: GameplayEvents['collisionSparks'][];
  /// Advances the police position as its AI would (before the collision pass).
  advancePolice(dt: number): void;
  overlapDepth(): number;
}

function makeFixture(
  policeOverrides: Partial<PoliceContactView>,
  playerS = 0,
  playerSpeed = 0,
  heading = 0,
): Fixture {
  const bus = new EventBus();
  const player = new PlayerVehicle();
  player.reset();
  player.body.reset(0, playerS, playerSpeed);
  player.body.heading = heading;
  player.body.prevX = player.body.x;
  player.body.prevS = player.body.s;
  const view: PoliceContactView = {
    index: 0,
    active: true,
    collidable: true,
    state: 'attacking',
    x: 0,
    s: 0,
    prevX: 0,
    prevS: 0,
    halfW: BALANCE.police.width / 2,
    halfL: BALANCE.police.length / 2,
    speed: 0,
    ...policeOverrides,
  };
  if (view.prevX === undefined) view.prevX = view.x;
  if (view.prevS === undefined) view.prevS = view.s;

  const impacts: Fixture['impacts'] = [];
  const damageCalls: number[] = [];
  const recoverCalls: number[] = [];
  const hits: GameplayEvents['playerHit'][] = [];
  const sparks: GameplayEvents['collisionSparks'][] = [];
  const fakePolice: CollisionPolice = {
    views: [view],
    damage(_index, amount) {
      damageCalls.push(amount);
      return false;
    },
    push(_index, dx, ds = 0) {
      view.x += dx;
      view.s += ds;
    },
    setSpeed(_index, speed) {
      view.speed = speed;
    },
    slow(_index, factor) {
      view.speed *= factor;
    },
    forceRecover(index) {
      recoverCalls.push(index);
    },
    impact(_index, dvx, dvs, yawKick) {
      impacts.push({ dvx, dvs, yawKick });
      view.speed = Math.max(0, view.speed + dvs);
    },
  };
  const collisions = new CollisionSystem(bus, new Rng(11), { views: [] }, fakePolice);
  bus.on('playerHit', (p) => hits.push(p));
  bus.on('collisionSparks', (p) => sparks.push(p));

  const advancePolice = (dt: number): void => {
    view.prevX = view.x;
    view.prevS = view.s;
    view.s += view.speed * dt;
  };
  const overlapDepth = (): number => {
    const a: Collider = {
      x: player.body.x,
      s: player.body.s,
      halfW: player.body.halfWidth,
      halfL: player.body.halfLength,
      yaw: -player.body.heading,
    };
    const b: Collider = {
      x: view.x,
      s: view.s,
      halfW: view.halfW,
      halfL: view.halfL,
      yaw: 0,
    };
    return satOverlap(a, b)?.depth ?? 0;
  };
  return {
    bus,
    player,
    view,
    collisions,
    impacts,
    damageCalls,
    recoverCalls,
    hits,
    sparks,
    advancePolice,
    overlapDepth,
  };
}

function allFinite(player: PlayerVehicle, view: PoliceContactView): boolean {
  const b = player.body;
  return [
    b.x,
    b.s,
    b.speed,
    b.lateralVelocity,
    b.heading,
    b.angularVelocity,
    b.impactRoll,
    b.impactPitch,
    view.x,
    view.s,
    view.speed,
  ].every((v) => Number.isFinite(v));
}

describe('Phase 2.1 vehicle collision response', () => {
  it('1. head-on player and police collision separates and slows both cars', () => {
    // Player faces backward (heading pi) and moves toward a police car ahead of it.
    const f = makeFixture({ x: 0, s: -2, speed: 30 }, 0, 30, Math.PI);
    f.advancePolice(DT);
    const playerSBefore = f.player.body.s;
    f.collisions.step(f.player, DT);
    // The two cars no longer occupy the same space after resolution.
    expect(f.overlapDepth()).toBeLessThan(0.25);
    // Momentum moves the player away from the police (toward +s) and the impulse
    // reduces the player's backward speed.
    expect(f.player.body.worldVs).toBeGreaterThan(-30);
    expect(f.player.body.s).toBeGreaterThan(playerSBefore);
    // The police is hit too: it loses speed and cannot stay at 30 m/s.
    expect(f.view.speed).toBeLessThan(30);
    expect(f.impacts.length).toBe(1);
    expect(f.hits).toHaveLength(1);
  });

  it('2. rear-end police hit pushes the player forward and slows the police', () => {
    const f = makeFixture({ x: 0, s: -2.4, speed: 55 }, 0, 30);
    f.advancePolice(DT);
    f.collisions.step(f.player, DT);
    expect(f.overlapDepth()).toBeLessThan(0.25);
    expect(f.player.body.speed).toBeGreaterThan(30);
    expect(f.player.body.worldVs).toBeGreaterThan(30);
    expect(f.view.speed).toBeLessThan(55);
    expect(f.hits).toHaveLength(1);
    expect(f.hits[0].kind).toBe('police');
  });

  it('3. side impact deflects the player away and shoves the police outward', () => {
    // Police sits to the right of the player; the player slides toward it.
    const f = makeFixture({ x: 1.2, s: 0, speed: 30 }, 0, 30);
    f.player.body.lateralVelocity = 3.5;
    // Recompute world velocity from the slip state (speed along heading + slip).
    f.advancePolice(DT);
    const xBefore = f.player.body.x;
    const policeXBefore = f.view.x;
    f.collisions.step(f.player, DT);
    // Player moves left (away from the police on its right) and the police is pushed right.
    expect(f.player.body.x).toBeLessThan(xBefore);
    expect(f.view.x).toBeGreaterThan(policeXBefore);
    expect(f.impacts[0].dvx).toBeGreaterThan(0);
    // A pure side hit has no longitudinal closing speed, so the police keeps pace forward.
    expect(Math.abs(f.impacts[0].dvs)).toBeLessThan(0.5);
    expect(f.overlapDepth()).toBeLessThan(0.25);
  });

  it('4. diagonal glancing collision yaws the player and keeps it controllable', () => {
    const f = makeFixture({ x: 1.05, s: -0.8, speed: 46 }, 0, 42, 0.12);
    f.advancePolice(DT);
    f.collisions.step(f.player, DT);
    expect(f.impacts).toHaveLength(1);
    expect(Math.abs(f.player.body.angularVelocity)).toBeGreaterThan(0.02);
    const yawAfterHit = f.player.body.angularVelocity;
    expect(Math.abs(yawAfterHit)).toBeLessThanOrEqual(BALANCE.collision.maxYawKick + 1.5);
    // The yaw impulse is a short kick, not a spin: the car settles after a few steps.
    for (let i = 0; i < 90; i++) {
      f.view.x = 2.6;
      f.view.s = -6;
      f.player.step(DT, IDLE);
    }
    expect(Math.abs(f.player.body.angularVelocity)).toBeLessThan(0.35);
    expect(Number.isFinite(f.player.body.heading)).toBe(true);
  });

  it('5. two cars at maximum closing speed react without passing through each other', () => {
    const f = makeFixture({ x: 0, s: -30, speed: 70 }, 0, 70, Math.PI);
    let maxDepth = 0;
    let collided = false;
    for (let i = 0; i < 60; i++) {
      f.advancePolice(DT);
      f.player.step(DT, { ...IDLE, throttle: 1 });
      f.collisions.step(f.player, DT);
      const depth = f.overlapDepth();
      maxDepth = Math.max(maxDepth, depth);
      if (f.hits.length > 0) collided = true;
      // The player must stay on its own side of the police after they meet.
      if (collided) expect(f.player.body.s).toBeGreaterThan(f.view.s);
    }
    expect(collided).toBe(true);
    expect(maxDepth).toBeLessThan(1.2);
  });

  it('6. positional separation removes most of a deep overlap in one step', () => {
    const f = makeFixture({ x: 0, s: 1.2, speed: 20 }, 0, 20);
    const before = f.overlapDepth();
    expect(before).toBeGreaterThan(0.3);
    f.collisions.step(f.player, DT);
    const after = f.overlapDepth();
    expect(after).toBeLessThan(before * 0.3);
  });

  it('7. collision changes velocity along the contact normal and transfers momentum', () => {
    const f = makeFixture({ x: 0, s: -2.3, speed: 40 }, 0, 18);
    f.advancePolice(DT);
    const playerSpeedBefore = f.player.body.speed;
    const policeSpeedBefore = f.view.speed;
    f.collisions.step(f.player, DT);
    const playerGain = f.player.body.worldVs - playerSpeedBefore;
    const policeLoss = policeSpeedBefore - f.view.speed;
    expect(playerGain).toBeGreaterThan(0);
    expect(policeLoss).toBeGreaterThan(0);
    // Both velocity changes stay capped, and the impulse on the police opposes the player's.
    expect(f.impacts[0].dvs).toBeLessThan(0);
    expect(Math.abs(f.impacts[0].dvs)).toBeLessThanOrEqual(BALANCE.collision.maxPoliceImpulse + 0.01);
    expect(playerGain).toBeLessThanOrEqual(BALANCE.collision.maxPlayerImpulse + 0.01);
    expect(policeLoss).toBeLessThan(12);
  });

  it('8. player heading responds to an angled impact', () => {
    const f = makeFixture({ x: 1.4, s: -1.6, speed: 44 }, 0, 38, 0.08);
    f.advancePolice(DT);
    const headingBefore = f.player.body.heading;
    f.collisions.step(f.player, DT);
    for (let i = 0; i < 8; i++) f.player.step(DT, IDLE);
    expect(Math.abs(f.player.body.heading - headingBefore)).toBeGreaterThan(0.004);
    expect(Math.abs(f.player.body.heading - headingBefore)).toBeLessThan(0.35);
  });

  it('9. police is moved by the impact and told to recover', () => {
    const f = makeFixture({ x: 0, s: -2.3, speed: 50 }, 0, 25);
    f.advancePolice(DT);
    f.collisions.step(f.player, DT);
    expect(f.recoverCalls).toContain(0);
    expect(f.impacts).toHaveLength(1);
    expect(f.impacts[0].dvs).toBeLessThan(0);
    // The police was slowed by the hit, and the next steps keep the cars apart.
    expect(f.view.speed).toBeLessThan(50);
    for (let i = 0; i < 12; i++) {
      f.advancePolice(DT);
      f.collisions.step(f.player, DT);
    }
    expect(f.overlapDepth()).toBeLessThan(0.2);
  });

  it('10. a police car that keeps driving into the player never rests inside it', () => {
    const f = makeFixture({ x: 0, s: -4.0, speed: 46 }, 0, 30);
    let worstDepth = 0;
    for (let i = 0; i < 120; i++) {
      // Worst case: the AI keeps its original speed and drives at the player every step.
      f.advancePolice(DT);
      f.player.step(DT, { ...IDLE, throttle: 1 });
      f.collisions.step(f.player, DT);
      worstDepth = Math.max(worstDepth, f.overlapDepth());
    }
    expect(worstDepth).toBeLessThan(0.9);
    // Once the police stops pushing, the last overlap is cleared.
    for (let i = 0; i < 10; i++) f.collisions.step(f.player, DT);
    expect(f.overlapDepth()).toBe(0);
  });

  it('11. fast crossing cases are caught by the mid-step swept check', () => {
    // Synthetic relative motion of 12 m per step (above real speeds) that jumps over
    // the other car between two fixed steps: current poses do not overlap, the
    // mid-step poses do.
    const f = makeFixture({ x: 0, s: -5, prevX: 0, prevS: 7, speed: 0 }, 0, 30);
    f.player.body.s = 5;
    f.player.body.prevS = -7;
    f.collisions.step(f.player, DT);
    expect(f.hits).toHaveLength(1);
    expect(f.impacts).toHaveLength(1);
    expect(f.overlapDepth()).toBe(0);
  });

  it('12. no collision handling turns the physics into NaN or infinite values', () => {
    const f = makeFixture({ x: 0.4, s: 0.3, speed: 40 }, 0, 25);
    // Extreme input state from a corrupted save or bad caller, moving into the police.
    f.player.body.speed = 1e6;
    f.player.body.lateralVelocity = 0;
    f.player.body.heading = -Math.PI / 2;
    f.player.body.lateralVelocity = 1e6;
    f.collisions.step(f.player, DT);
    expect(allFinite(f.player, f.view)).toBe(true);
    expect(f.player.body.groundSpeed).toBeLessThan(BALANCE.player.topSpeed * 1.4);
    // Non-finite collision inputs are ignored.
    f.player.body.lateralVelocity = Number.NaN;
    f.collisions.step(f.player, DT);
    f.player.step(DT, IDLE);
    expect(allFinite(f.player, f.view)).toBe(true);
  });

  it('13. repeated contacts do not bounce or drain damage every step', () => {
    const f = makeFixture({ x: 0, s: -2.2, speed: 30 }, 0, 22);
    const steps = Math.round(3 / DT);
    let maxPlayerSpeed = 0;
    let minWorldVs = Infinity;
    for (let i = 0; i < steps; i++) {
      f.advancePolice(DT);
      // Hold the police against the player so the contact is continuous.
      f.player.step(DT, { ...IDLE, throttle: 0.4 });
      f.collisions.step(f.player, DT);
      maxPlayerSpeed = Math.max(maxPlayerSpeed, f.player.body.groundSpeed);
      if (i > 30) minWorldVs = Math.min(minWorldVs, f.player.body.worldVs);
    }
    const maxHits = Math.ceil(3 / BALANCE.collision.contactCooldown) + 1;
    expect(f.hits.length).toBeLessThanOrEqual(maxHits);
    expect(f.hits.length).toBeGreaterThan(0);
    // Every hit is inside the normal contact damage range, so damage stays bounded.
    const totalDamage = f.hits.reduce((sum, hit) => sum + hit.damage, 0);
    expect(totalDamage).toBeLessThanOrEqual(maxHits * BALANCE.damage.policeContactMax);
    expect(f.player.damage).toBeGreaterThan(0);
    // No exploding velocities.
    expect(maxPlayerSpeed).toBeLessThan(BALANCE.player.topSpeed * 1.35);
    expect(minWorldVs).toBeGreaterThan(-5);
    expect(allFinite(f.player, f.view)).toBe(true);
  });

  it('14. barrier and traffic collisions still behave as before', () => {
    // Barrier: hard angled contact still scrubs speed, bounces and costs damage.
    const player = new PlayerVehicle();
    player.reset();
    player.body.reset(BALANCE.road.lateralLimit - 0.4, 0, 38);
    let barrier = null;
    for (let i = 0; i < 120 && barrier === null; i++) {
      const result = player.step(DT, { ...IDLE, throttle: 1, steer: 1 });
      barrier = result.barrierHit;
    }
    expect(barrier).not.toBeNull();
    expect(player.damage).toBeLessThan(100);
    expect(player.body.x).toBeLessThanOrEqual(BALANCE.road.lateralLimit);

    // Traffic: uses the same collision pass as before.
    const trafficBus = new EventBus();
    const trafficPlayer = new PlayerVehicle();
    trafficPlayer.reset();
    trafficPlayer.body.reset(0, 0, 55);
    trafficPlayer.body.prevS = 0;
    const trafficView = {
      index: 0,
      active: true,
      lane: 1,
      x: 0,
      s: 4.5,
      prevS: 4.5,
      speed: 20,
      halfW: 0.925,
      halfL: 2.3,
      contacted: false,
      counted: false,
    };
    const noPolice: CollisionPolice = {
      views: [],
      damage: () => false,
      push: () => {},
      setSpeed: () => {},
      slow: () => {},
      forceRecover: () => {},
      impact: () => {},
    };
    const collisions = new CollisionSystem(trafficBus, new Rng(5), { views: [trafficView] }, noPolice);
    collisions.step(trafficPlayer, DT);
    expect(trafficView.contacted).toBe(true);
    expect(trafficPlayer.damage).toBeLessThan(100);
    expect(trafficPlayer.body.speed).toBeLessThan(55);
  });
});
