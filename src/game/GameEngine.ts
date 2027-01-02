import * as THREE from 'three';
import type { SaveDataV1 } from '../shared/saveTypes';
import type {
  GameBridge,
  GameSnapshot,
  GraphicsProfile,
  GraphicsProfileSetting,
  HudSnapshot,
  InputState,
  PerfSnapshot,
  TimeOfDaySetting,
  TouchInputController,
  Volumes,
} from '../shared/types';
import { AssetLoader } from './assets/AssetLoader';
import { parseGltfModel } from './assets/GltfModel';
import { BALANCE, SIM } from './config/balance';
import {
  GRAPHICS_PROFILES,
  nextLowerProfile,
  resolveGraphicsProfile,
} from './config/graphicsProfiles';
import {
  advancePhase,
  paletteAtPhase,
  phaseForSetting,
  type TimeOfDayPalette,
} from './config/timeOfDay';
import { EventBus, type GameplayEvents } from './core/EventBus';
import { GameLoop } from './core/GameLoop';
import { approachExp, clamp, lerp, lerpAngle, msToKmh } from './core/math';
import { Rng, seedFromNow } from './core/Rng';
import { AdaptiveResolution } from './render/AdaptiveResolution';
import { createBlobShadowKit, type BlobShadowKit } from './render/BlobShadow';
import { CameraRig, type CameraState } from './render/CameraRig';
import { EnvironmentMap } from './render/EnvironmentMap';
import { Lighting } from './render/Lighting';
import { PerfMonitor, type PerfReport, type PerfSample } from './render/PerfMonitor';
import { Renderer } from './render/Renderer';
import { SkyDome } from './render/SkyDome';
import { SaveManager } from './save/SaveManager';
import { AudioEngine } from './systems/audio/AudioEngine';
import { CollisionSystem } from './systems/CollisionSystem';
import { DifficultyDirector } from './systems/DifficultyDirector';
import { InputManager } from './systems/InputManager';
import {
  PoliceSystem,
  type PlayerView,
  type PoliceDebugInfo,
} from './systems/PoliceSystem';
import { ParticleSystem } from './systems/ParticleSystem';
import { damageStage } from './systems/damage';
import { ScoreSystem } from './systems/ScoreSystem';
import { TrafficSystem, type TrafficDebugInfo } from './systems/TrafficSystem';
import { createPlayerCarVisual } from './vehicles/VehicleFactory';
import { createPlayerConceptVisual } from './vehicles/PlayerConceptVisual';
import { dentImpactFromLocalOutward, trackToLocal, type DentImpact } from './vehicles/VehicleDent';
import { PlayerVehicle } from './vehicles/PlayerVehicle';
import type { BodyBounds } from './vehicles/VehicleBody';
import type { PlayerVisual } from './vehicles/VehicleVisual';
import {
  WorldManager,
  createGroundSample,
  type GroundSample,
} from './world/WorldManager';

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Facade for the Three.js engine. Owns the scene, loop, subsystems and the immutable
 * snapshot that the React UI reads through the bridge.
 */
export class GameEngine implements GameBridge {
  readonly eventBus = new EventBus();

  private readonly scene: THREE.Scene;
  private readonly renderer: Renderer;
  private readonly rig: CameraRig;
  private readonly sky: SkyDome;
  private readonly lighting: Lighting;
  private readonly envMap: EnvironmentMap;
  private readonly headlight: THREE.SpotLight;
  private readonly blobShadow: BlobShadowKit;
  private readonly world: WorldManager;
  private readonly ground: GroundSample = createGroundSample();
  private readonly playerBounds: BodyBounds = {
    x: 0,
    s: 0,
    nx: 1,
    ns: 0,
    min: -Infinity,
    max: Infinity,
  };
  private menuGroundY = 0;
  private readonly traffic: TrafficSystem;
  private readonly police: PoliceSystem;
  private readonly particles: ParticleSystem;
  private readonly assetLoader = new AssetLoader();
  private readonly saveManager: SaveManager;
  private readonly audio = new AudioEngine();
  private reducedFlash = false;
  private countdownTimer = 0;
  private goCaptionTimer = 0;
  private lastCountdownCaption: string | null = null;
  private edgeScrapeStrength = 0;
  /** Short timer after a barrier impact so the HUD can show a scraping warning. */
  private edgeHitFlash = 0;
  private readonly collisions: CollisionSystem;
  private readonly score: ScoreSystem;
  private readonly director = new DifficultyDirector();
  private readonly player: PlayerVehicle;
  private readonly playerView: PlayerView = {
    s: 0,
    x: 0,
    speed: 0,
    heading: 0,
    nitroActive: false,
    halfW: BALANCE.player.width / 2,
    halfL: BALANCE.player.length / 2,
  };
  private ending = false;
  private slowMoTimer = 0;
  private gameOverBlend = 0;
  private playerVisual: PlayerVisual;
  private playerVisualKind: 'procedural' | 'gltf' = 'procedural';
  private policeVisualKind: 'procedural' | 'gltf' = 'procedural';
  private assetsSettled = false;
  private assetProgress = 0;
  private readonly input: InputManager;
  private readonly currentInput: InputState = {
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    nitro: false,
  };
  private hudStepCounter = 0;
  private readonly adaptive: AdaptiveResolution;
  private readonly perfMonitor = new PerfMonitor();
  private readonly profiling: boolean;
  private readonly loop: GameLoop;
  private readonly listeners = new Set<() => void>();
  private readonly isTouchDevice: boolean;
  private readonly debugPerf: boolean;
  private readonly reducedMotionQuery: MediaQueryList;

  private snapshot: GameSnapshot;
  private timeSetting: TimeOfDaySetting = 'dynamic';
  private timePhase = 0;
  private timeOfDayAccumulator = 0;
  private palette: TimeOfDayPalette;
  private nightFactor = 0;
  private profileSetting: GraphicsProfileSetting = 'auto';
  private effectiveProfile: GraphicsProfile;
  private loadingElapsed = 0;
  private nextLoadingPublish = 0.1;
  private simElapsed = 0;
  private lastAutoStepElapsed = -10;
  private autoQualityStep = 0;
  private disposed = false;
  private readonly touchController: TouchInputController;

