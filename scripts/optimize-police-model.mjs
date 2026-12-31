/**
 * Offline optimiser for the police interceptor GLB.
 *
 * Usage:
 *   node scripts/optimize-police-model.mjs <crownVic-lod.glb> public/assets/models/police_interceptor.glb
 *
 * Source: "My Garage" vehicle library (Crown Victoria 2008 P71 distant mesh), CC BY-SA 4.0,
 * https://github.com/sunoj/my-garage-models - see docs/ASSET_LICENSES.md.
 *
 * What it does:
 *  - decodes the meshopt-compressed source with the Three.js MeshoptDecoder (already part of
 *    the existing `three` dependency, offline only);
 *  - rotates the model 180 degrees so the front faces -Z, matching the highway direction;
 *  - splits the wheel geometry around the four axle centres into four separately rotating
 *    wheel meshes, and merges all other parts into a small set of named body meshes;
 *  - paints the white roof and door livery onto body triangles (the source body is one
 *    colour) and bakes per-part colours as vertex colours;
 *  - writes an uncompressed GLB that needs no decoder at runtime.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const [, , inputPath, outputPath] = process.argv;
if (!inputPath || !outputPath) {
  console.error('Usage: node scripts/optimize-police-model.mjs <input.glb> <output.glb>');
  process.exit(1);
}

const SRGB = (hex) => new THREE.Color(hex).convertSRGBToLinear();

// Source material -> target mesh and vertex colour.
const BODY_MATERIALS = {
  paint: 'paint',
  panel: 'trim',
  gap: 'trim',
  black: 'trim',
  rubber: 'trim',
  'screen-edge': 'trim',
  'glass-frit': 'trim',
  gunmetal: 'trim',
  defogger: 'trim',
  hide: 'interior',
  piping: 'interior',
  'mirror-seal': 'trim',
  'fender-optic': 'trim',
  // Bright chrome window trim read as sparkling dots at gameplay distance, so it stays
  // in the dark body trim instead of the metal mesh.
  'panel-edge': 'trim',
};

const METAL_MATERIALS = {
  alloy: 'alloy',
  rim: 'alloy',
  spokes: 'alloy',
  'contour-trim': 'chrome',
  white: 'chrome',
};

// Wheel-only parts; any triangle from these near a wheel centre goes to that wheel.
const WHEEL_MATERIALS = new Set([
  'rubber',
  'alloy',
  'rim',
  'spokes',
  'disc',
  'rotor-band',
  'valve',
  'gunmetal',
  'contour-trim',
]);

const COLOURS = {
  paint: SRGB('#101217'),
  trim: SRGB('#17191d'),
  interior: SRGB('#1c1e22'),
  alloy: SRGB('#b9bec6'),
  chrome: SRGB('#cfd3d9'),
  livery: SRGB('#eef1f5'),
  glass: SRGB('#0b1119'),
  headlight: SRGB('#fff3d8'),
  indicator: SRGB('#ff8c1f'),
  taillight: SRGB('#ff2a1e'),
  wheelRubber: SRGB('#0d0e10'),
  wheelAlloy: SRGB('#c4c8cf'),
  wheelSteel: SRGB('#6a6e75'),
  wheelDark: SRGB('#1b1d21'),
};

const WHEEL_COLOUR = {
  rubber: 'wheelRubber',
  valve: 'wheelRubber',
  alloy: 'wheelAlloy',
  rim: 'wheelAlloy',
  spokes: 'wheelAlloy',
  disc: 'wheelSteel',
  'rotor-band': 'wheelSteel',
  gunmetal: 'wheelDark',
  'contour-trim': 'wheelAlloy',
};

const buf = fs.readFileSync(inputPath);
const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.parseAsync(arrayBuffer, '');
const scene = gltf.scene;
scene.updateMatrixWorld(true);

/** Source meshes by material name, with vertices already in world space and rotated 180 deg. */
const sources = new Map();
scene.traverse((object) => {
  if (!object.isMesh) return;
  const name = object.material?.name ?? '';
  if (!name) return;
  const geometry = object.geometry;
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const index = geometry.index;
  const positions = new Float32Array(position.count * 3);
  const normals = new Float32Array(position.count * 3);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(object.matrixWorld);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
    // Rotate 180 degrees around Y so the front (+Z in the source) faces -Z.
    positions[i * 3] = -v.x;
    positions[i * 3 + 1] = v.y;
    positions[i * 3 + 2] = -v.z;
    if (normal) {
      n.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
      normals[i * 3] = -n.x;
      normals[i * 3 + 1] = n.y;
      normals[i * 3 + 2] = -n.z;
    }
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }
  sources.set(name, {
    positions,
    normals,
    index: index ? index.array : null,
    count: position.count,
    minY,
    maxY,
  });
});

