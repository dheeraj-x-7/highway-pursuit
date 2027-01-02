import { BALANCE, SIM } from '../config/balance';
import type { EventBus } from '../core/EventBus';
import { clamp } from '../core/math';
import type { Rng } from '../core/Rng';
import type { PlayerVehicle } from '../vehicles/PlayerVehicle';
import type { BodyBounds, VehicleBody } from '../vehicles/VehicleBody';
import { dentImpactFromOutward, type DentImpact } from '../vehicles/VehicleDent';
import {
  closingSpeed,
  satOverlap,
  type Collider,
  type SatResult,
} from './CollisionRules';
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
  /** World lateral kick, track speed change, heading kick and AI separation window. */
  impact(index: number, dvx: number, dvs: number, yawKick: number, playerX: number): void;
}

const TRAFFIC_POOL = BALANCE.traffic.poolSize;
const POLICE_POOL = BALANCE.police.poolSize;
const POLICE_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, 2],
  [1, 2],
];

/**
 * Collision pass over the small vehicle pools (< 20 boxes). Uses allocation-free 2D SAT
 * for player-traffic, player-police, police-traffic and police-police pairs.
 *
 * Player-police contacts get a mass-weighted positional separation every step and an
 * impulse based on the relative closing speed along the contact normal, converted into
 * the player's local speed/slip state and the police unit's knock state. Damage, events
 * and effects fire once per contact (cooldown), not on every overlapping step.
 */
export class CollisionSystem {
  private readonly bus: EventBus;
  private readonly rng: Rng;
  private readonly traffic: CollisionTraffic;
  private readonly police: CollisionPolice;
  private readonly playerCollider: Collider;
  private readonly otherCollider: Collider;
  /** Reused SAT result and mid-step colliders: no allocation inside the step. */
  private readonly hit: SatResult = { nx: 0, ns: 0, depth: 0 };
  private readonly midPlayer: Collider = { x: 0, s: 0, halfW: 0, halfL: 0, yaw: 0 };
  private readonly midPolice: Collider = { x: 0, s: 0, halfW: 0, halfL: 0, yaw: 0 };
  private readonly pTrafficFlags = new Uint8Array(TRAFFIC_POOL);
  private readonly pPoliceFlags = new Uint8Array(POLICE_POOL);
  private readonly pPoliceCooldowns = new Float32Array(POLICE_POOL);
  private readonly policeTrafficFlags = new Uint8Array(POLICE_POOL * TRAFFIC_POOL);
  private readonly policeColliderScratch: Collider = { x: 0, s: 0, halfW: 0, halfL: 0, yaw: 0 };
  /** Road-bound frame for the player in open-world mode; null keeps the legacy rail clamp. */
  private playerBounds: BodyBounds | null = null;

