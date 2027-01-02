import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { clamp, kmhToMs, lerp, lerpAngle, moveTowards, wrapAngle } from '../core/math';
import type { BlobShadowKit } from '../render/BlobShadow';
import type { Rng } from '../core/Rng';
import {
  createTrafficVisual,
  createTrafficVisualKit,
  type TrafficType,
  type TrafficVisualHandle,
  type TrafficVisualKit,
} from '../vehicles/TrafficFactory';
import { nearMissSide } from './NearMissRules';
import type { RoadEdge, RoadNetwork, RoutePoint } from '../world/roadGraph';
import { createRoutePoint } from '../world/roadGraph';

/** Contact-facing traffic data used by collisions, near misses and police avoidance. */
export interface TrafficContactView {
  readonly index: number;
  active: boolean;
  lane: number;
  x: number;
  s: number;
  prevS: number;
  speed: number;
  readonly halfW: number;
  readonly halfL: number;
  contacted: boolean;
  counted: boolean;
  // Optional open-world fields; older tests may omit them and systems fall back to 2D values.
  prevX?: number;
  y?: number;
  heading?: number;
  /** Collider yaw for CollisionRules (-heading). */
  yaw?: number;
  vx?: number;
  vs?: number;
  edgeId?: string | null;
}

interface TrafficSlot {
  type: TrafficType;
  active: boolean;
  lane: number;
  edgeId: string | null;
  dir: 1 | -1;
  /** Distance along the current edge in its `from -> to` direction. */
  d: number;
  laneOffset: number;
  x: number;
  y: number;
  s: number;
  prevX: number;
  prevY: number;
  prevS: number;
  heading: number;
  prevHeading: number;
  speed: number;
  /** Fraction of the edge speed limit this vehicle prefers. */
  cruise: number;
  length: number;
  handle: TrafficVisualHandle;
  view: TrafficContactView;
}

const POOL_LAYOUT: ReadonlyArray<{ type: TrafficType; count: number }> = [
  { type: 'sedan', count: 4 },
  { type: 'van', count: 2 },
  { type: 'truck', count: 2 },
  { type: 'auto', count: 3 },
  { type: 'bike', count: 1 },
];

const TYPE_ORDER: readonly TrafficType[] = ['sedan', 'van', 'truck', 'auto', 'bike'];

const TYPE_WEIGHTS: Record<TrafficType, number> = {
  sedan: 0.32,
  van: 0.14,
  truck: 0.1,
  auto: 0.28,
  bike: 0.16,
};

const CRUISE_RANGE: Record<TrafficType, [number, number]> = {
  sedan: [0.7, 0.92],
  van: [0.66, 0.86],
  truck: [0.55, 0.72],
  auto: [0.62, 0.8],
  bike: [0.78, 0.96],
};

export interface TrafficDebugInfo {
  active: number;
  maxActive: number;
  capacity: number;
  spawnChecks: number;
  wallViolations: number;
  spawnViewViolations: number;
}

/**
 * Pooled Indian-street traffic that follows the connected road graph. Each slot walks an
 * edge (or a sequence of edges chosen at junctions), keeps to the left side of travel,
 * follows the edge speed limit and recycles when it gets far from the player.
 */
export class TrafficSystem {
  readonly group = new THREE.Group();
  readonly views: TrafficContactView[] = [];
  private readonly kit: TrafficVisualKit;
  private readonly slots: TrafficSlot[] = [];
  private readonly rng: Rng;
  private readonly network: RoadNetwork | null;
  private readonly scratch: RoutePoint = createRoutePoint();
  private maxActive: number;
  private spawnTimer = 0;
  private active = 0;
  private debugChecks = 0;
  private debugWallViolations = 0;
  private debugSpawnViolations = 0;

