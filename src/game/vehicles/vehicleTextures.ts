import * as THREE from 'three';

function makeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  return { canvas, ctx };
}

function finishTexture(canvas: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  texture.anisotropy = 4;
  return texture;
}

/**
 * Cracked glass overlay: radial fracture lines plus a small impact star. The alpha
 * channel is the crack pattern, drawn with `transparent: true` over the windscreen.
 */
export function createCrackTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(256);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.clearRect(0, 0, 256, 256);
  const cx = 104;
  const cy = 136;

  ctx.strokeStyle = 'rgba(232, 240, 250, 0.92)';
  ctx.lineCap = 'round';
  const rays = 17;
  for (let i = 0; i < rays; i++) {
    const angle = (i / rays) * Math.PI * 2 + (i % 3) * 0.11;
    let x = cx;
    let y = cy;
    let length = 34 + ((i * 47) % 46);
    ctx.lineWidth = i % 4 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const steps = 5;
    for (let s = 0; s < steps; s++) {
      const a = angle + (((i * 13 + s * 29) % 17) - 8) * 0.035;
      x += Math.cos(a) * (length / steps);
      y += Math.sin(a) * (length / steps);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    length *= 0.9;
    void length;
  }
  // Concentric fracture rings near the impact point.
  ctx.lineWidth = 1.6;
  for (const radius of [16, 30, 48]) {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = radius * (0.9 + (((i * 7) % 5) - 2) * 0.05);
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
  // Small opaque centre chip.
  ctx.fillStyle = 'rgba(220, 232, 246, 0.85)';
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fill();

  return finishTexture(canvas);
}

/** Soft round smoke/dust puff for dent and scrape decals (alpha in the texture). */
export function createScuffTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(128);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.clearRect(0, 0, 128, 128);
  const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(10, 10, 12, 0.8)');
  gradient.addColorStop(0.45, 'rgba(14, 14, 16, 0.5)');
  gradient.addColorStop(1, 'rgba(16, 16, 18, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  // A few bright scratch strokes inside the scuff.
  ctx.strokeStyle = 'rgba(200, 205, 212, 0.55)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 7; i++) {
    const y = 36 + i * 8 + ((i * 5) % 3) * 3;
    const x = 22 + ((i * 11) % 14);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 46 + ((i * 17) % 24), y + ((i % 3) - 1) * 4);
    ctx.stroke();
  }
  return finishTexture(canvas);
}

/**
 * Transparent scratch overlay placed on strong dent centres. It has thin light and dark
 * scrapes and only a faint smudge, so the deformed body geometry stays the main read.
 */
export function createDentScratchTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(128);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.clearRect(0, 0, 128, 128);
  let seed = 9173;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const smudge = ctx.createRadialGradient(64, 64, 4, 64, 64, 46);
  smudge.addColorStop(0, 'rgba(24, 26, 30, 0.24)');
  smudge.addColorStop(1, 'rgba(24, 26, 30, 0)');
  ctx.fillStyle = smudge;
  ctx.fillRect(0, 0, 128, 128);
  ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const dark = i % 2 === 0;
    ctx.strokeStyle = dark
      ? `rgba(26, 28, 32, ${0.34 + rand() * 0.22})`
      : `rgba(232, 236, 242, ${0.45 + rand() * 0.3})`;
    ctx.lineWidth = 1 + rand() * 1.2;
    const x = 26 + rand() * 46;
    const y = 38 + rand() * 52;
    const length = 18 + rand() * 34;
    const angle = -0.4 + (rand() - 0.5) * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length * 0.5);
    ctx.stroke();
  }
  return finishTexture(canvas);
}

/** Radial light pool used on the road under street lamps at night. */
export function createLightPoolTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(128);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.clearRect(0, 0, 128, 128);
  const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(255, 214, 150, 0.95)');
  gradient.addColorStop(0.35, 'rgba(255, 196, 120, 0.5)');
  gradient.addColorStop(0.7, 'rgba(255, 180, 100, 0.16)');
  gradient.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return finishTexture(canvas);
}

