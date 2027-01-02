import {
  RoadNetwork,
  type RoadEdgeInput,
  type RoadNodeInput,
  type RoadClass,
} from './roadGraph';
import { terrainHeightAt } from './sikarTerrain';

/**
 * Sikar-inspired open-world layout (Phase 3). Distances and positions are compressed
 * from public landmark coordinates and map information. Rough scale: the urban core is
 * built at about 1:3 to 1:4 of real distances; Harsh Parvat and Jeen Mata are compressed
 * to about 1:6 so the whole region remains a few minutes of driving. North is +s, east
 * is +x. See docs/MAP_DESIGN.md for sources and uncertainties.
 */

export type RegionId =
  | 'oldcity'
  | 'station'
  | 'piprali'
  | 'nawalgarh'
  | 'fatehpur'
  | 'jaipur'
  | 'harsh'
  | 'jeen'
  | 'village'
  | 'industrial'
  | 'outer';

export interface RegionInfo {
  id: RegionId;
  name: string;
  blurb: string;
  /** Ground tint (CSS hex) for the terrain in this area. */
  tint: string;
}

export const SIKAR_REGIONS: Record<RegionId, RegionInfo> = {
  oldcity: {
    id: 'oldcity',
    name: 'Old Sikar City',
    blurb: 'Ghanta Ghar, Subhash Chowk and the crowded old market lanes.',
    tint: '#b8997a',
  },
  station: {
    id: 'station',
    name: 'Station Road',
    blurb: 'Sikar Junction railway station, District Court and Milan Restaurant.',
    tint: '#b5a58c',
  },
  piprali: {
    id: 'piprali',
    name: 'Piprali Road',
    blurb: 'Coaching institutes, hostels and student food stalls.',
    tint: '#b6a78c',
  },
  nawalgarh: {
    id: 'nawalgarh',
    name: 'Nawalgarh Road',
    blurb: 'Commercial shops and residential streets toward Nawalgarh.',
    tint: '#b3a486',
  },
  fatehpur: {
    id: 'fatehpur',
    name: 'Fatehpur Road',
    blurb: 'West corridor with the Fatehpur Road flyover and village outskirts.',
    tint: '#b8a785',
  },
  jaipur: {
    id: 'jaipur',
    name: 'Jaipur Road',
    blurb: 'Long divided highway with service roads, dhabas and open land.',
    tint: '#b7a47f',
  },
  harsh: {
    id: 'harsh',
    name: 'Harsh Parvat',
    blurb: 'Rocky mountain road, wind turbines and Harshnath Temple.',
    tint: '#8e7c6b',
  },
  jeen: {
    id: 'jeen',
    name: 'Jeen Mata',
    blurb: 'Country road to the Jeen Mata temple complex and hill.',
    tint: '#9c8a6c',
  },
  village: {
    id: 'village',
    name: 'Villages',
    blurb: 'Farm fields, low houses, water tanks and dusty tracks.',
    tint: '#a99a6b',
  },
  industrial: {
    id: 'industrial',
    name: 'Industrial Area',
    blurb: 'Warehouses, workshops, storage yards and service roads.',
    tint: '#a69a86',
  },
  outer: {
    id: 'outer',
    name: 'Rajasthan Countryside',
    blurb: 'Open dry land and long country roads.',
    tint: '#b19f77',
  },
};

function N(
  id: string,
  x: number,
  s: number,
  region: RegionId,
  extra: Partial<RoadNodeInput> = {},
): RoadNodeInput {
  return { id, x, s, y: 0, region, ...extra };
}

/** Mountain node: elevation follows the natural terrain. */
function M(
  id: string,
  x: number,
  s: number,
  region: RegionId,
  extra: Partial<RoadNodeInput> = {},
): RoadNodeInput {
  return { id, x, s, y: terrainHeightAt(x, s) + 0.15, region, ...extra };
}

function E(
  from: string,
  to: string,
  cls: RoadClass,
  extra: Partial<RoadEdgeInput> = {},
): RoadEdgeInput {
  return { id: `${from}__${to}`, from, to, cls, ...extra };
}