  constructor(container: HTMLElement) {
    this.isTouchDevice = detectTouchDevice();
    this.debugPerf =
      new URLSearchParams(window.location.search).get('debug') === 'perf';
    this.profiling = import.meta.env.DEV || this.debugPerf;
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    this.saveManager = new SaveManager();
    const loadedSave = this.saveManager.load();
    this.snapshot = {
      phase: 'boot',
      loading: { progress: 0, label: 'Starting engine...' },
      hud: null,
      runSummary: null,
      save: loadedSave,
      perf: null,
      contextLost: false,
      fatalError: null,
      notice: this.saveManager.storageAvailable
        ? null
        : 'Progress may not be saved in this browser.',
    };
    this.profileSetting = loadedSave.settings.graphicsProfile;
    this.timeSetting = loadedSave.settings.timeOfDay;
    this.timePhase = phaseForSetting(this.timeSetting);
    this.palette = paletteAtPhase(this.timePhase);
    this.nightFactor = this.palette.nightFactor;
    this.reducedFlash = loadedSave.settings.reducedFlash;
    this.audio.setVolumes(loadedSave.settings.volumes);
    this.blobShadow = createBlobShadowKit();
    this.scene = new THREE.Scene();
    this.scene.name = 'world';

    this.effectiveProfile = resolveGraphicsProfile(this.profileSetting, this.isTouchDevice);
    const config = GRAPHICS_PROFILES[this.effectiveProfile];
    this.scene.fog = new THREE.Fog(this.palette.fog, config.fogNear, config.fogFar);

    this.renderer = new Renderer(container, config, {
      onContextLost: this.handleContextLost,
      onContextRestored: this.handleContextRestored,
      onResize: this.handleResize,
    });
    this.renderer.webgl.setClearColor(this.palette.fog, 1);
    this.envMap = new EnvironmentMap(this.renderer.webgl);

    this.rig = new CameraRig(this.renderer.containerWidth / this.renderer.containerHeight);
    this.sky = new SkyDome(config);
    this.scene.add(this.sky.mesh);
    this.lighting = new Lighting(this.scene, config);
    this.world = new WorldManager(config);
    this.scene.add(this.world.group);
    this.menuGroundY = this.world.sampleGround(this.world.spawn.x, this.world.spawn.s, 0).y;
    this.world.reset(this.world.spawn.x, this.world.spawn.s, this.menuGroundY);
    this.traffic = new TrafficSystem(
      new Rng(seedFromNow()),
      config,
      this.blobShadow,
      this.world.network,
    );
    this.scene.add(this.traffic.group);

    this.player = new PlayerVehicle();
    this.player.reset(this.world.spawn.x, this.world.spawn.s, this.world.spawn.heading);
    this.world.sampleGround(this.world.spawn.x, this.world.spawn.s, 0, this.ground);
    this.playerVisual = createPlayerCarVisual(this.blobShadow).visual;
    this.scene.add(this.playerVisual.root);
    // White-warm headlight cone on the road ahead; intensity follows the night factor.
    this.headlight = new THREE.SpotLight('#fff1d6', 0, 70, 0.52, 0.65, 1.4);
    this.headlight.position.set(0, 0.7, -1.9);
    this.headlight.target.position.set(0, 0.05, -24);
    this.headlight.castShadow = false;
    // Keep the spotlight visible with zero intensity by day so the light count never
    // changes; a changed light count recompiles every material shader at dusk.
    this.headlight.visible = true;
    this.playerVisual.root.add(this.headlight, this.headlight.target);
    this.police = new PoliceSystem(
      new Rng(seedFromNow()),
      this.eventBus,
      config,
      this.blobShadow,
      this.world.network,
    );
    this.scene.add(this.police.group);
    this.particles = new ParticleSystem(this.scene, new Rng(seedFromNow()), config);
    const showBlob = !config.shadows;
    this.playerVisual.setBlobVisible(showBlob);
    this.traffic.setBlobVisible(showBlob);
    this.police.setBlobVisible(showBlob);
    this.police.setReducedFlash(this.reducedFlash);
    this.collisions = new CollisionSystem(
      this.eventBus,
      new Rng(seedFromNow()),
      this.traffic,
      this.police,
    );
    this.score = new ScoreSystem(this.player);
    this.eventBus.on('playerHit', this.handlePlayerHitEvent);
    this.eventBus.on('policeDisabled', this.handlePoliceDisabledEvent);
    this.eventBus.on('collisionSparks', this.handleCollisionSparksEvent);
    this.eventBus.on('vehicleDent', this.handleVehicleDentEvent);
    this.eventBus.on('takedown', this.handleTakedownEvent);
    this.eventBus.on('nearMiss', this.handleNearMissEvent);
    this.eventBus.on('countdownBeep', this.handleCountdownBeepEvent);
    this.eventBus.on('nitroToggle', this.handleNitroToggleEvent);
    this.eventBus.on('runEnded', this.handleRunEndedEvent);

    this.adaptive = new AdaptiveResolution(config, this.isTouchDevice);
    this.input = new InputManager({
      isTouchDevice: this.isTouchDevice,
      onConfirm: () => this.handleConfirm(),
      onPause: () => this.handlePauseToggle(),
    });
    this.input.attach();
    this.touchController = this.input.touchController;
    this.loop = new GameLoop({
      fixedUpdate: (dt) => this.fixedUpdate(dt),
      renderFrame: (alpha, frameDeltaMs) => this.renderFrame(alpha, frameDeltaMs),
    });

    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('beforeunload', this.handleBeforeUnload);

    this.applyTimeOfDay(true);
    this.publish({
      phase: 'loading',
      loading: { progress: 0.08, label: 'Building Sikar...' },
    });
    this.loadPlayerModel();
    this.loop.start();
  }

  getSnapshot = (): GameSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  // ---------------------------------------------------------------------------
  // Bridge commands
  // ---------------------------------------------------------------------------

  startRun(): void {
    if (this.snapshot.phase !== 'menu') {
      this.rejectCommand('startRun');
      return;
    }
    this.beginRun();
  }

  pause(): void {
    if (this.snapshot.phase !== 'playing') {
      this.rejectCommand('pause');
      return;
    }
    this.pauseRun();
  }

  resume(): void {
    if (this.snapshot.phase !== 'paused') {
      this.rejectCommand('resume');
      return;
    }
    this.beginResumeCountdown();
  }

  restartRun(): void {
    const phase = this.snapshot.phase;
    if (phase !== 'gameover' && phase !== 'paused') {
      this.rejectCommand('restartRun');
      return;
    }
    this.beginRun();
  }

  returnToMenu(): void {
    const phase = this.snapshot.phase;
    if (phase !== 'playing' && phase !== 'paused' && phase !== 'countdown' && phase !== 'gameover') {
      this.rejectCommand('returnToMenu');
      return;
    }
    this.enterMenu();
  }

