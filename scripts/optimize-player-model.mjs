/**
 * Build-time optimiser for the licensed player car GLB.
 *
 * Source: Khronos glTF-Sample-Assets "CarConcept" (CC-BY 4.0, see docs/ASSET_LICENSES.md).
 * It strips parts that are not visible from the gameplay camera (interior, wipers, engine,
 * brake pads), removes all logo-bearing textures, straightens the front wheels (the
 * showcase model has them steered), bakes the node transforms, groups geometry by
 * material and writes a compact indexed GLB with no external textures.
 *
 * Usage: node scripts/optimize-player-model.mjs <source.glb> <out.glb>
 */
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const [inputPath, outputPath] = process.argv.slice(2);
if (!inputPath || !outputPath) {
  console.error('Usage: node scripts/optimize-player-model.mjs <source.glb> <out.glb>');
  process.exit(1);
}

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const READERS = {
  5120: (v, o) => v.getInt8(o, true),
  5121: (v, o) => v.getUint8(o),
  5122: (v, o) => v.getInt16(o, true),
  5123: (v, o) => v.getUint16(o, true),
  5125: (v, o) => v.getUint32(o, true),
  5126: (v, o) => v.getFloat32(o, true),
};
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

const buffer = fs.readFileSync(inputPath);
const jsonLength = buffer.readUInt32LE(12);
const gltf = JSON.parse(buffer.slice(20, 20 + jsonLength).toString('utf8'));
const binStart = 20 + jsonLength + 8;
const bin = buffer.subarray(binStart);

function readAccessor(index) {
  const accessor = gltf.accessors[index];
  const view = gltf.bufferViews[accessor.bufferView];
  const comps = COMPONENTS[accessor.type];
  const componentBytes = BYTES[accessor.componentType];
  const read = READERS[accessor.componentType];
  const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const stride = view.byteStride ?? comps * componentBytes;
  const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const values = new Float64Array(accessor.count * comps);
  for (let i = 0; i < accessor.count; i++) {
    for (let c = 0; c < comps; c++) {
      values[i * comps + c] = read(data, start + i * stride + c * componentBytes);
    }
  }
  return { values, comps, count: accessor.count, componentType: accessor.componentType };
}

function localMatrix(node) {
  const matrix = new THREE.Matrix4();
  if (node.matrix) return matrix.fromArray(node.matrix);
  return matrix.compose(
    new THREE.Vector3().fromArray(node.translation ?? [0, 0, 0]),
    new THREE.Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
    new THREE.Vector3().fromArray(node.scale ?? [1, 1, 1]),
  );
}

const worldMatrices = new Map();
function computeWorld(index, parent) {
  const node = gltf.nodes[index];
  const world = parent.clone().multiply(localMatrix(node));
  worldMatrices.set(index, world);
  for (const child of node.children ?? []) computeWorld(child, world);
}
for (const root of gltf.scenes[gltf.scene ?? 0].nodes) computeWorld(root, new THREE.Matrix4());

function materialKey(name) {
  if (!name) return 'trim';
  if (/^Paint /.test(name)) return 'paint';
  if (name === 'Glass') return 'glass';
  if (name === 'Headlight') return 'headlight';
  if (name === 'Brakelight') return 'brakelight';
  if (name === 'Signallight') return 'signallight';
  if (name === 'License') return 'plate';
  if (/^Rim/.test(name)) return 'rim';
  if (/^Tire/.test(name)) return 'tire';
  if (name === 'Disc') return 'disc';
  if (name === 'Brake') return 'caliper';
  if (name === 'Hardware' || name === 'Mirror') return 'chrome';
  return 'trim';
}

const DROPPED_NODE = /^(Interior|Engine$|Axles$|Wheel(Front|Rear)[LR]BrakePad)/;
const DROPPED_MESH = /Wipers|BodyHoodInterior|BodyHoodUnder|^BodyUnderside$/;
const WHEEL_GROUP = /^Wheel(Front|Rear)[LR]$/;

function collectPrimitives(nodeIndex, out, includeDroppedWipers) {
  const node = gltf.nodes[nodeIndex];
  const name = node.name ?? '';
  if (DROPPED_NODE.test(name)) return;
  if (node.mesh !== undefined && (includeDroppedWipers || !DROPPED_MESH.test(name))) {
    out.push({ nodeIndex, mesh: gltf.meshes[node.mesh] });
  }
  for (const child of node.children ?? []) collectPrimitives(child, out, includeDroppedWipers);
}

