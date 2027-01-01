import type { GraphicsProfile, GraphicsProfileSetting } from '../../shared/types';

export interface GraphicsProfileConfig {
  name: GraphicsProfile;
  maxDpr: number;
  minResolutionScale: number;
  shadows: boolean;
  shadowMapSize: number;
  shadowFrustum: number;
  shadowSoft: boolean;
  fogNear: number;
  fogFar: number;
  maxTraffic: number;
  maxPolice: number;
  particlePool: number;
  sceneryDensity: number;
  farTrees: boolean;
  anisotropy: number;
  skySegments: number;
  sunBillboard: boolean;
  fullSpeedLines: boolean;
}

/** Graphics values from PERFORMANCE_PLAN.md §3. Gameplay values live in balance.ts. */
export const GRAPHICS_PROFILES: Record<GraphicsProfile, GraphicsProfileConfig> = {
  low: {
    name: 'low',
    maxDpr: 1.0,
    minResolutionScale: 0.5,
    shadows: false,
    shadowMapSize: 0,
    shadowFrustum: 0,
    shadowSoft: false,
    fogNear: 220,
    fogFar: 540,
    maxTraffic: 6,
    maxPolice: 2,
    particlePool: 60,
    sceneryDensity: 0.5,
    farTrees: false,
    anisotropy: 1,
    skySegments: 12,
    sunBillboard: false,
    fullSpeedLines: false,
  },
  medium: {
    name: 'medium',
    maxDpr: 1.5,
    minResolutionScale: 0.6,
    shadows: true,
    shadowMapSize: 1024,
    shadowFrustum: 60,
    shadowSoft: false,
    fogNear: 270,
    fogFar: 680,
    maxTraffic: 8,
    maxPolice: 3,
    particlePool: 150,
    sceneryDensity: 1,
    farTrees: true,
    anisotropy: 4,
    skySegments: 20,
    sunBillboard: true,
    fullSpeedLines: true,
  },
  high: {
    name: 'high',
    maxDpr: 2.0,
    minResolutionScale: 0.7,
    shadows: true,
    shadowMapSize: 2048,
    shadowFrustum: 80,
    shadowSoft: true,
    fogNear: 290,
    fogFar: 740,
    maxTraffic: 10,
    maxPolice: 3,
    particlePool: 300,
    sceneryDensity: 1.0,
    farTrees: true,
    anisotropy: 8,
    skySegments: 28,
    sunBillboard: true,
    fullSpeedLines: true,
  },
};

export const ADAPTIVE = {
  desktopUpperFrameMs: 19,
  // At 60 Hz a steady frame is 16.67 ms, so the recovery threshold must sit above it
  // with room for small scheduler jitter (about 54 FPS or better).
  desktopLowerFrameMs: 18.5,
  mobileUpperFrameMs: 36,
  mobileLowerFrameMs: 20,
  downgradePerSecond: 0.1,
  upgradePerSecond: 0.05,
  downgradeCooldownSeconds: 1,
  recoverDelaySeconds: 5,
  warmupSeconds: 0.75,
  emaTimeConstantSeconds: 0.5,
  heavyDowngradeWindowSeconds: 10,
  heavyDowngradePauseSeconds: 20,
} as const;

export const CAMERA = {
  baseFov: 60,
  maxFovAtSpeed: 72,
  nitroMaxFov: 80,
  fovSpeedStartKmh: 100,
  fovSpeedEndKmh: 240,
  fovAttackSeconds: 0.15,
  fovReleaseSeconds: 0.4,
  positionBack: 6.2,
  positionHeight: 2.2,
  positionLateralFollow: 0.55,
  lookAhead: 13.5,
  lookHeight: 0.95,
  lookLateralFollow: 0.62,
  followTimeConstant: 0.12,
  yawTimeConstant: 0.16,
  velocityYawBlend: 0.3,
  yawOrbitFactor: 1,
  speedPullBack: 0.45,
  shakeDuration: 0.25,
  shakeAmount: 0.35,
  /** Sideways camera push (m) for a full-strength collision, in the impact direction. */
  shakePunch: 0.18,
  gameOverPullBack: 2.0,
  gameOverHeight: 0.5,
  menuPosition: { x: -3.1, y: 1.5, z: 5.8 },
  menuLookAt: { x: 1.0, y: 0.72, z: -6 },
} as const;

export function resolveGraphicsProfile(
  setting: GraphicsProfileSetting,
  isTouchDevice: boolean,
): GraphicsProfile {
  if (setting !== 'auto') return setting;
  return isTouchDevice ? 'low' : 'medium';
}

/** Auto quality steps: each step lowers the effective profile one rung. */
export function autoQualityLadder(profile: GraphicsProfile): GraphicsProfile[] {
  if (profile === 'high') return ['high', 'medium', 'low'];
  if (profile === 'medium') return ['medium', 'low'];
  return ['low'];
}

export function nextLowerProfile(profile: GraphicsProfile): GraphicsProfile | null {
  if (profile === 'high') return 'medium';
  if (profile === 'medium') return 'low';
  return null;
}
