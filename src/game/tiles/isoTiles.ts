/** Seasonal dimetric terrain, overlays and transition atlases. */
import { ResourceType, Terrain, ALL_TERRAINS } from '../../engine';
import { paintProp, PROP_FOOT_X, PROP_FOOT_Y } from '../art/iso/props';
import {
  BRIDGE_TILE_INDEX,
  COLUMNS,
  FOG_MEMORY_INDEX,
  FOG_TILE_INDEX,
  PATH_LEVELS,
  TILE_MARGIN,
  TILE_SPACING,
  VARIANTS,
  overlayTileIndex,
  pathTileIndex,
  terrainTileIndex,
  tileHash,
} from './tileset';
import { ISO_H, ISO_SHORE_TILES, ISO_W, ISO_WATER_TERRAINS, paintIsoShore, paintIsoSurface } from './isoSurface';
import { CORNERS, EDGE_DIRS, FRINGE_SOURCES, TRANSITION_BASE, TRANSITION_TILES, TRANSITION_VARIANTS, cornerTileIndex, transitionTileIndex } from './transitions';

export { ISO_H, ISO_W } from './isoSurface';

type Ctx = CanvasRenderingContext2D;

/** Small deterministic generator for a tile's decoration. */
function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The diamond's outline (inflated by `grow` px so neighbours overlap with no seams). */
function diamond(ctx: Ctx, ox: number, oy: number, grow = 0): void {
  ctx.beginPath();
  ctx.moveTo(ox + ISO_W / 2, oy - grow);
  ctx.lineTo(ox + ISO_W + grow * 2, oy + ISO_H / 2);
  ctx.lineTo(ox + ISO_W / 2, oy + ISO_H + grow);
  ctx.lineTo(ox - grow * 2, oy + ISO_H / 2);
  ctx.closePath();
}

