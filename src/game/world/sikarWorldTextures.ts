import * as THREE from 'three';

/**
 * Canvas textures for the Sikar open world: one signboard atlas with readable English
 * text landmarks and shop names, plus a clock face. All artwork is original procedural
 * work built in code. No third-party logos or brand artwork are reproduced; institute
 * and restaurant names appear as plain text signs only.
 */

export const SIGN_ATLAS_COLS = 4;
export const SIGN_ATLAS_ROWS = 16;

export interface SignAtlasEntry {
  label: string;
  background: string;
  foreground: string;
  border?: string;
}

const LANDMARK_SIGNS: SignAtlasEntry[] = [
  { label: 'GHANTA GHAR', background: '#5b2d1c', foreground: '#ffe6ae', border: '#e0ad5c' },
  { label: 'SIKAR RAILWAY STATION', background: '#f2d36b', foreground: '#1b1b1b', border: '#3a2c0d' },
  { label: 'MILAN RESTAURANT', background: '#1f6f4a', foreground: '#fff4c2', border: '#f3c64a' },
  { label: 'DISTRICT COURT', background: '#e7e1d2', foreground: '#25324a', border: '#25324a' },
  { label: 'SIKAR BUS STAND', background: '#2b4f86', foreground: '#ffffff', border: '#a9c4e8' },
  { label: 'ALLEN', background: '#15448c', foreground: '#ffffff', border: '#f08a1c' },
  { label: 'GCI', background: '#f2f2f2', foreground: '#b31b2c', border: '#1c3f7a' },
  { label: 'MATRIX', background: '#17243d', foreground: '#ffd24a', border: '#ffd24a' },
  { label: 'SANJAY RESTAURANT', background: '#b3261e', foreground: '#fff6d8', border: '#f2c14e' },
  { label: 'JAWAHAR JI PANDYA', background: '#7a3b12', foreground: '#ffe9b0', border: '#f0b24a' },
  { label: 'HARSHNATH TEMPLE', background: '#e8dcc0', foreground: '#5c2c12', border: '#8a5a2b' },
  { label: 'JEEN MATA TEMPLE', background: '#c0392b', foreground: '#fff3c4', border: '#f5c542' },
];

const ROAD_SIGNS: SignAtlasEntry[] = [
  { label: 'PIPRALI ROAD', background: '#14532d', foreground: '#ffffff', border: '#ffffff' },
  { label: 'NAWALGARH ROAD', background: '#14532d', foreground: '#ffffff', border: '#ffffff' },
  { label: 'STATION ROAD', background: '#14532d', foreground: '#ffffff', border: '#ffffff' },
  { label: 'FATEHPUR ROAD', background: '#14532d', foreground: '#ffffff', border: '#ffffff' },
  { label: 'JAIPUR ROAD  NH-52', background: '#14532d', foreground: '#ffffff', border: '#ffffff' },
  { label: 'HARSH PARVAT', background: '#14532d', foreground: '#ffffff', border: '#ffffff' },
  { label: 'JEEN MATA', background: '#14532d', foreground: '#ffffff', border: '#ffffff' },
  { label: 'SIKAR CITY', background: '#14532d', foreground: '#ffffff', border: '#ffffff' },
  { label: 'WELCOME TO SIKAR', background: '#b8860b', foreground: '#ffffff', border: '#fff3c4' },
  { label: 'PIPRALI ROAD FLYOVER', background: '#1d4ed8', foreground: '#ffffff', border: '#ffffff' },
  { label: 'FATEHPUR ROAD FLYOVER', background: '#1d4ed8', foreground: '#ffffff', border: '#ffffff' },
  { label: 'SUBHASH CHOWK', background: '#8a4b1e', foreground: '#ffeec2', border: '#e6b45a' },
];

