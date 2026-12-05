import { describe, expect, it } from 'vitest';
import { DIMETRIC, DimetricProjection, ORTHO, OrthoProjection } from './index';
import { extendStroke } from './pathStroke';

it('draws corner steps only in diagonal grid mode', () => {
  const start = { x: 3, y: 4 };
  const end = { x: 6, y: 1 };
  const standard = extendStroke([start], end, false);
  expect(standard).toHaveLength(7);
  expect(standard.at(-1)).toEqual(end);
  expect(extendStroke([start], end, true)).toEqual([start, { x: 4, y: 3 }, { x: 5, y: 2 }, end]);
});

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


describe('dimetric projection (2:1)', () => {
  it('follows screenX = (x − y)·W/2, screenY = (x + y)·H/2', () => {
    expect(DIMETRIC.tileToWorld(0, 0)).toEqual({ x: 0, y: 0 });
    expect(DIMETRIC.tileToWorld(1, 0)).toEqual({ x: 64, y: 32 });
    expect(DIMETRIC.tileToWorld(0, 1)).toEqual({ x: -64, y: 32 });
    expect(DIMETRIC.tileToWorld(3, 2)).toEqual({ x: 64, y: 160 });
  });

  it('round-trips points and picks the right diamond', () => {
    const p = new DimetricProjection(128, 64);
    for (let k = 0; k < 200; k++) {
      const x = (k * 37.13) % 256;
      const y = (k * 91.77) % 256;
      const w = p.tileToWorld(x, y);
      const back = p.worldToTile(w.x, w.y);
      expect(back.x).toBeCloseTo(x, 9);
      expect(back.y).toBeCloseTo(y, 9);
    }
    // The centre of tile (10, 20) lies in that tile; points just inside each corner too.
    const c = p.tileToWorld(10.5, 20.5);
    expect(p.tileAt(c.x, c.y)).toEqual({ x: 10, y: 20 });
    for (const [dx, dy] of [
      [0.05, 0.05],
      [0.95, 0.05],
      [0.95, 0.95],
      [0.05, 0.95],
    ] as const) {
      const q = p.tileToWorld(10 + dx, 20 + dy);
      expect(p.tileAt(q.x, q.y)).toEqual({ x: 10, y: 20 });
    }
  });

  it('gives footprints as diamonds and their bounding boxes', () => {
    const [n, e, s, w] = DIMETRIC.footprintCorners(2, 3, 2, 1);
    expect(n).toEqual(DIMETRIC.tileToWorld(2, 3));
    expect(e).toEqual(DIMETRIC.tileToWorld(4, 3));
    expect(s).toEqual(DIMETRIC.tileToWorld(4, 4));
    expect(w).toEqual(DIMETRIC.tileToWorld(2, 4));
    expect(DIMETRIC.footprintBounds(2, 3, 2, 1)).toEqual({ x: w.x, y: n.y, width: e.x - w.x, height: s.y - n.y });
    // The whole map: west corner at x = −height·W/2, east at +width·W/2.
    expect(DIMETRIC.worldBounds(256, 256)).toEqual({ x: -256 * 64, y: 0, width: 512 * 64, height: 512 * 32 });
  });

  it('sees the view as a diamond in tile space and scans only the tiles it covers', () => {
    const view = { x: 0, y: 1000, width: 1280, height: 640 };
    const quad = DIMETRIC.viewQuad(view);
    // Top-left and bottom-right screen corners differ in both tile axes (a tilted view).
    expect(quad[0].x).not.toBe(quad[3].x);
    const range = DIMETRIC.tilesInView(view, 256, 256);
    for (const c of quad) {
      expect(Math.floor(c.x)).toBeGreaterThanOrEqual(range.x0 - 1);
      expect(Math.ceil(c.x)).toBeLessThanOrEqual(range.x1 + 1);
    }
    expect(range.x1 - range.x0).toBeLessThan(40);
  });

  it('draws further down the screen in front', () => {
    expect(DIMETRIC.depthOf(5, 5)).toBeGreaterThan(DIMETRIC.depthOf(4, 5));
    expect(DIMETRIC.depthOf(5, 5)).toBeGreaterThan(DIMETRIC.depthOf(5, 4));
  });
});
