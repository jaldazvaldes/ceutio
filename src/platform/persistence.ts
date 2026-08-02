export const CEUTIO_STORAGE_KEY = 'ceutio:v1';
export const CEUTIO_STORAGE_VERSION = 1 as const;

export interface PersistedStateV1 {
  version: typeof CEUTIO_STORAGE_VERSION;
  bestScore: number;
  maxWave: number;
  audioEnabled: boolean;
  reducedMotion: boolean;
}

export type PersistedStatePatch = Partial<Omit<PersistedStateV1, 'version'>>;

export interface RunRecordResult {
  state: PersistedStateV1;
  isNewBest: boolean;
  isNewMaxWave: boolean;
  persisted: boolean;
}

export interface PersistenceAdapter {
  readonly key: typeof CEUTIO_STORAGE_KEY;
  load(): PersistedStateV1;
  save(state: PersistedStateV1): boolean;
  patch(update: PersistedStatePatch): PersistedStateV1;
  recordRun(score: number, wave: number): RunRecordResult;
  clear(): boolean;
  isAvailable(): boolean;
}

export const DEFAULT_PERSISTED_STATE: Readonly<PersistedStateV1> = Object.freeze({
  version: CEUTIO_STORAGE_VERSION,
  bestScore: 0,
  maxWave: 0,
  audioEnabled: true,
  reducedMotion: false,
});

function copyDefaults(): PersistedStateV1 {
  return { ...DEFAULT_PERSISTED_STATE };
}

function sanitizeCounter(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.trunc(value);
}

function sanitizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function sanitizeState(value: unknown): PersistedStateV1 {
  const fallback = copyDefaults();
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return fallback;

  const record = value as Record<string, unknown>;
  if (record.version !== CEUTIO_STORAGE_VERSION) return fallback;

  return {
    version: CEUTIO_STORAGE_VERSION,
    bestScore: sanitizeCounter(record.bestScore, fallback.bestScore),
    maxWave: sanitizeCounter(record.maxWave, fallback.maxWave),
    audioEnabled: sanitizeBoolean(record.audioEnabled, fallback.audioEnabled),
    reducedMotion: sanitizeBoolean(record.reducedMotion, fallback.reducedMotion),
  };
}

function browserStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Creates a small defensive local persistence boundary. All methods remain
 * usable when storage is disabled: the adapter falls back to an in-memory
 * snapshot and reports failed writes with a boolean.
 */
export function createPersistenceAdapter(storage: Storage | null = browserStorage()): PersistenceAdapter {
  let current = copyDefaults();
  let initialized = false;
  let available = storage !== null;

  const load = (): PersistedStateV1 => {
    if (storage === null) {
      initialized = true;
      available = false;
      return { ...current };
    }

    try {
      const raw = storage.getItem(CEUTIO_STORAGE_KEY);
      current = raw === null ? copyDefaults() : sanitizeState(JSON.parse(raw) as unknown);
      available = true;
    } catch {
      current = initialized ? current : copyDefaults();
      available = false;
    }
    initialized = true;
    return { ...current };
  };

  const ensureLoaded = (): void => {
    if (!initialized) load();
  };

  const save = (state: PersistedStateV1): boolean => {
    current = sanitizeState(state);
    initialized = true;
    if (storage === null) {
      available = false;
      return false;
    }

    try {
      storage.setItem(CEUTIO_STORAGE_KEY, JSON.stringify(current));
      available = true;
      return true;
    } catch {
      available = false;
      return false;
    }
  };

  const patch = (update: PersistedStatePatch): PersistedStateV1 => {
    ensureLoaded();
    const next = sanitizeState({ ...current, ...update, version: CEUTIO_STORAGE_VERSION });
    save(next);
    return { ...current };
  };

  return {
    key: CEUTIO_STORAGE_KEY,
    load,
    save,
    patch,
    recordRun(score: number, wave: number): RunRecordResult {
      ensureLoaded();
      const safeScore = sanitizeCounter(score, 0);
      const safeWave = sanitizeCounter(wave, 0);
      const isNewBest = safeScore > current.bestScore;
      const isNewMaxWave = safeWave > current.maxWave;
      const next: PersistedStateV1 = {
        ...current,
        bestScore: Math.max(current.bestScore, safeScore),
        maxWave: Math.max(current.maxWave, safeWave),
      };
      const persisted = save(next);
      return { state: { ...current }, isNewBest, isNewMaxWave, persisted };
    },
    clear(): boolean {
      current = copyDefaults();
      initialized = true;
      if (storage === null) {
        available = false;
        return false;
      }
      try {
        storage.removeItem(CEUTIO_STORAGE_KEY);
        available = true;
        return true;
      } catch {
        available = false;
        return false;
      }
    },
    isAvailable(): boolean {
      return available;
    },
  };
}