function buildGeometry(nodeIndex, mesh, world, materialFilter) {
  const results = [];
  for (const primitive of mesh.primitives) {
    if (materialFilter && !materialFilter(primitive)) continue;
    const materialName = gltf.materials?.[primitive.material]?.name ?? '';
    const key = materialKey(materialName);
    const position = readAccessor(primitive.attributes.POSITION);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position.values), 3));
    if (primitive.attributes.NORMAL !== undefined) {
      const normal = readAccessor(primitive.attributes.NORMAL);
      geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normal.values), 3));
    }
    if (primitive.indices !== undefined) {
      const index = readAccessor(primitive.indices);
      const IndexArray = position.count > 65535 ? Uint32Array : Uint16Array;
      geometry.setIndex(new THREE.BufferAttribute(IndexArray.from(index.values), 1));
    } else {
      const IndexArray = position.count > 65535 ? Uint32Array : Uint16Array;
      const seq = new IndexArray(position.count);
      for (let i = 0; i < position.count; i++) seq[i] = i;
      geometry.setIndex(new THREE.BufferAttribute(seq, 1));
    }
    geometry.applyMatrix4(world);
    if (world.determinant() < 0) {
      const index = geometry.getIndex();
      for (let i = 0; i < index.count; i += 3) {
        const b = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, b);
      }
      // Reversing the winding swaps the face normal direction.
      const normal = geometry.getAttribute('normal');
      for (let i = 0; i < normal.count; i++) {
        normal.setXYZ(
          i,
          -normal.getX(i),
          -normal.getY(i),
          -normal.getZ(i),
        );
      }
    }
    results.push({ key, geometry });
  }
  return results;
}

// ---------------------------------------------------------------------------
// Wheels: find each wheel group, straighten it and compute tyre radius / centre.
// ---------------------------------------------------------------------------
const wheelNodes = [];
for (const [index, node] of gltf.nodes.entries()) {
  if (!WHEEL_GROUP.test(node.name ?? '')) continue;
  wheelNodes.push(index);
}

function smallestEigenvector(matrix) {
  // Jacobi eigen decomposition for a symmetric 3x3 matrix.
  const a = matrix.map((row) => row.slice());
  let v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 24; sweep++) {
    let p = 0;
    let q = 1;
    let max = Math.abs(a[0][1]);
    for (const [i, j] of [
      [0, 2],
      [1, 2],
    ]) {
      if (Math.abs(a[i][j]) > max) {
        max = Math.abs(a[i][j]);
        p = i;
        q = j;
      }
    }
    if (max < 1e-10) break;
    const angle = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let k = 0; k < 3; k++) {
      const akp = a[k][p];
      const akq = a[k][q];
      a[k][p] = c * akp - s * akq;
      a[k][q] = s * akp + c * akq;
    }
    for (let k = 0; k < 3; k++) {
      const apk = a[p][k];
      const aqk = a[q][k];
      a[p][k] = c * apk - s * aqk;
      a[q][k] = s * apk + c * aqk;
    }
    for (let k = 0; k < 3; k++) {
      const vkp = v[k][p];
      const vkq = v[k][q];
      v[k][p] = c * vkp - s * vkq;
      v[k][q] = s * vkp + c * vkq;
    }
  }
  const eigenvalues = [a[0][0], a[1][1], a[2][2]];
  let smallest = 0;
  for (let i = 1; i < 3; i++) if (eigenvalues[i] < eigenvalues[smallest]) smallest = i;
  return new THREE.Vector3(v[0][smallest], v[1][smallest], v[2][smallest]).normalize();
}

function pointsOf(primitives, materialKeyFilter) {
  const points = [];
  for (const { nodeIndex, mesh } of primitives) {
    for (const primitive of mesh.primitives) {
      const name = gltf.materials?.[primitive.material]?.name ?? '';
      if (materialKey(name) !== materialKeyFilter) continue;
      const position = readAccessor(primitive.attributes.POSITION);
      const world = worldMatrices.get(nodeIndex);
      for (let i = 0; i < position.count; i++) {
        points.push(
          new THREE.Vector3(
            position.values[i * 3],
            position.values[i * 3 + 1],
            position.values[i * 3 + 2],
          ).applyMatrix4(world),
        );
      }
    }
  }
  return points;
}

