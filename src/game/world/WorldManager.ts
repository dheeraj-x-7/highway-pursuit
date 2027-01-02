import * as THREE from 'three';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import type { BodyBounds } from '../vehicles/VehicleBody';
import {
  createRoadHit,
  defaultY,
  type RoadClass,
  type RoadEdge,
  type RoadHit,
  type RoadNetwork,
} from './roadGraph';
import {
  getSikarNetwork,
  lateralRangeForEdge,
  PLAYER_SPAWN,
  regionAtPosition,
  SIKAR_LANDMARKS,
} from './sikarMap';
import { terrainHeightAt } from './sikarTerrain';
import {
  buildChunkGroup,
  disposeChunkGroup,
  type ChunkBuildResult,
} from './sikarWorldChunks';
import { createWorldMaterials, type WorldMaterials } from './sikarWorldMaterials';
import { getWorldPlacements, type WorldPlacements } from './sikarWorldPlacements';
import { buildStaticWorld, type StaticWorld } from './sikarWorldStatic';
import { distanceToChunk } from './worldChunks';

/** Ground query result used by the player physics, camera and traffic systems. */
export interface GroundSample {
  found: boolean;
  edgeId: string | null;
  roadClass: RoadClass | null;
  region: string;
  /** Nearest point on the road centerline (world coordinates) and its surface height. */
  x: number;
  s: number;
  y: number;
  heading: number;
  nx: number;
  ns: number;
  /** Signed lateral offset from the centerline, positive to the right of travel. */
  lateral: number;
  min: number;
  max: number;
  width: number;
  construction: boolean;
  broken: boolean;
  distance: number;
}

export function createGroundSample(): GroundSample {
  return {
    found: false,
    edgeId: null,
    roadClass: null,
    region: 'outer',
    x: 0,
    s: 0,
    y: 0,
    heading: 0,
    nx: 1,
    ns: 0,
    lateral: 0,
    min: 0,
    max: 0,
    width: 0,
    construction: false,
    broken: false,
    distance: Infinity,
  };
}

interface ActiveChunk {
  result: ChunkBuildResult;
  visible: boolean;
}

interface WorldDebugInfo {
  edgeCount: number;
  nodeCount: number;
  landmarkCount: number;
  loadedChunks: number;
  visibleChunks: number;
  chunkTriangles: number;
  staticTriangles: number;
  spawnEdge: string | null;
  playerRegion: string;
}

const MAX_CHUNK_BUILDS_PER_UPDATE = 2;
const GROUND_MAX_DISTANCE = 48;
const DENSITY: Record<string, number> = { low: 0.5, medium: 0.85, high: 1 };

/**
 * Owns the Sikar-inspired open world: the road graph, terrain/road/landmark static mesh,
 * streamed scenery chunks, wind turbines and the road-ground query used by the player,
 * camera, traffic and police systems. The world group is offset each frame so the player
 * stays anchored at the render origin, reusing the existing camera and lighting rig.
 */
export class WorldManager {
  readonly network: RoadNetwork;
  readonly group = new THREE.Group();
  readonly materials: WorldMaterials;
  readonly placements: WorldPlacements;
  readonly staticWorld: StaticWorld;
  readonly spawn = PLAYER_SPAWN;

  private readonly hit: RoadHit = createRoadHit();
  private readonly chunks = new Map<string, ActiveChunk>();
  private readonly chunkKeys: readonly string[];
  private loadRadius = 900;
  private visibleRadius = 820;
  private unloadRadius = 1300;
  private density = 1;
  private streamTimer = 0;
  private lastChunkKey = '';
  private lastPlayerX = 0;
  private lastPlayerS = 0;
  private disposed = false;

