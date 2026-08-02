import { describe, expect, it } from 'vitest';

import {
  DEFENSE_CONFIG,
  ENEMY_CONFIG,
  GRID_HEIGHT,
  GRID_WIDTH,
  calculateIncomePerSecond,
  createGame,
  queueRepair,
  sellDefense,
  stepGame,
  tryPlaceDefense,
  upgradeDefense,
} from '../../src/game';
import { advanceWaveAndSpawn } from '../../src/game/waves';
import type { Business, Enemy, GameInput, GameState } from '../../src/game';

const FIXED_DELTA = 1 / 60;
const EMPTY_INPUT: GameInput = { commands: [] };

function withCredits(state: GameState, credits = 1_000_000): GameState {
  return { ...state, credits };
}

function withBusinessCondition(state: GameState, businessId: string, condition: number): GameState {
  const businesses = state.businesses.map((business) =>
    business.id === businessId ? { ...business, condition } : business,
  );
  return {
    ...state,
    businesses,
    urbanIntegrity: businesses.reduce((total, business) => total + business.condition, 0) / businesses.length,
  };
}

function enemyAtGoal(state: GameState, laneIndex: number, overrides: Partial<Enemy> = {}): Enemy {
  const lane = state.lanes[laneIndex];
  if (lane === undefined) {
    throw new Error('Missing lane fixture.');
  }
  const route = state.routeCache.routes[lane.id];
  const goal = route[route.length - 1];
  if (goal === undefined) {
    throw new Error('Missing goal fixture.');
  }
  return {
    id: `fixture-enemy-${laneIndex}`,
    archetype: 'explorador',
    laneId: lane.id,
    wave: 1,
    health: ENEMY_CONFIG.explorador.health,
    maxHealth: ENEMY_CONFIG.explorador.health,
    speed: ENEMY_CONFIG.explorador.speed,
    businessDamage: ENEMY_CONFIG.explorador.businessDamage,
    reward: ENEMY_CONFIG.explorador.reward,
    routeIndex: route.length - 1,
    routeProgress: 0,
    position: { ...goal },
    stunRemaining: 0,
    slowRemaining: 0,
    ...overrides,
  };
}

function enemyAlongRoute(
  state: GameState,
  laneIndex: number,
  routeIndex: number,
  routeProgress: number,
): Enemy {
  const lane = state.lanes[laneIndex];
  if (lane === undefined) {
    throw new Error('Missing lane fixture.');
  }
  const route = state.routeCache.routes[lane.id];
  const from = route[routeIndex];
  const to = route[routeIndex + 1];
  if (from === undefined || to === undefined) {
    throw new Error('Missing route segment fixture.');
  }
  return enemyAtGoal(state, laneIndex, {
    routeIndex,
    routeProgress,
    position: {
      x: from.x + (to.x - from.x) * routeProgress,
      y: from.y + (to.y - from.y) * routeProgress,
    },
  });
}

