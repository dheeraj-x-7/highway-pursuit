import * as THREE from 'three';

function makeCanvas(width: number, height = width): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function toTexture(
  canvas: HTMLCanvasElement,
  options: { srgb?: boolean; repeat?: boolean; anisotropy?: number } = {},
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (options.repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.anisotropy = options.anisotropy ?? 4;
  return texture;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const wrap = (v: number) => ((v % period) + period) % period;
  const a = hash2(wrap(x0), wrap(y0), seed);
  const b = hash2(wrap(x0 + 1), wrap(y0), seed);
  const c = hash2(wrap(x0), wrap(y0 + 1), seed);
  const d = hash2(wrap(x0 + 1), wrap(y0 + 1), seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/**
 * Dry asphalt albedo: dark base, fine aggregate, lane tyre tracks, tar seams, cracks and
 * a sealed patch. Tiles across the 13.8 m carriageway (u) and along the segment (v).
 */
export function createAsphaltMap(): THREE.CanvasTexture | null {
  const made = makeCanvas(1024);
  if (!made) return null;
  const { canvas, ctx } = made;
  const rand = seeded(1337);
  ctx.fillStyle = '#2e3135';
  ctx.fillRect(0, 0, 1024, 1024);

  // Broad, low-contrast tonal patches so the surface does not look uniform.
  for (let i = 0; i < 90; i++) {
    const x = rand() * 1024;
    const y = rand() * 1024;
    const r = 90 + rand() * 190;
    const light = rand() > 0.5;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, light ? 'rgba(108,112,118,0.10)' : 'rgba(10,11,13,0.13)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Aggregate: fine light and dark stone chips.
  for (let i = 0; i < 34000; i++) {
    const x = rand() * 1024;
    const y = rand() * 1024;
    const size = 0.8 + rand() * 2.1;
    const light = rand();
    ctx.fillStyle =
      light > 0.58
        ? `rgba(132,136,142,${0.08 + rand() * 0.2})`
        : `rgba(9,10,12,${0.14 + rand() * 0.28})`;
    ctx.fillRect(x, y, size, size);
  }

  // Tyre tracks down each of the three lanes (lanes span u = 1.5/13.8 .. 12.3/13.8).
  const laneCentres = [0.239, 0.5, 0.761];
  for (const centre of laneCentres) {
    for (const offset of [-0.055, 0.055]) {
      const x = (centre + offset) * 1024;
      const gradient = ctx.createLinearGradient(x - 34, 0, x + 34, 0);
      gradient.addColorStop(0, 'rgba(9,10,12,0)');
      gradient.addColorStop(0.5, 'rgba(9,10,12,0.32)');
      gradient.addColorStop(1, 'rgba(9,10,12,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x - 34, 0, 68, 1024);
    }
    // Slightly lighter, drier strip along the lane centre.
    const x = centre * 1024;
    const gradient = ctx.createLinearGradient(x - 42, 0, x + 42, 0);
    gradient.addColorStop(0, 'rgba(116,118,120,0)');
    gradient.addColorStop(0.5, 'rgba(116,118,120,0.10)');
    gradient.addColorStop(1, 'rgba(116,118,120,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - 42, 0, 84, 1024);
  }

  // Shoulder edges: dust and lighter grit outside the painted lanes.
  for (const [start, width] of [
    [0, 70],
    [954, 70],
  ] as const) {
    const gradient = ctx.createLinearGradient(
      start === 0 ? 0 : 1024,
      0,
      start === 0 ? width : 1024 - width,
      0,
    );
    gradient.addColorStop(0, 'rgba(120,110,92,0.30)');
    gradient.addColorStop(1, 'rgba(120,110,92,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(start, 0, width, 1024);
  }

  // A darker sealed repair patch.
  ctx.fillStyle = 'rgba(16, 18, 21, 0.30)';
  ctx.beginPath();
  ctx.moveTo(612, 524);
  ctx.lineTo(836, 512);
  ctx.lineTo(850, 640);
  ctx.lineTo(630, 656);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 11, 13, 0.65)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Tar seams: transverse joints and one longitudinal seam.
  ctx.strokeStyle = 'rgba(14, 15, 18, 0.62)';
  ctx.lineWidth = 4;
  for (const y of [128, 384, 652, 896]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(260, y + 7, 520, y - 7, 780, y + 3);
    ctx.bezierCurveTo(880, y + 6, 960, y + 1, 1024, y + 3);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(16, 17, 20, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(512, 0);
  ctx.bezierCurveTo(506, 300, 520, 640, 512, 1024);
  ctx.stroke();

  // Hairline cracks.
  ctx.strokeStyle = 'rgba(12, 13, 15, 0.55)';
  for (let c = 0; c < 9; c++) {
    let x = 90 + rand() * 840;
    let y = rand() * 1024;
    ctx.lineWidth = 1 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 9; s++) {
      x += (rand() - 0.5) * 36;
      y += 16 + rand() * 28;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return toTexture(canvas, { repeat: true });
}

/** Roughness companion for the asphalt (lighter = rougher, slightly polished tracks). */
export function createAsphaltRoughnessMap(): THREE.CanvasTexture | null {
  const made = makeCanvas(512);
  if (!made) return null;
  const { canvas, ctx } = made;
  const rand = seeded(4242);
  ctx.fillStyle = '#e0e0e0';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 7000; i++) {
    const v = Math.floor(176 + rand() * 76);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * 512, rand() * 512, 1 + rand() * 2.4, 1 + rand() * 2.4);
  }
  for (const centre of [0.239, 0.5, 0.761]) {
    for (const offset of [-0.055, 0.055]) {
      const x = (centre + offset) * 512;
      const gradient = ctx.createLinearGradient(x - 17, 0, x + 17, 0);
      gradient.addColorStop(0, 'rgba(150,150,150,0)');
      gradient.addColorStop(0.5, 'rgba(150,150,150,0.55)');
      gradient.addColorStop(1, 'rgba(150,150,150,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(x - 17, 0, 34, 512);
    }
  }
  return toTexture(canvas, { srgb: false, repeat: true });
}

/** Subtle aggregate normal map computed from tileable value noise. */
export function createAsphaltNormalMap(): THREE.CanvasTexture | null {
  const made = makeCanvas(512);
  if (!made) return null;
  const { canvas, ctx } = made;
  const image = ctx.createImageData(512, 512);
  const heightAt = (x: number, y: number): number => {
    const fine = valueNoise(x / 3.2, y / 3.2, 160, 11);
    const coarse = valueNoise(x / 12, y / 12, 42, 29);
    return fine * 0.62 + coarse * 0.38;
  };
  const strength = 2.6;
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const dx = heightAt(x + 1, y) - heightAt(x - 1, y);
      const dy = heightAt(x, y + 1) - heightAt(x, y - 1);
      const nx = -dx * strength;
      const ny = dy * strength;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const index = (y * 512 + x) * 4;
      image.data[index] = Math.round((nx / len * 0.5 + 0.5) * 255);
      image.data[index + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
      image.data[index + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
      image.data[index + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return toTexture(canvas, { srgb: false, repeat: true });
}

/** Dry grass, dirt and gravel ground with mottled patches and scattered stones. */
export function createGroundMap(): THREE.CanvasTexture | null {
  const made = makeCanvas(512);
  if (!made) return null;
  const { canvas, ctx } = made;
  const rand = seeded(991);
  ctx.fillStyle = '#676343';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 14 + rand() * 54;
    const green = rand() > 0.45;
    ctx.fillStyle = green ? 'rgba(78,92,54,0.20)' : 'rgba(138,120,86,0.18)';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.6, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Dry grass strokes.
  for (let i = 0; i < 5200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const len = 2 + rand() * 5;
    ctx.strokeStyle = rand() > 0.4 ? 'rgba(104,112,66,0.35)' : 'rgba(134,120,82,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 3, y - len);
    ctx.stroke();
  }
  for (let i = 0; i < 260; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = `rgba(70,66,56,${0.25 + rand() * 0.35})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.4 + rand() * 2, 1 + rand() * 1.4, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  return toTexture(canvas, { repeat: true });
}

type FacadeStyle =
  | 'glassBlue'
  | 'glassTeal'
  | 'concrete'
  | 'brick'
  | 'whitePanel'
  | 'steel'
  | 'roof'
  | 'plain'
  | 'darkGlass'
  | 'industrial'
  | 'storefront'
  | 'awning'
  | 'gravelRoof'
  | 'metalPanel'
  | 'ribbedConcrete'
  | 'darkBrick';

const FACADE_STYLES: readonly FacadeStyle[] = [
  'glassBlue',
  'glassTeal',
  'concrete',
  'brick',
  'whitePanel',
  'steel',
  'roof',
  'plain',
  'darkGlass',
  'industrial',
  'storefront',
  'awning',
  'gravelRoof',
  'metalPanel',
  'ribbedConcrete',
  'darkBrick',
];

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function bayWindowRect(bayX: number, bayY: number, style: FacadeStyle): Rect {
  switch (style) {
    case 'glassBlue':
    case 'glassTeal':
      return { x: bayX + 10, y: bayY + 12, w: 108, h: 98 };
    case 'concrete':
      return { x: bayX + 20, y: bayY + 18, w: 88, h: 88 };
    case 'brick':
      return { x: bayX + 16, y: bayY + 24, w: 42, h: 78 };
    case 'whitePanel':
      return { x: bayX + 8, y: bayY + 34, w: 112, h: 66 };
    case 'steel':
    case 'darkGlass':
      return { x: bayX + 12, y: bayY + 12, w: 104, h: 100 };
    case 'industrial':
    case 'ribbedConcrete':
      return { x: bayX + 8, y: bayY + 42, w: 112, h: 54 };
    case 'storefront':
      return { x: bayX + 10, y: bayY + 32, w: 108, h: 84 };
    case 'awning':
      return { x: bayX + 10, y: bayY + 38, w: 108, h: 76 };
    case 'darkBrick':
      return { x: bayX + 18, y: bayY + 22, w: 40, h: 80 };
    default:
      return { x: bayX, y: bayY, w: 0, h: 0 };
  }
}

function drawFacadeBay(
  ctx: CanvasRenderingContext2D,
  emissive: CanvasRenderingContext2D,
  bayX: number,
  bayY: number,
  style: FacadeStyle,
  rand: () => number,
  lit: number,
): void {
  const wallColours: Record<FacadeStyle, string> = {
    glassBlue: '#566a83',
    glassTeal: '#3d5a63',
    concrete: '#aba69c',
    brick: '#966950',
    whitePanel: '#d3d1cb',
    steel: '#444a53',
    roof: '#716f69',
    plain: '#9c9b97',
    darkGlass: '#39434f',
    industrial: '#8f8b83',
    storefront: '#585d65',
    awning: '#b3ab9e',
    gravelRoof: '#6b6963',
    metalPanel: '#5c626a',
    ribbedConcrete: '#99958d',
    darkBrick: '#6d4b3c',
  };
  ctx.fillStyle = wallColours[style];
  ctx.fillRect(bayX, bayY, 128, 128);

  if (style === 'roof' || style === 'plain' || style === 'gravelRoof') {
    for (let i = 0; i < 34; i++) {
      const v = rand() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${v},${v},${v},${0.04 + rand() * 0.06})`;
      ctx.fillRect(bayX + rand() * 128, bayY + rand() * 128, 1 + rand() * 3, 1 + rand() * 3);
    }
    if (style === 'plain') {
      ctx.fillStyle = 'rgba(50,50,50,0.10)';
      ctx.fillRect(bayX, bayY + 62, 128, 2);
      ctx.fillRect(bayX + 64, bayY, 2, 128);
    }
    return;
  }

  // Material-specific wall detail.
  if (style === 'storefront' || style === 'awning') {
    // Shop sign band above the large ground-floor window.
    const bandColour = style === 'awning' ? '#2f5d50' : '#263e5c';
    ctx.fillStyle = bandColour;
    ctx.fillRect(bayX, bayY, 128, 22);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(bayX + 14, bayY + 8, 70, 5);
    ctx.fillRect(bayX + 92, bayY + 8, 22, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(bayX, bayY + 22, 128, 4);
    ctx.fillStyle = 'rgba(18,20,24,0.35)';
    ctx.fillRect(bayX, bayY + 118, 128, 10);
  } else if (style === 'brick' || style === 'darkBrick') {
    if (style === 'darkBrick') {
      ctx.fillStyle = 'rgba(30,18,14,0.35)';
      ctx.fillRect(bayX, bayY, 128, 128);
    }
    ctx.strokeStyle = 'rgba(70,42,30,0.35)';
    ctx.lineWidth = 1;
    for (let y = bayY + 6; y < bayY + 128; y += 8) {
      ctx.beginPath();
      ctx.moveTo(bayX, y);
      ctx.lineTo(bayX + 128, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(210,170,140,0.18)';
    for (let row = 0; row < 16; row++) {
      for (let x = bayX + (row % 2) * 8; x < bayX + 128; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, bayY + row * 8);
        ctx.lineTo(x, bayY + row * 8 + 8);
        ctx.stroke();
      }
    }
  } else if (style === 'concrete') {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bayX + 4, bayY + 4, 120, 2);
    ctx.fillStyle = 'rgba(60,58,54,0.22)';
    ctx.fillRect(bayX, bayY + 120, 128, 8);
    ctx.fillRect(bayX + 60, bayY, 8, 128);
  } else if (style === 'whitePanel') {
    ctx.fillStyle = 'rgba(80,82,86,0.2)';
    ctx.fillRect(bayX, bayY + 26, 128, 2);
    ctx.fillRect(bayX, bayY + 108, 128, 2);
    ctx.fillRect(bayX, bayY + 18, 2, 100);
  } else if (style === 'steel') {
    ctx.fillStyle = 'rgba(20,22,26,0.35)';
    for (let x = bayX; x < bayX + 128; x += 32) ctx.fillRect(x, bayY, 3, 128);
    ctx.fillRect(bayX, bayY + 118, 128, 4);
  } else if (style === 'industrial' || style === 'ribbedConcrete' || style === 'metalPanel') {
    ctx.fillStyle = 'rgba(30,32,36,0.28)';
    for (let x = bayX; x < bayX + 128; x += 16) ctx.fillRect(x, bayY, 2, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let x = bayX + 8; x < bayX + 128; x += 16) ctx.fillRect(x, bayY, 1, 128);
    ctx.fillStyle = 'rgba(24,26,30,0.3)';
    ctx.fillRect(bayX, bayY + 118, 128, 5);
  } else {
    // Curtain wall slab edge at the bottom of each floor.
    ctx.fillStyle = style === 'glassBlue' ? '#7d8794' : '#5a6a70';
    ctx.fillRect(bayX, bayY + 116, 128, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bayX, bayY + 116, 128, 2);
  }

  // Windows (brick styles have two narrow windows per bay).
  const windows: Rect[] =
    style === 'brick' || style === 'darkBrick'
      ? [
          bayWindowRect(bayX, bayY, style),
          bayWindowRect(bayX + 70, bayY, style),
        ]
      : [bayWindowRect(bayX, bayY, style)];
  windows.forEach((rect, index) => {
    // Frame.
    ctx.fillStyle = style === 'brick' ? '#4d3226' : '#262c34';
    ctx.fillRect(rect.x - 4, rect.y - 4, rect.w + 8, rect.h + 8);
    // Glass gradient.
    const glass = ctx.createLinearGradient(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
    if (style === 'glassBlue') {
      glass.addColorStop(0, '#3c5f8a');
      glass.addColorStop(0.55, '#5a83b0');
      glass.addColorStop(1, '#2b4566');
    } else if (style === 'glassTeal') {
      glass.addColorStop(0, '#27505c');
      glass.addColorStop(0.5, '#3f7480');
      glass.addColorStop(1, '#1d3844');
    } else if (style === 'steel') {
      glass.addColorStop(0, '#35505c');
      glass.addColorStop(0.5, '#57757f');
      glass.addColorStop(1, '#243841');
    } else if (style === 'darkGlass') {
      glass.addColorStop(0, '#1d2b3a');
      glass.addColorStop(0.5, '#2f4a60');
      glass.addColorStop(1, '#111b27');
    } else if (style === 'storefront' || style === 'awning') {
      glass.addColorStop(0, '#2c3f4c');
      glass.addColorStop(0.45, '#5b7782');
      glass.addColorStop(1, '#1c2a32');
    } else {
      glass.addColorStop(0, '#33465a');
      glass.addColorStop(0.5, '#4a6076');
      glass.addColorStop(1, '#263444');
    }
    ctx.fillStyle = glass;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    // Reflection strip.
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(rect.x + rect.w * 0.12, rect.y);
    ctx.lineTo(rect.x + rect.w * 0.42, rect.y);
    ctx.lineTo(rect.x + rect.w * 0.2, rect.y + rect.h);
    ctx.lineTo(rect.x, rect.y + rect.h);
    ctx.closePath();
    ctx.fill();
    // Sill.
    ctx.fillStyle = style === 'brick' ? '#c2b4a4' : '#b8b7b2';
    ctx.fillRect(rect.x - 6, rect.y + rect.h + 3, rect.w + 12, 4);
    // Mullions.
    ctx.fillStyle = 'rgba(20,24,30,0.75)';
    if (rect.w > 70) ctx.fillRect(rect.x + rect.w / 2 - 1.5, rect.y, 3, rect.h);
    ctx.fillRect(rect.x, rect.y + rect.h / 2 - 1.5, rect.w, 3);

    // Emissive companion: lit windows and blinds.
    if (emissive) {
      const isLit = hash2(Math.round(rect.x), Math.round(rect.y), index + 5) < lit;
      if (isLit) {
        const warm = hash2(Math.round(rect.x), Math.round(rect.y), 31) > 0.35;
        emissive.fillStyle = warm ? 'rgba(255,214,150,0.92)' : 'rgba(214,230,255,0.86)';
        emissive.fillRect(rect.x, rect.y, rect.w, rect.h);
        // A darker blind over the top half on some windows.
        if (hash2(Math.round(rect.x), Math.round(rect.y), 47) > 0.55) {
          emissive.fillStyle = 'rgba(20,22,28,0.72)';
          emissive.fillRect(rect.x, rect.y, rect.w, rect.h * 0.45);
        }
        // Furniture / ceiling light stripes.
        emissive.fillStyle = 'rgba(255,255,255,0.24)';
        emissive.fillRect(rect.x + 4, rect.y + rect.h * 0.62, rect.w - 8, 3);
      }
    }
    // Striped fabric awning above the shop window.
    if (style === 'awning' && index === 0) {
      for (let stripe = 0; stripe < 8; stripe++) {
        ctx.fillStyle = stripe % 2 === 0 ? '#c34a3a' : '#efe6d6';
        ctx.fillRect(rect.x - 4 + stripe * ((rect.w + 8) / 8), rect.y - 12, (rect.w + 8) / 8, 14);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(rect.x - 4, rect.y + 1, rect.w + 8, 3);
    }
  });
}

/** Facade atlas (4x4 tiles of 2x2 window bays) plus an emissive night-window map. */
export function createFacadeTextures(): {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
} | null {
  const made = makeCanvas(1024, 1024);
  if (!made) return null;
  const { canvas, ctx } = made;
  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = 1024;
  emissiveCanvas.height = 1024;
  const emissive = emissiveCanvas.getContext('2d');
  if (!emissive) return null;
  emissive.fillStyle = '#000000';
  emissive.fillRect(0, 0, 1024, 1024);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 1024, 1024);
  const rand = seeded(707);
  for (let tile = 0; tile < FACADE_STYLES.length; tile++) {
    const style = FACADE_STYLES[tile];
    const col = tile % 4;
    const row = Math.floor(tile / 4);
    const tileX = col * 256;
    const tileY = row * 256;
    for (let by = 0; by < 2; by++) {
      for (let bx = 0; bx < 2; bx++) {
        const bayX = tileX + bx * 128;
        const bayY = tileY + by * 128;
        const lit = 0.34 + hash2(tile, bx + by * 2, 13) * 0.3;
        drawFacadeBay(ctx, emissive, bayX, bayY, style, rand, lit);
      }
    }
  }
  // Darken tile edges to hide seams at bay joints.
  ctx.strokeStyle = 'rgba(18,20,24,0.28)';
  ctx.lineWidth = 2;
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      ctx.strokeRect(col * 256 + 1, row * 256 + 1, 254, 254);
    }
  }
  return {
    map: toTexture(canvas, { anisotropy: 4 }),
    emissive: toTexture(emissiveCanvas, { anisotropy: 4 }),
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * 0.55, y - size * 0.25);
  ctx.lineTo(x + size * 0.2, y - size * 0.25);
  ctx.lineTo(x + size * 0.2, y + size);
  ctx.lineTo(x - size * 0.2, y + size);
  ctx.lineTo(x - size * 0.2, y - size * 0.25);
  ctx.lineTo(x - size * 0.55, y - size * 0.25);
  ctx.closePath();
  ctx.fill();
}

/**
 * Sign atlas: top half is a green overhead direction sign, bottom half is a blue
 * auxiliary sign. Plain canvas text, original wording, no real places.
 */
export function createSignTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(512, 256);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.clearRect(0, 0, 512, 256);

  // Green direction sign (top half).
  ctx.fillStyle = '#1b6449';
  ctx.fillRect(0, 0, 512, 128);
  const green = ctx.createLinearGradient(0, 0, 0, 128);
  green.addColorStop(0, 'rgba(255,255,255,0.10)');
  green.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = green;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#f2f5f0';
  ctx.lineWidth = 5;
  roundRect(ctx, 7, 7, 498, 114, 12);
  ctx.stroke();
  ctx.fillStyle = '#f4f7f2';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = 'bold 46px Arial, Helvetica, sans-serif';
  ctx.fillText('PURSUIT CITY', 34, 48);
  ctx.font = 'bold 24px Arial, Helvetica, sans-serif';
  ctx.fillText('EXIT 12  ·  2 km', 36, 95);
  drawArrow(ctx, 438, 62, 34, '#f4f7f2');
  ctx.fillStyle = '#f4f7f2';
  ctx.font = 'bold 22px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 438, 20);

  // Blue auxiliary sign (bottom half).
  ctx.fillStyle = '#1c4c8c';
  ctx.fillRect(0, 128, 512, 128);
  const blue = ctx.createLinearGradient(0, 128, 0, 256);
  blue.addColorStop(0, 'rgba(255,255,255,0.10)');
  blue.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = blue;
  ctx.fillRect(0, 128, 512, 128);
  ctx.strokeStyle = '#f2f5f0';
  ctx.lineWidth = 5;
  roundRect(ctx, 7, 135, 498, 114, 12);
  ctx.stroke();
  ctx.fillStyle = '#f4f7f2';
  ctx.textAlign = 'left';
  ctx.font = 'bold 44px Arial, Helvetica, sans-serif';
  ctx.fillText('RIVERSIDE', 34, 176);
  ctx.font = 'bold 24px Arial, Helvetica, sans-serif';
  ctx.fillText('NEXT RIGHT', 36, 222);
  drawArrow(ctx, 442, 190, 30, '#f4f7f2');
  return toTexture(canvas, { anisotropy: 4 });
}

/**
 * Billboard atlas: two original fictional ads (top half A, bottom half B), each drawn in
 * the 2.3:1 landscape aspect of the roadside boards.
 */
export function createBillboardTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(512, 448);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.clearRect(0, 0, 512, 448);

  // Ad A: Turbo Cola (warm orange).
  const a = ctx.createLinearGradient(0, 0, 512, 224);
  a.addColorStop(0, '#c8451f');
  a.addColorStop(0.55, '#e8792c');
  a.addColorStop(1, '#f4b24a');
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 512, 224);
  ctx.fillStyle = 'rgba(40, 16, 8, 0.22)';
  ctx.beginPath();
  ctx.arc(408, 112, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f7e9c8';
  ctx.beginPath();
  ctx.ellipse(408, 122, 34, 80, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b72e1e';
  ctx.fillRect(377, 88, 62, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillRect(389, 60, 7, 70);
  ctx.fillStyle = '#1b1410';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic bold 66px Arial, Helvetica, sans-serif';
  ctx.fillText('TURBO', 28, 76);
  ctx.fillStyle = '#fff6e6';
  ctx.fillText('COLA', 28, 142);
  ctx.font = 'bold 21px Arial, Helvetica, sans-serif';
  ctx.fillStyle = '#2b1a10';
  ctx.fillText('ICE COLD SPEED', 32, 192);
  ctx.fillStyle = '#fff6e6';
  ctx.fillRect(0, 214, 512, 10);

  // Ad B: Sunset FM (deep blue with cyan accents).
  const b = ctx.createLinearGradient(0, 224, 512, 448);
  b.addColorStop(0, '#0c1e3e');
  b.addColorStop(0.6, '#143f6d');
  b.addColorStop(1, '#1d6c8f');
  ctx.fillStyle = b;
  ctx.fillRect(0, 224, 512, 224);
  ctx.fillStyle = 'rgba(76, 201, 255, 0.22)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(330 + i * 46, 448);
    ctx.lineTo(372 + i * 46, 448);
    ctx.lineTo(492 + i * 46, 224);
    ctx.lineTo(450 + i * 46, 224);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#ffb020';
  ctx.beginPath();
  ctx.arc(90, 336, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0c1e3e';
  for (let i = 0; i < 4; i++) ctx.fillRect(32, 306 + i * 16, 116, 5 + i * 2);
  ctx.fillStyle = '#4cc9ff';
  ctx.beginPath();
  ctx.arc(90, 336, 60, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#4cc9ff';
  ctx.stroke();
  ctx.fillStyle = '#f4f8ff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic bold 62px Arial, Helvetica, sans-serif';
  ctx.fillText('SUNSET FM', 168, 300);
  ctx.fillStyle = '#ffb020';
  ctx.font = 'bold 44px Arial, Helvetica, sans-serif';
  ctx.fillText('98.6', 170, 362);
  ctx.fillStyle = '#bfe8ff';
  ctx.font = 'bold 20px Arial, Helvetica, sans-serif';
  ctx.fillText('NON-STOP DRIVE', 286, 368);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(168, 400, 300, 3);
  return toTexture(canvas, { anisotropy: 4 });
}

interface FoliagePalette {
  dark: string[];
  mid: string[];
  light: string[];
}

function pick(rand: () => number, list: string[]): string {
  return list[Math.floor(rand() * list.length) % list.length];
}

/** Many small leaf ellipses inside a lobe; darker at the bottom, lighter at the top-left. */
function drawLeafLobe(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  count: number,
  rand: () => number,
  palette: FoliagePalette,
  leafMin: number,
  leafMax: number,
): void {
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = Math.sqrt(rand());
    const x = cx + Math.cos(angle) * rx * radius;
    const y = cy + Math.sin(angle) * ry * radius;
    // Light comes from the upper left, so leaves there are lighter.
    const shade = (1 - (y - (cy - ry)) / (ry * 2)) * 0.55 + (1 - (x - (cx - rx)) / (rx * 2)) * 0.3 + (rand() - 0.5) * 0.35;
    const colour = shade > 0.78 ? pick(rand, palette.light) : shade > 0.45 ? pick(rand, palette.mid) : pick(rand, palette.dark);
    const lw = leafMin + rand() * (leafMax - leafMin);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.ellipse(x, y, lw, lw * (0.45 + rand() * 0.35), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** One drooping conifer bough with needles on both sides of a twig. */
function drawBough(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  droop: number,
  side: 1 | -1,
  rand: () => number,
  palette: FoliagePalette,
): void {
  const ex = x + side * length;
  const ey = y + droop;
  // Twig.
  ctx.strokeStyle = 'rgba(52,42,30,0.85)';
  ctx.lineWidth = Math.max(1.4, length * 0.028);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + side * length * 0.5, y - 2, ex, ey);
  ctx.stroke();
  const needles = Math.round(length * 0.42);
  for (let i = 0; i < needles; i++) {
    const t = (i + rand() * 0.7) / needles;
    const bx = x + side * length * t;
    const by = y + droop * t * t;
    const shade = rand();
    ctx.strokeStyle = shade > 0.72 ? pick(rand, palette.light) : shade > 0.35 ? pick(rand, palette.mid) : pick(rand, palette.dark);
    ctx.lineWidth = 1.5 + rand() * 1.3;
    const needleLen = (9 + rand() * 12) * (1 - t * 0.35);
    for (const s of [-1, 1] as const) {
      const a = Math.PI * 0.5 + side * 0.35 + s * (0.75 + rand() * 0.45);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a) * needleLen * 0.75, by + Math.sin(a) * needleLen * 0.65);
      ctx.stroke();
    }
  }
}

/**
 * Foliage atlas (2x2 cells, 256 px each) with transparent background for alpha-tested
 * cross-plane trees and bushes:
 *   cell (0,0) conifer crown, cell (1,0) broadleaf canopy, cell (0,1) roadside bush.
 * Needles and leaves are drawn as many small strokes so the silhouettes stay ragged
 * instead of reading as cones or balls.
 */
export function createFoliageAtlas(): THREE.CanvasTexture | null {
  const made = makeCanvas(512);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.clearRect(0, 0, 512, 512);
  const rand = seeded(20261);

  const pinePalette: FoliagePalette = {
    dark: ['#1c2d1c', '#22331f', '#1a2a1d', '#263823'],
    mid: ['#2c4429', '#34502e', '#3a5632', '#2f472b'],
    light: ['#47633a', '#53703f', '#4c6a3c', '#5a7643'],
  };
  const leafPalette: FoliagePalette = {
    dark: ['#1e2f1c', '#243621', '#2a3b22', '#1b2c1e'],
    mid: ['#34492a', '#3d5530', '#476036', '#3a512e'],
    light: ['#587440', '#668446', '#6f8c4a', '#5d7a42'],
  };
  const bushPalette: FoliagePalette = {
    dark: ['#28361f', '#2f3d22', '#334325', '#253420'],
    mid: ['#44522c', '#4d5c33', '#576638', '#485830'],
    light: ['#6d7a44', '#7d874d', '#8a8a52', '#727e47'],
  };

  // Cell (0,0): conifer crown, widest near the bottom, tapering to a leader tip.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 256, 256);
  ctx.clip();
  const levels = 22;
  for (let i = 0; i < levels; i++) {
    const t = i / (levels - 1);
    const y = 250 - t * 232;
    const span = (1 - t) ** 0.85 * 104 * (0.72 + rand() * 0.42) + 10;
    if (rand() < 0.12) continue; // gap so the crown is not a solid triangle
    drawBough(ctx, 128, y, span, 8 + rand() * 18, 1, rand, pinePalette);
    drawBough(ctx, 128, y, span * (0.82 + rand() * 0.24), 8 + rand() * 20, -1, rand, pinePalette);
    if (rand() < 0.4) drawBough(ctx, 128, y + 3, span * 0.55, 12 + rand() * 14, rand() < 0.5 ? 1 : -1, rand, pinePalette);
  }
  ctx.strokeStyle = '#3c2e20';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 256);
  ctx.lineTo(128, 20);
  ctx.stroke();
  for (let i = 0; i < 90; i++) {
    const y = 18 + rand() * 40;
    ctx.strokeStyle = pick(rand, pinePalette.mid);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(128 + (rand() - 0.5) * 20, y - 8 - rand() * 8);
    ctx.stroke();
  }
  ctx.restore();

  // Cell (1,0): broadleaf canopy made from overlapping leaf lobes and visible limbs.
  ctx.save();
  ctx.beginPath();
  ctx.rect(256, 0, 256, 256);
  ctx.clip();
  ctx.strokeStyle = '#3a2c20';
  ctx.lineCap = 'round';
  for (const [tx, ty, width] of [[70, 120, 7], [186, 118, 7], [120, 86, 5], [154, 84, 5]] as const) {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(384, 252);
    ctx.quadraticCurveTo(368, 190, 256 + tx, ty);
    ctx.stroke();
  }
  const lobes: Array<[number, number, number, number]> = [
    [384, 122, 96, 84],
    [306, 138, 68, 62],
    [462, 132, 66, 60],
    [340, 72, 68, 52],
    [430, 72, 64, 50],
    [388, 162, 64, 46],
  ];
  for (const [cx, cy, rx, ry] of lobes) drawLeafLobe(ctx, cx, cy, rx * 0.92, ry * 0.92, 240, rand, leafPalette, 4, 8.5);
  ctx.restore();

  // Cell (0,1): low roadside bush with a ragged top and dry grass at the base.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 256, 256, 256);
  ctx.clip();
  for (const [cx, cy, rx, ry] of [[128, 426, 96, 54], [78, 448, 62, 42], [184, 448, 58, 40], [104, 396, 56, 40], [160, 400, 52, 38]] as const) {
    drawLeafLobe(ctx, cx, cy, rx * 0.94, ry * 0.94, 200, rand, bushPalette, 3.5, 7.5);
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = 22 + rand() * 212;
    const h = 18 + rand() * 34;
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(150,140,86,0.9)' : 'rgba(108,116,64,0.9)';
    ctx.lineWidth = 1.6 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 502);
    ctx.quadraticCurveTo(x + (rand() - 0.5) * 14, 502 - h * 0.6, x + (rand() - 0.5) * 26, 502 - h);
    ctx.stroke();
  }
  ctx.restore();

  return toTexture(canvas, { anisotropy: 4 });
}
