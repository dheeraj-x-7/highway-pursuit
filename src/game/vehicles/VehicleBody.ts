import type { InputState } from '../../shared/types';
import { BALANCE, HANDLING, SIM } from '../config/balance';
import { clamp, moveTowards, wrapAngle } from '../core/math';

export type EdgeSide = -1 | 0 | 1;

/**
 * Road-bound frame in world coordinates: a point on the nearest road centerline,
 * the unit right normal and the allowed lateral range in meters relative to that point.
 */
export interface BodyBounds {
  x: number;
  s: number;
  nx: number;
  ns: number;
  min: number;
  max: number;
}

function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Shared arcade motion math. Positions are in track space: `s` increases forward and
 * `x` is the lateral position in meters. Player driving uses a lightweight 2D bicycle-style
 * model with heading, world velocity, lateral grip, yaw inertia and a handbrake drift.
 * Pure logic, no rendering, no allocation.
 */
export class VehicleBody {
  readonly halfWidth: number;
  readonly halfLength: number;

  x = 0;
  s = 0;
  /** Longitudinal speed along the heading (m/s, negative in reverse). */
  speed = 0;
  /** Lateral speed along the vehicle's right axis (m/s, positive to the right). */
  lateralVelocity = 0;
  /** Heading angle in radians: 0 is straight down the road, positive turns right. */
  heading = 0;
  angularVelocity = 0;
  prevHeading = 0;
  steerAmount = 0;
  /** Actual front wheel angle in radians after speed-sensitive steering reduction. */
  steeringAngle = 0;
  /** Acceleration readings for visual body roll and pitch. */
  longitudinalAccel = 0;
  lateralAccel = 0;
  /** Short-lived visual jolt from a collision impact, radians. */
  impactRoll = 0;
  impactPitch = 0;
  /** Seconds left in which a collision yaw kick may exceed the normal grip yaw cap. */
  yawKickTimer = 0;
  prevX = 0;
  prevS = 0;

  constructor(width: number, length: number) {
    this.halfWidth = width / 2;
    this.halfLength = length / 2;
  }

  reset(x: number, s: number, speed = 0, heading = 0): void {
    this.x = x;
    this.s = s;
    this.speed = speed;
    this.lateralVelocity = 0;
    this.heading = wrapAngle(finite(heading, 0));
    this.angularVelocity = 0;
    this.prevHeading = this.heading;
    this.steerAmount = 0;
    this.steeringAngle = 0;
    this.longitudinalAccel = 0;
    this.lateralAccel = 0;
    this.impactRoll = 0;
    this.impactPitch = 0;
    this.yawKickTimer = 0;
    this.prevX = x;
    this.prevS = s;
  }

  capturePrevious(): void {
    this.prevX = this.x;
    this.prevS = this.s;
    this.prevHeading = this.heading;
  }

  /** World velocity in track coordinates (x lateral, s forward). */
  get worldVx(): number {
    return this.speed * Math.sin(this.heading) + this.lateralVelocity * Math.cos(this.heading);
  }

  get worldVs(): number {
    return this.speed * Math.cos(this.heading) - this.lateralVelocity * Math.sin(this.heading);
  }

  /** Speed of the center of mass in m/s (always >= 0). */
  get groundSpeed(): number {
    return Math.hypot(this.speed, this.lateralVelocity);
  }

  /** Track-direction speed used by near misses and closing-speed checks. */
  get trackSpeed(): number {
    return this.worldVs;
  }

  /** Signed slip angle between heading and velocity direction (radians). */
  get slipAngle(): number {
    return Math.atan2(this.lateralVelocity, Math.abs(this.speed) + 0.05);
  }

  /** Sets local speed and sideways speed from a world-space velocity. */
  setWorldVelocity(vx: number, vs: number): void {
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    this.speed = vx * sin + vs * cos;
    this.lateralVelocity = vx * cos - vs * sin;
  }

  /** Scales the whole velocity vector, used by collisions and barrier impacts. */
  scaleVelocity(factor: number): void {
    const f = clamp(finite(factor, 1), 0, 1);
    this.speed *= f;
    this.lateralVelocity *= f;
  }

