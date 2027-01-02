import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../core/Rng';
import type { RoadEdge, RoadNetwork } from './roadGraph';
import { lateralRangeForEdge, SIKAR_LANDMARKS, WIND_TURBINES, type Landmark } from './sikarMap';
import { terrainHeightAt, terrainNoise, terrainRockiness } from './sikarTerrain';
import { WorldMeshBuilder, rgb } from './sikarWorldGeometry';
import type { WorldMaterials } from './sikarWorldMaterials';
import { createRoutePoint } from './roadGraph';

export const WORLD_BOUNDS = {
  minX: -1450,
  maxX: 1450,
  minS: -2350,
  maxS: 1900,
};

export interface StaticWorld {
  group: THREE.Group;
  rotors: Array<{ mesh: THREE.Mesh; speed: number; phase: number }>;
  triangles: number;
  dispose(): void;
}

interface Frame {
  x: number;
  s: number;
  facing: number;
  rotY: number;
  at(right: number, fwd: number): { x: number; s: number };
}

function frame(x: number, s: number, facing: number): Frame {
  const fx = Math.sin(facing);
  const fs = Math.cos(facing);
  const rx = Math.cos(facing);
  const rs = -Math.sin(facing);
  return {
    x,
    s,
    facing,
    rotY: -facing,
    at(right: number, fwd: number) {
      return { x: x + rx * right + fx * fwd, s: s + rs * right + fs * fwd };
    },
  };
}

/** Adds an oriented box at a local (right, forward) offset from a frame. */
function boxAt(
  b: WorldMeshBuilder,
  fr: Frame,
  right: number,
  yBase: number,
  fwd: number,
  w: number,
  h: number,
  d: number,
  color: string,
  topColor?: string,
): void {
  const p = fr.at(right, fwd);
  b.box(p.x, yBase, -p.s, w, h, d, color, fr.rotY, topColor);
}

function signAt(
  b: WorldMeshBuilder,
  fr: Frame,
  right: number,
  y: number,
  fwd: number,
  width: number,
  height: number,
  label: string,
  facingOverride?: number,
): void {
  const p = fr.at(right, fwd);
  b.sign(p.x, y, p.s, width, height, facingOverride ?? fr.facing, label);
}

function clockFace(b: WorldMeshBuilder, cx: number, y: number, cs: number, size: number, heading: number): void {
  const nx = Math.sin(heading);
  const ns = Math.cos(heading);
  const px = cx + nx * 0.05;
  const ps = cs + ns * 0.05;
  // Viewer's left-to-right direction when looking at the face.
  const rx = -Math.cos(heading);
  const rs = Math.sin(heading);
  const hw = size / 2;
  const hh = size / 2;
  const z = -ps;
  const ax = px - rx * hw;
  const as = ps - rs * hw;
  const bx = px + rx * hw;
  const bs = ps + rs * hw;
  b.texQuad(ax, y - hh, -as, bx, y - hh, -bs, bx, y + hh, -bs, ax, y + hh, -as, 0, 0, 1, 1);
  void z;
}

// ---------------------------------------------------------------------------------
// Terrain
// ---------------------------------------------------------------------------------

const TERRAIN_TINTS: Record<string, string> = {
  oldcity: '#dcc8a9',
  station: '#d9c8ac',
  piprali: '#dccbb0',
  nawalgarh: '#dbc9a8',
  fatehpur: '#dbc8a3',
  jaipur: '#dfcaa2',
  harsh: '#bda98f',
  jeen: '#d0bc98',
  village: '#d4c295',
  industrial: '#d2c7b4',
  outer: '#dbc69c',
};

