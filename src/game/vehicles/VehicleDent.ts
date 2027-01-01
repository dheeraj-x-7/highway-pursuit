import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { clamp } from '../core/math';

/** Collision contact expressed on one vehicle body in model space (front = -Z). */
export interface DentImpact {
  /** Contact point on the body surface (m). */
  x: number;
  y: number;
  z: number;
  /** Unit direction pointing into the body at the contact (the dent pushes this way). */
  nx: number;
  ny: number;
  nz: number;
  /** Collision strength 0..1 (same value used by camera shake and sparks). */
  strength: number;
}

export interface DentMetrics {
  radius: number;
  depth: number;
}

/** A point on the deformed surface where a scratch or scuff decal can sit. */
export interface DentScar {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

export interface DentRecord extends DentImpact {
  radius: number;
  depth: number;
  movedVertices: number;
  scar: DentScar | null;
}

interface Topology {
  /** CSR offsets per vertex into `triangles`. */
  offsets: Int32Array;
  /** Triangle indices sharing each vertex. */
  triangles: Int32Array;
  triCount: number;
}

interface Surface {
  geometry: THREE.BufferGeometry;
  positions: THREE.BufferAttribute;
  normals: THREE.BufferAttribute | null;
  originalPositions: Float32Array;
  originalNormals: Float32Array | null;
  offsets: Float32Array;
  topology: Topology | null;
  accum: Float32Array;
  vertexStamp: Int32Array;
  triStamp: Int32Array;
  movedList: Int32Array;
  touchedVertices: Int32Array;
  stamp: number;
}

/**
 * Converts a track-plane direction (lateral x, forward s) into vehicle model space:
 * local +X is the car's right side and local +Z points to the rear (the front is -Z).
 */
export function trackToLocal(dx: number, ds: number, heading: number): { x: number; z: number } {
  const h = Number.isFinite(heading) ? heading : 0;
  const cos = Math.cos(h);
  const sin = Math.sin(h);
  return {
    x: dx * cos - ds * sin,
    z: -(dx * sin + ds * cos),
  };
}

/** Dent radius and depth for a collision strength, or null when the hit is too weak. */
export function dentMetrics(strength: number): DentMetrics | null {
  const d = BALANCE.dent;
  if (!Number.isFinite(strength) || strength < d.minStrength) return null;
  const t = clamp((strength - d.minStrength) / (1 - d.minStrength), 0, 1);
  return {
    radius: d.minRadius + (d.maxRadius - d.minRadius) * Math.pow(t, 0.85),
    depth: d.minDepth + (d.maxDepth - d.minDepth) * Math.pow(t, 1.15),
  };
}

/** Builds a dent from an outward local direction (car center -> contact side). */
export function dentImpactFromLocalOutward(
  outwardX: number,
  outwardZ: number,
  halfW: number,
  halfL: number,
  contactY: number,
  strength: number,
): DentImpact | null {
  if (!dentMetrics(strength)) return null;
  const len = Math.hypot(outwardX, outwardZ);
  if (!Number.isFinite(len) || len < 1e-5) return null;
  const ox = outwardX / len;
  const oz = outwardZ / len;
  const denom = Math.abs(ox) / Math.max(halfW, 1e-3) + Math.abs(oz) / Math.max(halfL, 1e-3);
  if (!Number.isFinite(denom) || denom <= 0) return null;
  const t = 1 / denom;
  return {
    x: ox * t,
    y: Number.isFinite(contactY) ? contactY : 0.58,
    z: oz * t,
    nx: -ox,
    ny: 0,
    nz: -oz,
    strength,
  };
}

/**
 * Builds a dent on a vehicle from the outward track-plane direction toward the other car.
 * `heading` is the vehicle heading (player heading; police use 0).
 */
export function dentImpactFromOutward(
  outwardTrackX: number,
  outwardTrackS: number,
  heading: number,
  halfW: number,
  halfL: number,
  contactY: number,
  strength: number,
): DentImpact | null {
  const local = trackToLocal(outwardTrackX, outwardTrackS, heading);
  return dentImpactFromLocalOutward(local.x, local.z, halfW, halfL, contactY, strength);
}

/**
 * One vehicle's deformation state. Source geometries are never changed: they are cloned
 * per instance, and the original positions/normals are kept so a new run can restore the
 * undamaged body exactly. The main body shell is the primary surface; optional body
 * surfaces in the same local space (police door livery panels) deform with the same dent.
 * Deformation runs only when a qualifying collision is applied, never in the frame loop.
 *
 * Per-impact work is limited to the dent region: vertex normals are recomputed only for the
 * triangles touching moved vertices, and bounds are inflated once at construction so they
 * never need a full-mesh rebuild on a hit.
 */
export class VehicleDent {
  private readonly surfaces: Surface[] = [];
  private readonly primary: Surface;
  private readonly records: DentRecord[] = [];
  private disposed = false;

