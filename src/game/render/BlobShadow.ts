import * as THREE from 'three';

/** Shared soft ground shadow used when real shadow maps are off (Low profile). */
export interface BlobShadowKit {
  geometry: THREE.PlaneGeometry;
  material: THREE.MeshBasicMaterial;
  dispose(): void;
}

export function createBlobShadowKit(): BlobShadowKit {
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    color: '#000000',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  return {
    geometry,
    material,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