function buildTerrain(network: RoadNetwork): THREE.BufferGeometry {
  const { minX, maxX, minS, maxS } = WORLD_BOUNDS;
  const stepX = 38;
  const stepS = 38;
  const nx = Math.ceil((maxX - minX) / stepX);
  const ns = Math.ceil((maxS - minS) / stepS);
  const cols = nx + 1;
  const rows = ns + 1;
  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];
  const scratchHit = network.nearest(0, 0, 0);
  const tintCache = new Map<string, [number, number, number]>();

  for (let r = 0; r < rows; r++) {
    const s = minS + r * stepS;
    for (let c = 0; c < cols; c++) {
      const x = minX + c * stepX;
      const i = r * cols + c;
      const natural = terrainHeightAt(x, s);
      const hit = network.nearest(x, s, natural, scratchHit);
      let h = natural;
      let region = 'outer';
      if (hit.found && hit.edge) {
        region = network.getNode(hit.edge.from)?.region ?? 'outer';
        const inner = hit.width / 2 + hit.edge.sidewalk + 1.0;
        const outer = inner + (hit.edge.cls === 'dirt' ? 2.5 : 8.5);
        if (hit.distance < outer) {
          let w = Math.min(1, Math.max(0, (outer - hit.distance) / (outer - inner)));
          w = w * w * (3 - 2 * w);
          h = natural * (1 - w) + (hit.y - 0.13) * w;
        }
      }
      positions[i * 3] = x;
      positions[i * 3 + 1] = h;
      positions[i * 3 + 2] = -s;
      uvs[i * 2] = x / 24;
      uvs[i * 2 + 1] = s / 24;

      let tint = tintCache.get(region);
      if (!tint) {
        tint = rgb(TERRAIN_TINTS[region] ?? TERRAIN_TINTS.outer);
        tintCache.set(region, tint);
      }
      const rocky = terrainRockiness(x, s);
      let cr = tint[0];
      let cg = tint[1];
      let cb = tint[2];
      if (rocky > 0.02) {
        const rockMix = Math.min(0.85, rocky * 1.15);
        const rock = terrainNoise(x * 1.7, s * 1.7) > 0.5 ? 0.56 : 0.43;
        cr = cr * (1 - rockMix) + rock * 1.02 * rockMix;
        cg = cg * (1 - rockMix) + rock * 0.94 * rockMix;
        cb = cb * (1 - rockMix) + rock * 0.86 * rockMix;
      }
      const brightness = 0.86 + terrainNoise(x, s) * 0.24;
      colors[i * 3] = cr * brightness;
      colors[i * 3 + 1] = cg * brightness;
      colors[i * 3 + 2] = cb * brightness;
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      // Rows go north (+s -> render -z), so this winding faces up.
      indices.push(a, b, e, a, e, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

// ---------------------------------------------------------------------------------
// Roads, markings, kerbs, flyover structures
// ---------------------------------------------------------------------------------

interface EndPoint {
  x: number;
  s: number;
  y: number;
  heading: number;
}

function pointAtCopy(network: RoadNetwork, edgeId: string, d: number): EndPoint {
  const p = network.pointAt(edgeId, d, createRoutePoint());
  return { x: p.x, s: p.s, y: p.y, heading: p.heading };
}

function stripQuad(
  builder: WorldMeshBuilder,
  p0: EndPoint,
  p1: EndPoint,
  lateral0: number,
  lateral1: number,
  width: number,
  yOff: number,
  color: string,
): void {
  const nx0 = Math.cos(p0.heading);
  const ns0 = -Math.sin(p0.heading);
  const nx1 = Math.cos(p1.heading);
  const ns1 = -Math.sin(p1.heading);
  const la = lateral0 - width / 2;
  const lb = lateral0 + width / 2;
  const lc = lateral1 + width / 2;
  const ld = lateral1 - width / 2;
  const a: [number, number, number] = [p0.x + nx0 * la, p0.y + yOff, -(p0.s + ns0 * la)];
  const b: [number, number, number] = [p0.x + nx0 * lb, p0.y + yOff, -(p0.s + ns0 * lb)];
  const c: [number, number, number] = [p1.x + nx1 * lc, p1.y + yOff, -(p1.s + ns1 * lc)];
  const d: [number, number, number] = [p1.x + nx1 * ld, p1.y + yOff, -(p1.s + ns1 * ld)];
  builder.ribbonQuad(a, b, c, d, color);
}

function addBrokenSurface(
  paint: WorldMeshBuilder,
  network: RoadNetwork,
  edge: RoadEdge,
  rng: Rng,
): void {
  const sampled = network.getSample(edge.id);
  if (!sampled) return;
  const half = edge.width / 2;
  for (let d = 5; d < sampled.length - 5; d += 5.5) {
    const p0 = pointAtCopy(network, edge.id, d);
    const p1 = pointAtCopy(network, edge.id, Math.min(sampled.length, d + 3.4));
    if (rng.chance(0.62)) {
      // Old asphalt repair patch, slightly raised and darker.
      const lat = rng.range(-(half - 1.4), half - 1.4);
      stripQuad(paint, p0, p1, lat, lat + rng.range(-0.2, 0.2), rng.range(1.4, 2.8), 0.008, rng.chance(0.5) ? '#3f3d3a' : '#4b4844');
    }
    if (rng.chance(0.38)) {
      // Pothole: small octagon-like dark disc, deliberately driveable (<= 1.3 m wide).
      const lat = rng.range(-(half - 0.9), half - 0.9);
      const c = pointAtCopy(network, edge.id, d + rng.range(0, 2));
      const nx = Math.cos(c.heading);
      const ns = -Math.sin(c.heading);
      const cx = c.x + nx * lat;
      const cs = c.s + ns * lat;
      const r = rng.range(0.28, 0.62);
      const segs = 7;
      const y = c.y + 0.012;
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push([cx + Math.cos(a) * r, y, -(cs + Math.sin(a) * r)]);
      }
      for (let i = 1; i < segs - 1; i++) {
        paint.tri(pts[0][0], pts[0][1], pts[0][2], pts[i][0], pts[i][1], pts[i][2], pts[i + 1][0], pts[i + 1][1], pts[i + 1][2], '#181615');
      }
    }
    if (rng.chance(0.34)) {
      // Crack: thin dark strip at a slight angle.
      const lat = rng.range(-(half - 0.8), half - 0.8);
      const long = pointAtCopy(network, edge.id, Math.min(sampled.length, d + rng.range(1.8, 3.2)));
      stripQuad(paint, p0, long, lat, lat + rng.range(-0.9, 0.9), 0.085, 0.011, '#232120');
    }
    if (rng.chance(0.25)) {
      // Damaged road edge: exposed earth and broken asphalt.
      const side = rng.chance(0.5) ? 1 : -1;
      stripQuad(paint, p0, p1, side * (half - 0.35), side * (half - 0.25), 0.9, 0.009, '#7a6a52');
    }
  }
}

function buildRoads(
  network: RoadNetwork,
  asphalt: WorldMeshBuilder,
  dirt: WorldMeshBuilder,
  paint: WorldMeshBuilder,
  structures: WorldMeshBuilder,
  signs: WorldMeshBuilder,
): void {
  const rng = new Rng(4411);
  const allNodes = network.allNodes();

  // Junction fill discs under the road surfaces cover the small wedge gaps at corners.
  for (const node of allNodes) {
    const adj = network.neighbors(node.id);
    if (adj.length < 3 || node.y > 0.5) continue;
    let maxHalf = 0;
    for (const link of adj) {
      const e = network.getEdge(link.edge);
      if (e) maxHalf = Math.max(maxHalf, e.width / 2);
    }
    const radius = maxHalf + 1.6;
    const segs = 14;
    const y = node.y + 0.042;
    const pts: Array<[number, number, number]> = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([node.x + Math.cos(a) * radius, y, -(node.s + Math.sin(a) * radius)]);
    }
    for (let i = 1; i < segs - 1; i++) {
      paint.tri(pts[0][0], pts[0][1], pts[0][2], pts[i][0], pts[i][1], pts[i][2], pts[i + 1][0], pts[i + 1][1], pts[i + 1][2], '#484745');
    }
  }

  for (const edge of network.edgeList) {
    const sampled = network.getSample(edge.id);
    if (!sampled) continue;
    const samples = sampled.samples;
    const half = edge.width / 2;
    const isDirt = edge.cls === 'dirt';
    const isElevated = edge.layer === 'elevated' || edge.layer === 'ramp';
    const surfaceY = edge.cls === 'dirt' ? 0.07 : 0.06;

    // Road ribbon, one textured quad per sample pair.
    const target = isDirt ? dirt : asphalt;
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const nxA = Math.cos(a.heading);
      const nsA = -Math.sin(a.heading);
      const nxB = Math.cos(b.heading);
      const nsB = -Math.sin(b.heading);
      const yA = a.y + surfaceY;
      const yB = b.y + surfaceY;
      const p0: [number, number, number] = [a.x - nxA * half, yA, -(a.s - nsA * half)];
      const p1: [number, number, number] = [a.x + nxA * half, yA, -(a.s + nsA * half)];
      const p2: [number, number, number] = [b.x + nxB * half, yB, -(b.s + nsB * half)];
      const p3: [number, number, number] = [b.x - nxB * half, yB, -(b.s - nsB * half)];
      target.ribbonQuad(p0, p1, p2, p3, '#ffffff', 0, a.d / 9, 1, b.d / 9, true);
    }

    // Wider shoulders for highways and arterials (gravel strip outside the asphalt).
    if (!isDirt && (edge.cls === 'highway' || edge.cls === 'arterial') && !isElevated) {
      const shoulder = edge.cls === 'highway' ? 2.6 : 0.9;
      for (const side of [-1, 1] as const) {
        for (let i = 0; i < samples.length - 1; i++) {
          const a = samples[i];
          const b = samples[i + 1];
          const nxA = Math.cos(a.heading);
          const nsA = -Math.sin(a.heading);
          const nxB = Math.cos(b.heading);
          const nsB = -Math.sin(b.heading);
          const innerA = side * half;
          const outerA = side * (half + shoulder);
          const innerB = side * half;
          const outerB = side * (half + shoulder);
          const yA = a.y + 0.035;
          const yB = b.y + 0.035;
          const la: [number, number, number] = [a.x + nxA * innerA, yA, -(a.s + nsA * innerA)];
          const lb: [number, number, number] = [a.x + nxA * outerA, yA, -(a.s + nsA * outerA)];
          const lc: [number, number, number] = [b.x + nxB * outerB, yB, -(b.s + nsB * outerB)];
          const ld: [number, number, number] = [b.x + nxB * innerB, yB, -(b.s + nsB * innerB)];
          if (side > 0) paint.ribbonQuad(la, lb, lc, ld, '#5d574d');
          else paint.ribbonQuad(lb, la, ld, lc, '#5d574d');
        }
      }
    }

    // Temporary construction surface on the closed lane.
    if (edge.condition === 'construction' && edge.constructionSide) {
      const range = lateralRangeForEdge(edge);
      const side = edge.constructionSide;
      const boundary = side > 0 ? range.max : range.min;
      const innerEdge = side * half;
      const center = (boundary + innerEdge) / 2;
      const width = Math.abs(boundary - innerEdge) - 0.2;
      for (let i = 0; i < samples.length - 1; i += 2) {
        const a = samples[i];
        const b = samples[Math.min(samples.length - 1, i + 2)];
        const ea: EndPoint = { x: a.x, s: a.s, y: a.y, heading: a.heading };
        const eb: EndPoint = { x: b.x, s: b.s, y: b.y, heading: b.heading };
        stripQuad(paint, ea, eb, center, center, Math.max(0.8, width), 0.014, '#6d6557');
        stripQuad(paint, ea, eb, center - width * 0.2, center - width * 0.2, 0.35, 0.018, '#7f7666');
      }
    }

    // Sidewalk + kerb strips for urban roads.
    const edgeRegion = network.nodes.get(edge.to)?.region;
    const sidewalkColor =
      edgeRegion === 'oldcity'
        ? '#c9a58c'
        : edgeRegion === 'station'
          ? '#c29274'
          : edge.sidewalk >= 2.5
            ? '#b9b4aa'
            : '#c4bfb4';
    if (!isDirt && !isElevated && edge.sidewalk > 0.5 && edge.cls !== 'highway') {
      for (const side of [-1, 1] as const) {
        for (let i = 0; i < samples.length - 1; i++) {
          const a = samples[i];
          const b = samples[i + 1];
          const nxA = Math.cos(a.heading);
          const nsA = -Math.sin(a.heading);
          const nxB = Math.cos(b.heading);
          const nsB = -Math.sin(b.heading);
          const innerA = half;
          const outerA = half + edge.sidewalk;
          const innerB = half;
          const outerB = half + edge.sidewalk;
          const topA = a.y + 0.17;
          const topB = b.y + 0.17;
          const botA = a.y + 0.05;
          const botB = b.y + 0.05;
          const ax = a.x + nxA * side * innerA;
          const az = -(a.s + nsA * side * innerA);
          const bx = a.x + nxA * side * outerA;
          const bz = -(a.s + nsA * side * outerA);
          const cx = b.x + nxB * side * outerB;
          const cz = -(b.s + nsB * side * outerB);
          const dx = b.x + nxB * side * innerB;
          const dz = -(b.s + nsB * side * innerB);
          if (side > 0) structures.quad(ax, topA, az, bx, topA, bz, cx, topB, cz, dx, topB, dz, sidewalkColor);
          else structures.quad(bx, topA, bz, ax, topA, az, dx, topB, dz, cx, topB, cz, sidewalkColor);
          // Kerb vertical face toward the road.
          const kerbColor = rgb(sidewalkColor).map((v) => v * 0.74) as unknown as [number, number, number];
          if (side > 0) structures.quad(ax, botA, az, ax, topA, az, dx, topB, dz, dx, botB, dz, kerbColor);
          else structures.quad(ax, botA, az, ax, topA, az, dx, topB, dz, dx, botB, dz, kerbColor);
        }
      }
    }

    // Lane markings and centre dividers.
    if (!isDirt && edge.condition !== 'broken' && edge.condition !== 'construction') {
      const white = '#e7e2d5';
      const yellow = '#d9ae3c';
      const laneW = edge.width / edge.lanes;
      const markY = 0.075;
      const addSolid = (lateral: number, width: number, color: string, step = 8): void => {
        for (let d = 0; d < sampled.length - 0.5; d += step) {
          const d1 = Math.min(sampled.length, d + step + 0.05);
          const p0 = pointAtCopy(network, edge.id, d);
          const p1 = pointAtCopy(network, edge.id, d1);
          stripQuad(paint, p0, p1, lateral, lateral, width, markY, color);
        }
      };
      const addDashed = (lateral: number, width: number, color: string, on = 3, off = 4.5): void => {
        for (let d = 1; d + on < sampled.length; d += on + off) {
          const p0 = pointAtCopy(network, edge.id, d);
          const p1 = pointAtCopy(network, edge.id, d + on);
          stripQuad(paint, p0, p1, lateral, lateral, width, markY, color);
        }
      };
      const addCenterDivider = (): void => {
        const medianW = 1.05;
        for (let d = 0; d < sampled.length - 1; d += 7) {
          const d1 = Math.min(sampled.length, d + 7.05);
          const p0 = pointAtCopy(network, edge.id, d);
          const p1 = pointAtCopy(network, edge.id, d1);
          const a: EndPoint = { ...p0, y: p0.y + 0.02 };
          const b: EndPoint = { ...p1, y: p1.y + 0.02 };
          // Median raised strip and yellow edge lines.
          const n0 = { x: Math.cos(p0.heading), s: -Math.sin(p0.heading) };
          const n1 = { x: Math.cos(p1.heading), s: -Math.sin(p1.heading) };
          const ya = p0.y + 0.06;
          const yb = p1.y + 0.06;
          const top = ya + 0.26;
          const topB = yb + 0.26;
          const pts = (lat: number, y: number, p: EndPoint, n: { x: number; s: number }): [number, number, number] => [
            p.x + n.x * lat,
            y,
            -(p.s + n.s * lat),
          ];
          const l0t = pts(-medianW / 2, top, p0, n0);
          const r0t = pts(medianW / 2, top, p0, n0);
          const r1t = pts(medianW / 2, topB, p1, n1);
          const l1t = pts(-medianW / 2, topB, p1, n1);
          structures.quad(l0t[0], l0t[1], l0t[2], r0t[0], r0t[1], r0t[2], r1t[0], r1t[1], r1t[2], l1t[0], l1t[1], l1t[2], '#a5a29a');
          const l0b = pts(-medianW / 2, ya, p0, n0);
          const l1b = pts(-medianW / 2, yb, p1, n1);
          const r0b = pts(medianW / 2, ya, p0, n0);
          const r1b = pts(medianW / 2, yb, p1, n1);
          structures.quad(l0b[0], l0b[1], l0b[2], l0t[0], l0t[1], l0t[2], l1t[0], l1t[1], l1t[2], l1b[0], l1b[1], l1b[2], '#7c7972');
          structures.quad(r0t[0], r0t[1], r0t[2], r0b[0], r0b[1], r0b[2], r1b[0], r1b[1], r1b[2], r1t[0], r1t[1], r1t[2], '#7c7972');
          stripQuad(paint, a, b, -medianW / 2 + 0.18, -medianW / 2 + 0.18, 0.12, 0.3, yellow);
          stripQuad(paint, a, b, medianW / 2 - 0.18, medianW / 2 - 0.18, 0.12, 0.3, yellow);
        }
      };

      if (edge.cls !== 'market') {
        if (edge.cls !== 'country' && edge.cls !== 'ramp') {
          addSolid(-(half - 0.34), 0.14, white);
          addSolid(half - 0.34, 0.14, white);
        }
        if (edge.divider) {
          addCenterDivider();
          if (edge.lanes >= 4) {
            addDashed(-laneW, 0.13, white);
            addDashed(laneW, 0.13, white);
          }
        } else if (edge.lanes >= 4) {
          addSolid(-0.2, 0.12, yellow);
          addSolid(0.2, 0.12, yellow);
          addDashed(-laneW, 0.13, white);
          addDashed(laneW, 0.13, white);
        } else if (edge.cls === 'ramp' || edge.layer === 'elevated') {
          addSolid(0, 0.12, yellow, 6);
          if (edge.width >= 10) {
            addDashed(-laneW, 0.12, white);
            addDashed(laneW, 0.12, white);
          }
        } else {
          addDashed(0, 0.13, yellow);
        }
      } else if (edge.cls === 'market') {
        // Narrow market lanes: only occasional worn white dashes.
        for (let d = 4; d < sampled.length - 5; d += 18) {
          const p0 = pointAtCopy(network, edge.id, d);
          const p1 = pointAtCopy(network, edge.id, d + 1.6);
          stripQuad(paint, p0, p1, 0, 0, 0.11, markY, '#b8b2a3');
        }
      }
    }
    if (edge.condition === 'broken') addBrokenSurface(paint, network, edge, rng);

    // Flyover deck, parapets and piers.
    if (isElevated) {
      const concrete = '#a9a7a1';
      const darkConcrete = '#87857f';
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i];
        const b = samples[i + 1];
        const nxA = Math.cos(a.heading);
        const nsA = -Math.sin(a.heading);
        const nxB = Math.cos(b.heading);
        const nsB = -Math.sin(b.heading);
        const edgeLat = half + 0.32;
        const yTopA = a.y + 0.06;
        const yTopB = b.y + 0.06;
        const yBotA = a.y - 0.86;
        const yBotB = b.y - 0.86;
        const pt = (p: { x: number; s: number }, n: { x: number; s: number }, lat: number, y: number): [number, number, number] => [
          p.x + n.x * lat,
          y,
          -(p.s + n.s * lat),
        ];
        const n0 = { x: nxA, s: nsA };
        const n1 = { x: nxB, s: nsB };
        // Underside.
        structures.quad(
          ...pt(a, n0, -edgeLat, yBotA),
          ...pt(a, n0, edgeLat, yBotA),
          ...pt(b, n1, edgeLat, yBotB),
          ...pt(b, n1, -edgeLat, yBotB),
          darkConcrete,
        );
        // Side fascia and parapet wall on both sides.
        for (const side of [-1, 1] as const) {
          const lat = side * edgeLat;
          const latP = side * (half + 0.12);
          const outerBottomA = pt(a, n0, lat, yBotA);
          const outerTopA = pt(a, n0, lat, yTopA + 1.02);
          const outerTopB = pt(b, n1, lat, yTopB + 1.02);
          const outerBottomB = pt(b, n1, lat, yBotB);
          if (side > 0) {
            structures.quad(...outerBottomA, ...outerTopA, ...outerTopB, ...outerBottomB, concrete);
          } else {
            structures.quad(...outerTopA, ...outerBottomA, ...outerBottomB, ...outerTopB, concrete);
          }
          const innerTopA = pt(a, n0, latP, yTopA + 1.02);
          const innerTopB = pt(b, n1, latP, yTopB + 1.02);
          const innerBotA = pt(a, n0, latP, yTopA + 0.06);
          const innerBotB = pt(b, n1, latP, yTopB + 0.06);
          if (side > 0) {
            structures.quad(...innerTopA, ...innerBotA, ...innerBotB, ...innerTopB, concrete);
          } else {
            structures.quad(...innerBotA, ...innerTopA, ...innerTopB, ...innerBotB, concrete);
          }
          // Parapet cap and a slim steel rail on top.
          structures.quad(...pt(a, n0, side * (half + 0.04), yTopA + 1.02), ...pt(a, n0, lat, yTopA + 1.02), ...pt(b, n1, lat, yTopB + 1.02), ...pt(b, n1, side * (half + 0.04), yTopB + 1.02), '#bdbab2');
          const railY = yTopA + 1.42;
          const railYb = yTopB + 1.42;
          for (const off of [-0.06, 0.06]) {
            const rl = lat + off;
            if (side > 0) {
              structures.quad(...pt(a, n0, rl, railY - 0.05), ...pt(a, n0, rl, railY), ...pt(b, n1, rl, railYb), ...pt(b, n1, rl, railYb - 0.05), '#5f6a72');
            } else {
              structures.quad(...pt(a, n0, rl, railY), ...pt(a, n0, rl, railY - 0.05), ...pt(b, n1, rl, railYb - 0.05), ...pt(b, n1, rl, railYb), '#5f6a72');
            }
          }
        }
      }
      // Support piers every ~26 m where the deck is clear of the ground.
      for (let d = 14; d < sampled.length - 8; d += 25) {
        const p = pointAtCopy(network, edge.id, d);
        if (p.y < 1.4) continue;
        const g = network.nearest(p.x, p.s, 0, createRoadHitLocal());
        if (g.found && g.edge && g.edge.id !== edge.id && g.distance < g.width / 2 + 4.2) continue;
        structures.box(p.x, -0.4, -p.s, 1.75, p.y - 0.45, 1.75, '#9b9994', -p.heading);
        structures.box(p.x, p.y - 1.32, -p.s, half * 1.5, 0.62, 2.1, '#8f8d88', -p.heading);
      }
    }
  }

  addRoadSigns(network, structures, signs);
}

