import type { Volumes } from '../../../shared/types';
import { AUDIO } from '../../config/audio';
import { clamp, lerp } from '../../core/math';

export interface AudioFrameParams {
  mode: 'menu' | 'countdown' | 'playing' | 'paused' | 'gameover';
  speedKmh: number;
  throttle: number;
  brake: number;
  nitroActive: boolean;
  edgeScrape: number;
  nearestPoliceDistance: number | null;
  nearestPoliceX: number;
  /** Absolute sideways velocity in m/s, used for tyre screech. */
  slip: number;
  handbrake: boolean;
}

type AudioContextCtor = typeof AudioContext;

/**
 * Fully synthesized audio (TECHNICAL_ARCHITECTURE.md §15): engine, nitro, siren, scrape,
 * crossfading menu/run music and short one-shots. Continuous voices are created once on
 * the first user gesture; update() only writes AudioParams. Runs silently when blocked.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;

  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private nitroSource: AudioBufferSourceNode | null = null;
  private nitroGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPan: StereoPannerNode | null = null;
  private scrapeSource: AudioBufferSourceNode | null = null;
  private scrapeGain: GainNode | null = null;
  private tyreGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private brakeGain: GainNode | null = null;
  private menuMusicGain: GainNode | null = null;
  private runMusicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private volumes: Volumes = { master: 1, music: 1, sfx: 1 };
  private paused = false;
  private unsupported = false;
  private warned = false;
  private sirenTime = 0;
  private sirenHigh = false;
  private musicMode: 'none' | 'menu' | 'run' = 'none';
  private disposed = false;
  private oneShotVoices = 0;
  private continuousVoices = 0;

  get isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  get state(): 'uninitialized' | AudioContextState {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  /** Voice counters for the memory/leak checks (PERFORMANCE_PLAN.md §9). */
  get voiceCounts(): { continuous: number; oneShots: number } {
    return { continuous: this.continuousVoices, oneShots: this.oneShotVoices };
  }

  get isInitialized(): boolean {
    return this.ctx !== null;
  }

  unlock(): void {
    if (this.disposed) return;
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  setVolumes(volumes: Volumes): void {
    this.volumes = { ...volumes };
    this.applyBusGains();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyBusGains();
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend().catch(() => {});
  }

  resumeContext(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
  }

  /** Call every rendered frame. Safe before init: it does nothing until unlocked. */
  update(dt: number, params: AudioFrameParams): void {
    const ctx = this.ctx;
    if (!ctx || !this.engineGain || !this.engineOscA || !this.engineOscB || !this.engineFilter) {
      return;
    }
    if (ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const ramp = AUDIO.engine.paramRamp;
    const playing = params.mode === 'playing';

    // Simulated gearbox: rpm rises through each gear and drops on every upshift.
    const gears = AUDIO.engine.gears;
    const kmh = Math.max(0, params.speedKmh);
    let gear = 0;
    while (gear < gears.length - 2 && kmh > gears[gear + 1]) gear++;
    const gearSpan = gears[gear + 1] - gears[gear];
    const inGear = gearSpan > 0 ? clamp((kmh - gears[gear]) / gearSpan, 0, 1) : 0;
    const ratio = clamp((gear + inGear) / (gears.length - 1), 0, 1);
    const revLoad = params.throttle > 0.1 && playing ? 0.06 : 0;
    const rpmRatio = clamp(ratio + revLoad, 0, 1);
    const fundamental = lerp(AUDIO.engine.idleHz, AUDIO.engine.maxHz, rpmRatio);
    this.engineOscA.frequency.setTargetAtTime(fundamental, now, ramp);
    this.engineOscB.frequency.setTargetAtTime(fundamental * 2.01, now, ramp);
    this.engineFilter.frequency.setTargetAtTime(
      lerp(AUDIO.engine.idleCutoffHz, AUDIO.engine.maxCutoffHz, ratio),
      now,
      ramp,
    );
    const engineLevel = playing
      ? lerp(AUDIO.engine.minGain, AUDIO.engine.maxGain, clamp(params.throttle, 0, 1)) +
        (params.nitroActive ? AUDIO.engine.nitroBoostGain : 0) +
        ratio * 0.015
      : params.mode === 'countdown'
        ? AUDIO.engine.idleGain
        : 0;
    this.engineGain.gain.setTargetAtTime(engineLevel, now, ramp);

    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(
        playing && params.nitroActive ? AUDIO.nitro.gain : 0,
        now,
        ramp,
      );
    }
    if (this.scrapeGain) {
      this.scrapeGain.gain.setTargetAtTime(
        playing ? AUDIO.scrape.gain * clamp(params.edgeScrape, 0, 1) : 0,
        now,
        ramp,
      );
    }
    const speedRatio = clamp(params.speedKmh / 260, 0, 1);
    if (this.tyreGain) {
      const slip = Math.abs(params.slip);
      const braking = params.brake > 0.5;
      const sliding =
        params.handbrake
          ? params.speedKmh > AUDIO.tyre.minHandbrakeSpeedKmh
          : slip > AUDIO.tyre.minSlipMs;
      const screech =
        playing && params.speedKmh > AUDIO.tyre.minSpeedKmh && sliding && !braking
          ? clamp(
              params.handbrake
                ? 0.85
                : (slip - AUDIO.tyre.minSlipMs) / (AUDIO.tyre.maxSlipMs - AUDIO.tyre.minSlipMs),
              0,
              1,
            ) * (0.4 + 0.6 * speedRatio)
          : 0;
      this.tyreGain.gain.setTargetAtTime(AUDIO.tyre.gain * screech, now, ramp);
    }
    if (this.brakeGain) {
      const braking = playing && params.brake > 0.1 && params.speedKmh > 20 && params.nitroActive === false;
      this.brakeGain.gain.setTargetAtTime(
        braking ? AUDIO.brake.gain * clamp(params.brake, 0, 1) * (0.5 + 0.5 * speedRatio) : 0,
        now,
        ramp,
      );
    }
    if (this.windGain) {
      const wind = playing ? AUDIO.wind.gain + AUDIO.wind.maxGain * speedRatio * speedRatio : 0;
      this.windGain.gain.setTargetAtTime(wind, now, ramp);
    }

    if (this.sirenOsc && this.sirenGain && this.sirenPan) {
      const audible = playing && params.nearestPoliceDistance !== null;
      if (audible && params.nearestPoliceDistance !== null) {
        this.sirenTime += dt;
        if (this.sirenTime >= AUDIO.siren.toggleSeconds) {
          this.sirenTime -= AUDIO.siren.toggleSeconds;
          this.sirenHigh = !this.sirenHigh;
          this.sirenOsc.frequency.setTargetAtTime(
            this.sirenHigh ? AUDIO.siren.highHz : AUDIO.siren.lowHz,
            now,
            ramp,
          );
        }
        const proximity = clamp(
          1 - params.nearestPoliceDistance / AUDIO.siren.maxDistance,
          0,
          1,
        );
        this.sirenGain.gain.setTargetAtTime(proximity * AUDIO.siren.gain, now, ramp);
        this.sirenPan.pan.setTargetAtTime(
          clamp(params.nearestPoliceX / AUDIO.siren.panSpanMeters, -1, 1) * AUDIO.siren.panWidth,
          now,
          ramp,
        );
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, ramp);
      }
    }

    const targetMusic: 'menu' | 'run' | null =
      params.mode === 'menu' || params.mode === 'gameover'
        ? 'menu'
        : params.mode === 'countdown' || params.mode === 'playing'
          ? 'run'
          : null;
    if (targetMusic !== null && targetMusic !== this.musicMode) {
      this.setMusicMode(targetMusic);
    }
  }

  playHit(strength: number, kind: 'traffic' | 'police' | 'nitroRam' | 'barrier'): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const level = clamp(strength, 0.25, 1);
    const isRam = kind === 'nitroRam';
    if (kind === 'barrier') {
      // Metallic scrape plus a low body thump for concrete and steel barriers.
      this.noiseBurst({
        start: now,
        duration: 0.24,
        filterType: 'bandpass',
        filterHz: 1500,
        filterToHz: 620,
        q: 2.1,
        gain: AUDIO.sfx.hitGain * level * 0.85,
      });
      this.toneBurst({
        start: now,
        type: 'triangle',
        fromHz: 104,
        toHz: 46,
        duration: 0.22,
        gain: AUDIO.sfx.hitGain * level * 0.7,
      });
      return;
    }
    this.noiseBurst({
      start: now,
      duration: AUDIO.sfx.hitSeconds,
      filterType: 'lowpass',
      filterHz: isRam ? 900 : 520,
      q: 0.7,
      gain: (isRam ? AUDIO.sfx.ramGain : AUDIO.sfx.hitGain) * level,
    });
    this.toneBurst({
      start: now,
      type: 'sine',
      fromHz: isRam ? 120 : AUDIO.sfx.hitThumpHz,
      toHz: 40,
      duration: AUDIO.sfx.hitSeconds,
      gain: AUDIO.sfx.hitGain * level * 0.8,
    });
  }

  playNearMiss(side: -1 | 1): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.sfxBus) return;
    const now = ctx.currentTime;
    const pan = ctx.createStereoPanner();
    pan.pan.setValueAtTime(side * 0.65, now);
    pan.connect(this.sfxBus);
    this.noiseBurst({
      start: now,
      duration: AUDIO.sfx.nearMissSeconds,
      filterType: 'bandpass',
      filterHz: 900,
      filterToHz: 2600,
      q: 1.2,
      gain: AUDIO.sfx.nearMissGain,
      output: pan,
    });
  }

  playNitroStart(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.noiseBurst({
      start: now,
      duration: 0.32,
      filterType: 'bandpass',
      filterHz: 650,
      filterToHz: 1900,
      q: 0.9,
      gain: AUDIO.sfx.nitroStartGain,
    });
  }

  playTakedown(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.noiseBurst({
      start: now,
      duration: AUDIO.sfx.takedownSeconds,
      filterType: 'bandpass',
      filterHz: 1800,
      filterToHz: 400,
      q: 0.9,
      gain: AUDIO.sfx.takedownGain,
    });
    this.toneBurst({
      start: now,
      type: 'sawtooth',
      fromHz: 200,
      toHz: 55,
      duration: AUDIO.sfx.takedownSeconds,
      gain: AUDIO.sfx.takedownGain,
    });
  }

  playCountdownBeep(final: boolean): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.toneBurst({
      start: now,
      type: 'square',
      fromHz: final ? AUDIO.sfx.countdownFinalHz : AUDIO.sfx.countdownHz,
      toHz: final ? AUDIO.sfx.countdownFinalHz : AUDIO.sfx.countdownHz,
      duration: final ? 0.35 : 0.12,
      gain: final ? AUDIO.sfx.countdownFinalGain : AUDIO.sfx.countdownGain,
    });
  }

  playGameOver(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    this.toneBurst({
      start: ctx.currentTime,
      type: 'sawtooth',
      fromHz: 220,
      toHz: 82,
      duration: 0.6,
      gain: AUDIO.sfx.gameOverGain,
    });
  }

  playUiClick(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;
    this.toneBurst({
      start: ctx.currentTime,
      type: 'triangle',
      fromHz: 700,
      toHz: 480,
      duration: 0.055,
      gain: AUDIO.sfx.uiClickGain,
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const ctx = this.ctx;
    this.ctx = null;
    if (!ctx) return;
    try {
      if (ctx.state !== 'closed') void ctx.close().catch(() => {});
    } catch {
      // Ignore close failures during teardown.
    }
  }

  // ---------------------------------------------------------------------------
  // Graph construction (once)
  // ---------------------------------------------------------------------------

  private init(): void {
    if (this.ctx || this.unsupported) return;
    const ctor: AudioContextCtor | undefined =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    if (!ctor) {
      this.unsupported = true;
      this.warnOnce();
      return;
    }
    let ctx: AudioContext;
    try {
      ctx = new ctor();
    } catch {
      this.unsupported = true;
      this.warnOnce();
      return;
    }
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.connect(this.master);

    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = noise;

    // Engine.
    this.engineOscA = ctx.createOscillator();
    this.engineOscA.type = 'sawtooth';
    this.engineOscA.frequency.value = AUDIO.engine.idleHz;
    this.engineOscB = ctx.createOscillator();
    this.engineOscB.type = 'sawtooth';
    this.engineOscB.frequency.value = AUDIO.engine.idleHz * 2.01;
    this.engineOscB.detune.value = 7;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = AUDIO.engine.idleCutoffHz;
    this.engineFilter.Q.value = 0.8;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOscA.connect(this.engineFilter);
    this.engineOscB.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxBus);
    this.engineOscA.start();
    this.engineOscB.start();

    // Nitro hiss.
    this.nitroSource = ctx.createBufferSource();
    this.nitroSource.buffer = noise;
    this.nitroSource.loop = true;
    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.value = AUDIO.nitro.centerHz;
    nitroFilter.Q.value = AUDIO.nitro.q;
    this.nitroGain = ctx.createGain();
    this.nitroGain.gain.value = 0;
    this.nitroSource.connect(nitroFilter);
    nitroFilter.connect(this.nitroGain);
    this.nitroGain.connect(this.sfxBus);
    this.nitroSource.start();

    // Siren.
    this.sirenOsc = ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = AUDIO.siren.lowHz;
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenPan = ctx.createStereoPanner();
    this.sirenOsc.connect(this.sirenGain);
    this.sirenGain.connect(this.sirenPan);
    this.sirenPan.connect(this.sfxBus);
    this.sirenOsc.start();

    // Tire / wall scrape.
    this.scrapeSource = ctx.createBufferSource();
    this.scrapeSource.buffer = noise;
    this.scrapeSource.loop = true;
    const scrapeFilter = ctx.createBiquadFilter();
    scrapeFilter.type = 'bandpass';
    scrapeFilter.frequency.value = AUDIO.scrape.centerHz;
    scrapeFilter.Q.value = AUDIO.scrape.q;
    this.scrapeGain = ctx.createGain();
    this.scrapeGain.gain.value = 0;
    this.scrapeSource.connect(scrapeFilter);
    scrapeFilter.connect(this.scrapeGain);
    this.scrapeGain.connect(this.sfxBus);
    this.scrapeSource.start();

    // Tyre screech under hard steering at speed.
    const tyreSource = ctx.createBufferSource();
    tyreSource.buffer = noise;
    tyreSource.loop = true;
    const tyreFilter = ctx.createBiquadFilter();
    tyreFilter.type = 'bandpass';
    tyreFilter.frequency.value = AUDIO.tyre.centerHz;
    tyreFilter.Q.value = AUDIO.tyre.q;
    this.tyreGain = ctx.createGain();
    this.tyreGain.gain.value = 0;
    tyreSource.connect(tyreFilter);
    tyreFilter.connect(this.tyreGain);
    this.tyreGain.connect(this.sfxBus);
    tyreSource.start();

    // Brake hiss/shudder.
    const brakeSource = ctx.createBufferSource();
    brakeSource.buffer = noise;
    brakeSource.loop = true;
    const brakeFilter = ctx.createBiquadFilter();
    brakeFilter.type = 'lowpass';
    brakeFilter.frequency.value = AUDIO.brake.cutoffHz;
    brakeFilter.Q.value = 0.7;
    this.brakeGain = ctx.createGain();
    this.brakeGain.gain.value = 0;
    brakeSource.connect(brakeFilter);
    brakeFilter.connect(this.brakeGain);
    this.brakeGain.connect(this.sfxBus);
    brakeSource.start();

    // Wind and road ambience that rises with speed.
    const windSource = ctx.createBufferSource();
    windSource.buffer = noise;
    windSource.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = AUDIO.wind.cutoffHz;
    windFilter.Q.value = 0.5;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSource.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxBus);
    windSource.start();

    // Music: two synthesized layers crossfaded by mode.
    this.menuMusicGain = ctx.createGain();
    this.menuMusicGain.gain.value = 0;
    this.menuMusicGain.connect(this.musicBus);
    const menuFilter = ctx.createBiquadFilter();
    menuFilter.type = 'lowpass';
    menuFilter.frequency.value = 760;
    menuFilter.connect(this.menuMusicGain);
    for (let i = 0; i < AUDIO.music.menuPadHz.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.value = AUDIO.music.menuPadHz[i];
      osc.detune.value = i === 1 ? -6 : i === 2 ? 5 : 0;
      const level = ctx.createGain();
      level.gain.value = 0.4 / (i + 1);
      osc.connect(level);
      level.connect(menuFilter);
      osc.start();
    }

    this.runMusicGain = ctx.createGain();
    this.runMusicGain.gain.value = 0;
    this.runMusicGain.connect(this.musicBus);
    const runFilter = ctx.createBiquadFilter();
    runFilter.type = 'lowpass';
    runFilter.frequency.value = 420;
    runFilter.connect(this.runMusicGain);
    const bass = ctx.createOscillator();
    bass.type = 'sawtooth';
    bass.frequency.value = AUDIO.music.runBassHz;
    bass.connect(runFilter);
    bass.start();
    const pad = ctx.createOscillator();
    pad.type = 'triangle';
    pad.frequency.value = AUDIO.music.runPadHz;
    pad.detune.value = 4;
    const padLevel = ctx.createGain();
    padLevel.gain.value = 0.3;
    pad.connect(padLevel);
    padLevel.connect(runFilter);
    pad.start();
    // Bass pulse: an LFO node drives the filter cutoff for a steady rhythm (no scheduler).
    const pulse = ctx.createOscillator();
    pulse.type = 'sine';
    pulse.frequency.value = AUDIO.music.runPulseHz;
    const pulseDepth = ctx.createGain();
    pulseDepth.gain.value = 260;
    pulse.connect(pulseDepth);
    pulseDepth.connect(runFilter.frequency);
    pulse.start();

    // 2 engine oscillators + nitro source + siren + scrape + tyre + brake + wind
    // + 3 menu pads + 3 run voices.
    this.continuousVoices = 15;
    this.applyBusGains();
  }

  private readyCtx(): AudioContext | null {
    if (!this.ctx) {
      this.unlock();
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  private warnOnce(): void {
    if (this.warned) return;
    this.warned = true;
    console.warn('[Highway Pursuit] Audio is not available; running silently.');
  }

  private applyBusGains(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.sfxBus || !this.musicBus) return;
    const now = ctx.currentTime;
    const duck = this.paused ? AUDIO.pauseDuckLevel : 1;
    this.master.gain.setTargetAtTime(this.volumes.master, now, AUDIO.masterRamp);
    this.sfxBus.gain.setTargetAtTime(this.volumes.sfx * duck, now, AUDIO.pauseDuckRamp);
    this.musicBus.gain.setTargetAtTime(this.volumes.music * duck, now, AUDIO.pauseDuckRamp);
  }

  private setMusicMode(mode: 'menu' | 'run'): void {
    const ctx = this.ctx;
    if (!ctx || !this.menuMusicGain || !this.runMusicGain) return;
    this.musicMode = mode;
    const now = ctx.currentTime;
    const end = now + AUDIO.musicCrossfadeSeconds;
    this.menuMusicGain.gain.cancelScheduledValues(now);
    this.menuMusicGain.gain.setValueAtTime(this.menuMusicGain.gain.value, now);
    this.menuMusicGain.gain.linearRampToValueAtTime(
      mode === 'menu' ? AUDIO.music.menuGain : 0,
      end,
    );
    this.runMusicGain.gain.cancelScheduledValues(now);
    this.runMusicGain.gain.setValueAtTime(this.runMusicGain.gain.value, now);
    this.runMusicGain.gain.linearRampToValueAtTime(mode === 'run' ? AUDIO.music.runGain : 0, end);
  }

  // ---------------------------------------------------------------------------
  // One-shot voices (temporary chains disconnected on ended)
  // ---------------------------------------------------------------------------

  private toneBurst(options: {
    start: number;
    type: OscillatorType;
    fromHz: number;
    toHz: number;
    duration: number;
    gain: number;
  }): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = options.type;
    osc.frequency.setValueAtTime(options.fromHz, options.start);
    if (options.toHz !== options.fromHz) {
      osc.frequency.exponentialRampToValueAtTime(options.toHz, options.start + options.duration);
    }
    env.gain.setValueAtTime(0.0001, options.start);
    env.gain.linearRampToValueAtTime(options.gain, options.start + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, options.start + options.duration);
    osc.connect(env);
    env.connect(this.sfxBus);
    this.oneShotVoices++;
    osc.onended = () => {
      this.oneShotVoices = Math.max(0, this.oneShotVoices - 1);
      osc.disconnect();
      env.disconnect();
    };
    osc.start(options.start);
    osc.stop(options.start + options.duration + 0.02);
  }

  private noiseBurst(options: {
    start: number;
    duration: number;
    filterType: BiquadFilterType;
    filterHz: number;
    filterToHz?: number;
    q: number;
    gain: number;
    output?: AudioNode;
  }): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType;
    filter.frequency.setValueAtTime(options.filterHz, options.start);
    if (options.filterToHz !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        options.filterToHz,
        options.start + options.duration,
      );
    }
    filter.Q.value = options.q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, options.start);
    env.gain.linearRampToValueAtTime(options.gain, options.start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, options.start + options.duration);
    src.connect(filter);
    filter.connect(env);
    env.connect(options.output ?? this.sfxBus);
    this.oneShotVoices++;
    src.onended = () => {
      this.oneShotVoices = Math.max(0, this.oneShotVoices - 1);
      src.disconnect();
      filter.disconnect();
      env.disconnect();
      options.output?.disconnect();
    };
    src.start(options.start);
    src.stop(options.start + options.duration + 0.02);
  }
}
