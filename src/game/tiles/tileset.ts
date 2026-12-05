/**
 * Procedural placeholder pixel art. Paints a tileset (terrain variants,
 * resource overlays, fog and footpath/road levels) onto a plain canvas so
 * there are no external assets yet. Real art will replace this behind the
 * same indices. Building art lives in buildings.ts.
 */
import { ALL_TERRAINS, ResourceType, TERRAIN_COUNT, Terrain } from '../../engine';
import { AUTUMN_LEAVES, TILE_SIZE, terrainColours } from '../palette';

export const VARIANTS = 4;
/** Tiles are padded and edge-extruded to stop seams at fractional zoom. */
export const TILE_MARGIN = 1;
export const TILE_SPACING = 2;
export const COLUMNS = 16;

const OVERLAY_RESOURCES = [ResourceType.Stone, ResourceType.Iron, ResourceType.WildFood] as const;
type OverlayResource = (typeof OVERLAY_RESOURCES)[number];

/** Opaque tile laid over unexplored land (it conceals everything). */
export const FOG_TILE_INDEX = (TERRAIN_COUNT + OVERLAY_RESOURCES.length) * VARIANTS;

/** Footpath, dirt road, improved road and paved road tiles follow the fog tile. */
export const PATH_LEVELS = 4;

/** Timber bridge deck over a river tile. */
export const BRIDGE_TILE_INDEX = FOG_TILE_INDEX + 1 + PATH_LEVELS * VARIANTS;

/** Semi-transparent tile over explored land that is out of sight right now. */
export const FOG_MEMORY_INDEX = BRIDGE_TILE_INDEX + 1;

/** Tile index for a path level (1..4), or -1 for none. */
export function pathTileIndex(level: number, variant: number): number {
  if (level <= 0 || level > PATH_LEVELS) return -1;
  return FOG_TILE_INDEX + 1 + (level - 1) * VARIANTS + (variant % VARIANTS);
}

/** Tile for the path layer: a bridge deck wins over any road level. */
export function roadTileIndex(level: number, bridged: boolean, variant: number): number {
  return bridged ? BRIDGE_TILE_INDEX : pathTileIndex(level, variant);
}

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

/** Frames of tile animation (water flow, swaying trees). */
export const TILE_FRAMES = 4;

/**
 * The tileset for a season and animation frame. The renderer keeps one per
 * season × frame and swaps them a few times a second; every tile keeps its
 * index, so the tilemaps never change.
 */
export function createTilesetCanvas(season = 1, frame = 0): HTMLCanvasElement {
  const total = FOG_MEMORY_INDEX + 1;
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
      paintTerrain(ctx, ox, oy, terrain, tileHash(terrain * 31 + 7, v * 17 + 3), season, frame);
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
  // Unexplored: solid, with a faint parchment-dark texture so it isn't flat black.
  const [fx, fy] = origin(FOG_TILE_INDEX);
  ctx.fillStyle = '#0d0f16';
  ctx.fillRect(fx - 1, fy - 1, TILE_SIZE + 2, TILE_SIZE + 2);
  speckle(ctx, fx, fy, '#141824', 0x5eed, 6, 2);
  // Explored but out of sight: the remembered map, dimmed.
  const [mx, my] = origin(FOG_MEMORY_INDEX);
  ctx.fillStyle = 'rgba(10, 12, 24, 0.5)';
  ctx.fillRect(mx - 1, my - 1, TILE_SIZE + 2, TILE_SIZE + 2);
  for (let level = 1; level <= PATH_LEVELS; level++) {
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(pathTileIndex(level, v));
      paintPath(ctx, ox, oy, level, tileHash(level * 41 + 3, v * 23 + 9));
      extrude(ctx, ox, oy);
    }
  }
  const [bx, by] = origin(BRIDGE_TILE_INDEX);
  paintBridge(ctx, bx, by);
  extrude(ctx, bx, by);
  return canvas;
}

/** Planked deck with rails, laid across the river. */
function paintBridge(ctx: Ctx, ox: number, oy: number): void {
  const T = TILE_SIZE;
  px(ctx, '#7a5532', ox, oy, T, T);
  for (let row = 0; row < T; row += 3) px(ctx, '#94683d', ox, oy + row, T, 2);
  px(ctx, '#4a3220', ox, oy, 2, T);
  px(ctx, '#4a3220', ox + T - 2, oy, 2, T);
  px(ctx, '#c9a676', ox + 2, oy, 1, T);
  px(ctx, '#c9a676', ox + T - 3, oy, 1, T);
}

