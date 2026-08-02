import { activateAbility, advanceAbilityTimers } from './abilities';
import { advanceDefenseCombat, advanceEnemies } from './combat';
import { tryPlaceDefense, trySellDefense, tryUpgradeDefense } from './defenses';
import { advanceEconomy, queueRepair } from './economy';
import { advanceWaveAndSpawn, completeWaveIfCleared } from './waves';
import type { GameEvent, GameInput, GameState, StepResult } from './types';

interface CommandStep {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

function rejectCommandsAfterLoss(state: GameState, input: GameInput): StepResult {
  return {
    state,
    events: input.commands.map((command) => ({
      type: 'command-rejected' as const,
      command: command.type,
      reason: 'game-over' as const,
    })),
  };
}

function applyCommands(state: GameState, input: GameInput): CommandStep {
  let current = state;
  const events: GameEvent[] = [];

  for (const command of input.commands) {
    if (command.type === 'place-defense') {
      const result = tryPlaceDefense(current, command.cell, command.defenseType);
      current = result.state;
      events.push(...result.events);
      continue;
    }
    if (command.type === 'upgrade-defense') {
      const result = tryUpgradeDefense(current, command.defenseId);
      current = result.state;
      events.push(...result.events);
      continue;
    }
    if (command.type === 'sell-defense') {
      const result = trySellDefense(current, command.defenseId);
      current = result.state;
      events.push(...result.events);
      continue;
    }
    if (command.type === 'queue-repair') {
      const result = queueRepair(current, command.businessId);
      current = result.state;
      events.push(...result.events);
      continue;
    }
    const result = activateAbility(current, command);
    current = result.state;
    events.push(...result.events);
  }

  return { state: current, events };
}

/**
 * Advances the serializable game simulation by one caller-owned fixed step.
 * Pausing means not calling this function; speed-up means calling it multiple
 * times per render frame. The core deliberately owns neither concern.
 */
export function stepGame(state: GameState, input: GameInput, fixedDelta: number): StepResult {
  if (!Number.isFinite(fixedDelta) || fixedDelta <= 0) {
    throw new Error('fixedDelta must be a positive finite number of seconds.');
  }
  if (state.status === 'lost') {
    return rejectCommandsAfterLoss(state, input);
  }

  const events: GameEvent[] = [];
  const commandStep = applyCommands(state, input);
  let current = commandStep.state;
  events.push(...commandStep.events);

  current = advanceAbilityTimers(current, fixedDelta);

  const economyStep = advanceEconomy(current, fixedDelta);
  current = economyStep.state;
  events.push(...economyStep.events);

  const waveStep = advanceWaveAndSpawn(current, fixedDelta);
  current = waveStep.state;
  events.push(...waveStep.events);

  const enemyStep = advanceEnemies(current, fixedDelta);
  current = enemyStep.state;
  events.push(...enemyStep.events);

  if (current.status === 'running') {
    const defenseStep = advanceDefenseCombat(current, fixedDelta);
    current = defenseStep.state;
    events.push(...defenseStep.events);

    const completionStep = completeWaveIfCleared(current);
    current = completionStep.state;
    events.push(...completionStep.events);
  }

  current = {
    ...current,
    tick: state.tick + 1,
    elapsed: state.elapsed + fixedDelta,
  };
  return { state: current, events };
}
