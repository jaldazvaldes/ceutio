import { INITIAL_BUSINESSES, INITIAL_CREDITS, LANES, REST_DURATION } from './config';
import { buildRouteCache } from './pathfinding';
import { normalizeSeed } from './rng';
import { GRID_HEIGHT, GRID_WIDTH } from './types';
import type { Business, GameState, LaneDefinition } from './types';

function cloneLanes(): readonly LaneDefinition[] {
  return LANES.map((lane) => ({
    ...lane,
    spawn: { ...lane.spawn },
    goal: { ...lane.goal },
    businessIds: [...lane.businessIds],
  }));
}

function cloneBusinesses(): readonly Business[] {
  return INITIAL_BUSINESSES.map((business) => ({ ...business, cell: { ...business.cell } }));
}

export function createGame(seed: number): GameState {
  const normalizedSeed = normalizeSeed(seed);
  const lanes = cloneLanes();
  const routeCache = buildRouteCache(lanes, [], 0);
  if (routeCache === null) {
    throw new Error('Initial CEUTIO lane layout is not routable.');
  }

  return {
    version: 1,
    seed: normalizedSeed,
    rngState: normalizedSeed,
    nextEntityId: 1,
    tick: 0,
    elapsed: 0,
    status: 'running',
    grid: { width: GRID_WIDTH, height: GRID_HEIGHT },
    lanes,
    routeCache,
    defenses: [],
    enemies: [],
    businesses: cloneBusinesses(),
    repairQueue: [],
    wave: {
      phase: 'rest',
      number: 0,
      restRemaining: REST_DURATION,
      spawnRemaining: 0,
      spawnCooldown: 0,
      spawnedCount: 0,
    },
    abilityCooldowns: { Q: 0, W: 0, E: 0 },
    barriers: { poniente: 0, norte: 0, sur: 0 },
    credits: INITIAL_CREDITS,
    score: 0,
    urbanIntegrity: 100,
  };
}
