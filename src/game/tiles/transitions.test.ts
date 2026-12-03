import { describe, expect, it } from 'vitest';
import { ALL_TERRAINS, Terrain } from '../../engine';
import { EDGE_DIRS, SHORE_KIND, TRANSITION_BASE, TRANSITION_TILES, cornerTileIndex, fringeAt, terrainClass, transitionIndex, transitionTileIndex } from './transitions';

describe('terrain transitions (dimetric)', () => {
  it('draws each boundary once: exactly one side of an edge between different classes shows a fringe', () => {
    for (const a of ALL_TERRAINS) {
      for (const b of ALL_TERRAINS) {
        const ab = transitionIndex(a, b, 0, 7);
        const ba = transitionIndex(b, a, 2, 7);
        if (terrainClass(a) === terrainClass(b)) {
          expect(ab).toBe(-1);
          expect(ba).toBe(-1);
        } else {
          expect((ab >= 0 ? 1 : 0) + (ba >= 0 ? 1 : 0)).toBe(1);
        }
      }
    }
  });

  it('gives water a shoreline against land, and blends water into deep water', () => {
    const shore = transitionTileIndex(SHORE_KIND, 1, 0);
    expect(transitionIndex(Terrain.River, Terrain.Grassland, 1, 0)).toBe(shore);
    expect(transitionIndex(Terrain.DeepWater, Terrain.Sand, 1, 0)).toBe(shore);
    expect(transitionIndex(Terrain.Grassland, Terrain.River, 1, 0)).toBe(-1);
    const shallowOverDeep = transitionIndex(Terrain.DeepWater, Terrain.ShallowWater, 0, 0);
    expect(shallowOverDeep).toBeGreaterThanOrEqual(TRANSITION_BASE);
    expect(shallowOverDeep).not.toBe(transitionTileIndex(SHORE_KIND, 0, 0));
  });

  it('is deterministic and stays inside the transition block of the tileset', () => {
    for (let h = 0; h < 64; h++) {
      for (let d = 0; d < EDGE_DIRS.length; d++) {
        const i = transitionIndex(Terrain.Sand, Terrain.Mountain, d, h);
        expect(i).toBe(transitionIndex(Terrain.Sand, Terrain.Mountain, d, h));
        expect(i).toBeGreaterThanOrEqual(TRANSITION_BASE);
        expect(i).toBeLessThan(TRANSITION_BASE + TRANSITION_TILES);
      }
    }
  });

  it('names the neighbour across each diamond edge', () => {
    // Tile (x, y) has corners N (x, y), E (x+1, y), S (x+1, y+1), W (x, y+1).
    expect(EDGE_DIRS.map((d) => [d.dx, d.dy])).toEqual([
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ]);
  });

  it('rounds outer corners: a corner fringe only where neither edge at that corner has one', () => {
    // 3 × 3 of river with grass only at the north-west diagonal of the centre.
    const G = Terrain.Grassland;
    const R = Terrain.River;
    const map = [
      [G, R, R],
      [R, R, R],
      [R, R, R],
    ];
    const at = (x: number, y: number): number => map[y]?.[x] ?? -1;
    // Centre (1, 1): corner N (diag −1, −1) is grass; its NE and NW edges face river.
    expect(fringeAt(at, 1, 1, 0, 0)).toBe(cornerTileIndex(SHORE_KIND, 0, 0));
    for (const dir of [1, 2, 3]) expect(fringeAt(at, 1, 1, dir, 0)).toBe(-1);
    // Tile (1, 0) has grass across its NW edge: an edge fringe, no corner.
    expect(fringeAt(at, 1, 0, 3, 0)).toBe(transitionTileIndex(SHORE_KIND, 3, 0));
    // Off the map: nothing.
    expect(fringeAt(at, 0, 0, 0, 0)).toBe(-1);
  });
});
