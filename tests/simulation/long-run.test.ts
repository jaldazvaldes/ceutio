import { describe, expect, it } from 'vitest';

import {
  createGame,
  stepGame,
  tryPlaceDefense,
  upgradeDefense,
} from '../../src/game';
import type {
  Cell,
  DefenseType,
  GameCommand,
  GameInput,
  GameState,
} from '../../src/game';

const FIXED_DELTA = 1 / 60;
const SIMULATION_TICKS = 36_000;

const FORTIFICATIONS: readonly { readonly cell: Cell; readonly type: DefenseType }[] = [
  { cell: { x: 5, y: 4 }, type: 'vigia' },
  { cell: { x: 9, y: 4 }, type: 'alboran' },
  { cell: { x: 13, y: 4 }, type: 'bastion' },
  { cell: { x: 17, y: 4 }, type: 'nexo' },
  { cell: { x: 21, y: 4 }, type: 'alboran' },
  { cell: { x: 25, y: 4 }, type: 'bastion' },
  { cell: { x: 14, y: 1 }, type: 'vigia' },
  { cell: { x: 19, y: 1 }, type: 'alboran' },
  { cell: { x: 24, y: 2 }, type: 'bastion' },
  { cell: { x: 24, y: 8 }, type: 'nexo' },
  { cell: { x: 10, y: 18 }, type: 'vigia' },
  { cell: { x: 10, y: 16 }, type: 'nexo' },
  { cell: { x: 15, y: 16 }, type: 'alboran' },
  { cell: { x: 20, y: 16 }, type: 'bastion' },
  { cell: { x: 24, y: 16 }, type: 'alboran' },
] as const;

function createFortifiedGame(seed: number): GameState {
  let state: GameState = { ...createGame(seed), credits: 1_000_000 };
  for (const entry of FORTIFICATIONS) {
    const placement = tryPlaceDefense(state, entry.cell, entry.type);
    if (!placement.ok) {
      throw new Error(`Fortification fixture failed at ${entry.cell.x},${entry.cell.y}: ${placement.reason}`);
    }
    state = placement.state;
    const levelTwo = upgradeDefense(state, placement.defense.id);
    if (!levelTwo.ok) {
      throw new Error(`Level two fixture failed: ${levelTwo.reason}`);
    }
    const levelThree = upgradeDefense(levelTwo.state, placement.defense.id);
    if (!levelThree.ok) {
      throw new Error(`Level three fixture failed: ${levelThree.reason}`);
    }
    state = levelThree.state;
  }
  return state;
}

function commandsForState(state: GameState): readonly GameCommand[] {
  const commands: GameCommand[] = [];
  const leadingEnemy = state.enemies.reduce<(typeof state.enemies)[number] | undefined>(
    (leading, enemy) => {
      if (leading === undefined) {
        return enemy;
      }
      const progress = enemy.routeIndex + enemy.routeProgress;
      const leadingProgress = leading.routeIndex + leading.routeProgress;
      return progress > leadingProgress ? enemy : leading;
    },
    undefined,
  );

  if (leadingEnemy !== undefined && state.abilityCooldowns.Q <= 0) {
    commands.push({
      type: 'activate-ability',
      slot: 'Q',
      target: {
        x: Math.max(0, Math.min(31, Math.round(leadingEnemy.position.x))),
        y: Math.max(0, Math.min(19, Math.round(leadingEnemy.position.y))),
      },
    });
  }
  if (leadingEnemy !== undefined && state.abilityCooldowns.W <= 0) {
    commands.push({ type: 'activate-ability', slot: 'W', laneId: leadingEnemy.laneId });
  }

  const mostDamagedBusiness = [...state.businesses].sort(
    (left, right) => left.condition - right.condition || left.id.localeCompare(right.id),
  )[0];
  if (
    mostDamagedBusiness !== undefined &&
    mostDamagedBusiness.condition < 100 &&
    state.abilityCooldowns.E <= 0
  ) {
    commands.push({
      type: 'activate-ability',
      slot: 'E',
      businessId: mostDamagedBusiness.id,
    });
  }

  if (state.repairQueue.length < 3) {
    const queuedIds = new Set(state.repairQueue.map((job) => job.businessId));
    const repairTarget = state.businesses.find(
      (business) => business.condition < 100 && !queuedIds.has(business.id),
    );
    if (repairTarget !== undefined) {
      commands.push({ type: 'queue-repair', businessId: repairTarget.id });
    }
  }
  return commands;
}