const wheelData = [];
for (const groupIndex of wheelNodes) {
  const group = gltf.nodes[groupIndex];
  const primitives = [];
  collectPrimitives(groupIndex, primitives, false);
  const tirePoints = pointsOf(primitives, 'tire');
  const center = new THREE.Box3().setFromPoints(tirePoints).getCenter(new THREE.Vector3());
  const covariance = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of tirePoints) {
    const d = [p.x - center.x, p.y - center.y, p.z - center.z];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) covariance[r][c] += d[r] * d[c];
  }
  const axle = smallestEigenvector(covariance);
  // Keep the tyre upright: choose the spin plane axes from world up and the axle.
  let upHint = new THREE.Vector3(0, 1, 0);
  if (Math.abs(axle.dot(upHint)) > 0.95) upHint = new THREE.Vector3(0, 0, 1);
  const axisY = upHint.clone().addScaledVector(axle, -upHint.dot(axle)).normalize();
  const axisZ = new THREE.Vector3().crossVectors(axle, axisY).normalize();
  // Rows map world vectors into the straight wheel frame (X = axle, Y = up, Z = side).
  const rows = [axle, axisY, axisZ];
  const toWheel = (p) => {
    const d = p.clone().sub(center);
    return new THREE.Vector3(d.dot(rows[0]), d.dot(rows[1]), d.dot(rows[2]));
  };
  const localBounds = new THREE.Box3();
  for (const p of tirePoints) localBounds.expandByPoint(toWheel(p));
  const tireSize = localBounds.getSize(new THREE.Vector3());
  const radius = (tireSize.y + tireSize.z) / 4;
  const localCenter = localBounds.getCenter(new THREE.Vector3());
  // Compensate for the local centre offset so the wheel hub sits at the tyre centre.
  const hub = center
    .clone()
    .addScaledVector(axle, localCenter.x)
    .addScaledVector(axisY, localCenter.y)
    .addScaledVector(axisZ, localCenter.z);
  wheelData.push({ groupIndex, name: group.name, primitives, rows, hub, radius });
}

// Normalise the whole car: front to -Z, centre X/Z, tyres on the ground.
const scale = 1.0;
const rotate = new THREE.Matrix4().makeRotationY(Math.PI);
const rotatePoint = (v) => v.clone().applyMatrix4(rotate).multiplyScalar(scale);
const wheelCenters = wheelData.map((w) => rotatePoint(w.hub));
const frontZ = Math.min(...wheelCenters.filter((_, i) => /Front/.test(wheelData[i].name)).map((p) => p.z));
const rearZ = Math.max(...wheelCenters.filter((_, i) => /Rear/.test(wheelData[i].name)).map((p) => p.z));
const wheelRadius = wheelData.reduce((sum, w) => sum + w.radius, 0) / wheelData.length * scale;
const groundY = Math.min(...wheelCenters.map((p) => p.y)) - wheelRadius;
const allWheelX = wheelCenters.map((p) => p.x);
const centreX = (Math.min(...allWheelX) + Math.max(...allWheelX)) / 2;
const centreZ = (frontZ + rearZ) / 2 - 0.2;
const normalize = new THREE.Matrix4()
  .makeTranslation(-centreX, -groundY, -centreZ)
  .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
  .multiply(rotate);

// ---------------------------------------------------------------------------
// Body geometry, merged by material key.
// ---------------------------------------------------------------------------
const wheelSet = new Set();
const wheelRoots = new Set(wheelNodes);
function collectWheelNodes(index) {
  wheelSet.add(index);
  for (const child of gltf.nodes[index].children ?? []) collectWheelNodes(child);
}
for (const index of wheelNodes) collectWheelNodes(index);

const bodyGroups = new Map();
const sceneRoots = gltf.scenes[gltf.scene ?? 0].nodes;
const bodyPrimitives = [];
function collectBody(index) {
  const node = gltf.nodes[index];
  const name = node.name ?? '';
  if (wheelRoots.has(index)) return;
  if (DROPPED_NODE.test(name)) return;
  if (node.mesh !== undefined && !DROPPED_MESH.test(name)) {
    bodyPrimitives.push({ nodeIndex: index, mesh: gltf.meshes[node.mesh] });
  }
  for (const child of node.children ?? []) collectBody(child);
}
for (const root of sceneRoots) collectBody(root);

let droppedTriangles = 0;
function addGrouped(map, items) {
  for (const { key, geometry } of items) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(geometry);
  }
}

const bodyBox = new THREE.Box3();
for (const { nodeIndex, mesh } of bodyPrimitives) {
  const world = normalize.clone().multiply(worldMatrices.get(nodeIndex));
  const items = buildGeometry(nodeIndex, mesh, world);
  for (const item of items) {
    bodyBox.expandByObject(new THREE.Mesh(item.geometry));
  }
  addGrouped(bodyGroups, items);
}

