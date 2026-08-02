import {
  ENEMY_CONFIG,
  LANE_IDS,
  MAX_ENEMIES_PER_WAVE,
  REST_DURATION,
} from './config';
import { deterministicId, randomInteger } from './rng';
import type {
  Enemy,
  EnemyArchetype,
  GameEvent,
  GameState,
  LaneId,
} from './types';

const WAVE_ARCHETYPES: readonly EnemyArchetype[] = [
  'explorador',
  'asalto',
  'blindado',
  'saboteador',
  'dron',
  'ingeniero',
];

/**
 * The early-game roster deliberately introduces one counter-question at a
 * time: rapid targets, dangerous infiltrators, armour, swarms and finally
 * regeneration. The table is also used to make the pre-wave briefing exact.
 */
const ARCHETYPE_WEIGHTS: readonly (readonly number[])[] = [
  [3, 1, 0, 0, 0, 0],
  [2, 2, 0, 0, 0, 0],
  [2, 3, 0, 1, 0, 0],
  [2, 3, 1, 1, 1, 0],
  [1, 3, 1, 1, 2, 0],
  [1, 3, 2, 1, 2, 1],
  [1, 3, 2, 2, 2, 1],
  [1, 3, 3, 2, 2, 1],
] as const;

export interface WavePreviewEntry {
  readonly archetype: EnemyArchetype;
  readonly laneId: LaneId;
}

export interface WavePreview {
  readonly wave: number;
  readonly enemyCount: number;
  readonly spawnInterval: number;
  readonly exact: boolean;
  readonly entries: readonly WavePreviewEntry[];
  readonly archetypeCounts: Readonly<Record<EnemyArchetype, number>>;
  readonly laneCounts: Readonly<Record<LaneId, number>>;
}

export function enemyCountForWave(wave: number): number {
  const boundedWave = Math.max(1, Math.trunc(wave));
  return Math.min(MAX_ENEMIES_PER_WAVE, 6 + boundedWave * 2);
}

function spawnIntervalForWave(wave: number): number {
  return Math.max(0.25, 1.05 - Math.min(wave, 40) * 0.018);
}

function weightsForWave(wave: number): readonly number[] {
  return ARCHETYPE_WEIGHTS[Math.min(ARCHETYPE_WEIGHTS.length - 1, Math.max(0, wave - 1))]
    ?? ARCHETYPE_WEIGHTS[ARCHETYPE_WEIGHTS.length - 1]
    ?? [];
}

/** Builds a fixed composition, with the opening position interleaved by role. */
function rosterForWave(wave: number): readonly EnemyArchetype[] {
  const total = enemyCountForWave(wave);
  const regularCount = total - (wave % 5 === 0 ? 1 : 0);
  const weights = weightsForWave(wave);
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  const counts = weights.map((weight) => Math.floor((regularCount * weight) / weightTotal));
  let allocated = counts.reduce((sum, count) => sum + count, 0);
  for (let index = 0; allocated < regularCount; index = (index + 1) % counts.length) {
    if ((weights[index] ?? 0) > 0) {
      counts[index] = (counts[index] ?? 0) + 1;
      allocated += 1;
    }
  }

  const roster: EnemyArchetype[] = [];
  while (roster.length < regularCount) {
    for (let index = 0; index < WAVE_ARCHETYPES.length && roster.length < regularCount; index += 1) {
      const remaining = counts[index] ?? 0;
      const archetype = WAVE_ARCHETYPES[index];
      if (remaining > 0 && archetype !== undefined) {
        roster.push(archetype);
        counts[index] = remaining - 1;
      }
    }
  }
  if (wave % 5 === 0) {
    roster.push('comandante');
  }
  return roster;
}

interface LaneSelection {
  readonly laneId: LaneId;
  readonly rngState: number;
}

function selectLane(rngState: number): LaneSelection {
  const roll = randomInteger(rngState, LANE_IDS.length);
  const laneId = LANE_IDS[roll.value];
  if (laneId === undefined) {
    throw new Error('Lane selection produced an invalid lane.');
  }
  return { laneId, rngState: roll.state };
}

function emptyArchetypeCounts(): Record<EnemyArchetype, number> {
  return {
    explorador: 0,
    asalto: 0,
    blindado: 0,
    saboteador: 0,
    dron: 0,
    ingeniero: 0,
    comandante: 0,
  };
}

/**
 * Pure briefing data for UI or accessibility layers. It is exact during a
 * rest phase, when no infiltration can consume RNG before the next wave.
 */
