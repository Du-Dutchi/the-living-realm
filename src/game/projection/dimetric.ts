import type { Projection, TileRange, WorldPoint, WorldRect } from './index';

/**
 * 2:1 dimetric ("isometric") view: screenX = (x − y)·W/2, screenY = (x + y)·H/2.
 * Tile (0, 0)'s north corner is the world origin; the x axis runs down to the
 * right, y down to the left. Logical tiles are unchanged: one simulation tile
 * is one diamond, W × H pixels (128 × 64 by default).
 */
export class DimetricProjection implements Projection {
  readonly id = 'dimetric' as const;

  constructor(
    readonly tileWidth = 128,
    readonly tileHeight = 64,
  ) {}

  tileToWorld(tx: number, ty: number): WorldPoint {
    return { x: (tx - ty) * (this.tileWidth / 2), y: (tx + ty) * (this.tileHeight / 2) };
  }

  worldToTile(wx: number, wy: number): WorldPoint {
    const a = wx / (this.tileWidth / 2);
    const b = wy / (this.tileHeight / 2);
    return { x: (a + b) / 2, y: (b - a) / 2 };
  }

  tileAt(wx: number, wy: number): WorldPoint {
    const t = this.worldToTile(wx, wy);
    return { x: Math.floor(t.x), y: Math.floor(t.y) };
  }

  footprintCorners(tx: number, ty: number, w: number, h: number): readonly [WorldPoint, WorldPoint, WorldPoint, WorldPoint] {
    return [this.tileToWorld(tx, ty), this.tileToWorld(tx + w, ty), this.tileToWorld(tx + w, ty + h), this.tileToWorld(tx, ty + h)];
  }

  footprintBounds(tx: number, ty: number, w: number, h: number): WorldRect {
    const [n, e, s, west] = this.footprintCorners(tx, ty, w, h);
    return { x: west.x, y: n.y, width: e.x - west.x, height: s.y - n.y };
  }

  worldBounds(mapWidth: number, mapHeight: number): WorldRect {
    return this.footprintBounds(0, 0, mapWidth, mapHeight);
  }

  tilesInView(view: WorldRect, mapWidth: number, mapHeight: number): TileRange {
    const corners = this.viewQuad(view);
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    return {
      x0: Math.max(0, Math.floor(Math.min(...xs))),
      y0: Math.max(0, Math.floor(Math.min(...ys))),
      x1: Math.min(mapWidth - 1, Math.ceil(Math.max(...xs))),
      y1: Math.min(mapHeight - 1, Math.ceil(Math.max(...ys))),
    };
  }

  viewQuad(view: WorldRect): readonly [WorldPoint, WorldPoint, WorldPoint, WorldPoint] {
    return [
      this.worldToTile(view.x, view.y),
      this.worldToTile(view.x + view.width, view.y),
      this.worldToTile(view.x + view.width, view.y + view.height),
      this.worldToTile(view.x, view.y + view.height),
    ];
  }

  depthOf(tx: number, ty: number): number {
    return tx + ty;
  }
}

/** The dimetric view at its default scale (128 × 64 tiles). */
export const DIMETRIC = new DimetricProjection(128, 64);