  /**
   * Applies a collision velocity change in world (x, s) coordinates plus a capped yaw
   * response. The change stays in the same speed/slip variables the driving model
   * integrates, so the next fixed step remains stable.
   */
  applyCollisionImpulse(dvx: number, dvs: number, yawKick: number): void {
    const h = HANDLING;
    const ddx = finite(dvx, 0);
    const dds = finite(dvs, 0);
    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    const dForward = ddx * sin + dds * cos;
    const dRight = ddx * cos - dds * sin;
    this.impactPitch = clamp(this.impactPitch + dForward * 0.0035, -0.055, 0.055);
    this.impactRoll = clamp(this.impactRoll + dRight * 0.0075, -0.075, 0.075);
    const maxV = h.maxSpeed * 1.35;
    let vx = this.worldVx + ddx;
    let vs = this.worldVs + dds;
    const mag = Math.hypot(vx, vs);
    if (mag > maxV) {
      const scale = maxV / mag;
      vx *= scale;
      vs *= scale;
    }
    this.setWorldVelocity(vx, vs);
    const kick = finite(yawKick, 0);
    if (Math.abs(kick) > 1e-4) {
      this.angularVelocity = clamp(this.angularVelocity + kick, -1.6, 1.6);
      this.yawKickTimer = 0.22;
    }
  }

  /** Adds an inward sideways velocity after a hard barrier hit, keeping forward motion. */
  applyBarrierBounce(side: -1 | 1, bounceSpeed: number, nx = 1, ns = 0): void {
    let vx = this.worldVx;
    let vs = this.worldVs;
    const outward = vx * nx + vs * ns;
    if (outward * side > 0) {
      vx -= outward * nx;
      vs -= outward * ns;
    }
    const bounce = side * Math.max(0, finite(bounceSpeed, 0));
    vx -= bounce * nx;
    vs -= bounce * ns;
    this.setWorldVelocity(vx, vs);
  }

  /** Smooth steering toward a target in [-1, 1] with a response time in seconds. */
  steer(dt: number, target: number, responseTime: number = HANDLING.steeringResponse): void {
    const clampedTarget = clamp(finite(target, 0), -1, 1);
    const step = finite(dt, 0);
    if (responseTime <= 0) {
      this.steerAmount = clampedTarget;
      return;
    }
    this.steerAmount = moveTowards(this.steerAmount, clampedTarget, step / responseTime);
  }