function createRoadHitLocal() {
  return {
    found: false,
    edge: null as RoadEdge | null,
    edgeIndex: -1,
    lateral: 0,
    d: 0,
    x: 0,
    s: 0,
    y: 0,
    heading: 0,
    nx: 1,
    ns: 0,
    width: 0,
    distance: Infinity,
  };
}

interface RoadSignSpec {
  edgeId: string;
  d: number;
  side: -1 | 1;
  label: string;
  /** True when the sign faces traffic travelling from->to along the edge. */
  towardTo: boolean;
  width: number;
}

function addRoadSigns(network: RoadNetwork, structures: WorldMeshBuilder, signs: WorldMeshBuilder): void {
  const specs: RoadSignSpec[] = [
    { edgeId: 'old_n2__piprali_0', d: 42, side: -1, label: 'PIPRALI ROAD', towardTo: true, width: 8.4 },
    { edgeId: 'old_e2__st_court', d: 22, side: 1, label: 'STATION ROAD', towardTo: true, width: 8.0 },
    { edgeId: 'old_w2__fatehpur_0', d: 32, side: -1, label: 'FATEHPUR ROAD', towardTo: true, width: 8.8 },
    { edgeId: 'old_s2__jaipur_0', d: 26, side: 1, label: 'JAIPUR ROAD  NH-52', towardTo: true, width: 10.4 },
    { edgeId: 'st_court__nawal_0', d: 28, side: 1, label: 'NAWALGARH ROAD', towardTo: true, width: 9.6 },
    { edgeId: 'jaipur_3__harsh_base', d: 34, side: 1, label: 'HARSH PARVAT', towardTo: true, width: 8.8 },
    { edgeId: 'jaipur_2__jeen_0', d: 34, side: -1, label: 'JEEN MATA', towardTo: true, width: 8.0 },
    { edgeId: 'jaipur_0__jaipur_1', d: 46, side: 1, label: 'SIKAR CITY', towardTo: true, width: 8.0 },
    { edgeId: 'jaipur_0__jaipur_1', d: 92, side: -1, label: 'WELCOME TO SIKAR', towardTo: false, width: 10.8 },
    { edgeId: 'sanjay_chowk__piprali_fly_s', d: 30, side: 1, label: 'PIPRALI ROAD FLYOVER', towardTo: true, width: 11.6 },
    { edgeId: 'fatehpur_1__fatehpur_ramp_s', d: 28, side: -1, label: 'FATEHPUR ROAD FLYOVER', towardTo: true, width: 12.0 },
    { edgeId: 'nawal_2__nawal_3', d: 34, side: 1, label: 'ROAD WORK', towardTo: true, width: 7.2 },
    { edgeId: 'nawal_2__nawal_3', d: 44, side: 1, label: 'DIVERSION', towardTo: false, width: 6.4 },
    { edgeId: 'piprali_circle__piprali_north', d: 30, side: -1, label: 'ROAD WORK', towardTo: true, width: 7.2 },
    { edgeId: 'jaipur_5__jaipur_6', d: 36, side: -1, label: 'ROAD WORK', towardTo: true, width: 7.2 },
  ];
  for (const spec of specs) {
    const edge = network.getEdge(spec.edgeId);
    if (!edge) continue;
    const sampled = network.getSample(edge.id);
    if (!sampled) continue;
    const d = Math.min(sampled.length - 2, Math.max(2, spec.d));
    const p = pointAtCopy(network, edge.id, d);
    const nx = Math.cos(p.heading);
    const ns = -Math.sin(p.heading);
    const lateral = spec.side * (edge.width / 2 + Math.max(3.0, edge.sidewalk + 1.6));
    const x = p.x + nx * lateral;
    const s = p.s + ns * lateral;
    const facing = spec.towardTo ? p.heading + Math.PI : p.heading;
    const fr = frame(x, s, facing);
    const height = spec.width / 4;
    const baseY = p.y;
    // Two posts and the signboard facing the traffic.
    boxAt(structures, fr, -spec.width * 0.32, baseY, 0, 0.14, 4.0 + height * 0.45, 0.14, '#6b7075');
    boxAt(structures, fr, spec.width * 0.32, baseY, 0, 0.14, 4.0 + height * 0.45, 0.14, '#6b7075');
    boxAt(structures, fr, 0, baseY + 2.9, -0.04, spec.width + 0.3, height + 0.3, 0.12, '#2e3236');
    signs.sign(x, baseY + 2.9 + height / 2, s, spec.width, height, facing, spec.label);
  }
}

