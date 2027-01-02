import { describe, expect, it } from 'vitest';
import { BALANCE, SIM } from '../config/balance';
import { GRAPHICS_PROFILES } from '../config/graphicsProfiles';
import { EventBus } from '../core/EventBus';
import { Rng } from '../core/Rng';
import { PoliceSystem } from '../systems/PoliceSystem';
import { TrafficSystem } from '../systems/TrafficSystem';
import { PlayerVehicle } from '../vehicles/PlayerVehicle';
import { createRoutePoint } from './roadGraph';
import {
  DESTINATIONS,
  getSikarNetwork,
  lateralRangeForEdge,
  nodePosition,
  PLAYER_SPAWN,
} from './sikarMap';
import {
  activeChunks,
  chunkKeyFor,
  CHUNK_SIZE,
  distanceToChunk,
  parseChunkKey,
} from './worldChunks';
import type { BodyBounds } from '../vehicles/VehicleBody';

const network = getSikarNetwork();
const turnScratch = createRoutePoint();

function makeBounds(x: number, s: number, yNow: number): BodyBounds | null {
  const hit = network.nearest(x, s, yNow);
  if (!hit.found || !hit.edge || hit.distance > 48) return null;
  const range = lateralRangeForEdge(hit.edge);
  return { x: hit.x, s: hit.s, nx: hit.nx, ns: hit.ns, min: range.min, max: range.max };
}

function lateralOf(x: number, s: number, bounds: BodyBounds): number {
  return (x - bounds.x) * bounds.nx + (s - bounds.s) * bounds.ns;
}

describe('world chunk streaming math (Phase 3)', () => {
  it('maps world positions to stable chunk keys and round-trips them', () => {
    expect(chunkKeyFor(0, 0)).toBe('0,0');
    expect(chunkKeyFor(401, -1)).toBe('1,-1');
    const key = chunkKeyFor(-950, 880);
    const parsed = parseChunkKey(key);
    expect(key).toBe(`${parsed.cx},${parsed.cs}`);
    expect(distanceToChunk(key, -950, 880)).toBe(0);
  });

  it('measures distance to chunk bounds, not only to the chunk center', () => {
    // Point is 40 m west of the chunk spanning x [400, 800], s [0, 400].
    expect(distanceToChunk('1,0', 360, 200)).toBeCloseTo(40);
    // Diagonal distance outside a corner.
    expect(distanceToChunk('1,0', 300, 500)).toBeCloseTo(Math.hypot(100, 100));
  });

  it('splits available chunks into load, visible and unload sets', () => {
    const keys = ['0,0', '1,0', '5,0', '20,0'];
    const result = activeChunks(keys, 100, 100, 500, 700, 250, CHUNK_SIZE);
    // Chunk 5,0 starts at x = 2000; from x = 100 it is 1900 m away.
    expect(result.load).toEqual(['0,0', '1,0']);
    expect(result.visible).toEqual(['0,0']);
    expect(result.unload).toEqual(['5,0', '20,0']);
  });

  it('keeps every world chunk key parseable and finite', () => {
    for (const key of ['-3,-4', '0,0', '2,1']) {
      const { cx, cs } = parseChunkKey(key);
      expect(Number.isFinite(cx)).toBe(true);
      expect(Number.isFinite(cs)).toBe(true);
      expect(distanceToChunk(key, cx * CHUNK_SIZE, cs * CHUNK_SIZE)).toBe(0);
    }
  });
});

