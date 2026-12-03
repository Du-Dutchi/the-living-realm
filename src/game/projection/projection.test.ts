import { describe, expect, it } from 'vitest';
import { ORTHO, OrthoProjection } from './index';

describe('ortho projection (the current view)', () => {
  it('maps tiles to world pixels exactly as the renderer always has (16 px tiles)', () => {
    expect(ORTHO.tileToWorld(3, 7)).toEqual({ x: 48, y: 112 });
    expect(ORTHO.tileToWorld(3.5, 7.25)).toEqual({ x: 56, y: 116 });
    expect(ORTHO.footprintBounds(10, 4, 3, 2)).toEqual({ x: 160, y: 64, width: 48, height: 32 });
    expect(ORTHO.worldBounds(256, 256)).toEqual({ x: 0, y: 0, width: 4096, height: 4096 });
  });

  it('round-trips points and finds the tile under a point', () => {
    for (const [x, y] of [
      [0, 0],
      [12.25, 99.5],
      [255.9, 0.1],
    ] as const) {
      const w = ORTHO.tileToWorld(x, y);
      const back = ORTHO.worldToTile(w.x, w.y);
      expect(back.x).toBeCloseTo(x, 9);
      expect(back.y).toBeCloseTo(y, 9);
      expect(ORTHO.tileAt(w.x, w.y)).toEqual({ x: Math.floor(x), y: Math.floor(y) });
    }
    // Tile edges belong to the tile they start.
    expect(ORTHO.tileAt(16, 31.999)).toEqual({ x: 1, y: 1 });
  });

  it('clamps the tiles in view to the map and gives the view as a quad', () => {
    const p = new OrthoProjection(16);
    expect(p.tilesInView({ x: -40, y: 32, width: 100, height: 64 }, 256, 256)).toEqual({ x0: 0, y0: 2, x1: 4, y1: 6 });
    expect(p.tilesInView({ x: 4000, y: 4000, width: 500, height: 500 }, 256, 256)).toEqual({ x0: 250, y0: 250, x1: 255, y1: 255 });
    expect(p.viewQuad({ x: 32, y: 16, width: 64, height: 32 })).toEqual([
      { x: 2, y: 1 },
      { x: 6, y: 1 },
      { x: 6, y: 3 },
      { x: 2, y: 3 },
    ]);
  });

  it('draws things further down the map in front', () => {
    expect(ORTHO.depthOf(5, 10)).toBeGreaterThan(ORTHO.depthOf(5, 9));
  });
});
