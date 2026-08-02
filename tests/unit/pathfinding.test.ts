import { describe, expect, it } from 'vitest';

import { GRID_HEIGHT, GRID_WIDTH, createGame, findPath } from '../../src/game';

describe('deterministic A*', () => {
  it('returns the same shortest cardinal path on every invocation', () => {
    const blocked = new Set<number>();
    for (let y = 2; y < GRID_HEIGHT; y += 1) {
      blocked.add(y * GRID_WIDTH + 8);
    }
    const first = findPath({ x: 1, y: 10 }, { x: 15, y: 10 }, blocked);
    const second = findPath({ x: 1, y: 10 }, { x: 15, y: 10 }, blocked);

    expect(first).toEqual(second);
    expect(first?.[0]).toEqual({ x: 1, y: 10 });
    expect(first?.[first.length - 1]).toEqual({ x: 15, y: 10 });
    if (first === null) {
      throw new Error('Expected a route fixture.');
    }
    for (let index = 1; index < first.length; index += 1) {
      const previous = first[index - 1];
      const current = first[index];
      if (previous === undefined || current === undefined) {
        throw new Error('Invalid route fixture.');
      }
      expect(Math.abs(previous.x - current.x) + Math.abs(previous.y - current.y)).toBe(1);
    }
  });

  it('returns null for a complete boundary-to-boundary wall', () => {
    const blocked = new Set<number>();
    for (let y = 0; y < GRID_HEIGHT; y += 1) {
      blocked.add(y * GRID_WIDTH + 8);
    }
    expect(findPath({ x: 1, y: 10 }, { x: 15, y: 10 }, blocked)).toBeNull();
  });

  it('keeps cached initial routes inside the 32x20 map', () => {
    const state = createGame(1);
    for (const route of Object.values(state.routeCache.routes)) {
      for (const cell of route) {
        expect(cell.x).toBeGreaterThanOrEqual(0);
        expect(cell.x).toBeLessThan(GRID_WIDTH);
        expect(cell.y).toBeGreaterThanOrEqual(0);
        expect(cell.y).toBeLessThan(GRID_HEIGHT);
      }
    }
  });
});