  setGraphicsProfile(setting: GraphicsProfileSetting): void {
    this.profileSetting = setting;
    this.autoQualityStep = 0;
    this.lastAutoStepElapsed = -10;
    this.applyEffectiveProfile(resolveGraphicsProfile(setting, this.isTouchDevice));
    const save = this.updateSave({
      settings: { ...this.saveManager.save.settings, graphicsProfile: setting },
    });
    this.publish({ save, notice: null });
  }

  setTimeOfDay(setting: TimeOfDaySetting): void {
    this.timeSetting = setting;
    this.timePhase = phaseForSetting(setting);
    this.palette = paletteAtPhase(this.timePhase);
    this.applyTimeOfDay(true);
    const save = this.updateSave({
      settings: { ...this.saveManager.save.settings, timeOfDay: setting },
    });
    this.publish({ save });
  }

  setVolumes(volumes: Partial<Volumes>): void {
    const current = this.saveManager.save.settings.volumes;
    const merged: Volumes = {
      master: clamp(volumes.master ?? current.master, 0, 1),
      music: clamp(volumes.music ?? current.music, 0, 1),
      sfx: clamp(volumes.sfx ?? current.sfx, 0, 1),
    };
    const save = this.updateSave({
      settings: { ...this.saveManager.save.settings, volumes: merged },
    });
    this.audio.setVolumes(merged);
    this.publish({ save });
  }

  setReducedFlash(enabled: boolean): void {
    this.reducedFlash = enabled;
    this.police.setReducedFlash(enabled);
    const save = this.updateSave({
      settings: { ...this.saveManager.save.settings, reducedFlash: enabled },
    });
    this.publish({ save });
  }

  resetSaveData(): void {
    const save = this.saveManager.reset();
    this.reducedFlash = save.settings.reducedFlash;
    this.police.setReducedFlash(this.reducedFlash);
    this.profileSetting = 'auto';
    this.autoQualityStep = 0;
    this.lastAutoStepElapsed = -10;
    this.timeSetting = save.settings.timeOfDay;
    this.timePhase = phaseForSetting(this.timeSetting);
    this.palette = paletteAtPhase(this.timePhase);
    this.applyEffectiveProfile(resolveGraphicsProfile('auto', this.isTouchDevice));
    this.applyTimeOfDay(true);
    this.audio.setVolumes(save.settings.volumes);
    this.saveManager.flush();
    this.publish({ save, notice: null });
  }

  markHowToPlaySeen(): void {
    if (this.saveManager.save.flags.howToPlaySeen) return;
    const save = this.updateSave({
      flags: { ...this.saveManager.save.flags, howToPlaySeen: true },
    });
    this.publish({ save });
  }

  setOrientationPaused(paused: boolean): void {
    if (paused && this.snapshot.phase === 'playing') this.pauseRun();
  }

  unlockAudio(): void {
    this.audio.unlock();
  }

  uiClick(): void {
    this.audio.unlock();
    this.audio.playUiClick();
  }

  getTouchController(): TouchInputController {
    return this.touchController;
  }

  /** Developer-only traffic fairness counters, read by the Phase 4 debug checks. */
  getTrafficDebug(): TrafficDebugInfo {
    return this.traffic.getDebugInfo();
  }

  /** Developer-only police spawn counters, read by the Phase 5 debug checks. */
  getPoliceDebug(): PoliceDebugInfo {
    return this.police.getDebugInfo();
  }

  /** Developer-only audio state for the Phase 7 browser checks. */
  getAudioDebug(): {
    initialized: boolean;
    running: boolean;
    state: string;
    continuousVoices: number;
    oneShotVoices: number;
  } {
    const voices = this.audio.voiceCounts;
    return {
      initialized: this.audio.isInitialized,
      running: this.audio.isRunning,
      state: this.audio.state,
      continuousVoices: voices.continuous,
      oneShotVoices: voices.oneShots,
    };
  }

  /** Developer-only profiler data for ?debug=perf and dev browser checks. */
  getPerfReport(): PerfReport & {
    drawCalls: number;
    triangles: number;
    heapMb: number | null;
    profile: GraphicsProfile;
    renderScale: number;
    activeTraffic: number;
    activePolice: number;
    activeParticles: number;
  } {
    const info = this.renderer.webgl.info;
    const memory = (
      performance as Performance & { memory?: { usedJSHeapSize?: number } }
    ).memory;
    return {
      ...this.perfMonitor.getReport(),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      heapMb:
        memory?.usedJSHeapSize !== undefined
          ? round(memory.usedJSHeapSize / 1048576, 2)
          : null,
      profile: this.effectiveProfile,
      renderScale: round(this.renderer.renderScale, 2),
      activeTraffic: this.traffic.activeCount,
      activePolice: this.police.activeCount,
      activeParticles: this.particles.activeCount,
    };
  }

  /** Clears the rolling frame-time distribution and section timings. */
  resetPerfStats(): void {
    this.perfMonitor.resetStats();
  }

