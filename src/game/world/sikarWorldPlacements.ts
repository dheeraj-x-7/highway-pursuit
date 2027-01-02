import { Rng } from '../core/Rng';
import type { RoadEdge, RoadNetwork } from './roadGraph';
import { terrainHeightAt, terrainRockiness } from './sikarTerrain';
import {
  SIKAR_LANDMARKS,
  WIND_TURBINES,
  getSikarNetwork,
  lateralRangeForEdge,
  regionAtPosition,
  type RegionId,
} from './sikarMap';
import { chunkKeyFor } from './worldChunks';

/**
 * Deterministic open-world placement data. Everything here is pure data generated from
 * the road network and fixed seeds so chunks can be built lazily and repeatably.
 * Rendering code consumes these lists; tests check road clearance and chunk coverage.
 */

export type BuildingStyle = 'old' | 'market' | 'modern' | 'house' | 'warehouse' | 'dhaba' | 'village';

export interface BuildingPlacement {
  key: string;
  chunk: string;
  x: number;
  s: number;
  y: number;
  /** Footprint width along the road, depth away from the road (meters). */
  w: number;
  d: number;
  h: number;
  /** World heading of the building front toward the road. */
  facing: number;
  wall: string;
  trim: string;
  roof: string;
  style: BuildingStyle;
  floors: number;
  shopSign?: string;
  awning?: string;
  balcony: boolean;
  chhatri: boolean;
  region: RegionId;
}

export type PropKind =
  | 'vendor'
  | 'pedestrians'
  | 'streetlight'
  | 'busstop'
  | 'tree'
  | 'rock'
  | 'field'
  | 'watertank'
  | 'parked_auto'
  | 'parked_bus'
  | 'parked_truck'
  | 'barricade'
  | 'cone'
  | 'warning_board'
  | 'material_pile'
  | 'truck_loader'
  | 'billboard';

export interface PropPlacement {
  key: string;
  chunk: string;
  kind: PropKind;
  x: number;
  s: number;
  y: number;
  /** Render/world facing heading. */
  rot: number;
  variant: number;
  sign?: string;
  color?: string;
  /** Radius/length scale for fields, billboards and other sized props. */
  size?: number;
  /** Secondary size (field depth). */
  depth?: number;
}

export interface WorldPlacements {
  buildings: BuildingPlacement[];
  props: PropPlacement[];
  /** Chunk keys that contain at least one placement. */
  chunkKeys: string[];
  counts: Record<string, number>;
}

const WORLD_SEED = 20270301;

const OLD_COLORS = ['#d9a066', '#e0b083', '#c97b5a', '#d8b48a', '#e6c9a0', '#b86b52', '#f0dcc0', '#cf8f6d'];
const OLD_TRIMS = ['#2f6f7a', '#35648a', '#9b4a2d', '#5a7b3b', '#b7872f', '#7a3045'];
const MODERN_COLORS = ['#d7d2c4', '#e6e0d0', '#c9cdd2', '#e3c7a6', '#f0e4cc', '#bcc4c9', '#d8c2a8', '#e8d7bd'];
const MODERN_TRIMS = ['#3c4a5a', '#1f5f8b', '#8a2f2f', '#2f6b4f', '#b7791f', '#4b3f72'];
const STATION_COLORS = ['#d8bb8e', '#e8d3ae', '#c98e6c', '#e5d6c2', '#d4a57c'];
const NAWAL_COLORS = ['#dcc7a4', '#e8dcc4', '#c9b594', '#d7b28a', '#e0c9a0', '#cdbfa8'];
const FATEH_COLORS = ['#d9c7a3', '#e6d8bb', '#cbb08a', '#e0c2a0'];
const VILLAGE_COLORS = ['#d8b98c', '#e3cba4', '#c79d72', '#e8dcc6', '#caa77d', '#d9c8ae'];
const WALL_COLORS = ['#9ca3a8', '#b3ada2', '#8b949a', '#a8a39a', '#9a8f84', '#b0b5b8'];
const ROOF_COLORS = ['#8c4a32', '#7a4230', '#6f6a63', '#8f3b2f', '#5d6970', '#9a5a3a'];