const NODES: RoadNodeInput[] = [
  // ------------------------------------------------------------------ Old City
  N('ghanta', 0, 0, 'oldcity', {
    name: 'Ghanta Ghar / Subhash Chowk',
    junction: true,
  }),
  N('old_n1', 0, 85, 'oldcity'),
  N('old_n2', -20, 165, 'oldcity', { junction: true }),
  N('old_ne1', 100, 65, 'oldcity'),
  N('old_ne2', 155, 145, 'oldcity', { junction: true }),
  N('old_e1', 100, 0, 'oldcity'),
  N('old_e2', 190, 35, 'oldcity', { junction: true }),
  N('old_s1', 0, -85, 'oldcity'),
  N('old_s2', 25, -165, 'oldcity', { junction: true }),
  N('old_se1', 105, -60, 'oldcity'),
  N('old_se2', 175, -100, 'oldcity', { junction: true }),
  N('old_w1', -95, 10, 'oldcity'),
  N('old_w2', -185, 30, 'oldcity', { junction: true }),
  N('old_nw1', -85, 95, 'oldcity'),
  N('old_nw2', -140, 165, 'oldcity'),
  N('old_sw1', -95, -75, 'oldcity'),
  N('old_sw2', -175, -140, 'oldcity'),

  // --------------------------------------------------------------- Station Road
  N('st_court', 270, 100, 'station', {
    name: 'District Court Chowk',
    junction: true,
  }),
  N('st_milan', 340, 160, 'station', { name: 'Milan Chowk' }),
  N('st_station_jn', 410, 225, 'station', { junction: true }),
  N('st_station', 455, 268, 'station', { name: 'Sikar Junction' }),
  N('st_bus', 375, 255, 'station', { name: 'Sikar Bus Stand', junction: true }),

  // ------------------------------------------------------------- Piprali Road
  N('piprali_0', 70, 250, 'piprali', { junction: true }),
  N('piprali_west', 60, 430, 'piprali'),
  N('piprali_jn1', 150, 365, 'piprali', { junction: true }),
  N('jawahar_chowk', 215, 470, 'piprali', {
    name: 'Jawaharji Pandya Chowk',
    junction: true,
  }),
  N('gci_chowk', 255, 600, 'piprali', { name: 'Gurukripa Chowk', junction: true }),
  N('matrix_chowk', 290, 730, 'piprali', { name: 'Matrix Chowk', junction: true }),
  N('sanjay_chowk', 330, 860, 'piprali', { name: 'Sanjay Restaurant Chowk', junction: true }),
  N('hostel_jn', 135, 720, 'piprali'),
  N('college_jn', 420, 560, 'piprali', { junction: true }),
  N('piprali_east', 480, 840, 'piprali'),
  N('piprali_fly_s', 360, 950, 'piprali', { junction: true }),
  N('piprali_ground_jn', 275, 1010, 'piprali', { junction: true }),
  N('fly1_ground_w', 215, 1115, 'piprali'),
  N('fly1_ground_e', 640, 1115, 'piprali', { junction: true }),
  N('ground_east_jn', 560, 1020, 'piprali', { junction: true }),
  N('piprali_fly_up', 385, 1065, 'piprali', { y: 6.5 }),
  N('piprali_fly_end', 410, 1175, 'piprali', { y: 6.5 }),
  N('piprali_ramp_end', 435, 1285, 'piprali', { junction: true }),
  N('piprali_circle', 460, 1400, 'piprali', {
    name: 'Piprali Circle',
    junction: true,
  }),
  N('piprali_north', 505, 1700, 'outer', { junction: true }),
  N('piprali_north_a', 450, 1782, 'outer'),
  N('piprali_north_b', 562, 1778, 'outer'),

  // ------------------------------------------------------------ Nawalgarh Road
  N('nawal_0', 385, 95, 'nawalgarh', { junction: true }),
  N('nawal_1', 520, 120, 'nawalgarh', { junction: true }),
  N('nawal_chowk', 665, 165, 'nawalgarh', { junction: true }),
  N('nawal_2', 830, 220, 'nawalgarh', { junction: true }),
  N('nawal_3', 1010, 290, 'nawalgarh', { junction: true }),
  N('nawal_end', 1230, 385, 'outer', { junction: true }),
  N('nawal_end_a', 1312, 398, 'outer'),
  N('nawal_end_b', 1248, 462, 'outer'),
  N('nawal_r1', 545, 250, 'nawalgarh'),
  N('nawal_r2', 690, 285, 'nawalgarh', { junction: true }),
  N('nawal_bypass', 430, 420, 'nawalgarh', { junction: true }),
  N('nawal_r4', 750, 320, 'nawalgarh'),
  N('nawal_r5', 900, 365, 'nawalgarh'),
  N('nawal_commercial', 610, 40, 'nawalgarh'),
  N('nawal_s1', 770, 55, 'nawalgarh'),

  // ------------------------------------------------------------- Fatehpur Road
  N('fatehpur_0', -340, 90, 'fatehpur', { junction: true }),
  N('fatehpur_1', -500, 155, 'fatehpur', { junction: true }),
  N('fatehpur_ramp_s', -640, 215, 'fatehpur'),
  N('fatehpur_fly_up', -735, 252, 'fatehpur', { y: 6.5 }),
  N('fatehpur_fly_end', -845, 292, 'fatehpur', { y: 6.5 }),
  N('fatehpur_ramp_end', -940, 330, 'fatehpur'),
  N('fatehpur_2', -1090, 395, 'outer', { junction: true }),
  N('fatehpur_end', -1250, 460, 'outer', { junction: true }),
  N('fatehpur_end_a', -1332, 472, 'outer'),
  N('fatehpur_end_b', -1262, 542, 'outer'),
  N('fateh_ground_n', -800, 520, 'fatehpur', { junction: true }),
  N('fateh_ground_s', -765, 60, 'fatehpur', { junction: true }),
  N('fateh_side', -650, 115, 'fatehpur', { junction: true }),
  N('fateh_sw', -720, -160, 'outer', { junction: true }),
  N('fateh_nw', -520, 560, 'village', { junction: true }),
  N('piprali_nw', -150, 520, 'outer'),

  // -------------------------------------------------------------- Jaipur Road
  N('jaipur_0', 55, -290, 'jaipur', { junction: true }),
  N('jaipur_1', 85, -480, 'jaipur', {
    name: 'Jaipur Road / Ring Road Junction',
    junction: true,
  }),
  N('jaipur_2', 120, -720, 'jaipur', { junction: true }),
  N('jaipur_3', 160, -1000, 'jaipur', { junction: true }),
  N('jaipur_4', 230, -1300, 'jaipur', { junction: true }),
  N('jaipur_5', 330, -1600, 'jaipur', { junction: true }),
  N('jaipur_6', 480, -1900, 'jaipur', { junction: true }),
  N('jaipur_end', 600, -2080, 'outer', { junction: true }),
  N('jaipur_end_a', 682, -2100, 'outer'),
  N('jaipur_end_b', 612, -2164, 'outer'),
  N('svc_a', 170, -1360, 'jaipur'),
  N('svc_b', 255, -1570, 'jaipur'),

  // ----------------------------------------------------------- Ring and East
  N('ring_se', 330, -400, 'jaipur', { junction: true }),
  N('ring_ne', 560, -120, 'industrial', { junction: true }),
  N('industrial_jn', 500, -260, 'industrial', {
    name: 'Industrial Area Chowk',
    junction: true,
  }),
  N('ind_1', 665, -165, 'industrial', { junction: true }),
  N('ind_2', 665, -355, 'industrial', { junction: true }),
  N('ind_3', 825, -255, 'industrial', { junction: true }),
  N('ind_4', 825, -115, 'industrial', { junction: true }),

  // ------------------------------------------------------------------ Ring West
  N('ring_w1', -160, -400, 'outer', { junction: true }),
  N('vill1_e', -360, -360, 'village', { junction: true }),
  N('vill1_c', -520, -260, 'village', { junction: true }),
  N('vill1_n', -500, -110, 'village', { junction: true }),
  N('vill1_s', -560, -420, 'village', { junction: true }),
  N('vill1_w', -650, -250, 'village'),

  // ---------------------------------------------------------------- Village 2
  N('vill2_w', 430, -560, 'village', { junction: true }),
  N('vill2_c', 640, -540, 'village', { junction: true }),
  N('vill2_n', 780, -400, 'village'),
  N('vill2_s', 700, -700, 'village', { junction: true }),

  // --------------------------------------------------------------- Harsh Parvat
  M('harsh_base', 40, -1100, 'harsh', { junction: true, name: 'Harsh Parvat Road' }),
  M('harsh_r1', -85, -1170, 'harsh'),
  M('harsh_r2', -225, -1255, 'harsh'),
  M('harsh_r3', -330, -1385, 'harsh', { junction: true }),
  M('harsh_r4', -300, -1535, 'harsh', { junction: true }),
  M('harsh_view', -175, -1650, 'harsh', { name: 'Harsh Viewpoint', junction: true }),
  M('harsh_r5', -85, -1795, 'harsh'),
  M('harsh_temple_jn', -105, -1975, 'harsh', { junction: true }),
  M('harshnath', -140, -2080, 'harsh', { name: 'Harshnath Temple' }),
  M('turbine_ridge_1', -480, -1500, 'harsh', { junction: true }),
  M('turbine_ridge_2', -560, -1650, 'harsh'),
  M('turbine_ridge_3', -520, -1820, 'harsh', { junction: true }),
  M('dirt_view', -385, -1590, 'harsh'),

  // ------------------------------------------------------------------ Jeen Mata
  N('jeen_0', 330, -840, 'jeen', { junction: true }),
  N('jeen_1', 540, -1030, 'jeen', { junction: true }),
  N('jeen_2', 740, -1260, 'jeen', { junction: true }),
  N('jeen_3', 820, -1450, 'jeen', { junction: true }),
  M('jeen_conn', 620, -1490, 'jeen'),
  M('foothill_jn', 360, -1540, 'jeen', { junction: true }),
  M('harsh_east', 60, -1600, 'harsh'),
  M('jeen_mata_jn', 860, -1600, 'jeen', { junction: true }),
  M('jeen_mata', 830, -1750, 'jeen', { name: 'Jeen Mata Temple', junction: true }),
  M('jeen_park', 960, -1700, 'jeen'),

  // ------------------------------------------------------------- Off-road dirt
  N('dirt_1', -430, -640, 'village'),
  N('dirt_2', -180, -840, 'outer'),
  N('dirt_e1', 760, -840, 'village'),
  N('dirt_e2', 600, -980, 'jeen'),
];

