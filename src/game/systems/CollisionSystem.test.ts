import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { EventBus, type GameplayEvents } from '../core/EventBus';
import { Rng } from '../core/Rng';
import { PlayerVehicle } from '../vehicles/PlayerVehicle';
import {
  CollisionSystem,
  type CollisionPolice,
  type CollisionTraffic,
} from './CollisionSystem';
import type { PoliceContactView } from './PoliceSystem';
import type { TrafficContactView } from './TrafficSystem';

function trafficView(overrides: Partial<TrafficContactView> = {}): TrafficContactView {
  return {
    index: 0,
    active: true,
    lane: 1,
    x: 0,
    s: 0,
    prevS: 0,
    speed: 20,
    halfW: 0.925,
    halfL: 2.3,
    contacted: false,
    counted: false,
    ...overrides,
  };
}

function policeView(overrides: Partial<PoliceContactView> = {}): PoliceContactView {
  return {
    index: 0,
    active: true,
    collidable: true,
    state: 'pursuing',
    x: 0,
    s: 0,
    halfW: 1,
    halfL: 2.45,
    speed: 40,
    ...overrides,
  };
}

interface FakePolice extends CollisionPolice {
  views: PoliceContactView[];
  damageCalls: number[];
  pushCalls: Array<[number, number, number]>;
  speedCalls: number[];
  recoverCalls: number[];
  impactCalls: Array<[number, number, number, number, number]>;
  disabledOnNextHit: boolean;
}

function fakePolice(bus: EventBus, views: PoliceContactView[]): FakePolice {
  const fake: FakePolice = {
    views,
    damageCalls: [],
    pushCalls: [],
    speedCalls: [],
    recoverCalls: [],
    impactCalls: [],
    disabledOnNextHit: false,
    damage(_index, amount) {
      fake.damageCalls.push(amount);
      if (fake.disabledOnNextHit) {
        bus.emit('policeDisabled', { x: views[_index]?.x ?? 0, z: 0 });
      }
      return fake.disabledOnNextHit;
    },
    push(index, dx, ds = 0) {
      fake.pushCalls.push([index, dx, ds]);
      const view = fake.views[index];
      view.x += dx;
      view.s += ds;
    },
    setSpeed(index, speed) {
      fake.speedCalls.push(speed);
      fake.views[index].speed = speed;
    },
    slow(index, factor) {
      fake.views[index].speed *= factor;
    },
    forceRecover(index) {
      fake.recoverCalls.push(index);
    },
    impact(index, dvx, dvs, yawKick, playerX) {
      fake.impactCalls.push([index, dvx, dvs, yawKick, playerX]);
      const view = fake.views[index];
      view.speed = Math.max(0, view.speed + dvs);
    },
  };
  return fake;
}

function fakeTraffic(views: TrafficContactView[]): CollisionTraffic {
  return { views };
}

function makeSystem(traffic: TrafficContactView[], police: PoliceContactView[]) {
  const bus = new EventBus();
  const player = new PlayerVehicle();
  player.reset();
  const policeFake = fakePolice(bus, police);
  const collisions = new CollisionSystem(bus, new Rng(7), fakeTraffic(traffic), policeFake);
  const events: Array<{ name: keyof GameplayEvents; payload: unknown }> = [];
  bus.on('playerHit', (payload) => events.push({ name: 'playerHit', payload }));
  bus.on('collisionSparks', (payload) => events.push({ name: 'collisionSparks', payload }));
  bus.on('policeDisabled', (payload) => events.push({ name: 'policeDisabled', payload }));
  return { bus, player, policeFake, collisions, events };
}

describe('CollisionSystem player vs traffic', () => {
  it('rear-ends traffic: damages once, slows the player and fires events once', () => {
    // Player rear at s-2.25 meets traffic front at s-2.3 when traffic sits at 4.5.
    const traffic = trafficView({ s: 4.5, speed: 20 });
    const { player, collisions, events } = makeSystem([traffic], []);
    player.body.reset(0, 0, 60);
    const before = player.body.speed;
    collisions.step(player);
    expect(player.damage).toBeGreaterThanOrEqual(100 - BALANCE.damage.trafficMax);
    expect(player.damage).toBeLessThanOrEqual(100 - BALANCE.damage.trafficMin);
    expect(player.body.speed).toBeLessThanOrEqual(20);
    expect(player.body.speed).toBeLessThan(before);
    expect(traffic.contacted).toBe(true);
    expect(events.filter((e) => e.name === 'playerHit')).toHaveLength(1);
    const hit = events.find((e) => e.name === 'playerHit')!.payload as GameplayEvents['playerHit'];
    expect(hit.kind).toBe('traffic');
    expect(hit.damaged).toBe(true);

    // Same contact on the next step: separation applies, but no new event or damage.
    const damageAfterFirst = player.damage;
    collisions.step(player);
    expect(player.damage).toBe(damageAfterFirst);
    expect(events.filter((e) => e.name === 'playerHit')).toHaveLength(1);
    expect(events.filter((e) => e.name === 'collisionSparks')).toHaveLength(1);
  });

  it('detects a collision with the rotated player box and applies world-velocity damage', () => {
    const traffic = trafficView({ s: 4.6, speed: 20 });
    const { player, collisions } = makeSystem([traffic], []);
    player.body.reset(0, 0, 60);
    player.body.heading = 0.25;
    collisions.step(player);
    expect(traffic.contacted).toBe(true);
    expect(player.damage).toBeLessThan(BALANCE.player.startDamage);
    expect(player.body.groundSpeed).toBeLessThan(60);
  });

  it('does not damage again inside the mercy window and pushes the player sideways', () => {
    const traffic = trafficView({ s: 4.5, speed: 20 });
    const { player, collisions } = makeSystem([traffic], []);
    player.body.reset(0, 0, 60);
    collisions.step(player);
    const damageAfterFirst = player.damage;
    // Move the traffic away, then force a new contact while mercy time is still active.
    traffic.active = false;
    collisions.step(player);
    traffic.active = true;
    traffic.s = player.body.s + 4.5;
    traffic.x = 1.2;
    player.body.x = 0;
    collisions.step(player);
    expect(player.damage).toBe(damageAfterFirst);
    expect(player.body.x).toBeLessThan(0);
  });
});

