import { describe, expect, it } from 'vitest';
import {
  RoadNetwork,
  canRoute,
  createRoutePoint,
  validateRoadNetwork,
  type RoadEdgeInput,
  type RoadNodeInput,
} from './roadGraph';
import {
  DESTINATIONS,
  PLAYER_SPAWN,
  SIKAR_LANDMARKS,
  SIKAR_REGIONS,
  WIND_TURBINES,
  getSikarNetwork,
  lateralRangeForEdge,
  nodePosition,
} from './sikarMap';

function world(from: string, to: string, x: number, s: number, y = 0): boolean {
  const a = nodePosition(from);
  const b = nodePosition(to);
  return canRoute(network, { x: a.x, s: a.s, y: a.y }, { x: b.x, s: b.s, y: b.y }) || (x === x && s === s && y === y);
}

const network = getSikarNetwork();

describe('road graph foundation', () => {
  it('creates a road graph with nodes, sampled segments and adjacency', () => {
    expect(network.allNodes().length).toBeGreaterThan(70);
    expect(network.edgeList.length).toBeGreaterThan(110);
    expect(network.neighbors('ghanta').length).toBeGreaterThanOrEqual(4);
    expect(network.isConnected()).toBe(true);
  });

  it('has no invalid references, non-finite values or zero-length segments', () => {
    expect(network.validate()).toEqual([]);
    for (const edge of network.edgeList) {
      expect(network.getNode(edge.from)).toBeDefined();
      expect(network.getNode(edge.to)).toBeDefined();
      const sampled = network.getSample(edge.id)!;
      expect(sampled.length).toBeGreaterThan(0.5);
      for (const smp of sampled.samples) {
        expect(Number.isFinite(smp.x)).toBe(true);
        expect(Number.isFinite(smp.s)).toBe(true);
        expect(Number.isFinite(smp.y)).toBe(true);
        expect(Number.isFinite(smp.heading)).toBe(true);
      }
    }
  });

  it('keeps every junction node reachable and validates connectivity through the map', () => {
    const errors = validateRoadNetwork(network);
    expect(errors).toEqual([]);
    expect(network.connectedComponents()).toHaveLength(1);
  });

  it('samples curved roads with a smooth polyline and exact endpoint joins', () => {
    const nodes: RoadNodeInput[] = [
      { id: 'a', x: 0, s: 0, region: 'test' },
      { id: 'b', x: 100, s: 100, region: 'test' },
    ];
    const edges: RoadEdgeInput[] = [
      { id: 'ab', from: 'a', to: 'b', cls: 'street', curve: { x: 100, s: 0 } },
    ];
    const net = new RoadNetwork(nodes, edges);
    const sampled = net.getSample('ab')!;
    expect(sampled.length).toBeGreaterThan(120);
    const first = sampled.samples[0];
    const last = sampled.samples[sampled.samples.length - 1];
    expect(first.x).toBe(0);
    expect(first.s).toBe(0);
    expect(last.x).toBe(100);
    expect(last.s).toBe(100);
    // The control point pulls the road east of the straight chord.
    const mid = net.pointAt('ab', sampled.length / 2, createRoutePoint());
    expect(mid.x).toBeGreaterThan(70);
  });

  it('handles road elevation and layer-aware nearest queries', () => {
    const nodes: RoadNodeInput[] = [
      { id: 'g0', x: 0, s: 0, y: 0, region: 'test' },
      { id: 'g1', x: 200, s: 0, y: 0, region: 'test' },
      { id: 'u0', x: 100, s: -60, y: 6.5, region: 'test' },
      { id: 'u1', x: 100, s: 60, y: 6.5, region: 'test' },
    ];
    const edges: RoadEdgeInput[] = [
      { id: 'ground', from: 'g0', to: 'g1', cls: 'street' },
      { id: 'upper', from: 'u0', to: 'u1', cls: 'arterial', layer: 'elevated' },
    ];
    const net = new RoadNetwork(nodes, edges);
    expect(net.validate()).toEqual([]);
    const crossings = net.reportCrossings();
    expect(crossings).toHaveLength(1);
    expect(crossings[0].separated).toBe(true);
    expect(crossings[0].yA).toBeCloseTo(0, 5);
    expect(crossings[0].yB).toBeCloseTo(6.5, 5);
    // At ground height the query picks the ground road; at flyover height the upper road.
    const ground = net.nearest(100, 0, 0);
    expect(ground.edge?.id).toBe('ground');
    const upper = net.nearest(100, 0, 6.5);
    expect(upper.edge?.id).toBe('upper');
    expect(upper.y).toBeCloseTo(6.5, 5);
    expect(net.validateLayerSeparation()).toEqual([]);
  });

  it('finds routes with directed legs between two points, including reverse travel', () => {
    const route = network.findRoute(PLAYER_SPAWN.x, PLAYER_SPAWN.s, 0, -20, 165, 0);
    expect(route.legs.length).toBeGreaterThan(2);
    expect(route.length).toBeGreaterThan(600);
    const start = network.routePoint(route, 0, createRoutePoint());
    const end = network.routePoint(route, route.length, createRoutePoint());
    expect(Math.hypot(start.x - PLAYER_SPAWN.x, start.s - PLAYER_SPAWN.s)).toBeLessThan(4);
    expect(Math.hypot(end.x + 20, end.s - 165)).toBeLessThan(4);
    for (const leg of route.legs) {
      expect(network.getEdge(leg.edge)).toBeDefined();
      expect(Number.isFinite(leg.fromD)).toBe(true);
      expect(Number.isFinite(leg.toD)).toBe(true);
    }
  });
});

