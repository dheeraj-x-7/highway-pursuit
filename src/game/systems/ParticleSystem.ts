import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { EFFECTS } from '../config/effects';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { VISUAL } from '../config/visuals';
import type { Rng } from '../core/Rng';
import type { PoliceContactView } from './PoliceSystem';

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = min(170.0, aSize * (560.0 / max(1.0, -mv.z)));
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float a = smoothstep(0.5, 0.08, d) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Fixed-size particle pool rendered as one THREE.Points draw call. No runtime allocation. */
class PointPool {
  readonly points: THREE.Points;
  readonly capacity: number;
  active = 0;
  private readonly geometry: THREE.BufferGeometry;
  private readonly positions: Float32Array;
  private readonly colorAttr: Float32Array;
  private readonly sizeAttr: Float32Array;
  private readonly alphaAttr: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly baseSize: Float32Array;
  private readonly baseR: Float32Array;
  private readonly baseG: Float32Array;
  private readonly baseB: Float32Array;
  private readonly alphaMax: Float32Array;
  private readonly gravity: Float32Array;
  private readonly driftFactor: Float32Array;
  private cursor = 0;
  private dirty = false;

  constructor(material: THREE.ShaderMaterial, capacity: number) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colorAttr = new Float32Array(capacity * 3);
    this.sizeAttr = new Float32Array(capacity);
    this.alphaAttr = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.vz = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.baseSize = new Float32Array(capacity);
    this.baseR = new Float32Array(capacity);
    this.baseG = new Float32Array(capacity);
    this.baseB = new Float32Array(capacity);
    this.alphaMax = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.driftFactor = new Float32Array(capacity);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colorAttr, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizeAttr, 1));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphaAttr, 1));
    this.geometry.setDrawRange(0, capacity);
    this.points = new THREE.Points(this.geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    r: number,
    g: number,
    b: number,
    alpha: number,
    gravity: number,
    driftFactor: number,
  ): void {
    const i = this.cursor;
    this.cursor = (i + 1) % this.capacity;
    if (this.life[i] <= 0) this.active++;
    this.positions[i * 3] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = z;
    this.colorAttr[i * 3] = r;
    this.colorAttr[i * 3 + 1] = g;
    this.colorAttr[i * 3 + 2] = b;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.baseSize[i] = size;
    this.baseR[i] = r;
    this.baseG[i] = g;
    this.baseB[i] = b;
    this.alphaMax[i] = alpha;
    this.gravity[i] = gravity;
    this.driftFactor[i] = driftFactor;
    this.sizeAttr[i] = size;
    this.alphaAttr[i] = alpha;
    this.dirty = true;
  }

  update(dt: number, driftSpeed: number): void {
    if (!this.dirty && this.active === 0) return;
    let active = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      const remaining = this.life[i] - dt;
      if (remaining <= 0) {
        this.life[i] = 0;
        this.alphaAttr[i] = 0;
        this.sizeAttr[i] = 0;
        continue;
      }
      this.life[i] = remaining;
      active++;
      let x = this.positions[i * 3] + this.vx[i] * dt;
      let y = this.positions[i * 3 + 1] + this.vy[i] * dt;
      const z = this.positions[i * 3 + 2] + (this.vz[i] + driftSpeed * this.driftFactor[i]) * dt;
      this.vy[i] -= this.gravity[i] * dt;
      if (y < 0.03) {
        y = 0.03;
        this.vy[i] *= -0.25;
      }
      if (x > 30) x = 30;
      else if (x < -30) x = -30;
      this.positions[i * 3] = x;
      this.positions[i * 3 + 1] = y;
      this.positions[i * 3 + 2] = z;
      const t = remaining / this.maxLife[i];
      this.alphaAttr[i] = this.alphaMax[i] * t;
      this.sizeAttr[i] = this.baseSize[i] * (0.35 + 0.65 * t);
      this.colorAttr[i * 3] = this.baseR[i];
      this.colorAttr[i * 3 + 1] = this.baseG[i];
      this.colorAttr[i * 3 + 2] = this.baseB[i];
    }
    this.active = active;
    this.dirty = active > 0;
    const attrs = this.geometry.attributes;
    (attrs.position as THREE.BufferAttribute).needsUpdate = true;
    (attrs.aColor as THREE.BufferAttribute).needsUpdate = true;
    (attrs.aSize as THREE.BufferAttribute).needsUpdate = true;
    (attrs.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
    this.sizeAttr.fill(0);
    this.alphaAttr.fill(0);
    this.active = 0;
    this.cursor = 0;
    this.dirty = true;
    this.updateBuffersOnly();
  }

  dispose(): void {
    this.geometry.dispose();
  }

  private updateBuffersOnly(): void {
    const attrs = this.geometry.attributes;
    (attrs.position as THREE.BufferAttribute).needsUpdate = true;
    (attrs.aColor as THREE.BufferAttribute).needsUpdate = true;
    (attrs.aSize as THREE.BufferAttribute).needsUpdate = true;
    (attrs.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }
}