/** Triangle count of one source mesh. */
function triangleCount(source) {
  return Math.floor((source.index ? source.index.length : source.count) / 3);
}

function sourceVertex(source, slot, tri) {
  return source.index ? source.index[tri * 3 + slot] : tri * 3 + slot;
}

// Find the four wheel centres from the spoke mesh, which exists only on the wheels.
const spokes = sources.get('spokes');
if (!spokes) throw new Error('Source model has no "spokes" mesh');
const clusters = new Map();
for (let i = 0; i < spokes.count; i++) {
  const x = spokes.positions[i * 3];
  const y = spokes.positions[i * 3 + 1];
  const z = spokes.positions[i * 3 + 2];
  const key = `${x > 0 ? 'R' : 'L'}${z < 0 ? 'F' : 'B'}`;
  let c = clusters.get(key);
  if (!c) {
    c = { x: 0, y: 0, z: 0, count: 0 };
    clusters.set(key, c);
  }
  c.x += x;
  c.y += y;
  c.z += z;
  c.count++;
}
const wheels = {};
for (const [key, c] of clusters) {
  wheels[key] = { x: c.x / c.count, y: c.y / c.count, z: c.z / c.count };
}
// Wheel centre Y is the vertical middle of the spoke cluster; the tyre touches y = 0.
for (const key of Object.keys(wheels)) wheels[key].y = 0.352;

const wheelKeys = ['LF', 'RF', 'LB', 'RB'];
const wheelNames = { LF: 'WheelFrontL', RF: 'WheelFrontR', LB: 'WheelRearL', RB: 'WheelRearR' };

/** Which wheel (if any) owns this triangle centroid. */
function wheelFor(x, y, z) {
  if (y > 0.8) return null;
  for (const key of ['LF', 'RF', 'LB', 'RB']) {
    const c = wheels[key];
    const dx = Math.abs(x - c.x);
    const r = Math.hypot(y - c.y, z - c.z);
    if (dx < 0.42 && r < 0.46) return key;
  }
  return null;
}

/**
 * White roof skin baked onto body geometry. The door panels are clean flat livery panels
 * added at runtime (see PoliceInterceptorVisual.addLiveryDecals), because cutting them out
 * of the coarse body triangles gave a ragged edge.
 */
function isLivery(x, y, z) {
  return y > 1.43 && z > -1.0 && z < 0.24 && Math.abs(x) < 0.78;
}

// Buckets of non-indexed triangles: { positions, normals, colours }.
const buckets = new Map();
function bucket(name, colourKey) {
  const key = `${name}|${colourKey}`;
  let b = buckets.get(key);
  if (!b) {
    b = { name, colour: COLOURS[colourKey], positions: [], normals: [], indices: [] };
    buckets.set(key, b);
  }
  return b;
}

function addTriangle(b, source, ia, ib, ic) {
  const p = source.positions;
  const n = source.normals;
  const base = b.positions.length / 3;
  for (const i of [ia, ib, ic]) {
    b.positions.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    b.normals.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
  }
  b.indices.push(base, base + 1, base + 2);
}

let liveryTriangles = 0;
for (const [name, source] of sources) {
  const tris = triangleCount(source);
  for (let t = 0; t < tris; t++) {
    const ia = sourceVertex(source, 0, t);
    const ib = sourceVertex(source, 1, t);
    const ic = sourceVertex(source, 2, t);
    const p = source.positions;
    const cx = (p[ia * 3] + p[ib * 3] + p[ic * 3]) / 3;
    const cy = (p[ia * 3 + 1] + p[ib * 3 + 1] + p[ic * 3 + 1]) / 3;
    const cz = (p[ia * 3 + 2] + p[ib * 3 + 2] + p[ic * 3 + 2]) / 3;

    // Wheels first: wheel-only parts close to an axle centre.
    if (WHEEL_MATERIALS.has(name)) {
      const w = wheelFor(cx, cy, cz);
      if (w) {
        addTriangle(bucket(wheelNames[w], WHEEL_COLOUR[name]), source, ia, ib, ic);
        continue;
      }
    }
    if (name === 'paint') {
      // Require all three corners inside the livery region so stray corner triangles
      // do not poke out of the straight door and roof panel edges.
      const livery =
        isLivery(cx, cy, cz) &&
        [ia, ib, ic].every((i) =>
          isLivery(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) ||
          (p[i * 3 + 1] > 1.39 && Math.abs(p[i * 3]) < 0.82 && p[i * 3 + 2] > -1.08 && p[i * 3 + 2] < 0.32),
        );
      if (livery) {
        addTriangle(bucket('Livery', 'livery'), source, ia, ib, ic);
        liveryTriangles++;
      } else {
        addTriangle(bucket('Body', 'paint'), source, ia, ib, ic);
      }
    } else if (BODY_MATERIALS[name]) {
      addTriangle(bucket('Body', BODY_MATERIALS[name]), source, ia, ib, ic);
    } else if (METAL_MATERIALS[name]) {
      addTriangle(bucket('Metal', METAL_MATERIALS[name]), source, ia, ib, ic);
    } else if (name === 'windshield' || name === 'glass' || name === 'lens') {
      // Headlight lens covers stay with the glass so the lamps read as covered optics.
      if (name === 'lens') addTriangle(bucket('Headlights', 'headlight'), source, ia, ib, ic);
      else addTriangle(bucket('Glass', 'glass'), source, ia, ib, ic);
    } else if (name === 'light') {
      addTriangle(bucket('Headlights', 'headlight'), source, ia, ib, ic);
    } else if (name === 'amber') {
      addTriangle(bucket('Indicators', 'indicator'), source, ia, ib, ic);
    } else if (name === 'red' || name === 'tail' || name === 'wine' || name === 'quarter-optic') {
      addTriangle(bucket('Taillights', 'taillight'), source, ia, ib, ic);
    } else {
      // Any unexpected material stays in the body as dark trim.
      addTriangle(bucket('Body', 'trim'), source, ia, ib, ic);
    }
  }
}

