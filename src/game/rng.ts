const FALLBACK_SEED = 0x6d2b79f5;

export interface RandomResult {
  readonly state: number;
  readonly value: number;
}

export function normalizeSeed(seed: number): number {
  if (!Number.isFinite(seed)) {
    throw new Error('Game seed must be a finite number.');
  }
  const normalized = Math.trunc(seed) >>> 0;
  return normalized === 0 ? FALLBACK_SEED : normalized;
}

/** Mulberry32: compact, deterministic and adequate for gameplay variation. */
export function nextRandom(rngState: number): RandomResult {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let value = nextState;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return {
    state: nextState,
    value: ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296,
  };
}

export function randomInteger(rngState: number, upperExclusive: number): RandomResult {
  if (!Number.isSafeInteger(upperExclusive) || upperExclusive <= 0) {
    throw new Error('Random integer upper bound must be a positive safe integer.');
  }
  const result = nextRandom(rngState);
  return { state: result.state, value: Math.floor(result.value * upperExclusive) };
}

export function deterministicId(prefix: string, seed: number, sequence: number): string {
  return `${prefix}-${seed.toString(36)}-${sequence.toString(36)}`;
}