export interface AmbientParams {
  dt: number;
  playerX: number;
  playerSpeed: number;
  /** Absolute sideways velocity in m/s, used for drift tyre smoke. */
  slip: number;
  handbrake: boolean;
  /** 0..1 brake input, used for tyre smoke under hard braking. */
  brake: number;
  nitroActive: boolean;
  edgeSide: -1 | 0 | 1;
  damage: number;
  playerS: number;
  police: readonly PoliceContactView[];
  reducedFlash: boolean;
}

function rgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

/**
 * Pooled visual effects (VISUAL_DESIGN.md §7): nitro flames, sparks, edge sparks, tire
 * smoke, damage smoke, near-miss streaks, siren halos and takedown bursts. Two pooled
 * THREE.Points draws (additive and alpha-blended), fixed at load, budget per profile.
 */
export class ParticleSystem {
  readonly group = new THREE.Group();
  private additive: PointPool;
  private smoke: PointPool;
  private additiveMaterial: THREE.ShaderMaterial;
  private smokeMaterial: THREE.ShaderMaterial;
  private readonly rng: Rng;
  private additiveCapacity: number;
  private smokeCapacity: number;
  private edgeAcc = 0;
  private nitroAcc = 0;
  private tireAcc = 0;
  private brakeSmokeAcc = 0;
  private damageAcc = 0;
  private emberAcc = 0;
  private readonly sirenAcc: number[] = [0, 0, 0];
  private tireSide = 1;
  private flashTime = 0;
  private readonly colors = {
    spark: rgb(VISUAL.spark),
    flameBlue: rgb(VISUAL.flameBlue),
    flameOrange: rgb(VISUAL.flameOrange),
    white: rgb('#F2F6FF'),
    smoke: [0.56, 0.54, 0.52] as [number, number, number],
    smokeDark: [0.2, 0.2, 0.21] as [number, number, number],
    sirenRed: rgb(VISUAL.sirenRed),
    sirenBlue: rgb(VISUAL.sirenBlue),
  };

  constructor(scene: THREE.Scene, rng: Rng, config: GraphicsProfileConfig) {
    this.group.name = 'particles';
    this.rng = rng;
    this.additiveMaterial = this.createMaterial(THREE.AdditiveBlending);
    this.smokeMaterial = this.createMaterial(THREE.NormalBlending);
    const { additive, smoke } = this.capacities(config);
    this.additiveCapacity = additive;
    this.smokeCapacity = smoke;
    this.additive = new PointPool(this.additiveMaterial, additive);
    this.smoke = new PointPool(this.smokeMaterial, smoke);
    this.group.add(this.additive.points, this.smoke.points);
    scene.add(this.group);
  }

  get activeCount(): number {
    return this.additive.active + this.smoke.active;
  }

