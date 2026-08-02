import {
  ABILITY_COOLDOWN,
  BARRIER_DURATION,
  EMERGENCY_REPAIR_AMOUNT,
  EMP_DAMAGE,
  EMP_RADIUS,
  EMP_STUN_DURATION,
  ENEMY_CONFIG,
} from './config';
import { calculateUrbanIntegrity } from './economy';
import { getDistrictBonusMultiplier } from './districts';
import { getCommanderProtectionMultiplier } from './combat';
import { isCellInBounds } from './pathfinding';
import type {
  AbilityFailureReason,
  GameCommand,
  GameEvent,
  GameState,
} from './types';

type AbilityCommand = Extract<GameCommand, { readonly type: 'activate-ability' }>;

export interface AbilitySuccess {
  readonly ok: true;
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export interface AbilityFailure {
  readonly ok: false;
  readonly state: GameState;
  readonly reason: AbilityFailureReason;
  readonly events: readonly GameEvent[];
}

export type AbilityResult = AbilitySuccess | AbilityFailure;

function failure(state: GameState, reason: AbilityFailureReason): AbilityFailure {
  return {
    ok: false,
    state,
    reason,
    events: [{ type: 'command-rejected', command: 'activate-ability', reason }],
  };
}

function scoreForEnemy(archetype: keyof typeof ENEMY_CONFIG, wave: number): number {
  const waveBonus = 1 + Math.floor(Math.max(0, wave - 1) / 5) * 0.1;
  return Math.round(ENEMY_CONFIG[archetype].score * waveBonus);
}

export function activateAbility(state: GameState, command: AbilityCommand): AbilityResult {
  if (state.status === 'lost') {
    return failure(state, 'game-over');
  }
  if (state.abilityCooldowns[command.slot] > 0) {
    return failure(state, 'ability-on-cooldown');
  }

  if (command.slot === 'Q') {
    if (!isCellInBounds(command.target)) {
      return failure(state, 'invalid-target');
    }
    const affectedIds: string[] = [];
    let credits = state.credits;
    let score = state.score;
    const enemies = state.enemies
      .map((enemy) => {
        const dx = enemy.position.x - command.target.x;
        const dy = enemy.position.y - command.target.y;
        if (dx * dx + dy * dy > EMP_RADIUS * EMP_RADIUS) {
          return enemy;
        }
        affectedIds.push(enemy.id);
        return {
          ...enemy,
          health:
            enemy.health - EMP_DAMAGE * getCommanderProtectionMultiplier(state.enemies, enemy),
          stunRemaining: Math.max(enemy.stunRemaining, EMP_STUN_DURATION),
        };
      })
      .filter((enemy) => {
        if (enemy.health > 0) {
          return true;
        }
        const defeatedScore = scoreForEnemy(enemy.archetype, enemy.wave);
        credits += enemy.reward;
        score += defeatedScore;
        return false;
      });
    const defeated = state.enemies.filter(
      (enemy) => affectedIds.includes(enemy.id) && !enemies.some((survivor) => survivor.id === enemy.id),
    );
    const events: GameEvent[] = [
      { type: 'ability-activated', slot: 'Q', affectedIds },
      ...defeated.map((enemy): GameEvent => ({
        type: 'enemy-defeated',
        enemyId: enemy.id,
        reward: enemy.reward,
        score: scoreForEnemy(enemy.archetype, enemy.wave),
      })),
    ];
    return {
      ok: true,
      state: {
        ...state,
        enemies,
        credits,
        score,
        abilityCooldowns: { ...state.abilityCooldowns, Q: ABILITY_COOLDOWN.Q },
      },
      events,
    };
  }

  if (command.slot === 'W') {
    return {
      ok: true,
      state: {
        ...state,
        barriers: { ...state.barriers, [command.laneId]: BARRIER_DURATION },
        abilityCooldowns: { ...state.abilityCooldowns, W: ABILITY_COOLDOWN.W },
      },
      events: [{ type: 'ability-activated', slot: 'W', affectedIds: [command.laneId] }],
    };
  }

  const business = state.businesses.find((candidate) => candidate.id === command.businessId);
  if (business === undefined) {
    return failure(state, 'business-not-found');
  }
  if (business.condition >= 100) {
    return failure(state, 'business-undamaged');
  }
  const businesses = state.businesses.map((candidate) =>
    candidate.id === business.id
      ? { ...candidate, condition: Math.min(100, candidate.condition + EMERGENCY_REPAIR_AMOUNT) }
      : candidate,
  );
  return {
    ok: true,
    state: {
      ...state,
      businesses,
      urbanIntegrity: calculateUrbanIntegrity(businesses),
      abilityCooldowns: { ...state.abilityCooldowns, E: ABILITY_COOLDOWN.E },
    },
    events: [{ type: 'ability-activated', slot: 'E', affectedIds: [business.id] }],
  };
}

export function advanceAbilityTimers(state: GameState, delta: number): GameState {
  const cooldownRecovery = getDistrictBonusMultiplier(state.businesses, 'ability-cooldown');
  const cooldownDelta = delta * cooldownRecovery;
  return {
    ...state,
    abilityCooldowns: {
      Q: Math.max(0, state.abilityCooldowns.Q - cooldownDelta),
      W: Math.max(0, state.abilityCooldowns.W - cooldownDelta),
      E: Math.max(0, state.abilityCooldowns.E - cooldownDelta),
    },
    barriers: {
      poniente: Math.max(0, state.barriers.poniente - delta),
      norte: Math.max(0, state.barriers.norte - delta),
      sur: Math.max(0, state.barriers.sur - delta),
    },
  };
}
