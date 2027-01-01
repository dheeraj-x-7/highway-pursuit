import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { VISUAL } from '../config/visuals';
import type { BlobShadowKit } from '../render/BlobShadow';
import type { PoliceVisualHandle, PoliceVisualTarget } from './PoliceFactory';
import { VehicleDent, type DentImpact } from './VehicleDent';
import { VehicleScars } from './VehicleScars';
import { createPoliceLiveryTexture } from './vehicleTextures';

/** Wheel radius of the optimised interceptor GLB (meters), from scripts/optimize-police-model.mjs. */
const WHEEL_RADIUS = 0.352;
const CAR_WIDTH = 2.0;
const CAR_LENGTH = 5.38;
/** Door livery panel and decal placement (final model space, front = -Z). */
const DOOR_PANEL_X = 0.989;
const DOOR_PANEL_Y = 0.635;
const DOOR_PANEL_Z = 0.05;
const DECAL_X = 0.995;
const DECAL_Y = 0.645;
const DECAL_Z = 0.44;
/** Roof light bar sits on the cabin roof (roof top y = 1.48, z range -0.16..0.97). */
const BAR_Y = 1.5;
const BAR_Z = 0.32;

/**
 * Shared, read-only geometry of the police interceptor GLB. One copy is created from the
 * parsed model and reused by every pooled police unit, so the GLB is downloaded and parsed
 * once. Materials are created per visual because brake and night lamps differ per unit.
 */
export class PoliceModelResource {
  readonly geometries = new Map<string, THREE.BufferGeometry>();
  readonly wheelPositions = new Map<string, THREE.Vector3>();
  private disposed = false;

  constructor(model: THREE.Group) {
    const materials = new Set<THREE.Material>();
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      this.geometries.set(mesh.name, mesh.geometry);
      if (mesh.name.startsWith('Wheel')) this.wheelPositions.set(mesh.name, mesh.position.clone());
      const material = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of material) if (m) materials.add(m);
    });
    for (const material of materials) material.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const geometry of this.geometries.values()) geometry.dispose();
    this.geometries.clear();
    this.wheelPositions.clear();
  }
}

interface WheelEntry {
  mesh: THREE.Mesh;
  front: boolean;
}