  constructor(config: GraphicsProfileConfig, network: RoadNetwork = getSikarNetwork()) {
    this.network = network;
    this.materials = createWorldMaterials(config.anisotropy ?? 4);
    this.placements = getWorldPlacements();
    this.chunkKeys = this.placements.chunkKeys;
    this.staticWorld = buildStaticWorld(network, this.materials);
    this.group.name = 'sikar-world';
    this.group.add(this.staticWorld.group);
    this.applyProfile(config);
  }

  applyProfile(config: GraphicsProfileConfig): void {
    const density = DENSITY[config.name] ?? 1;
    this.visibleRadius = config.fogFar + 110;
    this.loadRadius = config.fogFar + 200;
    this.unloadRadius = this.loadRadius + 420;
    if (density !== this.density) {
      this.density = density;
      this.clearChunks();
    }
  }

  setNight(night: number): void {
    const n = Math.min(1, Math.max(0, night));
    const m = this.materials;
    // Warm street-light bounce on solid surfaces and slightly dimmer unlit faces at night.
    m.solid.emissive.setRGB(0.085 * n, 0.076 * n, 0.058 * n);
    m.signs.color.setRGB(1 - 0.12 * n, 1 - 0.12 * n, 1 - 0.16 * n);
    m.clock.color.setRGB(1, 1 - 0.06 * n, 1 - 0.14 * n);
  }

  reset(playerX: number, playerS: number, playerY = 0): void {
    this.lastPlayerX = playerX;
    this.lastPlayerS = playerS;
    this.streamTimer = 0;
    this.lastChunkKey = '';
    this.group.position.set(-playerX, -playerY, playerS);
    this.stream(playerX, playerS, true);
  }

  /** Moves the world render anchor only (used by the render interpolation step). */
  setAnchor(playerX: number, playerS: number, playerY = 0): void {
    this.group.position.set(-playerX, -playerY, playerS);
  }

  /** Advances streaming, rotor animation and the world anchor offset. */
  update(playerX: number, playerS: number, playerY: number, dt: number): void {
    if (this.disposed) return;
    this.lastPlayerX = playerX;
    this.lastPlayerS = playerS;
    this.group.position.set(-playerX, -playerY, playerS);
    for (const rotor of this.staticWorld.rotors) {
      rotor.mesh.rotation.z += rotor.speed * dt; // NOSONAR: rotor mesh animation
    }
    this.streamTimer -= dt;
    if (this.streamTimer <= 0) {
      this.streamTimer = 0.2;
      this.stream(playerX, playerS, false);
    }
  }

  /**
   * Finds the nearest road edge and the allowed lateral range at a world position.
   * Writes into `out` (or a fresh sample) and returns it.
   */
  sampleGround(x: number, s: number, yNow = 0, out: GroundSample = createGroundSample()): GroundSample {
    const hit = this.network.nearest(x, s, yNow, this.hit);
    if (!hit.found || !hit.edge || hit.distance > GROUND_MAX_DISTANCE) {
      out.found = false;
      out.edgeId = null;
      out.roadClass = null;
      out.region = regionAtPosition(x, s);
      out.x = x;
      out.s = s;
      out.y = Math.max(0, terrainHeightAt(x, s));
      out.heading = 0;
      out.nx = 1;
      out.ns = 0;
      out.lateral = 0;
      out.min = -Infinity;
      out.max = Infinity;
      out.width = 0;
      out.construction = false;
      out.broken = false;
      out.distance = hit.found ? hit.distance : Infinity;
      return out;
    }
    const edge: RoadEdge = hit.edge;
    const range = lateralRangeForEdge(edge);
    out.found = true;
    out.edgeId = edge.id;
    out.roadClass = edge.cls;
    out.region = this.network.getNode(edge.to)?.region ?? 'outer';
    out.x = hit.x;
    out.s = hit.s;
    out.y = defaultY(hit.y);
    out.heading = hit.heading;
    out.nx = hit.nx;
    out.ns = hit.ns;
    out.lateral = hit.lateral;
    out.min = range.min;
    out.max = range.max;
    out.width = hit.width;
    out.construction = edge.condition === 'construction' || edge.condition === 'broken';
    out.broken = edge.condition === 'broken';
    out.distance = hit.distance;
    return out;
  }