// Merge buckets with the same mesh name into one geometry, deduplicating vertices and
// storing colours as normalised unsigned bytes, then subtract the wheel centre from the
// wheel meshes so each wheel rotates around its own axle.
const MESH_ORDER = [
  'Body',
  'Livery',
  'Metal',
  'Glass',
  'Headlights',
  'Indicators',
  'Taillights',
  'WheelFrontL',
  'WheelFrontR',
  'WheelRearL',
  'WheelRearR',
];
const WHEEL_OF_MESH = {
  WheelFrontL: wheels.LF,
  WheelFrontR: wheels.RF,
  WheelRearL: wheels.LB,
  WheelRearR: wheels.RB,
};
const meshes = new Map();
for (const meshName of MESH_ORDER) {
  const parts = [...buckets.values()].filter((b) => b.name === meshName);
  if (parts.length === 0) continue;
  const centre = WHEEL_OF_MESH[meshName] ?? null;
  const vertexMap = new Map();
  const positions = [];
  const normals = [];
  const colours = [];
  const indices = [];
  for (const part of parts) {
    const { colour } = part;
    const localIndex = new Array(part.positions.length / 3);
    for (let i = 0; i < part.positions.length / 3; i++) {
      const px = part.positions[i * 3] - (centre ? centre.x : 0);
      const py = part.positions[i * 3 + 1] - (centre ? centre.y : 0);
      const pz = part.positions[i * 3 + 2] - (centre ? centre.z : 0);
      const nx = part.normals[i * 3];
      const ny = part.normals[i * 3 + 1];
      const nz = part.normals[i * 3 + 2];
      const key = `${px.toFixed(4)},${py.toFixed(4)},${pz.toFixed(4)},${nx.toFixed(3)},${ny.toFixed(3)},${nz.toFixed(3)},${colour.r.toFixed(3)},${colour.g.toFixed(3)},${colour.b.toFixed(3)}`;
      let index = vertexMap.get(key);
      if (index === undefined) {
        index = positions.length / 3;
        vertexMap.set(key, index);
        positions.push(px, py, pz);
        normals.push(nx, ny, nz);
        colours.push(
          Math.round(colour.r * 255),
          Math.round(colour.g * 255),
          Math.round(colour.b * 255),
          colour.r > 0.001 || colour.g > 0.001 ? 255 : 255,
        );
      }
      localIndex[i] = index;
    }
    for (let i = 0; i < part.indices.length; i++) indices.push(localIndex[part.indices[i]]);
  }
  meshes.set(meshName, {
    positions,
    normals,
    colours,
    indices,
    translation: centre ? [centre.x, centre.y, centre.z] : null,
  });
}

// ---------------------------------------------------------------------------
// Minimal uncompressed GLB writer (positions, normals, byte colours, indices)
// ---------------------------------------------------------------------------
const chunks = [];
let byteLength = 0;
function pushBuffer(typedArray, target) {
  const bytes = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
  const offset = byteLength;
  chunks.push(bytes);
  byteLength += bytes.byteLength;
  const pad = (4 - (byteLength % 4)) % 4;
  if (pad > 0) {
    chunks.push(Buffer.alloc(pad));
    byteLength += pad;
  }
  target.byteOffset = offset;
  target.byteLength = bytes.byteLength;
  return target;
}

const accessors = [];
const bufferViews = [];
const gltfMeshes = [];
const gltfNodes = [];
const gltfMaterials = [];
const materialIndex = new Map();