const EDGES: RoadEdgeInput[] = [
  // Old City market lanes (narrow, slow, interconnected loops).
  E('ghanta', 'old_n1', 'market', { curve: { x: 8, s: 42 }, name: 'Subhash Chowk Market Lane' }),
  E('ghanta', 'old_e1', 'market', { curve: { x: 52, s: 12 } }),
  E('ghanta', 'old_s1', 'market', { curve: { x: -6, s: -42 } }),
  E('ghanta', 'old_w1', 'street', { curve: { x: -45, s: 18 } }),
  E('ghanta', 'old_ne1', 'market', { width: 7.4, curve: { x: 44, s: 18 } }),
  E('old_n1', 'old_n2', 'market'),
  E('old_n1', 'old_nw1', 'market'),
  E('old_nw1', 'old_nw2', 'market'),
  E('old_nw2', 'old_n2', 'market', { curve: { x: -76, s: 176 } }),
  E('old_n2', 'old_ne2', 'market', { curve: { x: 60, s: 182 } }),
  E('old_ne1', 'old_ne2', 'market'),
  E('old_ne1', 'old_e1', 'market'),
  E('old_e1', 'old_e2', 'market', {
    curve: { x: 145, s: 8 },
    condition: 'broken',
    name: 'Old Market Patched Lane',
  }),
  E('old_e2', 'old_ne2', 'street', { curve: { x: 190, s: 80 } }),
  E('old_e2', 'old_se2', 'street', { curve: { x: 206, s: -32 } }),
  E('old_s1', 'old_s2', 'market'),
  E('old_s1', 'old_se1', 'market', { curve: { x: 46, s: -78 } }),
  E('old_se1', 'old_se2', 'market'),
  E('old_se1', 'old_e1', 'market', { curve: { x: 108, s: -20 } }),
  E('old_s1', 'old_sw1', 'market'),
  E('old_sw1', 'old_sw2', 'market'),
  E('old_sw2', 'old_s2', 'market', { curve: { x: -82, s: -186 } }),
  E('old_sw1', 'old_w1', 'market'),
  E('old_w1', 'old_w2', 'street', { curve: { x: -140, s: -4 } }),
  E('old_w2', 'old_nw1', 'market', { curve: { x: -150, s: 82 } }),
  E('old_w2', 'old_sw2', 'market', { curve: { x: -190, s: -62 } }),
  // City centre to the outer corridors.
  E('old_e2', 'st_court', 'street', { curve: { x: 232, s: 58 }, name: 'Station Road' }),
  E('old_n2', 'piprali_0', 'street', { curve: { x: 18, s: 212 }, name: 'Piprali Road' }),
  E('old_w2', 'fatehpur_0', 'street', { curve: { x: -270, s: 52 }, name: 'Fatehpur Road' }),
  E('old_s2', 'jaipur_0', 'arterial', { curve: { x: 34, s: -232 }, name: 'Jaipur Road' }),

  // Station Road and transport area.
  E('st_court', 'st_milan', 'arterial', { curve: { x: 305, s: 122 } }),
  E('st_milan', 'st_station_jn', 'arterial', { curve: { x: 378, s: 190 } }),
  E('st_station_jn', 'st_station', 'street', { curve: { x: 436, s: 250 } }),
  E('st_station_jn', 'st_bus', 'street', { curve: { x: 388, s: 238 } }),
  E('st_bus', 'st_station', 'street', { curve: { x: 418, s: 266 } }),
  E('st_court', 'nawal_0', 'street', { curve: { x: 322, s: 90 } }),

  // Piprali Road corridor and the Piprali Road flyover.
  E('piprali_0', 'piprali_jn1', 'arterial', { curve: { x: 98, s: 315 } }),
  E('piprali_0', 'piprali_west', 'street'),
  E('piprali_west', 'piprali_jn1', 'street', { curve: { x: 100, s: 405 } }),
  E('piprali_west', 'jawahar_chowk', 'street', { curve: { x: 132, s: 452 } }),
  E('piprali_jn1', 'jawahar_chowk', 'arterial', { curve: { x: 176, s: 416 } }),
  E('jawahar_chowk', 'gci_chowk', 'arterial', { curve: { x: 228, s: 540 } }),
  E('gci_chowk', 'matrix_chowk', 'arterial', { curve: { x: 265, s: 668 } }),
  E('matrix_chowk', 'sanjay_chowk', 'arterial', { curve: { x: 308, s: 796 } }),
  E('sanjay_chowk', 'piprali_fly_s', 'arterial', { curve: { x: 340, s: 906 } }),
  E('piprali_fly_s', 'piprali_fly_up', 'ramp', { layer: 'ramp', width: 11, sidewalk: 0 }),
  E('piprali_fly_up', 'piprali_fly_end', 'arterial', {
    id: 'piprali_flyover',
    layer: 'elevated',
    width: 12,
    lanes: 2,
    speed: 19,
    sidewalk: 0,
    name: 'Piprali Road Flyover',
  }),
  E('piprali_fly_end', 'piprali_ramp_end', 'ramp', { layer: 'ramp', width: 11, sidewalk: 0 }),
  E('piprali_ramp_end', 'piprali_circle', 'arterial', { curve: { x: 446, s: 1342 } }),
  E('piprali_circle', 'piprali_north', 'country', {
    condition: 'construction',
    constructionSide: 1,
    name: 'Piprali Road Widening',
  }),
  E('piprali_north', 'piprali_north_a', 'country'),
  E('piprali_north_a', 'piprali_north_b', 'country'),
  E('piprali_north_b', 'piprali_north', 'country'),
  // Ground-level streets below and beside the flyover (no junction at the crossing).
  E('sanjay_chowk', 'piprali_ground_jn', 'street', { curve: { x: 300, s: 930 } }),
  E('piprali_fly_s', 'piprali_ground_jn', 'street', { curve: { x: 318, s: 976 } }),
  E('piprali_ground_jn', 'fly1_ground_w', 'street', { curve: { x: 244, s: 1062 } }),
  E('fly1_ground_w', 'fly1_ground_e', 'arterial', {
    id: 'piprali_ground_cross',
    width: 11,
    lanes: 2,
    speed: 14,
    name: 'Piprali Ground Road',
  }),
  E('fly1_ground_e', 'ground_east_jn', 'street', { curve: { x: 604, s: 1068 } }),
  E('ground_east_jn', 'piprali_east', 'street', { curve: { x: 520, s: 928 } }),
  E('piprali_east', 'sanjay_chowk', 'street', { curve: { x: 405, s: 850 } }),
  E('fly1_ground_e', 'piprali_ramp_end', 'street', { curve: { x: 582, s: 1258 } }),
  E('college_jn', 'gci_chowk', 'street', { curve: { x: 335, s: 575 } }),
  E('college_jn', 'matrix_chowk', 'street', { curve: { x: 372, s: 664 } }),
  E('college_jn', 'nawal_bypass', 'street', { curve: { x: 432, s: 492 } }),
  E('gci_chowk', 'hostel_jn', 'street', { curve: { x: 182, s: 652 } }),
  E('hostel_jn', 'matrix_chowk', 'street', { curve: { x: 205, s: 726 } }),

  // Nawalgarh Road corridor.
  E('nawal_0', 'nawal_1', 'arterial', { curve: { x: 455, s: 100 }, name: 'Nawalgarh Road' }),
  E('nawal_1', 'nawal_chowk', 'arterial', { curve: { x: 594, s: 138 } }),
  E('nawal_chowk', 'nawal_2', 'arterial', { curve: { x: 750, s: 188 } }),
  E('nawal_2', 'nawal_3', 'arterial', {
    curve: { x: 920, s: 246 },
    condition: 'construction',
    constructionSide: 1,
    name: 'Nawalgarh Road Drain Work',
  }),
  E('nawal_3', 'nawal_end', 'arterial', { curve: { x: 1120, s: 336 } }),
  E('nawal_end', 'nawal_end_a', 'country'),
  E('nawal_end_a', 'nawal_end_b', 'country'),
  E('nawal_end_b', 'nawal_end', 'country'),
  E('nawal_1', 'nawal_commercial', 'street'),
  E('nawal_commercial', 'nawal_chowk', 'street', { curve: { x: 644, s: 98 } }),
  E('nawal_commercial', 'nawal_s1', 'street', { curve: { x: 688, s: 24 } }),
  E('nawal_s1', 'nawal_2', 'street', { curve: { x: 812, s: 132 } }),
  E('nawal_1', 'nawal_r1', 'street'),
  E('nawal_r1', 'nawal_r2', 'street', { curve: { x: 614, s: 286 } }),
  E('nawal_r2', 'nawal_chowk', 'street'),
  E('nawal_r1', 'nawal_bypass', 'street', { curve: { x: 480, s: 342 } }),
  E('nawal_2', 'nawal_r4', 'street'),
  E('nawal_r4', 'nawal_r2', 'street'),
  E('nawal_r4', 'nawal_r5', 'street', { curve: { x: 828, s: 350 } }),
  E('nawal_r5', 'nawal_3', 'street', { curve: { x: 955, s: 332 } }),
  E('nawal_r5', 'nawal_2', 'street', { curve: { x: 878, s: 290 } }),

  // Fatehpur Road corridor and the Fatehpur Road flyover.
  E('fatehpur_0', 'fatehpur_1', 'arterial', { curve: { x: -420, s: 120 }, name: 'Fatehpur Road' }),
  E('fatehpur_1', 'fatehpur_ramp_s', 'arterial', { curve: { x: -570, s: 185 } }),
  E('fatehpur_ramp_s', 'fatehpur_fly_up', 'ramp', { layer: 'ramp', width: 11, sidewalk: 0 }),
  E('fatehpur_fly_up', 'fatehpur_fly_end', 'arterial', {
    id: 'fatehpur_flyover',
    layer: 'elevated',
    width: 12,
    lanes: 2,
    speed: 19,
    sidewalk: 0,
    name: 'Fatehpur Road Flyover',
  }),
  E('fatehpur_fly_end', 'fatehpur_ramp_end', 'ramp', { layer: 'ramp', width: 11, sidewalk: 0 }),
  E('fatehpur_ramp_end', 'fatehpur_2', 'arterial', { curve: { x: -1015, s: 362 } }),
  E('fatehpur_2', 'fatehpur_end', 'arterial', { curve: { x: -1170, s: 428 } }),
  E('fatehpur_end', 'fatehpur_end_a', 'country'),
  E('fatehpur_end_a', 'fatehpur_end_b', 'country'),
  E('fatehpur_end_b', 'fatehpur_end', 'country'),
  // Ground road under the Fatehpur flyover and the NW outer loop.
  E('fatehpur_1', 'fateh_side', 'country'),
  E('fateh_side', 'fateh_ground_s', 'street'),
  E('fateh_ground_s', 'fateh_ground_n', 'arterial', {
    id: 'fatehpur_ground_cross',
    width: 11,
    lanes: 2,
    speed: 14,
    name: 'Fatehpur Ground Road',
  }),
  E('fateh_ground_s', 'fateh_sw', 'street', { curve: { x: -748, s: -50 } }),
  E('fateh_ground_n', 'fateh_nw', 'country', { curve: { x: -660, s: 548 } }),
  E('fateh_nw', 'piprali_nw', 'country', { curve: { x: -340, s: 556 } }),
  E('piprali_nw', 'piprali_west', 'country', { curve: { x: -46, s: 480 } }),
  E('fatehpur_1', 'fateh_nw', 'country', { curve: { x: -592, s: 360 } }),

  // Jaipur Road highway and service road.
  E('jaipur_0', 'jaipur_1', 'arterial', {
    curve: { x: 68, s: -384 },
    name: 'Jaipur Road (NH-52)',
  }),
  E('jaipur_1', 'jaipur_2', 'arterial', {
    divider: true,
    width: 15,
    lanes: 4,
    speed: 22,
    curve: { x: 99, s: -600 },
    name: 'Jaipur Road (NH-52)',
  }),
  E('jaipur_2', 'jaipur_3', 'highway', {
    divider: true,
    width: 16,
    lanes: 4,
    speed: 26,
    curve: { x: 137, s: -860 },
    name: 'Jaipur Road (NH-52)',
  }),
  E('jaipur_3', 'jaipur_4', 'highway', {
    divider: true,
    width: 16,
    lanes: 4,
    speed: 28,
    curve: { x: 190, s: -1150 },
    name: 'Jaipur Road (NH-52)',
  }),
  E('jaipur_4', 'jaipur_5', 'highway', {
    divider: true,
    width: 16,
    lanes: 4,
    speed: 28,
    curve: { x: 274, s: -1450 },
    name: 'Jaipur Road (NH-52)',
  }),
  E('jaipur_5', 'jaipur_6', 'highway', {
    divider: true,
    width: 16,
    lanes: 4,
    speed: 26,
    curve: { x: 400, s: -1750 },
    condition: 'construction',
    constructionSide: 1,
    name: 'NH-52 Widening Work',
  }),
  E('jaipur_6', 'jaipur_end', 'highway', {
    divider: true,
    width: 15,
    lanes: 4,
    speed: 22,
    curve: { x: 545, s: -1990 },
  }),
  E('jaipur_end', 'jaipur_end_a', 'country'),
  E('jaipur_end_a', 'jaipur_end_b', 'country'),
  E('jaipur_end_b', 'jaipur_end', 'country'),
  E('jaipur_4', 'svc_a', 'service'),
  E('svc_a', 'svc_b', 'service', { condition: 'broken' }),
  E('svc_b', 'jaipur_5', 'service'),

  // Ring roads and industrial grid.
  E('jaipur_1', 'ring_se', 'arterial', { curve: { x: 212, s: -464 } }),
  E('ring_se', 'industrial_jn', 'arterial', { curve: { x: 420, s: -336 } }),
  E('industrial_jn', 'ring_ne', 'arterial', { curve: { x: 536, s: -190 } }),
  E('ring_ne', 'nawal_1', 'arterial'),
  E('ring_ne', 'ind_4', 'arterial', { width: 11, lanes: 2, speed: 15 }),
  E('industrial_jn', 'ind_1', 'street', { width: 10, lanes: 2, sidewalk: 1.5 }),
  E('industrial_jn', 'ind_2', 'street', { width: 10, lanes: 2, sidewalk: 1.5 }),
  E('ind_1', 'ind_2', 'service'),
  E('ind_1', 'ind_3', 'street', { width: 10, lanes: 2, sidewalk: 1.5 }),
  E('ind_2', 'ind_3', 'service'),
  E('ind_4', 'ind_1', 'service'),
  E('ind_4', 'ind_3', 'service'),
  E('jaipur_1', 'ring_w1', 'street', { curve: { x: -40, s: -448 } }),
  E('ring_w1', 'vill1_e', 'country', { curve: { x: -260, s: -392 } }),
  E('ring_se', 'vill2_w', 'country', { curve: { x: 388, s: -480 } }),

  // West village loop.
  E('vill1_e', 'vill1_c', 'country', { curve: { x: -444, s: -298 } }),
  E('vill1_c', 'vill1_n', 'country'),
  E('vill1_n', 'fateh_side', 'country', { curve: { x: -588, s: 0 } }),
  E('vill1_c', 'vill1_s', 'country'),
  E('vill1_e', 'vill1_s', 'country', { curve: { x: -462, s: -410 } }),
  E('vill1_s', 'vill1_w', 'country', { curve: { x: -622, s: -352 } }),
  E('vill1_w', 'vill1_c', 'country', { condition: 'broken' }),
  E('vill1_w', 'fateh_sw', 'country', { curve: { x: -694, s: -206 } }),

  // East village loop.
  E('jaipur_2', 'vill2_w', 'country', { curve: { x: 280, s: -652 } }),
  E('vill2_w', 'vill2_c', 'country'),
  E('vill2_c', 'vill2_n', 'country', { curve: { x: 722, s: -478 } }),
  E('vill2_n', 'ind_3', 'country', { curve: { x: 812, s: -332 } }),
  E('vill2_c', 'vill2_s', 'country', {
    condition: 'construction',
    constructionSide: -1,
    name: 'Village Road Repair',
  }),
  E('vill2_s', 'vill2_w', 'country', { curve: { x: 562, s: -652 } }),
  E('vill2_s', 'jeen_0', 'country', { curve: { x: 520, s: -792 } }),

  // Harsh Parvat mountain road, Harshnath and the turbine ridge loop.
  E('jaipur_3', 'harsh_base', 'country', { curve: { x: 106, s: -1060 } }),
  E('harsh_base', 'harsh_r1', 'mountain', { curve: { x: -18, s: -1124 } }),
  E('harsh_r1', 'harsh_r2', 'mountain', { curve: { x: -160, s: -1200 } }),
  E('harsh_r2', 'harsh_r3', 'mountain', { curve: { x: -292, s: -1318 } }),
  E('harsh_r3', 'harsh_r4', 'mountain', { curve: { x: -336, s: -1462 } }),
  E('harsh_r4', 'harsh_view', 'mountain', { curve: { x: -248, s: -1600 } }),
  E('harsh_view', 'harsh_r5', 'mountain', { curve: { x: -130, s: -1728 } }),
  E('harsh_r5', 'harsh_temple_jn', 'mountain', { curve: { x: -78, s: -1890 } }),
  E('harsh_temple_jn', 'harshnath', 'mountain', { width: 8, lanes: 2, speed: 10 }),
  E('harsh_r3', 'turbine_ridge_1', 'mountain', { curve: { x: -410, s: -1432 } }),
  E('turbine_ridge_1', 'turbine_ridge_2', 'mountain', { curve: { x: -540, s: -1578 } }),
  E('turbine_ridge_2', 'turbine_ridge_3', 'mountain', { curve: { x: -572, s: -1736 } }),
  E('turbine_ridge_3', 'harsh_view', 'mountain', { curve: { x: -356, s: -1764 } }),
  E('harsh_r4', 'dirt_view', 'dirt', { noTraffic: true }),
  E('dirt_view', 'harsh_view', 'dirt', { noTraffic: true }),

  // Off-road dirt tracks.
  E('vill1_s', 'dirt_1', 'dirt', { noTraffic: true }),
  E('dirt_1', 'dirt_2', 'dirt', { noTraffic: true }),
  E('dirt_2', 'harsh_base', 'dirt', { curve: { x: -78, s: -982 }, noTraffic: true }),
  E('vill2_s', 'dirt_e1', 'dirt', { noTraffic: true }),
  E('dirt_e1', 'dirt_e2', 'dirt', { noTraffic: true }),
  E('dirt_e2', 'jeen_1', 'dirt', { noTraffic: true }),

  // Jeen Mata route and the foothill connector back to Harsh Parvat.
  E('jaipur_2', 'jeen_0', 'arterial', { curve: { x: 222, s: -786 }, name: 'Jeen Mata Road' }),
  E('jeen_0', 'jeen_1', 'arterial', { curve: { x: 440, s: -924 } }),
  E('jeen_1', 'jeen_2', 'arterial', { curve: { x: 640, s: -1142 } }),
  E('jeen_2', 'jeen_3', 'country', {
    curve: { x: 790, s: -1356 },
    condition: 'broken',
    name: 'Jeen Mata Road',
  }),
  E('jeen_3', 'jeen_mata_jn', 'country', { curve: { x: 858, s: -1524 } }),
  E('jeen_3', 'jeen_conn', 'country', { curve: { x: 730, s: -1486 } }),
  E('jeen_conn', 'foothill_jn', 'country', { curve: { x: 490, s: -1528 } }),
  E('foothill_jn', 'harsh_east', 'mountain', { curve: { x: 208, s: -1584 } }),
  E('harsh_east', 'harsh_view', 'mountain', { curve: { x: -58, s: -1640 } }),
  E('jeen_mata_jn', 'jeen_park', 'street', { width: 8, lanes: 2, speed: 10 }),
  E('jeen_park', 'jeen_mata', 'street', { width: 8, lanes: 2, speed: 10 }),
  E('jeen_mata_jn', 'jeen_mata', 'street', { width: 9, lanes: 2, speed: 10 }),
];

