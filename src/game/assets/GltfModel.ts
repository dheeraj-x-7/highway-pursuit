import type * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Parses one GLB buffer into a Three.js scene graph. The loader is stateless and uses no
 * external decoder, so it adds no download beyond the GLB itself. Errors propagate to the
 * caller, which keeps the procedural fallback vehicle.
 */
export async function parseGltfModel(buffer: ArrayBuffer): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(buffer, '');
  return gltf.scene;
}