for (const meshName of MESH_ORDER) {
  const mesh = meshes.get(meshName);
  if (!mesh) continue;
  const count = mesh.positions.length / 3;
  const posView = pushBuffer(new Float32Array(mesh.positions), { buffer: 0 });
  bufferViews.push({ ...posView, target: 34962 });
  const posAccessor = accessors.length;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    for (let a = 0; a < 3; a++) {
      const value = mesh.positions[i * 3 + a];
      if (value < min[a]) min[a] = value;
      if (value > max[a]) max[a] = value;
    }
  }
  accessors.push({
    bufferView: bufferViews.length - 1,
    componentType: 5126,
    count,
    type: 'VEC3',
    min,
    max,
  });

  const norView = pushBuffer(new Float32Array(mesh.normals), { buffer: 0 });
  bufferViews.push({ ...norView, target: 34962 });
  const norAccessor = accessors.length;
  accessors.push({ bufferView: bufferViews.length - 1, componentType: 5126, count, type: 'VEC3' });

  const colView = pushBuffer(new Uint8Array(mesh.colours), { buffer: 0 });
  bufferViews.push({ ...colView, target: 34962 });
  const colAccessor = accessors.length;
  accessors.push({
    bufferView: bufferViews.length - 1,
    componentType: 5121,
    normalized: true,
    count,
    type: 'VEC4',
  });

  const useShort = count <= 65535;
  const idxArray = useShort ? new Uint16Array(mesh.indices) : new Uint32Array(mesh.indices);
  const idxView = pushBuffer(idxArray, { buffer: 0 });
  bufferViews.push({ ...idxView, target: 34963 });
  const idxAccessor = accessors.length;
  accessors.push({
    bufferView: bufferViews.length - 1,
    componentType: useShort ? 5123 : 5125,
    count: mesh.indices.length,
    type: 'SCALAR',
  });

  let matIndex = materialIndex.get(meshName.startsWith('Wheel') ? 'Wheel' : meshName);
  if (matIndex === undefined) {
    matIndex = gltfMaterials.length;
    materialIndex.set(meshName.startsWith('Wheel') ? 'Wheel' : meshName, matIndex);
    gltfMaterials.push({
      name: meshName.startsWith('Wheel') ? 'interceptor_wheel' : `interceptor_${meshName.toLowerCase()}`,
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0.4, roughnessFactor: 0.4 },
    });
  }
  const meshIndex = gltfMeshes.length;
  gltfMeshes.push({
    name: meshName,
    primitives: [
      {
        attributes: {
          POSITION: posAccessor,
          NORMAL: norAccessor,
          COLOR_0: colAccessor,
        },
        indices: idxAccessor,
        material: matIndex,
      },
    ],
  });
  const node = { name: meshName, mesh: meshIndex };
  if (mesh.translation) node.translation = mesh.translation.map((v) => +v.toFixed(4));
  gltfNodes.push(node);
}

const json = {
  asset: {
    version: '2.0',
    generator: 'Highway Pursuit scripts/optimize-police-model.mjs',
    copyright:
      'Based on "Crown Victoria 2008 P71" by My Garage (https://github.com/sunoj/my-garage-models), CC BY-SA 4.0',
  },
  scene: 0,
  scenes: [{ name: 'PoliceInterceptor', nodes: gltfNodes.map((_, i) => i) }],
  nodes: gltfNodes,
  meshes: gltfMeshes,
  materials: gltfMaterials,
  accessors,
  bufferViews,
  buffers: [{ byteLength }],
};

let jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
const jsonPad = (4 - (jsonBuffer.byteLength % 4)) % 4;
if (jsonPad > 0) jsonBuffer = Buffer.concat([jsonBuffer, Buffer.alloc(jsonPad, 0x20)]);
const binBuffer = Buffer.concat(chunks);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); // glTF
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonBuffer.length + 8 + binBuffer.length, 8);
const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonBuffer.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4); // JSON
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binBuffer.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4); // BIN
const glb = Buffer.concat([header, jsonHeader, jsonBuffer, binHeader, binBuffer]);
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, glb);

let totalTris = 0;
console.log(`Wheel centres (final, front = -Z): ${JSON.stringify(wheels)}`);
console.log(`White livery triangles: ${liveryTriangles}`);
for (const meshName of MESH_ORDER) {
  const mesh = meshes.get(meshName);
  if (!mesh) continue;
  const tris = mesh.indices.length / 3;
  totalTris += tris;
  console.log(`  ${meshName.padEnd(13)} ${String(tris).padStart(6)} tris  ${String(mesh.positions.length / 3).padStart(6)} verts`);
}
console.log(`Total: ${totalTris} triangles, ${glb.length} bytes -> ${outputPath}`);
