import { BALANCE } from '../config/balance';
import type { EventBus } from '../core/EventBus';
import { clamp } from '../core/math';
import type { Rng } from '../core/Rng';
import type { PlayerVehicle } from '../vehicles/PlayerVehicle';
import { closingSpeed, satOverlap, type Collider } from './CollisionRules';
import type { PoliceContactView } from './PoliceSystem';
import type { TrafficContactView } from './TrafficSystem';

/** Minimal traffic interface needed by collisions (the real TrafficSystem matches it). */
export interface CollisionTraffic {
  readonly views: readonly TrafficContactView[];
}

/** Minimal police interface needed by collisions (the real PoliceSystem matches it). */
export interface CollisionPolice {
  readonly views: readonly PoliceContactView[];
  damage(index: number, amount: number): boolean;
  push(index: number, dx: number, ds?: number): void;
  setSpeed(index: number, speed: number): void;
  slow(index: number, factor: number): void;
  forceRecover(index: number): void;
}

const TRAFFIC_POOL = BALANCE.traffic.poolSize;
const POLICE_POOL = BALANCE.police.poolSize;
const POLICE_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, 2],
  [1, 2],
];

/**
 * Broadphase-free collision pass over the small vehicle pools (< 20 boxes). Uses 2D SAT
 * for player-traffic, player-police, police-traffic and police-police pairs and applies
 * the arcade resolution rules from TECHNICAL_ARCHITECTURE.md §12.2. Events fire once per
 * contact (edge-triggered with contact flags).
 */
export class CollisionSystem {
  private readonly bus: EventBus;
  private readonly rng: Rng;
  private readonly traffic: CollisionTraffic;
  private readonly police: CollisionPolice;
  private readonly playerCollider: Collider;
  private readonly otherCollider: Collider;
  private readonly pTrafficFlags = new Uint8Array(TRAFFIC_POOL);
  private readonly pPoliceFlags = new Uint8Array(POLICE_POOL);
  private readonly policeTrafficFlags = new Uint8Array(POLICE_POOL * TRAFFIC_POOL);

  constructor(bus: EventBus, rng: Rng, traffic: CollisionTraffic, police: CollisionPolice) {
    this.bus = bus;
    this.rng = rng;
    this.traffic = traffic;
    this.police = police;
    this.playerCollider = {
      x: 0,
      s: 0,
      halfW: BALANCE.player.width / 2,
      halfL: BALANCE.player.length / 2,
      yaw: 0,
    };
    this.otherCollider = { x: 0, s: 0, halfW: 0, halfL: 0, yaw: 0 };
  }

  reset(): void {
    this.pTrafficFlags.fill(0);
    this.pPoliceFlags.fill(0);
    this.policeTrafficFlags.fill(0);
  }

  step(player: PlayerVehicle): void {
    const b = player.body;
    this.playerCollider.x = b.x;
    this.playerCollider.s = b.s;
    // CollisionRules uses yaw = -heading for the (x, s) track plane.
    this.playerCollider.yaw = -b.heading;
    this.playerTraffic(player);
    this.playerPolice(player);
    this.policeTraffic();
    this.policePolice();
  }

  // ---------------------------------------------------------------------------
  // Player vs traffic
  // ---------------------------------------------------------------------------

