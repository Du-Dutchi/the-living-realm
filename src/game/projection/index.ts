/**
 * Projection: the one place where logical tile coordinates (the simulation's
 * x, y) become world pixels on screen and back. Renderers, picking, culling,
 * the camera and the minimap go through it, so the view can change from
 * top-down squares (OrthoProjection) to 2:1 dimetric (graphics Phase 02)
 * without touching the simulation or the rest of the renderer.
 *
 * Conventions: tile (x, y) covers tile-space [x, x+1) × [y, y+1); its centre
 * is (x + 0.5, y + 0.5). Citizens' positions are tile-space points.
 */

export interface WorldPoint {
  readonly x: number;
  readonly y: number;
}

/** Axis-aligned rectangle in world pixels. */
export interface WorldRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Inclusive range of whole tiles, clamped to the map. */
export interface TileRange {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface Projection {
  readonly id: 'ortho' | 'dimetric';
  /** World pixels across one tile's display footprint (ortho: the square; dimetric: the diamond). */
  readonly tileWidth: number;
  readonly tileHeight: number;
  /** Tile-space point → world pixels. Integer coordinates are tile corners. */
  tileToWorld(tx: number, ty: number): WorldPoint;
  /** World pixels → tile-space point (fractional). */
  worldToTile(wx: number, wy: number): WorldPoint;
  /** The whole tile under a world point (may lie outside the map). */
  tileAt(wx: number, wy: number): WorldPoint;
  /** World bounding box of a w × h block of tiles starting at (tx, ty) — a building's footprint. */
  footprintBounds(tx: number, ty: number, w: number, h: number): WorldRect;
  /** The four ground corners of a w × h block of tiles in world pixels: north, east, south, west (top, right, bottom, left top-down). */
  footprintCorners(tx: number, ty: number, w: number, h: number): readonly [WorldPoint, WorldPoint, WorldPoint, WorldPoint];
  /** World bounding box of the whole map. */
  worldBounds(mapWidth: number, mapHeight: number): WorldRect;
  /** Whole tiles a world rectangle can show, clamped to the map (for culling and scanning the view). */
  tilesInView(view: WorldRect, mapWidth: number, mapHeight: number): TileRange;
  /** The four tile-space corners of a world rectangle (top-left, top-right, bottom-right, bottom-left). */
  viewQuad(view: WorldRect): readonly [WorldPoint, WorldPoint, WorldPoint, WorldPoint];
  /** Draw order for something standing at a tile-space point (higher draws in front). */
  depthOf(tx: number, ty: number): number;
}

export { OrthoProjection, ORTHO } from './ortho';
export { DimetricProjection, DIMETRIC } from './dimetric';