// Wheel geometry: straighten into the wheel frame and merge per material key.
for (let i = 0; i < wheelData.length; i++) {
  const w = wheelData[i];
  const groups = new Map();
  for (const { nodeIndex, mesh } of w.primitives) {
    const world = worldMatrices.get(nodeIndex);
    const items = buildGeometry(nodeIndex, mesh, world);
    for (const { key, geometry } of items) {
      const position = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      for (let v = 0; v < position.count; v++) {
        const p = new THREE.Vector3(position.getX(v), position.getY(v), position.getZ(v));
        const d = p.sub(w.hub);
        const local = new THREE.Vector3(d.dot(w.rows[0]), d.dot(w.rows[1]), d.dot(w.rows[2]));
        position.setXYZ(v, local.x * scale, local.y * scale, local.z * scale);
        const n = new THREE.Vector3(normal.getX(v), normal.getY(v), normal.getZ(v));
        n.set(n.dot(w.rows[0]), n.dot(w.rows[1]), n.dot(w.rows[2]));
        normal.setXYZ(v, n.x, n.y, n.z);
      }
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(geometry);
    }
  }
  w.groups = groups;
  w.position = new THREE.Vector3(w.hub.x, w.hub.y, w.hub.z).applyMatrix4(normalize);
}

// ---------------------------------------------------------------------------
// Merge, weld and write the GLB.
// ---------------------------------------------------------------------------
const materialDefs = {
  paint: { color: [0.03, 0.16, 0.62, 1], metal: 0.65, rough: 0.3 },
  trim: { color: [0.015, 0.016, 0.019, 1], metal: 0.2, rough: 0.62 },
  glass: { color: [0.012, 0.02, 0.035, 1], metal: 0.5, rough: 0.08 },
  headlight: { color: [0.02, 0.02, 0.02, 1], metal: 0, rough: 0.4, emissive: [1, 0.94, 0.8] },
  brakelight: { color: [0.02, 0.02, 0.02, 1], metal: 0, rough: 0.4, emissive: [0.9, 0.03, 0.02] },
  signallight: { color: [0.02, 0.02, 0.02, 1], metal: 0, rough: 0.4, emissive: [0.85, 0.32, 0.02] },
  plate: { color: [0.72, 0.75, 0.8, 1], metal: 0.1, rough: 0.55 },
  rim: { color: [0.42, 0.45, 0.5, 1], metal: 0.9, rough: 0.28 },
  tire: { color: [0.012, 0.012, 0.014, 1], metal: 0, rough: 0.92 },
  disc: { color: [0.3, 0.31, 0.33, 1], metal: 0.85, rough: 0.42 },
  caliper: { color: [0.62, 0.02, 0.015, 1], metal: 0.3, rough: 0.35 },
  chrome: { color: [0.55, 0.58, 0.62, 1], metal: 0.92, rough: 0.18 },
};
const materialOrder = Object.keys(materialDefs);
const materialIndex = new Map(materialOrder.map((key, i) => [key, i]));

const outGltf = {
  asset: {
    version: '2.0',
    generator: 'Highway Pursuit model optimiser (scripts/optimize-player-model.mjs)',
    copyright: 'CarConcept by Unity Fan / Khronos glTF-Sample-Assets, CC-BY 4.0. See docs/ASSET_LICENSES.md.',
  },
  scene: 0,
  scenes: [{ name: 'PursuitGT', nodes: [] }],
  nodes: [],
  meshes: [],
  materials: [],
  accessors: [],
  bufferViews: [],
  buffers: [],
};
const outChunks = [];
let outLength = 0;

function align4() {
  const pad = (4 - (outLength % 4)) % 4;
  if (pad > 0) {
    outChunks.push(Buffer.alloc(pad));
    outLength += pad;
  }
}

function addAccessor(array, type, componentType, target, withMinMax) {
  align4();
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  const viewIndex = outGltf.bufferViews.length;
  outGltf.bufferViews.push({ buffer: 0, byteOffset: outLength, byteLength: bytes.length, target });
  outChunks.push(bytes);
  outLength += bytes.length;
  const accessor = { bufferView: viewIndex, componentType, count: array.length / COMPONENTS[type], type };
  if (withMinMax) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < array.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], array[i + c]);
        max[c] = Math.max(max[c], array[i + c]);
      }
    }
    accessor.min = min;
    accessor.max = max;
  }
  const accessorIndex = outGltf.accessors.length;
  outGltf.accessors.push(accessor);
  return accessorIndex;
}