const SHOP_SIGNS_BY_REGION: Record<string, string[]> = {
  oldcity: [
    'KIRANA STORE',
    'SHARMA TEA STALL',
    'MISHTHAN BHANDAR',
    'GUPTA PHOTOCOPY',
    'BALAJI MEDICAL',
    'JAIN SWEETS',
    'LAXMI VEGETABLES',
    'SHREE RAM STORES',
    'HANUMAN TEA',
    'BALAJI MOBILE',
    'RAJASTHANI THALI',
    'PANI PURI',
    'CHAI & SNACKS',
    'AUTO STAND',
  ],
  station: [
    'MISHTHAN BHANDAR',
    'SHARMA TEA STALL',
    'SANGAM HOTEL',
    'AUTO STAND',
    'KIRANA STORE',
    'RAJASTHANI THALI',
    'POST OFFICE',
    'BANK',
    'BALAJI MEDICAL',
    'HANUMAN TEA',
  ],
  piprali: [
    'STUDENT MESS',
    'BOYS HOSTEL',
    'GIRLS HOSTEL',
    'GUPTA PHOTOCOPY',
    'STUDENT CAFE',
    'BALAJI MOBILE',
    'PANI PURI',
    'MOMOS & CHOWMEIN',
    'CHAI & SNACKS',
    'KIRANA STORE',
    'LAXMI VEGETABLES',
    'BANK',
    'PARKING',
    'GOVT COLLEGE',
  ],
  nawalgarh: [
    'KIRANA STORE',
    'SHARMA TEA STALL',
    'JAIN SWEETS',
    'AUTO REPAIR',
    'TIRE SHOP',
    'SANGAM HOTEL',
    'BALAJI MEDICAL',
    'STUDENT CAFE',
    'BOYS HOSTEL',
    'MOMOS & CHOWMEIN',
    'GOVT SCHOOL',
    'LAXMI VEGETABLES',
    'RAJASTHANI THALI',
  ],
  fatehpur: [
    'RAJASTHAN DHABA',
    'TIRE SHOP',
    'AUTO REPAIR',
    'KIRANA STORE',
    'SHREE RAM STORES',
    'HANUMAN TEA',
    'PETROL PUMP',
    'GOVT SCHOOL',
    'SHIV MANDIR',
    'POST OFFICE',
  ],
  industrial: ['AUTO REPAIR', 'TIRE SHOP', 'BANK', 'PARKING', 'KIRANA STORE', 'BALAJI MOBILE'],
  jeen: [
    'MISHTHAN BHANDAR',
    'SHARMA TEA STALL',
    'RAJASTHAN DHABA',
    'PANI PURI',
    'CHAI & SNACKS',
    'PARKING',
    'SHIV MANDIR',
    'KIRANA STORE',
  ],
  village: [
    'KIRANA STORE',
    'SHARMA TEA STALL',
    'HANUMAN TEA',
    'GOVT SCHOOL',
    'SHIV MANDIR',
    'LAXMI VEGETABLES',
    'AUTO STAND',
  ],
  jaipur: ['RAJASTHAN DHABA', 'PETROL PUMP', 'AUTO REPAIR', 'TIRE SHOP', 'SANGAM HOTEL', 'PARKING'],
  outer: ['KIRANA STORE', 'SHARMA TEA STALL', 'HANUMAN TEA'],
};

const VENDOR_SIGNS = ['PANI PURI', 'MOMOS & CHOWMEIN', 'CHAI & SNACKS', 'LAXMI VEGETABLES', 'VEGETABLE MARKET', 'JAIN SWEETS'];
const AWNING_COLORS = ['#c0392b', '#d97706', '#15803d', '#1d4ed8', '#b91c1c', '#0f766e', '#a16207'];

const LANDMARK_CLEARANCE: Record<string, number> = {
  ghanta_ghar: 30,
  railway_station: 62,
  milan: 22,
  district_court: 32,
  bus_stand: 26,
  allen: 52,
  gci: 30,
  matrix: 30,
  sanjay: 24,
  jawahar: 24,
  harshnath: 60,
  jeen_mata: 75,
  flyover_piprali: 12,
  flyover_fatehpur: 12,
  market_gate: 12,
  warehouse_hq: 40,
};

function nearLandmark(x: number, s: number, extra = 0): boolean {
  for (const l of SIKAR_LANDMARKS) {
    const r = (LANDMARK_CLEARANCE[l.id] ?? 16) + extra;
    if (Math.hypot(x - l.x, s - l.s) < r) return true;
  }
  return false;
}

/** True when a point is outside every road corridor by at least `margin` meters. */
export function isClearOfRoads(
  network: RoadNetwork,
  x: number,
  s: number,
  y: number,
  margin: number,
): boolean {
  const hit = network.nearest(x, s, y);
  if (!hit.found || !hit.edge) return true;
  if (hit.distance < hit.width / 2 + margin) return false;
  if (Math.abs(hit.y - y) > 3) return true;
  return true;
}

function footprintClear(
  network: RoadNetwork,
  x: number,
  s: number,
  w: number,
  d: number,
  facing: number,
  y: number,
  margin: number,
): boolean {
  // Check the center, the four corners and the mid edges of the footprint.
  const fx = Math.sin(facing);
  const fs = Math.cos(facing);
  const rx = Math.cos(facing);
  const rs = -Math.sin(facing);
  const locals: Array<[number, number]> = [
    [0, 0],
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [w / 2, d / 2],
    [-w / 2, d / 2],
    [0, -d / 2],
    [0, d / 2],
    [-w / 2, 0],
    [w / 2, 0],
  ];
  for (const [lr, lf] of locals) {
    const px = x + rx * lr + fx * lf;
    const ps = s + rs * lr + fs * lf;
    if (!isClearOfRoads(network, px, ps, y, margin)) return false;
  }
  return true;
}

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[rng.int(0, list.length - 1)];
}

function addBuilding(
  out: BuildingPlacement[],
  rng: Rng,
  network: RoadNetwork,
  opts: {
    x: number;
    s: number;
    y: number;
    w: number;
    d: number;
    h: number;
    facing: number;
    region: RegionId;
    style: BuildingStyle;
    wallPool: readonly string[];
    trimPool: readonly string[];
    roofPool: readonly string[];
    signChance: number;
    balconyChance: number;
    chhatriChance: number;
    margin: number;
  },
): boolean {
  const { x, s, y, w, d, facing } = opts;
  if (nearLandmark(x, s, 2)) return false;
  if (!footprintClear(network, x, s, w, d, facing, y, opts.margin)) return false;
  const floors = Math.max(1, Math.round(opts.h / 3.2));
  const signs = SHOP_SIGNS_BY_REGION[opts.region] ?? SHOP_SIGNS_BY_REGION.outer;
  const hasSign = rng.chance(opts.signChance);
  out.push({
    key: `b${out.length}`,
    chunk: chunkKeyFor(x, s),
    x,
    s,
    y,
    w,
    d,
    h: opts.h,
    facing,
    wall: pick(rng, opts.wallPool),
    trim: pick(rng, opts.trimPool),
    roof: pick(rng, opts.roofPool),
    style: opts.style,
    floors,
    shopSign: hasSign ? pick(rng, signs) : undefined,
    awning: rng.chance(0.55) ? pick(rng, AWNING_COLORS) : undefined,
    balcony: rng.chance(opts.balconyChance),
    chhatri: rng.chance(opts.chhatriChance),
    region: opts.region,
  });
  return true;
}