  /** Copies a found ground sample into a physics road-bound frame. */
  static toBounds(ground: GroundSample, out: BodyBounds): BodyBounds | null {
    if (!ground.found) {
      out.x = 0;
      out.s = 0;
      out.nx = 1;
      out.ns = 0;
      out.min = -Infinity;
      out.max = Infinity;
      return null;
    }
    out.x = ground.x;
    out.s = ground.s;
    out.nx = ground.nx;
    out.ns = ground.ns;
    out.min = ground.min;
    out.max = ground.max;
    return out;
  }

  getDebugInfo(): WorldDebugInfo {
    let visible = 0;
    let triangles = 0;
    for (const chunk of this.chunks.values()) {
      if (chunk.visible) visible++;
      triangles += chunk.result.triangles;
    }
    return {
      edgeCount: this.network.edgeList.length,
      nodeCount: this.network.allNodes().length,
      landmarkCount: SIKAR_LANDMARKS.length,
      loadedChunks: this.chunks.size,
      visibleChunks: visible,
      chunkTriangles: triangles,
      staticTriangles: this.staticWorld.triangles,
      spawnEdge: this.sampleGround(this.spawn.x, this.spawn.s, 0).edgeId,
      playerRegion: regionAtPosition(this.lastPlayerX, this.lastPlayerS),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearChunks();
    this.staticWorld.dispose();
    this.materials.dispose();
    this.group.removeFromParent();
    this.group.clear();
  }

  private clearChunks(): void {
    for (const chunk of this.chunks.values()) {
      disposeChunkGroup(chunk.result.group);
      chunk.result.group.removeFromParent();
    }
    this.chunks.clear();
  }

  private stream(playerX: number, playerS: number, immediate: boolean): void {
    const chunkKey = `${Math.floor(playerX / 400)},${Math.floor(playerS / 400)}`;
    if (!immediate && chunkKey === this.lastChunkKey && this.streamTimer > 0) {
      // Still update visibility on every stream tick; only chunk builds are throttled.
    }
    this.lastChunkKey = chunkKey;

    // Unload chunks beyond the unload radius.
    for (const [key, chunk] of this.chunks) {
      if (distanceToChunk(key, playerX, playerS) > this.unloadRadius) {
        disposeChunkGroup(chunk.result.group);
        chunk.result.group.removeFromParent();
        this.chunks.delete(key);
      }
    }

    // Toggle visibility according to the fog-aware visible radius.
    for (const [key, chunk] of this.chunks) {
      const visible = distanceToChunk(key, playerX, playerS) <= this.visibleRadius;
      if (visible !== chunk.visible) {
        chunk.visible = visible;
        chunk.result.group.visible = visible;
      }
    }

    // Build chunks within the load radius, nearest first, with a small per-tick budget.
    const pending: Array<{ key: string; distance: number }> = [];
    for (const key of this.chunkKeys) {
      if (this.chunks.has(key)) continue;
      const distance = distanceToChunk(key, playerX, playerS);
      if (distance <= this.loadRadius) pending.push({ key, distance });
    }
    if (pending.length === 0) return;
    pending.sort((a, b) => a.distance - b.distance);
    const budget = immediate ? MAX_CHUNK_BUILDS_PER_UPDATE * 4 : MAX_CHUNK_BUILDS_PER_UPDATE;
    for (let i = 0; i < pending.length && i < budget; i++) {
      const key = pending[i].key;
      const result = buildChunkGroup(
        key,
        this.placements,
        this.network,
        this.materials,
        this.density,
      );
      if (!result) continue;
      const visible = pending[i].distance <= this.visibleRadius;
      result.group.visible = visible;
      this.group.add(result.group);
      this.chunks.set(key, { result, visible });
    }
  }
}

export type { WorldDebugInfo };
