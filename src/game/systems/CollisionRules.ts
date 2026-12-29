/**
 * 2D oriented-box collision in the road plane (x lateral, s forward). Pure math for the
 * axis-aligned player/traffic/police boxes; yaw is supported for future use.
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

function projectRadius(c: Collider, ax: number, as: number): number {
  const cos = Math.cos(c.yaw);
  const sin = Math.sin(c.yaw);
  // Local lateral axis (cos, sin), local forward axis (-sin, cos).
  const lateral = Math.abs(cos * ax + sin * as);
  const forward = Math.abs(-sin * ax + cos * as);
  return c.halfW * lateral + c.halfL * forward;
}

function overlapOnAxis(a: Collider, b: Collider, ax: number, as: number): SatResult | null {
  const dist = (a.x - b.x) * ax + (a.s - b.s) * as;
  const overlap = projectRadius(a, ax, as) + projectRadius(b, ax, as) - Math.abs(dist);
  if (overlap <= 0) return null;
  const sign = dist < 0 ? -1 : 1;
  return { nx: ax * sign, ns: as * sign, depth: overlap };
}

/** Separating Axis Test for two 2D boxes. Returns the minimum translation to free A, or null. */
export function satOverlap(a: Collider, b: Collider): SatResult | null {
  const cosA = Math.cos(a.yaw);
  const sinA = Math.sin(a.yaw);
  const cosB = Math.cos(b.yaw);
  const sinB = Math.sin(b.yaw);
  const axes: ReadonlyArray<readonly [number, number]> = [
    [cosA, sinA],
    [-sinA, cosA],
    [cosB, sinB],
    [-sinB, cosB],
  ];
  let best: SatResult | null = null;
  for (const [ax, as] of axes) {
    const result = overlapOnAxis(a, b, ax, as);
    if (result === null) return null;
    if (best === null || result.depth < best.depth) best = result;
  }
  return best;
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