const STYLE_BY_REGION: Record<
  string,
  {
    wall: readonly string[];
    trim: readonly string[];
    roof: readonly string[];
    balcony: number;
    chhatri: number;
    sign: number;
  }
> = {
  oldcity: { wall: OLD_COLORS, trim: OLD_TRIMS, roof: ROOF_COLORS, balcony: 0.6, chhatri: 0.3, sign: 0.72 },
  station: { wall: STATION_COLORS, trim: OLD_TRIMS, roof: ROOF_COLORS, balcony: 0.35, chhatri: 0.12, sign: 0.6 },
  piprali: { wall: MODERN_COLORS, trim: MODERN_TRIMS, roof: ['#6b6f74', '#8d9499', '#5a6068'], balcony: 0.45, chhatri: 0.05, sign: 0.68 },
  nawalgarh: { wall: NAWAL_COLORS, trim: MODERN_TRIMS, roof: ROOF_COLORS, balcony: 0.35, chhatri: 0.1, sign: 0.58 },
  fatehpur: { wall: FATEH_COLORS, trim: OLD_TRIMS, roof: ROOF_COLORS, balcony: 0.25, chhatri: 0.08, sign: 0.5 },
  industrial: { wall: WALL_COLORS, trim: ['#4b5563', '#374151', '#1f2937'], roof: ['#7f8a92', '#6b7280', '#8b7f72'], balcony: 0.05, chhatri: 0, sign: 0.35 },
  jeen: { wall: VILLAGE_COLORS, trim: OLD_TRIMS, roof: ROOF_COLORS, balcony: 0.2, chhatri: 0.1, sign: 0.55 },
  village: { wall: VILLAGE_COLORS, trim: OLD_TRIMS, roof: ROOF_COLORS, balcony: 0.12, chhatri: 0.12, sign: 0.3 },
  jaipur: { wall: FATEH_COLORS, trim: OLD_TRIMS, roof: ROOF_COLORS, balcony: 0.15, chhatri: 0.05, sign: 0.6 },
  outer: { wall: VILLAGE_COLORS, trim: OLD_TRIMS, roof: ROOF_COLORS, balcony: 0.1, chhatri: 0.05, sign: 0.25 },
};

function regionStyle(region: RegionId) {
  return STYLE_BY_REGION[region] ?? STYLE_BY_REGION.outer;
}

/** Resolves the building row configuration from the edge's node regions. */
function edgeRowConfig(
  network: RoadNetwork,
  edge: RoadEdge,
): {
  style: BuildingStyle;
  rowChance: number;
  minH: number;
  maxH: number;
  minW: number;
  maxW: number;
  minD: number;
  maxD: number;
  gap: number;
  region: RegionId;
  margin: number;
} | null {
  if (edge.layer !== 'ground' || edge.noTraffic || edge.cls === 'dirt' || edge.cls === 'mountain' || edge.cls === 'ramp') {
    return null;
  }
  const from = network.getNode(edge.from);
  const to = network.getNode(edge.to);
  if (!from || !to) return null;
  const regions = [from.region, to.region];
  const region = (regions.includes(from.region) ? from.region : to.region) as RegionId;
  const edgeIn = (id: string): boolean => edge.id.includes(id);
  const world = (n: { x: number; s: number }): { x: number; s: number } => n;

  if (region === 'oldcity') {
    return { style: 'old', rowChance: 1, minH: 6.5, maxH: 12.5, minW: 7.5, maxW: 13, minD: 7, maxD: 11, gap: 0.4, region, margin: 1.2 };
  }
  if (region === 'station') {
    return { style: 'old', rowChance: 0.95, minH: 7, maxH: 14, minW: 9, maxW: 15, minD: 8, maxD: 12, gap: 0.6, region, margin: 1.2 };
  }
  if (region === 'piprali') {
    const h = (edge.cls === 'arterial' ? 15 : 10) + ((edge.id.length * 37) % 7);
    return { style: 'modern', rowChance: 0.96, minH: 10, maxH: Math.min(24, 14 + h * 8), minW: 10, maxW: 18, minD: 9, maxD: 15, gap: 1.0, region, margin: 1.2 };
  }
  if (region === 'nawalgarh') {
    return { style: 'modern', rowChance: 0.93, minH: 7, maxH: 17, minW: 9, maxW: 16, minD: 8, maxD: 13, gap: 0.8, region, margin: 1.2 };
  }
  if (region === 'fatehpur') {
    return { style: 'house', rowChance: 0.85, minH: 6, maxH: 11, minW: 9, maxW: 15, minD: 8, maxD: 12, gap: 1.2, region, margin: 1.2 };
  }
  if (region === 'industrial') {
    if (edgeIn('ind_') || edgeIn('industrial_jn') || edgeIn('ring_ne__ind_4')) {
      return { style: 'warehouse', rowChance: 0.8, minH: 7, maxH: 11, minW: 24, maxW: 38, minD: 16, maxD: 24, gap: 3.5, region, margin: 2.2 };
    }
    return { style: 'modern', rowChance: 0.85, minH: 8, maxH: 14, minW: 10, maxW: 16, minD: 9, maxD: 13, gap: 1.2, region, margin: 1.4 };
  }
  if (region === 'jeen') {
    if (edge.cls === 'country') {
      return { style: 'village', rowChance: 0.55, minH: 5, maxH: 9, minW: 8, maxW: 12, minD: 7, maxD: 10, gap: 1.6, region, margin: 1.4 };
    }
    return { style: 'house', rowChance: 0.8, minH: 6, maxH: 10, minW: 9, maxW: 14, minD: 8, maxD: 11, gap: 1.2, region, margin: 1.4 };
  }
  if (region === 'village') {
    // Country village roads get a few houses; the main clusters come later.
    if (edge.cls === 'country' || edge.cls === 'street') {
      return { style: 'village', rowChance: 0.32, minH: 4.5, maxH: 8, minW: 8, maxW: 13, minD: 7, maxD: 10, gap: 2.2, region, margin: 1.6 };
    }
    return null;
  }
  if (edge.cls === 'arterial' || edge.cls === 'street') {
    if (world(from).s < -250 || edge.cls === 'street') {
      return { style: 'dhaba', rowChance: 0.45, minH: 4.5, maxH: 8, minW: 10, maxW: 16, minD: 8, maxD: 12, gap: 2.4, region: 'jaipur', margin: 1.8 };
    }
    return null;
  }
  return null;
}