export function previewNextWave(state: GameState): WavePreview {
  const wave = state.wave.number + 1;
  let rngState = state.rngState;
  const archetypeCounts = emptyArchetypeCounts();
  const laneCounts: Record<LaneId, number> = { poniente: 0, norte: 0, sur: 0 };
  const entries = rosterForWave(wave).map((archetype) => {
    const selection = selectLane(rngState);
    rngState = selection.rngState;
    archetypeCounts[archetype] += 1;
    laneCounts[selection.laneId] += 1;
    return { archetype, laneId: selection.laneId };
  });
  return {
    wave,
    enemyCount: entries.length,
    spawnInterval: spawnIntervalForWave(wave),
    exact: state.wave.phase === 'rest' && state.enemies.length === 0,
    entries,
    archetypeCounts,
    laneCounts,
  };
}

function createEnemy(
  state: GameState,
  archetype: EnemyArchetype,
  laneId: LaneId,
  wave: number,
): Enemy {
  const config = ENEMY_CONFIG[archetype];
  const boundedWave = Math.min(Math.max(1, wave), 10_000);
  const healthScale = 1 + (boundedWave - 1) * 0.105;
  const damageScale = 1 + (boundedWave - 1) * 0.035;
  const rewardScale = 1 + Math.floor((boundedWave - 1) / 5) * 0.08;
  const maxHealth = config.health * healthScale;
  const route = state.routeCache.routes[laneId];
  const spawn = route[0];
  if (spawn === undefined) {
    throw new Error(`Active lane ${laneId} has no cached route.`);
  }
  return {
    id: deterministicId('enemy', state.seed, state.nextEntityId),
    archetype,
    laneId,
    wave,
    health: maxHealth,
    maxHealth,
    speed: config.speed,
    businessDamage: config.businessDamage * damageScale,
    reward: Math.max(1, Math.round(config.reward * rewardScale)),
    routeIndex: 0,
    routeProgress: 0,
    position: { x: spawn.x, y: spawn.y },
    stunRemaining: 0,
    slowRemaining: 0,
  };
}

export interface WaveStep {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export function advanceWaveAndSpawn(state: GameState, delta: number): WaveStep {
  if (state.status === 'lost') {
    return { state, events: [] };
  }

  let current = state;
  const events: GameEvent[] = [];
  let waveDelta = delta;

  if (current.wave.phase === 'rest') {
    const remaining = current.wave.restRemaining - delta;
    if (remaining > 0) {
      return {
        state: { ...current, wave: { ...current.wave, restRemaining: remaining } },
        events,
      };
    }

    const wave = current.wave.number + 1;
    const enemyCount = enemyCountForWave(wave);
    waveDelta = Math.max(0, -remaining);
    current = {
      ...current,
      wave: {
        phase: 'wave',
        number: wave,
        restRemaining: 0,
        spawnRemaining: enemyCount,
        spawnCooldown: 0,
        spawnedCount: 0,
      },
    };
    events.push({ type: 'wave-started', wave, enemyCount });
  }

  let spawnRemaining = current.wave.spawnRemaining;
  let spawnCooldown = current.wave.spawnCooldown - waveDelta;
  let spawnedCount = current.wave.spawnedCount;
  let rngState = current.rngState;
  let nextEntityId = current.nextEntityId;
  const enemies = [...current.enemies];
  const roster = rosterForWave(current.wave.number);

  while (spawnRemaining > 0 && spawnCooldown <= 0) {
    const archetype = roster[spawnedCount];
    if (archetype === undefined) {
      throw new Error('Wave roster did not contain the requested spawn.');
    }
    const laneSelection = selectLane(rngState);
    rngState = laneSelection.rngState;
    const spawningState = { ...current, rngState, nextEntityId };
    const enemy = createEnemy(
      spawningState,
      archetype,
      laneSelection.laneId,
      current.wave.number,
    );
    enemies.push(enemy);
    events.push({
      type: 'enemy-spawned',
      enemyId: enemy.id,
      archetype,
      laneId: enemy.laneId,
    });
    nextEntityId += 1;
    spawnRemaining -= 1;
    spawnedCount += 1;
    spawnCooldown += spawnIntervalForWave(current.wave.number);
  }

  return {
    state: {
      ...current,
      rngState,
      nextEntityId,
      enemies,
      wave: {
        ...current.wave,
        spawnRemaining,
        spawnCooldown,
        spawnedCount,
      },
    },
    events,
  };
}

export function completeWaveIfCleared(state: GameState): WaveStep {
  if (
    state.status === 'running' &&
    state.wave.phase === 'wave' &&
    state.wave.spawnRemaining === 0 &&
    state.enemies.length === 0
  ) {
    const completionBonus = 20 + state.wave.number * 4;
    return {
      state: {
        ...state,
        credits: state.credits + completionBonus,
        score: state.score + state.wave.number * 100,
        wave: {
          phase: 'rest',
          number: state.wave.number,
          restRemaining: REST_DURATION,
          spawnRemaining: 0,
          spawnCooldown: 0,
          spawnedCount: state.wave.spawnedCount,
        },
      },
      events: [{ type: 'wave-completed', wave: state.wave.number }],
    };
  }
  return { state, events: [] };
}
