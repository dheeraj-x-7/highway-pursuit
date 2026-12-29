import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { EFFECTS } from '../config/effects';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import type { BlobShadowKit } from '../render/BlobShadow';
import { clamp, lerp, moveTowards } from '../core/math';
import type { EventBus } from '../core/EventBus';
import type { Rng } from '../core/Rng';
import { createPoliceCarVisual, type PoliceVisualHandle } from '../vehicles/PoliceFactory';
import { VehicleBody } from '../vehicles/VehicleBody';
import {
  clampPoliceAggression,
  isLostContact,
  nextPoliceState,
  policeSpeedTarget,
  type PoliceState,
} from './PoliceState';
import type { TrafficContactView } from './TrafficSystem';

/** Read-only player view for police AI. */
export interface PlayerView {
  s: number;
  x: number;
  speed: number;
  nitroActive: boolean;
  halfW: number;
  halfL: number;
}

/** Contact view used by the collision system and rendering. */
export interface PoliceContactView {
  readonly index: number;
  active: boolean;
  collidable: boolean;
  state: PoliceState;
  x: number;
  s: number;
  halfW: number;
  halfL: number;
  speed: number;
}

export interface PoliceDebugInfo {
  active: number;
  maxActive: number;
  spawns: number;
  spawnViolations: number;
}

interface PoliceUnit {
  readonly index: number;
  active: boolean;
  state: PoliceState;
  readonly body: VehicleBody;
  health: number;
  stateTimer: number;
  invulnerableTimer: number;
  aggression: number;
  laneTargetX: number;
  attackKind: 'rear' | 'side';
  sideSign: 1 | -1;
  slotDelay: number;
  readonly handle: PoliceVisualHandle;
  readonly view: PoliceContactView;
}

const LANE_CENTERS = BALANCE.road.laneCenters;
const LANE_COUNT = BALANCE.road.laneCount;
const LANE_WIDTH = BALANCE.road.laneWidth;
const ROAD_LIMIT = BALANCE.road.lateralLimit;

/**
 * Pooled police interceptors with the five-state AI (TECHNICAL_ARCHITECTURE.md §9),
 * spawning behind the player, simple traffic avoidance and takedown handling.
 */
export class PoliceSystem {
  readonly group = new THREE.Group();
  readonly views: PoliceContactView[] = [];
  private readonly units: PoliceUnit[] = [];
  private readonly rng: Rng;
  private readonly bus: EventBus;
  private maxActive: number;
  private spawnCooldown = 0;
  private flashTime = 0;
  private flashPeriod: number = EFFECTS.sirenFlashPeriod;
  private lastPlayerS = 0;
  private debugSpawns = 0;
  private debugSpawnViolations = 0;

  constructor(
    rng: Rng,
    eventBus: EventBus,
    config: GraphicsProfileConfig,
    blobShadow?: BlobShadowKit,
  ) {
    this.group.name = 'police';
    this.rng = rng;
    this.bus = eventBus;
    this.maxActive = Math.min(config.maxPolice, BALANCE.police.poolSize);
    for (let i = 0; i < BALANCE.police.poolSize; i++) {
      const handle = createPoliceCarVisual(blobShadow);
      this.group.add(handle.visual.root);
      const view: PoliceContactView = {
        index: i,
        active: false,
        collidable: false,
        state: 'spawning',
        x: 0,
        s: 0,
        halfW: BALANCE.police.width / 2,
        halfL: BALANCE.police.length / 2,
        speed: 0,
      };
      this.views.push(view);
      this.units.push({
        index: i,
        active: false,
        state: 'spawning',
        body: new VehicleBody(BALANCE.police.width, BALANCE.police.length),
        health: BALANCE.police.startHealth,
        stateTimer: 0,
        invulnerableTimer: 0,
        aggression: 1,
        laneTargetX: 0,
        attackKind: 'rear',
        sideSign: 1,
        slotDelay: 0,
        handle,
        view,
      });
    }
  }

  get activeCount(): number {
    let count = 0;
    for (const unit of this.units) if (unit.active) count++;
    return count;
  }

  applyProfile(config: GraphicsProfileConfig): void {
    this.maxActive = Math.min(config.maxPolice, BALANCE.police.poolSize);
  }