function addRoadsideBuildings(
  out: BuildingPlacement[],
  rng: Rng,
  network: RoadNetwork,
): void {
  for (const edge of network.edgeList) {
    const cfg = edgeRowConfig(network, edge);
    if (!cfg) continue;
    const sampled = network.getSample(edge.id);
    if (!sampled) continue;
    const margin = Math.max(14, edge.width * 1.1);
    const sides: Array<-1 | 1> = [1, -1];
    for (const side of sides) {
      let d = margin + rng.range(0, 3);
      let guard = 0;
      while (d < sampled.length - margin && guard++ < 120) {
        const w = rng.range(cfg.minW, cfg.maxW);
        const depth = rng.range(cfg.minD, cfg.maxD);
        const gap = rng.range(cfg.gap * 0.5, cfg.gap * 1.6);
        const centerD = d + w / 2;
        if (centerD > sampled.length - margin) break;
        const stepAlong = w + gap;
        if (!rng.chance(cfg.rowChance)) {
          d += stepAlong;
          continue;
        }
        const pt = network.pointAt(edge.id, centerD);
        const nx = Math.cos(pt.heading);
        const ns = -Math.sin(pt.heading);
        const lateral = edge.width / 2 + edge.sidewalk + 0.5 + depth / 2;
        const x = pt.x + nx * side * lateral;
        const s = pt.s + ns * side * lateral;
        const y = Math.abs(pt.y) > 0.01 ? terrainHeightAt(x, s) : 0;
        const facing = side > 0 ? pt.heading - Math.PI / 2 : pt.heading + Math.PI / 2;
        const styleCfg = regionStyle(cfg.region);
        let h = rng.range(cfg.minH, cfg.maxH);
        if (cfg.style === 'modern' && edge.cls === 'arterial') h = Math.min(24, h + 2);
        addBuilding(out, rng, network, {
          x,
          s,
          y,
          w: w + rng.range(-0.6, 0.8),
          d: depth,
          h,
          facing,
          region: cfg.region,
          style: cfg.style,
          wallPool: cfg.style === 'warehouse' ? WALL_COLORS : styleCfg.wall,
          trimPool: styleCfg.trim,
          roofPool: styleCfg.roof,
          signChance: cfg.style === 'warehouse' ? 0 : styleCfg.sign,
          balconyChance: cfg.style === 'old' || cfg.style === 'modern' ? styleCfg.balcony : 0.15,
          chhatriChance: styleCfg.chhatri,
          margin: cfg.margin,
        });
        d += stepAlong;
      }
    }
  }
}

function addVillageClusters(out: BuildingPlacement[], rng: Rng, network: RoadNetwork): void {
  const clusters: Array<{ x: number; s: number; count: number; radius: number; region: RegionId }> = [
    { x: -520, s: -260, count: 16, radius: 110, region: 'village' },
    { x: -650, s: -250, count: 10, radius: 80, region: 'village' },
    { x: -500, s: -110, count: 9, radius: 75, region: 'village' },
    { x: 640, s: -540, count: 16, radius: 110, region: 'village' },
    { x: 780, s: -400, count: 10, radius: 80, region: 'village' },
    { x: 900, s: -360, count: 8, radius: 70, region: 'village' },
    { x: 520, s: -1460, count: 8, radius: 70, region: 'jeen' },
    { x: -520, s: 560, count: 8, radius: 70, region: 'village' },
    { x: 650, s: 80, count: 5, radius: 60, region: 'nawalgarh' },
  ];
  const cfg = STYLE_BY_REGION.village;
  for (const cluster of clusters) {
    for (let i = 0; i < cluster.count; i++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = Math.sqrt(rng.next()) * cluster.radius;
      const x = cluster.x + Math.cos(angle) * radius;
      const s = cluster.s + Math.sin(angle) * radius;
      const terrainY = terrainHeightAt(x, s);
      if (terrainY > 22) continue;
      const w = rng.range(7, 13);
      const d = rng.range(6.5, 10);
      const facing = rng.range(0, Math.PI * 2);
      // Keep village houses flat: use the terrain height at the footprint center.
      const y = Math.max(terrainY, 0);
      addBuilding(out, rng, network, {
        x,
        s,
        y,
        w,
        d,
        h: rng.range(4.2, 8.2),
        facing,
        region: cluster.region,
        style: rng.chance(0.35) ? 'house' : 'village',
        wallPool: cfg.wall,
        trimPool: cfg.trim,
        roofPool: cfg.roof,
        signChance: 0.28,
        balconyChance: 0.1,
        chhatriChance: 0.14,
        margin: 1.6,
      });
    }
  }
}

