import type { Projection, TileRange, WorldPoint, WorldRect } from './index';

/**
 * Top-down square tiles: world = tile × size. Exactly the maths the renderer
 * has always used (16 px tiles), gathered in one place.
 */
export class OrthoProjection implements Projection {
  readonly id = 'ortho' as const;
  readonly tileWidth: number;
  readonly tileHeight: number;

  constructor(readonly size: number) {
    this.tileWidth = size;
    this.tileHeight = size;
  }

  tileToWorld(tx: number, ty: number): WorldPoint {
    return { x: tx * this.size, y: ty * this.size };
  }

  worldToTile(wx: number, wy: number): WorldPoint {
    return { x: wx / this.size, y: wy / this.size };
  }

  tileAt(wx: number, wy: number): WorldPoint {
    return { x: Math.floor(wx / this.size), y: Math.floor(wy / this.size) };
  }

  footprintBounds(tx: number, ty: number, w: number, h: number): WorldRect {
    return { x: tx * this.size, y: ty * this.size, width: w * this.size, height: h * this.size };
  }

  footprintCorners(tx: number, ty: number, w: number, h: number): readonly [WorldPoint, WorldPoint, WorldPoint, WorldPoint] {
    const s = this.size;
    return [
      { x: tx * s, y: ty * s },
      { x: (tx + w) * s, y: ty * s },
      { x: (tx + w) * s, y: (ty + h) * s },
      { x: tx * s, y: (ty + h) * s },
    ];
  }

  worldBounds(mapWidth: number, mapHeight: number): WorldRect {
    return { x: 0, y: 0, width: mapWidth * this.size, height: mapHeight * this.size };
  }

  tilesInView(view: WorldRect, mapWidth: number, mapHeight: number): TileRange {
    return {
      x0: Math.max(0, Math.floor(view.x / this.size)),
      y0: Math.max(0, Math.floor(view.y / this.size)),
      x1: Math.min(mapWidth - 1, Math.ceil((view.x + view.width) / this.size)),
      y1: Math.min(mapHeight - 1, Math.ceil((view.y + view.height) / this.size)),
    };
  }

  viewQuad(view: WorldRect): readonly [WorldPoint, WorldPoint, WorldPoint, WorldPoint] {
    const a = this.worldToTile(view.x, view.y);
    const b = this.worldToTile(view.x + view.width, view.y + view.height);
    return [
      { x: a.x, y: a.y },
      { x: b.x, y: a.y },
      { x: b.x, y: b.y },
      { x: a.x, y: b.y },
    ];
  }

  depthOf(_tx: number, ty: number): number {
    return ty;
  }
}

/** The projection the game uses today. */
export const ORTHO = new OrthoProjection(16);