describe('game creation and deterministic contracts', () => {
  it('creates a serializable 32x20 game with three cached active routes and six businesses', () => {
    const state = createGame(42);

    expect(state.grid).toEqual({ width: GRID_WIDTH, height: GRID_HEIGHT });
    expect(state.grid).toEqual({ width: 32, height: 20 });
    expect(state.lanes).toHaveLength(3);
    expect(state.businesses).toHaveLength(6);
    expect(state.urbanIntegrity).toBe(100);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);

    for (const lane of state.lanes) {
      const route = state.routeCache.routes[lane.id];
      expect(route[0]).toEqual(lane.spawn);
      expect(route[route.length - 1]).toEqual(lane.goal);
      expect(route.length).toBeGreaterThan(1);
    }
  });

  it('reproduces seeded state, IDs, waves, and events exactly', () => {
    let left = withCredits(createGame(314_159));
    let right = withCredits(createGame(314_159));
    const leftPlacement = tryPlaceDefense(left, { x: 5, y: 4 }, 'vigia');
    const rightPlacement = tryPlaceDefense(right, { x: 5, y: 4 }, 'vigia');
    expect(leftPlacement.ok).toBe(true);
    expect(rightPlacement.ok).toBe(true);
    left = leftPlacement.state;
    right = rightPlacement.state;
    expect(left).toEqual(right);

    for (let tick = 0; tick < 2_000; tick += 1) {
      const leftStep = stepGame(left, EMPTY_INPUT, FIXED_DELTA);
      const rightStep = stepGame(right, EMPTY_INPUT, FIXED_DELTA);
      expect(leftStep.events).toEqual(rightStep.events);
      left = leftStep.state;
      right = rightStep.state;
    }
    expect(left).toEqual(right);
  });

  it('uses four three-level defenses and seven enemy archetypes', () => {
    expect(Object.keys(DEFENSE_CONFIG).sort()).toEqual(['alboran', 'bastion', 'nexo', 'vigia']);
    for (const config of Object.values(DEFENSE_CONFIG)) {
      expect(Object.keys(config.levels)).toEqual(['1', '2', '3']);
    }
    expect(Object.keys(ENEMY_CONFIG).sort()).toEqual([
      'asalto',
      'blindado',
      'comandante',
      'dron',
      'explorador',
      'ingeniero',
      'saboteador',
    ]);
  });
});

describe('defense placement, route safety, upgrades, and selling', () => {
  it('rejects the final cell of a full-height wall and preserves the original state', () => {
    let state = withCredits(createGame(7));
    for (let y = 0; y < GRID_HEIGHT - 1; y += 1) {
      const result = tryPlaceDefense(state, { x: 20, y }, 'vigia');
      expect(result.ok).toBe(true);
      state = result.state;
    }

    const before = JSON.stringify(state);
    const blocked = tryPlaceDefense(state, { x: 20, y: GRID_HEIGHT - 1 }, 'vigia');
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toBe('blocks-route');
    }
    expect(blocked.state).toBe(state);
    expect(JSON.stringify(state)).toBe(before);
    expect(state.defenses).toHaveLength(GRID_HEIGHT - 1);
  });

  it('rejects invalid, reserved, occupied, and unaffordable cells', () => {
    const initial = createGame(9);
    expect(tryPlaceDefense(initial, { x: -1, y: 0 }, 'vigia')).toMatchObject({
      ok: false,
      reason: 'invalid-cell',
    });
    expect(tryPlaceDefense(initial, initial.lanes[0]?.spawn ?? { x: 0, y: 5 }, 'vigia')).toMatchObject({
      ok: false,
      reason: 'reserved-cell',
    });
    const placed = tryPlaceDefense(withCredits(initial), { x: 4, y: 4 }, 'vigia');
    expect(placed.ok).toBe(true);
    expect(tryPlaceDefense(placed.state, { x: 4, y: 4 }, 'nexo')).toMatchObject({
      ok: false,
      reason: 'occupied',
    });
    expect(tryPlaceDefense({ ...initial, credits: 0 }, { x: 4, y: 4 }, 'vigia')).toMatchObject({
      ok: false,
      reason: 'insufficient-credits',
    });
  });

  it('upgrades to level three, rejects a fourth level, and sells with a route refresh', () => {
    const placed = tryPlaceDefense(withCredits(createGame(10)), { x: 4, y: 4 }, 'bastion');
    expect(placed.ok).toBe(true);
    if (!placed.ok) {
      throw new Error('Fixture placement failed.');
    }
    const routeRevision = placed.state.routeCache.revision;
    const levelTwo = upgradeDefense(placed.state, placed.defense.id);
    expect(levelTwo.ok).toBe(true);
    const levelThree = upgradeDefense(levelTwo.state, placed.defense.id);
    expect(levelThree.ok).toBe(true);
    expect(levelThree.state.routeCache.revision).toBe(routeRevision);
    expect(levelThree.state.defenses[0]?.level).toBe(3);

    const maximum = upgradeDefense(levelThree.state, placed.defense.id);
    expect(maximum).toMatchObject({ ok: false, reason: 'maximum-level' });
    const sold = sellDefense(levelThree.state, placed.defense.id);
    expect(sold.ok).toBe(true);
    expect(sold.state.defenses).toHaveLength(0);
    expect(sold.state.routeCache.revision).toBe(routeRevision + 1);
    if (sold.ok) {
      expect(sold.refund).toBeGreaterThan(DEFENSE_CONFIG.bastion.placementCost * 0.6);
    }
  });

  it('keeps enemies at their fractional route position when building and selling reroute lanes', () => {
    let state = withCredits(createGame(11));
    const movingEnemy = enemyAlongRoute(state, 0, 5, 0.37);
    state = { ...state, enemies: [movingEnemy] };

    const placed = tryPlaceDefense(state, { x: 12, y: 5 }, 'vigia');
    expect(placed.ok).toBe(true);
    if (!placed.ok) {
      throw new Error('Reroute placement fixture failed.');
    }
    const enemyAfterPlacement = placed.state.enemies[0];
    expect(enemyAfterPlacement?.position).toEqual(movingEnemy.position);
    expect(enemyAfterPlacement?.routeIndex).toBe(movingEnemy.routeIndex);
    expect(enemyAfterPlacement?.routeProgress).toBeCloseTo(movingEnemy.routeProgress, 12);

    const reroutedLane = placed.state.routeCache.routes.poniente;
    const detourIndex = reroutedLane.findIndex((cell, index) => {
      const next = reroutedLane[index + 1];
      return next !== undefined && (cell.y !== 5 || next.y !== 5);
    });
    expect(detourIndex).toBeGreaterThanOrEqual(0);
    const enemyBeforeSale = enemyAlongRoute(placed.state, 0, detourIndex, 0.63);
    const saleState: GameState = { ...placed.state, enemies: [enemyBeforeSale] };
    const sold = sellDefense(saleState, placed.defense.id);
    expect(sold.ok).toBe(true);
    const enemyAfterSale = sold.state.enemies[0];
    expect(enemyAfterSale?.position).toEqual(enemyBeforeSale.position);
    expect(enemyAfterSale?.routeIndex).toBe(enemyBeforeSale.routeIndex);
    expect(enemyAfterSale?.routeProgress).toBeCloseTo(enemyBeforeSale.routeProgress, 12);

    const advanced = stepGame(sold.state, EMPTY_INPUT, FIXED_DELTA);
    const enemyAfterStep = advanced.state.enemies.find((enemy) => enemy.id === enemyBeforeSale.id);
    expect(enemyAfterStep).toBeDefined();
    if (enemyAfterStep !== undefined) {
      const travelled = Math.hypot(
        enemyAfterStep.position.x - enemyBeforeSale.position.x,
        enemyAfterStep.position.y - enemyBeforeSale.position.y,
      );
      expect(travelled).toBeCloseTo(enemyBeforeSale.speed * FIXED_DELTA, 12);
    }
  });
});