  setBlobVisible(visible: boolean): void {
    for (const unit of this.units) unit.handle.visual.setBlobVisible(visible);
  }

  /** Reduced flash lowers the siren flash rate (VISUAL_DESIGN.md §7, §12). */
  setReducedFlash(enabled: boolean): void {
    this.flashPeriod = enabled ? EFFECTS.sirenReducedFlashPeriod : EFFECTS.sirenFlashPeriod;
  }

  reset(): void {
    for (const unit of this.units) {
      unit.active = false;
      unit.slotDelay = 0;
      unit.handle.visual.root.visible = false;
      unit.handle.visual.root.rotation.set(0, 0, 0);
      unit.handle.visual.reset();
      this.syncView(unit);
    }
    this.spawnCooldown = 0;
    this.debugSpawns = 0;
    this.debugSpawnViolations = 0;
  }

  /** Advances every active unit and requests spawns up to the target count. */
  step(dt: number, player: PlayerView, traffic: readonly TrafficContactView[], target: number): void {
    const p = BALANCE.police;
    this.lastPlayerS = player.s;
    this.spawnCooldown = Math.max(0, this.spawnCooldown - dt);
    for (const unit of this.units) {
      if (!unit.active) unit.slotDelay = Math.max(0, unit.slotDelay - dt);
    }

    const effectiveTarget = Math.min(target, this.maxActive, this.units.length);
    if (this.activeCount < effectiveTarget && this.spawnCooldown <= 0) {
      this.trySpawn(player, traffic);
    }

    for (const unit of this.units) {
      if (!unit.active) continue;
      const b = unit.body;
      b.capturePrevious();

      if (unit.state === 'disabled') {
        unit.stateTimer += dt;
        b.speed = Math.max(0, b.speed - p.braking * dt);
        b.s += b.speed * dt;
        if (unit.stateTimer >= p.disabledTime) {
          unit.active = false;
          unit.slotDelay = p.replacementDelay;
          unit.handle.visual.root.visible = false;
        }
        this.syncView(unit);
        continue;
      }

      unit.stateTimer += dt;
      unit.invulnerableTimer = Math.max(0, unit.invulnerableTimer - dt);
      const gap = player.s - b.s;

      if (isLostContact(unit.state, gap)) {
        // Too far behind: return the slot to the pool and try a fresh spawn later.
        unit.active = false;
        unit.slotDelay = 0;
        unit.handle.visual.root.visible = false;
        this.syncView(unit);
        continue;
      }

      // Traffic avoidance: look ahead in the current lane.
      let brakeTo = Infinity;
      let avoidLaneX: number | null = null;
      if (unit.state !== 'spawning') {
        const obstacle = this.findTrafficAhead(unit, traffic);
        if (obstacle) {
          brakeTo = obstacle.speed;
          const currentLane = this.nearestLane(b.x);
          for (const lane of [currentLane + 1, currentLane - 1]) {
            if (lane < 0 || lane >= LANE_COUNT) continue;
            if (this.isLaneFree(lane, b.s, traffic)) {
              avoidLaneX = LANE_CENTERS[lane];
              break;
            }
          }
        }
      }

      let targetX = unit.laneTargetX;
      switch (unit.state) {
        case 'spawning':
          targetX = unit.laneTargetX;
          break;
        case 'pursuing':
          targetX = avoidLaneX ?? player.x;
          break;
        case 'attacking': {
          targetX = unit.attackKind === 'rear' ? player.x : this.sideRamTarget(unit, player, gap);
          break;
        }
        case 'recovering':
          targetX = avoidLaneX ?? player.x + unit.sideSign * LANE_WIDTH;
          break;
      }
      targetX = clamp(targetX, -ROAD_LIMIT + 0.3, ROAD_LIMIT - 0.3);
      if (unit.state === 'pursuing' && avoidLaneX !== null) unit.laneTargetX = avoidLaneX;

      let targetSpeed = policeSpeedTarget(unit.state, gap, player.speed);
      if (unit.state === 'attacking') {
        targetSpeed += (unit.aggression - 1) * 1.5;
      }
      targetSpeed = Math.min(targetSpeed, brakeTo);

      const lateralStep = p.corneringSpeed * dt * clamp(b.speed / 15, 0, 1);
      b.x = clamp(moveTowards(b.x, targetX, lateralStep), -ROAD_LIMIT, ROAD_LIMIT);
      if (b.speed < targetSpeed) {
        b.speed = Math.min(targetSpeed, b.speed + p.acceleration * unit.aggression * dt);
      } else {
        b.speed = Math.max(targetSpeed, b.speed - p.braking * dt);
      }
      b.s += b.speed * dt;

      const next = nextPoliceState({
        state: unit.state,
        health: unit.health,
        gap,
        overshoot: -gap,
        stateTimer: unit.stateTimer,
        invulnerableTimer: unit.invulnerableTimer,
      });
      if (next !== unit.state) this.enterState(unit, next);
      this.syncView(unit);
    }
  }

