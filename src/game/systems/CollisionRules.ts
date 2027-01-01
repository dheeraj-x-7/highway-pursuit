/**
 * 2D oriented-box collision in the road plane (x lateral, s forward). Pure math for the
 * player, traffic and police boxes. The hot path writes into a caller-owned result object
 * so collision checks do not allocate inside the fixed step.
 */
export interface Collider {
  x: number;
  s: number;
  halfW: number;
  halfL: number;
  yaw: number;
}

export interface SatResult {
  /** Unit normal in (x, s) pointing from box B toward box A. */
  nx: number;
  ns: number;
  /** Penetration depth along the normal. */
  depth: number;
}

/** Tests one axis. Writes the axis penetration into `out` and returns true on overlap. */
function axisOverlap(
  a: Collider,
  b: Collider,
  ax: number,
  as: number,
  cosA: number,
  sinA: number,
  cosB: number,
  sinB: number,
  out: SatResult,
): boolean {
  const dist = (a.x - b.x) * ax + (a.s - b.s) * as;
  // Local lateral axis (cos, sin), local forward axis (-sin, cos).
  const aLat = Math.abs(cosA * ax + sinA * as);
  const aFwd = Math.abs(-sinA * ax + cosA * as);
  const bLat = Math.abs(cosB * ax + sinB * as);
  const bFwd = Math.abs(-sinB * ax + cosB * as);
  const overlap =
    a.halfW * aLat + a.halfL * aFwd + b.halfW * bLat + b.halfL * bFwd - Math.abs(dist);
  if (overlap <= 0) return false;
  const sign = dist < 0 ? -1 : 1;
  out.nx = ax * sign;
  out.ns = as * sign;
  out.depth = overlap;
  return true;
}

/**
 * Separating Axis Test for two 2D boxes. Returns the minimum translation to free A, or null.
 * Pass `out` to reuse one result object in the frame loop.
 */
/**
 * Lateral separation is compared with a bias so a deep rear-end overlap separates along
 * the road instead of teleporting a car sideways across the lane.
 */
const LATERAL_AXIS_BIAS = 1.8;

function compareDepth(nx: number, ns: number, depth: number): number {
  return Math.abs(nx) > Math.abs(ns) ? depth * LATERAL_AXIS_BIAS : depth;
}

export function satOverlap(a: Collider, b: Collider, out?: SatResult): SatResult | null {
  const result = out ?? { nx: 0, ns: 0, depth: 0 };
  const cosA = Math.cos(a.yaw);
  const sinA = Math.sin(a.yaw);
  const cosB = Math.cos(b.yaw);
  const sinB = Math.sin(b.yaw);

  if (!axisOverlap(a, b, cosA, sinA, cosA, sinA, cosB, sinB, result)) return null;
  let bestDepth = result.depth;
  let bestNx = result.nx;
  let bestNs = result.ns;
  let bestScore = compareDepth(result.nx, result.ns, result.depth);

  if (!axisOverlap(a, b, -sinA, cosA, cosA, sinA, cosB, sinB, result)) return null;
  let score = compareDepth(result.nx, result.ns, result.depth);
  if (score < bestScore) {
    bestScore = score;
    bestDepth = result.depth;
    bestNx = result.nx;
    bestNs = result.ns;
  }

  if (!axisOverlap(a, b, cosB, sinB, cosA, sinA, cosB, sinB, result)) return null;
  score = compareDepth(result.nx, result.ns, result.depth);
  if (score < bestScore) {
    bestScore = score;
    bestDepth = result.depth;
    bestNx = result.nx;
    bestNs = result.ns;
  }

  if (!axisOverlap(a, b, -sinB, cosB, cosA, sinA, cosB, sinB, result)) return null;
  score = compareDepth(result.nx, result.ns, result.depth);
  if (score < bestScore) {
    bestDepth = result.depth;
    bestNx = result.nx;
    bestNs = result.ns;
  }

  result.nx = bestNx;
  result.ns = bestNs;
  result.depth = bestDepth;
  return result;
}

/** Approach speed of A relative to B along the contact normal n (positive = closing). */
export function closingSpeed(
  aVx: number,
  aVs: number,
  bVx: number,
  bVs: number,
  nx: number,
  ns: number,
): number {
  return -((aVx - bVx) * nx + (aVs - bVs) * ns);
}
