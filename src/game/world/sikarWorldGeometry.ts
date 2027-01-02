import * as THREE from 'three';
import { signUv } from './sikarWorldTextures';

/**
 * Lightweight accumulating mesh builder for the procedural open world. Geometry is built
 * in render coordinates: world x -> x, world s -> -z, elevation -> y. Builders are used
 * once at startup/chunk load, never in the frame loop.
 */

const colorCache = new Map<string, [number, number, number]>();

export function rgb(hex: string): [number, number, number] {
  const cached = colorCache.get(hex);
  if (cached) return cached;
  const c = new THREE.Color(hex);
  const out: [number, number, number] = [c.r, c.g, c.b];
  colorCache.set(hex, out);
  return out;
}

function shade(hex: string, factor: number): [number, number, number] {
  const c = rgb(hex);
  return [c[0] * factor, c[1] * factor, c[2] * factor];
}

/** Deterministic color jitter for varied building paints. */
export function varyColor(hex: string, rng: { range(a: number, b: number): number }, amount = 0.08): string {
  const c = new THREE.Color(hex);
  c.offsetHSL(rng.range(-amount, amount) * 0.25, rng.range(-amount, amount) * 0.4, rng.range(-amount, amount));
  return `#${c.getHexString()}`;
}

export interface SignRequest {
  x: number;
  y: number;
  s: number;
  width: number;
  height: number;
  /** World heading the sign face points toward. */
  facing: number;
  label: string | number;
}

export class WorldMeshBuilder {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly uv: number[] = [];

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  get triangleCount(): number {
    return this.idx.length / 3;
  }

  get isEmpty(): boolean {
    return this.idx.length === 0;
  }

  /** Raw quad in render coordinates; `color` may be a hex or an RGB triple. */
  quad(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    dx: number,
    dy: number,
    dz: number,
    color: string | [number, number, number],
  ): void {
    const c = typeof color === 'string' ? rgb(color) : color;
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = dx - ax;
    const vy = dy - ay;
    const vz = dz - az;
    // Normal from (b-a) x (d-a) gives counter-clockwise winding a,b,c,d.
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) {
      nx = 0;
      ny = 1;
      nz = 0;
    } else {
      nx /= len;
      ny /= len;
      nz /= len;
    }
    const base = this.pos.length / 3;
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    for (let i = 0; i < 4; i++) {
      this.nor.push(nx, ny, nz);
      this.col.push(c[0], c[1], c[2]);
      this.uv.push(0, 0);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Adds a quad with an atlas UV rectangle and its own texture coordinates. */
  private texturedQuad(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    dx: number,
    dy: number,
    dz: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ): void {
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = dx - ax;
    const vy = dy - ay;
    const vz = dz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const base = this.pos.length / 3;
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    for (let i = 0; i < 4; i++) {
      this.nor.push(nx, ny, nz);
      this.col.push(1, 1, 1);
    }
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Axis-aligned or yaw-rotated box in render coordinates (yBase is the bottom). */
  box(
    cx: number,
    yBase: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    color: string,
    rotY = 0,
    topColor?: string,
  ): void {
    const hw = w / 2;
    const hd = d / 2;
    const c = rgb(color);
    const tc = topColor ? rgb(topColor) : c;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    // Local corners; rotation around Y in render space.
    const pt = (lx: number, ly: number, lz: number): [number, number, number] => [
      cx + lx * cos + lz * sin,
      yBase + ly,
      cz - lx * sin + lz * cos,
    ];
    const [ax, ay, az] = pt(-hw, 0, hd);
    const [bx, by, bz] = pt(hw, 0, hd);
    const [cxp, cyp, czp] = pt(hw, h, hd);
    const [dx, dy, dz] = pt(-hw, h, hd);
    // Front (+z local)
    this.quad(ax, ay, az, bx, by, bz, cxp, cyp, czp, dx, dy, dz, color);
    const [e1x, e1y, e1z] = pt(-hw, 0, -hd);
    const [f1x, f1y, f1z] = pt(hw, 0, -hd);
    const [g1x, g1y, g1z] = pt(hw, h, -hd);
    const [h1x, h1y, h1z] = pt(-hw, h, -hd);
    // Back (-z local)
    this.quad(f1x, f1y, f1z, e1x, e1y, e1z, h1x, h1y, h1z, g1x, g1y, g1z, shade(color, 0.92));
    // Right (+x local)
    this.quad(bx, by, bz, f1x, f1y, f1z, g1x, g1y, g1z, cxp, cyp, czp, shade(color, 0.95));
    // Left (-x local)
    this.quad(e1x, e1y, e1z, ax, ay, az, dx, dy, dz, h1x, h1y, h1z, shade(color, 0.9));
    // Top (+y local)
    this.quad(dx, dy, dz, cxp, cyp, czp, g1x, g1y, g1z, h1x, h1y, h1z, topColor ? tc : shade(color, 1.08));
  }

  /** Flat roof slab as a thin box (used for parapets, canopies and platforms). */
  slab(
    cx: number,
    y: number,
    cz: number,
    w: number,
    d: number,
    thickness: number,
    color: string,
    rotY = 0,
  ): void {
    this.box(cx, y, cz, w, thickness, d, color, rotY);
  }

  /** Tapered cylinder along +Y with a top cap. */
  cylinder(
    cx: number,
    yBase: number,
    cz: number,
    rBottom: number,
    rTop: number,
    h: number,
    segments: number,
    color: string,
    cap = true,
  ): void {
    const segs = Math.max(3, segments);
    const bottom: Array<[number, number]> = [];
    const top: Array<[number, number]> = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      bottom.push([cx + Math.cos(a) * rBottom, cz + Math.sin(a) * rBottom]);
      top.push([cx + Math.cos(a) * rTop, cz + Math.sin(a) * rTop]);
    }
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      const a = bottom[i];
      const b = bottom[j];
      const c = top[j];
      const d = top[i];
      // Winding gives an outward normal for a viewer outside the cylinder.
      this.quad(a[0], yBase, a[1], d[0], yBase + h, d[1], c[0], yBase + h, c[1], b[0], yBase, b[1], color);
    }
    if (cap && rTop > 0.001) {
      const rgbTop = shade(color, 1.06);
      for (let i = 1; i < segs - 1; i++) {
        this.tri(
          cx,
          yBase + h,
          cz,
          top[i][0],
          yBase + h,
          top[i][1],
          top[i + 1][0],
          yBase + h,
          top[i + 1][1],
          rgbTop,
        );
      }
    }
  }