describe('graph traffic (Phase 3)', () => {
  it('spawns vehicles on the road graph and keeps them on roads', () => {
    const traffic = new TrafficSystem(new Rng(1234), GRAPHICS_PROFILES.medium, undefined, network);
    const dt = SIM.FIXED_DT;
    for (let i = 0; i < 60 * 8; i++) {
      traffic.step(dt, PLAYER_SPAWN.x, PLAYER_SPAWN.s, PLAYER_SPAWN.heading, 6);
    }
    expect(traffic.activeCount).toBeGreaterThan(0);
    expect(traffic.views.length).toBe(BALANCE.traffic.poolSize);
    let checked = 0;
    for (const view of traffic.views) {
      if (!view.active) continue;
      checked++;
      expect(Number.isFinite(view.x)).toBe(true);
      expect(Number.isFinite(view.s)).toBe(true);
      expect(Number.isFinite(view.y)).toBe(true);
      expect(Number.isFinite(view.heading ?? 0)).toBe(true);
      const hit = network.nearest(view.x, view.s, view.y ?? 0);
      expect(hit.found).toBe(true);
      expect(hit.distance).toBeLessThanOrEqual(Math.max(2.6, hit.width / 2 + 0.2));
    }
    expect(checked).toBeGreaterThan(0);
    const debug = traffic.getDebugInfo();
    expect(debug.capacity).toBe(BALANCE.traffic.poolSize);
    expect(debug.spawnChecks).toBeGreaterThan(0);

    // Vehicles keep moving over time and rendering works for every slot.
    const before = traffic.views.map((v) => ({ active: v.active, x: v.x, s: v.s }));
    for (let i = 0; i < 60; i++) {
      traffic.step(dt, PLAYER_SPAWN.x, PLAYER_SPAWN.s, PLAYER_SPAWN.heading, 6);
    }
    traffic.render(0.5, PLAYER_SPAWN.x, PLAYER_SPAWN.s, 0);
    let moved = 0;
    traffic.views.forEach((v, i) => {
      if (v.active && before[i].active) {
        const delta = Math.hypot(v.x - before[i].x, v.s - before[i].s);
        if (delta > 0.5) moved++;
      }
    });
    expect(moved).toBeGreaterThan(0);
    traffic.collectNearMisses(
      PLAYER_SPAWN.x,
      PLAYER_SPAWN.s,
      PLAYER_SPAWN.x,
      PLAYER_SPAWN.s,
      PLAYER_SPAWN.heading,
      BALANCE.player.width / 2,
      30,
      () => undefined,
    );
    traffic.dispose();
  });
});

describe('graph police pursuit (Phase 3)', () => {
  it('spawns behind the player on a road edge and follows the graph route', () => {
    const bus = new EventBus();
    const police = new PoliceSystem(
      new Rng(4321),
      bus,
      GRAPHICS_PROFILES.medium,
      undefined,
      network,
    );
    const dt = SIM.FIXED_DT;
    const player = {
      x: PLAYER_SPAWN.x,
      s: PLAYER_SPAWN.s,
      speed: 0,
      heading: PLAYER_SPAWN.heading,
      nitroActive: false,
      halfW: BALANCE.player.width / 2,
      halfL: BALANCE.player.length / 2,
      y: 0,
    };
    for (let i = 0; i < 3; i++) {
      police.step(dt, player, [], 1, 1);
    }
    expect(police.activeCount).toBe(1);
    const view = police.views.find((v) => v.active);
    expect(view).toBeDefined();
    if (!view) return;
    expect(Number.isFinite(view.x)).toBe(true);
    expect(Number.isFinite(view.s)).toBe(true);
    expect(Number.isFinite(view.heading ?? 0)).toBe(true);
    const hit = network.nearest(view.x, view.s, view.y ?? 0);
    expect(hit.found).toBe(true);
    expect(hit.distance).toBeLessThanOrEqual(Math.max(3, hit.width / 2 + 0.2));
    const startDist = Math.hypot(view.x - player.x, view.s - player.s);
    expect(startDist).toBeGreaterThan(BALANCE.police.spawnMinBehind - 14);

    for (let i = 0; i < 60 * 4; i++) {
      police.step(dt, player, [], 1, 1);
    }
    const active = police.views.find((v) => v.active);
    if (active) {
      expect(Number.isFinite(active.x)).toBe(true);
      expect(Number.isFinite(active.s)).toBe(true);
      police.render(0.5, player.x, player.s, 0, dt);
      const endDist = Math.hypot(active.x - player.x, active.s - player.s);
      expect(endDist).toBeLessThan(startDist + 5);
      // Collision API hooks keep working with world-space units.
      police.impact(active.index, -1.5, 0.5, 0.1, player.x);
      police.slow(active.index, 0.8);
      police.setSpeed(active.index, 12);
      police.forceRecover(active.index);
      expect(Number.isFinite(police.views[active.index].x)).toBe(true);
      expect(Number.isFinite(police.views[active.index].speed)).toBe(true);
    }
    const debug = police.getDebugInfo();
    expect(debug.spawns).toBeGreaterThan(0);
    police.dispose();
  });
});