  constructor(source: THREE.BufferGeometry) {
    this.primary = this.makeSurface(source);
    this.surfaces.push(this.primary);
  }

  get geometry(): THREE.BufferGeometry {
    return this.primary.geometry;
  }

  get impactCount(): number {
    return this.records.length;
  }

  get impacts(): readonly DentRecord[] {
    return this.records;
  }

  get positionCount(): number {
    return this.primary.positions.count;
  }

  /** Primary body vertex positions (live array for tests and diagnostics). */
  get positionArray(): Float32Array {
    return this.primary.positions.array as Float32Array;
  }

  /** Primary body original local positions (read-only use). */
  get originalPositions(): Float32Array {
    return this.primary.originalPositions;
  }

  /** Primary body vertex normals (live array for tests and diagnostics). */
  get normalArray(): Float32Array | null {
    const normal = this.primary.geometry.getAttribute('normal');
    return normal && normal.array instanceof Float32Array ? normal.array : null;
  }

  /**
   * Adds an additional body surface in the same model space. It receives every dent and
   * reset together with the primary shell. Returns the cloned geometry to render.
   */
  addSurface(source: THREE.BufferGeometry): THREE.BufferGeometry {
    if (this.disposed) throw new Error('VehicleDent is disposed');
    const surface = this.makeSurface(source);
    this.surfaces.push(surface);
    return surface.geometry;
  }

  /**
   * Applies one localized dent. Returns the recorded impact, or null when the hit is below
   * the minimum strength, has invalid input, or touches no vertices.
   */
  applyDent(impact: DentImpact): DentRecord | null {
    if (this.disposed) return null;
    if (
      !Number.isFinite(impact.x) ||
      !Number.isFinite(impact.y) ||
      !Number.isFinite(impact.z) ||
      !Number.isFinite(impact.nx) ||
      !Number.isFinite(impact.ny) ||
      !Number.isFinite(impact.nz) ||
      !Number.isFinite(impact.strength)
    ) {
      return null;
    }
    const metrics = dentMetrics(impact.strength);
    if (!metrics) return null;
    const dirLen = Math.hypot(impact.nx, impact.ny, impact.nz);
    if (!Number.isFinite(dirLen) || dirLen < 1e-5) return null;
    const nx = impact.nx / dirLen;
    const ny = impact.ny / dirLen;
    const nz = impact.nz / dirLen;

    const d = BALANCE.dent;
    const radius = metrics.radius;
    const depth = metrics.depth;
    const invRadiusSq = 1 / (radius * radius);
    const invVertical = 1 / d.verticalScale;
    const maxOffset = d.maxAccumulatedDepth;
    let moved = 0;
    let bestSurface: Surface = this.primary;
    let bestIndex = -1;
    let bestDisp = 0;

    for (const surface of this.surfaces) {
      const array = surface.positions.array as Float32Array;
      const original = surface.originalPositions;
      const offsets = surface.offsets;
      const count = surface.positions.count;
      let surfaceMoved = 0;
      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        const dx = array[idx]! - impact.x;
        const dy = (array[idx + 1]! - impact.y) * invVertical;
        const dz = array[idx + 2]! - impact.z;
        const q2 = (dx * dx + dy * dy + dz * dz) * invRadiusSq;
        if (q2 >= 1) continue;
        const oneMinus = 1 - q2;
        const core = oneMinus * oneMinus;
        const rimDelta = (Math.sqrt(q2) - d.rimCenter) / d.rimWidth;
        const rim = d.rimStrength * Math.exp(-rimDelta * rimDelta) * oneMinus;
        const disp = depth * (core - rim);
        if (!Number.isFinite(disp) || Math.abs(disp) < 1e-6) continue;

        let ox = offsets[idx]! + nx * disp;
        let oy = offsets[idx + 1]! + ny * disp;
        let oz = offsets[idx + 2]! + nz * disp;
        const offsetLen = Math.hypot(ox, oy, oz);
        if (!Number.isFinite(offsetLen)) continue;
        if (offsetLen > maxOffset) {
          const scale = maxOffset / offsetLen;
          ox *= scale;
          oy *= scale;
          oz *= scale;
        }
        offsets[idx] = ox;
        offsets[idx + 1] = oy;
        offsets[idx + 2] = oz;
        array[idx] = original[idx]! + ox;
        array[idx + 1] = original[idx + 1]! + oy;
        array[idx + 2] = original[idx + 2]! + oz;
        surface.movedList[surfaceMoved++] = i;
        if (Math.abs(disp) > bestDisp) {
          bestDisp = Math.abs(disp);
          bestSurface = surface;
          bestIndex = i;
        }
      }
      if (surfaceMoved > 0) {
        moved += surfaceMoved;
        surface.positions.needsUpdate = true;
        this.updateNormals(surface, surfaceMoved);
      }
    }