/**
 * Worn ground. Footpaths are patchy trodden earth that lets grass show
 * through, so a line of them reads as a track; dirt paths are solid with
 * ruts; wooden paths are planks across the way; stone paths are cobbles.
 */
function paintPath(ctx: Ctx, ox: number, oy: number, level: number, hash: number): void {
  const T = TILE_SIZE;
  if (level === 1) {
    // Sandy trodden earth, full-bleed so neighbouring tiles join into a track.
    ctx.fillStyle = 'rgba(216, 190, 132, 0.55)';
    ctx.fillRect(ox, oy, T, T);
    speckle(ctx, ox + 1, oy + 1, 'rgba(150, 120, 76, 0.6)', hash, 4, 1);
    speckle(ctx, ox + 1, oy + 1, 'rgba(240, 220, 170, 0.6)', hash >>> 7, 3, 1);
    return;
  }
  if (level === 2) {
    px(ctx, '#9b7e54', ox, oy, T, T);
    px(ctx, '#836844', ox + 4, oy, 1, T);
    px(ctx, '#836844', ox + 11, oy, 1, T);
    speckle(ctx, ox, oy, '#a88c60', hash, 6, 1);
    return;
  }
  if (level === 3) {
    // Planks laid across the way, each a slightly different brown, with dark seams and nail heads.
    const tones = ['#9a6a3c', '#a8774a', '#8f6236', '#a27044'];
    for (let row = 0; row < T; row += 4) {
      px(ctx, tones[((hash >>> row) + row) % tones.length] as string, ox, oy + row, T, 3);
      px(ctx, '#5e3d20', ox, oy + row + 3, T, 1);
      px(ctx, '#c08d5a', ox + ((hash >>> (row + 2)) % (T - 4)), oy + row, 3, 1);
      px(ctx, '#3e2814', ox + 2, oy + row + 1, 1, 1);
      px(ctx, '#3e2814', ox + T - 3, oy + row + 1, 1, 1);
    }
    return;
  }
  px(ctx, '#8e8a84', ox, oy, T, T);
  for (let row = 0; row < T; row += 4) {
    const shift = (row / 4) % 2 === 0 ? 0 : 2;
    for (let col = -shift; col < T; col += 4) px(ctx, '#a8a39b', ox + Math.max(0, col), oy + row, 3, 3);
  }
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

/** Crown sway per animation frame (trunks stay put). */
const SWAY = [0, 1, 0, -1] as const;

/** A tree: crown in the season's leaf colour, swaying with the frame; snow-capped in winter. */
function tree(ctx: Ctx, x: number, y: number, leaf: string, shade: string, season: number, frame: number, hash: number): void {
  const dx = SWAY[(frame + (hash & 3)) % 4] ?? 0;
  const crown = season === 2 ? (AUTUMN_LEAVES[hash % AUTUMN_LEAVES.length] as string) : leaf;
  px(ctx, '#3e2a18', x + 2, y + 5, 2, 2);
  if (season === 3) {
    // Evergreen silhouette with snow on the boughs.
    px(ctx, crown, x + 2 + dx, y, 2, 2);
    px(ctx, crown, x + 1 + dx, y + 2, 4, 1);
    px(ctx, crown, x + dx, y + 3, 6, 2);
    px(ctx, shade, x + 3 + dx, y + 2, 2, 3);
    px(ctx, '#ffffff', x + 2 + dx, y, 2, 1);
    px(ctx, '#f2f6f8', x + 1 + dx, y + 2, 2, 1);
    px(ctx, '#f2f6f8', x + dx, y + 3, 2, 1);
    return;
  }
  px(ctx, crown, x + 2 + dx, y, 2, 1);
  px(ctx, crown, x + 1 + dx, y + 1, 4, 2);
  px(ctx, crown, x + dx, y + 3, 6, 2);
  px(ctx, shade, x + 3 + dx, y + 1, 2, 4);
  px(ctx, '#ffffff33', x + 1 + dx, y + 1, 1, 1); // light from the upper left
}

/** Moving glints: water shimmers and rivers run, a step per frame. */
function ripples(ctx: Ctx, ox: number, oy: number, colour: string, hash: number, frame: number, river: boolean): void {
  const T = TILE_SIZE;
  if (river) {
    for (let k = 0; k < 3; k++) {
      const x = (3 + k * 5 + ((hash >>> (k * 3)) % 3)) % T;
      const y = (((hash >>> (k * 5)) % T) + frame * 4) % T;
      px(ctx, colour, ox + x, oy + y, 1, Math.min(3, T - y));
    }
    return;
  }
  const len = 3 + (frame % 2);
  px(ctx, colour, ox + ((2 + (hash % 6) + frame) % (T - len)), oy + 4 + ((hash >>> 4) % 4), len, 1);
  px(ctx, colour, ox + ((7 + ((hash >>> 8) % 5) + T - frame) % (T - 3)), oy + 10 + ((hash >>> 12) % 3), 3, 1);
}

function paintTerrain(ctx: Ctx, ox: number, oy: number, terrain: Terrain, hash: number, season = 1, frame = 0): void {
  const c = terrainColours(terrain, season);
  const T = TILE_SIZE;
  px(ctx, c.base, ox, oy, T, T);
  const winter = season === 3;

  switch (terrain) {
    case Terrain.DeepWater:
    case Terrain.ShallowWater:
    case Terrain.Lake:
      speckle(ctx, ox, oy, c.detail, hash, 3, 3);
      ripples(ctx, ox, oy, c.accent, hash, frame, false);
      break;
    case Terrain.River:
      speckle(ctx, ox, oy, c.detail, hash, 4, 2);
      ripples(ctx, ox, oy, c.accent, hash, frame, true);
      break;
    case Terrain.Sand:
      speckle(ctx, ox, oy, c.detail, hash, 5, 1);
      speckle(ctx, ox, oy, c.accent, hash >>> 3, 3, 1);
      break;
    case Terrain.Grassland:
      speckle(ctx, ox, oy, c.detail, hash, 4);
      speckle(ctx, ox, oy, c.accent, hash >>> 5, 2, 1);
      if (!winter && season !== 2 && (hash & 3) === 0) {
        const flower = season === 0 ? ((hash >>> 9) & 1 ? '#e88ab0' : '#fff4f0') : '#e8d870';
        px(ctx, flower, ox + 4 + (hash % 8), oy + 5 + ((hash >>> 3) % 8));
        if (season === 0) px(ctx, flower, ox + 2 + ((hash >>> 5) % 10), oy + 2 + ((hash >>> 7) % 10));
      }
      // Grass blades lean with the breeze.
      if (!winter) px(ctx, c.accent, ox + 6 + ((hash >>> 11) % 6) + (frame === 1 ? 1 : frame === 3 ? -1 : 0), oy + 11 + ((hash >>> 13) % 3), 1, 2);
      break;
    case Terrain.FertileSoil:
      for (let row = 2; row < T; row += 5) px(ctx, c.detail, ox + 1 + ((hash >>> row) % 3), oy + row, 11, 2);
      speckle(ctx, ox, oy, c.accent, hash, 4);
      break;
    case Terrain.Forest:
      speckle(ctx, ox, oy, winter ? '#b8c4cc' : c.detail, hash, 2);
      tree(ctx, ox + 1 + (hash % 3), oy + 1, c.accent, c.detail, season, frame, hash);
      tree(ctx, ox + 8 + ((hash >>> 4) % 2), oy + 7 + ((hash >>> 6) % 2), c.accent, c.detail, season, frame, hash >>> 3);
      break;
    case Terrain.DenseForest:
      tree(ctx, ox, oy, c.accent, c.detail, season, frame, hash);
      tree(ctx, ox + 8, oy + 1, c.accent, c.detail, season, frame, hash >>> 2);
      tree(ctx, ox + 3, oy + 8, c.accent, c.detail, season, frame, hash >>> 4);
      tree(ctx, ox + 10, oy + 9, c.accent, c.detail, season, frame, hash >>> 6);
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
      if (winter) px(ctx, c.accent, ox + 4, oy + 4, 8, 2);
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
      case 'defending':
        o(3, 2, 5, 2, '#923c34'); o(3, 4, 5, 2, '#c58746');
        o(4, 6, 3, 2, '#923c34'); o(5, 8, 1, 1, '#923c34');
        break;
      case 'gathering_remains':
        o(3, 5, 5, 3, '#7c3841'); o(4, 4, 3, 2, '#a65658'); o(5, 2, 1, 2, '#5d3727');
        break;
      case 'gathering_food':
        o(3, 2, 4, 2, '#2f6a26'); o(2, 4, 3, 3, '#c0394a'); o(6, 4, 3, 3, '#c0394a'); o(4, 6, 3, 3, '#d43a4a');
        break;
      case 'hunting':
        // A spear, point up and to the right.
        o(2, 8, 1, 1, '#8a5a2a'); o(3, 7, 1, 1, '#8a5a2a'); o(4, 6, 1, 1, '#8a5a2a'); o(5, 5, 1, 1, '#8a5a2a'); o(6, 4, 1, 1, '#8a5a2a');
        o(7, 2, 2, 2, '#9aa0a6'); o(8, 2, 1, 1, '#d8dde2'); o(6, 3, 1, 1, '#9aa0a6');
        break;
      case 'herding':
        // A shepherd's crook.
        o(5, 4, 1, 6, '#8a5a2a'); o(5, 2, 1, 1, '#8a5a2a'); o(6, 1, 2, 1, '#8a5a2a'); o(8, 2, 1, 2, '#8a5a2a');
        break;
      case 'butchering':
        // A cleaver.
        o(2, 3, 5, 4, '#9aa0a6'); o(2, 3, 5, 1, '#d8dde2'); o(7, 5, 3, 1, '#8a5a2a');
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
      case 'constructing':
        // Hammer.
        o(3, 2, 5, 2, '#6e6660'); o(3, 2, 1, 3, '#9aa0a6'); o(5, 4, 1, 5, '#8a5a2a');
        break;
      case 'farming':
        // Wheat sheaf.
        o(5, 2, 1, 7, '#8a6420'); o(3, 3, 1, 5, '#8a6420'); o(7, 3, 1, 5, '#8a6420');
        o(4, 1, 3, 2, '#e8c050'); o(2, 2, 2, 2, '#e8c050'); o(7, 2, 2, 2, '#e8c050'); o(3, 7, 5, 1, '#c9a46a');
        break;
      case 'crafting':
        // Anvil with a spark.
        o(2, 5, 7, 2, '#3a3532'); o(4, 7, 3, 2, '#3a3532'); o(3, 9, 5, 1, '#3a3532'); o(2, 4, 6, 1, '#6e6660');
        o(7, 2, 1, 1, '#f2c45a'); o(8, 1, 1, 1, '#e08a50');
        break;
      case 'studying':
        // An open book.
        o(1, 3, 4, 6, '#efe4c8'); o(6, 3, 4, 6, '#efe4c8'); o(5, 3, 1, 7, '#6b4a2b'); o(2, 5, 2, 1, '#6e6660'); o(7, 5, 2, 1, '#6e6660'); o(2, 7, 2, 1, '#6e6660'); o(7, 7, 2, 1, '#6e6660');
        break;
      case 'collecting_firewood':
        // Bundle of sticks.
        o(2, 6, 7, 1, '#8a5a2a'); o(2, 4, 7, 1, '#9a6a34'); o(2, 8, 7, 1, '#7a4f1c'); o(4, 3, 1, 7, '#c9a46a'); o(7, 3, 1, 7, '#c9a46a');
        break;
      case 'drinking':
        // Cup of water.
        o(3, 3, 5, 6, '#9aa0a6'); o(4, 4, 3, 3, '#3a86c6'); o(8, 4, 1, 3, '#9aa0a6');
        break;
      case 'warming':
        // Flame.
        o(4, 2, 2, 2, '#f2c45a'); o(3, 4, 4, 3, '#e08a50'); o(4, 5, 2, 2, '#f2c45a'); o(2, 8, 7, 1, '#6a4426');
        break;
      case 'socialising':
        // Two heads.
        o(2, 3, 3, 3, '#c98a5a'); o(6, 3, 3, 3, '#c98a5a'); o(2, 7, 3, 2, '#3a6ea8'); o(6, 7, 3, 2, '#c0394a');
        break;
      case 'playing':
        // Ball.
        o(3, 3, 5, 5, '#c0394a'); o(4, 4, 2, 1, '#ffffff');
        break;
      case 'sick':
        // Red cross.
        o(4, 2, 3, 7, '#c0394a'); o(2, 4, 7, 3, '#c0394a');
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