let cachedNetwork: RoadNetwork | null = null;

/** Builds (once) and returns the connected Sikar-inspired road network. */
export function getSikarNetwork(): RoadNetwork {
  if (!cachedNetwork) {
    cachedNetwork = new RoadNetwork(NODES, EDGES);
  }
  return cachedNetwork;
}

export function sikarNodeInputs(): readonly RoadNodeInput[] {
  return NODES;
}

export function sikarEdgeInputs(): readonly RoadEdgeInput[] {
  return EDGES;
}

export type LandmarkKind =
  | 'ghanta_ghar'
  | 'railway_station'
  | 'milan'
  | 'court'
  | 'bus_stand'
  | 'allen'
  | 'gci'
  | 'matrix'
  | 'sanjay'
  | 'jawahar'
  | 'harshnath'
  | 'jeen_mata'
  | 'flyover_piprali'
  | 'flyover_fatehpur'
  | 'market_gate'
  | 'warehouse_hq';

export interface Landmark {
  id: string;
  kind: LandmarkKind;
  /** Readable sign text shown on the building. */
  label: string;
  region: RegionId;
  x: number;
  s: number;
  y: number;
  /** World heading the building front faces (0 = +s north, PI/2 = +x east). */
  facing: number;
  /** Short verification note used in docs and tests. */
  note: string;
}