  /** Applies damage. Returns true when this hit disabled the unit (takedown). */
  damage(index: number, amount: number): boolean {
    const unit = this.units[index];
    if (!unit || !unit.active || unit.state === 'disabled') return false;
    unit.health = Math.max(0, unit.health - Math.max(0, amount));
    if (unit.health <= 0) {
      this.enterState(unit, 'disabled');
      unit.stateTimer = 0;
      this.bus.emit('policeDisabled', {
        x: unit.body.x,
        z: -(unit.body.s - this.lastPlayerS),
      });
      return true;
    }
    return false;
  }

  push(index: number, dx: number, ds = 0): void {
    const unit = this.units[index];
    if (!unit || !unit.active) return;
    unit.body.x = clamp(unit.body.x + dx, -ROAD_LIMIT, ROAD_LIMIT);
    unit.body.s += ds;
    this.syncView(unit);
  }

  setSpeed(index: number, speed: number): void {
    const unit = this.units[index];
    if (!unit || !unit.active) return;
    unit.body.speed = clamp(speed, 0, BALANCE.police.topSpeed);
    unit.view.speed = unit.body.speed;
  }

  slow(index: number, factor: number): void {
    const unit = this.units[index];
    if (!unit || !unit.active) return;
    unit.body.speed = Math.max(0, unit.body.speed * clamp(factor, 0, 1));
    unit.view.speed = unit.body.speed;
  }

  /** Called after a contact with the player or traffic: an attack is over. */
  forceRecover(index: number): void {
    const unit = this.units[index];
    if (!unit || !unit.active || unit.state === 'disabled') return;
    if (unit.state !== 'recovering') this.enterState(unit, 'recovering');
  }

  /** Places active units for the current render frame and flashes the light bar. */
  render(alpha: number, playerS: number, dt: number): void {
    this.flashTime += dt;
    for (const unit of this.units) {
      if (!unit.active) continue;
      const b = unit.body;
      const root = unit.handle.visual.root;
      root.position.set(
        lerp(b.prevX, b.x, alpha),
        0,
        -(lerp(b.prevS, b.s, alpha) - playerS),
      );
      if (unit.state === 'disabled') {
        root.rotation.y += dt * 7;
        unit.handle.redLight.visible = false;
        unit.handle.blueLight.visible = false;
      } else {
        root.rotation.y = 0;
        const red = Math.floor((this.flashTime + unit.index * 0.11) / this.flashPeriod) % 2 === 0;
        unit.handle.redLight.visible = red;
        unit.handle.blueLight.visible = !red;
      }
    }
  }

  getDebugInfo(): PoliceDebugInfo {
    return {
      active: this.activeCount,
      maxActive: this.maxActive,
      spawns: this.debugSpawns,
      spawnViolations: this.debugSpawnViolations,
    };
  }

  dispose(): void {
    for (const unit of this.units) {
      unit.handle.dispose();
      unit.handle.visual.root.removeFromParent();
    }
    this.units.length = 0;
    this.group.removeFromParent();
    this.group.clear();
  }

  private enterState(unit: PoliceUnit, next: PoliceState): void {
    const p = BALANCE.police;
    unit.state = next;
    unit.stateTimer = 0;
    unit.laneTargetX = unit.body.x;
    if (next === 'attacking') {
      unit.attackKind = this.rng.chance(p.sideRamChance) ? 'side' : 'rear';
    }
  }

