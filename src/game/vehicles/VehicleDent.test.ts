/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseGltfModel } from '../assets/GltfModel';
import { BALANCE, SIM } from '../config/balance';
import { EventBus, type GameplayEvents } from '../core/EventBus';
import { Rng } from '../core/Rng';
import { CollisionSystem, type CollisionPolice } from '../systems/CollisionSystem';
import type { PoliceContactView } from '../systems/PoliceSystem';
import { PlayerVehicle } from './PlayerVehicle';
import { PlayerConceptVisual } from './PlayerConceptVisual';
import { PoliceModelResource, createPoliceInterceptorVisual } from './PoliceInterceptorVisual';
import {
  VehicleDent,
  dentImpactFromLocalOutward,
  dentImpactFromOutward,
  dentMetrics,
  trackToLocal,
} from './VehicleDent';

const PLAYER_GLB = resolve(process.cwd(), 'public/assets/models/player_pursuit_gt.glb');
const POLICE_GLB = resolve(process.cwd(), 'public/assets/models/police_interceptor.glb');
const PLAYER_HALF_W = BALANCE.player.width / 2;
const PLAYER_HALF_L = BALANCE.player.length / 2;
const POLICE_HALF_W = BALANCE.police.width / 2;
const POLICE_HALF_L = BALANCE.police.length / 2;

function bufferOf(path: string): ArrayBuffer {
  const buf = readFileSync(path);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

async function loadPlayerModel(): Promise<THREE.Group> {
  return parseGltfModel(bufferOf(PLAYER_GLB));
}

async function loadPoliceModel(): Promise<THREE.Group> {
  return parseGltfModel(bufferOf(POLICE_GLB));
}

function positionsOf(mesh: THREE.Mesh): Float32Array {
  const attr = mesh.geometry.getAttribute('position');
  return new Float32Array(attr.array as Float32Array);
}

interface Displacement {
  max: number;
  index: number;
  moved: number;
  centroid: { x: number; y: number; z: number };
  point: { x: number; y: number; z: number };
}

function displacement(geometry: THREE.BufferGeometry, original: Float32Array): Displacement {
  const current = geometry.getAttribute('position').array as Float32Array;
  let max = 0;
  let index = -1;
  let moved = 0;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < current.length; i += 3) {
    const dx = current[i] - original[i];
    const dy = current[i + 1] - original[i + 1];
    const dz = current[i + 2] - original[i + 2];
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-5) {
      moved++;
      sx += current[i];
      sy += current[i + 1];
      sz += current[i + 2];
    }
    if (len > max) {
      max = len;
      index = i / 3;
    }
  }
  return {
    max,
    index,
    moved,
    centroid: { x: moved ? sx / moved : 0, y: moved ? sy / moved : 0, z: moved ? sz / moved : 0 },
    point:
      index >= 0
        ? { x: current[index * 3], y: current[index * 3 + 1], z: current[index * 3 + 2] }
        : { x: 0, y: 0, z: 0 },
  };
}