function landmark(
  id: string,
  kind: LandmarkKind,
  label: string,
  region: RegionId,
  x: number,
  s: number,
  facing: number,
  note: string,
  onTerrain = false,
): Landmark {
  return {
    id,
    kind,
    label,
    region,
    x,
    s,
    y: onTerrain ? terrainHeightAt(x, s) : 0,
    facing,
    note,
  };
}

/**
 * Landmark coordinates follow publicly listed relative positions (see docs/MAP_DESIGN.md).
 * Distances are compressed for gameplay; businesses without an independently verified
 * address are marked as approximate in their note.
 */
export const SIKAR_LANDMARKS: readonly Landmark[] = [
  landmark(
    'ghanta_ghar',
    'ghanta_ghar',
    'GHANTA GHAR',
    'oldcity',
    24,
    -20,
    -0.876,
    'Beside Subhash Chowk junction. Public listing: Clock Tower, Subhash Chowk, Sikar (27.6094 N, 75.1386 E).',
  ),
  landmark(
    'railway_station',
    'railway_station',
    'SIKAR RAILWAY STATION',
    'station',
    468,
    326,
    -2.2,
    'North-east of Ghanta Ghar across Station Road. Sikar Junction railway station (27.6168 N, 75.1533 E), about 1.5 km east and 0.8 km north of Ghanta Ghar; compressed to about 500 m.',
  ),
  landmark(
    'milan',
    'milan',
    'MILAN RESTAURANT',
    'station',
    355,
    142,
    -0.728,
    'Station Road near District Court Chowk, about 220 m west of the railway station, following the public listing "Milan Restaurant, Opposite District Court" (27.61786 N, 75.15102 E). Another listing uses the name Milan on Nawalgarh Road; this placement follows the Station Road location the user asked for.',
  ),
  landmark(
    'district_court',
    'court',
    'DISTRICT COURT',
    'station',
    250,
    120,
    2.41,
    'Beside District Court Chowk on Station Road (relative location from the public Milan Restaurant listing "Opposite District Court").',
  ),
  landmark(
    'bus_stand',
    'bus_stand',
    'SIKAR BUS STAND',
    'station',
    345,
    286,
    0.96,
    'Near the station forecourt, beside the bus-stand loop. Approximate game placement for local bus activity.',
  ),
  landmark(
    'allen',
    'allen',
    'ALLEN',
    'piprali',
    505,
    1384,
    -1.25,
    'Near Piprali Circle on Piprali Road toward the Jhunjhunu Bypass. Public ALLEN contact page: "Near Piprali Circle, Jhunjhunu Bypass, Piprali Road, Samrathpura, Sikar". Label uses plain text only, no official logo.',
  ),
  landmark(
    'gci',
    'gci',
    'GCI',
    'piprali',
    296,
    602,
    -1.29,
    'On Piprali Road between Jawaharji Pandya Chowk and Matrix Chowk. Public guides list Gurukripa Career Institute (GCI) on Piprali Road; exact block is approximate.',
  ),
  landmark(
    'matrix',
    'matrix',
    'MATRIX',
    'piprali',
    262,
    738,
    1.85,
    'Piprali Road beside Matrix Chowk. Public listings place Matrix Academy opposite Ganpati Plaza on Piprali Road; the plaza is represented by this chowk and the neighbouring shops.',
  ),
  landmark(
    'sanjay',
    'sanjay',
    'SANJAY RESTAURANT',
    'piprali',
    362,
    848,
    -1.25,
    'Piprali Road at Sanjay Restaurant Chowk. Public listing: Sanjay Restaurant, Piprali Rd, New Janta Colony, Sikar (27.6243 N, 75.1672 E), north of Jawaharji Pandya. Compressed north of GCI and Matrix along the same road.',
  ),
  landmark(
    'jawahar',
    'jawahar',
    'JAWAHAR JI PANDYA',
    'piprali',
    182,
    478,
    1.85,
    'Piprali Road at Jawaharji Pandya Chowk. Public listing: Jawaharji Pandya Piprali Road Branch, CLC St near Gurukripa Hospital Chowk (27.6223 N, 75.1598 E), south-west of Sanjay Restaurant. Compressed toward the city.',
  ),
  landmark(
    'harshnath',
    'harshnath',
    'HARSHNATH TEMPLE',
    'harsh',
    -160,
    -2108,
    0.62,
    'On the Harsh Parvat hilltop at the end of the mountain road. Public sources place Harshnath Temple south of Sikar (27.4996 N, 75.1722 E), about 12-14 km from the city; compressed to about 2 km.',
    true,
  ),
  landmark(
    'jeen_mata',
    'jeen_mata',
    'JEEN MATA TEMPLE',
    'jeen',
    800,
    -1775,
    0.876,
    'At the Jeen Mata hill complex, south-east of Harsh Parvat. Public sources place Jeen Mata village about 7 km south-east of Harshnath; compressed to about 350 m from the Harsh foothill road.',
    true,
  ),
  landmark(
    'flyover_piprali',
    'flyover_piprali',
    'PIPRALI ROAD FLYOVER',
    'piprali',
    345,
    935,
    -0.5,
    'South approach of the Piprali Road flyover. Elevated deck clearance 6.5 m over the ground cross road. Design position adapted for gameplay.',
  ),
  landmark(
    'flyover_fatehpur',
    'flyover_fatehpur',
    'FATEHPUR ROAD FLYOVER',
    'fatehpur',
    -548,
    206,
    -0.37,
    'West approach of the Fatehpur Road flyover. Elevated deck clearance 6.5 m over the ground cross road. Design position adapted for gameplay.',
  ),
  landmark(
    'market_gate',
    'market_gate',
    'SUBHASH CHOWK',
    'oldcity',
    -26,
    22,
    1.2,
    'Entrance board to the old market lanes around Ghanta Ghar.',
  ),
  landmark(
    'warehouse_hq',
    'warehouse_hq',
    'RIICO STORAGE',
    'industrial',
    745,
    -102,
    0.7,
    'Industrial storage yard label for the warehouse grid; generic label, not a specific company.',
  ),
];