function runFortifiedSimulation(seed: number): GameState {
  let state = createFortifiedGame(seed);
  for (let tick = 0; tick < SIMULATION_TICKS; tick += 1) {
    const input: GameInput = { commands: commandsForState(state) };
    state = stepGame(state, input, FIXED_DELTA).state;
    if (state.status === 'lost') {
      break;
    }
  }
  return state;
}

function numericStateValues(state: GameState): readonly number[] {
  return [
    state.seed,
    state.rngState,
    state.nextEntityId,
    state.tick,
    state.elapsed,
    state.credits,
    state.score,
    state.urbanIntegrity,
    state.routeCache.revision,
    state.wave.number,
    state.wave.restRemaining,
    state.wave.spawnRemaining,
    state.wave.spawnCooldown,
    state.wave.spawnedCount,
    state.abilityCooldowns.Q,
    state.abilityCooldowns.W,
    state.abilityCooldowns.E,
    state.barriers.poniente,
    state.barriers.norte,
    state.barriers.sur,
    ...state.defenses.flatMap((defense) => [
      defense.cell.x,
      defense.cell.y,
      defense.level,
      defense.cooldownRemaining,
    ]),
    ...state.enemies.flatMap((enemy) => [
      enemy.wave,
      enemy.health,
      enemy.maxHealth,
      enemy.speed,
      enemy.businessDamage,
      enemy.reward,
      enemy.routeIndex,
      enemy.routeProgress,
      enemy.position.x,
      enemy.position.y,
      enemy.stunRemaining,
      enemy.slowRemaining,
    ]),
    ...state.businesses.flatMap((business) => [
      business.cell.x,
      business.cell.y,
      business.condition,
      business.baseIncomePerSecond,
    ]),
    ...state.repairQueue.flatMap((job) => [
      job.conditionToRestore,
      job.totalDuration,
      job.remainingDuration,
      job.cost,
    ]),
  ];
}

describe('long deterministic survival simulation', () => {
  it('plays at least ten waves twice with identical finite and bounded state', () => {
    const first = runFortifiedSimulation(0xce0710);
    const second = runFortifiedSimulation(0xce0710);

    expect(first).toEqual(second);
    expect(first.status).toBe('running');
    expect(first.tick).toBe(SIMULATION_TICKS);
    expect(first.wave.number).toBeGreaterThanOrEqual(10);
    expect(first.enemies.length).toBeLessThanOrEqual(120);
    expect(first.wave.spawnRemaining).toBeLessThanOrEqual(120);
    expect(first.repairQueue.length).toBeLessThanOrEqual(3);
    expect(first.defenses).toHaveLength(FORTIFICATIONS.length);
    expect(numericStateValues(first).every(Number.isFinite)).toBe(true);
  });

  it('restart state clears entities, queues, timers, and prior tick history', () => {
    const played = runFortifiedSimulation(8_080);
    const restarted = createGame(8_080);

    expect(played.tick).toBeGreaterThan(0);
    expect(restarted.tick).toBe(0);
    expect(restarted.enemies).toEqual([]);
    expect(restarted.defenses).toEqual([]);
    expect(restarted.repairQueue).toEqual([]);
    expect(restarted.abilityCooldowns).toEqual({ Q: 0, W: 0, E: 0 });
    expect(restarted.barriers).toEqual({ poniente: 0, norte: 0, sur: 0 });
    expect(restarted.wave).toMatchObject({ phase: 'rest', number: 0, spawnRemaining: 0 });
  });
});