  /**
   * One fixed-step of player-style driving. Returns which road edge was hit, if any.
   * Damage can lower acceleration and top speed through the optional factors (both 1 at
   * full health).
   */
  driveStep(
    dt: number,
    input: InputState,
    nitroActive: boolean,
    accelFactor = 1,
    topSpeedFactor = 1,
    bounds: BodyBounds | null = null,
  ): EdgeSide {
    this.sanitize();
    this.capturePrevious();

    const step = Number.isFinite(dt) ? clamp(dt, 0, SIM.MAX_FRAME_DELTA) : 0;
    if (step <= 0) return 0;

    const h = HANDLING;
    const joltDecay = Math.exp(-step / 0.09);
    this.impactRoll *= joltDecay;
    this.impactPitch *= joltDecay;
    if (this.yawKickTimer > 0) this.yawKickTimer = Math.max(0, this.yawKickTimer - step);
    const throttle = clamp(finite(input.throttle, 0), 0, 1);
    const brake = clamp(finite(input.brake, 0), 0, 1);
    const steerInput = clamp(finite(input.steer, 0), -1, 1);
    const handbrake = input.handbrake === true;
    const accelScale = clamp(finite(accelFactor, 1), 0, 1);
    const topScale = clamp(finite(topSpeedFactor, 1), 0, 1);
    const topSpeed = h.maxSpeed * topScale;
    const nitroTopSpeed = h.nitroMaxSpeed * topScale;
    const acceleration = h.acceleration * accelScale;
    const nitroAcceleration = h.nitroAcceleration * Math.min(1, accelScale + 0.1);

    // Steering input smoothing and speed-sensitive front wheel angle. Releasing the wheel
    // returns to center faster than turning in, so the car settles promptly.
    const steerResponse =
      Math.abs(steerInput) < Math.abs(this.steerAmount)
        ? h.steeringReturnResponse
        : h.steeringResponse;
    this.steer(step, steerInput, steerResponse);
    const speedKmh = Math.abs(this.speed) * 3.6;
    const speedT = smoothstep(h.steerSpeedStartKmh, h.steerSpeedEndKmh, speedKmh);
    const steerLimit = h.maxSteerAngle * (1 + (h.highSpeedSteerFactor - 1) * speedT);
    const targetAngle = this.steerAmount * steerLimit;
    this.steeringAngle += (targetAngle - this.steeringAngle) * expApproach(step, h.steeringAngleResponse);

    // Longitudinal speed update. Brake slows to zero, then reverses at low speed.
    const startU = this.speed;
    let newU = startU;
    if (handbrake) {
      newU = moveTowards(newU, 0, h.handbrakeDecel * step);
    } else if (brake > 0 && throttle <= 0) {
      if (newU > 0) {
        newU = Math.max(0, newU - h.braking * brake * step);
      } else {
        newU = Math.max(-h.reverseSpeed, newU - h.reverseAcceleration * brake * step);
      }
    } else if (brake > 0) {
      newU = moveTowards(newU, 0, h.braking * brake * step);
    } else if (nitroActive) {
      if (newU < 0) {
        newU = Math.min(0, newU + h.braking * step);
      } else if (newU < nitroTopSpeed) {
        newU = Math.min(
          nitroTopSpeed,
          newU + this.accelerationAt(nitroTopSpeed - newU, nitroAcceleration) * step,
        );
      } else if (newU > nitroTopSpeed) {
        newU = Math.max(nitroTopSpeed, newU - h.overspeedDecel * step);
      }
    } else if (throttle > 0) {
      if (newU < 0) {
        newU = Math.min(0, newU + h.braking * throttle * step);
      } else if (newU < topSpeed) {
        newU = Math.min(
          topSpeed,
          newU + this.accelerationAt(topSpeed - newU, acceleration) * throttle * step,
        );
      } else if (newU > topSpeed) {
        newU = Math.max(topSpeed, newU - h.overspeedDecel * step);
      }
    } else if (newU !== 0) {
      const drag = h.coastRollingResistance + h.coastDrag * newU * newU;
      newU = moveTowards(newU, 0, drag * step);
    }
    if (!Number.isFinite(newU)) newU = 0;
    const longitudinalAccel = (newU - startU) / step;

    // Yaw response: kinematic bicycle rate, capped by available lateral grip (understeer).
    // The handbrake lowers rear grip and raises the rotation cap so the tail steps out.
    const absU = Math.abs(newU);
    const yawSpeed = Math.max(absU, h.minSteerSpeed);
    let kinematicYaw = 0;
    if (absU >= h.minSteerSpeed) {
      kinematicYaw = (newU / h.wheelbase) * Math.tan(this.steeringAngle);
    }
    const yawCapNormal = h.maxLateralAccel / yawSpeed;
    const yawCap = handbrake ? yawCapNormal * h.handbrakeYawBoost : yawCapNormal;
    const targetYaw = clamp(kinematicYaw, -yawCap, yawCap);
    const yawTau = handbrake ? h.handbrakeYawResponse : h.yawResponse;
    // A recent collision kick may briefly exceed the grip cap so the impact stays readable.
    const yawLimit = yawCap * (this.yawKickTimer > 0 ? 3.2 : 1.2);
    this.angularVelocity = clamp(
      this.angularVelocity + (targetYaw - this.angularVelocity) * expApproach(step, yawTau),
      -yawLimit,
      yawLimit,
    );

    // Lateral grip force opposes sideways slip. Lower grip during handbrake allows a slide.
    const grip = handbrake ? h.driftGrip : h.lateralGrip;
    const lateralCap = handbrake ? h.driftLateralAccel : h.maxLateralAccel;
    const lateralAccel = clamp(-grip * this.lateralVelocity, -lateralCap, lateralCap);

    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    let vx = this.speed * sin + this.lateralVelocity * cos;
    let vs = this.speed * cos - this.lateralVelocity * sin;

    // Apply longitudinal force along the old heading and lateral grip along its right axis.
    const deltaU = newU - startU;
    vx += deltaU * sin + lateralAccel * cos * step;
    vs += deltaU * cos - lateralAccel * sin * step;

    this.heading = wrapAngle(this.heading + this.angularVelocity * step);
    this.x += vx * step;
    this.s += vs * step;

    const newSin = Math.sin(this.heading);
    const newCos = Math.cos(this.heading);
    this.speed = vx * newSin + vs * newCos;
    this.lateralVelocity = vx * newCos - vs * newSin;
    if (!Number.isFinite(this.speed)) this.speed = 0;
    if (!Number.isFinite(this.lateralVelocity)) this.lateralVelocity = 0;
    this.longitudinalAccel = clamp(finite(longitudinalAccel, 0), -h.braking * 2, h.braking * 2);
    this.lateralAccel = lateralAccel;

    const limit = BALANCE.road.lateralLimit;
    let edge: EdgeSide = 0;
    let nx = 1;
    let ns = 0;
    if (bounds) {
      // Open world: clamp against the lateral range of the nearest road edge.
      nx = bounds.nx;
      ns = bounds.ns;
      const lateral = (this.x - bounds.x) * nx + (this.s - bounds.s) * ns;
      let excess = 0;
      if (lateral > bounds.max) {
        excess = lateral - bounds.max;
        edge = 1;
      } else if (lateral < bounds.min) {
        excess = lateral - bounds.min;
        edge = -1;
      }
      if (edge !== 0) {
        this.x -= nx * excess;
        this.s -= ns * excess;
      }
    } else if (this.x > limit) {
      this.x = limit;
      edge = 1;
    } else if (this.x < -limit) {
      this.x = -limit;
      edge = -1;
    }
    if (edge !== 0) {
      // Cancel outward velocity along the road normal, apply a small inward bounce
      // and scrub speed.
      let wvx = this.worldVx;
      let wvs = this.worldVs;
      const outward = wvx * nx + wvs * ns;
      if (outward * edge > 0) {
        const inward = -edge * h.edgeBounce;
        wvx += (inward - outward) * nx;
        wvs += (inward - outward) * ns;
      }
      const scrub = Math.max(0, 1 - h.edgeScrubRate * step);
      wvx *= scrub;
      wvs *= scrub;
      this.setWorldVelocity(wvx, wvs);
    }

    this.sanitize();
    return edge;
  }