describe('CollisionSystem player vs police', () => {
  it('nitro ram damages the police, awards a ram fact, and keeps player damage small', () => {
    const police = policeView({ s: 4.5, speed: 25 });
    const { player, policeFake, collisions, events } = makeSystem([], [police]);
    player.body.reset(0, 0, 80);
    player.nitro = 80;
    player.nitroActive = true;
    collisions.step(player);
    expect(policeFake.damageCalls).toHaveLength(1);
    expect(policeFake.damageCalls[0]).toBeGreaterThanOrEqual(BALANCE.damage.policeRamHealthMin);
    expect(policeFake.damageCalls[0]).toBeLessThanOrEqual(BALANCE.damage.policeRamHealthMax);
    expect(policeFake.recoverCalls).toEqual([0]);
    expect(player.damage).toBeGreaterThanOrEqual(100 - BALANCE.damage.policeRamMax);
    expect(player.damage).toBeLessThanOrEqual(100 - BALANCE.damage.policeRamMin);
    // The ram transfers momentum and scrubs speed, but the player keeps moving.
    expect(player.body.speed).toBeLessThan(80);
    expect(player.body.speed).toBeGreaterThan(50);
    expect(policeFake.impactCalls).toHaveLength(1);
    // The rammed police ahead is shoved forward by the hit.
    expect(policeFake.impactCalls[0][2]).toBeGreaterThan(0);
    const hit = events.find((e) => e.name === 'playerHit')!.payload as GameplayEvents['playerHit'];
    expect(hit.kind).toBe('nitroRam');
  });

  it('emits policeDisabled when a nitro ram takes the last health', () => {
    const police = policeView({ s: 4.5, speed: 25 });
    const { player, policeFake, collisions, events } = makeSystem([], [police]);
    policeFake.disabledOnNextHit = true;
    player.body.reset(0, 0, 80);
    player.nitroActive = true;
    collisions.step(player);
    expect(events.some((e) => e.name === 'policeDisabled')).toBe(true);
  });

  it('normal contact damages the player 8-15 and the police 5-8', () => {
    const police = policeView({ s: 4.5, speed: 30 });
    const { player, policeFake, collisions, events } = makeSystem([], [police]);
    player.body.reset(0, 0, 45);
    collisions.step(player);
    const playerDamage = 100 - player.damage;
    expect(playerDamage).toBeGreaterThanOrEqual(BALANCE.damage.policeContactMin);
    expect(playerDamage).toBeLessThanOrEqual(BALANCE.damage.policeContactMax);
    expect(policeFake.damageCalls[0]).toBeGreaterThanOrEqual(BALANCE.damage.policeContactHealthMin);
    expect(policeFake.damageCalls[0]).toBeLessThanOrEqual(BALANCE.damage.policeContactHealthMax);
    expect(policeFake.recoverCalls).toEqual([0]);
    const hit = events.find((e) => e.name === 'playerHit')!.payload as GameplayEvents['playerHit'];
    expect(hit.kind).toBe('police');
  });

  it('ignores police that are not collidable yet (spawn invulnerability)', () => {
    const police = policeView({ s: 4.5, collidable: false, state: 'spawning' });
    const { player, policeFake, collisions, events } = makeSystem([], [police]);
    player.body.reset(0, 0, 45);
    collisions.step(player);
    expect(player.damage).toBe(100);
    expect(policeFake.damageCalls).toHaveLength(0);
    expect(events).toHaveLength(0);
  });
});

describe('CollisionSystem police vs traffic and police vs police', () => {
  it('a police car hitting traffic loses 15-25 health, slows to traffic speed and recovers', () => {
    // Placed far from the player at s = 0 so only the police-traffic pair overlaps.
    const traffic = trafficView({ s: 24.5, speed: 20 });
    const police = policeView({ s: 20, speed: 50 });
    const { policeFake, collisions } = makeSystem([traffic], [police]);
    collisions.step(new PlayerVehicle());
    expect(policeFake.damageCalls[0]).toBeGreaterThanOrEqual(BALANCE.police.trafficCrashHealthMin);
    expect(policeFake.damageCalls[0]).toBeLessThanOrEqual(BALANCE.police.trafficCrashHealthMax);
    expect(policeFake.speedCalls).toContain(20);
    expect(policeFake.recoverCalls).toEqual([0]);
    expect(traffic.contacted).toBe(true);
  });

  it('overlapping police cars push apart without damage', () => {
    const a = policeView({ index: 0, s: 30, x: 0 });
    const b = policeView({ index: 1, s: 30, x: 1.5 });
    const { policeFake, collisions } = makeSystem([], [a, b]);
    collisions.step(new PlayerVehicle());
    expect(policeFake.damageCalls).toHaveLength(0);
    expect(a.x).toBeLessThan(0);
    expect(b.x).toBeGreaterThan(1.5);
  });
});
