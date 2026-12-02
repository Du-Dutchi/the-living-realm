import { describe, expect, it } from 'vitest';
import { PathService, Pathfinder, type PathGrid } from './index';

/** Builds a grid from ASCII: '.' = 1, '~' = 4 (river), '#' = wall. */
function gridFrom(rows: string[]): PathGrid & { at: (x: number, y: number) => number } {
  const width = rows[0]?.length ?? 0;
  const height = rows.length;
  const costs = rows.join('').split('').map((c) => (c === '#' ? Infinity : c === '~' ? 4 : 1));
  return { width, height, cost: (i) => costs[i] ?? Infinity, at: (x, y) => y * width + x };
}

const coords = (g: { width: number }, path: readonly number[]) => path.map((i) => [i % g.width, Math.floor(i / g.width)]);

describe('Pathfinder', () => {
  it('finds a straight path on open ground', () => {
    const g = gridFrom(['.....', '.....', '.....']);
    const path = new Pathfinder(g).findPath(g.at(0, 1), g.at(4, 1));
    expect(coords(g, path ?? [])).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
    ]);
  });

  it('returns an empty path when already there', () => {
    const g = gridFrom(['...']);
    expect(new Pathfinder(g).findPath(1, 1)).toEqual([]);
  });

  it('routes around walls through the only gap', () => {
    const g = gridFrom(['..#..', '..#..', '.....', '..#..']);
    const path = new Pathfinder(g).findPath(g.at(0, 0), g.at(4, 0));
    expect(path).not.toBeNull();
    expect(coords(g, path ?? [])).toContainEqual([2, 2]);
    for (const i of path ?? []) expect(g.cost(i)).toBe(1);
  });

  it('never cuts corners diagonally between two walls', () => {
    const g = gridFrom(['.#', '#.']);
    expect(new Pathfinder(g).findPath(g.at(0, 0), g.at(1, 1))).toBeNull();
  });

  it('returns null when the goal is walled off', () => {
    const g = gridFrom(['..#..', '..#..', '..#..']);
    expect(new Pathfinder(g).findPath(g.at(0, 1), g.at(4, 1))).toBeNull();
  });

  it('prefers a cheaper detour over wading a river', () => {
    const g = gridFrom(['.......', '.~~~~~.', '.~~~~~.', '.~~~~~.', '.......']);
    const path = new Pathfinder(g).findPath(g.at(3, 0), g.at(3, 4)) ?? [];
    // Straight across = 3 river tiles (cost 12+); around the edge is cheaper.
    expect(path.some((i) => g.cost(i) === 4)).toBe(false);
  });

  it('wades a river when there is no other way', () => {
    const g = gridFrom(['...', '~~~', '...']);
    const path = new Pathfinder(g).findPath(g.at(1, 0), g.at(1, 2));
    expect(path).not.toBeNull();
  });

  it('is deterministic', () => {
    const g = gridFrom(['......', '.##...', '......', '...##.', '......']);
    const pf = new Pathfinder(g);
    const a = pf.findPath(g.at(0, 0), g.at(5, 4));
    const b = pf.findPath(g.at(0, 0), g.at(5, 4));
    expect(a).toEqual(b);
  });
});

describe('PathService', () => {
  const big = gridFrom(Array.from({ length: 30 }, () => '.'.repeat(30)));

  it('caches repeated requests instead of searching again', () => {
    const service = new PathService(big, 10);
    service.beginTick();
    service.request(0, 899);
    service.request(0, 899);
    expect(service.stats.searches).toBe(1);
    expect(service.stats.cacheHits).toBe(1);
  });

  it('defers searches beyond the per-tick budget', () => {
    const service = new PathService(big, 2);
    service.beginTick();
    expect(service.request(0, 10).status).toBe('found');
    expect(service.request(0, 20).status).toBe('found');
    expect(service.request(0, 30).status).toBe('deferred');
    // Cache hits are free even when the budget is spent.
    expect(service.request(0, 10).status).toBe('found');
    service.beginTick();
    expect(service.request(0, 30).status).toBe('found');
  });

  it('remembers unreachable results', () => {
    const g = gridFrom(['.#.', '.#.']);
    const service = new PathService(g, 5);
    service.beginTick();
    expect(service.request(0, 2).status).toBe('unreachable');
    expect(service.request(0, 2).status).toBe('unreachable');
    expect(service.stats.searches).toBe(1);
  });

  it('evicts the least recently used path when full', () => {
    const service = new PathService(big, 100, 2);
    service.beginTick();
    service.request(0, 1);
    service.request(0, 2);
    service.request(0, 3); // evicts 0→1
    service.request(0, 1);
    expect(service.stats.searches).toBe(4);
  });
});