export function landmarkById(id: string): Landmark | undefined {
  return SIKAR_LANDMARKS.find((l) => l.id === id);
}

export interface WindTurbineSpec {
  id: string;
  x: number;
  s: number;
  y: number;
  height: number;
  /** Rotor rotation speed in rad/s. */
  speed: number;
  phase: number;
}

/** Wind turbines on the Harsh Parvat ridges and open elevated land. */
export const WIND_TURBINES: readonly WindTurbineSpec[] = [
  { id: 'wt-1', x: -642, s: -1600, height: 62, speed: 0.52, phase: 0.2 },
  { id: 'wt-2', x: -614, s: -1762, height: 68, speed: 0.46, phase: 1.4 },
  { id: 'wt-3', x: -470, s: -1798, height: 66, speed: 0.55, phase: 2.1 },
  { id: 'wt-4', x: -666, s: -1912, height: 64, speed: 0.49, phase: 0.8 },
  { id: 'wt-5', x: -432, s: -1972, height: 70, speed: 0.43, phase: 2.7 },
  { id: 'wt-6', x: 42, s: -1742, height: 60, speed: 0.58, phase: 1.1 },
  { id: 'wt-7', x: 188, s: -1682, height: 64, speed: 0.5, phase: 0.4 },
  { id: 'wt-8', x: 172, s: -1908, height: 66, speed: 0.47, phase: 1.9 },
  { id: 'wt-9', x: 26, s: -2034, height: 62, speed: 0.53, phase: 3.0 },
].map((t) => ({ ...t, y: terrainHeightAt(t.x, t.s) }));