  private sideRamTarget(unit: PoliceUnit, player: PlayerView, gap: number): number {
    if (gap > 3) {
      return player.x + unit.sideSign * (player.halfW + BALANCE.police.width / 2 + 0.5);
    }
    return player.x;
  }

  private nearestLane(x: number): number {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < LANE_COUNT; i++) {
      const d = Math.abs(x - LANE_CENTERS[i]);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  private findTrafficAhead(
    unit: PoliceUnit,
    traffic: readonly TrafficContactView[],
  ): TrafficContactView | null {
    const p = BALANCE.police;
    const b = unit.body;
    let nearest: TrafficContactView | null = null;
    let nearestGap = Infinity;
    for (const tv of traffic) {
      if (!tv.active) continue;
      const ahead = tv.s - b.s;
      if (ahead <= 0 || ahead >= p.avoidLookahead) continue;
      if (Math.abs(tv.x - b.x) >= BALANCE.road.laneWidth / 2 + 0.2) continue;
      if (ahead < nearestGap) {
        nearestGap = ahead;
        nearest = tv;
      }
    }
    return nearest;
  }

  private isLaneFree(
    lane: number,
    s: number,
    traffic: readonly TrafficContactView[],
  ): boolean {
    const p = BALANCE.police;
    const laneX = LANE_CENTERS[lane];
    for (const tv of traffic) {
      if (!tv.active) continue;
      if (Math.abs(tv.x - laneX) > 0.6) continue;
      if (tv.s > s - p.laneFreeBehind && tv.s < s + p.laneFreeAhead) return false;
    }
    for (const other of this.units) {
      if (!other.active) continue;
      if (Math.abs(other.body.x - laneX) > 1.2) continue;
      if (other.body.s > s - p.laneFreeBehind && other.body.s < s + p.laneFreeAhead) return false;
    }
    return true;
  }

  private trySpawn(player: PlayerView, traffic: readonly TrafficContactView[]): void {
    const p = BALANCE.police;
    let slot: PoliceUnit | null = null;
    for (const unit of this.units) {
      if (!unit.active && unit.slotDelay <= 0) {
        slot = unit;
        break;
      }
    }
    if (!slot) return;

    const playerLane = this.nearestLane(player.x);
    const s = player.s - this.rng.range(p.spawnMinBehind, p.spawnMaxBehind);
    const startLane = this.rng.int(0, LANE_COUNT - 1);
    for (let offset = 0; offset < LANE_COUNT; offset++) {
      const lane = (startLane + offset) % LANE_COUNT;
      if (lane === playerLane) continue;
      if (!this.isLaneFree(lane, s, traffic)) continue;

      slot.active = true;
      slot.state = 'spawning';
      slot.stateTimer = 0;
      slot.invulnerableTimer = p.spawnInvulnerableTime;
      slot.health = p.startHealth;
      slot.aggression = clampPoliceAggression(this.rng.range(p.aggressionMin, p.aggressionMax));
      slot.attackKind = 'rear';
      slot.sideSign = this.rng.chance(0.5) ? 1 : -1;
      slot.laneTargetX = LANE_CENTERS[lane];
      const initialSpeed = Math.min(p.topSpeed, player.speed + 15);
      slot.body.reset(LANE_CENTERS[lane], s, initialSpeed);
      slot.handle.visual.reset();
      slot.handle.visual.root.visible = true;
      slot.handle.visual.root.rotation.set(0, 0, 0);
      this.spawnCooldown = p.spawnCooldown;
      this.debugSpawns++;
      if (s > player.s - p.spawnMinBehind + 1e-6 || s < player.s - p.spawnMaxBehind - 1e-6) {
        this.debugSpawnViolations++;
      }
      this.syncView(slot);
      return;
    }
  }

  private syncView(unit: PoliceUnit): void {
    const b = unit.body;
    unit.view.active = unit.active;
    unit.view.state = unit.state;
    unit.view.collidable =
      unit.active && unit.state !== 'disabled' && unit.invulnerableTimer <= 0;
    unit.view.x = b.x;
    unit.view.s = b.s;
    unit.view.speed = b.speed;
  }
}