describe('player physics on road bounds (Phase 3)', () => {
  it('drives finite and inside the allowed lateral range across junctions and ramps', () => {
    const player = new PlayerVehicle();
    const destination = DESTINATIONS.find((d) => d.id === 'piprali_flyover');
    expect(destination).toBeDefined();
    const target = nodePosition(destination!.node);
    const route = network.findRoute(
      PLAYER_SPAWN.x,
      PLAYER_SPAWN.s,
      0,
      target.x,
      target.s,
      target.y,
    );
    expect(route.length).toBeGreaterThan(100);
    const first = network.routePoint(route, 14, createRoutePoint());
    const startHeading = Math.atan2(first.x - PLAYER_SPAWN.x, first.s - PLAYER_SPAWN.s);
    player.reset(PLAYER_SPAWN.x, PLAYER_SPAWN.s, startHeading);
    const dt = SIM.FIXED_DT;
    const input = { steer: 0, throttle: 1, brake: 0, handbrake: false, nitro: false };
    let travelled = 0;
    let groundY = 0;
    for (let i = 0; i < 60 * 90; i++) {
      const look = network.routePoint(route, Math.min(route.length, travelled + 10), turnScratch);
      const b = player.body;
      const desired = Math.atan2(look.x - b.x, look.s - b.s);
      const diff = Math.atan2(Math.sin(desired - b.heading), Math.cos(desired - b.heading));
      input.steer = Math.max(-1, Math.min(1, diff * 2.5));
      const tooFast = b.speed > 9 || (Math.abs(diff) > 0.35 && b.speed > 5);
      input.throttle = tooFast ? 0 : 0.7;
      input.brake = b.speed > 11 ? 0.5 : 0;
      input.handbrake = false;
      input.nitro = false;
      const bounds = makeBounds(b.x, b.s, groundY);
      const result = player.step(dt, input, bounds);
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.s)).toBe(true);
      expect(Number.isFinite(b.heading)).toBe(true);
      expect(Number.isFinite(b.speed)).toBe(true);
      expect(Number.isFinite(player.odometer)).toBe(true);
      expect(result.edgeSide).toBeGreaterThanOrEqual(-1);
      expect(result.edgeSide).toBeLessThanOrEqual(1);
      const hit = network.nearest(b.x, b.s, groundY);
      expect(hit.found).toBe(true);
      if (hit.edge && hit.distance < 40) {
        const range = lateralRangeForEdge(hit.edge);
        expect(hit.lateral).toBeGreaterThanOrEqual(range.min - 0.15);
        expect(hit.lateral).toBeLessThanOrEqual(range.max + 0.15);
        groundY = hit.y;
      }
      travelled = player.odometer;
      if (Math.hypot(target.x - b.x, target.s - b.s) < 25) break;
    }
    expect(player.odometer).toBeGreaterThan(150);
    expect(player.damage).toBeGreaterThanOrEqual(0);
  });

  it('keeps construction edges passable but narrows the closed side of the road', () => {
    const constructionEdges = network.edgeList.filter((e) => e.condition === 'construction');
    expect(constructionEdges.length).toBeGreaterThan(0);
    for (const edge of constructionEdges) {
      const range = lateralRangeForEdge(edge);
      const openSide = edge.constructionSide === 1 ? range.min : range.max;
      const closedSide = edge.constructionSide === 1 ? range.max : range.min;
      expect(Math.abs(openSide)).toBeGreaterThan(edge.width / 2);
      expect(Math.abs(closedSide)).toBeLessThan(edge.width / 2);
      expect(Math.abs(closedSide)).toBeGreaterThan(0.3);
      // The remaining open corridor is wider than the player car.
      expect(Math.abs(openSide - closedSide)).toBeGreaterThan(BALANCE.player.width + 0.5);
    }
  });

  it('clamps the player against the road bound by the body normal, not by world x', () => {
    // Choose a road that runs mostly along +s so its right normal points roughly +x.
    const edge = network.edgeList.find((e) => e.cls === 'arterial');
    expect(edge).toBeDefined();
    if (!edge) return;
    const sampled = network.getSample(edge.id);
    expect(sampled).toBeDefined();
    if (!sampled) return;
    const d = sampled.length * 0.5;
    const pt = network.pointAt(edge.id, d, createRoutePoint());
    const range = lateralRangeForEdge(edge);
    const bounds: BodyBounds = {
      x: pt.x,
      s: pt.s,
      nx: Math.cos(pt.heading),
      ns: -Math.sin(pt.heading),
      min: range.min,
      max: range.max,
    };
    // Place the player near the outer right edge, aimed outward, and drive.
    const player = new PlayerVehicle();
    const startLat = range.max - 0.05;
    player.reset(
      pt.x + bounds.nx * startLat,
      pt.s + bounds.ns * startLat,
      pt.heading + 0.9,
    );
    const input = { steer: 1, throttle: 1, brake: 0, handbrake: false, nitro: false };
    for (let i = 0; i < 120; i++) {
      const b = player.body;
      const current = makeBounds(b.x, b.s, pt.y) ?? bounds;
      player.step(0.016, input, current);
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.s)).toBe(true);
      const lat = lateralOf(b.x, b.s, current);
      expect(lat).toBeLessThanOrEqual(current.max + 0.3);
      expect(lat).toBeGreaterThanOrEqual(current.min - 0.3);
    }
  });
});
