import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { EFFECTS } from '../config/effects';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import type { BlobShadowKit } from '../render/BlobShadow';
import { clamp, lerp, moveTowards } from '../core/math';
import type { EventBus } from '../core/EventBus';
import type { Rng } from '../core/Rng';
import { createPoliceCarVisual, type PoliceVisualHandle } from '../vehicles/PoliceFactory';
import {
  PoliceModelResource,
  createPoliceInterceptorVisual,
} from '../vehicles/PoliceInterceptorVisual';
import { VehicleBody } from '../vehicles/VehicleBody';
import type { DentImpact } from '../vehicles/VehicleDent';
import {
  clampPoliceAggression,
  isLostContact,
  nextPoliceState,
  policeChaseSpeed,
  type PoliceState,
} from './PoliceState';
import type { TrafficContactView } from './TrafficSystem';

/** Read-only player view for police AI. */
export interface PlayerView {
  s: number;
  x: number;
  speed: number;
  /** Player heading in radians; positive = right. */
  heading: number;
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
  /** Previous simulated position, used for the high-speed swept check. */
  prevX?: number;
  prevS?: number;
  halfW: number;
  halfL: number;
  speed: number;
}

export interface PoliceDebugInfo {
  active: number;
  maxActive: number;
  spawns: number;
  spawnViolations: number;
  nearestGap: number | null;
  laneChanges: number;
  stage: number;
  units: Array<{
    index: number;
    active: boolean;
    state: string;
    gap: number | null;
    x: number;
    speed: number;
    laneTargetX: number;
  }>;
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
  /** Lateral aim from the previous step, used to count real lane changes for debug. */
  lastAimX: number;
  /** Smoothed lateral velocity, used only for the visual yaw during lane changes. */
  visualYaw: number;
  /** Lateral knock velocity from a collision (m/s), decays after the hit. */
  knockVx: number;
  /** Heading kick from a collision (radians/s, positive = right), decays after the hit. */
  yawKick: number;
  /** Seconds left in which AI steers away and does not close on the player. */
  contactTimer: number;
  attackKind: 'rear' | 'side';
  sideSign: 1 | -1;
  slotDelay: number;
  /** Replaced once when the GLB finishes loading; physics and the contact view stay put. */
  handle: PoliceVisualHandle;
  readonly view: PoliceContactView;
}

const LANE_CENTERS = BALANCE.road.laneCenters;
const LANE_COUNT = BALANCE.road.laneCount;
const LANE_WIDTH = BALANCE.road.laneWidth;
const ROAD_LIMIT = BALANCE.road.lateralLimit;
const MAX_SPAWN_ATTEMPTS = 6;

/**
 * Pooled police interceptors with the five-state AI (TECHNICAL_ARCHITECTURE.md §9),
 * spawning behind the player, catch-up pacing, lane changes, pursuit stage tactics
 * (intercept lead, blocking), traffic avoidance and takedown handling.
 */
export class PoliceSystem {
  readonly group = new THREE.Group();
  readonly views: PoliceContactView[] = [];
  private readonly units: PoliceUnit[] = [];
  private readonly rng: Rng;
  private readonly bus: EventBus;
  private readonly blobShadowKit: BlobShadowKit | undefined;
  private maxActive: number;
  private spawnCooldown = 0;
  private flashTime = 0;
  private flashPeriod: number = EFFECTS.sirenFlashPeriod;
  private lastPlayerS = 0;
  private lastPlayerX = 0;
  private playerVx = 0;
  private stage = 1;
  private nightFactor = 0;
  private blobVisible = false;
  private policeModel: PoliceModelResource | null = null;
  private debugSpawns = 0;
  private debugSpawnViolations = 0;
  private debugLaneChanges = 0;