describe('city economy and loss', () => {
  it('scales income with condition and completes each queued repair exactly once', () => {
    let state = createGame(21);
    const business = state.businesses[0];
    if (business === undefined) {
      throw new Error('Missing business fixture.');
    }
    const healthyIncome = calculateIncomePerSecond(state.businesses);
    state = withBusinessCondition(state, business.id, 40);
    expect(calculateIncomePerSecond(state.businesses)).toBeLessThan(healthyIncome);

    const queued = queueRepair(state, business.id);
    expect(queued.ok).toBe(true);
    expect(state.repairQueue).toHaveLength(0);
    expect(queued.state.repairQueue).toHaveLength(1);
    expect(queueRepair(queued.state, business.id)).toMatchObject({ ok: false, reason: 'already-queued' });

    state = queued.state;
    let completionEvents = 0;
    for (let tick = 0; tick < 330; tick += 1) {
      const result = stepGame(state, EMPTY_INPUT, FIXED_DELTA);
      completionEvents += result.events.filter((event) => event.type === 'repair-completed').length;
      state = result.state;
    }
    expect(state.businesses.find((candidate) => candidate.id === business.id)?.condition).toBe(65);
    expect(state.repairQueue).toHaveLength(0);
    expect(completionEvents).toBe(1);
  });

  it('applies infiltration and aggregate defeat once, then freezes the core', () => {
    let state = createGame(22);
    const targetId = state.lanes[0]?.businessIds[0];
    if (targetId === undefined) {
      throw new Error('Missing target fixture.');
    }
    const businesses: readonly Business[] = state.businesses.map((business) => ({
      ...business,
      condition: business.id === targetId ? 1 : 0,
    }));
    state = {
      ...state,
      businesses,
      urbanIntegrity: 1 / businesses.length,
      enemies: [enemyAtGoal(state, 0)],
    };

    const lost = stepGame(state, EMPTY_INPUT, FIXED_DELTA);
    expect(lost.state.status).toBe('lost');
    expect(lost.state.urbanIntegrity).toBe(0);
    expect(lost.events.filter((event) => event.type === 'enemy-infiltrated')).toHaveLength(1);
    expect(lost.events.filter((event) => event.type === 'game-lost')).toHaveLength(1);

    const frozen = stepGame(lost.state, EMPTY_INPUT, FIXED_DELTA);
    expect(frozen.state).toBe(lost.state);
    expect(frozen.events).toEqual([]);
  });
});

