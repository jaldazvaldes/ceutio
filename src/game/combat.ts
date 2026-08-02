import { DEFENSE_CONFIG, ENEMY_CONFIG } from './config';
import { calculateUrbanIntegrity } from './economy';
import { getDistrictBonusMultiplier } from './districts';
import { randomInteger } from './rng';
import type {
  Business,
  Defense,
  Enemy,
  GameEvent,
  GameState,
  GameStatus,
  LaneBarriers,
  LaneId,
  WorldPoint,
} from './types';

const SLOW_SPEED_MULTIPLIER = 0.56;
const COMMANDER_PROTECTION_MULTIPLIER = 0.7;

/**
 * Commanders project a deterministic command link over allies in their lane.
 * The commander is deliberately left exposed so removing it is the tactical
 * counterplay and can never leave a permanently shielded final enemy.
 */
export function getCommanderProtectionMultiplier(
  enemies: readonly Enemy[],
  target: Enemy,
): number {
  if (target.archetype === 'comandante') {
    return 1;
  }
  return enemies.some(
    (enemy) =>
      enemy.health > 0 &&
      enemy.archetype === 'comandante' &&
      enemy.laneId === target.laneId,
  )
    ? COMMANDER_PROTECTION_MULTIPLIER
    : 1;
}

function distanceSquared(left: WorldPoint, right: WorldPoint): number {
  const dx = left.x - right.x;
  const dy = left.y - right.y;
  return dx * dx + dy * dy;
}

interface MovementResult {
  readonly enemy: Enemy;
  readonly reachedGoal: boolean;
}

function moveEnemyAlongRoute(
  enemy: Enemy,
  route: readonly { readonly x: number; readonly y: number }[],
  distance: number,
): MovementResult {
  if (route.length === 0) {
    return { enemy, reachedGoal: false };
  }
  let routeIndex = Math.min(enemy.routeIndex, Math.max(0, route.length - 1));
  let routeProgress = Math.max(0, Math.min(1, enemy.routeProgress));
  let remainingDistance = Math.max(0, distance);

  while (remainingDistance > 0 && routeIndex < route.length - 1) {
    const segmentRemaining = 1 - routeProgress;
    if (remainingDistance + Number.EPSILON < segmentRemaining) {
      routeProgress += remainingDistance;
      break;
    }
    remainingDistance -= segmentRemaining;
    routeIndex += 1;
    routeProgress = 0;
  }

  const from = route[routeIndex] ?? route[route.length - 1];
  if (from === undefined) {
    return { enemy, reachedGoal: false };
  }
  const to = route[Math.min(routeIndex + 1, route.length - 1)] ?? from;
  const position = {
    x: from.x + (to.x - from.x) * routeProgress,
    y: from.y + (to.y - from.y) * routeProgress,
  };
  const reachedGoal = routeIndex >= route.length - 1;
  return {
    enemy: { ...enemy, routeIndex, routeProgress, position },
    reachedGoal,
  };
}

function chooseBusiness(
  businesses: readonly Business[],
  laneId: LaneId,
  rngState: number,
): { readonly business: Business; readonly rngState: number } {
  const laneBusinesses = businesses.filter((business) => business.laneId === laneId);
  const viable = laneBusinesses.filter((business) => business.condition > 0);
  const candidates = viable.length > 0 ? viable : laneBusinesses;
  if (candidates.length === 0) {
    throw new Error(`Lane ${laneId} does not own a business.`);
  }
  const selection = randomInteger(rngState, candidates.length);
  const business = candidates[selection.value];
  if (business === undefined) {
    throw new Error('Business selection produced an invalid target.');
  }
  return { business, rngState: selection.state };
}

export interface CombatStep {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}

export function advanceEnemies(state: GameState, delta: number): CombatStep {
  if (state.status === 'lost') {
    return { state, events: [] };
  }

  let businesses = state.businesses;
  let rngState = state.rngState;
  let status: GameStatus = 'running';
  let barriers: LaneBarriers = state.barriers;
  const survivingEnemies: Enemy[] = [];
  const events: GameEvent[] = [];

  for (const originalEnemy of state.enemies) {
    const config = ENEMY_CONFIG[originalEnemy.archetype];
    const regeneratedHealth = Math.min(
      originalEnemy.maxHealth,
      originalEnemy.health + config.regenerationPerSecond * delta,
    );
    const wasStunned = originalEnemy.stunRemaining > 0;
    const wasSlowed = originalEnemy.slowRemaining > 0;
    const timedEnemy: Enemy = {
      ...originalEnemy,
      health: regeneratedHealth,
      stunRemaining: Math.max(0, originalEnemy.stunRemaining - delta),
      slowRemaining: Math.max(0, originalEnemy.slowRemaining - delta),
    };
    const route = state.routeCache.routes[originalEnemy.laneId];
    const travelDistance = wasStunned
      ? 0
      : originalEnemy.speed * (wasSlowed ? SLOW_SPEED_MULTIPLIER : 1) * delta;
    const movement = moveEnemyAlongRoute(timedEnemy, route, travelDistance);

    if (!movement.reachedGoal) {
      survivingEnemies.push(movement.enemy);
      continue;
    }

    if (barriers[originalEnemy.laneId] > 0) {
      barriers = { ...barriers, [originalEnemy.laneId]: 0 };
      events.push({
        type: 'barrier-intercepted',
        enemyId: originalEnemy.id,
        laneId: originalEnemy.laneId,
      });
      continue;
    }

    const selection = chooseBusiness(businesses, originalEnemy.laneId, rngState);
    rngState = selection.rngState;
    const damage = Math.min(selection.business.condition, originalEnemy.businessDamage);
    const condition = Math.max(0, selection.business.condition - originalEnemy.businessDamage);
    businesses = businesses.map((business) =>
      business.id === selection.business.id ? { ...business, condition } : business,
    );
    events.push({
      type: 'enemy-infiltrated',
      enemyId: originalEnemy.id,
      laneId: originalEnemy.laneId,
      businessId: selection.business.id,
      damage,
    });
    events.push({
      type: 'business-damaged',
      businessId: selection.business.id,
      amount: damage,
      condition,
    });

    if (calculateUrbanIntegrity(businesses) <= 0) {
      status = 'lost';
      break;
    }
  }

  const urbanIntegrity = calculateUrbanIntegrity(businesses);
  if (status === 'lost') {
    events.push({ type: 'game-lost', wave: state.wave.number, score: state.score });
  }

  return {
    state: {
      ...state,
      rngState,
      status,
      businesses,
      barriers,
      urbanIntegrity,
      enemies: status === 'lost' ? [] : survivingEnemies,
    },
    events,
  };
}