/** A random point inside the diamond (with a margin from its edges, 0..0.5). */
function inside(r: () => number, ox: number, oy: number, margin = 0.08): [number, number] {
  const u = margin + r() * (1 - 2 * margin);
  const v = margin + r() * (1 - 2 * margin);
  // Tile-space (u, v) to the diamond's pixels.
  return [ox + ISO_W / 2 + (u - v) * (ISO_W / 2), oy + (u + v) * (ISO_H / 2)];
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = (v: number): string =>
    Math.max(0, Math.min(255, Math.round(v * f)))
      .toString(16)
      .padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

function speckles(ctx: Ctx, r: () => number, ox: number, oy: number, colour: string, n: number, size: number): void {
  ctx.fillStyle = colour;
  for (let k = 0; k < n; k++) {
    const [x, y] = inside(r, ox, oy, 0.02);
    ctx.beginPath();
    ctx.ellipse(x, y, size * (0.6 + r() * 0.8), size * 0.5 * (0.6 + r() * 0.8), 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Distant terrain uses the same silhouettes as the full-size props. */
function paintDistantProps(ctx: Ctx, ox: number, oy: number, terrain: Terrain, variant: number, season: number): void {
  const forest = terrain === Terrain.Forest || terrain === Terrain.DenseForest;
  if (!forest && terrain !== Terrain.Mountain) return;
  const r = rng(tileHash(terrain * 31 + 7, variant * 17 + 3));
  const n = forest ? (terrain === Terrain.DenseForest ? 6 : 4) : 4;
  const spots = Array.from({ length: n }, () => inside(r, ox, oy, 0.19)).sort((a, b) => a[1] - b[1]);
  ctx.save();
  diamond(ctx, ox, oy, 0);
  ctx.clip();
  for (const [x, y] of spots) {
    const kind = forest ? (r() < 0.68 ? 'conifer' : 'broadleaf') : 'boulder';
    const scale = forest ? 0.36 + r() * 0.14 : 0.85 + r() * 0.63;
    ctx.save();
    ctx.translate(x - PROP_FOOT_X * scale, y + 4 - PROP_FOOT_Y * scale);
    ctx.scale(scale, scale);
    paintProp(ctx, kind, Math.floor(r() * 3), season);
    ctx.restore();
  }
  ctx.restore();
}

function paintOverlay(ctx: Ctx, ox: number, oy: number, resource: number, hash: number): void {
  const r = rng(hash);
  if (resource === ResourceType.WildFood) {
    for (let k = 0; k < 3; k++) {
      const [x, y] = inside(r, ox, oy, 0.25);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.beginPath();
      ctx.ellipse(x + 4, y + 2, 10, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#2f6a26';
      ctx.beginPath();
      ctx.ellipse(x, y - 4, 10, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d43a4a';
      for (let b = 0; b < 5; b++) ctx.fillRect(x - 7 + r() * 14, y - 9 + r() * 9, 2, 2);
    }
    return;
  }
  const iron = resource === ResourceType.Iron;
  for (let k = 0; k < 4; k++) {
    const [x, y] = inside(r, ox, oy, 0.2);
    const s = 6 + r() * 6;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.5, y + 1, s, s * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = iron ? '#5e5853' : '#b8b2a8';
    ctx.beginPath();
    ctx.moveTo(x - s, y);
    ctx.lineTo(x - s * 0.4, y - s * 0.9);
    ctx.lineTo(x + s * 0.6, y - s * 0.7);
    ctx.lineTo(x + s, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = iron ? '#c46a3a' : '#e4e0d8';
    ctx.fillRect(x - s * 0.45, y - s * 0.75, s * 0.5, 2);
  }
}

function paintPath(ctx: Ctx, ox: number, oy: number, level: number, hash: number): void {
  const r = rng(hash);
  ctx.save();
  diamond(ctx, ox, oy, level === 1 ? 0 : 3);
  ctx.clip();
  if (level === 1) {
    ctx.globalAlpha = 0.5;
    speckles(ctx, r, ox, oy, '#d8be84', 26, 6);
    ctx.globalAlpha = 1;
  } else {
    const base = level === 2 ? '#9b7e54' : level === 3 ? '#9a6a3c' : '#8e8a84';
    ctx.fillStyle = base;
    ctx.fillRect(ox - 2, oy - 2, ISO_W + 4, ISO_H + 4);
    if (level === 3) {
      // Planks across the way, with dark seams.
      const tones = ['#9a6a3c', '#a8774a', '#8f6236', '#a27044'];
      for (let k = -17; k < 17; k++) {
        ctx.fillStyle = tones[(k + 17 + Math.floor(r() * 2)) % tones.length] as string;
        ctx.beginPath();
        ctx.moveTo(ox + k * 8, oy);
        ctx.lineTo(ox + k * 8 + 7, oy);
        ctx.lineTo(ox + k * 8 + 7 + 128, oy + 64);
        ctx.lineTo(ox + k * 8 + 128, oy + 64);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#5e3d20';
      ctx.lineWidth = 1.2;
      for (let k = -17; k < 17; k++) {
        ctx.beginPath();
        ctx.moveTo(ox + k * 8 + 7.5, oy);
        ctx.lineTo(ox + k * 8 + 7.5 + 128, oy + 64);
        ctx.stroke();
      }
    } else if (level === 4) {
      ctx.fillStyle = '#aaa59d';
      for (let y = 0; y < ISO_H; y += 6) for (let x = (y / 6) % 2 === 0 ? 0 : 5; x < ISO_W; x += 10) ctx.fillRect(ox + x, oy + y, 8, 4);
    } else {
      speckles(ctx, r, ox, oy, shade(base, 0.85), 30, 2);
      speckles(ctx, r, ox, oy, shade(base, 1.12), 20, 1.5);
    }
  }
  ctx.restore();
}

function paintBridge(ctx: Ctx, ox: number, oy: number): void {
  ctx.save();
  diamond(ctx, ox, oy, 3);
  ctx.clip();
  ctx.fillStyle = '#7a5532';
  ctx.fillRect(ox, oy, ISO_W, ISO_H);
  ctx.strokeStyle = '#94683d';
  ctx.lineWidth = 3;
  for (let k = -8; k < 16; k++) {
    ctx.beginPath();
    ctx.moveTo(ox + k * 8, oy);
    ctx.lineTo(ox + k * 8 + 128, oy + 64);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#4a3220';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(ox + ISO_W / 2, oy);
  ctx.lineTo(ox, oy + ISO_H / 2);
  ctx.moveTo(ox + ISO_W, oy + ISO_H / 2);
  ctx.lineTo(ox + ISO_W / 2, oy + ISO_H);
  ctx.stroke();
}

/** Edge midpoints of the diamond (NE, SE, SW, NW), in tile-local pixels. */
const EDGE_MID: ReadonlyArray<readonly [number, number]> = [
  [ISO_W * 0.75, ISO_H * 0.25],
  [ISO_W * 0.75, ISO_H * 0.75],
  [ISO_W * 0.25, ISO_H * 0.75],
  [ISO_W * 0.25, ISO_H * 0.25],
];
/** The diamond's corners N, E, S, W (the corner fringes' centres). */
const CORNER_PT: ReadonlyArray<readonly [number, number]> = [
  [ISO_W / 2, 0],
  [ISO_W, ISO_H / 2],
  [ISO_W / 2, ISO_H],
  [0, ISO_H / 2],
];
/** Each edge's end corners (N, E, S, W order around the diamond). */
const EDGE_ENDS: ReadonlyArray<readonly [readonly [number, number], readonly [number, number]]> = [
  [
    [ISO_W / 2, 0],
    [ISO_W, ISO_H / 2],
  ],
  [
    [ISO_W, ISO_H / 2],
    [ISO_W / 2, ISO_H],
  ],
  [
    [ISO_W / 2, ISO_H],
    [0, ISO_H / 2],
  ],
  [
    [0, ISO_H / 2],
    [ISO_W / 2, 0],
  ],
];

let scratch: [HTMLCanvasElement, HTMLCanvasElement] | null = null;
function scratchCanvases(): [HTMLCanvasElement, HTMLCanvasElement] {
  if (!scratch) {
    const make = (): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.width = ISO_W;
      c.height = ISO_H;
      return c;
    };
    scratch = [make(), make()];
  }
  return scratch;
}

/** Weathered fringes blend different ground materials along an edge or at an outer corner. */
function paintFringe(ctx: Ctx, ox: number, oy: number, kind: number, dir: number, variant: number, season: number, corner = false): void {
  const [maskCanvas, groundCanvas] = scratchCanvases();
  const m = maskCanvas.getContext('2d');
  const g = groundCanvas.getContext('2d');
  if (!m || !g) return;
  const source = FRINGE_SOURCES[kind] ?? Terrain.Grassland;
  const depth = source === Terrain.ShallowWater ? 0.51 : source === Terrain.Forest || source === Terrain.Mountain ? 0.34 : 0.4;
  const r = rng(tileHash(kind * 97 + dir * 13 + (corner ? 501 : 5), variant * 31 + 17));
  const [mx, my] = EDGE_MID[dir] as readonly [number, number];
  const [cx, cy] = EDGE_MID[(dir + 2) % 4] as readonly [number, number];
  const [[ax, ay], [bx, by]] = EDGE_ENDS[dir] as readonly [readonly [number, number], readonly [number, number]];
  const edgeLength = Math.hypot(bx - ax, by - ay);
  const nx = (ay - by) / edgeLength;
  const ny = (bx - ax) / edgeLength;
  const reach = ((cx - mx) * nx + (cy - my) * ny) * depth;
  m.clearRect(0, 0, ISO_W, ISO_H);
  m.save();
  diamond(m, 0, 0, 1);
  m.clip();
  if (corner) {
    const [px, py] = CORNER_PT[dir] as readonly [number, number];
    const rad = depth * ISO_W * 0.87;
    m.translate(px, py);
    m.scale(1, 0.53);
    const gradient = m.createRadialGradient(0, 0, 0, 0, 0, rad);
    gradient.addColorStop(0, 'rgba(0,0,0,0.89)');
    gradient.addColorStop(0.42, 'rgba(0,0,0,0.55)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = gradient;
    m.fillRect(-rad, -rad, rad * 2, rad * 2);
  } else {
    const grad = m.createLinearGradient(mx, my, mx + nx * reach, my + ny * reach);
    grad.addColorStop(0, 'rgba(0,0,0,0.98)');
    grad.addColorStop(0.35, 'rgba(0,0,0,0.76)');
    grad.addColorStop(0.71, 'rgba(0,0,0,0.24)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = grad;
    m.fillRect(0, 0, ISO_W, ISO_H);
    for (let k = 0; k < 9; k++) {
      const t = 0.07 + r() * 0.86;
      const patchDepth = (0.57 + r() * 0.53) * reach;
      const px = ax + (bx - ax) * t + nx * patchDepth;
      const py = ay + (by - ay) * t + ny * patchDepth;
      const rad = 5 + r() * 8;
      const fleck = m.createRadialGradient(px, py, 0, px, py, rad);
      fleck.addColorStop(0, 'rgba(0,0,0,0.39)');
      fleck.addColorStop(1, 'rgba(0,0,0,0)');
      m.fillStyle = fleck;
      m.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
  }
  m.restore();
  paintIsoSurface(g, 0, 0, source, variant, season);
  m.globalCompositeOperation = 'source-in';
  m.drawImage(groundCanvas, 0, 0);
  m.globalCompositeOperation = 'source-over';
  ctx.drawImage(maskCanvas, ox, oy);
}

/** Forest floors without painted trees, for close zoom where tree props stand instead (after the transitions). */
export const FOREST_GROUND_BASE = TRANSITION_BASE + TRANSITION_TILES;
const FOREST_FLOORS = [Terrain.Forest, Terrain.DenseForest] as const;

/** The bare-floor tile for a forest terrain, or −1 for any other terrain. */
export function forestGroundIndex(terrain: number, hash: number): number {
  const k = FOREST_FLOORS.indexOf(terrain as (typeof FOREST_FLOORS)[number]);
  return k < 0 ? -1 : FOREST_GROUND_BASE + k * VARIANTS + (hash % VARIANTS);
}


/**
 * Soft fog edges: tiles that are not hidden (kind 0) or are in sight (kind 1)
 * darken towards each side that borders hidden land (or remembered land), so
 * the fog fades in over the land you can see and never thins over what you
 * cannot. Mask bits: 1 = x+1, 2 = y+1, 4 = x−1, 8 = y−1.
 */
export const FOG_FRINGE_BASE = FOREST_GROUND_BASE + FOREST_FLOORS.length * VARIANTS;

export function fogFringeIndex(kind: 0 | 1, mask: number): number {
  return mask <= 0 ? -1 : FOG_FRINGE_BASE + kind * 15 + ((mask - 1) % 15);
}

/** Each side's midpoint and inward normal (x+1 is the lower-right side, y+1 the lower-left). */
const FRINGE_SIDES: ReadonlyArray<readonly [number, number, number, number]> = [
  [96, 48, -1, -2],
  [32, 48, 1, -2],
  [32, 16, 1, 2],
  [96, 16, -1, 2],
];
const FRINGE_DEPTH = 26;

function paintFogFringe(ctx: Ctx, ox: number, oy: number, kind: 0 | 1, mask: number): void {
  const [r, g, b, a] = kind === 0 ? [13, 15, 22, 1] : [10, 12, 24, 0.5];
  ctx.save();
  diamond(ctx, ox, oy, 0);
  ctx.clip();
  FRINGE_SIDES.forEach(([mx, my, nx, ny], side) => {
    if (!(mask & (1 << side))) return;
    const len = Math.hypot(nx, ny);
    const x0 = ox + mx;
    const y0 = oy + my;
    const grad = ctx.createLinearGradient(x0, y0, x0 + (nx / len) * FRINGE_DEPTH, y0 + (ny / len) * FRINGE_DEPTH);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${a})`);
    grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${a * 0.45})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(ox - 4, oy - 4, ISO_W + 8, ISO_H + 8);
  });
  ctx.restore();
}

const SHORE_BASE = FOG_FRINGE_BASE + 2 * 15;

export function isoShoreTileIndex(patternIndex: number): number {
  return patternIndex < 0 ? -1 : SHORE_BASE + patternIndex;
}

function isoAtlas(total: number): { canvas: HTMLCanvasElement; ctx: Ctx; origin: (index: number) => [number, number] } {
  const rows = Math.ceil(total / COLUMNS);
  const cols = Math.min(COLUMNS, total);
  const sx = ISO_W + TILE_SPACING;
  const sy = ISO_H + TILE_SPACING;
  const canvas = document.createElement('canvas');
  canvas.width = TILE_MARGIN * 2 + cols * sx - TILE_SPACING;
  canvas.height = TILE_MARGIN * 2 + rows * sy - TILE_SPACING;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return { canvas, ctx, origin: (index) => [TILE_MARGIN + (index % COLUMNS) * sx, TILE_MARGIN + Math.floor(index / COLUMNS) * sy] };
}

export const ISO_WATER_FRAMES = 12;

export function isoWaterTileIndex(terrain: number, variant: number): number {
  const i = (ISO_WATER_TERRAINS as readonly number[]).indexOf(terrain);
  return i < 0 ? -1 : i * VARIANTS + variant;
}

/** Keep the moving water in a small texture so the full landscape stays on the GPU between seasons. */
export function createIsoWaterCanvas(season: number, frame: number): HTMLCanvasElement {
  const { canvas, ctx, origin } = isoAtlas(ISO_WATER_TERRAINS.length * VARIANTS);
  const phase = frame * (Math.PI * 2 / ISO_WATER_FRAMES);
  for (const terrain of ISO_WATER_TERRAINS) {
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(isoWaterTileIndex(terrain, v));
      paintIsoSurface(ctx, ox, oy, terrain, v, season, phase);
    }
  }
  return canvas;
}

/** Static terrain and overlay art, rebuilt only when the season changes. */
export function createIsoTilesetCanvas(season = 1): HTMLCanvasElement {
  const { canvas, ctx, origin } = isoAtlas(SHORE_BASE + ISO_SHORE_TILES);
  for (const terrain of ALL_TERRAINS) {
    if (ISO_WATER_TERRAINS.includes(terrain)) continue;
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(terrainTileIndex(terrain, v));
      paintIsoSurface(ctx, ox, oy, terrain, v, season);
      paintDistantProps(ctx, ox, oy, terrain, v, season);
    }
  }
  for (const res of [ResourceType.Stone, ResourceType.Iron, ResourceType.WildFood]) {
    for (let v = 0; v < VARIANTS; v++) {
      const index = overlayTileIndex(res, v);
      if (index < 0) continue;
      const [ox, oy] = origin(index);
      paintOverlay(ctx, ox, oy, res, tileHash(res * 13 + 5, v * 29 + 11));
    }
  }
  const [fx, fy] = origin(FOG_TILE_INDEX);
  diamond(ctx, fx, fy, 3);
  ctx.fillStyle = '#0d0f16';
  ctx.fill();
  const [mx, my] = origin(FOG_MEMORY_INDEX);
  // Edge-exact: remembered fog is translucent, so overlapping neighbours would draw a darker grid.
  diamond(ctx, mx, my, 0);
  ctx.fillStyle = 'rgba(10, 12, 24, 0.5)';
  ctx.fill();
  for (let level = 1; level <= PATH_LEVELS; level++) {
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(pathTileIndex(level, v));
      paintPath(ctx, ox, oy, level, tileHash(level * 41 + 3, v * 23 + 9));
    }
  }
  const [bx, by] = origin(BRIDGE_TILE_INDEX);
  paintBridge(ctx, bx, by);
  for (let kind = 0; kind < FRINGE_SOURCES.length; kind++) {
    for (let dir = 0; dir < EDGE_DIRS.length; dir++) {
      for (let v = 0; v < TRANSITION_VARIANTS; v++) {
        const [ox, oy] = origin(transitionTileIndex(kind, dir, v));
        paintFringe(ctx, ox, oy, kind, dir, v, season);
      }
    }
    for (let corner = 0; corner < CORNERS.length; corner++) {
      for (let v = 0; v < TRANSITION_VARIANTS; v++) {
        const [ox, oy] = origin(cornerTileIndex(kind, corner, v));
        paintFringe(ctx, ox, oy, kind, corner, v, season, true);
      }
    }
  }
  FOREST_FLOORS.forEach((terrain, k) => {
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(FOREST_GROUND_BASE + k * VARIANTS + v);
      paintIsoSurface(ctx, ox, oy, terrain, v, season);
    }
  });
  for (let i = 0; i < ISO_SHORE_TILES; i++) {
    const [ox, oy] = origin(SHORE_BASE + i);
    paintIsoShore(ctx, ox, oy, i, season);
  }
  for (const kind of [0, 1] as const) {
    for (let mask = 1; mask < 16; mask++) {
      const [ox, oy] = origin(fogFringeIndex(kind, mask));
      paintFogFringe(ctx, ox, oy, kind, mask);
    }
  }
  return canvas;
}

/** Suitability overlay tiles: one diamond per colour step (index = step). */
export function createIsoSuitabilityCanvas(colours: ReadonlyArray<readonly [number, number, number, number] | null>): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const sx = ISO_W + TILE_SPACING;
  canvas.width = TILE_MARGIN * 2 + colours.length * sx - TILE_SPACING;
  canvas.height = TILE_MARGIN * 2 + ISO_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  colours.forEach((c, k) => {
    if (!c) return;
    diamond(ctx, TILE_MARGIN + k * sx, TILE_MARGIN, 0);
    ctx.fillStyle = `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${c[3] / 255})`;
    ctx.fill();
  });
  return canvas;
}