  constructor(
    rng: Rng,
    eventBus: EventBus,
    config: GraphicsProfileConfig,
    blobShadow?: BlobShadowKit,
  ) {
    this.group.name = 'police';
    this.rng = rng;
    this.bus = eventBus;
    this.blobShadowKit = blobShadow;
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
        lastAimX: 0,
        visualYaw: 0,
        knockVx: 0,
        yawKick: 0,
        contactTimer: 0,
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

  /** Gap in meters to the nearest active police unit, or null when none is active. */
  nearestGap(playerS: number): number | null {
    let best: number | null = null;
    for (const unit of this.units) {
      if (!unit.active) continue;
      const gap = Math.abs(unit.body.s - playerS);
      if (best === null || gap < best) best = gap;
    }
    return best;
  }

  applyProfile(config: GraphicsProfileConfig): void {
    this.maxActive = Math.min(config.maxPolice, BALANCE.police.poolSize);
  }

  setBlobVisible(visible: boolean): void {
    this.blobVisible = visible;
    for (const unit of this.units) unit.handle.visual.setBlobVisible(visible);
  }

  /**
   * Swaps every pooled unit to the licensed interceptor GLB. The physics bodies, AI state
   * and collision views stay untouched; only the visual handle is replaced. On a load
   * failure the engine never calls this, so the procedural interceptor stays in use.
   */
  useGltfModel(model: THREE.Group): void {
    this.policeModel?.dispose();
    const resource = new PoliceModelResource(model);
    this.policeModel = resource;
    for (const unit of this.units) {
      const wasVisible = unit.handle.visual.root.visible;
      unit.handle.dispose();
      unit.handle.visual.root.removeFromParent();
      const handle = createPoliceInterceptorVisual(resource, this.blobShadowKit);
      this.group.add(handle.visual.root);
      handle.visual.root.visible = wasVisible;
      handle.setNight(this.nightFactor);
      handle.visual.setBlobVisible(this.blobVisible);
      unit.handle = handle;
    }
  }

  /** Night factor in 0..1: drives head, tail and light bar brightness. */
  setNight(factor: number): void {
    this.nightFactor = Math.min(1, Math.max(0, factor));
    for (const unit of this.units) unit.handle.setNight(this.nightFactor);
  }

  /** Reduced flash lowers the siren flash rate (VISUAL_DESIGN.md §7, §12). */
  setReducedFlash(enabled: boolean): void {
    this.flashPeriod = enabled ? EFFECTS.sirenReducedFlashPeriod : EFFECTS.sirenFlashPeriod;
  }

  reset(): void {
    for (const unit of this.units) {
      unit.active = false;
      unit.slotDelay = 0;
      unit.state = 'spawning';
      unit.lastAimX = unit.body.x;
      unit.visualYaw = 0;
      unit.knockVx = 0;
      unit.yawKick = 0;
      unit.contactTimer = 0;
      unit.handle.visual.root.visible = false;
      unit.handle.visual.root.rotation.set(0, 0, 0);
      unit.handle.visual.reset();
      unit.handle.setBrake(false);
      unit.handle.setNight(this.nightFactor);
      this.syncView(unit);
    }
    this.spawnCooldown = 0;
    this.lastPlayerS = 0;
    this.lastPlayerX = 0;
    this.playerVx = 0;
    this.stage = 1;
    this.debugSpawns = 0;
    this.debugSpawnViolations = 0;
    this.debugLaneChanges = 0;
  }

  /** Advances every active unit and requests spawns up to the target count. */
  step(
    dt: number,
    player: PlayerView,
    traffic: readonly TrafficContactView[],
    target: number,
    stage = 1,
  ): void {
    const p = BALANCE.police;
    if (dt > 0) {
      const instantVx = (player.x - this.lastPlayerX) / dt;
      this.playerVx = lerp(this.playerVx, instantVx, Math.min(1, dt * 6));
    }
    this.lastPlayerS = player.s;
    this.lastPlayerX = player.x;
    this.stage = stage;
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
        unit.visualYaw = 0;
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
      unit.contactTimer = Math.max(0, unit.contactTimer - dt);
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

      // Stage 2+ leads the player's lateral movement to cut off lane changes.
      const playerLead =
        this.stage >= 2 ? clamp(player.x + this.playerVx * 0.9, -ROAD_LIMIT, ROAD_LIMIT) : player.x;

      let targetX = unit.laneTargetX;
      switch (unit.state) {
        case 'spawning':
          targetX = unit.laneTargetX;
          break;
        case 'pursuing':
          targetX = avoidLaneX ?? playerLead;
          break;
        case 'attacking': {
          if (unit.attackKind === 'rear') {
            targetX = playerLead;
          } else {
            targetX = this.sideRamTarget(unit, player, gap);
          }
          // Stage 3 pressure: one unit blocks beside the player instead of lining up behind.
          if (this.stage >= 3 && unit.attackKind === 'rear' && gap >= -2 && gap <= 22) {
            targetX = player.x + unit.sideSign * p.blockOffset;
          }
          break;
        }
        case 'recovering':
          targetX = avoidLaneX ?? player.x + unit.sideSign * LANE_WIDTH;
          break;
      }
      targetX = clamp(targetX, -ROAD_LIMIT + 0.3, ROAD_LIMIT - 0.3);
      if (unit.state === 'pursuing' && avoidLaneX !== null) unit.laneTargetX = avoidLaneX;

      let targetSpeed = policeChaseSpeed(
        unit.state,
        gap,
        player.speed,
        unit.aggression,
        player.nitroActive,
      );
      if (unit.state === 'attacking') {
        targetSpeed += (unit.aggression - 1) * 1.5;
      }
      // Stage 3 keeps up the pressure: the blocking unit is a little quicker to close.
      if (this.stage >= 3 && unit.state === 'pursuing' && gap > p.catchUpGapStart) {
        targetSpeed = Math.min(
          player.nitroActive ? p.topSpeed : BALANCE.player.nitroTopSpeed - 0.5,
          targetSpeed + p.stage3Pressure,
        );
      }
      targetSpeed = Math.min(targetSpeed, brakeTo);

      // Right after an impact the unit steers to its own side of the player and holds back,
      // so the AI never drives it straight back inside the player car.
      if (unit.contactTimer > 0 && unit.state !== 'spawning') {
        const away = b.x >= player.x ? 1 : -1;
        const sep = player.halfW + BALANCE.police.width / 2 + 0.8;
        targetX = clamp(player.x + away * sep, -ROAD_LIMIT + 0.3, ROAD_LIMIT - 0.3);
        if (gap > -4) targetSpeed = Math.min(targetSpeed, Math.max(0, player.speed - 1));
      }

      // Count a lane change when the lateral aim switches to a new lane (>= 1.5 m jump).
      if (Math.abs(targetX - unit.lastAimX) > 1.5 && Math.abs(b.x - targetX) > 0.6) {
        this.debugLaneChanges++;
      }
      unit.lastAimX = targetX;
      const laneGain = 1 + (p.laneChangeRate - 2.4) * 0.15;
      const lateralStep = p.corneringSpeed * dt * clamp(b.speed / 15, 0, 1) * laneGain;
      const prevX = b.x;
      b.x = clamp(moveTowards(b.x, targetX, lateralStep), -ROAD_LIMIT, ROAD_LIMIT);
      if (b.speed < targetSpeed) {
        b.speed = Math.min(targetSpeed, b.speed + p.acceleration * unit.aggression * dt);
      } else {
        b.speed = Math.max(targetSpeed, b.speed - p.braking * dt);
      }
      b.s += b.speed * dt;

      // Collision knock: lateral velocity and yaw kick decay over a few tenths of a second.
      const c = BALANCE.collision;
      if (unit.knockVx !== 0) {
        b.x = clamp(b.x + unit.knockVx * dt, -ROAD_LIMIT, ROAD_LIMIT);
        unit.knockVx *= Math.exp(-dt / c.policeKnockDecay);
        if (Math.abs(unit.knockVx) < 0.05) unit.knockVx = 0;
      }
      if (unit.yawKick !== 0) {
        unit.yawKick *= Math.exp(-dt / 0.18);
        if (Math.abs(unit.yawKick) < 0.01) unit.yawKick = 0;
      }

      if (dt > 0) {
        const lateralSpeed = (b.x - prevX) / dt;
        const targetYaw = -clamp(lateralSpeed / p.corneringSpeed, -1, 1) * 0.22;
        unit.visualYaw = lerp(unit.visualYaw, targetYaw, Math.min(1, dt * 8));
      }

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

  /**
   * Applies a collision impulse to a police unit: world lateral kick, track speed change,
   * heading kick and a short AI separation window away from the player.
   */
  impact(index: number, dvx: number, dvs: number, yawKick: number, playerX: number): void {
    const unit = this.units[index];
    if (!unit || !unit.active) return;
    const c = BALANCE.collision;
    const b = unit.body;
    unit.knockVx = clamp(unit.knockVx + (Number.isFinite(dvx) ? dvx : 0), -14, 14);
    const nextSpeed = b.speed + (Number.isFinite(dvs) ? dvs : 0);
    b.speed = clamp(nextSpeed, 0, BALANCE.police.topSpeed);
    unit.yawKick = clamp(unit.yawKick + (Number.isFinite(yawKick) ? yawKick : 0), -1.2, 1.2);
    unit.contactTimer = c.policeAiCooldown;
    unit.sideSign = b.x >= playerX ? 1 : -1;
    unit.view.speed = b.speed;
    this.syncView(unit);
  }

  /** Applies a localized collision dent to a pooled police unit's GLB body. */
  applyDent(index: number, impact: DentImpact): boolean {
    const unit = this.units[index];
    if (!unit || !unit.active) return false;
    return unit.handle.applyDent?.(impact) ?? false;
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
        unit.handle.setBrake(true);
      } else {
        root.rotation.y = unit.visualYaw - unit.yawKick;
        const red = Math.floor((this.flashTime + unit.index * 0.11) / this.flashPeriod) % 2 === 0;
        unit.handle.redLight.visible = red;
        unit.handle.blueLight.visible = !red;
        unit.handle.setBrake(
          unit.state === 'recovering' || (unit.view.speed < 1 && unit.state === 'spawning'),
        );
      }
      unit.handle.advance?.(dt, unit.view.speed);
    }
  }