/** Safe initial spawn: on Jaipur Road, facing the city, away from junctions. */
export const PLAYER_SPAWN = {
  x: 77,
  s: -452,
  heading: 0.17,
  region: 'jaipur' as RegionId,
  nearestEdge: 'jaipur_0__jaipur_1',
};

export interface Destination {
  id: string;
  label: string;
  node: string;
  region: RegionId;
}

/** Key destinations used by route-finding tests and browser checks. */
export const DESTINATIONS: readonly Destination[] = [
  { id: 'old_market', label: 'Old Market / Ghanta Ghar', node: 'ghanta', region: 'oldcity' },
  { id: 'station', label: 'Sikar Railway Station', node: 'st_station', region: 'station' },
  { id: 'milan', label: 'Milan Restaurant', node: 'st_milan', region: 'station' },
  { id: 'piprali_coaching', label: 'Piprali Road coaching district', node: 'sanjay_chowk', region: 'piprali' },
  { id: 'piprali_flyover', label: 'Piprali Road Flyover', node: 'piprali_fly_up', region: 'piprali' },
  { id: 'piprali_ground_cross', label: 'Piprali ground road', node: 'fly1_ground_w', region: 'piprali' },
  { id: 'nawalgarh', label: 'Nawalgarh Road', node: 'nawal_2', region: 'nawalgarh' },
  { id: 'fatehpur_flyover', label: 'Fatehpur Road Flyover', node: 'fatehpur_fly_up', region: 'fatehpur' },
  { id: 'fatehpur_ground_cross', label: 'Fatehpur ground road', node: 'fateh_ground_s', region: 'fatehpur' },
  { id: 'jaipur_highway', label: 'Jaipur Road highway', node: 'jaipur_5', region: 'jaipur' },
  { id: 'harsh_parvat', label: 'Harsh Parvat / Harshnath', node: 'harshnath', region: 'harsh' },
  { id: 'jeen_mata', label: 'Jeen Mata Temple', node: 'jeen_mata', region: 'jeen' },
  { id: 'village_west', label: 'West village', node: 'vill1_c', region: 'village' },
  { id: 'village_east', label: 'East village', node: 'vill2_c', region: 'village' },
  { id: 'industrial', label: 'Industrial area', node: 'ind_3', region: 'industrial' },
  { id: 'bus_stand', label: 'Bus stand', node: 'st_bus', region: 'station' },
];

