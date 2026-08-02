import { GRID_HEIGHT, GRID_WIDTH } from './types';
import type { Cell, Defense, Enemy, LaneDefinition, LaneRoutes, RouteCache, WorldPoint } from './types';

const NEIGHBOR_OFFSETS: readonly Cell[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

export function isCellInBounds(cell: Cell): boolean {
  return (
    Number.isInteger(cell.x) &&
    Number.isInteger(cell.y) &&
    cell.x >= 0 &&
    cell.x < GRID_WIDTH &&
    cell.y >= 0 &&
    cell.y < GRID_HEIGHT
  );
}

export function cellsEqual(left: Cell, right: Cell): boolean {
  return left.x === right.x && left.y === right.y;
}

export function cellKey(cell: Cell): number {
  return cell.y * GRID_WIDTH + cell.x;
}

function cellFromKey(key: number): Cell {
  return { x: key % GRID_WIDTH, y: Math.floor(key / GRID_WIDTH) };
}

function manhattan(left: Cell, right: Cell): number {
  return Math.abs(left.x - right.x) + Math.abs(left.y - right.y);
}

export function findPath(start: Cell, goal: Cell, blocked: ReadonlySet<number>): readonly Cell[] | null {
  if (!isCellInBounds(start) || !isCellInBounds(goal)) {
    return null;
  }

  const cellCount = GRID_WIDTH * GRID_HEIGHT;
  const startKey = cellKey(start);
  const goalKey = cellKey(goal);
  const gScore = new Float64Array(cellCount);
  gScore.fill(Number.POSITIVE_INFINITY);
  gScore[startKey] = 0;
  const cameFrom = new Int32Array(cellCount);
  cameFrom.fill(-1);
  const inOpen = new Uint8Array(cellCount);
  const closed = new Uint8Array(cellCount);
  const open: number[] = [startKey];
  inOpen[startKey] = 1;

  while (open.length > 0) {
    let bestOpenIndex = 0;
    let bestKey = open[0];
    if (bestKey === undefined) {
      break;
    }
    let bestCell = cellFromKey(bestKey);
    let bestH = manhattan(bestCell, goal);
    let bestF = (gScore[bestKey] ?? Number.POSITIVE_INFINITY) + bestH;

    for (let index = 1; index < open.length; index += 1) {
      const candidateKey = open[index];
      if (candidateKey === undefined) {
        continue;
      }
      const candidateCell = cellFromKey(candidateKey);
      const candidateH = manhattan(candidateCell, goal);
      const candidateF = (gScore[candidateKey] ?? Number.POSITIVE_INFINITY) + candidateH;
      if (
        candidateF < bestF ||
        (candidateF === bestF && candidateH < bestH) ||
        (candidateF === bestF && candidateH === bestH && candidateKey < bestKey)
      ) {
        bestOpenIndex = index;
        bestKey = candidateKey;
        bestCell = candidateCell;
        bestH = candidateH;
        bestF = candidateF;
      }
    }

    open.splice(bestOpenIndex, 1);
    inOpen[bestKey] = 0;
    if (bestKey === goalKey) {
      const route: Cell[] = [];
      let cursor = goalKey;
      while (cursor !== -1) {
        route.push(cellFromKey(cursor));
        if (cursor === startKey) {
          break;
        }
        cursor = cameFrom[cursor] ?? -1;
      }
      route.reverse();
      return route;
    }

    closed[bestKey] = 1;
    for (const offset of NEIGHBOR_OFFSETS) {
      const neighbor: Cell = { x: bestCell.x + offset.x, y: bestCell.y + offset.y };
      if (!isCellInBounds(neighbor)) {
        continue;
      }
      const neighborKey = cellKey(neighbor);
      if (closed[neighborKey] === 1 || (blocked.has(neighborKey) && neighborKey !== goalKey)) {
        continue;
      }
      const tentativeScore = (gScore[bestKey] ?? Number.POSITIVE_INFINITY) + 1;
      if (tentativeScore >= (gScore[neighborKey] ?? Number.POSITIVE_INFINITY)) {
        continue;
      }
      cameFrom[neighborKey] = bestKey;
      gScore[neighborKey] = tentativeScore;
      if (inOpen[neighborKey] === 0) {
        open.push(neighborKey);
        inOpen[neighborKey] = 1;
      }
    }
  }

  return null;
}

export function buildRouteCache(
  lanes: readonly LaneDefinition[],
  defenses: readonly Defense[],
  revision: number,
): RouteCache | null {
  const blocked = new Set(defenses.map((defense) => cellKey(defense.cell)));
  const mutableRoutes: Record<LaneDefinition['id'], readonly Cell[]> = {
    poniente: [],
    norte: [],
    sur: [],
  };

  for (const lane of lanes) {
    if (!lane.active) {
      mutableRoutes[lane.id] = [];
      continue;
    }
    const route = findPath(lane.spawn, lane.goal, blocked);
    if (route === null) {
      return null;
    }
    mutableRoutes[lane.id] = route;
  }

  return { revision, routes: mutableRoutes as LaneRoutes };
}

/**
 * Rebuilds shortest paths while retaining the valid prefix occupied by active
 * enemies. This is especially important when selling: the newly opened shortcut
 * must not pull enemies sideways off the still-valid route they were following.
 * If a new defense blocks that prefix, the lane safely falls back to its freshly
 * calculated path and rerouteEnemies projects onto it.
 */
export function buildRouteCacheWithContinuity(
  lanes: readonly LaneDefinition[],
  defenses: readonly Defense[],
  previousRoutes: LaneRoutes,
  enemies: readonly Enemy[],
  revision: number,
): RouteCache | null {
  const rebuilt = buildRouteCache(lanes, defenses, revision);
  if (rebuilt === null || enemies.length === 0) {
    return rebuilt;
  }

  const blocked = new Set(defenses.map((defense) => cellKey(defense.cell)));
  const routes: Record<LaneDefinition['id'], readonly Cell[]> = {
    poniente: rebuilt.routes.poniente,
    norte: rebuilt.routes.norte,
    sur: rebuilt.routes.sur,
  };

  for (const lane of lanes) {
    if (!lane.active) {
      continue;
    }
    const previousRoute = previousRoutes[lane.id];
    if (previousRoute.length === 0) {
      continue;
    }
    let prefixEndIndex = -1;
    for (const enemy of enemies) {
      if (enemy.laneId !== lane.id) {
        continue;
      }
      const routeIndex = Math.max(0, Math.min(previousRoute.length - 1, enemy.routeIndex));
      const isBetweenCells = enemy.routeProgress > PROJECTION_EPSILON && routeIndex < previousRoute.length - 1;
      prefixEndIndex = Math.max(prefixEndIndex, routeIndex + (isBetweenCells ? 1 : 0));
    }
    if (prefixEndIndex < 0) {
      continue;
    }

    const prefix = previousRoute.slice(0, prefixEndIndex + 1);
    if (prefix.some((cell) => blocked.has(cellKey(cell)))) {
      continue;
    }
    const prefixEnd = prefix[prefix.length - 1];
    if (prefixEnd === undefined) {
      continue;
    }

    const continuationBlocked = new Set(blocked);
    for (let index = 0; index < prefix.length - 1; index += 1) {
      const prefixCell = prefix[index];
      if (prefixCell !== undefined) {
        continuationBlocked.add(cellKey(prefixCell));
      }
    }
    const continuation = findPath(prefixEnd, lane.goal, continuationBlocked);
    if (continuation === null) {
      continue;
    }
    routes[lane.id] = [...prefix, ...continuation.slice(1)];
  }

  return { revision, routes: routes as LaneRoutes };
}

export function closestRouteIndex(route: readonly Cell[], position: { readonly x: number; readonly y: number }): number {
  return projectOntoRoute(route, position)?.routeIndex ?? 0;
}

interface RouteProjection {
  readonly routeIndex: number;
  readonly routeProgress: number;
  readonly position: WorldPoint;
  readonly distanceSquared: number;
  readonly progress: number;
}

const PROJECTION_EPSILON = 1e-12;

/**
 * Finds the nearest point on the route polyline, not merely its nearest cell.
 * A forward-most tie break avoids moving an enemy back at shared vertices.
 */
function projectOntoRoute(route: readonly Cell[], position: WorldPoint): RouteProjection | null {
  const onlyCell = route[0];
  if (onlyCell === undefined) {
    return null;
  }
  if (route.length === 1) {
    const dx = onlyCell.x - position.x;
    const dy = onlyCell.y - position.y;
    return {
      routeIndex: 0,
      routeProgress: 0,
      position: { x: onlyCell.x, y: onlyCell.y },
      distanceSquared: dx * dx + dy * dy,
      progress: 0,
    };
  }

  let best: RouteProjection | null = null;
  for (let index = 0; index < route.length - 1; index += 1) {
    const start = route[index];
    const end = route[index + 1];
    if (start === undefined || end === undefined) {
      continue;
    }
    const segmentX = end.x - start.x;
    const segmentY = end.y - start.y;
    const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY;
    if (segmentLengthSquared <= PROJECTION_EPSILON) {
      continue;
    }
    const offsetX = position.x - start.x;
    const offsetY = position.y - start.y;
    const segmentProgress = Math.max(
      0,
      Math.min(1, (offsetX * segmentX + offsetY * segmentY) / segmentLengthSquared),
    );
    const projected: WorldPoint = {
      x: start.x + segmentX * segmentProgress,
      y: start.y + segmentY * segmentProgress,
    };
    const dx = projected.x - position.x;
    const dy = projected.y - position.y;
    const distanceSquared = dx * dx + dy * dy;
    const progress = index + segmentProgress;

    if (
      best === null ||
      distanceSquared < best.distanceSquared - PROJECTION_EPSILON ||
      (Math.abs(distanceSquared - best.distanceSquared) <= PROJECTION_EPSILON &&
        progress > best.progress)
    ) {
      const atSegmentEnd = segmentProgress >= 1 - PROJECTION_EPSILON;
      best = {
        routeIndex: atSegmentEnd ? index + 1 : index,
        routeProgress: atSegmentEnd ? 0 : segmentProgress,
        position: projected,
        distanceSquared,
        progress,
      };
    }
  }
  return best;
}

export function rerouteEnemies(enemies: readonly Enemy[], routes: LaneRoutes): readonly Enemy[] {
  return enemies.map((enemy) => {
    const route = routes[enemy.laneId];
    const projection = projectOntoRoute(route, enemy.position);
    if (projection === null) {
      return enemy;
    }
    const position =
      projection.distanceSquared <= PROJECTION_EPSILON
        ? { x: enemy.position.x, y: enemy.position.y }
        : projection.position;
    return {
      ...enemy,
      routeIndex: projection.routeIndex,
      routeProgress: projection.routeProgress,
      position,
    };
  });
}