// ---------------------------------------------------------------------------------
// Landmarks
// ---------------------------------------------------------------------------------

function addLandmark(builders: {
  structures: WorldMeshBuilder;
  signs: WorldMeshBuilder;
  clock: WorldMeshBuilder;
  glow: WorldMeshBuilder;
}, l: Landmark): void {
  const { structures: S, signs: SG, clock: CL } = builders;
  const fr = frame(l.x, l.s, l.facing);
  const y = l.y;
  switch (l.kind) {
    case 'ghanta_ghar': {
      // Stepped plinth and market square platform.
      boxAt(S, fr, 0, y - 0.4, 0, 20, 0.9, 20, '#c7aa8c');
      boxAt(S, fr, 0, y + 0.5, 0, 15.5, 0.8, 15.5, '#d4b697');
      boxAt(S, fr, 0, y + 1.3, 0, 12, 2.6, 12, '#d8b394');
      boxAt(S, fr, 0, y + 3.9, 0, 12.5, 0.35, 12.5, '#8d5a3a');
      // Tall main shaft with corner pilasters.
      boxAt(S, fr, 0, y + 4.25, 0, 7.6, 10.6, 7.6, '#e0ad8e');
      for (const r of [-3.55, 3.55]) {
        for (const f of [-3.55, 3.55]) {
          boxAt(S, fr, r, y + 4.25, f, 0.9, 10.6, 0.9, '#c48c6b');
        }
      }
      boxAt(S, fr, 0, y + 9.4, 0, 7.9, 0.35, 7.9, '#f0d9b8');
      // Arched niches and doorway on the four sides of the shaft.
      for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const n = h + l.facing;
        const nx = Math.sin(n);
        const ns = Math.cos(n);
        const bay = Math.abs(Math.round(Math.sin(n) * 3.7 + Math.cos(n) * 3.7));
        void bay;
        const px = l.x + nx * 3.85;
        const ps = l.s + ns * 3.85;
        S.box(px, y + 4.9, -ps, 2.0, 4.6, 0.12, '#4a2c1d', -(n - Math.PI));
      }
      // First gallery slab, balustrade and clock stage.
      boxAt(S, fr, 0, y + 14.85, 0, 11.2, 0.7, 11.2, '#e8c5a4');
      for (const side of [-1, 1]) {
        for (let i = -5; i <= 5; i++) {
          boxAt(S, fr, side * 5.1, y + 15.55, i * 0.95, 0.28, 0.95, 0.28, '#f2ddbd');
          boxAt(S, fr, i * 0.95, y + 15.55, side * 5.1, 0.28, 0.95, 0.28, '#f2ddbd');
        }
        boxAt(S, fr, side * 5.1, y + 16.45, 0, 0.36, 0.22, 10.6, '#f2ddbd');
        boxAt(S, fr, 0, y + 16.45, side * 5.1, 10.6, 0.22, 0.36, '#f2ddbd');
      }
      boxAt(S, fr, 0, y + 15.55, 0, 6.9, 5.2, 6.9, '#e6b598');
      boxAt(S, fr, 0, y + 20.75, 0, 8.6, 0.6, 8.6, '#f0d2b2');
      for (const side of [-1, 1]) {
        boxAt(S, fr, side * 3.3, y + 16.1, 0, 0.75, 4.1, 0.75, '#c48c6b');
        boxAt(S, fr, 0, y + 16.1, side * 3.3, 0.75, 4.1, 0.75, '#c48c6b');
      }
      // Four clock faces.
      for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        clockFace(CL, l.x + Math.sin(h) * 3.5, y + 18.1, l.s + Math.cos(h) * 3.5, 3.7, h);
      }
      // Open pavilion with dome and finial.
      for (const r of [-1.9, 1.9]) {
        for (const f of [-1.9, 1.9]) {
          boxAt(S, fr, r, y + 21.35, f, 0.5, 2.3, 0.5, '#f2ddbd');
        }
      }
      boxAt(S, fr, 0, y + 23.65, 0, 5.6, 0.45, 5.6, '#edcfa8');
      S.cylinder(l.x, y + 24.1, -l.s, 2.7, 2.3, 0.5, 12, '#dcae7e');
      S.cylinder(l.x, y + 24.6, -l.s, 2.4, 0.35, 2.6, 12, '#d49a64', false);
      S.cylinder(l.x, y + 27.2, -l.s, 0.16, 0.12, 1.5, 6, '#e6c15a');
      S.sphere(l.x, y + 28.3, -l.s, 0.38, 3, 6, '#e6c15a');
      // Corner chhatris on the plinth.
      for (const r of [-8.2, 8.2]) {
        for (const f of [-8.2, 8.2]) {
          boxAt(S, fr, r, y + 1.4, f, 1.5, 2.2, 1.5, '#d8b394');
          S.cylinder(fr.at(r, f).x, y + 3.6, -fr.at(r, f).s, 1.25, 0.25, 1.3, 8, '#d7a06a', false);
        }
      }
      signAt(SG, fr, 0, y + 3.2, 10.15, 8.8, 2.2, 'GHANTA GHAR');
      // Glowing lamps around the plinth.
      for (const r of [-6.6, 6.6]) {
        for (const f of [-6.6, 6.6]) {
          const p = fr.at(r, f);
          S.cylinder(p.x, y + 1.3, -p.s, 0.18, 0.14, 2.4, 5, '#3f3a34');
          boxAt(builders.glow, fr, r, y + 3.7, f, 0.42, 0.42, 0.42, '#ffe0a4');
        }
      }
      break;
    }
    case 'railway_station': {
      // Main station building, wings and entrance.
      boxAt(S, fr, 0, y, 0, 42, 9.0, 13, '#e8d4aa');
      boxAt(S, fr, 0, y - 0.4, 0, 43, 0.5, 14, '#b9a17a');
      boxAt(S, fr, 0, y + 9.0, 0, 43.4, 0.65, 14.4, '#8b5d3c');
      for (const r of [-29, 29]) {
        boxAt(S, fr, r, y, 0, 12, 6.6, 11, '#dcc79f');
        boxAt(S, fr, r, y + 6.6, 0, 12.5, 0.55, 11.5, '#8b5d3c');
      }
      for (let i = -4; i <= 4; i++) {
        boxAt(S, fr, i * 4.6, y, 6.55, 0.75, 8.1, 0.4, '#cfb183');
      }
      boxAt(S, fr, 0, y, 6.6, 4.2, 4.9, 0.4, '#3a2b21');
      boxAt(S, fr, 0, y + 8.9, 6.8, 14, 1.5, 0.7, '#d8c095');
      signAt(SG, fr, 0, y + 7.1, 6.85, 9.8, 2.45, 'SIKAR RAILWAY STATION');
      // Platform, canopy, track and a parked train behind the building.
      boxAt(S, fr, 0, y, -19, 58, 0.75, 12, '#b8b1a3');
      for (let i = -3; i <= 3; i++) {
        boxAt(S, fr, i * 8.5, y + 0.75, -19, 0.42, 4.8, 0.42, '#6f7d86');
      }
      boxAt(S, fr, 0, y + 5.55, -19, 60, 0.4, 12.5, '#8f979d');
      boxAt(S, fr, 0, y + 0.2, -28.5, 150, 0.35, 5.6, '#6a6258');
      for (const f of [-29.3, -27.7]) {
        boxAt(S, fr, 0, y + 0.55, f, 150, 0.16, 0.22, '#8d9297');
      }
      for (let i = -20; i <= 20; i++) {
        boxAt(S, fr, i * 3.6, y + 0.42, -28.5, 0.35, 0.14, 4.8, '#4d443b');
      }
      for (let c = 0; c < 3; c++) {
        const r = -24 + c * 22;
        boxAt(S, fr, r, y + 0.7, -33.5, 19, 3.2, 3.0, '#24518e');
        boxAt(S, fr, r, y + 3.9, -33.5, 19.4, 0.35, 3.3, '#9aa2a8');
        for (let w = -3; w <= 3; w++) {
          boxAt(S, fr, r + w * 2.5, y + 2.1, -31.95, 1.5, 1.1, 0.08, '#d8d2c0');
        }
        boxAt(S, fr, r, y + 1.9, -31.95, 1.7, 2.1, 0.1, '#173c6b');
      }
      // Station name board on the platform and a small water tower.
      signAt(SG, fr, -12, y + 4.1, -15.5, 5.6, 1.4, 'SIKAR RAILWAY STATION');
      boxAt(S, fr, 34, y, -12, 5, 7, 5, '#c8b38e');
      S.cylinder(fr.at(34, -12).x, y + 7, -fr.at(34, -12).s, 2.4, 2.2, 2.8, 10, '#7c8a91');
      break;
    }
    case 'milan': {
      boxAt(S, fr, 0, y, 0, 18, 8.4, 12, '#efe0b8');
      boxAt(S, fr, 0, y - 0.3, 0, 18.6, 0.5, 12.6, '#c4ad84');
      boxAt(S, fr, 0, y + 8.4, 0, 19, 0.55, 13, '#1f6f4a');
      boxAt(S, fr, 0, y + 3.3, 6.1, 18.4, 0.55, 0.5, '#1f6f4a');
      boxAt(S, fr, 0, y, 6.05, 12, 2.7, 0.14, '#35433d');
      boxAt(S, fr, 0, y + 2.65, 7.2, 13, 0.14, 2.0, '#f0f0e6');
      boxAt(S, fr, 0, y + 3.55, 6.9, 9.8, 2.45, 0.18, '#155c3d');
      signAt(SG, fr, 0, y + 6.5, 6.15, 9.4, 2.35, 'MILAN RESTAURANT');
      for (const c of [1, 2, 3]) {
        boxAt(S, fr, -4.5 - c * 2.3, y + 4.1, 6.07, 1.3, 1.2, 0.08, '#2b3640');
        boxAt(S, fr, 4.5 + c * 2.3, y + 4.1, 6.07, 1.3, 1.2, 0.08, '#2b3640');
      }
      // Outdoor tables with parasols on the forecourt.
      for (const r of [-5.2, 0, 5.2]) {
        const p = fr.at(r, 9.2);
        S.cylinder(p.x, y, -p.s, 0.75, 0.75, 0.08, 8, '#e7e1d3');
        S.cylinder(p.x, y, -p.s, 0.09, 0.08, 2.2, 5, '#6f6a63');
        S.cylinder(p.x, y + 2.15, -p.s, 1.65, 0.12, 0.65, 8, r === 0 ? '#c0392b' : '#2e7d54', false);
      }
      signAt(SG, fr, -8.4, y + 1.9, 10.6, 4.0, 1.0, 'MILAN RESTAURANT');
      break;
    }
    case 'court': {
      boxAt(S, fr, 0, y, 0, 28, 12.5, 15, '#e9e3d4');
      boxAt(S, fr, 0, y - 0.4, 0, 30, 0.5, 17, '#cfc6b4');
      boxAt(S, fr, 0, y + 12.5, 0, 29, 0.6, 16, '#b9b3a4');
      boxAt(S, fr, 0, y + 8.2, 7.15, 28.3, 0.5, 0.4, '#25324a');
      for (let i = -4; i <= 4; i++) {
        boxAt(S, fr, i * 3.0, y, 8.7, 0.55, 7.6, 0.55, '#f6f3ea');
      }
      boxAt(S, fr, 0, y + 7.6, 8.4, 26, 0.75, 2.4, '#ded7c7');
      boxAt(S, fr, 0, y, 7.65, 3.0, 4.0, 0.12, '#3a3329');
      for (const r of [-9, -3.5, 3.5, 9]) {
        boxAt(S, fr, r, y + 4.1, 7.62, 2.0, 1.5, 0.1, '#2f3944');
      }
      signAt(SG, fr, 0, y + 10.6, 7.6, 10.4, 2.6, 'DISTRICT COURT');
      break;
    }
    case 'bus_stand': {
      boxAt(S, fr, 0, y, 0, 28, 0.25, 11, '#b3aea4');
      for (const r of [-12, -4, 4, 12]) {
        for (const f of [-4.4, 4.4]) {
          boxAt(S, fr, r, y, f, 0.42, 5.0, 0.42, '#4b5f70');
        }
      }
      boxAt(S, fr, 0, y + 5.0, 0, 29, 0.45, 12, '#2b4f86');
      boxAt(S, fr, 0, y + 0.25, -5.0, 26, 2.6, 0.35, '#dfe7ef');
      for (const r of [-8, 0, 8]) {
        boxAt(S, fr, r, y + 0.25, -4.2, 4.4, 0.16, 0.6, '#8a6a45');
      }
      boxAt(S, fr, 15, y, 2, 7, 3.4, 6, '#e6dcc9');
      boxAt(S, fr, 15, y + 3.4, 2, 7.6, 0.35, 6.6, '#7c858d');
      signAt(SG, fr, 0, y + 6.7, 5.2, 10.6, 2.45, 'SIKAR BUS STAND');
      break;
    }
    case 'allen': {
      boxAt(S, fr, 0, y, 0, 40, 20, 20, '#eae6da');
      boxAt(S, fr, 0, y - 0.4, 0, 41, 0.5, 21, '#c9c4b6');
      boxAt(S, fr, 0, y + 20, 0, 41, 0.6, 21, '#c7c2b5');
      for (let f = 1; f <= 5; f++) {
        boxAt(S, fr, 0, y + f * 3.6 - 1.9, 10.08, 38, 1.4, 0.12, '#2a3b50');
        boxAt(S, fr, 0, y + f * 3.6 - 0.25, 10.12, 40.4, 0.32, 0.2, '#15448c');
      }
      boxAt(S, fr, -18.5, y, 10.15, 2.2, 20, 0.35, '#15448c');
      boxAt(S, fr, 18.5, y, 10.15, 2.2, 20, 0.35, '#15448c');
      boxAt(S, fr, 0, y, 10.15, 4.6, 3.2, 0.45, '#20364f');
      boxAt(S, fr, 0, y + 2.9, 12.2, 10, 0.3, 3.4, '#f08a1c');
      signAt(SG, fr, 0, y + 17.4, 10.25, 12.0, 3.0, 'ALLEN');
      // Second academic block and connecting corridor.
      boxAt(S, fr, -34, y, -2, 22, 14, 16, '#e2e7ec');
      boxAt(S, fr, -34, y + 14, -2, 22.6, 0.5, 16.6, '#b9c1c8');
      for (let f = 1; f <= 4; f++) {
        boxAt(S, fr, -34, y + f * 3.4 - 1.8, 6.08, 20, 1.2, 0.1, '#2a3b50');
      }
      boxAt(S, fr, -19, y + 6, 0, 12, 3.2, 5, '#d6dbe0');
      // Campus boundary wall and gate.
      for (const side of [-1, 1]) {
        boxAt(S, fr, side * 20, y, 18, 1.0, 2.4, 20, '#d7c9b2');
        boxAt(S, fr, side * 3.8, y, 18, 1.6, 4.2, 1.6, '#eae6da');
      }
      boxAt(S, fr, 0, y + 3.6, 18, 8.6, 1.0, 1.2, '#15448c');
      signAt(SG, fr, 0, y + 3.6, 18.64, 6.4, 1.6, 'ALLEN');
      // Rooftop tanks and solar frames for scale.
      for (const r of [-14, 12]) {
        const p = fr.at(r, -4);
        S.cylinder(p.x, y + 20.6, -p.s, 1.4, 1.4, 2.2, 10, '#c9d2d8');
      }
      break;
    }
    case 'gci':
    case 'matrix': {
      const isGci = l.kind === 'gci';
      const wall = isGci ? '#f3f0e7' : '#e9edf2';
      const accent = isGci ? '#b31b2c' : '#17243d';
      boxAt(S, fr, 0, y, 0, 26, 16, 14, wall);
      boxAt(S, fr, 0, y - 0.35, 0, 27, 0.5, 15, '#c7c2b5');
      boxAt(S, fr, 0, y + 16, 0, 27, 0.55, 15, '#b7b3a8');
      for (let f = 1; f <= 4; f++) {
        boxAt(S, fr, 0, y + f * 3.5 - 1.8, 7.08, 24, 1.25, 0.1, '#2b3a4b');
        boxAt(S, fr, 0, y + f * 3.5 - 0.2, 7.12, 26.3, 0.3, 0.16, accent);
      }
      boxAt(S, fr, 0, y, 7.1, 4.4, 3.1, 0.35, '#25313e');
      boxAt(S, fr, 0, y + 3.0, 7.6, 8.6, 0.28, 2.2, accent);
      signAt(SG, fr, 0, y + 13.6, 7.24, 10.4, 2.6, isGci ? 'GCI' : 'MATRIX');
      const tank = fr.at(9, -4);
      S.cylinder(tank.x, y + 16.55, -tank.s, 1.2, 1.2, 2.0, 10, '#c3ccd2');
      const tank2 = fr.at(-8, -4);
      S.cylinder(tank2.x, y + 16.55, -tank2.s, 1.2, 1.2, 2.0, 10, '#c3ccd2');
      break;
    }
    case 'sanjay':
    case 'jawahar': {
      const isSanjay = l.kind === 'sanjay';
      boxAt(S, fr, 0, y, 0, 18, 8.6, 12, isSanjay ? '#c43a2e' : '#b57745');
      boxAt(S, fr, 0, y - 0.3, 0, 18.6, 0.5, 12.6, '#8f7a5e');
      boxAt(S, fr, 0, y + 8.6, 0, 19, 0.5, 13, isSanjay ? '#f5e8cc' : '#e9d8b5');
      boxAt(S, fr, 0, y + 3.35, 6.08, 18.4, 0.45, 0.4, isSanjay ? '#f2c14e' : '#6d3b14');
      boxAt(S, fr, 0, y, 6.05, 10, 2.6, 0.15, '#3a2f26');
      boxAt(S, fr, 0, y + 2.8, 7.1, 12, 0.14, 2.4, isSanjay ? '#2e8b57' : '#f0b24a');
      signAt(SG, fr, 0, y + 6.4, 6.2, 10.6, 2.65, isSanjay ? 'SANJAY RESTAURANT' : 'JAWAHAR JI PANDYA');
      for (const r of [-5.5, 5.5]) {
        boxAt(S, fr, r, y + 3.9, 6.07, 1.5, 1.2, 0.08, '#27333d');
        boxAt(S, fr, r, y, 6.05, 1.5, 2.4, 0.12, '#2c231c');
      }
      boxAt(S, fr, 0, y + 2.75, 8.2, 7.0, 0.16, 2.4, isSanjay ? '#f5e8cc' : '#f0d29a');
      for (const r of [-2.6, 2.6]) {
        boxAt(S, fr, r, y, 9.0, 0.14, 2.55, 0.14, '#6b5b4a');
      }
      // Sweets counter and benches outside.
      boxAt(S, fr, -4.2, y, 8.4, 3.2, 0.95, 1.1, '#d8c7a0');
      boxAt(S, fr, 4.4, y, 8.6, 3.0, 0.5, 0.7, '#7a5b3c');
      break;
    }
    case 'harshnath': {
      const stone = '#b9a98d';
      const dark = '#9b8b72';
      boxAt(S, fr, 0, y - 4, 0, 25, 5.4, 21, dark);
      boxAt(S, fr, 0, y + 1.4, 0, 25, 0.5, 21, '#c9b99c');
      for (let i = 0; i < 3; i++) {
        boxAt(S, fr, 0, y + 1.6 - i * 0.15, 11 + i * 0.9, 14 - i * 1.6, 0.5, 1.0, '#d0c0a2');
      }
      // Mandapa (pillared hall).
      boxAt(S, fr, 0, y + 1.9, 3.5, 13, 0.45, 10, '#c2b296');
      for (const r of [-5.4, -1.8, 1.8, 5.4]) {
        for (const f of [-0.4, 7.0]) {
          boxAt(S, fr, r, y + 1.9, f, 0.62, 4.6, 0.62, stone);
        }
      }
      boxAt(S, fr, 0, y + 6.5, 3.3, 14, 0.75, 11, '#b3a186');
      boxAt(S, fr, 0, y + 7.25, 3.3, 12, 0.5, 9, '#a69378');
      // Sanctum and stepped shikhara tower.
      boxAt(S, fr, 0, y + 1.9, -6, 9, 7.2, 9, stone);
      boxAt(S, fr, 0, y + 1.9, -1.5, 2.8, 4.2, 0.2, '#42332a');
      boxAt(S, fr, 0, y + 9.1, -6, 9.6, 0.55, 9.6, '#c2b296');
      let tierY = y + 9.65;
      const tiers: Array<[number, number, number]> = [
        [8.2, 2.6, 8.2],
        [7.2, 2.5, 7.2],
        [6.3, 2.4, 6.3],
        [5.3, 2.3, 5.3],
        [4.2, 2.1, 4.2],
        [3.1, 1.9, 3.1],
        [1.9, 1.5, 1.8],
      ];
      tiers.forEach(([w, h, d], i) => {
        boxAt(S, fr, 0, tierY, -6, w, h, d, i % 2 === 0 ? '#bca98c' : '#ad9a7e');
        boxAt(S, fr, 0, tierY + h - 0.18, -6, w + 0.35, 0.22, d + 0.35, '#d0bfa2');
        tierY += h;
      });
      S.cylinder(fr.at(0, -6).x, tierY, -fr.at(0, -6).s, 1.5, 1.35, 0.5, 10, '#c9b899');
      S.cylinder(fr.at(0, -6).x, tierY + 0.5, -fr.at(0, -6).s, 0.75, 0.2, 0.9, 8, '#b7a488', false);
      S.sphere(fr.at(0, -6).x, tierY + 1.7, -fr.at(0, -6).s, 0.4, 3, 6, '#d8b25a');
      // Two subsidiary shrines.
      for (const r of [-8.6, 8.6]) {
        boxAt(S, fr, r, y + 1.9, 2, 4.2, 4.6, 4.2, stone);
        boxAt(S, fr, r, y + 6.5, 2, 3.4, 2.2, 3.4, '#b3a186');
        boxAt(S, fr, r, y + 8.7, 2, 2.2, 1.8, 2.2, '#a59276');
        boxAt(S, fr, r, y + 10.5, 2, 1.0, 1.2, 1.0, '#a59276');
      }
      // Ruined walls and fallen pillars around the platform.
      for (const [r, f, w, h, d, rot] of [
        [-12.5, -6, 0.8, 2.6, 5.2, 0],
        [-13.0, -10, 4.2, 1.1, 0.8, 0],
        [12.8, -4, 0.8, 3.4, 4.6, 0],
        [10.5, 8.5, 3.6, 1.2, 0.8, 0],
        [11.8, -8.8, 0.7, 0.7, 3.6, 0],
      ] as const) {
        boxAt(S, fr, r, y + 1.9, f, w, h, d, '#a39278');
        void rot;
      }
      // Entrance gateway and flag pole.
      boxAt(S, fr, 0, y + 1.9, 13.5, 1.0, 5.2, 1.0, '#b9a98d');
      boxAt(S, fr, 4.6, y + 1.9, 13.5, 1.0, 5.2, 1.0, '#b9a98d');
      boxAt(S, fr, 2.3, y + 7.0, 13.5, 6.4, 0.7, 1.2, '#c2b296');
      S.cylinder(fr.at(-5.5, -12).x, y + 1.9, -fr.at(-5.5, -12).s, 0.09, 0.07, 10.5, 5, '#6b5e4c');
      boxAt(S, fr, -4.4, y + 11.4, -12, 2.0, 1.25, 0.06, '#e8791c');
      signAt(SG, fr, 2.3, y + 2.9, 14.2, 9.0, 2.25, 'HARSHNATH TEMPLE');
      break;
    }
    case 'jeen_mata': {
      const cream = '#f0e6d0';
      const red = '#c0392b';
      boxAt(S, fr, 0, y - 2.2, 0, 64, 2.5, 52, '#bba98a');
      boxAt(S, fr, 0, y + 0.3, 0, 62, 0.25, 50, '#dccdb2');
      // Boundary wall with front gate between two towers.
      for (const side of [-1, 1]) {
        boxAt(S, fr, side * 30.5, y + 0.3, 0, 1.2, 3.4, 50, '#e6d7ba');
        boxAt(S, fr, side * 16, y + 0.3, 25, 28.5, 3.4, 1.2, '#e6d7ba');
        boxAt(S, fr, side * 16, y + 0.3, -25, 28.5, 3.4, 1.2, '#e6d7ba');
        boxAt(S, fr, side * 3.6, y + 0.3, 25, 5.2, 7.6, 5.2, '#ecd9b7');
        boxAt(S, fr, side * 3.6, y + 7.9, 25, 5.8, 0.6, 5.8, red);
        boxAt(S, fr, side * 3.6, y + 8.5, 25, 2.2, 1.8, 2.2, '#e2c48a');
      }
      boxAt(S, fr, 0, y + 6.4, 25, 8.2, 1.5, 3.0, '#e6d2ab');
      signAt(SG, fr, 0, y + 5.1, 26.6, 11.2, 2.8, 'JEEN MATA TEMPLE');
      // Main temple: plinth, hall, sanctum, colourful shikhara.
      boxAt(S, fr, 0, y + 0.55, -8, 28, 2.0, 26, '#e2d4b8');
      boxAt(S, fr, 0, y + 2.55, -3, 18, 5.4, 14, cream);
      for (let i = 0; i < 5; i++) {
        for (const side of [-1, 1]) {
          boxAt(S, fr, side * 8.2, y + 2.55, -3 + (i - 2) * 3.1, 0.6, 4.8, 0.6, '#d8c6a2');
        }
      }
      boxAt(S, fr, 0, y + 7.95, -3, 19, 0.65, 15, '#c9b28b');
      boxAt(S, fr, 0, y + 8.6, -3, 17, 0.5, 13, red);
      boxAt(S, fr, 0, y + 2.55, -12, 10, 7.4, 10, cream);
      boxAt(S, fr, 0, y + 2.55, -6.6, 3.2, 4.8, 0.3, '#42332a');
      boxAt(S, fr, 0, y + 14.0, -12, 10.4, 0.6, 10.4, '#c9b28b');
      let ty = y + 14.6;
      const tiers: Array<[number, number]> = [
        [9.4, 2.8],
        [8.2, 2.7],
        [7.0, 2.6],
        [5.8, 2.5],
        [4.6, 2.3],
        [3.4, 2.1],
        [2.2, 1.7],
      ];
      tiers.forEach(([w, h], i) => {
        boxAt(S, fr, 0, ty, -12, w, h, w, i % 2 === 0 ? '#f4ead6' : '#e9d6b6');
        boxAt(S, fr, 0, ty + h - 0.2, -12, w + 0.4, 0.24, w + 0.4, i % 2 === 0 ? red : '#e0b84c');
        ty += h;
      });
      S.cylinder(fr.at(0, -12).x, ty, -fr.at(0, -12).s, 1.7, 1.5, 0.55, 10, '#e0b84c');
      S.cylinder(fr.at(0, -12).x, ty + 0.55, -fr.at(0, -12).s, 0.8, 0.2, 1.0, 8, '#f0e6d0', false);
      S.sphere(fr.at(0, -12).x, ty + 1.9, -fr.at(0, -12).s, 0.42, 3, 6, '#e0b84c');
      // Side domes over the hall ends.
      for (const r of [-7.4, 7.4]) {
        const p = fr.at(r, -3);
        S.cylinder(p.x, y + 8.6, -p.s, 2.1, 1.8, 0.9, 10, '#f4ead6');
        S.cylinder(p.x, y + 9.5, -p.s, 1.8, 0.3, 2.2, 10, '#f1e2c4', false);
      }
      // Flags on the sanctum.
      S.cylinder(fr.at(0, -16).x, y + 21.8, -fr.at(0, -16).s, 0.08, 0.06, 6.0, 5, '#7a6a55');
      boxAt(S, fr, 1.1, y + 26.4, -16, 2.2, 1.4, 0.06, '#f08a1c');
      // Dharamshala blocks along the courtyard sides.
      for (const side of [-1, 1]) {
        boxAt(S, fr, side * 24.5, y + 0.55, -6, 8, 5.6, 26, '#ece0c6');
        boxAt(S, fr, side * 20.9, y + 0.55, -6, 0.7, 5.1, 24, '#d8c8a8');
        boxAt(S, fr, side * 24.5, y + 6.15, -6, 8.8, 0.5, 27, '#b9a37e');
        for (let i = -3; i <= 3; i++) {
          boxAt(S, fr, side * 20.45, y + 1.8, -6 + i * 3.4, 0.12, 1.4, 1.4, '#3f4b56');
        }
      }
      // Temple lamps (static warm boxes).
      for (const r of [-12, 12]) {
        for (const f of [13.5, 22]) {
          const p = fr.at(r, f);
          S.cylinder(p.x, y + 0.55, -p.s, 0.2, 0.16, 1.9, 5, '#7a6a55');
          boxAt(builders.glow, fr, r, y + 2.35, f, 0.38, 0.38, 0.38, '#ffe0a4');
        }
      }
      break;
    }
    case 'flyover_piprali':
    case 'flyover_fatehpur': {
      const width = 11.2;
      const height = width / 4;
      const baseY = y;
      for (const side of [-1, 1]) {
        boxAt(S, fr, side * width * 0.32, baseY, 0, 0.3, 5.6, 0.3, '#5e666e');
        boxAt(S, fr, side * width * 0.32, baseY, 0, 0.5, 0.4, 0.5, '#8b9197');
      }
      boxAt(S, fr, 0, baseY, 0, width + 0.6, 0.35, 0.35, '#5e666e', '#6e767e');
      // Blue direction board with white arrow blocks.
      boxAt(S, fr, 0, baseY + 2.7, -0.05, width + 0.3, height + 0.3, 0.14, '#1b3f7c');
      signAt(SG, fr, 0, baseY + 2.7 + height / 2, 0.05, width, height, l.label);
      for (const r of [-3.4, -2.5, -1.6]) {
        boxAt(S, fr, r, baseY + 1.65, 0.06, 0.65, 0.9, 0.06, '#ffffff');
      }
      boxAt(S, fr, -2.5, baseY + 1.5, 0.06, 0.9, 0.34, 0.06, '#ffffff');
      break;
    }
    case 'market_gate': {
      const baseY = y;
      for (const side of [-1, 1]) {
        boxAt(S, fr, side * 4.2, baseY, 0, 1.3, 6.4, 1.3, '#c08a62');
        boxAt(S, fr, side * 4.2, baseY + 6.4, 0, 1.7, 0.5, 1.7, '#e3b98c');
      }
      boxAt(S, fr, 0, baseY + 5.5, 0, 11, 0.7, 1.4, '#c08a62');
      boxAt(S, fr, 0, baseY + 6.2, 0, 11.6, 0.5, 1.7, '#e3b98c');
      signAt(SG, fr, 0, baseY + 5.85, 0.72, 9.0, 2.25, 'SUBHASH CHOWK');
      break;
    }
    case 'warehouse_hq':
    default: {
      boxAt(S, fr, 0, y, 0, 42, 10, 26, '#9ca3a8');
      boxAt(S, fr, 0, y + 10, 0, 43, 0.6, 27, '#7f8a92');
      for (let i = -2; i <= 2; i++) {
        boxAt(S, fr, i * 7.8, y, 13.08, 5.2, 5.4, 0.25, '#3d4349');
        boxAt(S, fr, i * 7.8, y + 5.6, 13.12, 5.8, 0.45, 0.3, '#c9ced3');
      }
      signAt(SG, fr, 0, y + 8.2, 13.15, 10.4, 2.6, 'RIICO STORAGE');
      // Storage yard with containers and tanks.
      const colors = ['#b4532a', '#2f6f8f', '#6b7280', '#8b6b2e', '#3f6b4f'];
      for (let i = 0; i < 5; i++) {
        boxAt(S, fr, -24 + i * 7.2, y, 20, 6.2, 2.7, 2.5, colors[i % colors.length]);
        if (i % 2 === 0) boxAt(S, fr, -24 + i * 7.2, y + 2.7, 20, 6.2, 2.7, 2.5, colors[(i + 2) % colors.length]);
      }
      for (const r of [18, 25]) {
        const p = fr.at(r, -12);
        S.cylinder(p.x, y, -p.s, 3.2, 3.2, 7.5, 12, '#c4c8ca');
        S.cylinder(p.x, y + 7.5, -p.s, 3.2, 0.4, 1.2, 12, '#9aa0a4', false);
      }
      break;
    }
  }
}

