import * as THREE from 'three';
import { BALANCE } from '../config/balance';
import { clamp } from '../core/math';
import type { DentScar } from './VehicleDent';
import { createDentScratchTexture } from './vehicleTextures';

/**
 * Small pooled scuff decals placed on strong dent centres (in chassis local space).
 * They support the deformed geometry; the dent itself is the real mesh change.
 */
export class VehicleScars {
  private readonly group = new THREE.Group();
  private readonly meshes: THREE.Mesh[] = [];
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly texture: THREE.CanvasTexture | null;
  private next = 0;
  private stamp = 0;
  private readonly axisZ = new THREE.Vector3(0, 0, 1);
  private readonly normal = new THREE.Vector3();
  private readonly align = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();

  constructor(parent: THREE.Object3D) {
    this.texture = createDentScratchTexture();
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture ?? undefined,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
    });
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.group.name = 'dentScars';
    for (let i = 0; i < BALANCE.dent.scarPoolSize; i++) {
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.visible = false;
      mesh.renderOrder = 5;
      this.group.add(mesh);
      this.meshes.push(mesh);
    }
    parent.add(this.group);
  }

  /** Adds a scuff at the deformed dent point when the impact is strong enough. */
  add(scar: DentScar, strength: number): void {
    if (this.meshes.length === 0 || strength < BALANCE.dent.scarMinStrength) return;
    const d = BALANCE.dent;
    const t = clamp((strength - d.scarMinStrength) / (1 - d.scarMinStrength), 0, 1);
    this.normal.set(scar.nx, scar.ny, scar.nz);
    if (this.normal.lengthSq() < 1e-6) this.normal.set(0, 1, 0);
    this.normal.normalize();
    const mesh = this.meshes[this.next]!;
    this.next = (this.next + 1) % this.meshes.length;
    this.stamp++;
    mesh.position.set(scar.x, scar.y, scar.z).addScaledVector(this.normal, 0.014);
    this.align.setFromUnitVectors(this.axisZ, this.normal);
    // Deterministic twist so repeated dents do not look like identical stamps.
    this.spin.setFromAxisAngle(this.normal, (this.stamp * 2.399) % (Math.PI * 2));
    mesh.quaternion.copy(this.align).premultiply(this.spin);
    const size = 0.36 + 0.32 * t;
    mesh.scale.set(size * (0.9 + (0.25 * ((this.stamp * 7) % 3)) / 2), size * 0.78, 1);
    mesh.visible = true;
  }

  reset(): void {
    for (const mesh of this.meshes) mesh.visible = false;
    this.next = 0;
    this.stamp = 0;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.clear();
    this.meshes.length = 0;
    this.geometry.dispose();
    this.material.dispose();
    this.texture?.dispose();
  }
}
