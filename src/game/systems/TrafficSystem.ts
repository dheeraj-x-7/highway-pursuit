import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { kmhToMs, lerp } from '../core/math';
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
import {
  canSpawnTraffic,
  fitSpeedInLane,
  hasFairnessViolation,
  type TrafficRuleVehicle,
  type TrafficSpawnCandidate,
} from './TrafficRules';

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
}

interface TrafficSlot {
  type: TrafficType;
  active: boolean;
  lane: number;
  s: number;
  prevS: number;
  speed: number;
  length: number;
  x: number;
  handle: TrafficVisualHandle;
  rule: TrafficRuleVehicle;
  view: TrafficContactView;
}

const POOL_LAYOUT: ReadonlyArray<{ type: TrafficType; count: number }> = [
  { type: 'sedan', count: 6 },
  { type: 'van', count: 3 },
  { type: 'truck', count: 3 },
];

const TYPE_ORDER: readonly TrafficType[] = ['sedan', 'van', 'truck'];

export interface TrafficDebugInfo {
  active: number;
  maxActive: number;
  capacity: number;
  spawnChecks: number;
  wallViolations: number;
  spawnViewViolations: number;
}

/**
 * Pooled neutral traffic: 12 slots, three vehicle types, constant speed and no lane
 * changes (V1). Spawn rules keep a lane open in every 60 m window and spawn only far ahead.
 */
export class TrafficSystem {
  readonly group = new THREE.Group();
  readonly views: TrafficContactView[] = [];
  private readonly kit: TrafficVisualKit;
  private readonly slots: TrafficSlot[] = [];
  private readonly rng: Rng;
  private readonly rulesScratch: TrafficRuleVehicle[] = [];
  private readonly candidate: TrafficSpawnCandidate = { lane: 1, s: 0, speed: 0, length: 0 };
  private maxActive: number;
  private spawnTimer = 0;
  private active = 0;
  private debugChecks = 0;
  private debugWallViolations = 0;
  private debugSpawnViolations = 0;

