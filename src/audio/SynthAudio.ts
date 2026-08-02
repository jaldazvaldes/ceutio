export type SynthCue =
  | 'ui'
  | 'shot'
  | 'hit'
  | 'infiltration'
  | 'repair'
  | 'ability'
  | 'wave'
  | 'gameover';

export type ShotVoice = 'vigia' | 'bastion' | 'alboran' | 'nexo';
export type AbilityVoice = 'emp' | 'barrier' | 'emergency-repair';

export interface SynthAudioOptions {
  readonly muted?: boolean;
  readonly volume?: number;
  readonly maxVoices?: number;
}

export interface CueOptions {
  /** Relative cue gain, normally 0-1. Values up to 2 are accepted. */
  readonly gain?: number;
  /** Frequency multiplier, clamped to a musically useful range. */
  readonly pitch?: number;
}

export interface PlayCueOptions extends CueOptions {
  readonly variant?: ShotVoice | AbilityVoice;
}

export interface AmbienceOptions {
  readonly gain?: number;
}

type AudioContextConstructor = new (options?: AudioContextOptions) => AudioContext;

interface WindowWithLegacyAudio extends Window {
  readonly webkitAudioContext?: AudioContextConstructor;
}

interface AudioGraph {
  readonly context: AudioContext;
  readonly input: GainNode;
  readonly master: GainNode;
  readonly compressor: DynamicsCompressorNode;
}

interface LoopHandle {
  readonly sources: readonly OscillatorNode[];
  readonly nodes: readonly AudioNode[];
  readonly gain: GainNode;
  stopping: boolean;
}

interface ToneSpec {
  readonly when: number;
  readonly duration: number;
  readonly frequency: number;
  readonly endFrequency?: number;
  readonly volume: number;
  readonly attack?: number;
  readonly type?: OscillatorType;
  readonly detune?: number;
}

interface NoiseSpec {
  readonly when: number;
  readonly duration: number;
  readonly volume: number;
  readonly filterType?: BiquadFilterType;
  readonly frequency?: number;
  readonly endFrequency?: number;
}

const AMBIENCE_LOOP_ID = 'mediterranean-ambience';
const MIN_GAIN = 0.0001;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function audioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const audioWindow = window as WindowWithLegacyAudio;
  return window.AudioContext ?? audioWindow.webkitAudioContext ?? null;
}

/**
 * Procedural CEUTIO sound bank. It never throws when audio is unavailable or
 * locked: unlock and play methods report success instead. Call unlock from a
 * trusted pointer/keyboard event, and dispose when the Phaser game is destroyed.
 */
export class SynthAudio {
  private graph: AudioGraph | null = null;
  private unlockPromise: Promise<boolean> | null = null;
  private readonly activeSources = new Set<AudioScheduledSourceNode>();
  private readonly loops = new Map<string, LoopHandle>();
  private noiseBuffer: AudioBuffer | null = null;
  private mutedState: boolean;
  private volumeState: number;
  private readonly maxVoices: number;

  public constructor(options: SynthAudioOptions = {}) {
    this.mutedState = options.muted ?? false;
    this.volumeState = clamp(options.volume ?? 0.72, 0, 1);
    this.maxVoices = Math.max(4, Math.round(options.maxVoices ?? 32));
  }

  public static isSupported(): boolean {
    return audioContextConstructor() !== null;
  }

  public get supported(): boolean {
    return SynthAudio.isSupported();
  }

  public get unlocked(): boolean {
    return this.graph?.context.state === 'running';
  }

  public get muted(): boolean {
    return this.mutedState;
  }

  public get volume(): number {
    return this.volumeState;
  }

  public get activeLoopCount(): number {
    return this.loops.size;
  }

