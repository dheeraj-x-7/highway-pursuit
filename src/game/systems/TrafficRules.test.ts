import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { Rng } from '../core/Rng';
import { kmhToMs } from '../core/math';
import {
  canSpawnTraffic,
  fitSpeedInLane,
  hasFairnessViolation,
  hasWall,
  isLaneAllowed,
  type TrafficRuleVehicle,
} from './TrafficRules';

const T = BALANCE.traffic;
const LANES = BALANCE.road.laneCount;

function vehicle(overrides: Partial<TrafficRuleVehicle> = {}): TrafficRuleVehicle {
  return { lane: 1, s: 400, speed: 25, length: 4.6, ...overrides };
}

describe('traffic spawn fairness rules', () => {
  it('rejects a spawn within the 25 m minimum gap in the same lane', () => {
    const existing = [vehicle({ lane: 0, s: 400 })];
    expect(isLaneAllowed(existing, vehicle({ lane: 0, s: 420 }))).toBe(false);
    expect(isLaneAllowed(existing, vehicle({ lane: 0, s: 380 }))).toBe(false);
    expect(isLaneAllowed(existing, vehicle({ lane: 0, s: 426 }))).toBe(true);
    expect(isLaneAllowed(existing, vehicle({ lane: 0, s: 374 }))).toBe(true);
  });

  it('rejects a spawn that only violates the gap after the lookahead window', () => {
    // 30 m gap now, but the new vehicle is 45 km/h faster than the one ahead.
    const fast = kmhToMs(110);
    const slow = kmhToMs(65);
    const existing = [vehicle({ lane: 2, s: 430, speed: slow })];
    const candidate = vehicle({ lane: 2, s: 400, speed: fast });
    expect(Math.abs(existing[0].s - candidate.s)).toBeGreaterThanOrEqual(T.minLaneGap);
    expect(isLaneAllowed(existing, candidate)).toBe(false);
  });

  it('allows other lanes even at the same track position', () => {
    const existing = [vehicle({ lane: 0, s: 400 })];
    expect(isLaneAllowed(existing, vehicle({ lane: 1, s: 400 }))).toBe(true);
    expect(isLaneAllowed(existing, vehicle({ lane: 2, s: 400 }))).toBe(true);
  });

  it('detects a three-lane wall in a 60 m window', () => {
    const existing = [
      vehicle({ lane: 0, s: 400 }),
      vehicle({ lane: 1, s: 420 }),
      vehicle({ lane: 2, s: 440 }),
    ];
    expect(hasWall(existing, null, 0)).toBe(true);
    expect(hasFairnessViolation(existing)).toBe(true);
  });

  it('keeps a lane open when the three vehicles are spread further than 60 m', () => {
    const existing = [
      vehicle({ lane: 0, s: 400 }),
      vehicle({ lane: 1, s: 475 }),
      vehicle({ lane: 2, s: 560 }),
    ];
    expect(hasWall(existing, null, 0)).toBe(false);
  });

  it('rejects a spawn that would close the last open lane', () => {
    const existing = [
      vehicle({ lane: 0, s: 400 }),
      vehicle({ lane: 1, s: 405 }),
      vehicle({ lane: 1, s: 480 }),
    ];
    // Lane 2 is the only open lane inside the 60 m window near s = 400.
    expect(canSpawnTraffic(existing, vehicle({ lane: 2, s: 420 }))).toBe(false);
    // Spawning further ahead in lane 2 is allowed.
    expect(canSpawnTraffic(existing, vehicle({ lane: 2, s: 440 + T.wallWindow }))).toBe(true);
  });

  it('keeps same-lane speed order: never faster than a vehicle ahead, never slower than one behind', () => {
    const existing = [
      vehicle({ lane: 1, s: 500, speed: 26 }),
      vehicle({ lane: 1, s: 380, speed: 22 }),
    ];
    expect(fitSpeedInLane(existing, 1, 430, 30)).toBe(26);
    expect(fitSpeedInLane(existing, 1, 430, 20)).toBe(22);
    expect(fitSpeedInLane(existing, 1, 430, 24)).toBe(24);
    const inverted = [
      vehicle({ lane: 1, s: 500, speed: 22 }),
      vehicle({ lane: 1, s: 380, speed: 28 }),
    ];
    expect(fitSpeedInLane(inverted, 1, 430, 25)).toBeNull();
  });

  it('never blocks all three lanes over a 5-minute simulated run with a mock RNG', () => {
    const rng = new Rng(12345);
    const active: TrafficRuleVehicle[] = [];
    const types = Object.values(T.types);
    const speeds = types.map((type) => [
      kmhToMs(type.minSpeedKmh),
      kmhToMs(type.maxSpeedKmh),
    ]);
    const dt = 1 / 60;
    let playerS = 0;
    let spawnTimer = 0;
    let violations = 0;
    let spawns = 0;
    let maxActive = 0;
    const target = BALANCE.traffic.maxByProfile.high;

    // Player cruises at about 180 km/h, so traffic ahead is approached and passed.
    const playerSpeed = kmhToMs(180);
    for (let step = 0; step < 60 * 300; step++) {
      playerS += playerSpeed * dt;
      for (let i = active.length - 1; i >= 0; i--) {
        active[i].s += active[i].speed * dt;
        if (active[i].s < playerS - T.despawnBehind || active[i].s > playerS + T.despawnAhead) {
          active.splice(i, 1);
        }
      }
      maxActive = Math.max(maxActive, active.length);
      spawnTimer -= dt;
      if (active.length < target && spawnTimer <= 0) {
        spawnTimer = T.spawnInterval;
        if (hasFairnessViolation(active)) violations++;
        const typeIndex = rng.int(0, types.length - 1);
        const [minSpeed, maxSpeed] = speeds[typeIndex];
        const requestedSpeed = rng.range(minSpeed, maxSpeed);
        const s = playerS + rng.range(T.spawnMinAhead, T.spawnMaxAhead);
        const candidate: TrafficRuleVehicle = {
          lane: 0,
          s,
          speed: 0,
          length: types[typeIndex].length,
        };
        // Try each lane once from a random start, like TrafficSystem.trySpawn.
        const startLane = rng.int(0, LANES - 1);
        for (let offset = 0; offset < LANES; offset++) {
          const lane = (startLane + offset) % LANES;
          const fitted = fitSpeedInLane(active, lane, s, requestedSpeed);
          if (fitted === null) continue;
          candidate.lane = lane;
          candidate.speed = fitted;
          if (canSpawnTraffic(active, candidate)) {
            active.push({ ...candidate });
            spawns++;
            break;
          }
        }
      }
    }
    expect(violations).toBe(0);
    expect(spawns).toBeGreaterThan(100);
    expect(maxActive).toBeLessThanOrEqual(target);
  });
});