/** Detailed police interceptor visual built from the licensed GLB (My Garage, CC BY-SA 4.0). */
export class PoliceInterceptorVisual implements PoliceVisualTarget {
  readonly root = new THREE.Group();
  readonly chassis = new THREE.Group();
  private readonly wheels: WheelEntry[] = [];
  private readonly ownedGeometries: THREE.BufferGeometry[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedTextures: Array<{ dispose(): void }> = [];
  private readonly headMaterial: THREE.MeshBasicMaterial;
  private readonly tailMaterial: THREE.MeshBasicMaterial;
  private readonly indicatorMaterial: THREE.MeshBasicMaterial;
  readonly redLight: THREE.Mesh;
  readonly blueLight: THREE.Mesh;
  private readonly blobMesh: THREE.Mesh | null = null;
  private wheelRoll = 0;
  private nightFactor = 0;
  private brake = false;
  /** Per-unit deformable copy of the body mesh; shared GLB resource geometry never changes. */
  private dent: VehicleDent | null = null;
  private readonly scars: VehicleScars;

  constructor(resource: PoliceModelResource, blobShadow?: BlobShadowKit) {
    this.root.name = 'policeInterceptor';
    this.root.add(this.chassis);

    const bodyMaterial = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      vertexColors: true,
      metalness: 0.35,
      roughness: 0.34,
      clearcoat: 1,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.2,
    });
    const liveryMaterial = new THREE.MeshPhysicalMaterial({
      color: VISUAL.interceptorWhite,
      metalness: 0.18,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.15,
    });
    const metalMaterial = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      metalness: 0.9,
      roughness: 0.22,
      envMapIntensity: 1.25,
    });
    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: '#0b1119',
      metalness: 0.45,
      roughness: 0.06,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.2,
    });
    const wheelMaterial = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      metalness: 0.42,
      roughness: 0.44,
      envMapIntensity: 1.0,
    });
    this.headMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.headlight, toneMapped: false });
    this.tailMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.tailLight, toneMapped: false });
    this.indicatorMaterial = new THREE.MeshBasicMaterial({ color: '#FF8C1F', toneMapped: false });
    this.ownedMaterials.push(
      bodyMaterial,
      liveryMaterial,
      metalMaterial,
      glassMaterial,
      wheelMaterial,
      this.headMaterial,
      this.tailMaterial,
      this.indicatorMaterial,
    );

    const materialByName = new Map<string, THREE.Material>([
      ['Body', bodyMaterial],
      ['Livery', liveryMaterial],
      ['Metal', metalMaterial],
      ['Glass', glassMaterial],
      ['Headlights', this.headMaterial],
      ['Indicators', this.indicatorMaterial],
      ['Taillights', this.tailMaterial],
    ]);
    const emissiveNames = new Set(['Headlights', 'Indicators', 'Taillights']);

    for (const [name, geometry] of resource.geometries) {
      const isWheel = name.startsWith('Wheel');
      const material = isWheel ? wheelMaterial : materialByName.get(name);
      if (!material) continue;
      let meshGeometry = geometry;
      if (name === 'Body') {
        this.dent = new VehicleDent(geometry);
        meshGeometry = this.dent.geometry;
        this.ownedGeometries.push(meshGeometry);
      }
      const mesh = new THREE.Mesh(meshGeometry, material);
      mesh.name = name;
      mesh.castShadow = !emissiveNames.has(name);
      mesh.matrixAutoUpdate = true;
      if (isWheel) {
        const position = resource.wheelPositions.get(name);
        if (position) mesh.position.copy(position);
        mesh.rotation.order = 'YXZ';
        this.wheels.push({ mesh, front: name.startsWith('WheelFront') });
        this.root.add(mesh);
      } else {
        this.chassis.add(mesh);
      }
    }

    const { red, blue } = this.addLightBar();
    this.redLight = red;
    this.blueLight = blue;
    this.addLiveryDecals(liveryMaterial);
    this.scars = new VehicleScars(this.chassis);

    if (blobShadow) {
      const blob = new THREE.Mesh(blobShadow.geometry, blobShadow.material);
      blob.scale.set(CAR_WIDTH * 1.2, 1, CAR_LENGTH * 1.12);
      blob.position.y = 0.025;
      blob.renderOrder = 1;
      blob.visible = false;
      this.blobMesh = blob;
      this.root.add(blob);
    }

    this.applyLamps();
  }

  setBlobVisible(visible: boolean): void {
    if (this.blobMesh) this.blobMesh.visible = visible;
  }

  reset(): void {
    this.dent?.reset();
    this.scars.reset();
    this.wheelRoll = 0;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    for (const wheel of this.wheels) wheel.mesh.rotation.set(0, 0, 0);
  }

  /** Applies a localized collision dent in model space (front = -Z). */
  applyDent(impact: DentImpact): boolean {
    if (!this.dent) return false;
    const record = this.dent.applyDent(impact);
    if (!record) return false;
    if (record.scar) this.scars.add(record.scar, impact.strength);
    return true;
  }

  /** Rolls the wheels with road speed (visual only; movement comes from PoliceSystem). */
  advance(dt: number, speed: number): void {
    if (this.wheels.length === 0) return;
    this.wheelRoll -= (speed / WHEEL_RADIUS) * dt;
    for (const wheel of this.wheels) wheel.mesh.rotation.x = this.wheelRoll;
  }

  setNight(factor: number): void {
    this.nightFactor = Math.min(1, Math.max(0, factor));
    this.applyLamps();
  }

  setBrake(active: boolean): void {
    if (this.brake === active) return;
    this.brake = active;
    this.applyLamps();
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.clear();
    this.chassis.clear();
    this.wheels.length = 0;
    this.dent = null;
    this.scars.dispose();
    for (const geometry of this.ownedGeometries) geometry.dispose();
    this.ownedGeometries.length = 0;
    for (const material of this.ownedMaterials) material.dispose();
    this.ownedMaterials.length = 0;
    for (const texture of this.ownedTextures) texture.dispose();
    this.ownedTextures.length = 0;
  }

  private track(geometry: THREE.BufferGeometry, material?: THREE.Material): void {
    this.ownedGeometries.push(geometry);
    if (material) this.ownedMaterials.push(material);
  }

  private addLightBar(): { red: THREE.Mesh; blue: THREE.Mesh } {
    // Mounting feet and black base tray.
    const feetGeometry = new THREE.BoxGeometry(0.12, 0.05, 0.34);
    const feetMaterial = new THREE.MeshStandardMaterial({ color: '#14161a', metalness: 0.4, roughness: 0.5 });
    this.track(feetGeometry, feetMaterial);
    for (const x of [-0.46, 0.46]) {
      const foot = new THREE.Mesh(feetGeometry, feetMaterial);
      foot.position.set(x, BAR_Y + 0.025, BAR_Z);
      this.chassis.add(foot);
    }
    const trayGeometry = new THREE.BoxGeometry(1.44, 0.06, 0.36);
    const trayMaterial = new THREE.MeshStandardMaterial({ color: '#0e1013', metalness: 0.45, roughness: 0.42 });
    this.track(trayGeometry, trayMaterial);
    const tray = new THREE.Mesh(trayGeometry, trayMaterial);
    tray.position.set(0, BAR_Y + 0.07, BAR_Z);
    tray.castShadow = true;
    this.chassis.add(tray);

    // Lens housings: red left, blue right, clear white centre module. The red and blue
    // lens groups are the two meshes that PoliceSystem toggles to flash the bar.
    const lensMaterialBase = {
      metalness: 0,
      roughness: 0.28,
      clearcoat: 0.3,
      clearcoatRoughness: 0.08,
      envMapIntensity: 0.15,
    } as const;
    const redGeometry = new RoundedBoxGeometry(0.52, 0.15, 0.32, 3, 0.05);
    const blueGeometry = new RoundedBoxGeometry(0.52, 0.15, 0.32, 3, 0.05);
    // Lenses stay visible with a dim red/blue tint. The bright flash meshes sit just over
    // them and are toggled by PoliceSystem, so an unlit side still reads as a blue or red
    // lens instead of an empty black tray.
    const redMaterial = new THREE.MeshPhysicalMaterial({
      ...lensMaterialBase,
      color: '#5e1116',
      emissive: VISUAL.sirenRed,
      emissiveIntensity: 0.45,
    });
    const blueMaterial = new THREE.MeshPhysicalMaterial({
      ...lensMaterialBase,
      color: '#12285c',
      emissive: VISUAL.sirenBlue,
      emissiveIntensity: 0.45,
    });
    const redFlashMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.sirenRed, toneMapped: false });
    const blueFlashMaterial = new THREE.MeshBasicMaterial({ color: VISUAL.sirenBlue, toneMapped: false });
    this.track(redGeometry, redMaterial);
    this.track(blueGeometry, blueMaterial);
    this.track(redGeometry, redFlashMaterial);
    this.track(blueGeometry, blueFlashMaterial);
    const redLens = new THREE.Mesh(redGeometry, redMaterial);
    redLens.position.set(-0.39, BAR_Y + 0.165, BAR_Z);
    const blueLens = new THREE.Mesh(blueGeometry, blueMaterial);
    blueLens.position.set(0.39, BAR_Y + 0.165, BAR_Z);
    const redFlash = new THREE.Mesh(redGeometry, redFlashMaterial);
    redFlash.position.copy(redLens.position);
    redFlash.scale.set(1.05, 1.1, 1.05);
    const blueFlash = new THREE.Mesh(blueGeometry, blueFlashMaterial);
    blueFlash.position.copy(blueLens.position);
    blueFlash.scale.set(1.05, 1.1, 1.05);

    const centreGeometry = new RoundedBoxGeometry(0.24, 0.13, 0.3, 3, 0.04);
    const centreMaterial = new THREE.MeshPhysicalMaterial({
      ...lensMaterialBase,
      color: '#eef2fa',
      emissive: '#dfe7ff',
      emissiveIntensity: 0.35,
    });
    this.track(centreGeometry, centreMaterial);
    const centre = new THREE.Mesh(centreGeometry, centreMaterial);
    centre.position.set(0, BAR_Y + 0.16, BAR_Z);

    const dividerGeometry = new THREE.BoxGeometry(0.035, 0.17, 0.34);
    const dividerMaterial = new THREE.MeshStandardMaterial({ color: '#14161a', metalness: 0.5, roughness: 0.4 });
    this.track(dividerGeometry, dividerMaterial);
    for (const x of [-0.12, 0.12]) {
      const divider = new THREE.Mesh(dividerGeometry, dividerMaterial);
      divider.position.set(x, BAR_Y + 0.16, BAR_Z);
      this.chassis.add(divider);
    }
    this.chassis.add(redLens, blueLens, redFlash, blueFlash, centre);
    return { red: redFlash, blue: blueFlash };
  }

  private addLiveryDecals(liveryMaterial: THREE.Material): void {
    // Clean white door panels sit just outside the door surface, with the generic
    // "POLICE" wordmark decal on top. Both are subdivided and registered with the body
    // dent surface in chassis space so they bend with a door dent instead of floating
    // flat over it.
    const panelMaterial = liveryMaterial.clone();
    panelMaterial.polygonOffset = true;
    panelMaterial.polygonOffsetFactor = -1;
    panelMaterial.polygonOffsetUnits = -1;
    this.ownedMaterials.push(panelMaterial);
    const texture = createPoliceLiveryTexture();
    const material = new THREE.MeshBasicMaterial({
      map: texture ?? undefined,
      transparent: true,
      depthWrite: false,
      opacity: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.ownedMaterials.push(material);
    if (texture) this.ownedTextures.push(texture);

    const addPanel = (
      side: number,
      width: number,
      height: number,
      segX: number,
      segY: number,
      x: number,
      y: number,
      z: number,
      panelMaterialOverride: THREE.Material,
      renderOrder: number,
    ): void => {
      const source = new THREE.PlaneGeometry(width, height, segX, segY);
      source.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
      source.translate(side * x, y, z);
      let geometry: THREE.BufferGeometry = source;
      if (this.dent) {
        geometry = this.dent.addSurface(source);
        source.dispose();
      } else {
        this.ownedGeometries.push(source);
      }
      const mesh = new THREE.Mesh(geometry, panelMaterialOverride);
      mesh.renderOrder = renderOrder;
      this.chassis.add(mesh);
    };
    for (const side of [1, -1]) {
      addPanel(side, 1.74, 0.52, 14, 5, DOOR_PANEL_X, DOOR_PANEL_Y, DOOR_PANEL_Z, panelMaterial, 2);
      addPanel(side, 0.94, 0.29, 8, 3, DECAL_X, DECAL_Y, DECAL_Z, material, 3);
    }
  }

  private applyLamps(): void {
    const n = this.nightFactor;
    const glow = 0.85 + 0.35 * n;
    this.headMaterial.color.setRGB(1.0 * glow, 0.94 * glow, 0.8 * glow);
    this.indicatorMaterial.color.setRGB(1.1, 0.55, 0.1);
    const base = (0.62 + 0.38 * n) * (this.brake ? 1.85 + 0.7 * n : 1);
    this.tailMaterial.color.setRGB(
      Math.min(2.6, 1.0 * base),
      Math.min(2.2, 0.16 * base),
      Math.min(2.0, 0.12 * base),
    );
  }
}

export function createPoliceInterceptorVisual(
  resource: PoliceModelResource,
  blobShadow?: BlobShadowKit,
): PoliceVisualHandle {
  const visual = new PoliceInterceptorVisual(resource, blobShadow);
  return {
    visual,
    redLight: visual.redLight,
    blueLight: visual.blueLight,
    setNight: (factor: number) => visual.setNight(factor),
    setBrake: (active: boolean) => visual.setBrake(active),
    advance: (dt: number, speed: number) => visual.advance(dt, speed),
    applyDent: (impact: DentImpact) => visual.applyDent(impact),
    dispose: () => visual.dispose(),
  };
}