  /** Idempotent across simultaneous input listeners. */
  public unlock(): Promise<boolean> {
    if (!this.ensureGraph()) {
      return Promise.resolve(false);
    }
    const graph = this.graph;
    if (graph === null) {
      return Promise.resolve(false);
    }
    if (graph.context.state === 'running') {
      return Promise.resolve(true);
    }
    if (graph.context.state === 'closed') {
      return Promise.resolve(false);
    }
    if (this.unlockPromise !== null) {
      return this.unlockPromise;
    }

    const pending = graph.context
      .resume()
      .then(() => graph.context.state === 'running')
      .catch(() => false);
    this.unlockPromise = pending;
    void pending.finally(() => {
      if (this.unlockPromise === pending) {
        this.unlockPromise = null;
      }
    });
    return pending;
  }

  public async suspend(): Promise<boolean> {
    const context = this.graph?.context;
    if (context === undefined || context.state === 'closed') {
      return false;
    }
    if (context.state === 'suspended') {
      return true;
    }
    try {
      await context.suspend();
      return true;
    } catch {
      return false;
    }
  }

  public setMuted(muted: boolean): void {
    this.mutedState = muted;
    this.applyMasterLevel(false);
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.mutedState);
    return this.mutedState;
  }

  public setVolume(volume: number): void {
    this.volumeState = clamp(volume, 0, 1);
    this.applyMasterLevel(false);
  }

  public play(cue: SynthCue, options: PlayCueOptions = {}): boolean {
    const graph = this.readyGraph();
    if (graph === null || this.activeSources.size >= this.maxVoices) {
      return false;
    }

    const gain = clamp(options.gain ?? 1, 0, 2);
    const pitch = clamp(options.pitch ?? 1, 0.5, 2);
    const start = graph.context.currentTime + 0.006;

    switch (cue) {
      case 'ui':
        this.composeUi(graph, start, gain, pitch);
        break;
      case 'shot':
        this.composeShot(graph, start, gain, pitch, this.shotVoice(options.variant));
        break;
      case 'hit':
        this.composeHit(graph, start, gain, pitch);
        break;
      case 'infiltration':
        this.composeInfiltration(graph, start, gain, pitch);
        break;
      case 'repair':
        this.composeRepair(graph, start, gain, pitch);
        break;
      case 'ability':
        this.composeAbility(graph, start, gain, pitch, this.abilityVoice(options.variant));
        break;
      case 'wave':
        this.composeWave(graph, start, gain, pitch);
        break;
      case 'gameover':
        this.composeGameOver(graph, start, gain, pitch);
        break;
    }
    return true;
  }

  public playUi(options: CueOptions = {}): boolean {
    return this.play('ui', options);
  }

  public playShot(voice: ShotVoice = 'vigia', options: CueOptions = {}): boolean {
    return this.play('shot', { ...options, variant: voice });
  }

  public playHit(options: CueOptions = {}): boolean {
    return this.play('hit', options);
  }

  public playInfiltration(options: CueOptions = {}): boolean {
    return this.play('infiltration', options);
  }

  public playRepair(options: CueOptions = {}): boolean {
    return this.play('repair', options);
  }

  public playAbility(voice: AbilityVoice = 'emp', options: CueOptions = {}): boolean {
    return this.play('ability', { ...options, variant: voice });
  }

  public playWave(options: CueOptions = {}): boolean {
    return this.play('wave', options);
  }

  public playGameOver(options: CueOptions = {}): boolean {
    return this.play('gameover', options);
  }

  /**
   * Starts one quiet continuous harbor drone. Repeated calls are ignored until
   * the previous loop has fully faded and stopped, preventing restart stacking.
   */
  public startAmbience(options: AmbienceOptions = {}): boolean {
    const graph = this.readyGraph();
    if (graph === null || this.loops.has(AMBIENCE_LOOP_ID)) {
      return false;
    }

    const now = graph.context.currentTime;
    const gain = graph.context.createGain();
    const filter = graph.context.createBiquadFilter();
    const low = graph.context.createOscillator();
    const fifth = graph.context.createOscillator();
    const movement = graph.context.createOscillator();
    const movementDepth = graph.context.createGain();

    gain.gain.setValueAtTime(MIN_GAIN, now);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(MIN_GAIN, clamp(options.gain ?? 0.08, 0, 0.25)),
      now + 0.8,
    );
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.Q.setValueAtTime(0.7, now);

    low.type = 'sine';
    low.frequency.setValueAtTime(55, now);
    fifth.type = 'triangle';
    fifth.frequency.setValueAtTime(82.5, now);
    fifth.detune.setValueAtTime(-7, now);
    movement.type = 'sine';
    movement.frequency.setValueAtTime(0.075, now);
    movementDepth.gain.setValueAtTime(0.018, now);

    low.connect(filter);
    fifth.connect(filter);
    filter.connect(gain);
    movement.connect(movementDepth);
    movementDepth.connect(gain.gain);
    gain.connect(graph.input);

    const sources = [low, fifth, movement] as const;
    const nodes: AudioNode[] = [low, fifth, movement, movementDepth, filter, gain];
    const handle: LoopHandle = { sources, nodes, gain, stopping: false };
    this.loops.set(AMBIENCE_LOOP_ID, handle);

    low.addEventListener(
      'ended',
      () => {
        const current = this.loops.get(AMBIENCE_LOOP_ID);
        if (current !== handle) {
          return;
        }
        this.loops.delete(AMBIENCE_LOOP_ID);
        this.disconnectNodes(handle.nodes);
      },
      { once: true },
    );
    for (const source of sources) {
      source.start(now);
    }
    return true;
  }

  public stopAmbience(fadeSeconds = 0.2): boolean {
    return this.stopLoop(AMBIENCE_LOOP_ID, fadeSeconds);
  }

  public stopAllLoops(fadeSeconds = 0.1): void {
    for (const id of Array.from(this.loops.keys())) {
      this.stopLoop(id, fadeSeconds);
    }
  }

  public stopAllOneShots(): void {
    for (const source of Array.from(this.activeSources)) {
      try {
        source.stop();
      } catch {
        // A scheduled source can already have ended between iteration and stop.
      }
    }
    this.activeSources.clear();
  }

  public stopAll(fadeSeconds = 0.1): void {
    this.stopAllLoops(fadeSeconds);
    this.stopAllOneShots();
  }

  public async dispose(): Promise<void> {
    const context = this.graph?.context;
    this.stopAllLoops(0);
    this.stopAllOneShots();
    this.loops.clear();
    this.graph = null;
    this.noiseBuffer = null;
    this.unlockPromise = null;

    if (context !== undefined && context.state !== 'closed') {
      try {
        await context.close();
      } catch {
        // Closing audio is best-effort during page/game teardown.
      }
    }
  }

  private ensureGraph(): boolean {
    if (this.graph !== null) {
      return this.graph.context.state !== 'closed';
    }
    const Constructor = audioContextConstructor();
    if (Constructor === null) {
      return false;
    }

    try {
      const context = new Constructor({ latencyHint: 'interactive' });
      const input = context.createGain();
      const compressor = context.createDynamicsCompressor();
      const master = context.createGain();

      compressor.threshold.setValueAtTime(-18, context.currentTime);
      compressor.knee.setValueAtTime(12, context.currentTime);
      compressor.ratio.setValueAtTime(5, context.currentTime);
      compressor.attack.setValueAtTime(0.005, context.currentTime);
      compressor.release.setValueAtTime(0.14, context.currentTime);
      master.gain.setValueAtTime(this.mutedState ? 0 : this.volumeState, context.currentTime);

      input.connect(compressor);
      compressor.connect(master);
      master.connect(context.destination);
      this.graph = { context, input, compressor, master };
      return true;
    } catch {
      this.graph = null;
      return false;
    }
  }

  private readyGraph(): AudioGraph | null {
    const graph = this.graph;
    return graph?.context.state === 'running' ? graph : null;
  }

  private applyMasterLevel(immediate: boolean): void {
    const graph = this.graph;
    if (graph === null || graph.context.state === 'closed') {
      return;
    }
    const now = graph.context.currentTime;
    const target = this.mutedState ? 0 : this.volumeState;
    graph.master.gain.cancelScheduledValues(now);
    graph.master.gain.setValueAtTime(graph.master.gain.value, now);
    if (immediate) {
      graph.master.gain.setValueAtTime(target, now);
    } else {
      graph.master.gain.linearRampToValueAtTime(target, now + 0.025);
    }
  }

  private trackSource(source: AudioScheduledSourceNode, nodes: readonly AudioNode[]): boolean {
    if (this.activeSources.size >= this.maxVoices) {
      this.disconnectNodes(nodes);
      return false;
    }
    this.activeSources.add(source);
    source.addEventListener(
      'ended',
      () => {
        this.activeSources.delete(source);
        this.disconnectNodes(nodes);
      },
      { once: true },
    );
    return true;
  }

  private disconnectNodes(nodes: readonly AudioNode[]): void {
    for (const node of nodes) {
      try {
        node.disconnect();
      } catch {
        // A node may already have been disconnected by context shutdown.
      }
    }
  }

  private scheduleTone(graph: AudioGraph, spec: ToneSpec): boolean {
    const oscillator = graph.context.createOscillator();
    const envelope = graph.context.createGain();
    const duration = Math.max(0.015, spec.duration);
    const attack = clamp(spec.attack ?? 0.006, 0.001, duration * 0.45);
    const end = spec.when + duration;
    const volume = Math.max(MIN_GAIN, spec.volume);

    oscillator.type = spec.type ?? 'sine';
    oscillator.frequency.setValueAtTime(Math.max(20, spec.frequency), spec.when);
    if (spec.endFrequency !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(20, spec.endFrequency),
        end,
      );
    }
    oscillator.detune.setValueAtTime(spec.detune ?? 0, spec.when);
    envelope.gain.setValueAtTime(MIN_GAIN, spec.when);
    envelope.gain.exponentialRampToValueAtTime(volume, spec.when + attack);
    envelope.gain.exponentialRampToValueAtTime(MIN_GAIN, end);
    oscillator.connect(envelope);
    envelope.connect(graph.input);

    if (!this.trackSource(oscillator, [oscillator, envelope])) {
      return false;
    }
    oscillator.start(spec.when);
    oscillator.stop(end + 0.02);
    return true;
  }

  private scheduleNoise(graph: AudioGraph, spec: NoiseSpec): boolean {
    const source = graph.context.createBufferSource();
    const filter = graph.context.createBiquadFilter();
    const envelope = graph.context.createGain();
    const duration = clamp(spec.duration, 0.015, 0.34);
    const end = spec.when + duration;

    source.buffer = this.getNoiseBuffer(graph.context);
    filter.type = spec.filterType ?? 'bandpass';
    filter.frequency.setValueAtTime(Math.max(30, spec.frequency ?? 900), spec.when);
    if (spec.endFrequency !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(30, spec.endFrequency),
        end,
      );
    }
    filter.Q.setValueAtTime(1.2, spec.when);
    envelope.gain.setValueAtTime(Math.max(MIN_GAIN, spec.volume), spec.when);
    envelope.gain.exponentialRampToValueAtTime(MIN_GAIN, end);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(graph.input);

    if (!this.trackSource(source, [source, filter, envelope])) {
      return false;
    }
    source.start(spec.when);
    source.stop(end + 0.01);
    return true;
  }

  private getNoiseBuffer(context: AudioContext): AudioBuffer {
    if (this.noiseBuffer !== null) {
      return this.noiseBuffer;
    }
    const length = Math.ceil(context.sampleRate * 0.36);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let state = 0x6d2b79f5;
    for (let index = 0; index < data.length; index += 1) {
      state = (Math.imul(state ^ (state >>> 15), 1 | state) + 0x6d2b79f5) | 0;
      const unit = ((state ^ (state >>> 14)) >>> 0) / 4_294_967_296;
      data[index] = unit * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private stopLoop(id: string, fadeSeconds: number): boolean {
    const graph = this.graph;
    const handle = this.loops.get(id);
    if (graph === null || handle === undefined || handle.stopping) {
      return false;
    }
    handle.stopping = true;
    const now = graph.context.currentTime;
    const fade = clamp(fadeSeconds, 0, 2);
    const stopAt = now + fade + 0.02;
    handle.gain.gain.cancelScheduledValues(now);
    handle.gain.gain.setValueAtTime(Math.max(MIN_GAIN, handle.gain.gain.value), now);
    handle.gain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + Math.max(0.005, fade));
    for (const source of handle.sources) {
      try {
        source.stop(stopAt);
      } catch {
        // The loop is already stopping; the id stays reserved until onended.
      }
    }
    return true;
  }

  private shotVoice(variant: PlayCueOptions['variant']): ShotVoice {
    return variant === 'bastion' || variant === 'alboran' || variant === 'nexo'
      ? variant
      : 'vigia';
  }

  private abilityVoice(variant: PlayCueOptions['variant']): AbilityVoice {
    return variant === 'barrier' || variant === 'emergency-repair' ? variant : 'emp';
  }

  private composeUi(
    graph: AudioGraph,
    when: number,
    gain: number,
    pitch: number,
  ): void {
    this.scheduleTone(graph, {
      when,
      duration: 0.065,
      frequency: 680 * pitch,
      endFrequency: 940 * pitch,
      volume: 0.055 * gain,
      type: 'sine',
    });
  }

  private composeShot(
    graph: AudioGraph,
    when: number,
    gain: number,
    pitch: number,
    voice: ShotVoice,
  ): void {
    switch (voice) {
      case 'vigia':
        this.scheduleTone(graph, {
          when,
          duration: 0.075,
          frequency: 980 * pitch,
          endFrequency: 360 * pitch,
          volume: 0.07 * gain,
          type: 'square',
        });
        break;
      case 'bastion':
        this.scheduleNoise(graph, {
          when,
          duration: 0.15,
          volume: 0.13 * gain,
          filterType: 'lowpass',
          frequency: 540 * pitch,
          endFrequency: 90 * pitch,
        });
        this.scheduleTone(graph, {
          when,
          duration: 0.17,
          frequency: 145 * pitch,
          endFrequency: 55 * pitch,
          volume: 0.11 * gain,
          type: 'triangle',
        });
        break;
      case 'alboran':
        this.scheduleTone(graph, {
          when,
          duration: 0.2,
          frequency: 410 * pitch,
          endFrequency: 105 * pitch,
          volume: 0.085 * gain,
          type: 'sawtooth',
        });
        this.scheduleNoise(graph, {
          when,
          duration: 0.12,
          volume: 0.06 * gain,
          frequency: 1_400 * pitch,
          endFrequency: 260 * pitch,
        });
        break;
      case 'nexo':
        this.scheduleTone(graph, {
          when,
          duration: 0.14,
          frequency: 620 * pitch,
          endFrequency: 240 * pitch,
          volume: 0.065 * gain,
          type: 'sine',
        });
        this.scheduleTone(graph, {
          when: when + 0.015,
          duration: 0.12,
          frequency: 930 * pitch,
          endFrequency: 360 * pitch,
          volume: 0.035 * gain,
          type: 'triangle',
        });
        break;
    }
  }

  private composeHit(
    graph: AudioGraph,
    when: number,
    gain: number,
    pitch: number,
  ): void {
    this.scheduleNoise(graph, {
      when,
      duration: 0.075,
      volume: 0.08 * gain,
      filterType: 'bandpass',
      frequency: 1_100 * pitch,
      endFrequency: 380 * pitch,
    });
    this.scheduleTone(graph, {
      when,
      duration: 0.08,
      frequency: 180 * pitch,
      endFrequency: 95 * pitch,
      volume: 0.045 * gain,
      type: 'triangle',
    });
  }

  private composeInfiltration(
    graph: AudioGraph,
    when: number,
    gain: number,
    pitch: number,
  ): void {
    for (let index = 0; index < 3; index += 1) {
      this.scheduleTone(graph, {
        when: when + index * 0.095,
        duration: 0.13,
        frequency: (520 - index * 75) * pitch,
        endFrequency: (260 - index * 35) * pitch,
        volume: 0.07 * gain,
        type: 'sawtooth',
      });
    }
  }

  private composeRepair(
    graph: AudioGraph,
    when: number,
    gain: number,
    pitch: number,
  ): void {
    const notes = [440, 554.37, 659.25] as const;
    notes.forEach((frequency, index) => {
      this.scheduleTone(graph, {
        when: when + index * 0.065,
        duration: 0.12,
        frequency: frequency * pitch,
        endFrequency: frequency * 1.025 * pitch,
        volume: 0.055 * gain,
        type: 'triangle',
      });
    });
  }

  private composeAbility(
    graph: AudioGraph,
    when: number,
    gain: number,
    pitch: number,
    voice: AbilityVoice,
  ): void {
    switch (voice) {
      case 'emp':
        this.scheduleNoise(graph, {
          when,
          duration: 0.28,
          volume: 0.1 * gain,
          filterType: 'highpass',
          frequency: 180 * pitch,
          endFrequency: 2_800 * pitch,
        });
        this.scheduleTone(graph, {
          when,
          duration: 0.32,
          frequency: 85 * pitch,
          endFrequency: 520 * pitch,
          volume: 0.08 * gain,
          type: 'sine',
        });
        break;
      case 'barrier':
        this.scheduleTone(graph, {
          when,
          duration: 0.38,
          frequency: 180 * pitch,
          endFrequency: 720 * pitch,
          volume: 0.08 * gain,
          type: 'triangle',
        });
        this.scheduleTone(graph, {
          when: when + 0.04,
          duration: 0.34,
          frequency: 270 * pitch,
          endFrequency: 1_080 * pitch,
          volume: 0.04 * gain,
          type: 'sine',
        });
        break;
      case 'emergency-repair':
        this.composeRepair(graph, when, gain * 1.2, pitch * 0.8);
        this.scheduleTone(graph, {
          when: when + 0.19,
          duration: 0.25,
          frequency: 880 * pitch,
          endFrequency: 1_320 * pitch,
          volume: 0.05 * gain,
          type: 'sine',
        });
        break;
    }
  }

  private composeWave(
    graph: AudioGraph,
    when: number,
    gain: number,
    pitch: number,
  ): void {
    const notes = [196, 293.66, 392] as const;
    notes.forEach((frequency, index) => {
      this.scheduleTone(graph, {
        when: when + index * 0.055,
        duration: 0.42 - index * 0.035,
        frequency: frequency * pitch,
        endFrequency: frequency * 1.015 * pitch,
        volume: (0.07 - index * 0.012) * gain,
        attack: 0.025,
        type: 'triangle',
      });
    });
  }

  private composeGameOver(
    graph: AudioGraph,
    when: number,
    gain: number,
    pitch: number,
  ): void {
    const notes = [329.63, 277.18, 220, 164.81] as const;
    notes.forEach((frequency, index) => {
      this.scheduleTone(graph, {
        when: when + index * 0.18,
        duration: 0.42,
        frequency: frequency * pitch,
        endFrequency: frequency * 0.97 * pitch,
        volume: (0.065 - index * 0.007) * gain,
        attack: 0.02,
        type: index === notes.length - 1 ? 'sine' : 'triangle',
      });
    });
  }
}