  get budget(): number {
    return this.additiveCapacity + this.smokeCapacity;
  }

  applyProfile(config: GraphicsProfileConfig): void {
    const { additive, smoke } = this.capacities(config);
    if (additive === this.additiveCapacity && smoke === this.smokeCapacity) return;
    this.additive.dispose();
    this.smoke.dispose();
    this.group.remove(this.additive.points, this.smoke.points);
    this.additiveCapacity = additive;
    this.smokeCapacity = smoke;
    this.additive = new PointPool(this.additiveMaterial, additive);
    this.smoke = new PointPool(this.smokeMaterial, smoke);
    this.group.add(this.additive.points, this.smoke.points);
  }

  reset(): void {
    this.additive.clear();
    this.smoke.clear();
    this.edgeAcc = 0;
    this.nitroAcc = 0;
    this.tireAcc = 0;
    this.brakeSmokeAcc = 0;
    this.damageAcc = 0;
    this.emberAcc = 0;
    this.sirenAcc[0] = 0;
    this.sirenAcc[1] = 0;
    this.sirenAcc[2] = 0;
    this.tireSide = 1;
    this.flashTime = 0;
  }

  emitSparks(x: number, z: number, count: number, strength: number): void {
    const c = this.colors.spark;
    const lift = 0.35 + 0.4 * strength;
    for (let i = 0; i < count; i++) {
      const hot = this.rng.chance(0.3);
      this.additive.spawn(
        x + this.rng.range(-0.3, 0.3),
        lift + this.rng.range(0, 0.4),
        z + this.rng.range(-0.3, 0.3),
        this.rng.range(-4.5, 4.5) * (0.6 + strength),
        this.rng.range(0.8, 4.2) * (0.6 + strength),
        this.rng.range(-2.5, 3.5),
        this.rng.range(EFFECTS.sparkLifeMin, EFFECTS.sparkLifeMax),
        this.rng.range(EFFECTS.sparkSizeMin, EFFECTS.sparkSizeMax) * (0.8 + 0.4 * strength),
        hot ? 1 : c[0],
        hot ? 0.92 : c[1],
        hot ? 0.7 : c[2],
        1,
        EFFECTS.sparkGravity,
        1,
      );
    }
  }

  emitTakedown(x: number, z: number): void {
    this.emitSparks(x, z, EFFECTS.takedownCount, 1.2);
  }

  emitNearMiss(side: -1 | 1, x: number, z: number): void {
    const c = this.colors.white;
    for (let i = 0; i < 3; i++) {
      this.additive.spawn(
        side * 4.1 + x * 0.05,
        0.5 + i * 0.25,
        z + (i - 1) * 1.6,
        0,
        0.6,
        -6,
        EFFECTS.nearMissLife * (0.8 + i * 0.15),
        EFFECTS.nearMissSize * (0.8 + i * 0.25),
        c[0],
        c[1],
        c[2],
        0.8,
        0,
        0.3,
      );
    }
  }