  getDebugInfo(): PoliceDebugInfo {
    const units = this.units.map((unit) => ({
      index: unit.index,
      active: unit.active,
      state: unit.state,
      gap: unit.active ? this.lastPlayerS - unit.body.s : null,
      x: unit.body.x,
      speed: unit.body.speed,
      laneTargetX: unit.laneTargetX,
    }));
    return {
      active: this.activeCount,
      maxActive: this.maxActive,
      spawns: this.debugSpawns,
      spawnViolations: this.debugSpawnViolations,
      nearestGap: this.nearestGap(this.lastPlayerS),
      laneChanges: this.debugLaneChanges,
      stage: this.stage,
      units,
    };
  }

  dispose(): void {
    for (const unit of this.units) {
      unit.handle.dispose();
      unit.handle.visual.root.removeFromParent();
    }
    this.units.length = 0;
    this.policeModel?.dispose();
    this.policeModel = null;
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
      unit.sideSign = this.rng.chance(0.5) ? 1 : -1;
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
    const startLane = this.rng.int(0, LANE_COUNT - 1);
    // Try a few behind distances so traffic does not block a spawn for long.
    for (let attempt = 0; attempt < MAX_SPAWN_ATTEMPTS; attempt++) {
      const s = player.s - this.rng.range(p.spawnMinBehind, p.spawnMaxBehind);
      for (let offset = 0; offset < LANE_COUNT; offset++) {
        const lane = (startLane + offset) % LANE_COUNT;
        if (lane === playerLane && attempt < MAX_SPAWN_ATTEMPTS - 1) continue;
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
        slot.visualYaw = 0;
        // Spawn with enough pace to close on the player quickly.
        const initialSpeed = Math.max(
          Math.min(p.topSpeed, player.speed + 15),
          Math.min(p.topSpeed, player.speed + 6),
        );
        slot.body.reset(LANE_CENTERS[lane], s, initialSpeed);
        slot.handle.visual.reset();
        slot.handle.setNight(this.nightFactor);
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
  }

  private syncView(unit: PoliceUnit): void {
    const b = unit.body;
    unit.view.active = unit.active;
    unit.view.state = unit.state;
    unit.view.collidable =
      unit.active && unit.state !== 'disabled' && unit.invulnerableTimer <= 0;
    unit.view.x = b.x;
    unit.view.s = b.s;
    unit.view.prevX = b.prevX;
    unit.view.prevS = b.prevS;
    unit.view.speed = b.speed;
  }
}
