import * as THREE from 'three';
import type { GraphicsProfileConfig } from '../config/graphicsProfiles';
import { clamp } from '../core/math';

export interface RendererCallbacks {
  onContextLost: () => void;
  onContextRestored: () => void;
  onResize: (width: number, height: number) => void;
}

export class Renderer {
  readonly webgl: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;

  private readonly container: HTMLElement;
  private readonly callbacks: RendererCallbacks;
  private config: GraphicsProfileConfig;
  private resolutionScale = 1;
  private resizeRaf = 0;
  private width = 1;
  private height = 1;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialConfig: GraphicsProfileConfig,
    callbacks: RendererCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.config = initialConfig;

    const canvas = document.createElement('canvas');
    canvas.className = 'block h-full w-full';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.canvas = canvas;

    this.webgl = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
      depth: true,
    });
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.04;
    this.webgl.autoClear = true;
    this.webgl.shadowMap.enabled = initialConfig.shadows;
    this.webgl.shadowMap.type = initialConfig.shadowSoft
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;

    container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(this.scheduleResize);
    this.resizeObserver.observe(container);
    window.addEventListener('resize', this.scheduleResize);
    window.addEventListener('orientationchange', this.scheduleResize);

    this.resizeNow(false);
  }

  get containerWidth(): number {
    return this.width;
  }

  get containerHeight(): number {
    return this.height;
  }

  get pixelRatio(): number {
    return Math.min(window.devicePixelRatio || 1, this.config.maxDpr) * this.resolutionScale;
  }

  get renderScale(): number {
    return this.resolutionScale;
  }

  applyProfile(config: GraphicsProfileConfig): void {
    const shadowsChanged = this.config.shadows !== config.shadows;
    const softChanged = this.config.shadowSoft !== config.shadowSoft;
    this.config = config;
    this.webgl.shadowMap.enabled = config.shadows;
    this.webgl.shadowMap.type = config.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (shadowsChanged || softChanged) this.webgl.shadowMap.needsUpdate = true;
    this.resolutionScale = clamp(this.resolutionScale, config.minResolutionScale, 1);
    this.resizeNow();
  }

  setResolutionScale(scale: number): boolean {
    const next = clamp(scale, this.config.minResolutionScale, 1);
    if (Math.abs(next - this.resolutionScale) < 0.0001) return false;
    this.resolutionScale = next;
    this.resizeNow();
    return true;
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.webgl.render(scene, camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.resizeRaf !== 0) cancelAnimationFrame(this.resizeRaf);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    window.removeEventListener('resize', this.scheduleResize);
    window.removeEventListener('orientationchange', this.scheduleResize);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.webgl.dispose();
    this.canvas.remove();
  }

  private readonly scheduleResize = (): void => {
    if (this.disposed || this.resizeRaf !== 0) return;
    this.resizeRaf = requestAnimationFrame(() => {
      this.resizeRaf = 0;
      if (!this.disposed) this.resizeNow();
    });
  };

  private resizeNow(notify = true): void {
    if (this.disposed) return;
    const width = Math.max(1, Math.floor(this.container.clientWidth));
    const height = Math.max(1, Math.floor(this.container.clientHeight));
    const sizeChanged = width !== this.width || height !== this.height;
    this.width = width;
    this.height = height;
    this.webgl.setPixelRatio(this.pixelRatio);
    this.webgl.setSize(width, height, false);
    if (sizeChanged && notify) this.callbacks.onResize(width, height);
  }

  private readonly handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.callbacks.onContextLost();
  };

  private readonly handleContextRestored = (): void => {
    this.callbacks.onContextRestored();
  };
}