  /** Sets the player's current road bounds (open world) or null for the legacy highway. */
  setPlayerBounds(bounds: BodyBounds | null): void {
    this.playerBounds = bounds;
  }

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
    this.pPoliceCooldowns.fill(0);
    this.policeTrafficFlags.fill(0);
  }

  step(player: PlayerVehicle, dt: number = SIM.FIXED_DT): void {
    const b = player.body;
    this.playerCollider.x = b.x;
    this.playerCollider.s = b.s;
    // CollisionRules uses yaw = -heading for the (x, s) track plane.
    this.playerCollider.yaw = -b.heading;
    const cooldowns = this.pPoliceCooldowns;
    for (let i = 0; i < cooldowns.length; i++) {
      if (cooldowns[i] > 0) cooldowns[i] = Math.max(0, cooldowns[i] - dt);
    }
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
    const body = player.body;
    const limit = BALANCE.road.lateralLimit;
    for (const tv of views) {
      if (!tv.active) {
        this.pTrafficFlags[tv.index] = 0;
        continue;
      }
      this.setOther(tv.x, tv.s, tv.halfW, tv.halfL, tv.yaw ?? 0);
      const hit = satOverlap(this.playerCollider, this.otherCollider, this.hit);
      if (!hit) {
        this.pTrafficFlags[tv.index] = 0;
        continue;
      }
      tv.contacted = true;

      // Separate the player every overlapping step so traffic never rests inside the car.
      const bounds = this.playerBounds;
      if (bounds) {
        body.x += hit.nx * (hit.depth + 0.02);
        body.s += hit.ns * (hit.depth + 0.02);
        clampBodyToBounds(body, bounds);
      } else if (Math.abs(hit.nx) >= Math.abs(hit.ns)) {
        body.x = clamp(body.x + hit.nx * (hit.depth + 0.02), -limit, limit);
      } else {
        body.s += hit.ns * (hit.depth + 0.02);
      }
      this.playerCollider.x = body.x;
      this.playerCollider.s = body.s;

      if (this.pTrafficFlags[tv.index]) continue;
      this.pTrafficFlags[tv.index] = 1;

      const tvVx = tv.vx ?? 0;
      const tvVs = tv.vs ?? tv.speed;
      const closing = Math.max(0, closingSpeed(body.worldVx, body.worldVs, tvVx, tvVs, hit.nx, hit.ns));
      const ratio = clamp(closing / d.closingSpeedForMax, 0, 1);
      const damage = d.trafficMin + (d.trafficMax - d.trafficMin) * ratio;
      const loss =
        this.rng.range(d.trafficSpeedLossMin, d.trafficSpeedLossMax) * (0.6 + 0.4 * ratio);
      const newSpeed = Math.max(0, Math.min(body.speed, tv.speed)) * (1 - loss);
      const factor = body.speed > 1e-6 ? clamp(newSpeed / body.speed, 0, 1) : 1;
      // A rear-end hit also nudges the player sideways, away from the vehicle ahead.
      let pushX = 0;
      let pushS = 0;
      if (bounds) {
        pushX = hit.nx * 0.2;
        pushS = hit.ns * 0.2;
      } else if (Math.abs(hit.nx) < Math.abs(hit.ns)) {
        const side = body.x === tv.x ? (this.rng.chance(0.5) ? 1 : -1) : Math.sign(body.x - tv.x);
        pushX = side * 0.2;
      }
      const damaged = player.applyHit(damage, pushX, factor, bounds, pushS);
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
      // The traffic car keeps its arcade response; the player GLB body takes the dent.
      this.emitDent(
        'player',
        0,
        dentImpactFromOutward(
          -hit.nx,
          -hit.ns,
          body.heading,
          body.halfWidth,
          body.halfLength,
          BALANCE.dent.playerContactY,
          strength,
        ),
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Player vs police
  // ---------------------------------------------------------------------------

  private playerPolice(player: PlayerVehicle): void {
    const d = BALANCE.damage;
    const coll = BALANCE.collision;
    const body = player.body;
    const limit = BALANCE.road.lateralLimit;
    const prevPlayerX = body.prevX;
    const prevPlayerS = body.prevS;

    for (const pv of this.police.views) {
      if (!pv.active || !pv.collidable) {
        if (!pv.active) {
          this.pPoliceFlags[pv.index] = 0;
          this.pPoliceCooldowns[pv.index] = 0;
        }
        continue;
      }
      const pvYaw = pv.yaw ?? 0;
      this.setOther(pv.x, pv.s, pv.halfW, pv.halfL, pvYaw);
      let hit = satOverlap(this.playerCollider, this.otherCollider, this.hit);
      const pvPrevX = pv.prevX ?? pv.x;
      const pvPrevS = pv.prevS ?? pv.s;
      if (!hit) {
        // Fast encounters can cross between fixed steps; test the mid-step poses too.
        const relDx = body.x - prevPlayerX - (pv.x - pvPrevX);
        const relDs = body.s - prevPlayerS - (pv.s - pvPrevS);
        if (relDx * relDx + relDs * relDs > coll.sweepRelative * coll.sweepRelative) {
          this.midPlayer.x = (prevPlayerX + body.x) / 2;
          this.midPlayer.s = (prevPlayerS + body.s) / 2;
          this.midPlayer.halfW = this.playerCollider.halfW;
          this.midPlayer.halfL = this.playerCollider.halfL;
          this.midPlayer.yaw = this.playerCollider.yaw;
          this.midPolice.x = (pvPrevX + pv.x) / 2;
          this.midPolice.s = (pvPrevS + pv.s) / 2;
          this.midPolice.halfW = pv.halfW;
          this.midPolice.halfL = pv.halfL;
          this.midPolice.yaw = pvYaw;
          hit = satOverlap(this.midPlayer, this.midPolice, this.hit);
        }
      }
      if (!hit) {
        this.pPoliceFlags[pv.index] = 0;
        continue;
      }
      this.pPoliceFlags[pv.index] = 1;

      const nx = hit.nx;
      const ns = hit.ns;
      const depth = hit.depth;
      const pvVx = pv.vx ?? 0;
      const pvVs = pv.vs ?? pv.speed;
      const closing = Math.max(0, closingSpeed(body.worldVx, body.worldVs, pvVx, pvVs, nx, ns));
      const ratio = clamp(closing / d.closingSpeedForMax, 0, 1);

      // 1. Positional separation every overlapping step, split by mass so neither car
      // ends up inside the other even when the police keeps driving into the player.
      const playerShare = coll.policeMass / (coll.playerMass + coll.policeMass);
      const policeShare = coll.playerMass / (coll.playerMass + coll.policeMass);
      const amount = Math.max(0, depth - coll.separationSlop) * coll.separationPercent;
      if (amount > 0) {
        const playerMove = amount * playerShare;
        const policeMove = amount * policeShare;
        const bounds = this.playerBounds;
        if (bounds) {
          body.x += nx * playerMove;
          body.s += ns * playerMove;
          clampBodyToBounds(body, bounds);
        } else {
          body.x = clamp(body.x + nx * playerMove, -limit, limit);
          body.s += ns * playerMove;
        }
        this.police.push(pv.index, -nx * policeMove, -ns * policeMove);
        this.playerCollider.x = body.x;
        this.playerCollider.s = body.s;
      }

      // 2. Impulse along the contact normal plus tangential friction and a yaw response.
      if (closing > coll.minClosingSpeed) {
        const invMass = 1 / coll.playerMass + 1 / coll.policeMass;
        let j = ((1 + coll.restitution) * closing) / invMass;
        // Clamp the player's share of the impulse, then keep the same impulse for police.
        j = Math.min(j, coll.maxPlayerImpulse * coll.playerMass);
        const playerScale = j / coll.playerMass;
        const policeScaleRaw = j / coll.policeMass;
        const policeClamp = Math.min(1, coll.maxPoliceImpulse / policeScaleRaw);

        const rvx = body.worldVx - pvVx;
        const rvs = body.worldVs - pvVs;
        // Tangential axis in the (x, s) plane.
        const tx = -ns;
        const ts = nx;
        const vt = rvx * tx + rvs * ts;
        const jt = clamp((-vt * coll.friction) / invMass, -0.5 * j, 0.5 * j);

        const dvPlayerVx = playerScale * nx + (jt / coll.playerMass) * tx;
        const dvPlayerVs = playerScale * ns + (jt / coll.playerMass) * ts;

        // Player yaw from the impulse applied at the box corner facing the police.
        const sinH = Math.sin(body.heading);
        const cosH = Math.cos(body.heading);
        const jx = j * nx + jt * tx;
        const js = j * ns + jt * ts;
        const jF = jx * sinH + js * cosH;
        const jR = jx * cosH - js * sinH;
        const nF = nx * sinH + ns * cosH;
        const nR = nx * cosH - ns * sinH;
        const rF = (Math.abs(nF) > 1e-4 ? -Math.sign(nF) : 0) * body.halfLength;
        const rR = (Math.abs(nR) > 1e-4 ? -Math.sign(nR) : 0) * body.halfWidth;
        const yawPlayer = clamp(
          (rF * jR - rR * jF) / coll.yawInertia,
          -coll.maxYawKick,
          coll.maxYawKick,
        );

        // Arcade speed scrub on top of the momentum transfer.
        const scrub = coll.impactScrubMin + (coll.impactScrubMax - coll.impactScrubMin) * ratio;
        body.applyCollisionImpulse(dvPlayerVx, dvPlayerVs, yawPlayer);
        body.scaleVelocity(1 - scrub);

        // Police reaction: opposite impulse. Heading is 0 for police, so local = world axes.
        const polF = -js;
        const polR = -jx;
        const polRF = (Math.abs(ns) > 1e-4 ? Math.sign(ns) : 0) * (pv.halfL);
        const polRR = (Math.abs(nx) > 1e-4 ? Math.sign(nx) : 0) * pv.halfW;
        const yawPolice = clamp(
          ((polRF * polR - polRR * polF) * policeClamp) / (coll.yawInertia * 1.3),
          -coll.maxYawKick,
          coll.maxYawKick,
        );
        this.police.impact(
          pv.index,
          (-jx / coll.policeMass) * policeClamp,
          (-js / coll.policeMass) * policeClamp,
          yawPolice,
          body.x,
        );
        this.police.slow(pv.index, 1 - scrub * 0.8);
      }

      // 3. Damage, events and effects once per contact window.
      if (this.pPoliceCooldowns[pv.index] > 0) continue;
      this.pPoliceCooldowns[pv.index] = coll.contactCooldown;

      const nitroRam = player.nitroActive && closing > 1.5;
      const z = -(pv.s - body.s);
      const sparks = coll.sparksMin + Math.round((coll.sparksMax - coll.sparksMin) * ratio);
      if (nitroRam) {
        const policeDamage = this.rng.range(d.policeRamHealthMin, d.policeRamHealthMax);
        this.police.damage(pv.index, policeDamage);
        this.police.forceRecover(pv.index);

        const damage = this.rng.range(d.policeRamMin, d.policeRamMax);
        const damaged = player.applyHit(damage, 0, 1, this.playerBounds);
        const strength = Math.max(0.85, clamp(0.3 + 0.7 * ratio, 0, 1));
        this.bus.emit('playerHit', { kind: 'nitroRam', strength, x: pv.x, z, damaged, damage });
        this.bus.emit('collisionSparks', {
          x: (pv.x + body.x) / 2,
          z,
          count: Math.max(12, sparks),
          strength,
        });
        this.emitContactDents(nx, ns, pv.halfW, pv.halfL, pv.index, strength, pvYaw);
      } else {
        this.police.damage(pv.index, this.rng.range(d.policeContactHealthMin, d.policeContactHealthMax));
        this.police.forceRecover(pv.index);

        const damage = this.rng.range(d.policeContactMin, d.policeContactMax);
        const damaged = player.applyHit(damage, 0, 1, this.playerBounds);
        const strength = clamp(0.25 + 0.75 * ratio, 0, 1);
        this.bus.emit('playerHit', { kind: 'police', strength, x: pv.x, z, damaged, damage });
        this.bus.emit('collisionSparks', {
          x: (pv.x + body.x) / 2,
          z,
          count: sparks,
          strength,
        });
        this.emitContactDents(nx, ns, pv.halfW, pv.halfL, pv.index, strength, pvYaw);
      }
    }
  }

  /** Sends one dent to each car from the player-police contact normal (B -> A). */
  private emitContactDents(
    nx: number,
    ns: number,
    policeHalfW: number,
    policeHalfL: number,
    policeIndex: number,
    strength: number,
    policeYaw = 0,
  ): void {
    const body = this.playerCollider;
    const playerYaw = body.yaw;
    // Collider yaw is -heading, so the player heading is -yaw.
    const heading = -playerYaw;
    const playerHalfW = body.halfW;
    const playerHalfL = body.halfL;
    this.emitDent(
      'player',
      0,
      dentImpactFromOutward(
        -nx,
        -ns,
        heading,
        playerHalfW,
        playerHalfL,
        BALANCE.dent.playerContactY,
        strength,
      ),
    );
    this.emitDent(
      'police',
      policeIndex,
      dentImpactFromOutward(
        nx,
        ns,
        -policeYaw,
        policeHalfW,
        policeHalfL,
        BALANCE.dent.policeContactY,
        strength,
      ),
    );
  }

  private emitDent(target: 'player' | 'police', index: number, impact: DentImpact | null): void {
    if (!impact) return;
    this.bus.emit('vehicleDent', {
      target,
      index,
      x: impact.x,
      y: impact.y,
      z: impact.z,
      nx: impact.nx,
      ny: impact.ny,
      nz: impact.nz,
      strength: impact.strength,
    });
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
        const tvYaw = tv.yaw ?? 0;
        const pvYaw = pv.yaw ?? 0;
        this.setOther(tv.x, tv.s, tv.halfW, tv.halfL, tvYaw);
        const hit = satOverlap(
          this.colliderFor(pv.x, pv.s, pv.halfW, pv.halfL, pvYaw),
          this.otherCollider,
          this.hit,
        );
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
        this.emitDent(
          'police',
          pv.index,
          dentImpactFromOutward(
            -hit.nx,
            -hit.ns,
            -pvYaw,
            pv.halfW,
            pv.halfL,
            BALANCE.dent.policeContactY,
            0.6,
          ),
        );
      }
    }
  }

  private policePolice(): void {
    const views = this.police.views;
    for (const [i, j] of POLICE_PAIRS) {
      const a = views[i];
      const b = views[j];
      if (!a || !b || !a.active || !b.active) continue;
      this.setOther(b.x, b.s, b.halfW, b.halfL, b.yaw ?? 0);
      const hit = satOverlap(
        this.colliderFor(a.x, a.s, a.halfW, a.halfL, a.yaw ?? 0),
        this.otherCollider,
        this.hit,
      );
      if (!hit) continue;
      this.police.push(i, hit.nx * hit.depth * 0.5, hit.ns * hit.depth * 0.5);
      this.police.push(j, -hit.nx * hit.depth * 0.5, -hit.ns * hit.depth * 0.5);
      this.police.slow(i, 0.97);
      this.police.slow(j, 0.97);
    }
  }

  private setOther(x: number, s: number, halfW: number, halfL: number, yaw = 0): void {
    this.otherCollider.x = x;
    this.otherCollider.s = s;
    this.otherCollider.halfW = halfW;
    this.otherCollider.halfL = halfL;
    this.otherCollider.yaw = yaw;
  }

  private colliderFor(x: number, s: number, halfW: number, halfL: number, yaw = 0): Collider {
    // Police-side collisions only need one temporary collider; SAT does not keep references.
    this.policeColliderScratch.x = x;
    this.policeColliderScratch.s = s;
    this.policeColliderScratch.halfW = halfW;
    this.policeColliderScratch.halfL = halfL;
    this.policeColliderScratch.yaw = yaw;
    return this.policeColliderScratch;
  }
}

function clampBodyToBounds(body: VehicleBody, bounds: BodyBounds): void {
  const lateral = (body.x - bounds.x) * bounds.nx + (body.s - bounds.s) * bounds.ns;
  if (lateral > bounds.max) {
    const excess = lateral - bounds.max;
    body.x -= bounds.nx * excess;
    body.s -= bounds.ns * excess;
  } else if (lateral < bounds.min) {
    const excess = lateral - bounds.min;
    body.x -= bounds.nx * excess;
    body.s -= bounds.ns * excess;
  }
}