function addHighwayDhabas(out: BuildingPlacement[], rng: Rng, network: RoadNetwork): void {
  const spots: Array<{ x: number; s: number; facing: number }> = [
    { x: 196, s: -1420, facing: 0.35 },
    { x: 286, s: -1510, facing: 0.35 },
    { x: 244, s: -1230, facing: -1.2 },
    { x: 380, s: -1740, facing: 0.42 },
    { x: 520, s: -1960, facing: 0.42 },
  ];
  const cfg = STYLE_BY_REGION.jaipur;
  for (const spot of spots) {
    addBuilding(out, rng, network, {
      x: spot.x,
      s: spot.s,
      y: 0,
      w: rng.range(12, 18),
      d: rng.range(9, 13),
      h: rng.range(4.5, 7.5),
      facing: spot.facing,
      region: 'jaipur',
      style: 'dhaba',
      wallPool: cfg.wall,
      trimPool: cfg.trim,
      roofPool: cfg.roof,
      signChance: 1,
      balconyChance: 0,
      chhatriChance: 0,
      margin: 2.4,
    });
  }
}

function makeProp(
  out: PropPlacement[],
  kind: PropKind,
  x: number,
  s: number,
  y: number,
  rot: number,
  variant = 0,
  extra: Partial<PropPlacement> = {},
): void {
  out.push({
    key: `p${out.length}`,
    chunk: chunkKeyFor(x, s),
    kind,
    x,
    s,
    y,
    rot,
    variant,
    ...extra,
  });
}

function addRoadProps(out: PropPlacement[], rng: Rng, network: RoadNetwork): void {
  const vendorRegions = new Set<string>(['oldcity', 'station', 'piprali', 'nawalgarh', 'jeen']);
  for (const edge of network.edgeList) {
    if (edge.layer !== 'ground' || edge.noTraffic) continue;
    const from = network.getNode(edge.from);
    const to = network.getNode(edge.to);
    if (!from || !to) continue;
    const region = (from.region === 'oldcity' || to.region === 'oldcity' ? 'oldcity' : from.region) as RegionId;
    const sampled = network.getSample(edge.id);
    if (!sampled) continue;
    const urban = edge.cls === 'market' || edge.cls === 'street' || edge.cls === 'arterial';
    const highway = edge.cls === 'highway';
    const country = edge.cls === 'country' || edge.cls === 'mountain';

    // Streetlights on lit corridors.
    if (urban || highway) {
      const spacing = edge.cls === 'market' ? 55 : edge.cls === 'street' ? 48 : 42;
      let side: -1 | 1 = 1;
      for (let d = 18; d < sampled.length - 12; d += spacing) {
        const pt = network.pointAt(edge.id, d);
        const nx = Math.cos(pt.heading);
        const ns = -Math.sin(pt.heading);
        const sidewalkOffset = edge.sidewalk > 0 ? edge.width / 2 + Math.max(0.8, edge.sidewalk - 0.5) : edge.width / 2 + 2.0;
        const lateral = side * sidewalkOffset;
        makeProp(out, 'streetlight', pt.x + nx * lateral, pt.s + ns * lateral, pt.y, pt.heading, side > 0 ? 0 : 1);
        side = side > 0 ? -1 : 1;
      }
    } else if (country && edge.cls === 'country' && rng.chance(0.35)) {
      const d = sampled.length * 0.5;
      const pt = network.pointAt(edge.id, d);
      const nx = Math.cos(pt.heading);
      const ns = -Math.sin(pt.heading);
      makeProp(out, 'streetlight', pt.x + nx * (edge.width / 2 + 2.2), pt.s + ns * (edge.width / 2 + 2.2), pt.y, pt.heading, 0);
    }

    if (!urban) continue;
    if (edge.sidewalk <= 0.5) continue;
    const allowVendors = vendorRegions.has(region) || (region === 'outer' && false);
    // Vendors and static pedestrians sit on the pavement, away from the drive bound.
    for (let d = 22; d < sampled.length - 22; d += 26 + rng.range(0, 18)) {
      if (allowVendors && rng.chance(edge.cls === 'market' ? 0.55 : region === 'piprali' || region === 'station' ? 0.4 : 0.26)) {
        const side: -1 | 1 = rng.chance(0.5) ? 1 : -1;
        const lateral = side * (edge.width / 2 + Math.max(1.4, edge.sidewalk * 0.62));
        const pt = network.pointAt(edge.id, d);
        const nx = Math.cos(pt.heading);
        const ns = -Math.sin(pt.heading);
        const x = pt.x + nx * lateral;
        const s = pt.s + ns * lateral;
        const variant = rng.int(0, 5);
        makeProp(out, 'vendor', x, s, pt.y, pt.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2), variant, {
          sign: VENDOR_SIGNS[variant % VENDOR_SIGNS.length],
          color: pick(rng, AWNING_COLORS),
        });
      }
      if (rng.chance(region === 'oldcity' || region === 'piprali' || region === 'station' ? 0.62 : 0.35)) {
        const side: -1 | 1 = rng.chance(0.5) ? 1 : -1;
        const lateral = side * (edge.width / 2 + Math.max(1.3, edge.sidewalk - 0.7));
        const pt = network.pointAt(edge.id, d + rng.range(4, 9));
        const nx = Math.cos(pt.heading);
        const ns = -Math.sin(pt.heading);
        const x = pt.x + nx * lateral;
        const s = pt.s + ns * lateral;
        makeProp(out, 'pedestrians', x, s, pt.y, pt.heading, rng.int(1, 4));
      }
    }
  }
}