function arraysEqual(a: Float32Array, b: Float32Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

let playerPaintGeometry: THREE.BufferGeometry;
let policeBodyGeometry: THREE.BufferGeometry;

beforeAll(async () => {
  const player = await loadPlayerModel();
  const police = await loadPoliceModel();
  const paint = player.getObjectByName('Body_paint') as THREE.Mesh;
  const body = police.getObjectByName('Body') as THREE.Mesh;
  playerPaintGeometry = paint.geometry;
  policeBodyGeometry = body.geometry;
}, 30000);

function freshPlayerDent(): { dent: VehicleDent; original: Float32Array } {
  const dent = new VehicleDent(playerPaintGeometry);
  return { dent, original: positionsOf({ geometry: playerPaintGeometry } as THREE.Mesh) };
}

describe('Phase 2.2 visible vehicle collision dents', () => {
  it('1. a qualifying collision creates a dent in the real player body geometry', async () => {
    const model = await loadPlayerModel();
    const source = (model.getObjectByName('Body_paint') as THREE.Mesh).geometry;
    const sourceBefore = new Float32Array(source.getAttribute('position').array as Float32Array);
    const visual = new PlayerConceptVisual(model);
    const paint = visual.root.getObjectByName('Body_paint') as THREE.Mesh;
    const before = positionsOf(paint);
    const impact = dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.75);
    expect(impact).not.toBeNull();
    expect(visual.applyDent(impact!)).toBe(true);
    const d = displacement(paint.geometry, before);
    expect(d.moved).toBeGreaterThan(100);
    expect(d.max).toBeGreaterThan(0.04);
    expect(d.max).toBeLessThan(BALANCE.dent.maxDepth + 0.01);
    expect(paint.geometry.boundingBox).not.toBeNull();
    // The source GLB geometry used to build the visual is unchanged.
    expect(arraysEqual(sourceBefore, source.getAttribute('position').array as Float32Array)).toBe(
      true,
    );
    visual.dispose();
  });

  it('2. the dent is located around the actual impact point', () => {
    const { dent, original } = freshPlayerDent();
    const impact = dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.8);
    dent.applyDent({ ...impact!, z: -0.6 });
    const d = displacement(dent.geometry, original);
    // The largest displacement sits on the right side near z = -0.6 and body height.
    expect(d.point.x).toBeGreaterThan(0.75);
    expect(Math.abs(d.point.z + 0.6)).toBeLessThan(0.45);
    expect(d.point.y).toBeGreaterThan(0.3);
    expect(d.point.y).toBeLessThan(0.95);
    // Every moved vertex is within the dent radius of the contact point.
    const radius = dentMetrics(0.8)!.radius;
    const current = dent.geometry.getAttribute('position').array as Float32Array;
    for (let i = 0; i < current.length; i += 3) {
      if (
        Math.abs(current[i] - original[i]) < 1e-5 &&
        Math.abs(current[i + 1] - original[i + 1]) < 1e-5 &&
        Math.abs(current[i + 2] - original[i + 2]) < 1e-5
      ) {
        continue;
      }
      const dist = Math.hypot(current[i] - impact!.x, current[i + 1] - 0.58, current[i + 2] + 0.6);
      expect(dist).toBeLessThanOrEqual(radius + 1e-3);
    }
    dent.dispose();
  });

  it('3. higher collision intensity creates greater deformation', () => {
    const weak = freshPlayerDent();
    const medium = freshPlayerDent();
    const strong = freshPlayerDent();
    const make = (strength: number) =>
      dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, strength)!;
    weak.dent.applyDent(make(0.3));
    medium.dent.applyDent(make(0.6));
    strong.dent.applyDent(make(1));
    const dw = displacement(weak.dent.geometry, weak.original);
    const dm = displacement(medium.dent.geometry, medium.original);
    const ds = displacement(strong.dent.geometry, strong.original);
    expect(dm.max).toBeGreaterThan(dw.max * 1.5);
    expect(ds.max).toBeGreaterThan(dm.max * 1.3);
    expect(ds.moved).toBeGreaterThan(dm.moved);
    expect(dm.moved).toBeGreaterThan(dw.moved);
    expect(dentMetrics(0.3)!.radius).toBeLessThan(dentMetrics(0.6)!.radius);
    expect(dentMetrics(0.6)!.radius).toBeLessThan(dentMetrics(1)!.radius);
    expect(dentMetrics(0.3)!.depth).toBeLessThan(dentMetrics(0.6)!.depth);
    expect(dentMetrics(0.6)!.depth).toBeLessThan(dentMetrics(1)!.depth);
    weak.dent.dispose();
    medium.dent.dispose();
    strong.dent.dispose();
  });

  it('4. different impact directions dent the matching side, front and rear', () => {
    const cases: Array<{
      name: string;
      impact: ReturnType<typeof dentImpactFromOutward>;
      check: (p: { x: number; y: number; z: number }) => boolean;
    }> = [
      {
        name: 'left side',
        impact: dentImpactFromLocalOutward(-1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.9),
        check: (p) => p.x < -0.75 && Math.abs(p.z) < 0.6,
      },
      {
        name: 'right side',
        impact: dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.9),
        check: (p) => p.x > 0.75 && Math.abs(p.z) < 0.6,
      },
      {
        name: 'front',
        impact: dentImpactFromOutward(0, 1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.9),
        check: (p) => p.z < -1.5 && Math.abs(p.x) < 0.6,
      },
      {
        name: 'rear',
        impact: dentImpactFromOutward(0, -1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.9),
        check: (p) => p.z > 1.4 && Math.abs(p.x) < 0.6,
      },
    ];
    for (const c of cases) {
      expect(c.impact, c.name).not.toBeNull();
      const { dent, original } = freshPlayerDent();
      expect(dent.applyDent(c.impact!), c.name).not.toBeNull();
      const d = displacement(dent.geometry, original);
      expect(d.moved, c.name).toBeGreaterThan(50);
      expect(c.check(d.point), `${c.name} moved to ${JSON.stringify(d.point)}`).toBe(true);
      dent.dispose();
    }
    // Heading rotation: with heading +90 deg, an outward track +s hit is the car's left side.
    const rotated = dentImpactFromOutward(
      0,
      1,
      Math.PI / 2,
      PLAYER_HALF_W,
      PLAYER_HALF_L,
      0.58,
      0.9,
    )!;
    expect(rotated.x).toBeLessThan(-PLAYER_HALF_W * 0.8);
    expect(Math.abs(rotated.z)).toBeLessThan(0.2);
    const local = trackToLocal(0, 1, Math.PI / 2);
    expect(local.x).toBeCloseTo(-1, 5);
    expect(local.z).toBeCloseTo(0, 5);
  });

  it('5. multiple impacts accumulate and keep earlier dents', () => {
    const { dent, original } = freshPlayerDent();
    const first = dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.8)!;
    const second = dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.8)!;
    dent.applyDent({ ...first, z: -0.9 });
    const firstSample = dent.geometry.getAttribute('position').array as Float32Array;
    const firstD = displacement(dent.geometry, original);
    const sampleIndex = firstD.index;
    const firstOffset = firstSample[sampleIndex * 3] - original[sampleIndex * 3];
    expect(firstOffset).toBeLessThan(-0.04);

    dent.applyDent({ ...second, z: 0.9 });
    expect(dent.impactCount).toBe(2);
    const after = dent.geometry.getAttribute('position').array as Float32Array;
    const d = displacement(dent.geometry, original);
    // Both regions are deformed, and the first dent did not vanish.
    expect(d.moved).toBeGreaterThan(firstD.moved * 1.5);
    const oldOffset = after[sampleIndex * 3] - original[sampleIndex * 3];
    expect(oldOffset).toBeLessThan(-0.035);
    // A third hit at the same spot deepens it further, up to the safety limit.
    const beforeThird = d.max;
    dent.applyDent({ ...first, z: -0.9 });
    const third = displacement(dent.geometry, original);
    expect(third.max).toBeGreaterThanOrEqual(beforeThird - 1e-4);
    expect(third.max).toBeLessThanOrEqual(BALANCE.dent.maxAccumulatedDepth + 1e-3);
    dent.dispose();
  });

  it('6. previous dents remain after another impact', () => {
    const { dent, original } = freshPlayerDent();
    const left = dentImpactFromLocalOutward(-1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.7)!;
    dent.applyDent({ ...left, z: 0.2 });
    const current = dent.geometry.getAttribute('position').array as Float32Array;
    // Pick one moved left-side vertex near z = 0.2.
    let probe = -1;
    for (let i = 0; i < current.length; i += 3) {
      if (
        current[i] < -0.8 &&
        Math.abs(current[i + 2] - 0.2) < 0.25 &&
        Math.abs(current[i] - original[i]) > 0.01
      ) {
        probe = i;
        break;
      }
    }
    expect(probe).toBeGreaterThanOrEqual(0);
    const beforeOffset = Math.hypot(
      current[probe] - original[probe],
      current[probe + 1] - original[probe + 1],
      current[probe + 2] - original[probe + 2],
    );
    const front = dentImpactFromOutward(0, 1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.6)!;
    dent.applyDent(front);
    const after = dent.geometry.getAttribute('position').array as Float32Array;
    const afterOffset = Math.hypot(
      after[probe] - original[probe],
      after[probe + 1] - original[probe + 1],
      after[probe + 2] - original[probe + 2],
    );
    expect(afterOffset).toBeCloseTo(beforeOffset, 5);
    dent.dispose();
  });

  it('7. a fresh run resets the body to the original undamaged geometry', async () => {
    const model = await loadPlayerModel();
    const visual = new PlayerConceptVisual(model);
    const paint = visual.root.getObjectByName('Body_paint') as THREE.Mesh;
    const originalPositions = positionsOf(paint);
    const originalNormals = new Float32Array(
      paint.geometry.getAttribute('normal').array as Float32Array,
    );
    visual.applyDent(dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.9)!);
    visual.applyDent(dentImpactFromOutward(0, 1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.8)!);
    expect(arraysEqual(positionsOf(paint), originalPositions)).toBe(false);
    visual.reset();
    expect(arraysEqual(positionsOf(paint), originalPositions)).toBe(true);
    expect(
      arraysEqual(
        new Float32Array(paint.geometry.getAttribute('normal').array as Float32Array),
        originalNormals,
      ),
    ).toBe(true);
    visual.dispose();
  });

  it('8. windows, lights, trim and wheels stay undeformed', async () => {
    const playerModel = await loadPlayerModel();
    const playerVisual = new PlayerConceptVisual(playerModel);
    const protectedNames = [
      'Body_glass',
      'Body_trim',
      'Body_chrome',
      'Body_headlight',
      'Body_brakelight',
      'Body_signallight',
      'Body_plate',
      'WheelFrontL_tire',
      'WheelFrontL_rim',
      'WheelRearR_tire',
    ];
    const snapshot = new Map<string, Float32Array>();
    for (const name of protectedNames) {
      const mesh = playerVisual.root.getObjectByName(name) as THREE.Mesh | undefined;
      expect(mesh, name).toBeDefined();
      snapshot.set(name, positionsOf(mesh!));
    }
    const paint = playerVisual.root.getObjectByName('Body_paint') as THREE.Mesh;
    const paintBefore = positionsOf(paint);
    // Strong side hit near the door/window and wheel area.
    playerVisual.applyDent(
      dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 1)!,
    );
    expect(displacement(paint.geometry, paintBefore).max).toBeGreaterThan(0.08);
    for (const name of protectedNames) {
      const mesh = playerVisual.root.getObjectByName(name) as THREE.Mesh;
      expect(arraysEqual(positionsOf(mesh), snapshot.get(name)!), name).toBe(true);
      expect(mesh.geometry).not.toBe(paint.geometry);
    }
    playerVisual.dispose();

    const policeModel = await loadPoliceModel();
    const resource = new PoliceModelResource(policeModel);
    const handle = createPoliceInterceptorVisual(resource);
    const policeProtected = [
      'Glass',
      'Metal',
      'Livery',
      'Headlights',
      'Taillights',
      'Indicators',
      'WheelFrontL',
      'WheelRearR',
    ];
    const policeSnapshot = new Map<string, Float32Array>();
    for (const name of policeProtected) {
      const mesh = handle.visual.root.getObjectByName(name) as THREE.Mesh | undefined;
      expect(mesh, name).toBeDefined();
      policeSnapshot.set(name, positionsOf(mesh!));
    }
    const body = handle.visual.root.getObjectByName('Body') as THREE.Mesh;
    const bodyBefore = positionsOf(body);
    expect(
      handle.applyDent!(dentImpactFromLocalOutward(1, 0, POLICE_HALF_W, POLICE_HALF_L, 0.62, 1)!),
    ).toBe(true);
    expect(displacement(body.geometry, bodyBefore).max).toBeGreaterThan(0.08);
    for (const name of policeProtected) {
      const mesh = handle.visual.root.getObjectByName(name) as THREE.Mesh;
      expect(arraysEqual(positionsOf(mesh), policeSnapshot.get(name)!), name).toBe(true);
      expect(mesh.geometry).not.toBe(body.geometry);
    }
    handle.dispose();
    resource.dispose();
  });

  it('9. shared GLB source geometry is never modified', async () => {
    const playerModel = await loadPlayerModel();
    const sourcePaint = (playerModel.getObjectByName('Body_paint') as THREE.Mesh).geometry;
    const paintBefore = new Float32Array(
      sourcePaint.getAttribute('position').array as Float32Array,
    );
    const sourcePaintNormals = new Float32Array(
      sourcePaint.getAttribute('normal').array as Float32Array,
    );
    const playerVisual = new PlayerConceptVisual(playerModel);
    const paint = playerVisual.root.getObjectByName('Body_paint') as THREE.Mesh;
    expect(paint.geometry).not.toBe(sourcePaint);
    playerVisual.applyDent(
      dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 1)!,
    );
    expect(
      arraysEqual(sourcePaint.getAttribute('position').array as Float32Array, paintBefore),
    ).toBe(true);
    expect(
      arraysEqual(sourcePaint.getAttribute('normal').array as Float32Array, sourcePaintNormals),
    ).toBe(true);
    playerVisual.reset();
    expect(
      arraysEqual(sourcePaint.getAttribute('position').array as Float32Array, paintBefore),
    ).toBe(true);
    playerVisual.dispose();

    const policeModel = await loadPoliceModel();
    const resource = new PoliceModelResource(policeModel);
    const sourceBody = resource.geometries.get('Body')!;
    const bodyBefore = new Float32Array(sourceBody.getAttribute('position').array as Float32Array);
    const handle = createPoliceInterceptorVisual(resource);
    const body = handle.visual.root.getObjectByName('Body') as THREE.Mesh;
    expect(body.geometry).not.toBe(sourceBody);
    handle.applyDent!(dentImpactFromOutward(1, 0, 0, POLICE_HALF_W, POLICE_HALF_L, 0.62, 1)!);
    expect(arraysEqual(sourceBody.getAttribute('position').array as Float32Array, bodyBefore)).toBe(
      true,
    );
    handle.dispose();
    resource.dispose();
  });

  it('10. different vehicle instances do not share damaged geometry', async () => {
    const policeModel = await loadPoliceModel();
    const resource = new PoliceModelResource(policeModel);
    const a = createPoliceInterceptorVisual(resource);
    const b = createPoliceInterceptorVisual(resource);
    const bodyA = a.visual.root.getObjectByName('Body') as THREE.Mesh;
    const bodyB = b.visual.root.getObjectByName('Body') as THREE.Mesh;
    expect(bodyA.geometry).not.toBe(bodyB.geometry);
    expect(bodyA.geometry).not.toBe(resource.geometries.get('Body'));
    const beforeB = positionsOf(bodyB);
    const beforeA = positionsOf(bodyA);
    const impact = dentImpactFromOutward(1, 0, 0, POLICE_HALF_W, POLICE_HALF_L, 0.62, 1)!;
    expect(a.applyDent!(impact)).toBe(true);
    expect(displacement(bodyA.geometry, beforeA).max).toBeGreaterThan(0.08);
    expect(arraysEqual(positionsOf(bodyB), beforeB)).toBe(true);
    expect(b.applyDent!(impact)).toBe(true);
    expect(displacement(bodyB.geometry, beforeB).max).toBeGreaterThan(0.08);
    // Reset of one unit does not touch the other.
    a.visual.reset();
    expect(arraysEqual(positionsOf(bodyA), beforeA)).toBe(true);
    expect(arraysEqual(positionsOf(bodyB), beforeB)).toBe(false);
    a.dispose();
    b.dispose();
    resource.dispose();

    // Two deformation wrappers on one source geometry are independent as well.
    const d1 = new VehicleDent(policeBodyGeometry);
    const d2 = new VehicleDent(policeBodyGeometry);
    const g1Before = new Float32Array(d1.positionArray);
    d1.applyDent(dentImpactFromLocalOutward(1, 0, POLICE_HALF_W, POLICE_HALF_L, 0.62, 1)!);
    expect(arraysEqual(d2.positionArray, g1Before)).toBe(true);
    d1.dispose();
    d2.dispose();
  });

  it('11. geometry stays valid and bounded after many repeated impacts', () => {
    const { dent, original } = freshPlayerDent();
    const sourceIndex = playerPaintGeometry.getIndex()!.array as Uint16Array | Uint32Array;
    const indexBefore = new Uint32Array(sourceIndex);
    const strength = [0.35, 0.6, 0.8, 1, 0.5, 0.9, 0.7, 1, 0.45, 0.85, 0.65, 1];
    for (let i = 0; i < strength.length; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const impact = dentImpactFromLocalOutward(
        side,
        0,
        PLAYER_HALF_W,
        PLAYER_HALF_L,
        0.58,
        strength[i],
      )!;
      dent.applyDent({ ...impact, z: -1.1 + (i % 4) * 0.7, y: 0.45 + (i % 3) * 0.15 });
    }
    expect(dent.impactCount).toBe(strength.length);
    const array = dent.geometry.getAttribute('position').array as Float32Array;
    expect(array.length).toBe(original.length);
    for (let i = 0; i < array.length; i++)
      expect(Number.isFinite(array[i]), `position ${i}`).toBe(true);
    // Every vertex offset stays within the configured accumulation limit.
    let maxOffset = 0;
    for (let i = 0; i < array.length; i += 3) {
      const ox = array[i] - original[i];
      const oy = array[i + 1] - original[i + 1];
      const oz = array[i + 2] - original[i + 2];
      maxOffset = Math.max(maxOffset, Math.hypot(ox, oy, oz));
    }
    expect(maxOffset).toBeLessThanOrEqual(BALANCE.dent.maxAccumulatedDepth + 1e-4);
    expect(maxOffset).toBeGreaterThan(0.05);
    // The index topology is unchanged and bounds are finite and not exploded.
    expect(
      arraysEqual(
        new Float32Array(dent.geometry.getIndex()!.array as Uint32Array),
        new Float32Array(indexBefore),
      ),
    ).toBe(true);
    const box = dent.geometry.boundingBox!;
    expect(Number.isFinite(box.min.x) && Number.isFinite(box.max.z)).toBe(true);
    expect(box.max.x - box.min.x).toBeLessThan(3);
    expect(box.max.z - box.min.z).toBeLessThan(5);
    // Normals stay finite.
    const normalsBefore = dent.geometry.getAttribute('normal').array as Float32Array;
    for (let i = 0; i < normalsBefore.length; i++)
      expect(Number.isFinite(normalsBefore[i])).toBe(true);
    dent.dispose();
  });

  it('12. invalid input or extreme values never produce NaN or infinite vertices', () => {
    const { dent, original } = freshPlayerDent();
    const bad = [
      { x: NaN, y: 0.5, z: 0, nx: 1, ny: 0, nz: 0, strength: 0.8 },
      { x: 0, y: 0.5, z: 0, nx: Infinity, ny: 0, nz: 0, strength: 0.8 },
      { x: 0, y: 0.5, z: 0, nx: 0, ny: 0, nz: 0, strength: 0.8 },
      { x: 0, y: 0.5, z: 0, nx: 1, ny: 0, nz: 0, strength: NaN },
    ];
    for (const impact of bad) {
      expect(dent.applyDent(impact)).toBeNull();
    }
    expect(arraysEqual(dent.positionArray, original)).toBe(true);
    // Extreme but finite strength is clamped to the normal dent profile.
    const impact = dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 1)!;
    dent.applyDent({ ...impact, strength: 100, x: 1e9 });
    dent.applyDent({ ...impact, strength: 100 });
    expect(dent.impactCount).toBe(1);
    for (let i = 0; i < dent.positionArray.length; i++) {
      expect(Number.isFinite(dent.positionArray[i])).toBe(true);
    }
    const d = displacement(dent.geometry, original);
    expect(d.max).toBeLessThanOrEqual(BALANCE.dent.maxDepth + 0.01);
    dent.dispose();
  });

  it('13. weak collisions make only a small dent, or none below the threshold', () => {
    const { dent, original } = freshPlayerDent();
    expect(dentMetrics(0.1)).toBeNull();
    const below = { x: PLAYER_HALF_W, y: 0.58, z: 0, nx: -1, ny: 0, nz: 0, strength: 0.12 };
    expect(dent.applyDent(below)).toBeNull();
    expect(arraysEqual(dent.positionArray, original)).toBe(true);
    const low = dentMetrics(0.25)!;
    const strong = dentMetrics(1)!;
    expect(low.depth).toBeLessThan(0.04);
    expect(low.radius).toBeLessThan(strong.radius * 0.65);
    const impact = dentImpactFromLocalOutward(1, 0, PLAYER_HALF_W, PLAYER_HALF_L, 0.58, 0.25)!;
    dent.applyDent(impact);
    const d = displacement(dent.geometry, original);
    expect(d.moved).toBeGreaterThan(0);
    expect(d.max).toBeGreaterThan(0.005);
    expect(d.max).toBeLessThan(0.04);
    dent.dispose();
  });

  it('14. collision contacts become matching local dents on both the player and police', () => {
    const bus = new EventBus();
    const dents: GameplayEvents['vehicleDent'][] = [];
    bus.on('vehicleDent', (event) => dents.push(event));
    const player = new PlayerVehicle();
    player.reset();
    player.body.reset(0, 0, 30);
    player.body.prevX = 0;
    player.body.prevS = 0;
    // Police sits to the right of the player, overlapping for a side contact.
    const view: PoliceContactView = {
      index: 0,
      active: true,
      collidable: true,
      state: 'attacking',
      x: 1.2,
      s: 0,
      prevX: 1.2,
      prevS: 0,
      halfW: POLICE_HALF_W,
      halfL: POLICE_HALF_L,
      speed: 30,
    };
    const fakePolice: CollisionPolice = {
      views: [view],
      damage: () => false,
      push: (_index, dx, ds = 0) => {
        view.x += dx;
        view.s += ds;
      },
      setSpeed: (_index, speed) => {
        view.speed = speed;
      },
      slow: (_index, factor) => {
        view.speed *= factor;
      },
      forceRecover: () => {},
      impact: () => {},
    };
    const collisions = new CollisionSystem(bus, new Rng(7), { views: [] }, fakePolice);
    player.body.lateralVelocity = 3;
    collisions.step(player, SIM.FIXED_DT);
    expect(dents.length).toBeGreaterThanOrEqual(2);
    const playerDent = dents.find((d) => d.target === 'player')!;
    const policeDent = dents.find((d) => d.target === 'police')!;
    expect(playerDent).toBeDefined();
    expect(policeDent).toBeDefined();
    // Player is on the left of the police: the dent sits on the player's right side and
    // points inward to the left; the police dent sits on its left side and points inward right.
    expect(playerDent.x).toBeGreaterThan(PLAYER_HALF_W * 0.8);
    expect(playerDent.nx).toBeLessThan(-0.8);
    expect(playerDent.ny).toBe(0);
    expect(Math.abs(playerDent.z)).toBeLessThan(0.3);
    expect(playerDent.y).toBe(BALANCE.dent.playerContactY);
    expect(policeDent.x).toBeLessThan(-POLICE_HALF_W * 0.8);
    expect(policeDent.nx).toBeGreaterThan(0.8);
    expect(policeDent.index).toBe(0);
    expect(policeDent.y).toBe(BALANCE.dent.policeContactY);
    expect(policeDent.strength).toBeGreaterThan(0);
    expect(Number.isFinite(playerDent.strength)).toBe(true);
  });
});