// ---------------------------------------------------------------------------------
// Wind turbines
// ---------------------------------------------------------------------------------

function buildTurbines(
  structures: WorldMeshBuilder,
  materials: WorldMaterials,
): Array<{ mesh: THREE.Mesh; speed: number; phase: number }> {
  const rotors: Array<{ mesh: THREE.Mesh; speed: number; phase: number }> = [];
  // One shared rotor geometry: hub plus three tapered blades in the XY plane.
  const bladeParts: THREE.BufferGeometry[] = [];
  const hub = new WorldMeshBuilder();
  hub.box(0, -0.9, -0.9, 1.8, 1.8, 1.8, '#eceff1');
  bladeParts.push(hub.toGeometry());
  const baseBlade = new WorldMeshBuilder();
  baseBlade.box(0, 0.8, -0.22, 1.9, 9.2, 0.44, '#f1f3f4', 0, '#ffffff');
  baseBlade.box(0, 10.0, -0.17, 1.25, 6.2, 0.34, '#eef0f1');
  baseBlade.box(0, 16.2, -0.12, 0.55, 2.4, 0.24, '#e8ebed');
  const single = baseBlade.toGeometry();
  for (let k = 0; k < 3; k++) {
    const g = single.clone();
    g.rotateZ((k * Math.PI * 2) / 3);
    bladeParts.push(g);
  }
  single.dispose();
  const merged = mergeGeometries(bladeParts, false);
  for (const part of bladeParts) part.dispose();
  if (!merged) throw new Error('Could not build wind turbine rotor geometry');
  merged.computeBoundingSphere();

  for (const turbine of WIND_TURBINES) {
    const { x, s, y, height } = turbine;
    const z = -s;
    structures.cylinder(x, y - 0.5, z, 3.0, 1.55, height + 0.5, 10, '#e7eaec');
    // Red aviation band near the top.
    structures.cylinder(x, y + height - 5.5, z, 1.85, 1.7, 2.0, 10, '#c0392b', false);
    // Nacelle.
    structures.box(x, y + height - 0.9, z, 2.2, 2.0, 4.2, '#eceff1', 0.35);
    const rotor = new THREE.Mesh(merged, materials.turbine);
    rotor.position.set(x + 1.4, y + height + 0.1, z - 0.4);
    rotor.rotation.z = turbine.phase;
    rotor.castShadow = false;
    rotor.receiveShadow = false;
    rotor.name = `turbine-rotor-${turbine.id}`;
    rotor.userData.speed = turbine.speed;
    rotor.userData.phase = turbine.phase;
    rotors.push({ mesh: rotor, speed: turbine.speed, phase: turbine.phase });
  }
  return rotors;
}