  /** Cone-like roof built from a tapered cylinder. */
  cone(cx: number, yBase: number, cz: number, radius: number, height: number, color: string, segments = 8): void {
    this.cylinder(cx, yBase, cz, radius, 0.02, height, segments, color, false);
  }

  tri(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    color: string | [number, number, number],
  ): void {
    const c = typeof color === 'string' ? rgb(color) : color;
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const base = this.pos.length / 3;
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    for (let i = 0; i < 3; i++) {
      this.nor.push(nx, ny, nz);
      this.col.push(c[0], c[1], c[2]);
      this.uv.push(0, 0);
    }
    this.idx.push(base, base + 1, base + 2);
  }

  /** Sphere approximated by latitude rings (low poly, used for foliage and water tanks). */
  sphere(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    rings: number,
    segs: number,
    color: string,
    squashY = 1,
  ): void {
    const c = rgb(color);
    const point = (lat: number, lon: number): [number, number, number] => [
      cx + Math.cos(lat) * Math.cos(lon) * radius,
      cy + Math.sin(lat) * radius * squashY,
      cz + Math.cos(lat) * Math.sin(lon) * radius,
    ];
    for (let r = 0; r < rings; r++) {
      const lat0 = -Math.PI / 2 + (r / rings) * Math.PI;
      const lat1 = -Math.PI / 2 + ((r + 1) / rings) * Math.PI;
      for (let s = 0; s < segs; s++) {
        const lon0 = (s / segs) * Math.PI * 2;
        const lon1 = ((s + 1) / segs) * Math.PI * 2;
        const a = point(lat0, lon0);
        const b = point(lat0, lon1);
        const d = point(lat1, lon0);
        const e = point(lat1, lon1);
        // Outward winding.
        this.tri(a[0], a[1], a[2], d[0], d[1], d[2], e[0], e[1], e[2], c);
        this.tri(a[0], a[1], a[2], e[0], e[1], e[2], b[0], b[1], b[2], c);
      }
    }
  }

  /** Adds a signboard panel from the atlas. The face points toward `facing`. */
  sign(x: number, y: number, s: number, width: number, height: number, facing: number, label: string | number): void {
    const uv = signUv(label);
    const nx = Math.sin(facing);
    const nz = -Math.cos(facing);
    // Viewer's left-to-right direction when looking at the sign face.
    const rx = -Math.cos(facing);
    const rz = -Math.sin(facing);
    const z = -s;
    const hw = width / 2;
    const hh = height / 2;
    const ax = x - rx * hw;
    const az = z - rz * hw;
    const bx = x + rx * hw;
    const bz = z + rz * hw;
    this.texturedQuad(
      ax,
      y - hh,
      az,
      bx,
      y - hh,
      bz,
      bx,
      y + hh,
      bz,
      ax,
      y + hh,
      az,
      uv.u0,
      uv.v0,
      uv.u1,
      uv.v1,
    );
    void nx;
    void nz;
  }

  /** Adds a textured quad with explicit UVs (used for the clock faces). */
  texQuad(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    dx: number,
    dy: number,
    dz: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
  ): void {
    this.texturedQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, u0, v0, u1, v1);
  }

  /** Adds a ribbon strip between two points with left/right lateral offsets. */
  ribbonQuad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    color: string | [number, number, number],
    u0 = 0,
    v0 = 0,
    u1 = 1,
    v1 = 1,
    textured = false,
  ): void {
    if (textured) {
      this.texturedQuad(
        p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], u0, v0, u1, v1,
      );
    } else {
      this.quad(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], color);
    }
  }

  toGeometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geometry.setIndex(this.idx);
    if (this.uv.some((v) => v !== 0)) {
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    }
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return geometry;
  }

  /** Builds the textured geometry used by the sign material. */
  toSignGeometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setIndex(this.idx);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return geometry;
  }
}

/** Small helper: render position of a world point. */
export function renderZ(s: number): number {
  return -s;
}

/** Distance point-to-road-segment helper used by chunk builders to keep trees off roads. */
export function distancePointToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-9) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