  private playerTraffic(player: PlayerVehicle): void {
    const d = BALANCE.damage;
    const views = this.traffic.views;
    for (const tv of views) {
      if (!tv.active) {
        this.pTrafficFlags[tv.index] = 0;
        continue;
      }
      this.setOther(tv.x, tv.s, tv.halfW, tv.halfL);
      const hit = satOverlap(this.playerCollider, this.otherCollider);
      if (!hit) {
        this.pTrafficFlags[tv.index] = 0;
        continue;
      }
      tv.contacted = true;
      if (this.pTrafficFlags[tv.index]) continue;
      this.pTrafficFlags[tv.index] = 1;

      const body = player.body;
      const closing = Math.max(
        0,
        closingSpeed(body.worldVx, body.worldVs, 0, tv.speed, hit.nx, hit.ns),
      );
      const ratio = clamp(closing / d.closingSpeedForMax, 0, 1);
      const damage = d.trafficMin + (d.trafficMax - d.trafficMin) * ratio;
      const loss =
        this.rng.range(d.trafficSpeedLossMin, d.trafficSpeedLossMax) * (0.6 + 0.4 * ratio);
      const newSpeed = Math.min(body.speed, tv.speed) * (1 - loss);
      const factor = body.speed > 1e-6 ? clamp(newSpeed / body.speed, 0, 1) : 1;

      let pushX: number;
      if (Math.abs(hit.nx) >= Math.abs(hit.ns)) {
        pushX = clamp(hit.nx * (hit.depth + 0.02), -d.trafficPushMax, d.trafficPushMax);
      } else {
        // Rear-end or front hit: separate along the track axis and nudge sideways.
        body.s += hit.ns * (hit.depth + 0.02);
        const side = body.x === tv.x ? (this.rng.chance(0.5) ? 1 : -1) : Math.sign(body.x - tv.x);
        pushX = side * 0.2;
      }
      const damaged = player.applyHit(damage, pushX, factor);
      const strength = clamp(0.35 + 0.65 * ratio, 0, 1);
      const z = -(tv.s - body.s);
      this.bus.emit('playerHit', {
        kind: 'traffic',
        strength,
        x: tv.x,
        z,
        damaged,
        damage,
      });
      this.bus.emit('collisionSparks', {
        x: (tv.x + body.x) / 2,
        z,
        count: 6 + Math.round(6 * ratio),
        strength,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Player vs police
  // ---------------------------------------------------------------------------

  private playerPolice(player: PlayerVehicle): void {
    const d = BALANCE.damage;
    const p = BALANCE.police;
    const body = player.body;
    for (const pv of this.police.views) {
      if (!pv.active || !pv.collidable) {
        if (!pv.active) this.pPoliceFlags[pv.index] = 0;
        continue;
      }
      this.setOther(pv.x, pv.s, pv.halfW, pv.halfL);
      const hit = satOverlap(this.playerCollider, this.otherCollider);
      if (!hit) {
        this.pPoliceFlags[pv.index] = 0;
        continue;
      }
      if (this.pPoliceFlags[pv.index]) continue;
      this.pPoliceFlags[pv.index] = 1;

      const closing = closingSpeed(
        body.worldVx,
        body.worldVs,
        0,
        pv.speed,
        hit.nx,
        hit.ns,
      );
      const nitroRam = player.nitroActive && closing > 1.5;
      const z = -(pv.s - body.s);
      const lateral = Math.abs(hit.nx) >= Math.abs(hit.ns);

      if (nitroRam) {
        const policeDamage = this.rng.range(d.policeRamHealthMin, d.policeRamHealthMax);
        const pushBack = Math.min(p.ramPushMax, hit.depth + 0.35);
        this.police.push(pv.index, hit.nx * pushBack, hit.ns * pushBack);
        this.police.setSpeed(pv.index, Math.min(pv.speed, body.speed * 0.8));
        this.police.damage(pv.index, policeDamage);
        this.police.forceRecover(pv.index);

        const damage = this.rng.range(d.policeRamMin, d.policeRamMax);
        const loss = this.rng.range(d.policeRamSpeedLossMin, d.policeRamSpeedLossMax);
        let pushX = 0;
        if (lateral) pushX = hit.nx * (hit.depth * 0.5 + 0.05);
        else body.s += hit.ns * (hit.depth + 0.02);
        const damaged = player.applyHit(damage, pushX, 1 - loss);
        this.bus.emit('playerHit', { kind: 'nitroRam', strength: 0.9, x: pv.x, z, damaged, damage });
        this.bus.emit('collisionSparks', {
          x: (pv.x + body.x) / 2,
          z,
          count: 16,
          strength: 1,
        });
      } else {
        let pushX = 0;
        if (lateral) {
          pushX = clamp(hit.nx * (hit.depth + 0.05), -d.playerPushMax, d.playerPushMax);
          this.police.push(pv.index, -hit.nx * (hit.depth * 0.5 + 0.05));
        } else {
          body.s += hit.ns * (hit.depth + 0.02);
          this.police.push(pv.index, 0, -hit.ns * (hit.depth * 0.5 + 0.02));
        }
        this.police.slow(pv.index, 0.92);
        this.police.damage(pv.index, this.rng.range(d.policeContactHealthMin, d.policeContactHealthMax));
        this.police.forceRecover(pv.index);

        const damage = this.rng.range(d.policeContactMin, d.policeContactMax);
        const damaged = player.applyHit(damage, pushX, 0.9);
        this.bus.emit('playerHit', { kind: 'police', strength: 0.65, x: pv.x, z, damaged, damage });
        this.bus.emit('collisionSparks', {
          x: (pv.x + body.x) / 2,
          z,
          count: 9,
          strength: 0.65,
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Police vs traffic and police vs police
  // ---------------------------------------------------------------------------

  private policeTraffic(): void {
    const p = BALANCE.police;
    const policeViews = this.police.views;
    const trafficViews = this.traffic.views;
    for (const pv of policeViews) {
      for (const tv of trafficViews) {
        const key = pv.index * TRAFFIC_POOL + tv.index;
        if (!pv.active || !pv.collidable || !tv.active) {
          this.policeTrafficFlags[key] = 0;
          continue;
        }
        this.setOther(tv.x, tv.s, tv.halfW, tv.halfL);
        const hit = satOverlap(this.colliderFor(pv.x, pv.s, pv.halfW, pv.halfL), this.otherCollider);
        if (!hit) {
          this.policeTrafficFlags[key] = 0;
          continue;
        }
        tv.contacted = true;
        if (this.policeTrafficFlags[key]) continue;
        this.policeTrafficFlags[key] = 1;

        const damage = this.rng.range(p.trafficCrashHealthMin, p.trafficCrashHealthMax);
        if (Math.abs(hit.nx) >= Math.abs(hit.ns)) {
          this.police.push(pv.index, hit.nx * (hit.depth + 0.05));
        } else {
          this.police.push(pv.index, 0, hit.ns * (hit.depth + 0.05));
        }
        this.police.setSpeed(pv.index, tv.speed);
        this.police.forceRecover(pv.index);
        this.police.damage(pv.index, damage);
        this.bus.emit('collisionSparks', {
          x: (pv.x + tv.x) / 2,
          z: -(tv.s - this.playerCollider.s),
          count: 8,
          strength: 0.6,
        });
      }
    }
  }

  private policePolice(): void {
    const views = this.police.views;
    for (const [i, j] of POLICE_PAIRS) {
      const a = views[i];
      const b = views[j];
      if (!a || !b || !a.active || !b.active) continue;
      this.setOther(b.x, b.s, b.halfW, b.halfL);
      const hit = satOverlap(this.colliderFor(a.x, a.s, a.halfW, a.halfL), this.otherCollider);
      if (!hit) continue;
      this.police.push(i, hit.nx * hit.depth * 0.5, hit.ns * hit.depth * 0.5);
      this.police.push(j, -hit.nx * hit.depth * 0.5, -hit.ns * hit.depth * 0.5);
      this.police.slow(i, 0.97);
      this.police.slow(j, 0.97);
    }
  }

  private setOther(x: number, s: number, halfW: number, halfL: number): void {
    this.otherCollider.x = x;
    this.otherCollider.s = s;
    this.otherCollider.halfW = halfW;
    this.otherCollider.halfL = halfL;
    this.otherCollider.yaw = 0;
  }

  private colliderFor(x: number, s: number, halfW: number, halfL: number): Collider {
    // Police-side collisions only need one temporary collider; SAT does not keep references.
    this.policeColliderScratch.x = x;
    this.policeColliderScratch.s = s;
    this.policeColliderScratch.halfW = halfW;
    this.policeColliderScratch.halfL = halfL;
    return this.policeColliderScratch;
  }

  private readonly policeColliderScratch: Collider = { x: 0, s: 0, halfW: 0, halfL: 0, yaw: 0 };
}