  constructor(
    rng: Rng,
    config: GraphicsProfileConfig,
    blobShadow?: BlobShadowKit,
    network: RoadNetwork | null = null,
  ) {
    this.group.name = 'traffic';
    this.rng = rng;
    this.network = network;
    this.maxActive = Math.min(config.maxTraffic, BALANCE.traffic.maxByProfile[config.name]);
    this.kit = createTrafficVisualKit();

    for (const entry of POOL_LAYOUT) {
      const size = BALANCE.traffic.types[entry.type];
      for (let i = 0; i < entry.count; i++) {
        const handle = createTrafficVisual(this.kit, entry.type, blobShadow);
        this.group.add(handle.visual.root);
        const view: TrafficContactView = {
          index: this.slots.length,
          active: false,
          lane: 0,
          x: 0,
          s: 0,
          prevS: 0,
          speed: 0,
          halfW: size.width / 2,
          halfL: size.length / 2,
          contacted: false,
          counted: false,
          prevX: 0,
          y: 0,
          heading: 0,
          yaw: 0,
          vx: 0,
          vs: 0,
          edgeId: null,
        };
        this.views.push(view);
        this.slots.push({
          type: entry.type,
          active: false,
          lane: 0,
          edgeId: null,
          dir: 1,
          d: 0,
          laneOffset: 0,
          x: 0,
          y: 0,
          s: 0,
          prevX: 0,
          prevY: 0,
          prevS: 0,
          heading: 0,
          prevHeading: 0,
          speed: 0,
          cruise: 0.8,
          length: size.length,
          handle,
          view,
        });
      }
    }
  }

  get activeCount(): number {
    return this.active;
  }

  applyProfile(config: GraphicsProfileConfig): void {
    this.maxActive = Math.min(config.maxTraffic, BALANCE.traffic.maxByProfile[config.name]);
  }

  setBlobVisible(visible: boolean): void {
    for (const slot of this.slots) slot.handle.visual.setBlobVisible(visible);
  }

  setMaxActive(maxActive: number): void {
    this.maxActive = Math.max(0, Math.floor(maxActive));
  }

  /** Night factor in 0..1; brightens paint reflections at night. */
  setNight(factor: number): void {
    for (const slot of this.slots) slot.handle.setNight(factor);
  }

  reset(): void {
    for (const slot of this.slots) {
      this.deactivate(slot);
      slot.view.contacted = false;
      slot.view.counted = false;
    }
    this.active = 0;
    this.spawnTimer = 0;
    this.debugChecks = 0;
    this.debugWallViolations = 0;
    this.debugSpawnViolations = 0;
  }