const SHOP_SIGNS: SignAtlasEntry[] = [
  { label: 'KIRANA STORE', background: '#f4e2a1', foreground: '#7f1d1d', border: '#b45309' },
  { label: 'SHARMA TEA STALL', background: '#7c2d12', foreground: '#fff3c4', border: '#f59e0b' },
  { label: 'MISHTHAN BHANDAR', background: '#fef3c7', foreground: '#9a3412', border: '#ea580c' },
  { label: 'GUPTA PHOTOCOPY', background: '#1e3a8a', foreground: '#fde68a', border: '#93c5fd' },
  { label: 'BALAJI MEDICAL', background: '#dcfce7', foreground: '#14532d', border: '#16a34a' },
  { label: 'STUDENT MESS', background: '#f97316', foreground: '#1f2937', border: '#fff7ed' },
  { label: 'BOYS HOSTEL', background: '#0e7490', foreground: '#ecfeff', border: '#67e8f9' },
  { label: 'GIRLS HOSTEL', background: '#be185d', foreground: '#fff1f2', border: '#f9a8d4' },
  { label: 'PANI PURI', background: '#facc15', foreground: '#7c2d12', border: '#b45309' },
  { label: 'MOMOS & CHOWMEIN', background: '#b91c1c', foreground: '#fff7ed', border: '#fde68a' },
  { label: 'CHAI & SNACKS', background: '#92400e', foreground: '#fef3c7', border: '#fbbf24' },
  { label: 'VEGETABLE MARKET', background: '#166534', foreground: '#fef9c3', border: '#86efac' },
  { label: 'AUTO STAND', background: '#f59e0b', foreground: '#1c1917', border: '#1c1917' },
  { label: 'BUS STOP', background: '#0369a1', foreground: '#ffffff', border: '#bae6fd' },
  { label: 'RAJASTHAN DHABA', background: '#7f1d1d', foreground: '#fde68a', border: '#f59e0b' },
  { label: 'ROAD WORK', background: '#f59e0b', foreground: '#111827', border: '#111827' },
  { label: 'DIVERSION', background: '#dc2626', foreground: '#ffffff', border: '#ffffff' },
  { label: 'PETROL PUMP', background: '#065f46', foreground: '#ffffff', border: '#a7f3d0' },
  { label: 'SANGAM HOTEL', background: '#4c1d95', foreground: '#fde68a', border: '#c4b5fd' },
  { label: 'JAIN SWEETS', background: '#fef9c3', foreground: '#b45309', border: '#d97706' },
  { label: 'LAXMI VEGETABLES', background: '#15803d', foreground: '#ffffff', border: '#bbf7d0' },
  { label: 'SHREE RAM STORES', background: '#fde68a', foreground: '#7f1d1d', border: '#b45309' },
  { label: 'HANUMAN TEA', background: '#78350f', foreground: '#fef3c7', border: '#f59e0b' },
  { label: 'BALAJI MOBILE', background: '#1d4ed8', foreground: '#ffffff', border: '#bfdbfe' },
  { label: 'STUDENT CAFE', background: '#0f766e', foreground: '#ccfbf1', border: '#5eead4' },
  { label: 'GOVT SCHOOL', background: '#e2e8f0', foreground: '#1e293b', border: '#334155' },
  { label: 'POST OFFICE', background: '#b91c1c', foreground: '#ffffff', border: '#fecaca' },
  { label: 'BANK', background: '#1e40af', foreground: '#fef08a', border: '#bfdbfe' },
  { label: 'AUTO REPAIR', background: '#374151', foreground: '#fde047', border: '#9ca3af' },
  { label: 'TIRE SHOP', background: '#111827', foreground: '#f97316', border: '#f97316' },
  { label: 'PARKING', background: '#1f2937', foreground: '#ffffff', border: '#93c5fd' },
  { label: 'GOVT COLLEGE', background: '#f1f5f9', foreground: '#7c2d12', border: '#0f766e' },
  { label: 'SHIV MANDIR', background: '#fef3c7', foreground: '#b91c1c', border: '#f59e0b' },
  { label: 'RAJASTHANI THALI', background: '#7c2d12', foreground: '#ffe4a1', border: '#f59e0b' },
];

export const SIGN_ENTRIES: readonly SignAtlasEntry[] = [
  ...LANDMARK_SIGNS,
  ...ROAD_SIGNS,
  ...SHOP_SIGNS,
];

