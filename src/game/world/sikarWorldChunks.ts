import * as THREE from 'three';
import type { RoadNetwork } from './roadGraph';
import type { WorldMaterials } from './sikarWorldMaterials';
import { WorldMeshBuilder } from './sikarWorldGeometry';
import type {
  BuildingPlacement,
  PropPlacement,
  WorldPlacements,
} from './sikarWorldPlacements';

/**
 * Builds the scenery group for one 400 m world chunk: generic buildings, roadside props,
 * street furniture, construction equipment, fields, trees and rocks. Each chunk merges its
 * content into a few meshes that share the world materials, so streaming a chunk in or out
 * changes only a few draw calls.
 */

interface LocalFrame {
  x: number;
  s: number;
  rotY: number;
  facing: number;
  at(right: number, fwd: number): { x: number; s: number };
}

function localFrame(x: number, s: number, facing: number): LocalFrame {
  const fx = Math.sin(facing);
  const fs = Math.cos(facing);
  const rx = Math.cos(facing);
  const rs = -Math.sin(facing);
  return {
    x,
    s,
    rotY: -facing,
    facing,
    at(right: number, fwd: number) {
      return { x: x + rx * right + fx * fwd, s: s + rs * right + fs * fwd };
    },
  };
}

function lbox(
  b: WorldMeshBuilder,
  fr: LocalFrame,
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

function hashKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

/** Density filter: full density keeps everything, low density keeps a deterministic half. */
export function densityAllows(key: string, density: number): boolean {
  if (density >= 0.999) return true;
  const threshold = density < 0.75 ? 0.5 : 0.85;
  return hashKey(key) < threshold;
}

const WINDOW_DARK = '#26313d';
const GLASS_DARK = '#2b3944';

function drawBuilding(
  solid: WorldMeshBuilder,
  signs: WorldMeshBuilder,
  p: BuildingPlacement,
): void {
  const fr = localFrame(p.x, p.s, p.facing);
  const { w, d, h, wall, trim, roof } = p;
  const y = p.y;
  // Stone plinth (also hides small terrain steps).
  lbox(solid, fr, 0, y - 0.45, 0, w + 0.5, 0.55, d + 0.5, '#8f8474');
  lbox(solid, fr, 0, y, 0, w, h, d, wall);

  const floorH = h / Math.max(1, p.floors);
  const cols = Math.min(4, Math.max(1, Math.round(w / 3.8)));
  const doorR = -w * 0.22;

  if (p.style === 'old' || p.style === 'market') {
    // Shekhawati-style painted bands, jharokha balconies and parapet.
    lbox(solid, fr, 0, y + h, 0, w + 0.3, 0.28, d + 0.3, roof);
    lbox(solid, fr, 0, y + h + 0.28, d / 2, w + 0.3, 0.42, 0.28, trim);
    lbox(solid, fr, 0, y + h + 0.28, -d / 2, w + 0.3, 0.42, 0.28, trim);
    lbox(solid, fr, w / 2, y + h + 0.28, 0, 0.28, 0.42, d + 0.3, trim);
    lbox(solid, fr, -w / 2, y + h + 0.28, 0, 0.28, 0.42, d + 0.3, trim);
    for (let f = 1; f < p.floors; f++) {
      const fy = y + f * floorH;
      lbox(solid, fr, 0, fy - 0.09, d / 2 + 0.04, w + 0.06, 0.2, 0.14, trim);
      lbox(solid, fr, w / 2 + 0.04, fy - 0.09, 0, 0.14, 0.2, d, trim);
      lbox(solid, fr, -w / 2 - 0.04, fy - 0.09, 0, 14 - 14, 0.2, d, trim);
      for (let c = 0; c < cols; c++) {
        const r = -w / 2 + ((c + 0.5) / cols) * w;
        lbox(solid, fr, r, fy + 0.75, d / 2 + 0.03, 1.05, 1.3, 0.12, WINDOW_DARK);
        lbox(solid, fr, r, fy + 0.66, d / 2 + 0.1, 1.3, 0.13, 0.16, trim);
      }
    }
    // Painted frieze above the ground floor.
    lbox(solid, fr, 0, y + floorH - 0.5, d / 2 + 0.05, w * 0.9, 0.42, 0.12, trim);
    // Ground floor doorway and one shop window.
    lbox(solid, fr, doorR, y, d / 2 + 0.04, 1.35, 2.35, 0.14, '#3a2a1f');
    lbox(solid, fr, w * 0.18, y + 0.85, d / 2 + 0.04, w * 0.32, 1.25, 0.14, WINDOW_DARK);
    if (p.balcony && p.floors >= 2) {
      lbox(solid, fr, 0, y + floorH - 0.14, d / 2 + 0.55, w * 0.56, 0.18, 1.0, trim);
      lbox(solid, fr, 0, y + floorH + 0.04, d / 2 + 1.0, w * 0.56, 0.55, 0.09, '#6b4a32');
    }
    if (p.chhatri && w >= 9) {
      const r = w / 2 - 2.0;
      const f = -d / 2 + 2.0;
      const c = fr.at(r, f);
      solid.box(c.x, y + h + 0.56, -c.s, 2.3, 0.16, 2.3, trim, fr.rotY);
      for (const [dr, df] of [
        [-0.85, -0.85],
        [0.85, -0.85],
        [-0.85, 0.85],
        [0.85, 0.85],
      ] as const) {
        lbox(solid, fr, r + dr, y + h + 0.72, f + df, 0.22, 1.2, 0.22, '#f0d9b8');
      }
      solid.cone(c.x, y + h + 1.92, -c.s, 1.45, 1.25, roof, 8);
    }
  } else if (p.style === 'modern') {
    lbox(solid, fr, 0, y + h, 0, w + 0.3, 0.35, d + 0.3, roof);
    // Parapet.
    lbox(solid, fr, 0, y + h + 0.35, d / 2, w + 0.3, 0.5, 0.25, trim);
    lbox(solid, fr, 0, y + h + 0.35, -d / 2, w + 0.3, 0.5, 0.25, trim);
    lbox(solid, fr, w / 2, y + h + 0.35, 0, 0.25, 0.5, d + 0.3, trim);
    lbox(solid, fr, -w / 2, y + h + 0.35, 0, 0.25, 0.5, d + 0.3, trim);
    for (let f = 1; f < p.floors; f++) {
      const fy = y + f * floorH;
      lbox(solid, fr, 0, fy - 0.1, d / 2 + 0.04, w + 0.06, 0.26, 0.14, trim);
      lbox(solid, fr, 0, fy + 0.85, d / 2 + 0.03, w * 0.82, 1.3, 0.12, GLASS_DARK);
    }
    // Vertical accent piers and a glass stair core.
    lbox(solid, fr, -w / 2 + 0.55, y, d / 2 + 0.09, 0.75, h, 0.22, trim);
    lbox(solid, fr, w / 2 - 0.55, y, d / 2 + 0.09, 0.75, h, 0.22, trim);
    lbox(solid, fr, w * 0.26, y, d / 2 + 0.03, 2.0, floorH + 1.0, 0.14, WINDOW_DARK);
    lbox(solid, fr, -w * 0.3, y, d / 2 + 0.04, 2.5, 2.7, 0.15, '#1f2c38');
    lbox(solid, fr, -w * 0.3, y + 2.7, d / 2 + 1.0, 3.3, 0.22, 2.1, trim);
    if (p.floors >= 4) {
      // Rooftop tank and machines break up the skyline.
      const c = fr.at(w * 0.22, -d * 0.15);
      solid.cylinder(c.x, y + h + 0.35, -c.s, 1.15, 1.15, 1.9, 8, '#c6cfd5');
      lbox(solid, fr, -w * 0.2, y + h + 0.35, -d * 0.1, 2.4, 1.2, 1.8, '#9aa2a8');
    }
  } else if (p.style === 'warehouse') {
    lbox(solid, fr, 0, y + h, 0, w + 0.4, 0.5, d + 0.4, roof);
    // Roof ribs.
    const ribs = Math.max(2, Math.floor(w / 5));
    for (let i = 0; i < ribs; i++) {
      const r = -w / 2 + ((i + 0.5) / ribs) * w;
      lbox(solid, fr, r, y + h + 0.5, 0, 0.35, 0.2, d + 0.4, '#6e7880');
    }
    lbox(solid, fr, 0, y + h - 1.3, d / 2 + 0.05, w * 0.96, 0.9, 0.14, trim);
    const doors = Math.max(1, Math.min(3, Math.floor(w / 11)));
    for (let i = 0; i < doors; i++) {
      const r = -w / 2 + ((i + 0.5) / doors) * w;
      lbox(solid, fr, r, y, d / 2 + 0.06, 4.6, 5.2, 0.16, '#3f454b');
      lbox(solid, fr, r, y + 5.2, d / 2 + 0.1, 5.1, 0.34, 0.22, '#c9ced3');
    }
    lbox(solid, fr, 0, y, d / 2 + 1.25, w * 0.96, 0.62, 2.5, '#8e8a82');
    lbox(solid, fr, -w * 0.3, y + h + 0.5, d * 0.15, 1.6, 1.4, 1.6, '#8d949a');
  } else if (p.style === 'dhaba') {
    lbox(solid, fr, 0, y + h, 0, w + 0.3, 0.3, d + 0.3, roof);
    lbox(solid, fr, 0, y + h + 0.3, d / 2, w + 0.3, 0.4, 0.25, p.awning ?? trim);
    lbox(solid, fr, 0, y, d / 2 + 0.05, w * 0.7, 2.6, 0.15, '#3a2f26');
    lbox(solid, fr, 0, y + 2.45, d / 2 + 1.3, w * 0.88, 0.15, 2.6, p.awning ?? '#d97706');
    for (const r of [-w * 0.4, w * 0.4]) {
      lbox(solid, fr, r, y, d / 2 + 2.45, 0.12, 2.35, 0.12, '#6b5b4a');
    }
    lbox(solid, fr, w * 0.32, y + 0.8, d / 2 + 0.04, 1.6, 1.3, 0.12, WINDOW_DARK);
  } else {
    // House / village home.
    lbox(solid, fr, 0, y + h, 0, w + 0.3, 0.28, d + 0.3, roof);
    lbox(solid, fr, 0, y + h + 0.28, d / 2, w + 0.3, 0.4, 0.24, wall);
    lbox(solid, fr, 0, y + h + 0.28, -d / 2, w + 0.3, 0.4, 0.24, wall);
    lbox(solid, fr, w / 2, y + h + 0.28, 0, 0.24, 0.4, d + 0.3, wall);
    lbox(solid, fr, -w / 2, y + h + 0.28, 0, 0.24, 0.4, d + 0.3, wall);
    // Veranda slab, posts and door.
    lbox(solid, fr, 0, y + 2.45, d / 2 + 0.65, w * 0.78, 0.15, 1.3, '#c9b99c');
    for (const r of [-w * 0.36, w * 0.36]) {
      lbox(solid, fr, r, y, d / 2 + 1.22, 0.16, 2.45, 0.16, '#7a6550');
    }
    lbox(solid, fr, doorR, y, d / 2 + 0.04, 1.25, 2.2, 0.12, '#4a3424');
    for (let f = 0; f < p.floors; f++) {
      const wy = y + f * floorH + 1.0;
      const cols2 = Math.max(1, Math.min(3, Math.round(w / 4)));
      for (let c = 0; c < cols2; c++) {
        const r = w * 0.12 + ((c + 0.5) / cols2) * w * 0.6;
        if (f === 0 && r < 0) continue;
        lbox(solid, fr, r, wy, d / 2 + 0.03, 0.95, 1.15, 0.11, WINDOW_DARK);
      }
    }
    if (p.floors >= 2 || w >= 10) {
      lbox(solid, fr, w / 2 - 1.6, y + h + 0.68, -d / 2 + 1.5, 2.0, 1.7, 2.0, '#b9a789');
    }
    if (p.chhatri && w >= 9) {
      const c = fr.at(-w / 2 + 1.8, -d / 2 + 1.8);
      solid.box(c.x, y + h + 0.68, -c.s, 1.9, 0.14, 1.9, roof, fr.rotY);
      solid.cone(c.x, y + h + 1.6, -c.s, 1.25, 1.15, '#b3885d', 8);
    }
  }

  // Shop / landmark signboard on the fascia.
  if (p.shopSign) {
    const sh = Math.min(1.65, Math.max(1.0, w * 0.15));
    const sw = Math.min(w - 1.2, sh * 4);
    if (sw >= 2.0) {
      const sy = y + Math.min(h - sh / 2 - 0.4, p.style === 'old' || p.style === 'market' ? floorH + 0.35 : 3.85);
      lbox(solid, fr, 0, sy - sh / 2 - 0.12, d / 2 + 0.16, sw + 0.24, sh + 0.24, 0.14, '#2f2f2f');
      const sp = fr.at(0, d / 2 + 0.25);
      signs.sign(sp.x, sy, sp.s, sw, sh, p.facing, p.shopSign);
    }
    if (p.style === 'modern' && h >= 16) {
      const topH = 1.8;
      const topW = 7.2;
      const sp = fr.at(0, d / 2 + 0.18);
      lbox(solid, fr, 0, y + h + 0.95, d / 2 + 0.1, topW + 0.3, topH + 0.3, 0.16, '#2f2f2f');
      signs.sign(sp.x, y + h + 0.95 + topH / 2, sp.s, topW, topH, p.facing, p.shopSign);
    }
  }
  // Awning for old/market shops.
  if ((p.style === 'old' || p.style === 'market' || p.style === 'modern') && p.awning) {
    lbox(solid, fr, 0, y + 2.72, d / 2 + 0.7, w * 0.72, 0.13, 1.35, p.awning);
  }
}

function addPerson(
  b: WorldMeshBuilder,
  x: number,
  y: number,
  s: number,
  facing: number,
  shirt: string,
  pants: string,
  backpack: boolean,
): void {
  const fr = localFrame(x, s, facing);
  lbox(b, fr, -0.12, y, 0, 0.17, 0.82, 0.2, pants);
  lbox(b, fr, 0.12, y, 0, 0.17, 0.82, 0.2, pants);
  lbox(b, fr, 0, y + 0.8, 0, 0.46, 0.64, 0.28, shirt);
  if (backpack) lbox(b, fr, 0, y + 0.9, -0.2, 0.36, 0.48, 0.2, '#8a4b2a');
  const head = fr.at(0, 0);
  b.sphere(head.x, y + 1.61, -head.s, 0.165, 2, 5, '#a9744f');
  // Simple hair cap.
  lbox(b, fr, 0, y + 1.72, 0, 0.28, 0.08, 0.28, '#2b211a');
}

const SHIRTS = ['#c0392b', '#2e86c1', '#f1c40f', '#27ae60', '#8e44ad', '#e67e22', '#ecf0f1', '#34495e', '#16a085'];
const PANTS = ['#2c3e50', '#34495e', '#5d4037', '#1f2937', '#4b5563', '#6b7280'];

function drawStreetlight(solid: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  solid.cylinder(p.x, p.y, -p.s, 0.17, 0.12, 7.5, 6, '#555b60');
  solid.cylinder(p.x, p.y, -p.s, 0.28, 0.24, 0.5, 6, '#454a4e');
  const armSide = p.variant > 0 ? 1 : -1;
  lbox(solid, fr, armSide * 0.9, p.y + 7.3, 0, 1.8, 0.11, 0.11, '#5f666c');
  lbox(solid, fr, armSide * 1.75, p.y + 7.2, 0, 0.55, 0.16, 0.3, '#ffe3a8');
}

function drawBusStop(solid: WorldMeshBuilder, signs: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  lbox(solid, fr, 0, p.y, 0, 5.2, 0.12, 2.0, '#b7b1a5');
  for (const r of [-2.3, 2.3]) {
    lbox(solid, fr, r, p.y, -0.8, 0.16, 2.7, 0.16, '#3f5f78');
    lbox(solid, fr, r, p.y, 0.7, 0.16, 2.7, 0.16, '#3f5f78');
  }
  lbox(solid, fr, 0, p.y + 2.65, 0, 5.4, 0.16, 2.5, '#2e6fa3');
  lbox(solid, fr, 0, p.y + 0.5, -0.85, 4.6, 1.75, 0.12, '#d8e4ee');
  lbox(solid, fr, 0, p.y, -0.5, 3.8, 0.42, 0.5, '#8a6a45');
  lbox(solid, fr, 3.2, p.y, 0, 0.12, 3.2, 0.12, '#4d555b');
  lbox(solid, fr, 3.2, p.y + 2.6, 0, 2.0, 0.62, 0.1, '#0b5f95');
  const sp = fr.at(3.2, 0.09);
  signs.sign(sp.x, p.y + 2.91, sp.s, 2.1, 0.525, p.rot, 'BUS STOP');
}

function drawParkedAuto(solid: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  const yellow = p.variant === 0 ? '#f2c21a' : '#2f8f4e';
  lbox(solid, fr, 0, p.y + 0.32, 0, 1.32, 0.85, 1.95, yellow);
  lbox(solid, fr, 0, p.y + 1.55, 0.15, 1.44, 0.16, 2.05, '#1d1d1f');
  lbox(solid, fr, 0, p.y + 0.95, 0.95, 1.18, 0.6, 0.1, GLASS_DARK);
  lbox(solid, fr, 0, p.y, -0.68, 1.4, 0.52, 0.28, '#222224');
  lbox(solid, fr, 0, p.y + 0.98, 0.15, 1.2, 0.62, 0.08, '#3b4238');
  for (const r of [-0.6, 0.6]) {
    lbox(solid, fr, r, p.y, 1.12, 0.22, 0.5, 0.5, '#19191a');
    lbox(solid, fr, r, p.y, -1.12, 0.22, 0.5, 0.5, '#19191a');
  }
  lbox(solid, fr, 0, p.y, 1.35, 0.2, 0.36, 0.2, '#19191a');
  lbox(solid, fr, 0, p.y + 0.62, 0.99, 0.34, 0.22, 0.06, '#fff3c4');
}

function drawParkedBus(solid: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  const body = p.variant === 0 ? '#d8c9a8' : p.variant === 1 ? '#b93a2e' : '#2f6f4e';
  lbox(solid, fr, 0, p.y + 0.55, 0, 2.5, 2.85, 10.2, body);
  lbox(solid, fr, 0, p.y + 3.4, 0, 2.55, 0.28, 10.3, '#c9c4b8');
  lbox(solid, fr, 0, p.y + 3.68, 0, 1.8, 0.35, 5.0, '#8a6f52');
  for (const r of [-1.26, 1.26]) {
    lbox(solid, fr, r, p.y + 1.65, 0.3, 0.05, 0.95, 7.8, GLASS_DARK);
    lbox(solid, fr, r, p.y + 2.45, 0, 0.06, 0.22, 9.9, '#f2c14e');
  }
  lbox(solid, fr, 0, p.y + 1.45, 5.11, 2.2, 1.45, 0.08, GLASS_DARK);
  lbox(solid, fr, 0, p.y + 1.45, -5.11, 2.2, 1.05, 0.08, GLASS_DARK);
  lbox(solid, fr, 0, p.y + 0.25, 5.12, 2.4, 0.42, 0.14, '#3a3d40');
  for (const r of [-1.25, 1.25]) {
    for (const f of [-3.4, 3.1]) {
      lbox(solid, fr, r, p.y, f, 0.32, 1.0, 1.0, '#18191b');
    }
  }
}

function drawParkedTruck(solid: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  const cabColor = ['#d97706', '#b91c1c', '#1d4ed8'][p.variant % 3];
  lbox(solid, fr, 0, p.y + 0.55, -2.6, 2.35, 2.35, 2.0, cabColor);
  lbox(solid, fr, 0, p.y + 2.9, -2.6, 2.45, 0.35, 2.1, '#c9c4b8');
  lbox(solid, fr, 0, p.y + 1.7, -1.57, 2.05, 0.85, 0.08, GLASS_DARK);
  lbox(solid, fr, 0, p.y + 0.55, 1.25, 2.45, 2.55, 5.7, p.variant === 1 ? '#2f6d8c' : '#b7b2a4');
  lbox(solid, fr, 0, p.y + 3.15, 1.25, 2.55, 0.32, 5.8, '#7d8a92');
  lbox(solid, fr, 0, p.y + 0.5, 4.14, 2.4, 0.35, 0.12, '#2d3033');
  lbox(solid, fr, 0, p.y + 0.72, -3.63, 2.4, 1.1, 0.1, '#8a6b2b');
  for (const r of [-1.03, 1.03]) {
    for (const f of [-2.7, 1.6, 3.0]) {
      lbox(solid, fr, r, p.y, f, 0.36, 1.0, 1.0, '#161718');
    }
  }
}

function drawTruckLoader(solid: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  lbox(solid, fr, 0, p.y + 0.6, -2.3, 2.3, 2.2, 2.1, '#e0a21a');
  lbox(solid, fr, 0, p.y + 1.8, -1.23, 2.0, 0.8, 0.08, GLASS_DARK);
  lbox(solid, fr, 0, p.y + 2.8, -2.3, 1.1, 0.35, 0.6, '#f59e0b');
  lbox(solid, fr, 0, p.y + 0.75, 1.1, 2.4, 1.75, 4.2, '#c98f2e');
  lbox(solid, fr, 0, p.y + 2.5, 0.2, 2.3, 0.28, 3.2, '#7a6a52');
  for (const r of [-1.0, 1.0]) {
    for (const f of [-2.5, 1.3, 2.7]) {
      lbox(solid, fr, r, p.y, f, 0.36, 1.05, 1.05, '#161718');
    }
  }
}

function drawVendor(solid: WorldMeshBuilder, signs: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  const awning = p.color ?? '#c0392b';
  const w = 2.4;
  // Cart / table and wheels.
  lbox(solid, fr, 0, p.y + 0.45, 0, w, 0.75, 1.0, p.variant % 2 === 0 ? '#c9a06b' : '#9aa3a8');
  lbox(solid, fr, 0, p.y + 0.45, 0, w + 0.18, 0.12, 1.16, '#7c5a37', '#8d6841');
  for (const r of [-w * 0.36, w * 0.36]) {
    lbox(solid, fr, r, p.y, 0.6, 0.14, 0.55, 0.55, '#2a2520');
  }
  // Four awning posts and the canopy.
  for (const r of [-w * 0.52, w * 0.52]) {
    for (const f of [-0.62, 0.62]) {
      lbox(solid, fr, r, p.y, f, 0.08, 2.3, 0.08, '#5e4a34');
    }
  }
  lbox(solid, fr, 0, p.y + 2.25, 0, w + 0.45, 0.13, 1.75, awning);
  lbox(solid, fr, 0, p.y + 1.85, 0.72, w + 0.5, 0.32, 0.06, awning);
  // Goods: vegetable crates, steel pots or stacked steamers.
  if (p.variant % 3 === 0) {
    for (let i = 0; i < 3; i++) {
      lbox(solid, fr, -0.8 + i * 0.8, p.y + 1.22, 0.05, 0.68, 0.2, 0.62, ['#2f8f3e', '#d64528', '#e8a92a'][i]);
    }
  } else if (p.variant % 3 === 1) {
    for (let i = 0; i < 2; i++) {
      const c = fr.at(-0.55 + i * 1.1, 0);
      solid.cylinder(c.x, p.y + 1.22, -c.s, 0.3, 0.28, 0.3, 8, '#c9ced2');
      solid.cylinder(c.x, p.y + 1.52, -c.s, 0.27, 0.25, 0.2, 8, '#b9bec2');
    }
  } else {
    lbox(solid, fr, -0.55, p.y + 1.22, 0, 0.7, 0.34, 0.6, '#d4a017');
    lbox(solid, fr, 0.55, p.y + 1.22, 0, 0.68, 0.28, 0.55, '#8f1d1d');
  }
  // Small signboard above the awning.
  if (p.sign) {
    lbox(solid, fr, 0, p.y + 2.46, 0.1, 2.1, 0.62, 0.08, '#2b2b2b');
    const sp = fr.at(0, 0.16);
    signs.sign(sp.x, p.y + 2.77, sp.s, 1.95, 0.4875, p.rot, p.sign);
  }
}

function drawBarricade(solid: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  // A 2.4 m barrier placed across the closed lane boundary.
  for (const r of [-0.95, 0.95]) {
    lbox(solid, fr, r, p.y, 0, 0.12, 1.0, 0.5, '#3f4448');
  }
  const colors = ['#d22b22', '#f2f2ee', '#d22b22'];
  for (let i = 0; i < 3; i++) {
    lbox(solid, fr, -0.78 + i * 0.78, p.y + 0.42, 0, 0.76, 0.52, 0.16, colors[i], '#ffffff');
  }
  lbox(solid, fr, 0, p.y + 0.94, 0, 2.36, 0.1, 0.2, '#e6e6e0');
}

function drawCone(solid: WorldMeshBuilder, p: PropPlacement): void {
  lbox(solid, solid === solid ? localFrame(p.x, p.s, 0) : localFrame(p.x, p.s, 0), 0, p.y, 0, 0.46, 0.06, 0.46, '#2e2e2e');
  solid.cylinder(p.x, p.y + 0.05, -p.s, 0.22, 0.03, 0.68, 8, '#f26a1b', false);
  solid.cylinder(p.x, p.y + 0.32, -p.s, 0.13, 0.1, 0.13, 8, '#f4f1e6', false);
}

function drawWarningBoard(solid: WorldMeshBuilder, signs: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  for (const r of [-1.0, 1.0]) {
    lbox(solid, fr, r, p.y, 0, 0.1, 2.2, 0.1, '#4c5257');
  }
  lbox(solid, fr, 0, p.y + 1.35, -0.04, 3.2, 0.9, 0.1, '#2b2b2b');
  const sp = fr.at(0, 0.04);
  signs.sign(sp.x, p.y + 1.8, sp.s, 3.0, 0.75, p.rot, p.sign ?? 'ROAD WORK');
}

function drawMaterialPile(solid: WorldMeshBuilder, p: PropPlacement): void {
  const color = p.variant % 2 === 0 ? '#b08a5c' : '#8f8a80';
  solid.cylinder(p.x, p.y, -p.s, 1.85, 0.5, 1.05, 9, color);
  solid.sphere(p.x + 1.9, p.y + 0.22, -p.s + 0.4, 0.38, 2, 5, '#7b7468', 0.75);
  solid.sphere(p.x - 1.6, p.y + 0.2, -p.s - 0.7, 0.3, 2, 5, '#8d8578', 0.7);
}

function drawBillboard(solid: WorldMeshBuilder, signs: WorldMeshBuilder, p: PropPlacement): void {
  const fr = localFrame(p.x, p.s, p.rot);
  for (const r of [-2.6, 2.6]) {
    lbox(solid, fr, r, p.y, 0, 0.28, 5.6, 0.28, '#5f666c');
    lbox(solid, fr, r, p.y, 0, 0.6, 0.4, 0.6, '#7c8389');
  }
  lbox(solid, fr, 0, p.y + 4.9, -0.08, 9.4, 2.55, 0.16, '#2f3438');
  const sp = fr.at(0, 0.04);
  signs.sign(sp.x, p.y + 6.175, sp.s, 9.0, 2.25, p.rot, p.sign ?? 'SIKAR CITY');
}

function drawProp(
  solid: WorldMeshBuilder,
  signs: WorldMeshBuilder,
  foliage: WorldMeshBuilder,
  p: PropPlacement,
): void {
  switch (p.kind) {
    case 'streetlight':
      drawStreetlight(solid, p);
      return;
    case 'busstop':
      drawBusStop(solid, signs, p);
      return;
    case 'parked_auto':
      drawParkedAuto(solid, p);
      return;
    case 'parked_bus':
      drawParkedBus(solid, p);
      return;
    case 'parked_truck':
      drawParkedTruck(solid, p);
      return;
    case 'truck_loader':
      drawTruckLoader(solid, p);
      return;
    case 'vendor':
      drawVendor(solid, signs, p);
      return;
    case 'pedestrians': {
      const fr = localFrame(p.x, p.s, p.rot);
      const count = Math.max(1, Math.min(4, p.variant));
      for (let i = 0; i < count; i++) {
        const r = (i - (count - 1) / 2) * 0.85;
        const f = ((i * 37) % 5) * 0.18 - 0.36;
        const pos = fr.at(r, f);
        const shirt = SHIRTS[(i + p.variant * 3) % SHIRTS.length];
        const pants = PANTS[(i + p.variant) % PANTS.length];
        const facing = p.rot + Math.PI + ((i % 3) - 1) * 0.5;
        addPerson(solid, pos.x, p.y + 0.17, pos.s, facing, shirt, pants, i % 2 === 0);
      }
      return;
    }
    case 'watertank': {
      const fr = localFrame(p.x, p.s, p.rot);
      for (const r of [-1.5, 1.5]) {
        for (const f of [-1.5, 1.5]) {
          lbox(solid, fr, r, p.y - 0.3, f, 0.32, 4.2, 0.32, '#9aa0a4');
        }
      }
      const c = fr.at(0, 0);
      solid.cylinder(c.x, p.y + 3.8, -c.s, 2.5, 2.35, 3.1, 12, '#cfd6da');
      solid.cylinder(c.x, p.y + 6.9, -c.s, 2.55, 0.3, 0.9, 12, '#8f979c', false);
      lbox(solid, fr, 2.35, p.y + 0.1, 0, 0.35, 3.7, 0.12, '#5f676d');
      return;
    }
    case 'barricade':
      drawBarricade(solid, p);
      return;
    case 'cone':
      drawCone(solid, p);
      return;
    case 'warning_board':
      drawWarningBoard(solid, signs, p);
      return;
    case 'material_pile':
      drawMaterialPile(solid, p);
      return;
    case 'billboard':
      drawBillboard(solid, signs, p);
      return;
    case 'field': {
      const w = p.size ?? 70;
      const d = p.depth ?? 55;
      solid.box(p.x, p.y, -p.s, w, 0.16, d, p.color ?? '#8fa05a');
      // Low field bunds (earth ridges) along the field edges.
      solid.box(p.x, p.y + 0.16, -p.s + d / 2, w + 0.6, 0.22, 0.5, '#b59f78');
      solid.box(p.x, p.y + 0.16, -p.s - d / 2, w + 0.6, 0.22, 0.5, '#b59f78');
      return;
    }
    case 'tree': {
      const scale = p.size ?? 1;
      const y = p.y;
      foliage.cylinder(p.x, y, -p.s, 0.24 * scale, 0.16 * scale, 2.6 * scale, 5, '#6b543c');
      const leaf = ['#5f6d3d', '#6d7645', '#57653a', '#777048'][p.variant % 4];
      const leaf2 = ['#6d7a48', '#5a683c', '#687241', '#80794f'][p.variant % 4];
      if (p.variant === 1) {
        foliage.sphere(p.x, y + 4.3 * scale, -p.s, 2.1 * scale, 3, 5, leaf, 1.25);
        foliage.sphere(p.x + 0.9 * scale, y + 5.4 * scale, -p.s - 0.4, 1.35 * scale, 2, 5, leaf2, 1.1);
      } else if (p.variant === 2) {
        foliage.sphere(p.x, y + 4.0 * scale, -p.s, 2.5 * scale, 2, 5, leaf, 0.62);
        foliage.sphere(p.x - 1.5 * scale, y + 3.7 * scale, -p.s + 0.8, 1.6 * scale, 2, 5, leaf2, 0.66);
      } else if (p.variant === 3) {
        foliage.sphere(p.x, y + 3.4 * scale, -p.s, 1.7 * scale, 2, 5, leaf2, 0.9);
        foliage.sphere(p.x + 0.6 * scale, y + 4.6 * scale, -p.s + 0.3, 1.35 * scale, 2, 5, leaf, 0.85);
      } else {
        foliage.sphere(p.x, y + 4.1 * scale, -p.s, 2.35 * scale, 2, 5, leaf, 0.78);
        foliage.sphere(p.x + 1.3 * scale, y + 3.6 * scale, -p.s - 0.6, 1.45 * scale, 2, 5, leaf2, 0.72);
      }
      return;
    }
    case 'rock': {
      const s = p.size ?? 1.4;
      const color = ['#8d8275', '#7d7468', '#9a8d7d'][p.variant % 3];
      foliage.sphere(p.x, p.y + s * 0.35, -p.s, s, 2, 5, color, 0.72);
      if (s > 1.6) foliage.sphere(p.x + s * 0.8, p.y + s * 0.18, -p.s + 0.4, s * 0.55, 2, 4, color, 0.7);
      return;
    }
  }
}

export interface ChunkBuildResult {
  group: THREE.Group;
  triangles: number;
}

/** Builds one chunk's scenery group, or null when the chunk has no placements. */
export function buildChunkGroup(
  key: string,
  placements: WorldPlacements,
  network: RoadNetwork,
  materials: WorldMaterials,
  density: number,
): ChunkBuildResult | null {
  const solidBuilder = new WorldMeshBuilder();
  const signBuilder = new WorldMeshBuilder();
  const foliageBuilder = new WorldMeshBuilder();
  let any = false;

  for (const b of placements.buildings) {
    if (b.chunk !== key) continue;
    if (!densityAllows(b.key, density)) continue;
    drawBuilding(solidBuilder, signBuilder, b);
    any = true;
  }
  for (const p of placements.props) {
    if (p.chunk !== key) continue;
    if (!densityAllows(p.key, density)) continue;
    if (p.kind === 'tree' && !isClearForTree(network, p)) continue;
    drawProp(solidBuilder, signBuilder, foliageBuilder, p);
    any = true;
  }
  if (!any) return null;

  const group = new THREE.Group();
  group.name = `chunk-${key}`;
  const geometries: THREE.BufferGeometry[] = [];
  const addMesh = (builder: WorldMeshBuilder, material: THREE.Material, name: string, sign = false, shadows = true): void => {
    if (builder.isEmpty) return;
    const geometry = sign ? builder.toSignGeometry() : builder.toGeometry();
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${name}-${key}`;
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
  };
  addMesh(solidBuilder, materials.solid, 'buildings-props', false, true);
  addMesh(foliageBuilder, materials.foliage, 'foliage-rocks', false, false);
  addMesh(signBuilder, materials.signs, 'shop-signs', true, false);

  let triangles = 0;
  for (const mesh of group.children) {
    const m = mesh as THREE.Mesh;
    if (m.geometry.index) triangles += m.geometry.index.count / 3;
  }
  return { group, triangles };
}

function isClearForTree(network: RoadNetwork, p: PropPlacement): boolean {
  const hit = network.nearest(p.x, p.s, p.y);
  return !hit.found || hit.distance > hit.width / 2 + 3.5;
}

/** Disposes all geometry batches owned by a chunk group (shared materials stay alive). */
export function disposeChunkGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.geometry.dispose();
  });
  group.removeFromParent();
  group.clear();
}