function addFixedProps(out: PropPlacement[], rng: Rng, network: RoadNetwork): void {
  // Bus stops along main corridors.
  const busNodes: Array<{ node: string; side: -1 | 1; sign?: string }> = [
    { node: 'nawal_1', side: 1 },
    { node: 'nawal_2', side: -1 },
    { node: 'fatehpur_1', side: -1 },
    { node: 'jawahar_chowk', side: 1 },
    { node: 'piprali_circle', side: -1 },
    { node: 'jeen_1', side: 1 },
    { node: 'vill1_e', side: 1 },
    { node: 'jaipur_5', side: -1 },
  ];
  for (const item of busNodes) {
    const node = network.getNode(item.node);
    if (!node) continue;
    // Step a little into the nearest edge and offset to the roadside.
    const hit = network.nearest(node.x, node.s, node.y);
    if (!hit.found || !hit.edge) continue;
    const d = Math.min(network.edgeLength(hit.edge.id) - 4, Math.max(4, hit.d + (hit.d > network.edgeLength(hit.edge.id) / 2 ? -14 : 14)));
    const pt = network.pointAt(hit.edge.id, d);
    const nx = Math.cos(pt.heading);
    const ns = -Math.sin(pt.heading);
    const lateral = item.side * (hit.width / 2 + Math.max(1.4, hit.edge.sidewalk + 1.0));
    makeProp(out, 'busstop', pt.x + nx * lateral, pt.s + ns * lateral, pt.y, pt.heading, 0);
  }

  // Water tanks in villages and near industrial areas.
  for (const spot of [
    { x: -500, s: -300, y: terrainHeightAt(-500, -300) },
    { x: 620, s: -600, y: terrainHeightAt(620, -600) },
    { x: 870, s: -330, y: terrainHeightAt(870, -330) },
    { x: -560, s: 540, y: terrainHeightAt(-560, 540) },
    { x: 540, s: -1520, y: terrainHeightAt(540, -1520) },
    { x: 620, s: -90, y: 0 },
  ]) {
    makeProp(out, 'watertank', spot.x, spot.s, spot.y, rng.range(0, Math.PI), 0);
  }

  // Parked autos and buses around the station and bus stand.
  const busForecourt = network.getNode('st_bus');
  if (busForecourt) {
    makeProp(out, 'parked_bus', busForecourt.x - 12, busForecourt.s + 12, 0, 0.42, 0);
    makeProp(out, 'parked_bus', busForecourt.x + 8, busForecourt.s + 15, 0, -0.9, 1);
    for (let i = 0; i < 4; i++) {
      makeProp(out, 'parked_auto', busForecourt.x - 20 + i * 4.2, busForecourt.s + 2 + (i % 2) * 3, 0, 1.15, i % 2);
    }
  }
  const station = network.getNode('st_station');
  if (station) {
    for (let i = 0; i < 3; i++) {
      makeProp(out, 'parked_auto', station.x - 16 + i * 4, station.s + 4 + i * 2, 0, 2.2, i % 2);
    }
  }
  const ghanta = network.getNode('ghanta');
  if (ghanta) {
    makeProp(out, 'parked_auto', ghanta.x + 18, ghanta.s + 24, 0, -0.5, 0);
    makeProp(out, 'parked_auto', ghanta.x - 26, ghanta.s - 30, 0, 1.1, 1);
  }

  // Clapped-out trucks near dhabas, the service road and warehouses.
  for (const spot of [
    { x: 186, s: -1404, rot: 0.37 },
    { x: 276, s: -1540, rot: 0.37 },
    { x: 806, s: -186, rot: 1.2 },
    { x: 690, s: -382, rot: 1.6 },
    { x: 700, s: -324, rot: 0.1 },
    { x: 360, s: -1705, rot: 0.42 },
  ]) {
    if (!footprintClear(network, spot.x, spot.s, 8.5, 2.6, spot.rot, 0, 1.5)) continue;
    makeProp(out, 'parked_truck', spot.x, spot.s, 0, spot.rot, rng.int(0, 2));
  }

  // Highway billboards and dhaba boards facing the road.
  const billboards: Array<{ x: number; s: number; facing: number; sign: string }> = [
    { x: 120, s: -560, facing: Math.PI - 0.15, sign: 'SANGAM HOTEL' },
    { x: 176, s: -1130, facing: Math.PI - 0.18, sign: 'RAJASTHAN DHABA' },
    { x: 296, s: -1660, facing: Math.PI - 0.2, sign: 'PETROL PUMP' },
    { x: 215, s: -860, facing: -0.2, sign: 'BALAJI MOBILE' },
    { x: 80, s: -330, facing: Math.PI - 0.1, sign: 'WELCOME TO SIKAR' },
  ];
  for (const b of billboards) {
    if (!isClearOfRoads(network, b.x, b.s, 0, 4.0)) continue;
    makeProp(out, 'billboard', b.x, b.s, 0, b.facing, 0, { sign: b.sign });
  }

  // Construction sections: barricades along the closed lane boundary, cones, signs, piles.
  for (const edge of network.edgeList) {
    if (edge.condition !== 'construction') continue;
    const range = lateralRangeForEdge(edge);
    const side = edge.constructionSide ?? 1;
    const boundary = side > 0 ? range.max : range.min;
    const sampled = network.getSample(edge.id);
    if (!sampled) continue;
    for (let d = 9; d < sampled.length - 8; d += 8.2) {
      const pt = network.pointAt(edge.id, d);
      const nx = Math.cos(pt.heading);
      const ns = -Math.sin(pt.heading);
      const x = pt.x + nx * boundary;
      const s = pt.s + ns * boundary;
      makeProp(out, 'barricade', x, s, pt.y, pt.heading, 0, { color: side > 0 ? 'right' : 'left' });
    }
    // Taper cones from the normal road edge to the barricade line at both ends.
    const half = edge.width / 2;
    for (let i = 0; i < 6; i++) {
      const d = 6 + i * 4.2;
      const lateral = half + (boundary - half) * (i / 5);
      const pt = network.pointAt(edge.id, Math.min(d, sampled.length - 1));
      const nx = Math.cos(pt.heading);
      const ns = -Math.sin(pt.heading);
      makeProp(out, 'cone', pt.x + nx * lateral, pt.s + ns * lateral, pt.y, 0, 0);
      const d2 = sampled.length - 6 - i * 4.2;
      const pt2 = network.pointAt(edge.id, Math.max(d2, 0));
      const nx2 = Math.cos(pt2.heading);
      const ns2 = -Math.sin(pt2.heading);
      makeProp(out, 'cone', pt2.x + nx2 * lateral, pt2.s + ns2 * lateral, pt2.y, 0, 0);
    }
    // Warning boards at both ends facing oncoming traffic.
    for (const [d, sign, flip] of [
      [8, 'ROAD WORK', true],
      [9, 'DIVERSION', false],
      [sampled.length - 8, 'ROAD WORK', false],
      [sampled.length - 9, 'DIVERSION', true],
    ] as const) {
      const pt = network.pointAt(edge.id, Math.min(sampled.length - 1, Math.max(0, d)));
      const nx = Math.cos(pt.heading);
      const ns = -Math.sin(pt.heading);
      const lateral = boundary + side * 1.6;
      makeProp(out, 'warning_board', pt.x + nx * lateral, pt.s + ns * lateral, pt.y, pt.heading + (flip ? Math.PI : 0), 0, {
        sign,
      });
    }
    // Material piles and a parked construction vehicle on the closed side, outside the drive bound.
    for (let i = 0; i < 3; i++) {
      const d = sampled.length * (0.3 + i * 0.2);
      const pt = network.pointAt(edge.id, Math.min(sampled.length - 1, d));
      const nx = Math.cos(pt.heading);
      const ns = -Math.sin(pt.heading);
      const lateral = boundary + side * (2.6 + rng.range(0, 1.4));
      makeProp(out, 'material_pile', pt.x + nx * lateral, pt.s + ns * lateral, pt.y, rng.range(0, 6), i % 2);
    }
    const mid = network.pointAt(edge.id, sampled.length * 0.55);
    const nx = Math.cos(mid.heading);
    const ns = -Math.sin(mid.heading);
    const lat = boundary + side * 3.8;
    if (isClearOfRoads(network, mid.x + nx * lat, mid.s + ns * lat, mid.y, 1.2)) {
      makeProp(out, 'truck_loader', mid.x + nx * lat, mid.s + ns * lat, mid.y, mid.heading, 0);
    }
  }
}