  /** Developer-only state dump for scripted browser checks (near misses, police states). */
  getDebugState(): {
    player: {
      x: number;
      s: number;
      speed: number;
      lateralVelocity: number;
      heading: number;
      angularVelocity: number;
      slipAngle: number;
      steerAngle: number;
      handbrake: boolean;
      nitro: number;
      nitroActive: boolean;
      damage: number;
      visual: 'procedural' | 'gltf';
      odometer: number;
    };
    traffic: Array<{
      active: boolean;
      lane: number;
      x: number;
      s: number;
      speed: number;
      contacted: boolean;
      counted: boolean;
      y: number;
      heading: number;
      edgeId: string | null;
    }>;
    police: Array<{
      index: number;
      active: boolean;
      collidable: boolean;
      state: string;
      x: number;
      s: number;
      speed: number;
    }>;
    world: {
      timeSetting: TimeOfDaySetting;
      timePhase: number;
      nightFactor: number;
      damageStage: string;
      nearestPoliceM: number | null;
      policeVisual: 'procedural' | 'gltf';
      region: string;
      edgeId: string | null;
      groundY: number;
      lateral: number;
      lateralMin: number;
      lateralMax: number;
      construction: boolean;
      loadedChunks: number;
      visibleChunks: number;
      loadedTriangles: number;
    };
  } {
    const worldInfo = this.world.getDebugInfo();
    return {
      player: {
        x: this.player.body.x,
        s: this.player.body.s,
        speed: this.player.body.speed,
        lateralVelocity: this.player.body.lateralVelocity,
        heading: this.player.body.heading,
        angularVelocity: this.player.body.angularVelocity,
        slipAngle: this.player.body.slipAngle,
        steerAngle: this.player.body.steeringAngle,
        handbrake: this.currentInput.handbrake,
        nitro: this.player.nitro,
        nitroActive: this.player.nitroActive,
        damage: this.player.damage,
        visual: this.playerVisualKind,
        odometer: this.player.odometer,
      },
      traffic: this.traffic.views.map((v) => ({
        active: v.active,
        lane: v.lane,
        x: v.x,
        s: v.s,
        speed: v.speed,
        contacted: v.contacted,
        counted: v.counted,
        y: v.y ?? 0,
        heading: v.heading ?? 0,
        edgeId: v.edgeId ?? null,
      })),
      police: this.police.views.map((v) => ({
        index: v.index,
        active: v.active,
        collidable: v.collidable,
        state: v.state,
        x: v.x,
        s: v.s,
        speed: v.speed,
      })),
      world: {
        timeSetting: this.timeSetting,
        timePhase: this.timePhase,
        nightFactor: this.nightFactor,
        damageStage: damageStage(this.player.damage),
        nearestPoliceM: this.police.nearestGap(this.player.body.s),
        policeVisual: this.policeVisualKind,
        region: worldInfo.playerRegion,
        edgeId: this.ground.edgeId,
        groundY: this.ground.y,
        lateral: this.ground.lateral,
        lateralMin: this.ground.min,
        lateralMax: this.ground.max,
        construction: this.ground.construction,
        loadedChunks: worldInfo.loadedChunks,
        visibleChunks: worldInfo.visibleChunks,
        loadedTriangles: worldInfo.chunkTriangles + worldInfo.staticTriangles,
      },
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
    this.saveManager.dispose();
    this.assetLoader.dispose();
    this.audio.dispose();
    this.loop.stop();

    const win = window as Window & { __game?: GameEngine };
    if (win.__game === this) delete win.__game;

    this.input.dispose();
    this.touchController.clearAll();
    this.particles.dispose();
    this.police.dispose();
    this.traffic.dispose();
    this.playerVisual.dispose();
    this.blobShadow.dispose();
    this.world.dispose();
    this.sky.dispose();
    this.lighting.dispose();
    this.envMap.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.listeners.clear();
    this.eventBus.clear();
  }

  // ---------------------------------------------------------------------------
  // Loop
  // ---------------------------------------------------------------------------

  private fixedUpdate(dt: number): void {
    const start = performance.now();
    const phase = this.snapshot.phase;
    if (phase !== 'paused' && phase !== 'boot' && phase !== 'loading' && phase !== 'gameover') {
      // The day/night cycle advances in the menu and during the run; Day and Night hold still.
      this.timePhase = advancePhase(this.timePhase, dt, this.timeSetting);
      if (this.timeSetting === 'dynamic') {
        // The cycle is slow (150 s), so 10 Hz palette updates look identical to per-step
        // updates and skip most of the per-step work on sky, lights, lamps and vehicles.
        this.timeOfDayAccumulator += dt;
        if (this.timeOfDayAccumulator >= SIM.TIME_OF_DAY_REFRESH) {
          this.timeOfDayAccumulator = 0;
          this.palette = paletteAtPhase(this.timePhase);
          this.applyTimeOfDay(false);
        }
      }
    }
    if (phase === 'menu') {
      // Idle menu: the world sits at the safe spawn while turbines and chunks animate.
      this.world.update(this.world.spawn.x, this.world.spawn.s, this.menuGroundY, dt);
      this.simElapsed += dt;
    } else if (phase === 'countdown') {
      this.stepCountdown(dt);
    } else if (phase === 'playing') {
      this.stepPlaying(dt);
      this.simElapsed += dt;
    }
    this.perfMonitor.recordSim(performance.now() - start);
  }

  private stepCountdown(dt: number): void {
    this.countdownTimer -= dt;
    if (this.countdownTimer <= 0) {
      this.countdownTimer = 0;
      this.goCaptionTimer = BALANCE.run.goCaptionSeconds;
      this.lastCountdownCaption = 'GO';
      // Publish the phase first so buildHud() sees the new phase and shows "GO".
      this.publish({ phase: 'playing' });
      this.publish({ hud: this.buildHud() });
      this.eventBus.emit('countdownBeep', { final: true });
      return;
    }
    const caption = this.countdownCaption();
    if (caption !== null && caption !== this.lastCountdownCaption) {
      this.lastCountdownCaption = caption;
      this.publish({ hud: this.buildHud() });
      this.eventBus.emit('countdownBeep', { final: false });
    }
  }

  private pauseRun(): void {
    if (this.snapshot.phase !== 'playing') return;
    this.input.clearAll();
    this.currentInput.steer = 0;
    this.currentInput.throttle = 0;
    this.currentInput.brake = 0;
    this.currentInput.handbrake = false;
    this.currentInput.nitro = false;
    this.audio.setPaused(true);
    this.publish({ phase: 'paused', hud: this.buildHud() });
  }

  private handlePauseToggle(): void {
    const phase = this.snapshot.phase;
    if (phase === 'playing') this.pauseRun();
    else if (phase === 'paused') this.beginResumeCountdown();
  }

  private beginResumeCountdown(): void {
    if (this.snapshot.phase !== 'paused') return;
    this.audio.setPaused(false);
    this.countdownTimer = BALANCE.run.resumeCountdownSeconds;
    this.goCaptionTimer = 0;
    this.lastCountdownCaption = null;
    this.publish({ phase: 'countdown', hud: null });
    this.publish({ hud: this.buildHud() });
    const caption = this.countdownCaption();
    if (caption !== null) {
      this.lastCountdownCaption = caption;
      this.eventBus.emit('countdownBeep', { final: false });
    }
  }

  private stepPlaying(dt: number): void {
    if (this.goCaptionTimer > 0) {
      this.goCaptionTimer = Math.max(0, this.goCaptionTimer - dt);
    }
    const wasEnding = this.ending;
    const simDt = wasEnding ? dt * BALANCE.run.slowMotionSpeed : dt;
    if (wasEnding) {
      this.currentInput.steer = 0;
      this.currentInput.throttle = 0;
      this.currentInput.brake = 0;
      this.currentInput.handbrake = false;
      this.currentInput.nitro = false;
    } else {
      const sampled = this.input.sample();
      this.currentInput.steer = sampled.steer;
      this.currentInput.throttle = sampled.throttle;
      this.currentInput.brake = sampled.brake;
      this.currentInput.handbrake = sampled.handbrake;
      this.currentInput.nitro = sampled.nitro;
    }

    const prof = this.profiling;
    let mark = prof ? performance.now() : 0;
    const body = this.player.body;
    const previousPlayerS = body.s;
    const previousPlayerX = body.x;
    this.world.sampleGround(body.x, body.s, this.ground.y, this.ground);
    const bounds = WorldManager.toBounds(this.ground, this.playerBounds);
    const result = this.player.step(simDt, this.currentInput, bounds);
    if (result.barrierHit) {
      const hit = result.barrierHit;
      const side = hit.side;
      const g = this.ground;
      const wallRange = side === 1 ? g.max - g.lateral : g.lateral - g.min;
      const wallDist = Math.max(0, Number.isFinite(wallRange) ? wallRange : 0);
      const relX = side * g.nx * wallDist;
      const relS = side * g.ns * wallDist;
      this.eventBus.emit('playerHit', {
        kind: 'barrier',
        strength: hit.strength,
        x: body.x + relX,
        z: -relS,
        damaged: true,
        damage: hit.damage,
      });
      this.eventBus.emit('collisionSparks', {
        x: body.x + relX + side * g.nx * 0.15,
        z: -relS - side * g.ns * 0.15 + 0.2,
        count: 10 + Math.round(8 * hit.strength),
        strength: hit.strength,
      });
      // A hard barrier hit dents the body side facing the rail, in car-local space.
      const barrierLocal = trackToLocal(relX, relS, body.heading);
      const barrierDent = dentImpactFromLocalOutward(
        barrierLocal.x,
        barrierLocal.z,
        body.halfWidth,
        body.halfLength,
        BALANCE.dent.playerContactY,
        hit.strength,
      );
      if (barrierDent) {
        this.eventBus.emit('vehicleDent', {
          target: 'player',
          index: 0,
          x: barrierDent.x,
          y: barrierDent.y,
          z: barrierDent.z,
          nx: barrierDent.nx,
          ny: barrierDent.ny,
          nz: barrierDent.nz,
          strength: barrierDent.strength,
        });
      }
      this.edgeHitFlash = 0.35;
    } else if (this.edgeHitFlash > 0) {
      this.edgeHitFlash = Math.max(0, this.edgeHitFlash - simDt);
    }
    if (result.edgeSide !== 0) {
      this.edgeScrapeStrength = clamp(body.groundSpeed / BALANCE.player.topSpeed, 0, 1);
      this.eventBus.emit('edgeScrape', {
        side: result.edgeSide,
        strength: this.edgeScrapeStrength,
      });
    } else {
      this.edgeScrapeStrength = 0;
    }
    if (result.nitroStarted) this.eventBus.emit('nitroToggle', { active: true });
    if (result.nitroEnded) this.eventBus.emit('nitroToggle', { active: false });
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('physics', now - mark);
      mark = now;
    }

    // Refresh the road sample after the player moves so bounds and elevation follow the road.
    this.world.sampleGround(body.x, body.s, this.ground.y, this.ground);
    const boundsNow = WorldManager.toBounds(this.ground, this.playerBounds);
    this.collisions.setPlayerBounds(boundsNow);
    const profile = GRAPHICS_PROFILES[this.effectiveProfile];
    const targets = this.director.step(simDt, this.player.odometer, profile.maxTraffic, profile.maxPolice);
    this.traffic.step(simDt, body.x, body.s, body.heading, targets.trafficTarget);
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('traffic', now - mark);
      mark = now;
    }
    this.playerView.s = body.s;
    this.playerView.x = body.x;
    // Police pacing uses forward speed; reverse must not make a pursuit target negative.
    this.playerView.speed = Math.max(0, body.speed);
    this.playerView.heading = body.heading;
    this.playerView.nitroActive = this.player.nitroActive;
    this.playerView.y = this.ground.y;
    this.police.step(
      simDt,
      this.playerView,
      this.traffic.views,
      targets.policeTarget,
      targets.stage,
    );
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('police', now - mark);
      mark = now;
    }
    this.collisions.step(this.player, simDt);
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('collisions', now - mark);
      mark = now;
    }
    if (!wasEnding) {
      this.traffic.collectNearMisses(
        previousPlayerX,
        previousPlayerS,
        body.x,
        body.s,
        body.heading,
        BALANCE.player.width / 2,
        body.groundSpeed,
        this.handleNearMiss,
      );
    }
    this.score.update(simDt, this.player.odometer, this.player);
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('score', now - mark);
      mark = now;
    }
    this.particles.updateAmbient({
      dt: simDt,
      playerX: 0,
      playerSpeed: body.groundSpeed,
      slip: Math.abs(body.lateralVelocity),
      handbrake: this.currentInput.handbrake,
      brake: this.currentInput.brake,
      nitroActive: this.player.nitroActive,
      edgeSide: result.edgeSide,
      damage: this.player.damage,
      playerS: body.s,
      police: this.police.views,
      reducedFlash: this.reducedFlash,
    });
    this.particles.update(simDt, body.trackSpeed);
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('particles', now - mark);
      mark = now;
    }
    this.world.sampleGround(body.x, body.s, this.ground.y, this.ground);
    this.world.update(body.x, body.s, this.ground.y, simDt);
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('highway', now - mark);
      mark = now;
    }
    this.hudStepCounter++;
    if (this.hudStepCounter % SIM.HUD_PUBLISH_STEP_INTERVAL === 0) {
      this.publish({ hud: this.buildHud() });
    }
    if (prof) {
      this.perfMonitor.addBucket('hud', performance.now() - mark);
    }

    if (wasEnding) {
      this.slowMoTimer -= dt;
      if (this.slowMoTimer <= 0) this.finalizeRun();
    } else if (this.player.damage <= 0) {
      this.ending = true;
      this.slowMoTimer = BALANCE.run.slowMotionSeconds;
      this.input.clearAll();
      this.eventBus.emit('runEnded', {});
    }
  }

  private finalizeRun(): void {
    this.ending = false;
    this.slowMoTimer = 0;
    this.edgeScrapeStrength = 0;
    this.input.clearAll();
    const summary = this.score.buildSummary(this.saveManager.save.stats.bestScore);
    const save = this.saveManager.applyRunSummary(summary);
    this.saveManager.flush();
    this.publish({
      phase: 'gameover',
      runSummary: summary,
      save,
      hud: this.buildHud(),
      notice: null,
    });
  }

  private readonly handleNearMiss = (side: -1 | 1, x: number, z: number): void => {
    this.score.handleNearMiss();
    this.audio.playNearMiss(side);
    this.eventBus.emit('nearMiss', { side, x, z });
  };

  private readonly handlePlayerHitEvent = (event: GameplayEvents['playerHit']): void => {
    this.score.handlePlayerHit(event.kind, event.damaged, event.damage);
    this.audio.playHit(event.strength, event.kind);
    // Push the camera away from the impact point (event.x is the other object's x).
    const offset = this.player.body.x - event.x;
    const punchDir = Math.abs(offset) > 0.05 ? Math.sign(offset) : 0;
    if (event.kind === 'barrier') {
      if (event.strength > 0.25) this.rig.shake(event.strength * 0.9, punchDir);
    } else if (event.strength > 0.2) {
      this.rig.shake(event.strength * 0.8, punchDir);
    }
  };

  private readonly handleVehicleDentEvent = (event: GameplayEvents['vehicleDent']): void => {
    const impact: DentImpact = {
      x: event.x,
      y: event.y,
      z: event.z,
      nx: event.nx,
      ny: event.ny,
      nz: event.nz,
      strength: event.strength,
    };
    if (event.target === 'player') this.playerVisual.applyDent?.(impact);
    else this.police.applyDent(event.index, impact);
  };

  private readonly handlePoliceDisabledEvent = (event: GameplayEvents['policeDisabled']): void => {
    this.score.handlePoliceDisabled();
    this.audio.playTakedown();
    this.eventBus.emit('takedown', { x: event.x, z: event.z });
  };

  private readonly handleCountdownBeepEvent = (event: GameplayEvents['countdownBeep']): void => {
    this.audio.playCountdownBeep(event.final);
  };

  private readonly handleNitroToggleEvent = (event: GameplayEvents['nitroToggle']): void => {
    if (event.active) this.audio.playNitroStart();
  };

  private readonly handleRunEndedEvent = (): void => {
    this.audio.playGameOver();
  };

  private readonly handleCollisionSparksEvent = (
    event: GameplayEvents['collisionSparks'],
  ): void => {
    const relX = event.x - this.player.body.x;
    this.particles.emitSparks(relX, event.z, event.count, event.strength);
  };

  private readonly handleTakedownEvent = (event: GameplayEvents['takedown']): void => {
    const relX = event.x - this.player.body.x;
    this.particles.emitTakedown(relX, event.z);
  };

  private readonly handleNearMissEvent = (event: GameplayEvents['nearMiss']): void => {
    this.particles.emitNearMiss(event.side, event.x, event.z);
  };

  private buildHud(): HudSnapshot {
    const body = this.player.body;
    return {
      speedKmh: Math.round(msToKmh(body.groundSpeed)),
      distanceM: this.player.odometer,
      score: Math.floor(this.score.score),
      combo: this.score.combo,
      comboTimeRatio: this.score.comboTimerRatio,
      nitro: Math.round(this.player.nitro * 10) / 10,
      nitroActive: this.player.nitroActive,
      damage: this.player.damage,
      pursuitStage: this.director.stage,
      activePolice: this.police.activeCount,
      nearestPoliceM: this.police.nearestGap(body.s),
      damageStage: damageStage(this.player.damage),
      scraping: this.edgeScrapeStrength > 0.05 || this.edgeHitFlash > 0,
      bestScore: this.snapshot.save.stats.bestScore,
      popups: this.score.activePopups(),
      countdown: this.countdownCaption(),
    };
  }

  private countdownCaption(): string | null {
    const phase = this.snapshot.phase;
    if (phase === 'countdown') return String(Math.max(1, Math.ceil(this.countdownTimer)));
    if (phase === 'playing' && this.goCaptionTimer > 0) return 'GO';
    return null;
  }

  private resetRunState(): void {
    this.ending = false;
    this.edgeHitFlash = 0;
    this.slowMoTimer = 0;
    this.gameOverBlend = 0;
    this.hudStepCounter = 0;
    this.timeOfDayAccumulator = 0;
    this.countdownTimer = 0;
    this.goCaptionTimer = 0;
    this.lastCountdownCaption = null;
    this.edgeScrapeStrength = 0;
    this.audio.setPaused(false);
    this.director.reset();
    this.traffic.reset();
    this.police.reset();
    this.collisions.reset();
    this.score.reset();
    this.particles.reset();
    this.world.reset(this.world.spawn.x, this.world.spawn.s, this.menuGroundY);
    this.world.sampleGround(this.world.spawn.x, this.world.spawn.s, this.menuGroundY, this.ground);
    this.collisions.setPlayerBounds(null);
    this.playerVisual.reset();
    this.input.clearAll();
    this.currentInput.steer = 0;
    this.currentInput.throttle = 0;
    this.currentInput.brake = 0;
    this.currentInput.handbrake = false;
    this.currentInput.nitro = false;
  }

  private beginRun(): void {
    this.player.reset(this.world.spawn.x, this.world.spawn.s, this.world.spawn.heading);
    this.resetRunState();
    this.countdownTimer = BALANCE.run.countdownSeconds;
    this.publish({ phase: 'countdown', hud: null, runSummary: null, notice: null });
    this.publish({ hud: this.buildHud() });
    const caption = this.countdownCaption();
    if (caption !== null) {
      this.lastCountdownCaption = caption;
      this.eventBus.emit('countdownBeep', { final: false });
    }
  }

  private enterMenu(): void {
    this.player.reset(this.world.spawn.x, this.world.spawn.s, this.world.spawn.heading);
    this.resetRunState();
    this.audio.setPaused(false);
    this.rig.snapToMenu();
    this.publish({ phase: 'menu', hud: null, runSummary: null, notice: null });
  }

  private handleConfirm(): void {
    const phase = this.snapshot.phase;
    if (phase === 'menu' || phase === 'gameover') this.beginRun();
    else if (phase === 'paused') this.beginResumeCountdown();
  }

  private updateSave(patch: Partial<SaveDataV1>): SaveDataV1 {
    return this.saveManager.update(patch);
  }

  private renderFrame(alpha: number, frameDeltaMs: number): void {
    if (this.disposed) return;
    const dtSec = clamp(frameDeltaMs / 1000, 0, SIM.MAX_FRAME_DELTA);

    if (this.snapshot.phase === 'loading') this.updateLoading(dtSec);
    const phase = this.snapshot.phase;
    const reducedMotion = this.reducedMotionQuery.matches;
    const inRun = phase !== 'loading' && phase !== 'menu';
    const prof = this.profiling;
    let mark = prof ? performance.now() : 0;
    const body = this.player.body;
    const interpolatedX = lerp(body.prevX, body.x, alpha);
    const interpolatedS = lerp(body.prevS, body.s, alpha);
    const interpolatedHeading = lerpAngle(body.prevHeading, body.heading, alpha);
    const playerY = this.ground.y;

    let cameraState: CameraState;
    if (inRun) {
      const active = phase === 'playing';
      const visualSpeed = active ? body.speed : 0;
      this.world.setAnchor(interpolatedX, interpolatedS, playerY);
      this.gameOverBlend = approachExp(
        this.gameOverBlend,
        phase === 'gameover' ? 1 : 0,
        dtSec,
        0.25,
      );
      this.playerVisual.update(dtSec, alpha, 0, 0, {
        speed: visualSpeed,
        steer: active ? this.currentInput.steer : 0,
        throttle: active ? this.currentInput.throttle : 0,
        brake: active ? this.currentInput.brake : 0,
        handbrake: active && this.currentInput.handbrake,
        nitroActive: active && this.player.nitroActive,
        damage: this.player.damage,
        heading: interpolatedHeading,
        steeringAngle: body.steeringAngle,
        lateralVelocity: body.lateralVelocity,
        lateralAccel: body.lateralAccel,
        longitudinalAccel: body.longitudinalAccel,
        impactRoll: body.impactRoll,
        impactPitch: body.impactPitch,
      });
      this.traffic.render(alpha, interpolatedX, interpolatedS, playerY);
      this.police.render(alpha, interpolatedX, interpolatedS, playerY, dtSec);
      const velocityAngle =
        body.speed > 1.5 && body.groundSpeed > 2
          ? Math.atan2(body.worldVx, body.worldVs)
          : interpolatedHeading;
      cameraState = {
        mode: phase === 'gameover' ? 'gameover' : 'chase',
        playerX: 0,
        heading: interpolatedHeading,
        velocityAngle,
        speed: active ? body.groundSpeed : 0,
        nitroActive: active && this.player.nitroActive,
        gameOverBlend: this.gameOverBlend,
        reducedMotion,
      };
    } else {
      const menuSpeed = phase === 'menu' ? 40 : 0;
      this.playerVisual.update(dtSec, 1, 0, 0, {
        speed: menuSpeed,
        steer: 0,
        throttle: 0,
        brake: 0,
        handbrake: false,
        nitroActive: false,
        damage: 100,
        heading: 0,
        steeringAngle: 0,
      });
      cameraState = {
        mode: 'menu',
        playerX: 0,
        heading: 0,
        velocityAngle: 0,
        speed: 0,
        nitroActive: false,
        gameOverBlend: 0,
        reducedMotion,
      };
    }

    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('visuals', now - mark);
      mark = now;
    }
    this.rig.update(dtSec, cameraState);
    this.sky.update(this.rig.camera.position);
    this.lighting.update(0);
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('camera', now - mark);
      mark = now;
    }

    this.updateAudio(dtSec, phase);
    if (prof) {
      const now = performance.now();
      this.perfMonitor.addBucket('audio', now - mark);
      mark = now;
    }
    this.renderer.render(this.scene, this.rig.camera);
    if (prof) {
      this.perfMonitor.addBucket('render', performance.now() - mark);
    }

    const adaptiveResult = this.adaptive.sample(frameDeltaMs, dtSec, inRun);
    if (adaptiveResult.scaleChanged) {
      this.renderer.setResolutionScale(this.adaptive.currentScale);
    }
    if (adaptiveResult.qualityStepDown) this.handleAutoQualityStepDown();

    const sample = this.perfMonitor.recordFrame(frameDeltaMs, prof);
    if (sample && this.debugPerf) {
      this.publish({ perf: this.buildPerfSnapshot(sample) });
    }
  }

  /**
   * Fetches and parses the licensed vehicle GLBs. Each model swaps in before the menu opens;
   * on failure its procedural vehicle stays in use.
   */
  private loadPlayerModel(): void {
    this.assetLoader
      .load((progress) => {
        this.assetProgress = progress;
      })
      .then(async (loaded) => {
        if (this.disposed) return;
        const playerData = loaded.models.get('player_pursuit_gt');
        if (playerData) {
          try {
            const model = await parseGltfModel(playerData);
            if (this.disposed) return;
            const next = createPlayerConceptVisual(model, this.blobShadow);
            this.scene.remove(this.playerVisual.root);
            this.playerVisual.dispose();
            this.playerVisual = next;
            this.playerVisualKind = 'gltf';
            this.scene.add(next.root);
            next.setBlobVisible(!GRAPHICS_PROFILES[this.effectiveProfile].shadows);
            next.setNight(this.nightFactor);
            next.reset();
          } catch (error: unknown) {
            if (import.meta.env.DEV) {
              console.warn('[Highway Pursuit] Player GLB unavailable; keeping the procedural car.', error);
            }
          }
        }
        const policeData = loaded.models.get('police_interceptor');
        if (policeData) {
          try {
            const model = await parseGltfModel(policeData);
            if (this.disposed) return;
            this.police.useGltfModel(model);
            this.policeVisualKind = 'gltf';
          } catch (error: unknown) {
            if (import.meta.env.DEV) {
              console.warn('[Highway Pursuit] Police GLB unavailable; keeping the procedural interceptor.', error);
            }
          }
        }
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV) {
          console.warn('[Highway Pursuit] Vehicle GLBs unavailable; keeping procedural vehicles.', error);
        }
      })
      .finally(() => {
        this.assetsSettled = true;
      });
  }

  private updateLoading(dt: number): void {
    const total = 0.75;
    this.loadingElapsed += dt;
    if (this.loadingElapsed >= total && this.assetsSettled) {
      this.renderer.webgl.compile(this.scene, this.rig.camera);
      this.rig.snapToMenu();
      this.world.reset(this.world.spawn.x, this.world.spawn.s, this.menuGroundY);
      this.publish({ phase: 'menu', loading: { progress: 1, label: 'Ready' } });
      return;
    }
    if (this.loadingElapsed >= this.nextLoadingPublish) {
      const waitT = Math.min(1, this.loadingElapsed / total);
      let progress: number;
      let label: string;
      if (!this.assetsSettled) {
        progress = 0.08 + this.assetProgress * 0.82;
        label = 'Loading vehicles...';
      } else {
        progress = 0.9 + waitT * 0.09;
        label = waitT < 0.5 ? 'Building Sikar...' : 'Painting the sunset...';
      }
      this.nextLoadingPublish = this.loadingElapsed + 0.1;
      this.publish({ loading: { progress: round(Math.min(1, progress), 2), label } });
    }
  }

  private buildPerfSnapshot(sample: PerfSample): PerfSnapshot {
    const info = this.renderer.webgl.info;
    const memory = (
      performance as Performance & { memory?: { usedJSHeapSize?: number } }
    ).memory;
    const heapMb =
      memory?.usedJSHeapSize !== undefined ? round(memory.usedJSHeapSize / 1048576, 1) : null;
    return {
      fps: round(sample.fps, 1),
      frameTimeMs: round(sample.frameTimeMs, 2),
      simTimeMs: round(sample.simTimeMs, 2),
      renderScale: round(this.renderer.renderScale, 2),
      pixelRatio: round(this.renderer.pixelRatio, 2),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      activeTraffic: this.traffic.activeCount,
      activePolice: this.police.activeCount,
      activeParticles: this.particles.activeCount,
      qualityStep: this.autoQualityStep,
      profile: this.effectiveProfile,
      heapMb,
    };
  }

  // ---------------------------------------------------------------------------
  // Graphics profiles and adaptive resolution
  // ---------------------------------------------------------------------------

  private applyEffectiveProfile(name: GraphicsProfile): void {
    const config = GRAPHICS_PROFILES[name];
    this.effectiveProfile = name;
    this.scene.fog = new THREE.Fog(
      this.palette.fog,
      config.fogNear,
      config.fogFar * this.palette.fogScale,
    );
    this.renderer.applyProfile(config);
    this.sky.applyProfile(config);
    this.lighting.applyProfile(config);
    this.world.applyProfile(config);
    this.traffic.applyProfile(config);
    this.police.applyProfile(config);
    this.particles.applyProfile(config);
    const showBlob = !config.shadows;
    this.playerVisual.setBlobVisible(showBlob);
    this.traffic.setBlobVisible(showBlob);
    this.police.setBlobVisible(showBlob);
    this.adaptive.reset(config);
    this.renderer.setResolutionScale(this.adaptive.currentScale);
    this.applyTimeOfDay(true);

    // Shadow type / enable changes require materials to recompile.
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material;
      if (Array.isArray(material)) {
        for (const m of material) m.needsUpdate = true;
      } else if (material) {
        material.needsUpdate = true;
      }
    });
  }

  private handleAutoQualityStepDown(): void {
    if (this.profileSetting !== 'auto') return;
    if (this.simElapsed - this.lastAutoStepElapsed < 2) return;
    const lower = nextLowerProfile(this.effectiveProfile);
    if (lower) {
      this.lastAutoStepElapsed = this.simElapsed;
      this.autoQualityStep++;
      this.applyEffectiveProfile(lower);
      return;
    }
    if (this.snapshot.notice === null) {
      this.publish({
        notice: 'Frame rate is low. Choose the Low graphics profile in Settings for a smoother run.',
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Event handlers and helpers
  // ---------------------------------------------------------------------------

  private readonly handleResize = (width: number, height: number): void => {
    this.rig.setAspect(width / height);
  };

  private updateAudio(
    dtSec: number,
    phase: GameSnapshot['phase'],
  ): void {
    if (!this.audio.isInitialized) return;
    const body = this.player.body;
    let nearestDistance: number | null = null;
    let nearestX = 0;
    for (const view of this.police.views) {
      if (!view.active) continue;
      const distance = Math.hypot(view.x - body.x, view.s - body.s);
      if (nearestDistance === null || distance < nearestDistance) {
        nearestDistance = distance;
        nearestX = view.x - body.x;
      }
    }
    this.audio.update(dtSec, {
      mode:
        phase === 'boot' || phase === 'loading'
          ? 'menu'
          : phase,
      speedKmh: msToKmh(body.groundSpeed),
      throttle: this.currentInput.throttle,
      nitroActive: this.player.nitroActive,
      edgeScrape: this.edgeScrapeStrength,
      nearestPoliceDistance: nearestDistance,
      nearestPoliceX: nearestX,
      slip: Math.abs(body.lateralVelocity),
      handbrake: this.currentInput.handbrake,
      brake: this.currentInput.brake,
    });
  }

  /**
   * Applies one time-of-day palette to the sky, lights, fog, exposure, environment map,
   * street lamps, headlights and vehicle lamps. The environment map rebuild is throttled
   * inside EnvironmentMap unless `force` is set.
   */
  private applyTimeOfDay(force: boolean): void {
    const palette = this.palette;
    const config = GRAPHICS_PROFILES[this.effectiveProfile];
    this.sky.setPalette(palette);
    this.lighting.setPalette(palette);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(palette.fog);
      this.scene.fog.near = config.fogNear;
      this.scene.fog.far = config.fogFar * palette.fogScale;
    }
    this.renderer.webgl.setClearColor(palette.fog, 1);
    this.renderer.webgl.toneMappingExposure = palette.exposure;
    this.envMap.update(this.scene, palette, force);
    const night = palette.nightFactor;
    this.nightFactor = night;
    this.world.setNight(night);
    this.police.setNight(night);
    this.traffic.setNight(night);
    this.playerVisual.setNight(night);
    this.headlight.intensity = 130 * night;
  }

  private readonly handleBeforeUnload = (): void => {
    this.saveManager.flush();
  };

  private readonly handleVisibility = (): void => {
    if (this.disposed) return;
    if (document.hidden) {
      if (this.snapshot.phase === 'playing') this.pauseRun();
      this.loop.stop();
      this.perfMonitor.resetWindow();
      this.audio.suspend();
    } else {
      this.loop.start();
      this.audio.resumeContext();
    }
  };

  private readonly handleContextLost = (): void => {
    if (this.disposed) return;
    this.loop.stop();
    this.publish({ contextLost: true });
  };

  private readonly handleContextRestored = (): void => {
    window.location.reload();
  };

  private publish(patch: Partial<GameSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private rejectCommand(command: string): void {
    if (import.meta.env.DEV) {
      console.warn(
        `[Highway Pursuit] Command "${command}" is not available in phase "${this.snapshot.phase}".`,
      );
    }
  }

}

export function createGame(container: HTMLElement): GameEngine {
  const engine = new GameEngine(container);
  const debugPerf = new URLSearchParams(window.location.search).get('debug') === 'perf';
  if (import.meta.env.DEV || debugPerf) {
    (window as Window & { __game?: GameEngine }).__game = engine;
  }
  return engine;
}