  /**
   * Advances traffic along the road graph, recycles far vehicles and refills up to the
   * target count. `playerHeading` is used only to prefer spawning ahead of the player.
   */
  step(
    dt: number,
    playerX: number,
    playerS: number,
    playerHeading: number,
    target: number,
  ): void {
    const t = BALANCE.traffic;
    const net = this.network;
    if (!net) return;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.prevX = slot.x;
      slot.prevS = slot.s;
      slot.prevY = slot.y;
      slot.prevHeading = slot.heading;
      this.advanceSlot(slot, dt, net);
      if (!slot.active) continue;
      const dist = Math.hypot(slot.x - playerX, slot.s - playerS);
      if (dist > t.despawnAhead) {
        this.deactivate(slot);
      }
    }
    this.spawnTimer -= dt;
    const effectiveTarget = Math.min(target, this.maxActive, this.slots.length);
    if (this.active < effectiveTarget && this.spawnTimer <= 0) {
      this.spawnTimer = t.spawnInterval;
      this.trySpawn(playerX, playerS, playerHeading, net);
    }
  }

  /**
   * Detects near-miss passes in world space for this step and calls `onNearMiss` once per
   * vehicle. Positions are relative to the player's heading frame.
   */
  collectNearMisses(
    prevPlayerX: number,
    prevPlayerS: number,
    playerX: number,
    playerS: number,
    playerHeading: number,
    playerHalfW: number,
    playerSpeed: number,
    onNearMiss: (side: -1 | 1, x: number, z: number) => void,
  ): void {
    const fx = Math.sin(playerHeading);
    const fs = Math.cos(playerHeading);
    const rx = Math.cos(playerHeading);
    const rs = -Math.sin(playerHeading);
    for (const slot of this.slots) {
      const view = slot.view;
      if (!slot.active || view.counted || view.contacted) continue;
      const dxPrev = prevPlayerX - slot.prevX;
      const dsPrev = prevPlayerS - slot.prevS;
      const prevForward = dxPrev * fx + dsPrev * fs;
      const dx = playerX - slot.x;
      const ds = playerS - slot.s;
      const forward = dx * fx + ds * fs;
      const right = dx * rx + ds * rs;
      const lateralGap = Math.abs(right) - (playerHalfW + view.halfW);
      const closingKmh = (playerSpeed - slot.speed) * 3.6;
      const side = nearMissSide(
        prevForward,
        forward,
        lateralGap,
        closingKmh,
        view.contacted,
        right,
        0,
      );
      if (side === 0) continue;
      view.counted = true;
      onNearMiss(side, right, -forward);
    }
  }

  /** Places active vehicles for the current render frame (interpolated world position). */
  render(alpha: number, playerX: number, playerS: number, playerY = 0): void {
    for (const slot of this.slots) {
      if (!slot.active) continue;
      const x = lerp(slot.prevX, slot.x, alpha);
      const s = lerp(slot.prevS, slot.s, alpha);
      const y = lerp(slot.prevY, slot.y, alpha);
      const heading = lerpAngle(slot.prevHeading, slot.heading, alpha);
      slot.handle.visual.root.position.set(x - playerX, y - playerY, -(s - playerS));
      slot.handle.visual.root.rotation.y = -heading;
    }
  }

  getDebugInfo(): TrafficDebugInfo {
    return {
      active: this.active,
      maxActive: this.maxActive,
      capacity: this.slots.length,
      spawnChecks: this.debugChecks,
      wallViolations: this.debugWallViolations,
      spawnViewViolations: this.debugSpawnViolations,
    };
  }

  dispose(): void {
    for (const slot of this.slots) {
      slot.handle.visual.dispose();
      slot.handle.visual.root.removeFromParent();
    }
    this.slots.length = 0;
    this.kit.dispose();
    this.group.removeFromParent();
    this.group.clear();
  }

  private deactivate(slot: TrafficSlot): void {
    if (!slot.active) return;
    slot.active = false;
    slot.view.active = false;
    slot.edgeId = null;
    slot.handle.visual.root.visible = false;
    this.active--;
  }

  private advanceSlot(slot: TrafficSlot, dt: number, net: RoadNetwork): void {
    if (!slot.edgeId) {
      this.deactivate(slot);
      return;
    }
    let remaining = Math.max(0, slot.speed) * dt;
    let guard = 0;
    while (remaining > 0 && slot.active && guard++ < 4) {
      if (!slot.edgeId) {
        this.deactivate(slot);
        return;
      }
      const len = net.edgeLength(slot.edgeId);
      const distToEnd = slot.dir === 1 ? len - slot.d : slot.d;
      if (remaining < distToEnd) {
        slot.d += slot.dir * remaining;
        remaining = 0;
      } else {
        remaining -= Math.max(0, distToEnd);
        this.advanceToNextEdge(slot, net);
      }
    }
    if (!slot.active || !slot.edgeId) return;
    const edge = net.getEdge(slot.edgeId);
    if (!edge) {
      this.deactivate(slot);
      return;
    }
    const len = net.edgeLength(edge.id);
    slot.d = clamp(slot.d, 0, len);
    const pt = net.pointAt(edge.id, slot.d, this.scratch);
    const travelHeading = slot.dir === 1 ? pt.heading : pt.heading + Math.PI;
    const rx = Math.cos(travelHeading);
    const rs = -Math.sin(travelHeading);
    slot.x = pt.x + rx * slot.laneOffset;
    slot.s = pt.s + rs * slot.laneOffset;
    slot.y = pt.y;
    slot.heading = wrapAngle(travelHeading);

    const size = BALANCE.traffic.types[slot.type];
    const maxSpeed = kmhToMs(size.maxSpeedKmh);
    const targetSpeed = clamp(edge.speed * slot.cruise, 3, maxSpeed);
    const accel = targetSpeed > slot.speed ? 4.5 : 9;
    slot.speed = moveTowards(slot.speed, targetSpeed, accel * dt);

    const view = slot.view;
    view.active = true;
    view.lane = slot.lane;
    view.x = slot.x;
    view.s = slot.s;
    view.prevX = slot.prevX;
    view.prevS = slot.prevS;
    view.y = slot.y;
    view.heading = slot.heading;
    view.yaw = -slot.heading;
    view.vx = slot.speed * Math.sin(slot.heading);
    view.vs = slot.speed * Math.cos(slot.heading);
    view.speed = slot.speed;
    view.edgeId = slot.edgeId;
  }

  private advanceToNextEdge(slot: TrafficSlot, net: RoadNetwork): void {
    const edge = slot.edgeId ? net.getEdge(slot.edgeId) : undefined;
    if (!edge) {
      this.deactivate(slot);
      return;
    }
    const arriveNode = slot.dir === 1 ? edge.to : edge.from;
    const options: Array<{ edge: RoadEdge; dir: 1 | -1; weight: number }> = [];
    for (const adj of net.neighbors(arriveNode)) {
      const next = net.getEdge(adj.edge);
      if (!next) continue;
      if (next.noTraffic) continue;
      if (next.cls === 'mountain' || next.cls === 'dirt') continue;
      const uTurn = next.id === edge.id;
      const weight = uTurn ? 0.03 : 0.45 + next.speed / 30;
      options.push({ edge: next, dir: adj.dir, weight });
    }
    if (options.length === 0) {
      // Dead end: turn around on the same edge.
      slot.dir = slot.dir === 1 ? -1 : 1;
      slot.d = slot.dir === 1 ? 0 : net.edgeLength(edge.id);
      return;
    }
    let total = 0;
    for (const option of options) total += option.weight;
    let roll = this.rng.next() * total;
    let chosen = options[options.length - 1];
    for (const option of options) {
      roll -= option.weight;
      if (roll <= 0) {
        chosen = option;
        break;
      }
    }
    slot.edgeId = chosen.edge.id;
    slot.dir = chosen.dir;
    slot.d = chosen.dir === 1 ? 0 : net.edgeLength(chosen.edge.id);
    this.assignLane(slot, chosen.edge);
  }

  private assignLane(slot: TrafficSlot, edge: RoadEdge): void {
    const lanesPerDir = Math.max(1, Math.floor(edge.lanes / 2));
    const laneCount = Math.min(3, lanesPerDir);
    const laneIndex = laneCount > 1 ? this.rng.int(0, laneCount - 1) : 0;
    const laneW = edge.width / Math.max(1, edge.lanes);
    slot.lane = laneIndex;
    // India drives on the left: lane offsets are on the left of the travel direction.
    slot.laneOffset = -(laneIndex + 0.5) * laneW;
  }

  private pickType(): TrafficType {
    let roll = this.rng.next();
    for (const type of TYPE_ORDER) {
      roll -= TYPE_WEIGHTS[type];
      if (roll <= 0) return type;
    }
    return 'sedan';
  }

  private findFreeSlot(type: TrafficType): TrafficSlot | null {
    for (const slot of this.slots) {
      if (slot.type === type && !slot.active) return slot;
    }
    return null;
  }

  private trySpawn(playerX: number, playerS: number, playerHeading: number, net: RoadNetwork): void {
    const t = BALANCE.traffic;
    this.debugChecks++;
    const preferred = this.pickType();
    let chosenType: TrafficType | null = null;
    let slot: TrafficSlot | null = null;
    for (const type of [preferred, ...TYPE_ORDER]) {
      const candidate = this.findFreeSlot(type);
      if (candidate) {
        slot = candidate;
        chosenType = type;
        break;
      }
    }
    if (!slot || chosenType === null) return;

    const edges = net.edgeList;
    if (edges.length === 0) return;
    const size = BALANCE.traffic.types[chosenType];
    const fx = Math.sin(playerHeading);
    const fs = Math.cos(playerHeading);
    const minDist = Math.max(50, t.spawnMinAhead * 0.3);
    const maxDist = t.spawnMaxAhead + 40;
    for (let attempt = 0; attempt < 18; attempt++) {
      const edge = edges[this.rng.int(0, edges.length - 1)];
      if (edge.noTraffic || edge.cls === 'mountain' || edge.cls === 'dirt') continue;
      const len = net.edgeLength(edge.id);
      if (len < 24) continue;
      const dir: 1 | -1 = this.rng.chance(0.5) ? 1 : -1;
      const d = this.rng.range(Math.min(12, len * 0.2), len - Math.min(12, len * 0.2));
      const pt = net.pointAt(edge.id, d, createRoutePoint());
      const travelHeading = dir === 1 ? pt.heading : pt.heading + Math.PI;
      const lanesPerDir = Math.max(1, Math.floor(edge.lanes / 2));
      const laneIndex = Math.min(2, lanesPerDir > 1 ? this.rng.int(0, lanesPerDir - 1) : 0);
      const laneW = edge.width / Math.max(1, edge.lanes);
      const laneOffset = -(laneIndex + 0.5) * laneW;
      const x = pt.x + Math.cos(travelHeading) * laneOffset;
      const s = pt.s - Math.sin(travelHeading) * laneOffset;
      const dx = x - playerX;
      const ds = s - playerS;
      const dist = Math.hypot(dx, ds);
      if (dist < minDist || dist > maxDist) continue;
      // Prefer vehicles ahead of the player, but allow side and cross streets.
      const forward = dx * fx + ds * fs;
      if (forward < -30) continue;
      if (this.tooClose(slot, edge.id, dir, d, x, s, playerX, playerS)) continue;

      const cruise = this.rng.range(CRUISE_RANGE[chosenType][0], CRUISE_RANGE[chosenType][1]);
      const maxSpeed = kmhToMs(size.maxSpeedKmh);
      const speed = clamp(edge.speed * cruise, 3, maxSpeed);
      slot.active = true;
      slot.edgeId = edge.id;
      slot.dir = dir;
      slot.d = d;
      slot.lane = laneIndex;
      slot.laneOffset = laneOffset;
      slot.x = x;
      slot.s = s;
      slot.y = pt.y;
      slot.prevX = x;
      slot.prevS = s;
      slot.prevY = pt.y;
      slot.heading = wrapAngle(travelHeading);
      slot.prevHeading = slot.heading;
      slot.speed = speed;
      slot.cruise = cruise;
      slot.handle.setColor(this.rng.int(0, 11));
      slot.handle.visual.root.visible = true;
      slot.handle.visual.root.position.set(x - playerX, pt.y, -(s - playerS));
      slot.handle.visual.root.rotation.y = -slot.heading;
      this.active++;
      const view = slot.view;
      view.active = true;
      view.lane = laneIndex;
      view.x = x;
      view.s = s;
      view.prevX = x;
      view.prevS = s;
      view.y = pt.y;
      view.heading = slot.heading;
      view.yaw = -slot.heading;
      view.vx = speed * Math.sin(slot.heading);
      view.vs = speed * Math.cos(slot.heading);
      view.speed = speed;
      view.edgeId = edge.id;
      view.contacted = false;
      view.counted = false;
      if (dist < minDist) this.debugSpawnViolations++;
      if (this.hasOverlap()) this.debugWallViolations++;
      return;
    }
  }

  private tooClose(
    slot: TrafficSlot,
    edgeId: string,
    dir: 1 | -1,
    d: number,
    x: number,
    s: number,
    playerX: number,
    playerS: number,
  ): boolean {
    const minGap = BALANCE.traffic.minLaneGap;
    if (Math.hypot(x - playerX, s - playerS) < 32 + slot.length) return true;
    for (const other of this.slots) {
      if (!other.active) continue;
      if (other.edgeId === edgeId && other.dir === dir && Math.abs(other.d - d) < minGap) return true;
      if (Math.hypot(other.x - x, other.s - s) < 14) return true;
    }
    return false;
  }

  private hasOverlap(): boolean {
    const minGap = BALANCE.traffic.minLaneGap * 0.5;
    for (let i = 0; i < this.slots.length; i++) {
      const a = this.slots[i];
      if (!a.active || !a.edgeId) continue;
      for (let j = i + 1; j < this.slots.length; j++) {
        const b = this.slots[j];
        if (!b.active || !b.edgeId) continue;
        if (a.edgeId === b.edgeId && a.dir === b.dir && Math.abs(a.d - b.d) < minGap) return true;
      }
    }
    return false;
  }
}