function addVegetation(out: PropPlacement[], rng: Rng, network: RoadNetwork): void {
  // Trees: jittered grid over the whole map with region-based density.
  const step = 68;
  for (let x = -1350; x <= 1400; x += step) {
    for (let s = -2250; s <= 1800; s += step) {
      const jx = x + rng.range(-28, 28);
      const js = s + rng.range(-28, 28);
      const region = regionAtPosition(jx, js);
      const city = region === 'oldcity' || region === 'station' || region === 'piprali' || region === 'nawalgarh' || region === 'industrial';
      const chanceMap: Record<string, number> = {
        oldcity: 0.06,
        station: 0.08,
        piprali: 0.1,
        nawalgarh: 0.18,
        industrial: 0.22,
        fatehpur: 0.42,
        jaipur: 0.42,
        harsh: 0.55,
        jeen: 0.5,
        village: 0.52,
        outer: 0.55,
      };
      let chance = chanceMap[region] ?? 0.4;
      const y = terrainHeightAt(jx, js);
      if (region === 'jaipur' && js < -950) chance = 0.7;
      if (!rng.chance(chance)) continue;
      if (!isClearOfRoads(network, jx, js, y, city ? 5 : 7)) continue;
      if (nearLandmark(jx, js, 6)) continue;
      // Keep the windy mountain road corridor and steep crags mostly clear.
      if (terrainRockiness(jx, js) > 0.75 && rng.chance(0.6)) continue;
      const variant = rng.int(0, 3);
      makeProp(out, 'tree', jx, js, y, rng.range(0, Math.PI * 2), variant, {
        size: rng.range(0.75, 1.45),
      });
    }
  }

  // Very sparse city trees on wider streets.
  for (let i = 0; i < 70; i++) {
    const edge = network.edgeList[rng.int(0, network.edgeList.length - 1)];
    if (edge.layer !== 'ground' || edge.cls !== 'arterial' || edge.width < 12) continue;
    const sampled = network.getSample(edge.id);
    if (!sampled || sampled.length < 60) continue;
    const side: -1 | 1 = rng.chance(0.5) ? 1 : -1;
    const pt = network.pointAt(edge.id, rng.range(20, sampled.length - 20));
    const nx = Math.cos(pt.heading);
    const ns = -Math.sin(pt.heading);
    const lateral = side * (edge.width / 2 + edge.sidewalk + 2.4);
    const x = pt.x + nx * lateral;
    const s = pt.s + ns * lateral;
    if (!isClearOfRoads(network, x, s, 0, 2.5) || nearLandmark(x, s, 2)) continue;
    if (!rng.chance(0.5)) continue;
    makeProp(out, 'tree', x, s, 0, rng.range(0, Math.PI * 2), rng.int(0, 3), { size: rng.range(0.8, 1.2) });
  }

  // Rocks on the Harsh Parvat and Jeen Mata slopes.
  const rockStep = 82;
  for (let x = -820; x <= 1150; x += rockStep) {
    for (let s = -2280; s <= -1080; s += rockStep) {
      const jx = x + rng.range(-30, 30);
      const js = s + rng.range(-30, 30);
      const y = terrainHeightAt(jx, js);
      const rocky = terrainRockiness(jx, js);
      if (rocky < 0.12) continue;
      if (!rng.chance(0.25 + rocky * 0.5)) continue;
      if (!isClearOfRoads(network, jx, js, y, 4)) continue;
      if (nearLandmark(jx, js, 4)) continue;
      makeProp(out, 'rock', jx, js, y, rng.range(0, Math.PI * 2), rng.int(0, 3), {
        size: rng.range(0.8, 2.6),
      });
    }
  }
}