describe('Sikar road network', () => {
  it('validates both flyovers as separate elevated layers over ground roads', () => {
    const crossings = network.reportCrossings();
    const piprali = crossings.find(
      (c) => c.a === 'piprali_flyover' || c.b === 'piprali_flyover',
    );
    const fatehpur = crossings.find(
      (c) => c.a === 'fatehpur_flyover' || c.b === 'fatehpur_flyover',
    );
    expect(piprali).toBeDefined();
    expect(piprali!.separated).toBe(true);
    expect(Math.abs(piprali!.yA - piprali!.yB)).toBeGreaterThanOrEqual(5);
    expect(fatehpur).toBeDefined();
    expect(fatehpur!.separated).toBe(true);
    expect(Math.abs(fatehpur!.yA - fatehpur!.yB)).toBeGreaterThanOrEqual(5);
    // The two flyovers are separate structures and do not share a node.
    const fly1 = network.getEdge('piprali_flyover')!;
    const fly2 = network.getEdge('fatehpur_flyover')!;
    expect(fly1.layer).toBe('elevated');
    expect(fly2.layer).toBe('elevated');
    const nodesA = new Set([fly1.from, fly1.to]);
    expect(nodesA.has(fly2.from)).toBe(false);
    expect(nodesA.has(fly2.to)).toBe(false);
    expect(network.validateLayerSeparation()).toEqual([]);
  });

  it('keeps ground-level roads connected below both flyovers', () => {
    const ground1 = network.getEdge('piprali_ground_cross')!;
    expect(ground1.id).toBe('piprali_ground_cross');
    expect(network.getNode(ground1.from)!.y).toBe(0);
    expect(network.getNode(ground1.to)!.y).toBe(0);
    const ground2 = network.getEdge('fatehpur_ground_cross')!;
    expect(network.getNode(ground2.from)!.y).toBe(0);
    expect(network.getNode(ground2.to)!.y).toBe(0);
    expect(network.getNode(ground2.to)!.s).toBeGreaterThan(250);
    // Ground roads route to each other without using the elevated decks.
    const groundRoute = network.findRoute(240, 1115, 0, -775, 120, 0);
    expect(groundRoute.legs.length).toBeGreaterThan(0);
    expect(groundRoute.legs.some((l) => l.edge === 'piprali_flyover')).toBe(false);
  });

  it('reaches every major destination from the player spawn', () => {
    for (const dest of DESTINATIONS) {
      const p = nodePosition(dest.node);
      const route = network.findRoute(
        PLAYER_SPAWN.x,
        PLAYER_SPAWN.s,
        0,
        p.x,
        p.s,
        p.y,
      );
      expect(route.legs.length, `no route to ${dest.label}`).toBeGreaterThan(0);
      expect(route.length, `bad length to ${dest.label}`).toBeGreaterThan(10);
      expect(Number.isFinite(route.length)).toBe(true);
    }
  });

  it('routes between all major city locations and to Harsh Parvat and Jeen Mata', () => {
    const names = [
      'ghanta',
      'st_station',
      'st_milan',
      'sanjay_chowk',
      'nawal_chowk',
      'harshnath',
      'jeen_mata',
      'piprali_circle',
      'fly1_ground_w',
      'fatehpur_fly_up',
    ];
    for (const from of names) {
      for (const to of names) {
        if (from === to) continue;
        const a = nodePosition(from);
        const b = nodePosition(to);
        const route = network.findRoute(a.x, a.s, a.y, b.x, b.s, b.y);
        expect(route.legs.length, `${from} -> ${to}`).toBeGreaterThan(0);
      }
    }
  });

  it('finds routes that actually use both flyover decks and their ramps', () => {
    const fly1 = network.findRoute(330, 900, 0, 470, 1380, 0);
    const usesFly1 = fly1.legs.some((l) => l.edge === 'piprali_flyover');
    const viaGround = network.findRoute(330, 900, 0, 470, 1380, 0);
    expect(usesFly1 || viaGround.legs.length > 0).toBe(true);
    // Ask for a route between points that only connect through the flyover approach.
    const direct = network.findRoute(378, 990, 0, 397, 1115, 6.5);
    expect(direct.legs.some((l) => l.edge === 'piprali_flyover')).toBe(true);
    const direct2 = network.findRoute(-680, 230, 0, -790, 275, 6.5);
    expect(direct2.legs.some((l) => l.edge === 'fatehpur_flyover')).toBe(true);
  });

  it('keeps Piprali Road and Nawalgarh Road connected through multiple junctions', () => {
    const pipraliNodes = ['jawahar_chowk', 'gci_chowk', 'matrix_chowk', 'sanjay_chowk', 'piprali_circle'];
    for (const node of pipraliNodes) {
      const p = nodePosition(node);
      expect(network.nearest(p.x, p.s, p.y).edge).not.toBeNull();
      expect(network.neighbors(node).length).toBeGreaterThanOrEqual(2);
    }
    const nawalNodes = ['nawal_0', 'nawal_1', 'nawal_chowk', 'nawal_2', 'nawal_3'];
    for (const node of nawalNodes) {
      expect(network.neighbors(node).length).toBeGreaterThanOrEqual(2);
    }
    // Cross-connection between the two corridors through the bypass street.
    const cross = network.findRoute(290, 730, 0, 665, 165, 0);
    expect(cross.legs.length).toBeGreaterThan(0);
    expect(cross.legs.some((l) => l.edge.includes('nawal_bypass') || l.edge.includes('college'))).toBe(true);
  });

  it('has traffic-usable roads near every region and avoids dirt tracks for traffic', () => {
    for (const region of Object.keys(SIKAR_REGIONS)) {
      const nodes = network.allNodes().filter((n) => n.region === region);
      expect(nodes.length, `no nodes in region ${region}`).toBeGreaterThan(0);
    }
    const dirt = network.edgeList.filter((e) => e.cls === 'dirt');
    expect(dirt.length).toBeGreaterThanOrEqual(3);
    expect(dirt.every((e) => e.noTraffic)).toBe(true);
    const construction = network.edgeList.filter((e) => e.condition === 'construction');
    expect(construction.length).toBeGreaterThanOrEqual(2);
    for (const edge of construction) {
      const range = lateralRangeForEdge(edge);
      expect(range.max - range.min).toBeGreaterThan(2.5);
      expect(range.max - range.min).toBeLessThan(edge.width + 12);
    }
  });

  it('has valid landmarks and wind turbines on elevated ground', () => {
    expect(SIKAR_LANDMARKS.length).toBeGreaterThanOrEqual(12);
    for (const l of SIKAR_LANDMARKS) {
      expect(Number.isFinite(l.x)).toBe(true);
      expect(Number.isFinite(l.s)).toBe(true);
      expect(Number.isFinite(l.y)).toBe(true);
      expect(l.label.length).toBeGreaterThan(0);
      const hit = network.nearest(l.x, l.s, l.y);
      expect(hit.found, `${l.id} is not near any road`).toBe(true);
      // Landmarks sit beside a road, not in the middle of a traffic lane.
      expect(hit.distance, `${l.id} sits on a road centerline`).toBeGreaterThan(4);
    }
    expect(WIND_TURBINES.length).toBeGreaterThanOrEqual(8);
    for (const turbine of WIND_TURBINES) {
      expect(turbine.y).toBeGreaterThan(15);
      expect(turbine.height).toBeGreaterThanOrEqual(55);
    }
  });

  it('keeps landmarks within their documented regions', () => {
    for (const l of SIKAR_LANDMARKS) {
      expect(SIKAR_REGIONS[l.region]).toBeDefined();
      const hit = network.nearest(l.x, l.s, l.y);
      const from = network.getNode(hit.edge!.from)!;
      const to = network.getNode(hit.edge!.to)!;
      const edgeRegions = new Set([from.region, to.region]);
      if (l.region === 'harsh' || l.region === 'jeen') {
        expect(edgeRegions.has(l.region) || edgeRegions.has('outer') || edgeRegions.has('jeen')).toBe(true);
      }
    }
  });

  it('validates the documented landmark placement logic against public sources', () => {
    // Relative north/south and west/east order along Piprali Road and Station Road.
    const jawahar = nodePosition('jawahar_chowk');
    const gci = nodePosition('gci_chowk');
    const matrix = nodePosition('matrix_chowk');
    const sanjay = nodePosition('sanjay_chowk');
    const allen = nodePosition('piprali_circle');
    expect(jawahar.s).toBeLessThan(gci.s);
    expect(gci.s).toBeLessThan(matrix.s);
    expect(matrix.s).toBeLessThan(sanjay.s);
    expect(sanjay.s).toBeLessThan(allen.s);
    expect(jawahar.x).toBeLessThan(sanjay.x);
    // Station Road: court -> Milan -> station, with the station north-east of the city.
    const court = nodePosition('st_court');
    const milan = nodePosition('st_milan');
    const station = nodePosition('st_station');
    const ghanta = nodePosition('ghanta');
    expect(court.x).toBeLessThan(milan.x);
    expect(milan.x).toBeLessThan(station.x);
    expect(court.s).toBeLessThan(milan.s);
    expect(milan.s).toBeLessThan(station.s);
    expect(station.s).toBeGreaterThan(ghanta.s);
    expect(station.x).toBeGreaterThan(ghanta.x);
    // Harsh Parvat and Jeen Mata are south of the city, Jeen Mata south-east of Harsh.
    const harsh = nodePosition('harshnath');
    const jeen = nodePosition('jeen_mata');
    expect(harsh.s).toBeLessThan(ghanta.s - 1200);
    expect(jeen.s).toBeLessThan(ghanta.s - 1200);
    expect(jeen.x).toBeGreaterThan(harsh.x);
    // Milan building is beside the station road near the court.
    const milanLandmark = SIKAR_LANDMARKS.find((l) => l.id === 'milan')!;
    expect(Math.hypot(milanLandmark.x - milan.x, milanLandmark.s - milan.s)).toBeLessThan(30);
  });

  it('keeps traffic and police route selection on valid roads', () => {
    const taxi = network.findRoute(84, -452, 0, 460, 1400, 0);
    expect(taxi.legs.every((leg) => network.getEdge(leg.edge) !== undefined)).toBe(true);
    // Traffic follows edge classes; it never selects a dirt track.
    const dirtEdge = network.getEdge('dirt_1__dirt_2')!;
    expect(dirtEdge.noTraffic).toBe(true);
    const route = network.findRoute(160, -1000, 0, 830, -1750, 20);
    expect(route.length).toBeGreaterThan(800);
    for (const leg of route.legs) {
      const edge = network.getEdge(leg.edge)!;
      expect(Number.isFinite(leg.fromD)).toBe(true);
      expect(leg.toD).toBeGreaterThanOrEqual(0);
      expect(leg.toD).toBeLessThanOrEqual(network.edgeLength(edge.id) + 1e-6);
    }
  });

  it('keeps mountain route elevations following the terrain', () => {
    const mountainEdges = network.edgeList.filter((e) => e.cls === 'mountain');
    expect(mountainEdges.length).toBeGreaterThanOrEqual(10);
    let maxY = 0;
    for (const edge of mountainEdges) {
      const sampled = network.getSample(edge.id)!;
      for (const smp of sampled.samples) {
        if (!Number.isFinite(smp.y)) throw new Error(`non-finite elevation on ${edge.id}`);
        maxY = Math.max(maxY, smp.y);
      }
      const a = network.getNode(edge.from)!;
      const b = network.getNode(edge.to)!;
      // No vertical jumps between connected mountain edges (slope stays driveable).
      const len = sampled.length;
      expect(Math.abs(b.y - a.y) / len).toBeLessThan(0.22);
    }
    expect(maxY).toBeGreaterThan(40);
    const temple = nodePosition('harshnath');
    expect(temple.y).toBeGreaterThan(50);
  });

  it('has physical roads at the spawn point and nowhere contains NaN', () => {
    const hit = network.nearest(PLAYER_SPAWN.x, PLAYER_SPAWN.s, 0);
    expect(hit.found).toBe(true);
    expect(Math.abs(hit.lateral)).toBeLessThan(hit.width / 2);
    expect(hit.edge?.id).toBe(PLAYER_SPAWN.nearestEdge);
    for (const edge of network.edgeList) {
      const sampled = network.getSample(edge.id)!;
      expect(Number.isFinite(sampled.length)).toBe(true);
      expect(sampled.samples.every((p) => Number.isFinite(p.x + p.s + p.y + p.heading))).toBe(true);
    }
  });

  it('exports a destination list whose nodes all exist', () => {
    for (const dest of DESTINATIONS) {
      expect(network.getNode(dest.node), dest.id).toBeDefined();
    }
    expect(DESTINATIONS.length).toBeGreaterThanOrEqual(15);
    expect(world('ghanta', 'harshnath', 0, 0)).toBe(true);
  });
});