    if (moved === 0) return null;

    let scar: DentScar | null = null;
    if (bestIndex >= 0) {
      const idx = bestIndex * 3;
      const array = bestSurface.positions.array as Float32Array;
      let sx = 0;
      let sy = 1;
      let sz = 0;
      if (bestSurface.normals) {
        const na = bestSurface.normals.array as Float32Array;
        const nl = Math.hypot(na[idx]!, na[idx + 1]!, na[idx + 2]!);
        if (Number.isFinite(nl) && nl > 1e-5) {
          sx = na[idx]! / nl;
          sy = na[idx + 1]! / nl;
          sz = na[idx + 2]! / nl;
        }
      }
      if (sx * sx + sy * sy + sz * sz < 0.5) {
        sx = -nx;
        sy = -ny;
        sz = -nz;
      }
      scar = {
        x: array[idx]!,
        y: array[idx + 1]!,
        z: array[idx + 2]!,
        nx: sx,
        ny: sy,
        nz: sz,
      };
    }

    const record: DentRecord = {
      x: impact.x,
      y: impact.y,
      z: impact.z,
      nx,
      ny,
      nz,
      strength: impact.strength,
      radius,
      depth,
      movedVertices: moved,
      scar,
    };
    this.records.push(record);
    return record;
  }

  /** Restores every surface to the original undamaged geometry (fresh run). */
  reset(): void {
    if (this.disposed) return;
    for (const surface of this.surfaces) {
      const array = surface.positions.array as Float32Array;
      array.set(surface.originalPositions);
      surface.offsets.fill(0);
      surface.positions.needsUpdate = true;
      if (surface.normals && surface.originalNormals) {
        (surface.normals.array as Float32Array).set(surface.originalNormals);
        surface.normals.needsUpdate = true;
      } else {
        surface.geometry.computeVertexNormals();
        surface.normals = surface.geometry.getAttribute('normal') as THREE.BufferAttribute | null;
      }
    }
    this.records.length = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.records.length = 0;
    for (const surface of this.surfaces) surface.geometry.dispose();
  }

  private makeSurface(source: THREE.BufferGeometry): Surface {
    const clone = source.clone();
    const position = clone.getAttribute('position');
    if (!position) {
      clone.dispose();
      throw new Error('VehicleDent needs a geometry with a position attribute');
    }
    const positions = position as THREE.BufferAttribute;
    const positionsArray = positions.array;
    if (!(positionsArray instanceof Float32Array)) {
      clone.dispose();
      throw new Error('VehicleDent needs Float32 vertex positions');
    }
    const count = positions.count;
    const originalPositions = new Float32Array(positionsArray);
    const offsets = new Float32Array(positionsArray.length);
    const normal = clone.getAttribute('normal');
    const normals = normal ? (normal as THREE.BufferAttribute) : null;
    const originalNormals =
      normal && normal.array instanceof Float32Array ? new Float32Array(normal.array) : null;
    clone.computeBoundingBox();
    clone.computeBoundingSphere();
    // A dent only moves vertices inward or slightly up at the rim, so inflated bounds stay
    // valid through any number of hits and no per-impact bounds rebuild is needed.
    const margin = BALANCE.dent.maxAccumulatedDepth + 0.03;
    if (clone.boundingBox) {
      clone.boundingBox.min.addScalar(-margin);
      clone.boundingBox.max.addScalar(margin);
    }
    if (clone.boundingSphere) clone.boundingSphere.radius += margin;
    const topology = buildTopology(clone, count);
    const triCount = topology ? topology.triCount : 0;
    return {
      geometry: clone,
      positions,
      normals,
      originalPositions,
      originalNormals,
      offsets,
      topology,
      accum: topology ? new Float32Array(count * 3) : new Float32Array(0),
      vertexStamp: topology ? new Int32Array(count) : new Int32Array(0),
      triStamp: topology ? new Int32Array(triCount) : new Int32Array(0),
      movedList: new Int32Array(count),
      touchedVertices: topology ? new Int32Array(count) : new Int32Array(0),
      stamp: 0,
    };
  }

