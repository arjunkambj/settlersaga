import {
  createCueGate,
  getCueVariation,
  SOUND_EFFECT_MIX,
  SOUND_EFFECT_PATHS,
  SOUND_EFFECTS,
  type SoundEffect,
} from "@/lib/game/audio-cues";

type AudioContextConstructor = typeof AudioContext;

const FETCH_RETRY_BASE_MS = 1_000;
const FETCH_RETRY_MAX_MS = 30_000;

interface FetchFailure {
  attempts: number;
  retryAt: number;
}

interface EngineState {
  bus: GainNode | null;
  context: AudioContext | null;
  decoded: Map<SoundEffect, AudioBuffer>;
  decoding: Map<SoundEffect, Promise<void>>;
  encoded: Map<SoundEffect, Promise<ArrayBuffer | null>>;
  fallbacks: Map<SoundEffect, HTMLAudioElement>;
  fetchFailures: Map<SoundEffect, FetchFailure>;
  muted: boolean;
  unlockInstalled: boolean;
}

const engine: EngineState = {
  bus: null,
  context: null,
  decoded: new Map(),
  decoding: new Map(),
  encoded: new Map(),
  fallbacks: new Map(),
  fetchFailures: new Map(),
  muted: false,
  unlockInstalled: false,
};
const activeSources = new Set<AudioBufferSourceNode>();
const gate = createCueGate();
const duckListeners = new Set<(holdMs: number) => void>();

function audioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  const webkitWindow = window as Window & { webkitAudioContext?: AudioContextConstructor };
  return window.AudioContext ?? webkitWindow.webkitAudioContext ?? null;
}

function ensureContext(): AudioContext | null {
  if (engine.context) return engine.context;
  const Context = audioContextConstructor();
  if (!Context) return null;
  try {
    const context = new Context({ latencyHint: "interactive" });
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    const bus = context.createGain();
    bus.connect(limiter).connect(context.destination);
    engine.context = context;
    engine.bus = bus;
  } catch {
    return null;
  }
  for (const sound of engine.encoded.keys()) void decode(sound);
  return engine.context;
}

function fetchEncoded(sound: SoundEffect): Promise<ArrayBuffer | null> {
  const cached = engine.encoded.get(sound);
  if (cached) return cached;
  const failure = engine.fetchFailures.get(sound);
  if (failure && performance.now() < failure.retryAt) return Promise.resolve(null);

  const request: Promise<ArrayBuffer | null> = fetch(SOUND_EFFECT_PATHS[sound])
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.arrayBuffer();
    })
    .then((data) => {
      engine.fetchFailures.delete(sound);
      return data;
    })
    .catch(() => {
      if (engine.encoded.get(sound) === request) engine.encoded.delete(sound);
      const attempts = (failure?.attempts ?? 0) + 1;
      const waitMs = Math.min(FETCH_RETRY_BASE_MS * 2 ** (attempts - 1), FETCH_RETRY_MAX_MS);
      engine.fetchFailures.set(sound, { attempts, retryAt: performance.now() + waitMs });
      return null;
    });
  engine.encoded.set(sound, request);
  return request;
}

function decode(sound: SoundEffect): Promise<void> {
  const context = engine.context;
  if (!context || engine.decoded.has(sound)) return Promise.resolve();
  let pending = engine.decoding.get(sound);
  if (!pending) {
    pending = fetchEncoded(sound)
      .then(async (data) => {
        if (!data) {
          engine.decoding.delete(sound);
          return;
        }
        engine.decoded.set(sound, await context.decodeAudioData(data.slice(0)));
      })
      .catch(() => {
        engine.decoding.delete(sound);
      });
    engine.decoding.set(sound, pending);
  }
  return pending;
}

function unlock() {
  const context = ensureContext();
  if (!context) return;
  if (context.state !== "running") {
    void context.resume().catch(() => undefined);
  }
  try {
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, 1, context.sampleRate);
    source.connect(context.destination);
    source.start();
  } catch {}
}

export function installAudioUnlock(): void {
  if (engine.unlockInstalled || typeof document === "undefined") return;
  engine.unlockInstalled = true;
  const onGesture = () => {
    if (!engine.muted && engine.context?.state !== "running") unlock();
  };
  for (const type of ["pointerdown", "keydown", "touchend"]) {
    document.addEventListener(type, onGesture, { capture: true, passive: true });
  }
}

export function preloadSoundEffects(sounds: readonly SoundEffect[] = SOUND_EFFECTS): void {
  if (typeof window === "undefined") return;
  for (const sound of sounds) {
    void fetchEncoded(sound);
    void decode(sound);
  }
}

export function setSoundEffectsMuted(muted: boolean): void {
  if (engine.muted === muted) return;
  engine.muted = muted;
  if (muted) {
    for (const audio of engine.fallbacks.values()) audio.pause();
    for (const source of activeSources) source.stop();
    activeSources.clear();
  }
  const context = engine.context;
  if (!context || context.state === "closed") return;
  if (muted) {
    void context.suspend().catch(() => undefined);
  } else if (context.state !== "running") {
    void context.resume().catch(() => undefined);
  }
}

export function subscribeToMusicDuck(listener: (holdMs: number) => void): () => void {
  duckListeners.add(listener);
  return () => {
    duckListeners.delete(listener);
  };
}

function playFallback(sound: SoundEffect, level: number) {
  let audio = engine.fallbacks.get(sound);
  if (!audio) {
    audio = new Audio(SOUND_EFFECT_PATHS[sound]);
    audio.preload = "auto";
    engine.fallbacks.set(sound, audio);
  }
  audio.currentTime = 0;
  audio.volume = Math.min(1, level);
  void audio.play().catch(() => undefined);
}

export function playSoundEffect(sound: SoundEffect, volume: number): void {
  if (typeof window === "undefined" || engine.muted || volume <= 0) return;
  if (!gate.tryStart(sound, performance.now())) return;

  const { gain, playbackRate } = getCueVariation(sound);
  const level = (Math.min(100, volume) / 100) * gain;
  const { bus, context } = engine;
  const buffer = engine.decoded.get(sound);

  if (context && bus && buffer && context.state === "running") {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = playbackRate;
    const voice = context.createGain();
    voice.gain.value = level;
    source.connect(voice).connect(bus);
    source.addEventListener(
      "ended",
      () => {
        activeSources.delete(source);
        voice.disconnect();
      },
      { once: true },
    );
    source.start();
    activeSources.add(source);
  } else {
    if (context) void decode(sound);
    playFallback(sound, level);
  }

  const { duckMs } = SOUND_EFFECT_MIX[sound];
  if (duckMs > 0) {
    for (const listener of duckListeners) listener(duckMs);
  }
}