  constructor(rng: Rng, config: GraphicsProfileConfig, blobShadow?: BlobShadowKit) {
    this.group.name = 'traffic';
    this.rng = rng;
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
          lane: 1,
          x: 0,
          s: 0,
          prevS: 0,
          speed: 0,
          halfW: size.width / 2,
          halfL: size.length / 2,
          contacted: false,
          counted: false,
        };
        this.views.push(view);
        this.slots.push({
          type: entry.type,
          active: false,
          lane: 1,
          s: 0,
          prevS: 0,
          speed: 0,
          length: size.length,
          x: 0,
          handle,
          rule: { lane: 1, s: 0, speed: 0, length: size.length },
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

  /** Advances traffic, recycles far vehicles and refills up to the target. */
  step(dt: number, playerS: number, target: number): void {
    const t = BALANCE.traffic;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.prevS = slot.s;
      slot.s += slot.speed * dt;
      if (slot.s < playerS - t.despawnBehind || slot.s > playerS + t.despawnAhead) {
        this.deactivate(slot);
      } else {
        slot.view.prevS = slot.prevS;
        slot.view.s = slot.s;
      }
    }
    this.spawnTimer -= dt;
    const effectiveTarget = Math.min(target, this.maxActive, this.slots.length);
    if (this.active < effectiveTarget && this.spawnTimer <= 0) {
      this.spawnTimer = t.spawnInterval;
      this.trySpawn(playerS);
    }
  }

  /**
   * Detects near-miss passes for this step and calls `onNearMiss` once per vehicle.
   * `previousPlayerS` must be the player's track position before this step's movement.
   */
  collectNearMisses(
    previousPlayerS: number,
    playerS: number,
    playerX: number,
    playerHalfW: number,
    playerSpeed: number,
    onNearMiss: (side: -1 | 1, x: number, z: number) => void,
  ): void {
    for (const slot of this.slots) {
      const view = slot.view;
      if (!view.active || view.counted || view.contacted) continue;
      const lateralGap = Math.abs(playerX - view.x) - (playerHalfW + view.halfW);
      const closingKmh = (playerSpeed - slot.speed) * 3.6;
      const side = nearMissSide(
        previousPlayerS - view.prevS,
        playerS - view.s,
        lateralGap,
        closingKmh,
        view.contacted,
        view.x,
        playerX,
      );
      if (side === 0) continue;
      view.counted = true;
      onNearMiss(side, view.x, -(view.s - playerS));
    }
  }

  /** Places active vehicles for the current render frame (interpolated track position). */
  render(alpha: number, playerS: number): void {
    for (const slot of this.slots) {
      if (!slot.active) continue;
      const s = lerp(slot.prevS, slot.s, alpha);
      slot.handle.visual.root.position.set(slot.x, 0, -(s - playerS));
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
    slot.handle.visual.root.visible = false;
    this.active--;
  }

  private pickType(playerS: number): TrafficType {
    const t = BALANCE.traffic;
    const early = playerS < t.earlyTruckDistance;
    const weights: Record<TrafficType, number> = {
      sedan: early ? 0.6 : 0.55,
      van: early ? 0.3 : 0.25,
      truck: early ? 0.1 : 0.2,
    };
    let roll = this.rng.next();
    for (const type of TYPE_ORDER) {
      roll -= weights[type];
      if (roll < 0) return type;
    }
    return 'sedan';
  }

  private findFreeSlot(type: TrafficType): TrafficSlot | null {
    for (const slot of this.slots) {
      if (slot.type === type && !slot.active) return slot;
    }
    return null;
  }

  private trySpawn(playerS: number): void {
    const t = BALANCE.traffic;
    // Build the rule view of active traffic once per attempt.
    this.rulesScratch.length = 0;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.rule.lane = slot.lane;
      slot.rule.s = slot.s;
      slot.rule.speed = slot.speed;
      slot.rule.length = slot.length;
      this.rulesScratch.push(slot.rule);
    }

    this.debugChecks++;
    if (hasFairnessViolation(this.rulesScratch)) this.debugWallViolations++;

    const preferred = this.pickType(playerS);
    let chosenType: TrafficType | null = null;
    let slot: TrafficSlot | null = null;
    for (const type of [preferred, ...TYPE_ORDER]) {
      slot = this.findFreeSlot(type);
      if (slot) {
        chosenType = type;
        break;
      }
    }
    if (!slot || chosenType === null) return;

    const size = t.types[chosenType];
    const requestedSpeed = kmhToMs(this.rng.range(size.minSpeedKmh, size.maxSpeedKmh));
    const s = playerS + this.rng.range(t.spawnMinAhead, t.spawnMaxAhead);
    const startLane = this.rng.int(0, BALANCE.road.laneCount - 1);
    this.candidate.s = s;
    this.candidate.length = size.length;
    for (let offset = 0; offset < BALANCE.road.laneCount; offset++) {
      const lane = (startLane + offset) % BALANCE.road.laneCount;
      const speed = fitSpeedInLane(this.rulesScratch, lane, s, requestedSpeed);
      if (speed === null) continue;
      this.candidate.lane = lane;
      this.candidate.speed = speed;
      if (!canSpawnTraffic(this.rulesScratch, this.candidate)) continue;

      slot.active = true;
      slot.lane = lane;
      slot.s = s;
      slot.prevS = s;
      slot.speed = speed;
      slot.x = BALANCE.road.laneCenters[lane];
      slot.handle.setColor(this.rng.int(0, 11));
      slot.handle.visual.root.visible = true;
      slot.handle.visual.root.position.set(slot.x, 0, -(s - playerS));
      this.active++;
      slot.view.active = true;
      slot.view.lane = lane;
      slot.view.x = slot.x;
      slot.view.s = s;
      slot.view.prevS = s;
      slot.view.speed = speed;
      slot.view.contacted = false;
      slot.view.counted = false;
      if (s - playerS < t.spawnMinAhead) this.debugSpawnViolations++;
      return;
    }
  }
}