  private accelerationAt(remaining: number, baseAcceleration: number): number {
    const h = HANDLING;
    if (remaining <= 0) return 0;
    if (remaining >= h.accelerationTaper) return baseAcceleration;
    return Math.max(h.minAcceleration, (baseAcceleration * remaining) / h.accelerationTaper);
  }

  private sanitize(): void {
    if (!Number.isFinite(this.x)) this.x = 0;
    if (!Number.isFinite(this.s)) this.s = 0;
    if (!Number.isFinite(this.speed)) this.speed = 0;
    if (!Number.isFinite(this.lateralVelocity)) this.lateralVelocity = 0;
    if (!Number.isFinite(this.heading)) this.heading = 0;
    else this.heading = wrapAngle(this.heading);
    if (!Number.isFinite(this.angularVelocity)) this.angularVelocity = 0;
    if (!Number.isFinite(this.steerAmount)) this.steerAmount = 0;
    else this.steerAmount = clamp(this.steerAmount, -1, 1);
    if (!Number.isFinite(this.steeringAngle)) this.steeringAngle = 0;
    if (!Number.isFinite(this.longitudinalAccel)) this.longitudinalAccel = 0;
    if (!Number.isFinite(this.lateralAccel)) this.lateralAccel = 0;
    if (!Number.isFinite(this.impactRoll)) this.impactRoll = 0;
    if (!Number.isFinite(this.impactPitch)) this.impactPitch = 0;
    if (!Number.isFinite(this.yawKickTimer)) this.yawKickTimer = 0;
    else this.yawKickTimer = clamp(this.yawKickTimer, 0, 1);
    if (!Number.isFinite(this.prevX)) this.prevX = this.x;
    if (!Number.isFinite(this.prevS)) this.prevS = this.s;
    if (!Number.isFinite(this.prevHeading)) this.prevHeading = this.heading;
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function expApproach(dt: number, timeConstant: number): number {
  if (timeConstant <= 0) return 1;
  return 1 - Math.exp(-dt / timeConstant);
}
