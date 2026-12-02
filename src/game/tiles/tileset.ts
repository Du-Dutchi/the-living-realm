/**
 * Procedural placeholder pixel art. Paints a tileset (terrain variants +
 * resource overlays) and the communal hall onto plain canvases so there are
 * no external assets yet. Real art will replace this behind the same indices.
 */
import { ALL_TERRAINS, ResourceType, TERRAIN_COUNT, Terrain } from '../../engine';
import { TERRAIN_COLOURS, TILE_SIZE } from '../palette';

export const VARIANTS = 4;
/** Tiles are padded and edge-extruded to stop seams at fractional zoom. */
export const TILE_MARGIN = 1;
export const TILE_SPACING = 2;
const COLUMNS = 16;

const OVERLAY_RESOURCES = [ResourceType.Stone, ResourceType.Iron, ResourceType.WildFood] as const;
type OverlayResource = (typeof OVERLAY_RESOURCES)[number];

/** Semi-transparent darkening tile laid over unexplored land. */
export const FOG_TILE_INDEX = (TERRAIN_COUNT + OVERLAY_RESOURCES.length) * VARIANTS;

export function terrainTileIndex(terrain: number, variant: number): number {
  return terrain * VARIANTS + (variant % VARIANTS);
}

/** Tile index for a resource overlay, or -1 when the resource has no overlay. */
export function overlayTileIndex(resource: number, variant: number): number {
  const slot = OVERLAY_RESOURCES.indexOf(resource as OverlayResource);
  if (slot < 0) return -1;
  return TERRAIN_COUNT * VARIANTS + slot * VARIANTS + (variant % VARIANTS);
}

export function tileHash(x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

type Ctx = CanvasRenderingContext2D;

export function createTilesetCanvas(): HTMLCanvasElement {
  const total = FOG_TILE_INDEX + 1;
  const rows = Math.ceil(total / COLUMNS);
  const stride = TILE_SIZE + TILE_SPACING;
  const canvas = document.createElement('canvas');
  canvas.width = TILE_MARGIN * 2 + COLUMNS * stride - TILE_SPACING;
  canvas.height = TILE_MARGIN * 2 + rows * stride - TILE_SPACING;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.imageSmoothingEnabled = false;

  const origin = (index: number): [number, number] => [
    TILE_MARGIN + (index % COLUMNS) * stride,
    TILE_MARGIN + Math.floor(index / COLUMNS) * stride,
  ];

  for (const terrain of ALL_TERRAINS) {
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(terrainTileIndex(terrain, v));
      paintTerrain(ctx, ox, oy, terrain, tileHash(terrain * 31 + 7, v * 17 + 3));
      extrude(ctx, ox, oy);
    }
  }
  for (const r of OVERLAY_RESOURCES) {
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(overlayTileIndex(r, v));
      paintOverlay(ctx, ox, oy, r, tileHash(r * 13 + 5, v * 29 + 11));
      extrude(ctx, ox, oy);
    }
  }
  const [fx, fy] = origin(FOG_TILE_INDEX);
  ctx.fillStyle = 'rgba(8, 10, 20, 0.58)';
  ctx.fillRect(fx - 1, fy - 1, TILE_SIZE + 2, TILE_SIZE + 2);
  return canvas;
}

/** Copy each tile's edge pixels outward by one so sampling never bleeds. */
function extrude(ctx: Ctx, ox: number, oy: number): void {
  const T = TILE_SIZE;
  const c = ctx.canvas;
  ctx.drawImage(c, ox, oy, T, 1, ox, oy - 1, T, 1);
  ctx.drawImage(c, ox, oy + T - 1, T, 1, ox, oy + T, T, 1);
  ctx.drawImage(c, ox, oy - 1, 1, T + 2, ox - 1, oy - 1, 1, T + 2);
  ctx.drawImage(c, ox + T - 1, oy - 1, 1, T + 2, ox + T, oy - 1, 1, T + 2);
}