function addFields(out: PropPlacement[], rng: Rng, network: RoadNetwork): void {
  const boxes: Array<{ x0: number; x1: number; s0: number; s1: number }> = [
    { x0: -900, x1: -280, s0: -760, s1: 120 },
    { x0: 330, x1: 1120, s0: -1100, s1: -260 },
    { x0: 260, x1: 1180, s0: -1500, s1: -700 },
    { x0: -700, x1: 200, s0: 180, s1: 360 },
  ];
  const fieldColors = ['#8fa05a', '#a8a45e', '#b7a45c', '#86a05e', '#a39a68', '#b9a572'];
  for (const box of boxes) {
    for (let x = box.x0; x <= box.x1; x += 112) {
      for (let s = box.s0; s <= box.s1; s += 96) {
        const cx = x + rng.range(-20, 20);
        const cs = s + rng.range(-18, 18);
        const w = rng.range(62, 96);
        const d = rng.range(52, 82);
        const h0 = terrainHeightAt(cx - w / 2, cs - d / 2);
        const h1 = terrainHeightAt(cx + w / 2, cs - d / 2);
        const h2 = terrainHeightAt(cx - w / 2, cs + d / 2);
        const h3 = terrainHeightAt(cx + w / 2, cs + d / 2);
        const avg = (h0 + h1 + h2 + h3) / 4;
        if (Math.max(h0, h1, h2, h3) - Math.min(h0, h1, h2, h3) > 1.6) continue;
        if (avg > 14) continue;
        if (!footprintClear(network, cx, cs, w, d, 0, avg, 5)) continue;
        if (nearLandmark(cx, cs, 5)) continue;
        makeProp(out, 'field', cx, cs, avg - 0.12, 0, 0, { size: w, depth: d, color: pick(rng, fieldColors) });
      }
    }
  }
}

/** Small pure hash helper used only for deterministic edge variation. */
function hashEdge(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

let cached: WorldPlacements | null = null;

/** Generates (once) the deterministic scenery placement lists. */
export function getWorldPlacements(): WorldPlacements {
  if (cached) return cached;
  const network = getSikarNetwork();
  const rng = new Rng(WORLD_SEED);
  const buildings: BuildingPlacement[] = [];
  const props: PropPlacement[] = [];
  addRoadsideBuildings(buildings, rng, network);
  addVillageClusters(buildings, rng, network);
  addHighwayDhabas(buildings, rng, network);
  addRoadProps(props, rng, network);
  addFixedProps(props, rng, network);
  addVegetation(props, rng, network);
  addFields(props, rng, network);

  const chunkKeys = new Set<string>();
  for (const b of buildings) chunkKeys.add(b.chunk);
  for (const p of props) chunkKeys.add(p.chunk);
  // Turbine chunks always exist so the landscape is never empty around them.
  for (const turbine of WIND_TURBINES) chunkKeys.add(chunkKeyFor(turbine.x, turbine.s));

  const counts: Record<string, number> = {};
  for (const p of props) counts[p.kind] = (counts[p.kind] ?? 0) + 1;
  counts.buildings = buildings.length;
  counts.chunks = chunkKeys.size;
  counts.windturbines = WIND_TURBINES.length;
  counts.landmarks = SIKAR_LANDMARKS.length;
  counts.hashEdge = hashEdge('seed');
  cached = {
    buildings,
    props,
    chunkKeys: [...chunkKeys].sort(),
    counts,
  };
  return cached;
}

/** Test-only: clears the placement cache (deterministic seeds make it optional). */
export function resetWorldPlacementCacheForTests(): void {
  cached = null;
}

/** Exposed for tests: returns true when a building footprint is clear of every road. */
export function buildingFootprintIsClear(
  network: RoadNetwork,
  b: BuildingPlacement,
): boolean {
  return footprintClear(network, b.x, b.s, b.w, b.d, b.facing, b.y, 0.4);
}

/** Exposed for tests: construction props sit at or beyond the drivable boundary. */
export function constructionPropSides(network: RoadNetwork, props: readonly PropPlacement[]): number {
  let violations = 0;
  for (const edge of network.edgeList) {
    if (edge.condition !== 'construction') continue;
    const range = lateralRangeForEdge(edge);
    for (const prop of props) {
      if (prop.kind !== 'barricade') continue;
      const hit = network.nearest(prop.x, prop.s, prop.y);
      if (!hit.found || hit.edge?.id !== edge.id) continue;
      const limit = edge.constructionSide && edge.constructionSide > 0 ? range.max : range.min;
      if (edge.constructionSide && edge.constructionSide > 0) {
        if (hit.lateral < limit - 0.25) violations++;
      } else if (hit.lateral > limit + 0.25) {
        violations++;
      }
    }
  }
  return violations;
}