/** Asphalt albedo: dark base with aggregate speckles, tyre tracks and patched seams. */
export function createAsphaltTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(512);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.fillStyle = '#34373c';
  ctx.fillRect(0, 0, 512, 512);
  // Deterministic pseudo random so the texture is stable between loads.
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Aggregate speckles.
  for (let i = 0; i < 9000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const size = 1 + rand() * 2.2;
    const light = rand();
    ctx.fillStyle =
      light > 0.6
        ? `rgba(120, 124, 130, ${0.12 + rand() * 0.22})`
        : `rgba(14, 15, 18, ${0.15 + rand() * 0.3})`;
    ctx.fillRect(x, y, size, size);
  }
  // Darker tyre tracks down each lane (3 lanes across the 512 px width).
  for (let lane = 0; lane < 3; lane++) {
    const center = ((lane + 0.5) / 3) * 512;
    for (const offset of [-34, 34]) {
      const gradient = ctx.createLinearGradient(center + offset - 26, 0, center + offset + 26, 0);
      gradient.addColorStop(0, 'rgba(10, 11, 13, 0)');
      gradient.addColorStop(0.5, 'rgba(10, 11, 13, 0.32)');
      gradient.addColorStop(1, 'rgba(10, 11, 13, 0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(center + offset - 26, 0, 52, 512);
    }
  }
  // Tar seams running across and along the road.
  ctx.strokeStyle = 'rgba(18, 19, 22, 0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 3; i++) {
    const y = 70 + i * 170 + ((i * 53) % 30);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + 8, 340, y - 8, 512, y + 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(22, 23, 26, 0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(170, 0);
  ctx.lineTo(172, 512);
  ctx.stroke();
  return finishTexture(canvas, true);
}

/** Grayscale roughness companion for the asphalt (lighter = rougher). */
export function createAsphaltRoughness(): THREE.CanvasTexture | null {
  const made = makeCanvas(256);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.fillStyle = '#d8d8d8';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4200; i++) {
    const v = Math.floor(150 + rand() * 100);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * 256, rand() * 256, 1 + rand() * 2, 1 + rand() * 2);
  }
  // Smoother, slightly polished tyre tracks.
  for (let lane = 0; lane < 3; lane++) {
    const center = ((lane + 0.5) / 3) * 256;
    for (const offset of [-17, 17]) {
      const gradient = ctx.createLinearGradient(center + offset - 13, 0, center + offset + 13, 0);
      gradient.addColorStop(0, 'rgba(120,120,120,0)');
      gradient.addColorStop(0.5, 'rgba(120,120,120,0.55)');
      gradient.addColorStop(1, 'rgba(120,120,120,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(center + offset - 13, 0, 26, 256);
    }
  }
  return finishTexture(canvas, true);
}

/** Dry grass and dirt ground: mottled patches with scattered stones. */
export function createGroundTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(256);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.fillStyle = '#6f6a46';
  ctx.fillRect(0, 0, 256, 256);
  let seed = 991;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 2600; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 2 + rand() * 9;
    const green = rand() > 0.5;
    ctx.fillStyle = green
      ? `rgba(84, 96, 58, ${0.1 + rand() * 0.25})`
      : `rgba(140, 124, 88, ${0.08 + rand() * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.6, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 180; i++) {
    ctx.fillStyle = `rgba(60, 56, 48, ${0.2 + rand() * 0.3})`;
    ctx.fillRect(rand() * 256, rand() * 256, 1 + rand() * 2.5, 1 + rand() * 2);
  }
  return finishTexture(canvas, true);
}

/** Side-door police livery decal: generic "POLICE" wordmark, stripes and unit number. */
export function createPoliceLiveryTexture(): THREE.CanvasTexture | null {
  const made = makeCanvas(512);
  if (!made) return null;
  const { canvas, ctx } = made;
  canvas.width = 512;
  canvas.height = 160;
  ctx.clearRect(0, 0, 512, 160);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Dark navy lettering reads clearly on the white door panel, with a thin white keyline
  // so the wordmark also stays legible where it crosses a dark gap.
  ctx.font = 'bold 96px Arial, Helvetica, sans-serif';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(244, 247, 252, 0.92)';
  ctx.strokeText('POLICE', 256, 62);
  ctx.fillStyle = '#111d35';
  ctx.fillText('POLICE', 256, 62);
  ctx.fillStyle = '#2f80ed';
  ctx.fillRect(96, 115, 140, 11);
  ctx.fillStyle = '#e63946';
  ctx.fillRect(276, 115, 140, 11);
  ctx.font = 'bold 26px Arial, Helvetica, sans-serif';
  ctx.fillStyle = '#1b2942';
  ctx.fillText('HIGHWAY PATROL  ·  UNIT 07', 256, 142);
  return finishTexture(canvas);
}