function enemyProgress(state: GameState, enemy: Enemy): number {
  const route = state.routeCache.routes[enemy.laneId];
  return (enemy.routeIndex + enemy.routeProgress) / Math.max(1, route.length - 1);
}

function selectTowerTarget(state: GameState, defense: Defense, range: number): Enemy | undefined {
  const inRange = state.enemies.filter(
    (enemy) => enemy.health > 0 && distanceSquared(defense.cell, enemy.position) <= range * range,
  );
  inRange.sort((left, right) => {
    const progressDifference = enemyProgress(state, right) - enemyProgress(state, left);
    if (Math.abs(progressDifference) > Number.EPSILON) {
      return progressDifference;
    }
    return left.id.localeCompare(right.id);
  });
  return inRange[0];
}

function scoreForEnemy(enemy: Enemy): number {
  const waveBonus = 1 + Math.floor(Math.max(0, enemy.wave - 1) / 5) * 0.1;
  return Math.round(ENEMY_CONFIG[enemy.archetype].score * waveBonus);
}

export function advanceDefenseCombat(state: GameState, delta: number): CombatStep {
  if (state.status === 'lost') {
    return { state, events: [] };
  }

  let enemies = state.enemies;
  const defenses: Defense[] = [];
  const events: GameEvent[] = [];
  const districtDamageMultiplier = getDistrictBonusMultiplier(
    state.businesses,
    'defense-damage',
  );

  for (const defense of state.defenses) {
    const levelStats = DEFENSE_CONFIG[defense.type].levels[defense.level];
    const readyIn = Math.max(0, defense.cooldownRemaining - delta);
    if (readyIn > 0) {
      defenses.push({ ...defense, cooldownRemaining: readyIn });
      continue;
    }

    const targetingState: GameState = { ...state, enemies };
    const primaryTarget = selectTowerTarget(targetingState, defense, levelStats.range);
    if (primaryTarget === undefined) {
      defenses.push({ ...defense, cooldownRemaining: 0 });
      continue;
    }

    const targets =
      levelStats.splashRadius > 0
        ? enemies.filter(
            (enemy) =>
              enemy.health > 0 &&
              distanceSquared(enemy.position, primaryTarget.position) <=
                levelStats.splashRadius * levelStats.splashRadius,
          )
        : [primaryTarget];
    const targetIds = new Set(targets.map((target) => target.id));
    enemies = enemies.map((enemy) => {
      if (!targetIds.has(enemy.id) || enemy.health <= 0) {
        return enemy;
      }
      const armor = Math.max(0, ENEMY_CONFIG[enemy.archetype].armor - levelStats.armorPierce);
      const damage =
        levelStats.damage *
        districtDamageMultiplier *
        getCommanderProtectionMultiplier(enemies, enemy) *
        (1 - armor);
      return {
        ...enemy,
        health: enemy.health - damage,
        slowRemaining:
          levelStats.slowDuration > 0
            ? Math.max(enemy.slowRemaining, levelStats.slowDuration)
            : enemy.slowRemaining,
      };
    });
    defenses.push({ ...defense, cooldownRemaining: levelStats.cooldown });
    events.push({
      type: 'defense-fired',
      defenseId: defense.id,
      targetEnemyIds: targets.map((target) => target.id),
      damage: levelStats.damage * districtDamageMultiplier,
    });
  }

  let credits = state.credits;
  let score = state.score;
  const survivingEnemies: Enemy[] = [];
  for (const enemy of enemies) {
    if (enemy.health > 0) {
      survivingEnemies.push(enemy);
      continue;
    }
    const defeatedScore = scoreForEnemy(enemy);
    credits += enemy.reward;
    score += defeatedScore;
    events.push({
      type: 'enemy-defeated',
      enemyId: enemy.id,
      reward: enemy.reward,
      score: defeatedScore,
    });
  }

  return {
    state: { ...state, defenses, enemies: survivingEnemies, credits, score },
    events,
  };
}