/** Region lookup by nearest road node, or by geometric area when far from a road. */
export function regionAtPosition(x: number, s: number): RegionId {
  if (s < -1120 && x < 340) return 'harsh';
  if (s < -1200 && x >= 340) return 'jeen';
  if (x < -880 && s > 60) return 'fatehpur';
  if (s > 1650 || x > 1180 || s < -2040) return 'outer';
  const network = getSikarNetwork();
  const hit = network.nearest(x, s, 0);
  if (hit.found && hit.edge) {
    const from = network.getNode(hit.edge.from);
    const to = network.getNode(hit.edge.to);
    const region = (from?.region ?? to?.region ?? 'outer') as RegionId;
    return region === 'outer' ? region : region;
  }
  return 'outer';
}

/** Convenience: world position of a road node (with terrain elevation). */
export function nodePosition(nodeId: string): { x: number; s: number; y: number } {
  const node = getSikarNetwork().getNode(nodeId);
  if (!node) throw new Error(`Unknown road node: ${nodeId}`);
  return { x: node.x, s: node.s, y: node.y };
}

/**
 * Allowed lateral range relative to the road centerline for the player. Construction
 * edges close one lane side; other edges allow a small shoulder/off-road margin.
 */
export function lateralRangeForEdge(
  edge: {
    cls: RoadClass;
    width: number;
    lanes: number;
    condition: string;
    layer?: string;
    constructionSide?: -1 | 1;
  },
): { min: number; max: number } {
  const half = edge.width / 2;
  const shoulder =
    edge.cls === 'highway'
      ? 6
      : edge.cls === 'dirt'
        ? 2.5
        : edge.cls === 'mountain'
          ? 3
          : edge.cls === 'ramp'
            ? 0.6
            : edge.cls === 'service'
              ? 1.2
              : edge.cls === 'country'
                ? 1.8
                : edge.layer === 'elevated'
                  ? 0.6
                  : 0.8;
  let min = -(half + shoulder);
  let max = half + shoulder;
  if (edge.condition === 'construction' && edge.constructionSide) {
    const laneW = edge.width / edge.lanes;
    // Close the outer lane on the construction side while leaving a clear route.
    const closedInset = Math.max(laneW * 0.9, half * 0.35);
    if (edge.constructionSide > 0) max = half - closedInset;
    else min = -(half - closedInset);
  }
  return { min, max };
}