  /** Continuous effects driven once per fixed step. */
  updateAmbient(p: AmbientParams): void {
    const dt = p.dt;
    if (dt <= 0) return;
    const rng = this.rng;

    // Road-edge sparks while scraping the guardrail.
    if (p.edgeSide !== 0) {
      this.edgeAcc += dt * EFFECTS.edgeSparkRate * (0.5 + Math.min(1, p.playerSpeed / 66.7) * 0.5);
      const c = this.colors.spark;
      while (this.edgeAcc >= 1) {
        this.edgeAcc -= 1;
        this.additive.spawn(
          p.edgeSide * 4.6,
          0.12 + rng.range(0, 0.2),
          rng.range(0.4, 2.2),
          p.edgeSide * rng.range(0.5, 2.5),
          rng.range(0.8, 2.6),
          rng.range(0.5, 2.5),
          rng.range(EFFECTS.edgeSparkLifeMin, EFFECTS.edgeSparkLifeMax),
          rng.range(0.18, 0.32),
          c[0],
          c[1],
          c[2],
          1,
          EFFECTS.edgeSparkGravity,
          1,
        );
      }
    }

    // Nitro exhaust flames from the twin pipes.
    if (p.nitroActive) {
      this.nitroAcc += dt * EFFECTS.nitroRate;
      while (this.nitroAcc >= 1) {
        this.nitroAcc -= 1;
        const side = rng.chance(0.5) ? 1 : -1;
        const blue = rng.chance(0.6);
        const c = blue ? this.colors.flameBlue : this.colors.flameOrange;
        this.additive.spawn(
          p.playerX + side * 0.45 + rng.range(-0.05, 0.05),
          0.3 + rng.range(-0.03, 0.03),
          2.34,
          rng.range(-0.5, 0.5),
          rng.range(0.1, 0.7),
          rng.range(2, 4.5),
          rng.range(EFFECTS.nitroLifeMin, EFFECTS.nitroLifeMax),
          rng.range(EFFECTS.nitroSizeMin, EFFECTS.nitroSizeMax),
          c[0],
          c[1],
          c[2],
          0.95,
          0,
          0.15,
        );
      }
    }

    // Drift tyre smoke driven by real sideways slip and the handbrake, not steering input.
    const sliding =
      p.playerSpeed > EFFECTS.tireSmokeMinSpeed &&
      (p.slip > EFFECTS.tireSmokeMinSlip || (p.handbrake && p.playerSpeed > EFFECTS.tireSmokeMinHandbrakeSpeed));
    if (sliding) {
      const slipRatio = Math.min(1, Math.max(p.slip / 6, p.handbrake ? 0.45 : 0));
      this.tireAcc += dt * EFFECTS.tireSmokeRate * (0.5 + 0.5 * slipRatio);
      const c = this.colors.smoke;
      while (this.tireAcc >= 1) {
        this.tireAcc -= 1;
        this.tireSide = -this.tireSide;
        this.smoke.spawn(
          p.playerX + this.tireSide * 0.85,
          0.28,
          1.55,
          rng.range(-0.4, 0.4),
          rng.range(0.5, 1.2),
          rng.range(0.3, 1.2),
          rng.range(EFFECTS.tireSmokeLifeMin, EFFECTS.tireSmokeLifeMax),
          rng.range(EFFECTS.tireSmokeSizeMin, EFFECTS.tireSmokeSizeMax),
          c[0],
          c[1],
          c[2],
          0.26,
          -0.2,
          0.85,
        );
      }
    }

    // Hard braking at speed: light tyre smoke from the rear wheels.
    if (p.brake > 0.6 && p.playerSpeed > 24) {
      this.brakeSmokeAcc += dt * EFFECTS.tireSmokeRate * 1.3;
      const c = this.colors.smoke;
      while (this.brakeSmokeAcc >= 1) {
        this.brakeSmokeAcc -= 1;
        this.tireSide = -this.tireSide;
        this.smoke.spawn(
          p.playerX + this.tireSide * 0.85,
          0.26,
          1.5,
          rng.range(-0.35, 0.35),
          rng.range(0.4, 1.0),
          rng.range(0.4, 1.4),
          rng.range(EFFECTS.tireSmokeLifeMin, EFFECTS.tireSmokeLifeMax),
          rng.range(EFFECTS.tireSmokeSizeMin, EFFECTS.tireSmokeSizeMax) * 0.9,
          c[0],
          c[1],
          c[2],
          0.24,
          -0.2,
          0.9,
        );
      }
    }

    // Damage smoke from the hood: light haze at moderate, thicker grey at severe,
    // heavy dark smoke with embers at critical.
    if (p.damage > 0 && p.damage < BALANCE.damage.stageModerate) {
      const critical = p.damage < BALANCE.damage.stageCritical;
      const severe = p.damage < BALANCE.damage.stageSevere;
      const rate = critical
        ? EFFECTS.damageSmokeRate * 1.9
        : severe
          ? EFFECTS.damageSmokeRate * 1.25
          : EFFECTS.damageSmokeRate * 0.65;
      this.damageAcc += dt * rate;
      const c = critical
        ? [0.13, 0.13, 0.14]
        : severe
          ? this.colors.smokeDark
          : this.colors.smoke;
      const alpha = critical ? 0.5 : severe ? 0.36 : 0.22;
      const sizeMul = critical ? 1.35 : severe ? 1.05 : 0.8;
      while (this.damageAcc >= 1) {
        this.damageAcc -= 1;
        this.smoke.spawn(
          p.playerX + rng.range(-0.3, 0.3),
          1.05,
          -1.3,
          rng.range(-0.5, 0.5),
          rng.range(0.9, 1.8) * sizeMul,
          rng.range(-0.4, 0.6),
          rng.range(EFFECTS.damageSmokeLifeMin, EFFECTS.damageSmokeLifeMax) * (critical ? 1.25 : 1),
          rng.range(EFFECTS.damageSmokeSizeMin, EFFECTS.damageSmokeSizeMax) * sizeMul,
          c[0],
          c[1],
          c[2],
          alpha,
          -0.35,
          0.75,
        );
      }
      if (critical) {
        this.emberAcc += dt * 14;
        const ember = this.colors.flameOrange;
        while (this.emberAcc >= 1) {
          this.emberAcc -= 1;
          this.additive.spawn(
            p.playerX + rng.range(-0.25, 0.25),
            0.9 + rng.range(0, 0.2),
            -1.35,
            rng.range(-1.2, 1.2),
            rng.range(1.2, 3.2),
            rng.range(2, 5),
            rng.range(0.2, 0.38),
            rng.range(0.16, 0.3),
            ember[0],
            ember[1],
            ember[2],
            0.95,
            2.5,
            1,
          );
        }
      }
    }

    // Siren glow halos at the light bars of active police units.
    this.flashTime += dt;
    const period = p.reducedFlash ? EFFECTS.sirenReducedFlashPeriod : EFFECTS.sirenFlashPeriod;
    for (const pv of p.police) {
      if (!pv.active || pv.state === 'disabled') continue;
      const accIndex = pv.index % this.sirenAcc.length;
      this.sirenAcc[accIndex] += dt * EFFECTS.sirenHaloRate;
      while (this.sirenAcc[accIndex] >= 1) {
        this.sirenAcc[accIndex] -= 1;
        const red = Math.floor((this.flashTime + pv.index * 0.11) / period) % 2 === 0;
        const c = red ? this.colors.sirenRed : this.colors.sirenBlue;
        this.additive.spawn(
          pv.x,
          1.56,
          -(pv.s - p.playerS),
          rng.range(-0.25, 0.25),
          rng.range(0, 0.35),
          0,
          EFFECTS.sirenHaloLife,
          EFFECTS.sirenHaloSize,
          c[0],
          c[1],
          c[2],
          0.55,
          0,
          0,
        );
      }
    }
  }

  update(dt: number, driftSpeed: number): void {
    this.additive.update(dt, driftSpeed);
    this.smoke.update(dt, driftSpeed);
  }

  dispose(): void {
    this.additive.dispose();
    this.smoke.dispose();
    this.additiveMaterial.dispose();
    this.smokeMaterial.dispose();
    this.group.removeFromParent();
    this.group.clear();
  }

  private capacities(config: GraphicsProfileConfig): { additive: number; smoke: number } {
    const total = config.particlePool;
    return {
      additive: Math.max(EFFECTS.minAdditive, Math.floor(total * EFFECTS.additiveShare)),
      smoke: Math.max(EFFECTS.minSmoke, Math.floor(total * (1 - EFFECTS.additiveShare))),
    };
  }

  private createMaterial(blending: THREE.Blending): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending,
      toneMapped: true,
    });
  }
}