// ---------------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------------

export function buildStaticWorld(
  network: RoadNetwork,
  materials: WorldMaterials,
): StaticWorld {
  const group = new THREE.Group();
  group.name = 'sikar-static';

  const terrainBuilder = new WorldMeshBuilder();
  const terrainGeometry = buildTerrain(network);
  const terrainMesh = new THREE.Mesh(terrainGeometry, materials.terrain);
  terrainMesh.name = 'terrain';
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);

  const asphalt = new WorldMeshBuilder();
  const dirt = new WorldMeshBuilder();
  const paint = new WorldMeshBuilder();
  const structures = new WorldMeshBuilder();
  const signs = new WorldMeshBuilder();
  const clock = new WorldMeshBuilder();
  const glow = new WorldMeshBuilder();

  buildRoads(network, asphalt, dirt, paint, structures, signs);

  const landmarkBuilders = { structures, signs, clock, glow };
  for (const landmark of SIKAR_LANDMARKS) addLandmark(landmarkBuilders, landmark);

  const rotors = buildTurbines(structures, materials);

  const meshes: THREE.Mesh[] = [];
  const addMesh = (builder: WorldMeshBuilder, material: THREE.Material, name: string, signGeometry = false, shadows = true): void => {
    if (builder.isEmpty) return;
    const geometry = signGeometry ? builder.toSignGeometry() : builder.toGeometry();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    meshes.push(mesh);
  };

  addMesh(asphalt, materials.asphalt, 'roads-asphalt', false, false);
  addMesh(dirt, materials.dirt, 'roads-dirt', false, false);
  addMesh(paint, materials.paint, 'road-markings', false, false);
  addMesh(structures, materials.solid, 'structures-landmarks', false, true);
  addMesh(signs, materials.signs, 'signs', true, false);
  addMesh(clock, materials.clock, 'clock-faces', true, false);
  addMesh(glow, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 'landmark-glow', false, false);
  void terrainBuilder;

  for (const rotor of rotors) group.add(rotor.mesh);

  let triangles = 0;
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry.index) triangles += mesh.geometry.index.count / 3;
    else if (mesh.isMesh) triangles += (mesh.geometry.getAttribute('position')?.count ?? 0) / 3;
  });

  return {
    group,
    rotors,
    triangles,
    dispose(): void {
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry.dispose();
          if (mesh.name === 'landmark-glow') {
            const mat = mesh.material as THREE.Material;
            mat.dispose();
          }
        }
      });
      group.removeFromParent();
      group.clear();
    },
  };
}
