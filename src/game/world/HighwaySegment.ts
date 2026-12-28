import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALANCE } from '../config/balance';
import { VISUAL } from '../config/visuals';

export interface HighwayKit {
  roadGeometry: THREE.BufferGeometry;
  barrierGeometry: THREE.BufferGeometry;
  groundGeometry: THREE.BufferGeometry;
  roadMaterial: THREE.Material;
  barrierMaterial: THREE.Material;
  groundMaterial: THREE.Material;
}

export function createHighwayKit(): HighwayKit {
  const road = BALANCE.road;
  const roadWidth = road.asphaltWidth + road.shoulderWidth * 2;
  const length = road.segmentLength;

  const roadGeometry = new THREE.BoxGeometry(roadWidth, 0.25, length);
  roadGeometry.translate(0, -0.125, -length / 2);

  const barrierX = roadWidth / 2 + 0.22;
  const left = new THREE.BoxGeometry(0.45, 0.9, length);
  left.translate(-barrierX, 0.45, -length / 2);
  const right = new THREE.BoxGeometry(0.4, 0.78, length);
  right.translate(barrierX, 0.39, -length / 2);
  const barrierGeometry = mergeGeometries([left, right], false);
  left.dispose();
  right.dispose();
  if (!barrierGeometry) throw new Error('Could not build barrier geometry');

  const groundGeometry = new THREE.PlaneGeometry(700, 900);
  groundGeometry.rotateX(-Math.PI / 2);
  groundGeometry.translate(0, -0.28, -220);

  const roadMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.asphalt,
    roughness: 0.96,
    metalness: 0,
  });
  const barrierMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.concreteBarrier,
    roughness: 0.9,
    metalness: 0.05,
  });
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: VISUAL.dryGrass,
    roughness: 1,
    metalness: 0,
  });

  return {
    roadGeometry,
    barrierGeometry,
    groundGeometry,
    roadMaterial,
    barrierMaterial,
    groundMaterial,
  };
}

/** One 100 m highway segment. Geometry spans local z = 0 (near) to z = -100 (far). */
export class HighwaySegment {
  readonly group = new THREE.Group();
  private readonly roadMesh: THREE.Mesh;
  private readonly barrierMesh: THREE.Mesh;

  constructor(kit: HighwayKit) {
    this.roadMesh = new THREE.Mesh(kit.roadGeometry, kit.roadMaterial);
    this.roadMesh.receiveShadow = true;
    this.barrierMesh = new THREE.Mesh(kit.barrierGeometry, kit.barrierMaterial);
    this.barrierMesh.receiveShadow = true;
    this.group.add(this.roadMesh);
    this.group.add(this.barrierMesh);
  }

  place(segmentZ: number): void {
    this.group.position.z = segmentZ;
    this.group.updateMatrix();
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.clear();
  }
}
