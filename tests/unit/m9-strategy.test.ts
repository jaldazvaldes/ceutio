import { describe, expect, it } from 'vitest';

import {
  DEFENSE_CONFIG,
  ENEMY_CONFIG,
  calculateIncomePerSecond,
  createGame,
  getDistrictState,
  queueRepair,
} from '../../src/game';
import { activateAbility, advanceAbilityTimers } from '../../src/game/abilities';
import {
  advanceDefenseCombat,
  getCommanderProtectionMultiplier,
} from '../../src/game/combat';
import { advanceEconomy } from '../../src/game/economy';
import type { Defense, Enemy, GameState, LaneId } from '../../src/game';

function withDistrictCondition(
  state: GameState,
  laneId: LaneId,
  condition: number,
): GameState {
  return {
    ...state,
    businesses: state.businesses.map((business) =>
      business.laneId === laneId ? { ...business, condition } : business,
    ),
  };
}

function enemyOnRoute(
  state: GameState,
  id: string,
  archetype: Enemy['archetype'],
  laneId: LaneId,
  routeIndex: number,
): Enemy {
  const cell = state.routeCache.routes[laneId][routeIndex];
  if (cell === undefined) {
    throw new Error('Missing route fixture.');
  }
  const config = ENEMY_CONFIG[archetype];
  return {
    id,
    archetype,
    laneId,
    wave: 5,
    health: archetype === 'explorador' ? 100 : config.health,
    maxHealth: archetype === 'explorador' ? 100 : config.health,
    speed: config.speed,
    businessDamage: config.businessDamage,
    reward: config.reward,
    routeIndex,
    routeProgress: 0,
    position: { ...cell },
    stunRemaining: 0,
    slowRemaining: 0,
  };
}

describe('M9 district operations', () => {
  it('changes income across active, degraded, and fallen Poniente states', () => {
    const active = createGame(901);
    const degraded = withDistrictCondition(active, 'poniente', 60);
    const fallen = withDistrictCondition(active, 'poniente', 0);

    expect(getDistrictState(active.businesses, 'poniente')).toMatchObject({
      status: 'active',
      multiplier: 1.2,
    });
    expect(calculateIncomePerSecond(active.businesses)).toBeCloseTo(42, 10);
    expect(getDistrictState(degraded.businesses, 'poniente')).toMatchObject({
      status: 'degraded',
      multiplier: 1.1,
    });
    expect(calculateIncomePerSecond(degraded.businesses)).toBeCloseTo(33.66, 10);
    expect(getDistrictState(fallen.businesses, 'poniente')).toMatchObject({
      status: 'fallen',
      multiplier: 1,
    });
    expect(calculateIncomePerSecond(fallen.businesses)).toBeCloseTo(24, 10);
  });

  it('recovers an active district bonus through the ordinary repair queue', () => {
    let state = withDistrictCondition(createGame(902), 'poniente', 60);
    const target = state.businesses.find((business) => business.laneId === 'poniente');
    if (target === undefined) throw new Error('Missing Poniente business fixture.');

    expect(getDistrictState(state.businesses, 'poniente').status).toBe('degraded');
    const queued = queueRepair(state, target.id);
    expect(queued.ok).toBe(true);
    state = advanceEconomy(queued.state, 10).state;

    expect(state.businesses.find((business) => business.id === target.id)?.condition).toBe(85);
    expect(getDistrictState(state.businesses, 'poniente')).toMatchObject({
      status: 'active',
      multiplier: 1.2,
    });
  });

  it('ties Miramar condition to deterministic ability cooldown recovery', () => {
    const active = {
      ...createGame(903),
      abilityCooldowns: { Q: 10, W: 10, E: 10 },
    };
    const degraded = withDistrictCondition(active, 'norte', 60);
    const fallen = withDistrictCondition(active, 'norte', 0);

    expect(advanceAbilityTimers(active, 1).abilityCooldowns.Q).toBeCloseTo(8.8, 10);
    expect(advanceAbilityTimers(degraded, 1).abilityCooldowns.Q).toBeCloseTo(8.9, 10);
    expect(advanceAbilityTimers(fallen, 1).abilityCooldowns.Q).toBeCloseTo(9, 10);
  });
});

describe('M9 commander command link', () => {
  it('protects lane allies from defenses until the exposed commander is removed', () => {
    const base = createGame(950);
    const target = enemyOnRoute(base, 'target', 'explorador', 'sur', 4);
    const commander = enemyOnRoute(base, 'commander', 'comandante', 'sur', 0);
    const defense: Defense = {
      id: 'fixture-defense',
      type: 'vigia',
      cell: { ...target.position },
      level: 1,
      cooldownRemaining: 0,
    };

    const protectedStep = advanceDefenseCombat(
      { ...base, enemies: [target, commander], defenses: [defense] },
      1 / 60,
    );
    const expectedProtectedDamage = DEFENSE_CONFIG.vigia.levels[1].damage * 1.15 * 0.7;
    expect(protectedStep.state.enemies.find((enemy) => enemy.id === target.id)?.health)
      .toBeCloseTo(100 - expectedProtectedDamage, 10);

    const exposedStep = advanceDefenseCombat(
      { ...base, enemies: [target], defenses: [defense] },
      1 / 60,
    );
    expect(exposedStep.state.enemies[0]?.health).toBeCloseTo(
      100 - DEFENSE_CONFIG.vigia.levels[1].damage * 1.15,
      10,
    );
    expect(getCommanderProtectionMultiplier([{ ...commander, health: 0 }], target)).toBe(1);
  });

  it('applies the same command link to EMP without protecting the commander itself', () => {
    const base = createGame(951);
    const target = enemyOnRoute(base, 'target', 'explorador', 'sur', 3);
    const commander = enemyOnRoute(base, 'commander', 'comandante', 'sur', 2);
    const result = activateAbility(
      { ...base, enemies: [target, commander] },
      { type: 'activate-ability', slot: 'Q', target: { ...target.position } },
    );

    expect(result.ok).toBe(true);
    expect(result.state.enemies.find((enemy) => enemy.id === target.id)?.health)
      .toBeCloseTo(100 - 28 * 0.7, 10);
    expect(result.state.enemies.find((enemy) => enemy.id === commander.id)?.health)
      .toBeCloseTo(commander.health - 28, 10);
  });
});
