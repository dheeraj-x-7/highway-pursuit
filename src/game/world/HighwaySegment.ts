import * as THREE from 'three';
import { createHighwayKit, disposeHighwayKit, type HighwayKit } from './SceneryFactory';

export { createHighwayKit, type HighwayKit };

/** One 100 m highway segment. Geometry spans local z = 0 (near) to z = -100 (far). */
export class HighwaySegment {
  readonly group = new THREE.Group();
  private readonly kit: HighwayKit;
  private readonly roadMesh: THREE.Mesh;
  private readonly paintMesh: THREE.Mesh;
  private readonly structureMesh: THREE.Mesh;
  private readonly emissiveMesh: THREE.Mesh;
  private readonly propsMesh: THREE.Mesh;
  private readonly foliageMesh: THREE.Mesh;
  private readonly farMesh: THREE.Mesh;
  private readonly poolMesh: THREE.Mesh;
  private readonly signMesh: THREE.Mesh;
  private readonly billboardMesh: THREE.Mesh;
  private readonly buildingsMesh: THREE.Mesh;
  private variant = 0;
  private denseScenery = true;

  constructor(kit: HighwayKit) {
    this.kit = kit;
    this.roadMesh = new THREE.Mesh(kit.roadGeometry, kit.roadMaterial);
    this.roadMesh.receiveShadow = true;
    this.paintMesh = new THREE.Mesh(kit.paintGeometry, kit.paintMaterial);
    this.paintMesh.receiveShadow = true;
    this.structureMesh = new THREE.Mesh(kit.structuresGeometry, kit.structureMaterial);
    this.structureMesh.castShadow = true;
    this.structureMesh.receiveShadow = true;
    this.emissiveMesh = new THREE.Mesh(kit.emissiveGeometry, kit.emissiveMaterial);
    this.propsMesh = new THREE.Mesh(kit.propVariants[0], kit.structureMaterial);
    this.propsMesh.castShadow = true;
    this.propsMesh.receiveShadow = true;
    this.foliageMesh = new THREE.Mesh(kit.foliageVariants[0], kit.foliageMaterial);
    this.foliageMesh.castShadow = true;
    this.foliageMesh.receiveShadow = false;
    this.farMesh = new THREE.Mesh(kit.farVariants[0], kit.farMaterial);
    this.poolMesh = new THREE.Mesh(kit.lightPoolGeometry, kit.lightPoolMaterial);
    this.poolMesh.renderOrder = 1;
    // Kept visible: the shared material opacity fades the pools in at night, and toggling
    // visibility would compile the material at dusk.
    this.signMesh = new THREE.Mesh(kit.signVariants[0], kit.signMaterial);
    this.billboardMesh = new THREE.Mesh(kit.billboardVariants[0], kit.billboardMaterial);
    this.buildingsMesh = new THREE.Mesh(kit.buildingsVariants[0], kit.buildingMaterial);
    this.group.add(
      this.roadMesh,
      this.paintMesh,
      this.structureMesh,
      this.emissiveMesh,
      this.propsMesh,
      this.foliageMesh,
      this.farMesh,
      this.poolMesh,
      this.signMesh,
      this.billboardMesh,
      this.buildingsMesh,
    );
  }

  /** Selects the scenery variant for this segment index (recycles without new meshes). */
  setIndex(index: number): void {
    const count = this.kit.propVariants.length;
    this.variant = ((index % count) + count) % count;
    this.applyVariant();
  }

  setDensity(sceneryDensity: number): void {
    this.denseScenery = sceneryDensity >= 1;
    this.applyVariant();
  }

  /** The lamp pools are faded by the shared light pool material opacity at night. */
  setNight(_nightFactor: number): void {
    // Visibility stays on; the kit material opacity follows the night factor.
  }

  place(segmentZ: number): void {
    this.group.position.z = segmentZ;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.clear();
  }

  private applyVariant(): void {
    const variants = this.denseScenery ? this.kit.propVariants : this.kit.sparseVariants;
    const foliage = this.denseScenery ? this.kit.foliageVariants : this.kit.sparseFoliageVariants;
    this.propsMesh.geometry = variants[this.variant];
    this.foliageMesh.geometry = foliage[this.variant];
    this.foliageMesh.visible = (foliage[this.variant].getAttribute('position')?.count ?? 0) > 0;
    this.farMesh.geometry = this.kit.farVariants[this.variant];
    this.signMesh.geometry = this.kit.signVariants[this.variant];
    this.billboardMesh.geometry = this.kit.billboardVariants[this.variant];
    this.buildingsMesh.geometry = this.kit.buildingsVariants[this.variant];
    this.signMesh.visible =
      (this.kit.signVariants[this.variant].getAttribute('position')?.count ?? 0) > 0;
    this.billboardMesh.visible =
      (this.kit.billboardVariants[this.variant].getAttribute('position')?.count ?? 0) > 0;
    this.buildingsMesh.visible =
      (this.kit.buildingsVariants[this.variant].getAttribute('position')?.count ?? 0) > 0;
  }
}

export { disposeHighwayKit };
