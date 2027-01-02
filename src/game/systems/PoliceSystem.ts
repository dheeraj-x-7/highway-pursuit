import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { EFFECTS } from '../config/effects';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import type { BlobShadowKit } from '../render/BlobShadow';
import { clamp, lerp, lerpAngle, wrapAngle } from '../core/math';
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
import {
  createRoadHit,
  createRoutePoint,
  type RoadHit,
  type RoadNetwork,
  type Route,
  type RoutePoint,
} from '../world/roadGraph';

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
  /** Road elevation under the player, used for layer-aware routing. */
  y?: number;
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
  // Optional open-world fields (CollisionSystem falls back cleanly when absent).
  y?: number;
  heading?: number;
  /** Collider yaw for CollisionRules (-heading). */
  yaw?: number;
  vx?: number;
  vs?: number;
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
  lastAimX: number;
  visualYaw: number;
  knockVx: number;
  knockVs: number;
  yawKick: number;
  contactTimer: number;
  attackKind: 'rear' | 'side';
  sideSign: 1 | -1;
  slotDelay: number;
  x: number;
  s: number;
  y: number;
  prevX: number;
  prevS: number;
  prevY: number;
  prevHeading: number;
  route: Route;
  routeTravelled: number;
  routeTimer: number;
  routeTargetX: number;
  routeTargetS: number;
  handle: PoliceVisualHandle;
  readonly view: PoliceContactView;
}

const EMPTY_ROUTE: Route = { legs: [], length: 0 };
const ROUTE_INTERVAL_MIN = 0.45;
const ROUTE_INTERVAL_MAX = 0.7;
const ROUTE_REPATH_DISTANCE = 28;
const MAX_SPAWN_ATTEMPTS = 6;

/**
 * Pooled police interceptors with the five-state AI (TECHNICAL_ARCHITECTURE.md §9) that
 * navigate the open-world road graph: each unit routes to the player with the graph's
 * shortest-time search, follows the route with pure-pursuit steering, keeps to the road
 * bounds and reuses the state machine, damage and collision APIs.
 */
