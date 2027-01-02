import * as THREE from 'three';
import { createAsphaltMap, createGroundMap } from './sceneryTextures';
import { createClockTexture, createSignAtlas } from './sikarWorldTextures';

export interface WorldMaterials {
  solid: THREE.MeshStandardMaterial;
  paint: THREE.MeshStandardMaterial;
  terrain: THREE.MeshStandardMaterial;
  asphalt: THREE.MeshStandardMaterial;
  dirt: THREE.MeshStandardMaterial;
  foliage: THREE.MeshLambertMaterial;
  signs: THREE.MeshBasicMaterial;
  clock: THREE.MeshBasicMaterial;
  turbine: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
  dispose(): void;
}

/**
 * Shared materials for the open world. Geometry is batched into merged meshes that share
 * these few materials, so a visible chunk adds only a handful of draw calls.
 */
export function createWorldMaterials(anisotropy: number): WorldMaterials {
  const asphaltTex = createAsphaltMap();
  const groundTex = createGroundMap();
  const signTex = createSignAtlas();
  const clockTex = createClockTexture();

  if (asphaltTex) {
    asphaltTex.wrapS = THREE.RepeatWrapping;
    asphaltTex.wrapT = THREE.RepeatWrapping;
    asphaltTex.anisotropy = Math.max(1, anisotropy);
    asphaltTex.needsUpdate = true;
  }
  if (groundTex) {
    groundTex.wrapS = THREE.RepeatWrapping;
    groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.anisotropy = Math.max(1, anisotropy);
    groundTex.needsUpdate = true;
  }
  if (signTex) signTex.anisotropy = Math.max(1, Math.min(8, anisotropy));
  if (clockTex) clockTex.anisotropy = Math.max(1, anisotropy);

  const solid = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
  });
  const paint = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const terrain = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    map: groundTex ?? null,
    color: groundTex ? '#ffffff' : '#c9b48a',
  });
  const asphalt = new THREE.MeshStandardMaterial({
    color: asphaltTex ? '#ffffff' : '#3e3d3b',
    roughness: 0.94,
    metalness: 0,
    map: asphaltTex ?? null,
  });
  const dirt = new THREE.MeshStandardMaterial({
    color: '#a58a60',
    roughness: 1,
    metalness: 0,
    map: groundTex ?? null,
  });
  const foliage = new THREE.MeshLambertMaterial({ vertexColors: true });
  const signs = new THREE.MeshBasicMaterial({
    map: signTex ?? null,
    color: signTex ? '#ffffff' : '#d4c7a0',
    toneMapped: false,
    side: THREE.FrontSide,
  });
  const clock = new THREE.MeshBasicMaterial({
    map: clockTex ?? null,
    color: clockTex ? '#ffffff' : '#f0e4c4',
    toneMapped: false,
  });
  const turbine = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.12,
  });
  const textures: THREE.Texture[] = [];
  for (const t of [asphaltTex, groundTex, signTex, clockTex]) {
    if (t) textures.push(t);
  }
  return {
    solid,
    paint,
    terrain,
    asphalt,
    dirt,
    foliage,
    signs,
    clock,
    turbine,
    textures,
    dispose(): void {
      solid.dispose();
      paint.dispose();
      terrain.dispose();
      asphalt.dispose();
      dirt.dispose();
      foliage.dispose();
      signs.dispose();
      clock.dispose();
      turbine.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
