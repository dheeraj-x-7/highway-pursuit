import { BALANCE } from '../config/balance';

/** Pure traffic spawn fairness rules (GAME_DESIGN.md §9). No rendering, no side effects. */
export interface TrafficRuleVehicle {
  lane: number;
  s: number;
  speed: number;
  length: number;
}

export type TrafficSpawnCandidate = TrafficRuleVehicle;

const T = BALANCE.traffic;
const LANE_COUNT = BALANCE.road.laneCount;
const ALL_LANES_MASK = (1 << LANE_COUNT) - 1;
/**
 * Fairness lookahead slices for the wall check. 30 slices x 1.5 s covers 45 s, which is
 * longer than the time two vehicles at opposite ends of the active zone need to converge.
 */
const WALL_HORIZON_STEPS = 30;
const EDGE_EPSILON = 1e-6;

function laneMaskAtWindow(
  vehicles: readonly TrafficRuleVehicle[],
  candidate: TrafficSpawnCandidate | null,
  time: number,
  windowStart: number,
): number {
  const windowEnd = windowStart + T.wallWindow;
  let mask = 0;
  if (candidate !== null) {
    const center = candidate.s + candidate.speed * time;
    const start = center - candidate.length / 2;
    const end = center + candidate.length / 2;
    if (end > windowStart && start < windowEnd) mask |= 1 << candidate.lane;
  }
  for (const v of vehicles) {
    const center = v.s + v.speed * time;
    const start = center - v.length / 2;
    const end = center + v.length / 2;
    if (end > windowStart && start < windowEnd) mask |= 1 << v.lane;
  }
  return mask;
}

/**
 * True when some 60 m window blocks all lanes, at the current time or at any predicted
 * lookahead slice. Used to keep at least one lane open everywhere.
 */
export function hasWall(
  vehicles: readonly TrafficRuleVehicle[],
  candidate: TrafficSpawnCandidate | null,
  horizonSteps: number = WALL_HORIZON_STEPS,
): boolean {
  for (let step = 0; step <= horizonSteps; step++) {
    const time = step * T.fairnessLookahead;
    // Lane occupancy only changes when a window edge passes a vehicle edge.
    const critical: number[] = [];
    const addEdges = (v: TrafficRuleVehicle) => {
      const center = v.s + v.speed * time;
      const start = center - v.length / 2;
      const end = center + v.length / 2;
      critical.push(start, end, start - T.wallWindow, end - T.wallWindow);
    };
    if (candidate !== null) addEdges(candidate);
    for (const v of vehicles) addEdges(v);
    for (const w of critical) {
      for (const shift of [EDGE_EPSILON, 0, -EDGE_EPSILON]) {
        if (laneMaskAtWindow(vehicles, candidate, time, w + shift) === ALL_LANES_MASK) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Minimum gap rule in the same lane: current gap and gap after the lookahead window. */
export function isLaneAllowed(
  vehicles: readonly TrafficRuleVehicle[],
  candidate: TrafficSpawnCandidate,
  lookahead: number = T.fairnessLookahead,
): boolean {
  for (const v of vehicles) {
    if (v.lane !== candidate.lane) continue;
    const gapNow = v.s - candidate.s;
    if (Math.abs(gapNow) < T.minLaneGap) return false;
    const gapAfter = gapNow + (v.speed - candidate.speed) * lookahead;
    if (Math.abs(gapAfter) < T.minLaneGap) return false;
  }
  return true;
}

/**
 * Fits a requested speed into the lane's speed order: a vehicle never drives faster than
 * a vehicle ahead of it in the same lane, and never slower than one behind it. Constant
 * speeds then keep the same-lane order forever (no overtaking inside a lane). Returns null
 * when the order cannot be kept.
 */
export function fitSpeedInLane(
  vehicles: readonly TrafficRuleVehicle[],
  lane: number,
  s: number,
  requestedSpeed: number,
): number | null {
  let minSpeed = -Infinity;
  let maxSpeed = Infinity;
  for (const v of vehicles) {
    if (v.lane !== lane) continue;
    if (v.s <= s) {
      if (v.speed > minSpeed) minSpeed = v.speed;
    } else if (v.speed < maxSpeed) {
      maxSpeed = v.speed;
    }
  }
  if (minSpeed > maxSpeed) return null;
  return Math.min(Math.max(requestedSpeed, minSpeed), maxSpeed);
}

/** Full spawn check: same-lane gap, lookahead gap and no three-lane wall. */
export function canSpawnTraffic(
  vehicles: readonly TrafficRuleVehicle[],
  candidate: TrafficSpawnCandidate,
): boolean {
  if (candidate.lane < 0 || candidate.lane >= LANE_COUNT) return false;
  if (!isLaneAllowed(vehicles, candidate)) return false;
  return !hasWall(vehicles, candidate);
}

/** Debug check: true when the current traffic leaves no open lane in some 60 m window. */
export function hasFairnessViolation(vehicles: readonly TrafficRuleVehicle[]): boolean {
  return hasWall(vehicles, null, 0);
}