const SIGN_INDEX = new Map<string, number>();
SIGN_ENTRIES.forEach((entry, index) => {
  if (!SIGN_INDEX.has(entry.label)) SIGN_INDEX.set(entry.label, index);
});

export function signIndex(label: string): number {
  return SIGN_INDEX.get(label) ?? -1;
}

export interface SignUv {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** UV rectangle of a sign panel inside the atlas; signs lay out left-to-right, top-down. */
export function signUv(labelOrIndex: string | number): SignUv {
  const index = typeof labelOrIndex === 'number' ? labelOrIndex : signIndex(labelOrIndex);
  const safe = index >= 0 ? index : 0;
  const col = safe % SIGN_ATLAS_COLS;
  const row = Math.floor(safe / SIGN_ATLAS_COLS);
  const padU = 0.006;
  const padV = 0.012;
  const u0 = col / SIGN_ATLAS_COLS + padU;
  const u1 = (col + 1) / SIGN_ATLAS_COLS - padU;
  // Canvas row 0 is at the top of the texture, which is v = 1 in WebGL.
  const v1 = 1 - row / SIGN_ATLAS_ROWS - padV;
  const v0 = 1 - (row + 1) / SIGN_ATLAS_ROWS + padV;
  return { u0, v0, u1, v1 };
}

function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, startPx: number): number {
  let size = startPx;
  while (size > 20) {
    ctx.font = `900 ${size}px Arial, Helvetica, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 3;
  }
  return size;
}

/** Builds the 2048x2048 signboard atlas. Returns null outside the browser. */
export function createSignAtlas(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#2b2b2b';
  ctx.fillRect(0, 0, size, size);
  const panelW = size / SIGN_ATLAS_COLS;
  const panelH = size / SIGN_ATLAS_ROWS;
  for (let i = 0; i < SIGN_ENTRIES.length && i < SIGN_ATLAS_COLS * SIGN_ATLAS_ROWS; i++) {
    const entry = SIGN_ENTRIES[i];
    const col = i % SIGN_ATLAS_COLS;
    const row = Math.floor(i / SIGN_ATLAS_COLS);
    const x = col * panelW;
    const y = row * panelH;
    ctx.fillStyle = entry.background;
    ctx.fillRect(x, y, panelW, panelH);
    const border = entry.border ?? entry.foreground;
    ctx.strokeStyle = border;
    ctx.lineWidth = 10;
    ctx.strokeRect(x + 9, y + 9, panelW - 18, panelH - 18);
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 24, y + 24, panelW - 48, panelH - 48);
    ctx.fillStyle = entry.foreground;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = fitFont(ctx, entry.label, panelW - 76, 64);
    ctx.font = `900 ${fontSize}px Arial, Helvetica, sans-serif`;
    ctx.fillText(entry.label, x + panelW / 2, y + panelH / 2 + 3, panelW - 70);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Analogue clock face for Ghanta Ghar, hands at ten past ten. */
export function createClockTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const c = size / 2;
  ctx.fillStyle = '#f6ecd2';
  ctx.beginPath();
  ctx.arc(c, c, c - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3b2414';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(c, c, c - 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#3b2414';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const inner = i % 3 === 0 ? 84 : 96;
    ctx.lineWidth = i % 3 === 0 ? 8 : 4;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * inner, c + Math.sin(a) * inner);
    ctx.lineTo(c + Math.cos(a) * 112, c + Math.sin(a) * 112);
    ctx.stroke();
  }
  // Minute hand (10 minutes) and hour hand (10 o'clock): 60 deg and 300 deg.
  const drawHand = (angleDeg: number, length: number, width: number): void => {
    const a = (angleDeg * Math.PI) / 180;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c, c);
    ctx.lineTo(c + Math.cos(a) * length, c + Math.sin(a) * length);
    ctx.stroke();
  };
  drawHand(-150, 82, 8);
  drawHand(30, 58, 11);
  ctx.fillStyle = '#3b2414';
  ctx.beginPath();
  ctx.arc(c, c, 10, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** Small wheel/road divider texture is not needed; materials use vertex colours. */
export function createCheckerTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#d6d6d6' : '#222222';
      ctx.fillRect(x * 8, y * 8, 8, 8);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}