function px(ctx: Ctx, colour: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

function speckle(ctx: Ctx, ox: number, oy: number, colour: string, hash: number, count: number, size = 2): void {
  for (let i = 0; i < count; i++) {
    const h = tileHash(hash + i * 97, i * 31);
    px(ctx, colour, ox + (h % (TILE_SIZE - size)), oy + ((h >>> 8) % (TILE_SIZE - size)), size, size);
  }
}

function tree(ctx: Ctx, x: number, y: number, leaf: string, shade: string): void {
  px(ctx, leaf, x + 2, y, 2, 1);
  px(ctx, leaf, x + 1, y + 1, 4, 2);
  px(ctx, leaf, x, y + 3, 6, 2);
  px(ctx, shade, x + 3, y + 1, 2, 4);
  px(ctx, '#3e2a18', x + 2, y + 5, 2, 2);
}

function paintTerrain(ctx: Ctx, ox: number, oy: number, terrain: Terrain, hash: number): void {
  const c = TERRAIN_COLOURS[terrain];
  const T = TILE_SIZE;
  px(ctx, c.base, ox, oy, T, T);

  switch (terrain) {
    case Terrain.DeepWater:
    case Terrain.ShallowWater:
    case Terrain.Lake:
      speckle(ctx, ox, oy, c.detail, hash, 3, 3);
      px(ctx, c.accent, ox + 2 + (hash % 6), oy + 4 + ((hash >>> 4) % 4), 4, 1);
      px(ctx, c.accent, ox + 7 + ((hash >>> 8) % 5), oy + 10 + ((hash >>> 12) % 3), 3, 1);
      break;
    case Terrain.River:
      speckle(ctx, ox, oy, c.detail, hash, 4, 2);
      px(ctx, c.accent, ox + 3 + (hash % 4), oy + 3, 1, 4);
      px(ctx, c.accent, ox + 9 + ((hash >>> 6) % 4), oy + 8, 1, 5);
      break;
    case Terrain.Sand:
      speckle(ctx, ox, oy, c.detail, hash, 5, 1);
      speckle(ctx, ox, oy, c.accent, hash >>> 3, 3, 1);
      break;
    case Terrain.Grassland:
      speckle(ctx, ox, oy, c.detail, hash, 4);
      speckle(ctx, ox, oy, c.accent, hash >>> 5, 2, 1);
      if ((hash & 3) === 0) px(ctx, '#e8d870', ox + 4 + (hash % 8), oy + 5 + ((hash >>> 3) % 8)); // wildflower
      break;
    case Terrain.FertileSoil:
      // Rich dark earth showing through lush grass.
      for (let row = 2; row < T; row += 5) px(ctx, c.detail, ox + 1 + ((hash >>> row) % 3), oy + row, 11, 2);
      speckle(ctx, ox, oy, c.accent, hash, 4);
      break;
    case Terrain.Forest:
      speckle(ctx, ox, oy, c.detail, hash, 2);
      tree(ctx, ox + 1 + (hash % 3), oy + 1, c.accent, c.detail);
      tree(ctx, ox + 8 + ((hash >>> 4) % 2), oy + 7 + ((hash >>> 6) % 2), c.accent, c.detail);
      break;
    case Terrain.DenseForest:
      tree(ctx, ox, oy, c.accent, c.detail);
      tree(ctx, ox + 8, oy + 1, c.accent, c.detail);
      tree(ctx, ox + 3, oy + 8, c.accent, c.detail);
      tree(ctx, ox + 10, oy + 9, c.accent, c.detail);
      break;
    case Terrain.Hills:
      speckle(ctx, ox, oy, c.detail, hash, 2);
      px(ctx, c.accent, ox + 2, oy + 8, 6, 2);
      px(ctx, c.accent, ox + 3, oy + 7, 4, 1);
      px(ctx, c.detail, ox + 2, oy + 10, 6, 1);
      px(ctx, c.accent, ox + 9, oy + 4, 5, 2);
      px(ctx, c.detail, ox + 9, oy + 6, 5, 1);
      break;
    case Terrain.Mountain:
      px(ctx, c.detail, ox + 1, oy + 9, 14, 6);
      px(ctx, c.detail, ox + 3, oy + 6, 10, 3);
      px(ctx, c.detail, ox + 5, oy + 3, 6, 3);
      px(ctx, '#8e8a84', ox + 2, oy + 9, 5, 5);
      px(ctx, c.accent, ox + 6, oy + 2, 4, 2);
      px(ctx, c.accent, ox + 7, oy + 1, 2, 1);
      break;
  }
}

function paintOverlay(ctx: Ctx, ox: number, oy: number, resource: OverlayResource, hash: number): void {
  // Transparent background; only the marker is drawn.
  const dx = hash % 3;
  const dy = (hash >>> 3) % 3;
  switch (resource) {
    case ResourceType.Stone:
      px(ctx, '#4a4744', ox + 3 + dx, oy + 8 + dy, 7, 5);
      px(ctx, '#bdb8b0', ox + 3 + dx, oy + 7 + dy, 6, 4);
      px(ctx, '#e6e2da', ox + 4 + dx, oy + 7 + dy, 2, 1);
      px(ctx, '#4a4744', ox + 9 + dx, oy + 4 + dy, 4, 3);
      px(ctx, '#a8a39b', ox + 9 + dx, oy + 3 + dy, 3, 3);
      break;
    case ResourceType.Iron:
      px(ctx, '#3a3532', ox + 3 + dx, oy + 7 + dy, 9, 6);
      px(ctx, '#6e6660', ox + 3 + dx, oy + 6 + dy, 8, 5);
      px(ctx, '#c46a3a', ox + 5 + dx, oy + 7 + dy, 2, 1);
      px(ctx, '#c46a3a', ox + 8 + dx, oy + 9 + dy, 2, 1);
      px(ctx, '#e08a50', ox + 4 + dx, oy + 9 + dy, 1, 1);
      break;
    case ResourceType.WildFood:
      px(ctx, '#1f4a1a', ox + 3 + dx, oy + 6 + dy, 9, 6);
      px(ctx, '#2f6a26', ox + 4 + dx, oy + 5 + dy, 7, 6);
      px(ctx, '#d43a4a', ox + 5 + dx, oy + 7 + dy, 1, 1);
      px(ctx, '#d43a4a', ox + 8 + dx, oy + 6 + dy, 1, 1);
      px(ctx, '#d43a4a', ox + 9 + dx, oy + 9 + dy, 1, 1);
      px(ctx, '#7a3ab0', ox + 6 + dx, oy + 9 + dy, 1, 1);
      break;
  }
}

/** 3×3-tile communal hall: timber longhouse with thatched roof. */
export function createCommunalHallCanvas(): HTMLCanvasElement {
  const S = TILE_SIZE * 3;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');

  // Packed-earth yard.
  px(ctx, '#9b7e54', 1, 2, S - 2, S - 3);
  px(ctx, '#8a6d46', 3, S - 6, S - 6, 4);
  // Shadow.
  px(ctx, 'rgba(0,0,0,0.35)', 6, 20, 40, 22);
  // Walls (timber frame + wattle).
  px(ctx, '#d8c49a', 5, 20, 38, 20);
  for (let x = 5; x <= 41; x += 6) px(ctx, '#5a3a22', x, 20, 2, 20);
  px(ctx, '#5a3a22', 5, 20, 38, 2);
  px(ctx, '#5a3a22', 5, 38, 38, 2);
  // Thatched roof.
  for (let row = 0; row < 14; row++) {
    const inset = Math.max(0, 13 - row);
    px(ctx, row % 3 === 0 ? '#b8892e' : '#d4a645', 3 + inset, 7 + row, S - 6 - inset * 2, 1);
  }
  px(ctx, '#8a6420', 3, 20, S - 6, 2);
  px(ctx, '#7a4f1c', 16, 6, 16, 2); // ridge beam
  // Door, windows, smoke hole.
  px(ctx, '#3a2412', 21, 29, 6, 11);
  px(ctx, '#6a4426', 22, 30, 4, 10);
  px(ctx, '#2a1a0e', 10, 27, 4, 4);
  px(ctx, '#2a1a0e', 34, 27, 4, 4);
  px(ctx, '#f2c45a', 11, 28, 2, 2);
  px(ctx, '#f2c45a', 35, 28, 2, 2);
  px(ctx, '#4a3a2a', 22, 3, 4, 4);
  return canvas;
}

// ── Activity status icons ────────────────────────────────────────────────

export const ICON_SIZE = 11;

/**
 * One 11×11 speech-bubble icon per activity, laid out in a row. Returns the
 * canvas and each activity's x offset (used to register texture frames).
 */
export function createActivityIconsCanvas(activities: readonly string[]): { canvas: HTMLCanvasElement; offsets: Map<string, number> } {
  const S = ICON_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = activities.length * (S + 1);
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const offsets = new Map<string, number>();

  activities.forEach((activity, n) => {
    const ox = n * (S + 1);
    offsets.set(activity, ox);
    // Bubble.
    px(ctx, '#2a1d12', ox + 1, 0, S - 2, S);
    px(ctx, '#2a1d12', ox, 1, S, S - 2);
    px(ctx, '#fff4d6', ox + 1, 1, S - 2, S - 2);
    const o = (x: number, y: number, w = 1, h = 1, c = '#2a1d12'): void => px(ctx, c, ox + x, y, w, h);
    switch (activity) {
      case 'idle':
        o(3, 5); o(5, 5); o(7, 5);
        break;
      case 'walking':
        o(3, 3, 2, 3, '#6a4426'); o(3, 6, 3, 1, '#6a4426');
        o(6, 5, 2, 3, '#6a4426'); o(6, 8, 3, 1, '#6a4426');
        break;
      case 'exploring':
        o(2, 4, 7, 3, '#ffffff'); o(3, 3, 5, 1); o(3, 7, 5, 1); o(2, 5); o(8, 5);
        o(4, 4, 3, 3, '#3a6ea8'); o(5, 5);
        break;
      case 'gathering_food':
        o(3, 2, 4, 2, '#2f6a26'); o(2, 4, 3, 3, '#c0394a'); o(6, 4, 3, 3, '#c0394a'); o(4, 6, 3, 3, '#d43a4a');
        break;
      case 'chopping_wood':
        o(3, 3, 1, 6, '#8a5a2a'); o(4, 2, 1, 1, '#8a5a2a'); o(5, 2, 3, 3, '#9aa0a6'); o(7, 3, 1, 3, '#d8dde2');
        break;
      case 'gathering_stone':
        o(2, 5, 4, 3, '#8e8a84'); o(5, 3, 4, 4, '#b5b0a8'); o(6, 3, 2, 1, '#e4e4e4'); o(2, 8, 7, 1, '#5b5752');
        break;
      case 'carrying':
        o(3, 3, 5, 6, '#c9a46a'); o(4, 2, 3, 1, '#8a6420'); o(3, 8, 5, 1, '#8a6420');
        break;
      case 'depositing':
        o(5, 1, 1, 4, '#3a7a2a'); o(4, 3, 3, 1, '#3a7a2a'); o(2, 6, 7, 3, '#8a5a2a'); o(3, 6, 5, 1, '#c9a46a');
        break;
      case 'eating':
        o(2, 5, 7, 1, '#8a5a2a'); o(3, 6, 5, 2, '#8a5a2a'); o(3, 4, 5, 1, '#e8c070');
        o(4, 1, 1, 2, '#9aa0a6'); o(6, 2, 1, 2, '#9aa0a6');
        break;
      case 'resting':
        o(2, 6, 3, 1, '#3a6ea8'); o(4, 5); o(3, 4, 2, 1, '#3a6ea8');
        o(6, 2, 3, 1, '#3a6ea8'); o(7, 3); o(6, 4, 3, 1, '#3a6ea8');
        break;
      default:
        o(5, 3, 1, 4); o(5, 8);
    }
  });
  return { canvas, offsets };
}