describe('waves and command-modeled abilities', () => {
  it('adds exactly one commander to every fifth wave', () => {
    const beforeFifth: GameState = {
      ...createGame(50),
      wave: {
        phase: 'rest',
        number: 4,
        restRemaining: 0.01,
        spawnRemaining: 0,
        spawnCooldown: 0,
        spawnedCount: 0,
      },
    };
    const fifth = advanceWaveAndSpawn(beforeFifth, 100).state;
    expect(fifth.wave.number).toBe(5);
    expect(fifth.wave.spawnRemaining).toBe(0);
    expect(fifth.enemies.filter((enemy) => enemy.archetype === 'comandante')).toHaveLength(1);

    const beforeFourth: GameState = {
      ...createGame(50),
      wave: { ...beforeFifth.wave, number: 3 },
    };
    const fourth = advanceWaveAndSpawn(beforeFourth, 100).state;
    expect(fourth.enemies.some((enemy) => enemy.archetype === 'comandante')).toBe(false);
  });

  it('models EMP Q, barrier W, and emergency repair E as deterministic inputs', () => {
    let state = createGame(73);
    const route = state.routeCache.routes.poniente;
    const cell = route[5];
    const business = state.businesses[0];
    if (cell === undefined || business === undefined) {
      throw new Error('Missing ability fixture.');
    }
    const enemy: Enemy = {
      ...enemyAtGoal(state, 0),
      id: 'ability-target',
      routeIndex: 5,
      position: { ...cell },
      health: 100,
      maxHealth: 100,
    };
    state = withBusinessCondition({ ...state, enemies: [enemy] }, business.id, 50);
    const input: GameInput = {
      commands: [
        { type: 'activate-ability', slot: 'Q', target: { ...cell } },
        { type: 'activate-ability', slot: 'W', laneId: 'poniente' },
        { type: 'activate-ability', slot: 'E', businessId: business.id },
      ],
    };
    const result = stepGame(state, input, FIXED_DELTA);

    expect(result.events.filter((event) => event.type === 'ability-activated')).toHaveLength(3);
    expect(result.state.enemies[0]?.health).toBe(100 - 28);
    expect(result.state.enemies[0]?.stunRemaining).toBeGreaterThan(2);
    expect(result.state.barriers.poniente).toBeGreaterThan(7);
    expect(result.state.businesses.find((candidate) => candidate.id === business.id)?.condition).toBe(80);
    expect(result.state.abilityCooldowns.Q).toBeGreaterThan(11);

    const rejected = stepGame(
      result.state,
      { commands: [{ type: 'activate-ability', slot: 'Q', target: { ...cell } }] },
      FIXED_DELTA,
    );
    expect(rejected.events).toContainEqual({
      type: 'command-rejected',
      command: 'activate-ability',
      reason: 'ability-on-cooldown',
    });
  });
});
