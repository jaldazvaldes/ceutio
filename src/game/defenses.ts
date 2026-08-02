import { DEFENSE_CONFIG, getDefenseInvestedCost, SELL_REFUND_RATIO } from './config';
import {
  buildRouteCacheWithContinuity,
  cellsEqual,
  isCellInBounds,
  rerouteEnemies,
} from './pathfinding';
import { deterministicId } from './rng';
import type {
  Cell,
  Defense,
  DefenseLevel,
  DefenseType,
  GameEvent,
  GameState,
  PlacementFailureReason,
  PlacementResult,
  SellFailureReason,
  SellResult,
  UpgradeFailureReason,
  UpgradeResult,
} from './types';

function placementFailure(state: GameState, reason: PlacementFailureReason): PlacementResult {
  const event: GameEvent = { type: 'command-rejected', command: 'place-defense', reason };
  return { ok: false, state, reason, events: [event] };
}

function upgradeFailure(state: GameState, reason: UpgradeFailureReason): UpgradeResult {
  const event: GameEvent = { type: 'command-rejected', command: 'upgrade-defense', reason };
  return { ok: false, state, reason, events: [event] };
}

function sellFailure(state: GameState, reason: SellFailureReason): SellResult {
  const event: GameEvent = { type: 'command-rejected', command: 'sell-defense', reason };
  return { ok: false, state, reason, events: [event] };
}

function isReservedCell(state: GameState, cell: Cell): boolean {
  return (
    state.lanes.some((lane) => cellsEqual(lane.spawn, cell) || cellsEqual(lane.goal, cell)) ||
    state.businesses.some((business) => cellsEqual(business.cell, cell))
  );
}

function isOccupiedByEnemy(state: GameState, cell: Cell): boolean {
  return state.enemies.some(
    (enemy) => Math.abs(enemy.position.x - cell.x) < 0.48 && Math.abs(enemy.position.y - cell.y) < 0.48,
  );
}

export function tryPlaceDefense(state: GameState, cell: Cell, type: DefenseType): PlacementResult {
  if (state.status === 'lost') {
    return placementFailure(state, 'game-over');
  }
  if (!isCellInBounds(cell)) {
    return placementFailure(state, 'invalid-cell');
  }
  if (isReservedCell(state, cell)) {
    return placementFailure(state, 'reserved-cell');
  }
  if (state.defenses.some((defense) => cellsEqual(defense.cell, cell))) {
    return placementFailure(state, 'occupied');
  }
  if (isOccupiedByEnemy(state, cell)) {
    return placementFailure(state, 'enemy-occupies-cell');
  }

  const cost = DEFENSE_CONFIG[type].placementCost;
  if (state.credits < cost) {
    return placementFailure(state, 'insufficient-credits');
  }

  const defense: Defense = {
    id: deterministicId('defense', state.seed, state.nextEntityId),
    type,
    cell: { x: cell.x, y: cell.y },
    level: 1,
    cooldownRemaining: 0,
  };
  const defenses = [...state.defenses, defense];
  const routeCache = buildRouteCacheWithContinuity(
    state.lanes,
    defenses,
    state.routeCache.routes,
    state.enemies,
    state.routeCache.revision + 1,
  );
  if (routeCache === null) {
    return placementFailure(state, 'blocks-route');
  }

  const nextState: GameState = {
    ...state,
    nextEntityId: state.nextEntityId + 1,
    credits: state.credits - cost,
    defenses,
    routeCache,
    enemies: rerouteEnemies(state.enemies, routeCache.routes),
  };
  const event: GameEvent = { type: 'defense-placed', defense };
  return { ok: true, state: nextState, defense, events: [event] };
}

function nextDefenseLevel(level: DefenseLevel): DefenseLevel | null {
  if (level === 1) {
    return 2;
  }
  if (level === 2) {
    return 3;
  }
  return null;
}

export function tryUpgradeDefense(state: GameState, defenseId: string): UpgradeResult {
  if (state.status === 'lost') {
    return upgradeFailure(state, 'game-over');
  }
  const defense = state.defenses.find((candidate) => candidate.id === defenseId);
  if (defense === undefined) {
    return upgradeFailure(state, 'defense-not-found');
  }
  const nextLevel = nextDefenseLevel(defense.level);
  if (nextLevel === null) {
    return upgradeFailure(state, 'maximum-level');
  }
  const cost = DEFENSE_CONFIG[defense.type].levels[defense.level].upgradeCost;
  if (cost === null) {
    return upgradeFailure(state, 'maximum-level');
  }
  if (state.credits < cost) {
    return upgradeFailure(state, 'insufficient-credits');
  }

  const upgraded: Defense = { ...defense, level: nextLevel };
  const nextState: GameState = {
    ...state,
    credits: state.credits - cost,
    defenses: state.defenses.map((candidate) => (candidate.id === defenseId ? upgraded : candidate)),
  };
  const event: GameEvent = { type: 'defense-upgraded', defense: upgraded, cost };
  return { ok: true, state: nextState, defense: upgraded, events: [event] };
}

export function trySellDefense(state: GameState, defenseId: string): SellResult {
  if (state.status === 'lost') {
    return sellFailure(state, 'game-over');
  }
  const defense = state.defenses.find((candidate) => candidate.id === defenseId);
  if (defense === undefined) {
    return sellFailure(state, 'defense-not-found');
  }

  const defenses = state.defenses.filter((candidate) => candidate.id !== defenseId);
  const routeCache = buildRouteCacheWithContinuity(
    state.lanes,
    defenses,
    state.routeCache.routes,
    state.enemies,
    state.routeCache.revision + 1,
  );
  if (routeCache === null) {
    throw new Error('Removing a defense unexpectedly made an active lane unroutable.');
  }
  const refund = Math.floor(getDefenseInvestedCost(defense.type, defense.level) * SELL_REFUND_RATIO);
  const nextState: GameState = {
    ...state,
    defenses,
    credits: state.credits + refund,
    routeCache,
    enemies: rerouteEnemies(state.enemies, routeCache.routes),
  };
  const event: GameEvent = {
    type: 'defense-sold',
    defenseId,
    cell: defense.cell,
    refund,
  };
  return { ok: true, state: nextState, soldDefenseId: defenseId, refund, events: [event] };
}