export class PoliceSystem {
  readonly group = new THREE.Group();
  readonly views: PoliceContactView[] = [];
  private readonly units: PoliceUnit[] = [];
  private readonly rng: Rng;
  private readonly bus: EventBus;
  private readonly blobShadowKit: BlobShadowKit | undefined;
  private readonly network: RoadNetwork | null;
  private readonly routeScratch: RoutePoint = createRoutePoint();
  private readonly hitScratch: RoadHit = createRoadHit();
  private maxActive: number;
  private spawnCooldown = 0;
  private flashTime = 0;
  private flashPeriod: number = EFFECTS.sirenFlashPeriod;
  private lastPlayerS = 0;
  private lastPlayerX = 0;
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
    network: RoadNetwork | null = null,
  ) {
    this.group.name = 'police';
    this.rng = rng;
    this.bus = eventBus;
    this.blobShadowKit = blobShadow;
    this.network = network;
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
        y: 0,
        heading: 0,
        yaw: 0,
        vx: 0,
        vs: 0,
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
        knockVs: 0,
        yawKick: 0,
        contactTimer: 0,
        attackKind: 'rear',
        sideSign: 1,
        slotDelay: 0,
        x: 0,
        s: 0,
        y: 0,
        prevX: 0,
        prevS: 0,
        prevY: 0,
        prevHeading: 0,
        route: EMPTY_ROUTE,
        routeTravelled: 0,
        routeTimer: 0,
        routeTargetX: 0,
        routeTargetS: 0,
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
      const gap = Math.hypot(unit.body.x - this.lastPlayerX, unit.body.s - playerS);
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
   * and collision views stay untouched; only the visual handle is replaced.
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

  setNight(factor: number): void {
    this.nightFactor = Math.min(1, Math.max(0, factor));
    for (const unit of this.units) unit.handle.setNight(this.nightFactor);
  }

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
      unit.knockVs = 0;
      unit.yawKick = 0;
      unit.contactTimer = 0;
      unit.route = EMPTY_ROUTE;
      unit.routeTravelled = 0;
      unit.routeTimer = 0;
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
    this.lastPlayerS = player.s;
    this.lastPlayerX = player.x;
    this.stage = stage;
    this.spawnCooldown = Math.max(0, this.spawnCooldown - dt);
    for (const unit of this.units) {
      if (!unit.active) unit.slotDelay = Math.max(0, unit.slotDelay - dt);
    }

    const net = this.network;
    const effectiveTarget = Math.min(target, this.maxActive, this.units.length);
    if (net && this.activeCount < effectiveTarget && this.spawnCooldown <= 0) {
      this.trySpawn(player, traffic, net);
    }
    if (!net) {
      for (const unit of this.units) if (unit.active) this.syncView(unit);
      return;
    }

    for (const unit of this.units) {
      if (!unit.active) continue;
      const p = BALANCE.police;
      const b = unit.body;
      b.capturePrevious();
      unit.prevX = unit.x;
      unit.prevS = unit.s;
      unit.prevY = unit.y;
      unit.prevHeading = b.heading;

      if (unit.state === 'disabled') {
        unit.stateTimer += dt;
        b.speed = Math.max(0, b.speed - p.braking * dt);
        b.x += Math.sin(b.heading) * b.speed * dt;
        b.s += Math.cos(b.heading) * b.speed * dt;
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

      // Gap along the player's forward axis and along the remaining route.
      const pfx = Math.sin(player.heading);
      const pfs = Math.cos(player.heading);
      const relX = player.x - b.x;
      const relS = player.s - b.s;
      const forward = relX * pfx + relS * pfs;
      const routeRemaining = Math.max(0, unit.route.length - unit.routeTravelled);
      const gap = forward >= 0 ? Math.min(Math.max(forward, Math.min(routeRemaining, 260)), 260) : forward;
      if (isLostContact(unit.state, gap)) {
        unit.active = false;
        unit.slotDelay = 0;
        unit.handle.visual.root.visible = false;
        this.syncView(unit);
        continue;
      }

      // Recompute the road route to the player when needed or when the player moved away.
      unit.routeTimer -= dt;
      const targetMoved = Math.hypot(player.x - unit.routeTargetX, player.s - unit.routeTargetS);
      if (
        unit.routeTimer <= 0 ||
        unit.route.legs.length === 0 ||
        unit.routeTravelled >= unit.route.length - 1 ||
        targetMoved > ROUTE_REPATH_DISTANCE
      ) {
        unit.route = net.findRoute(b.x, b.s, unit.y, player.x, player.s, player.y ?? 0);
        unit.routeTravelled = 0;
        unit.routeTimer = this.rng.range(ROUTE_INTERVAL_MIN, ROUTE_INTERVAL_MAX);
        unit.routeTargetX = player.x;
        unit.routeTargetS = player.s;
      }

      const lookahead = clamp(7 + b.speed * 0.32, 7, 20);
      const travel = Math.min(unit.route.length, unit.routeTravelled + lookahead);
      const targetPoint = net.routePoint(unit.route, travel, this.routeScratch);
      let diff = 0;
      const tdx = targetPoint.x - b.x;
      const tds = targetPoint.s - b.s;
      if (Math.hypot(tdx, tds) > 0.4) {
        const desiredHeading = Math.atan2(tdx, tds);
        diff = Math.atan2(Math.sin(desiredHeading - b.heading), Math.cos(desiredHeading - b.heading));
      }

      // Traffic avoidance: slow down behind a vehicle ahead and steer around it.
      let brakeTo = Infinity;
      let steerBias = 0;
      if (unit.state !== 'spawning') {
        const obstacle = this.findTrafficAhead(unit, traffic);
        if (obstacle) {
          brakeTo = Math.max(0, obstacle.speed - 1);
          const rx = Math.cos(b.heading);
          const rs = -Math.sin(b.heading);
          const lateral =
            (obstacle.x - b.x) * rx + (obstacle.s - b.s) * rs;
          steerBias = lateral >= 0 ? -0.32 : 0.32;
        }
      }

      // Stage pressure and contact recovery shape the desired pace.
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
      if (this.stage >= 3 && unit.state === 'pursuing' && gap > p.catchUpGapStart) {
        targetSpeed = Math.min(
          player.nitroActive ? p.topSpeed : BALANCE.player.nitroTopSpeed - 0.5,
          targetSpeed + p.stage3Pressure,
        );
      }
      if (unit.contactTimer > 0 && unit.state !== 'spawning') {
        if (forward > -4) targetSpeed = Math.min(targetSpeed, Math.max(0, player.speed - 1));
      }
      targetSpeed = Math.min(targetSpeed, brakeTo);
      // Slow down for sharp steering so units stay on the road at junctions.
      const turnFactor = clamp(1 - Math.abs(diff) * 0.85, 0.3, 1);
      targetSpeed *= turnFactor;
      targetSpeed = clamp(targetSpeed, 0, p.topSpeed);

      if (b.speed < targetSpeed) {
        b.speed = Math.min(targetSpeed, b.speed + p.acceleration * unit.aggression * dt);
      } else {
        b.speed = Math.max(targetSpeed, b.speed - p.braking * dt);
      }

      // Steering: pure pursuit toward the lookahead point with a speed-aware yaw cap.
      const steerAngle = diff + steerBias;
      const yawCap = clamp(p.corneringSpeed / Math.max(6, b.speed), 0.35, 2.6);
      const desiredYawRate = clamp(steerAngle * 3.4, -yawCap, yawCap);
      b.angularVelocity = lerp(b.angularVelocity, desiredYawRate, Math.min(1, dt * 9));
      if (unit.yawKick !== 0) {
        unit.yawKick *= Math.exp(-dt / 0.18);
        if (Math.abs(unit.yawKick) < 0.01) unit.yawKick = 0;
      }
      b.heading = wrapAngle(b.heading + (b.angularVelocity + unit.yawKick) * dt);

      const sinH = Math.sin(b.heading);
      const cosH = Math.cos(b.heading);
      unit.knockVx *= Math.exp(-dt / 0.3);
      unit.knockVs *= Math.exp(-dt / 0.3);
      if (Math.abs(unit.knockVx) < 0.05) unit.knockVx = 0;
      if (Math.abs(unit.knockVs) < 0.05) unit.knockVs = 0;
      b.x += (b.speed * sinH + unit.knockVx) * dt;
      b.s += (b.speed * cosH + unit.knockVs) * dt;

      // Keep the unit on the road surface and its current elevation layer.
      const hit = net.nearest(b.x, b.s, unit.y, this.hitScratch);
      if (hit.found && hit.edge && hit.distance < 40) {
        const allowed = Math.max(1.5, hit.width / 2 - 0.7);
        if (Math.abs(hit.lateral) > allowed) {
          const excess = hit.lateral - Math.sign(hit.lateral) * allowed;
          b.x -= hit.nx * excess;
          b.s -= hit.ns * excess;
        }
        unit.y = hit.y;
      }
      b.prevX = unit.prevX;
      b.prevS = unit.prevS;
      unit.x = b.x;
      unit.s = b.s;

      // Store the tracked lateral aim for diagnostics / lane-change counts.
      const lateralAim = Math.sin(b.heading) * 0 + targetPoint.x - b.x;
      if (Math.abs(lateralAim - unit.lastAimX) > 1.5) this.debugLaneChanges++;
      unit.lastAimX = lateralAim;
      unit.laneTargetX = lateralAim;
      unit.visualYaw = lerp(unit.visualYaw, clamp(diff * 0.18, -0.2, 0.2), Math.min(1, dt * 6));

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
    unit.body.x += dx;
    unit.body.s += ds;
    unit.x = unit.body.x;
    unit.s = unit.body.s;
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
   * Applies a collision impulse to a police unit: world velocity change, heading kick and
   * a short AI separation window away from the player.
   */
  impact(index: number, dvx: number, dvs: number, yawKick: number, playerX: number): void {
    const unit = this.units[index];
    if (!unit || !unit.active) return;
    const c = BALANCE.collision;
    const b = unit.body;
    const kx = Number.isFinite(dvx) ? dvx : 0;
    const ks = Number.isFinite(dvs) ? dvs : 0;
    unit.knockVx = clamp(unit.knockVx + kx, -14, 14);
    unit.knockVs = clamp(unit.knockVs + ks, -14, 14);
    const forwardKick = kx * Math.sin(b.heading) + ks * Math.cos(b.heading);
    b.speed = clamp(b.speed + forwardKick, 0, BALANCE.police.topSpeed);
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
  render(alpha: number, playerX: number, playerS: number, playerY: number, dt: number): void {
    this.flashTime += dt;
    for (const unit of this.units) {
      if (!unit.active) continue;
      const x = lerp(unit.prevX, unit.x, alpha);
      const s = lerp(unit.prevS, unit.s, alpha);
      const y = lerp(unit.prevY, unit.y, alpha);
      const heading = lerpAngle(unit.prevHeading, unit.body.heading, alpha);
      const root = unit.handle.visual.root;
      root.position.set(x - playerX, y - playerY, -(s - playerS));
      if (unit.state === 'disabled') {
        root.rotation.y += dt * 7;
        unit.handle.redLight.visible = false;
        unit.handle.blueLight.visible = false;
        unit.handle.setBrake(true);
      } else {
        root.rotation.y = -heading + unit.visualYaw;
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

  private findTrafficAhead(
    unit: PoliceUnit,
    traffic: readonly TrafficContactView[],
  ): TrafficContactView | null {
    const p = BALANCE.police;
    const b = unit.body;
    const fx = Math.sin(b.heading);
    const fs = Math.cos(b.heading);
    const rx = Math.cos(b.heading);
    const rs = -Math.sin(b.heading);
    let nearest: TrafficContactView | null = null;
    let nearestGap = Infinity;
    for (const tv of traffic) {
      if (!tv.active) continue;
      const dx = tv.x - b.x;
      const ds = tv.s - b.s;
      const ahead = dx * fx + ds * fs;
      if (ahead <= 0 || ahead >= p.avoidLookahead) continue;
      const lateral = Math.abs(dx * rx + ds * rs);
      if (lateral >= tv.halfW + BALANCE.police.width / 2 + 0.8) continue;
      if (ahead < nearestGap) {
        nearestGap = ahead;
        nearest = tv;
      }
    }
    return nearest;
  }

  private isSpawnClear(
    x: number,
    s: number,
    traffic: readonly TrafficContactView[],
  ): boolean {
    for (const tv of traffic) {
      if (!tv.active) continue;
      if (Math.hypot(tv.x - x, tv.s - s) < 9 + tv.halfL) return false;
    }
    for (const other of this.units) {
      if (!other.active) continue;
      if (Math.hypot(other.body.x - x, other.body.s - s) < 10) return false;
    }
    return true;
  }

  private trySpawn(
    player: PlayerView,
    traffic: readonly TrafficContactView[],
    net: RoadNetwork,
  ): void {
    const p = BALANCE.police;
    let slot: PoliceUnit | null = null;
    for (const unit of this.units) {
      if (!unit.active && unit.slotDelay <= 0) {
        slot = unit;
        break;
      }
    }
    if (!slot) return;

    const pfx = Math.sin(player.heading);
    const pfs = Math.cos(player.heading);
    for (let attempt = 0; attempt < MAX_SPAWN_ATTEMPTS; attempt++) {
      const behind = this.rng.range(p.spawnMinBehind, p.spawnMaxBehind);
      const bx = player.x - pfx * behind;
      const bs = player.s - pfs * behind;
      const hit = net.nearest(bx, bs, player.y ?? 0, this.hitScratch);
      if (!hit.found || !hit.edge || hit.distance > 22) continue;
      const edge = hit.edge;
      const len = net.edgeLength(edge.id);
      if (len < 16) continue;
      // Choose the edge's travel direction that best matches the player's heading.
      const headingForward = hit.heading;
      const headingBackward = wrapAngle(hit.heading + Math.PI);
      const dotF = Math.sin(headingForward) * pfx + Math.cos(headingForward) * pfs;
      const dotB = Math.sin(headingBackward) * pfx + Math.cos(headingBackward) * pfs;
      const travelHeading = dotF >= dotB ? headingForward : headingBackward;
      // Prefer a point on the road behind the player with room before the edge ends.
      const dCenter = hit.d;
      const dRange = Math.min(8, len * 0.25);
      const along = clamp(dCenter + (dotF >= dotB ? -behind * 0.15 : behind * 0.15), dRange, len - dRange);
      const pt = net.pointAt(edge.id, along, createRoutePoint());
      const laneW = edge.width / Math.max(1, edge.lanes);
      const offset = -laneW * 0.5;
      const x = pt.x + Math.cos(travelHeading) * offset;
      const s = pt.s - Math.sin(travelHeading) * offset;
      if (!this.isSpawnClear(x, s, traffic)) continue;
      const distToPlayer = Math.hypot(x - player.x, s - player.s);
      if (distToPlayer < p.spawnMinBehind - 12 || distToPlayer > p.spawnMaxBehind + 22) continue;

      const initialSpeed = Math.max(
        Math.min(p.topSpeed, player.speed + 15),
        Math.min(p.topSpeed, player.speed + 6),
      );
      slot.active = true;
      slot.state = 'spawning';
      slot.stateTimer = 0;
      slot.invulnerableTimer = p.spawnInvulnerableTime;
      slot.health = p.startHealth;
      slot.aggression = clampPoliceAggression(this.rng.range(p.aggressionMin, p.aggressionMax));
      slot.attackKind = 'rear';
      slot.sideSign = this.rng.chance(0.5) ? 1 : -1;
      slot.laneTargetX = x;
      slot.visualYaw = 0;
      slot.knockVx = 0;
      slot.knockVs = 0;
      slot.yawKick = 0;
      slot.contactTimer = 0;
      slot.route = EMPTY_ROUTE;
      slot.routeTravelled = 0;
      slot.routeTimer = 0;
      slot.routeTargetX = player.x;
      slot.routeTargetS = player.s;
      const body = slot.body;
      body.reset(x, s, initialSpeed, travelHeading);
      slot.x = x;
      slot.s = s;
      slot.y = pt.y;
      slot.prevX = x;
      slot.prevS = s;
      slot.prevY = pt.y;
      slot.prevHeading = travelHeading;
      body.prevX = x;
      body.prevS = s;
      slot.handle.visual.reset();
      slot.handle.setNight(this.nightFactor);
      slot.handle.visual.root.visible = true;
      slot.handle.visual.root.rotation.set(0, 0, 0);
      this.spawnCooldown = p.spawnCooldown;
      this.debugSpawns++;
      if (distToPlayer < p.spawnMinBehind - 1 || distToPlayer > p.spawnMaxBehind + 1) {
        this.debugSpawnViolations++;
      }
      this.syncView(slot);
      return;
    }
  }

  private syncView(unit: PoliceUnit): void {
    const b = unit.body;
    const view = unit.view;
    view.active = unit.active;
    view.state = unit.state;
    view.collidable =
      unit.active && unit.state !== 'disabled' && unit.invulnerableTimer <= 0;
    view.x = unit.x;
    view.s = unit.s;
    view.prevX = unit.prevX;
    view.prevS = unit.prevS;
    view.y = unit.y;
    view.heading = b.heading;
    view.yaw = -b.heading;
    view.vx = b.speed * Math.sin(b.heading) + unit.knockVx;
    view.vs = b.speed * Math.cos(b.heading) + unit.knockVs;
    view.speed = b.speed;
  }
}