function mergedGeometry(geometries) {
  const oversized = geometries.filter((g) => g.getIndex().array instanceof Uint32Array);
  if (oversized.length > 0) {
    // mergeGeometries needs one index type; convert small ones to Uint32.
    for (const geometry of geometries) {
      const index = geometry.getIndex();
      if (!(index.array instanceof Uint32Array)) {
        geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(index.array), 1));
      }
    }
  }
  const merged = mergeGeometries(geometries, false);
  if (!merged) throw new Error('Could not merge geometry');
  for (const g of geometries) g.dispose();
  merged.deleteAttribute('uv');
  merged.deleteAttribute('uv1');
  merged.deleteAttribute('tangent');
  const welded = mergeVertices(merged, 1e-4);
  merged.dispose();
  return welded;
}

function addVehicleMesh(name, groups, translation) {
  const node = { name, ...(translation ? { translation } : {}), children: [] };
  for (const key of materialOrder) {
    const geometries = groups.get(key);
    if (!geometries || geometries.length === 0) continue;
    const geometry = mergedGeometry(geometries);
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const index = geometry.getIndex();
    const posAccessor = addAccessor(new Float32Array(position.array), 'VEC3', 5126, 34962, true);
    const normalAccessor = addAccessor(new Float32Array(normal.array), 'VEC3', 5126, 34962, false);
    const maxIndex = position.count;
    let indexArray;
    let indexType;
    if (maxIndex > 65535) {
      indexArray = Uint32Array.from(index.array);
      indexType = 5125;
    } else {
      indexArray = Uint16Array.from(index.array);
      indexType = 5123;
    }
    const indexAccessor = addAccessor(indexArray, 'SCALAR', indexType, 34963, false);
    const meshIndex = outGltf.meshes.length;
    outGltf.meshes.push({
      name: `${name}_${key}`,
      primitives: [
        {
          attributes: { POSITION: posAccessor, NORMAL: normalAccessor },
          indices: indexAccessor,
          material: materialIndex.get(key),
          mode: 4,
        },
      ],
    });
    node.children.push(outGltf.nodes.length);
    outGltf.nodes.push({ name: `${name}_${key}`, mesh: meshIndex });
  }
  const nodeIndex = outGltf.nodes.length;
  outGltf.nodes.push(node);
  outGltf.scenes[0].nodes.push(nodeIndex);
}

addVehicleMesh('Body', bodyGroups);
for (const w of wheelData) {
  addVehicleMesh(w.name, w.groups, [+w.position.x.toFixed(4), +w.position.y.toFixed(4), +w.position.z.toFixed(4)]);
}

for (const key of materialOrder) {
  const def = materialDefs[key];
  const material = {
    name: key,
    pbrMetallicRoughness: {
      baseColorFactor: def.color,
      metallicFactor: def.metal,
      roughnessFactor: def.rough,
    },
  };
  if (def.emissive) material.emissiveFactor = def.emissive;
  outGltf.materials.push(material);
}

align4();
outGltf.buffers = [{ byteLength: outLength }];
const binary = Buffer.concat(outChunks, outLength);
const jsonBuffer = Buffer.from(JSON.stringify(outGltf), 'utf8');
const jsonPad = (4 - (jsonBuffer.length % 4)) % 4;
const jsonPadded = Buffer.concat([jsonBuffer, Buffer.alloc(jsonPad, 0x20)]);
const totalLength = 12 + 8 + jsonPadded.length + 8 + binary.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLength, 8);
const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonPadded.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binary.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(outputPath, Buffer.concat([header, jsonHeader, jsonPadded, binHeader, binary]));

let triangles = 0;
for (const mesh of outGltf.meshes) {
  triangles += outGltf.accessors[mesh.primitives[0].indices].count / 3;
}
console.log(
  JSON.stringify(
    {
      output: outputPath,
      bytes: totalLength,
      meshes: outGltf.meshes.length,
      drawCalls: outGltf.meshes.length,
      triangles: Math.round(triangles),
      wheelRadius: +wheelRadius.toFixed(3),
      wheels: wheelData.map((w) => ({
        name: w.name,
        position: w.position.toArray().map((v) => +v.toFixed(3)),
        radius: +w.radius.toFixed(3),
      })),
      bodyBox: {
        min: bodyBox.min.toArray().map((v) => +v.toFixed(2)),
        max: bodyBox.max.toArray().map((v) => +v.toFixed(2)),
      },
    },
    null,
    1,
  ),
);