  /**
   * Recomputes normals only for the triangles touching moved vertices and for the vertices
   * those triangles share. Falls back to Three's full normal rebuild for non-indexed meshes.
   */
  private updateNormals(surface: Surface, movedCount: number): void {
    const topology = surface.topology;
    if (!topology || !surface.normals) {
      surface.geometry.computeVertexNormals();
      surface.normals = surface.geometry.getAttribute('normal') as THREE.BufferAttribute | null;
      if (surface.normals) surface.normals.needsUpdate = true;
      return;
    }
    const index = surface.geometry.getIndex();
    if (!index || !(surface.normals.array instanceof Float32Array)) {
      surface.geometry.computeVertexNormals();
      surface.normals = surface.geometry.getAttribute('normal') as THREE.BufferAttribute | null;
      return;
    }
    const indices = index.array;
    const array = surface.positions.array as Float32Array;
    const normals = surface.normals.array as Float32Array;
    const accum = surface.accum;
    const vertexStamp = surface.vertexStamp;
    const triStamp = surface.triStamp;
    const movedList = surface.movedList;
    const touched = surface.touchedVertices;
    const offsets = topology.offsets;
    const triangles = topology.triangles;
    // New stamp per impact; avoids clearing the full stamp arrays.
    let stamp = surface.stamp + 1;
    if (stamp > 2_000_000_000) {
      vertexStamp.fill(0);
      triStamp.fill(0);
      stamp = 1;
    }
    surface.stamp = stamp;
    let touchedCount = 0;

    for (let m = 0; m < movedCount; m++) {
      const vertex = movedList[m]!;
      const start = offsets[vertex]!;
      const end = offsets[vertex + 1]!;
      for (let a = start; a < end; a++) {
        const tri = triangles[a]!;
        if (triStamp[tri] === stamp) continue;
        triStamp[tri] = stamp;
        const t = tri * 3;
        const v0 = indices[t]!;
        const v1 = indices[t + 1]!;
        const v2 = indices[t + 2]!;
        const b0 = v0 * 3;
        const b1 = v1 * 3;
        const b2 = v2 * 3;
        const cbx = array[b2]! - array[b1]!;
        const cby = array[b2 + 1]! - array[b1 + 1]!;
        const cbz = array[b2 + 2]! - array[b1 + 2]!;
        const abx = array[b0]! - array[b1]!;
        const aby = array[b0 + 1]! - array[b1 + 1]!;
        const abz = array[b0 + 2]! - array[b1 + 2]!;
        // Same order as BufferGeometry.computeVertexNormals: (C - B) x (A - B).
        const nx = cby * abz - cbz * aby;
        const ny = cbz * abx - cbx * abz;
        const nz = cbx * aby - cby * abx;
        for (let k = 0; k < 3; k++) {
          const vi = k === 0 ? v0 : k === 1 ? v1 : v2;
          const j = vi * 3;
          if (vertexStamp[vi] !== stamp) {
            vertexStamp[vi] = stamp;
            accum[j] = nx;
            accum[j + 1] = ny;
            accum[j + 2] = nz;
            touched[touchedCount++] = vi;
          } else {
            accum[j]! += nx;
            accum[j + 1]! += ny;
            accum[j + 2]! += nz;
          }
        }
      }
    }

    for (let t = 0; t < touchedCount; t++) {
      const vi = touched[t]!;
      const j = vi * 3;
      const x = accum[j]!;
      const y = accum[j + 1]!;
      const z = accum[j + 2]!;
      const len = Math.hypot(x, y, z);
      if (len > 1e-8) {
        normals[j] = x / len;
        normals[j + 1] = y / len;
        normals[j + 2] = z / len;
      }
    }
    surface.normals.needsUpdate = true;
  }
}

function buildTopology(geometry: THREE.BufferGeometry, vertexCount: number): Topology | null {
  const index = geometry.getIndex();
  if (!index || index.count < 3) return null;
  const triCount = Math.floor(index.count / 3);
  const indices = index.array;
  const offsets = new Int32Array(vertexCount + 1);
  for (let t = 0; t < triCount; t++) {
    const base = t * 3;
    const v0 = indices[base]!;
    const v1 = indices[base + 1]!;
    const v2 = indices[base + 2]!;
    if (v0 >= vertexCount || v1 >= vertexCount || v2 >= vertexCount) return null;
    offsets[v0 + 1]!++;
    offsets[v1 + 1]!++;
    offsets[v2 + 1]!++;
  }
  for (let i = 1; i <= vertexCount; i++) offsets[i]! += offsets[i - 1]!;
  const triangles = new Int32Array(triCount * 3);
  const cursor = new Int32Array(offsets.subarray(0, vertexCount));
  for (let t = 0; t < triCount; t++) {
    const base = t * 3;
    const v0 = indices[base]!;
    const v1 = indices[base + 1]!;
    const v2 = indices[base + 2]!;
    triangles[cursor[v0]!++] = t;
    triangles[cursor[v1]!++] = t;
    triangles[cursor[v2]!++] = t;
  }
  return { offsets, triangles, triCount };
}
