import { describe, expect, it } from 'vitest';
import { closingSpeed, satOverlap, type Collider } from './CollisionRules';

function box(x: number, s: number, overrides: Partial<Collider> = {}): Collider {
  return { x, s, halfW: 1, halfL: 2, yaw: 0, ...overrides };
}

describe('collision SAT', () => {
  it('returns null for boxes that are apart or only touching', () => {
    expect(satOverlap(box(0, 0), box(2.5, 0))).toBeNull();
    expect(satOverlap(box(0, 0), box(2, 0))).toBeNull();
    expect(satOverlap(box(0, 0), box(0, 4.5))).toBeNull();
    expect(satOverlap(box(0, 0), box(0, 4))).toBeNull();
  });

  it('resolves a lateral overlap along the lateral axis', () => {
    // Box A sits left of box B, so the normal from B to A points to -x.
    const hit = satOverlap(box(0, 0), box(1.5, 0));
    expect(hit).not.toBeNull();
    expect(hit!.depth).toBeCloseTo(0.5, 6);
    expect(hit!.nx).toBeCloseTo(-1, 6);
    expect(hit!.ns).toBeCloseTo(0, 6);
  });

  it('resolves a rear-end overlap along the track axis', () => {
    const hit = satOverlap(box(0, 0), box(0, 3.5));
    expect(hit).not.toBeNull();
    expect(hit!.depth).toBeCloseTo(0.5, 6);
    expect(hit!.nx).toBeCloseTo(0, 6);
    expect(hit!.ns).toBeCloseTo(-1, 6);
  });

  it('picks the smallest penetration axis for a corner overlap', () => {
    // Overlap 0.9 laterally and 0.2 longitudinally: the track axis wins.
    const hit = satOverlap(box(0, 0), box(1.1, 3.8));
    expect(hit).not.toBeNull();
    expect(hit!.depth).toBeCloseTo(0.2, 6);
    expect(hit!.ns).toBeCloseTo(-1, 6);
  });

  it('handles rotated boxes', () => {
    const rotated = box(0, 0, { yaw: Math.PI / 4 });
    // A 1 x 2 box at 45 degrees reaches 2.12 m along either axis (plus 2 / 1 for B).
    expect(satOverlap(rotated, box(0, 2.6))).not.toBeNull();
    expect(satOverlap(rotated, box(0, 4.3))).toBeNull();
    expect(satOverlap(rotated, box(1.6, 0))).not.toBeNull();
    expect(satOverlap(rotated, box(3.3, 0))).toBeNull();
  });

  it('computes closing speed along the contact normal', () => {
    // Player behind traffic (normal points back along -s): faster player closes.
    expect(closingSpeed(0, 60, 0, 25, 0, -1)).toBeCloseTo(35, 6);
    // Player slower than traffic ahead of it does not close.
    expect(closingSpeed(0, 25, 0, 60, 0, -1)).toBeCloseTo(-35, 6);
    // Lateral side swipe closes along x.
    expect(closingSpeed(6, 50, 0, 25, 1, 0)).toBeCloseTo(-6, 6);
  });
});
