/**
 * Dimetric ground tiles (graphics Phase 02): 128 × 64 diamonds, painted in
 * code, laid out exactly like the classic tileset (same indices, columns,
 * margin and spacing) so the map layers and their syncing work unchanged.
 *
 * PLACEHOLDER ART. These exist so the dimetric view can be built and
 * tested; graphics Phase 03 replaces them with blended, natural terrain.
 * They are original (see ASSETS.md) and are not upscaled pixel art.
 */
import { ResourceType, Terrain, ALL_TERRAINS } from '../../engine';
import { AUTUMN_LEAVES, terrainColours } from '../palette';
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

export const ISO_W = 128;
export const ISO_H = 64;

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
  const c = (v: number): string => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0');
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

/** A tree: shadow, trunk and a crown lit from the upper left. */
function tree(ctx: Ctx, x: number, y: number, size: number, leaf: string, season: number, sway: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(x + size * 0.35, y + size * 0.12, size * 0.7, size * 0.28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a3220';
  ctx.fillRect(x - size * 0.08, y - size * 0.5, size * 0.16, size * 0.55);
  const cx = x + sway;
  const cy = y - size * 0.85;
  if (season === 3) {
    // Evergreen with snow.
    ctx.fillStyle = leaf;
    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.75);
    ctx.lineTo(cx + size * 0.55, cy + size * 0.45);
    ctx.lineTo(cx - size * 0.55, cy + size * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f4f8fb';
    ctx.beginPath();
    ctx.moveTo(cx, cy - size * 0.75);
    ctx.lineTo(cx + size * 0.22, cy - size * 0.28);
    ctx.lineTo(cx - size * 0.3, cy - size * 0.2);
    ctx.closePath();
    ctx.fill();
    return;
  }
  ctx.fillStyle = shade(leaf, 0.7);
  ctx.beginPath();
  ctx.ellipse(cx + size * 0.1, cy + size * 0.08, size * 0.58, size * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = leaf;
  ctx.beginPath();
  ctx.ellipse(cx, cy, size * 0.52, size * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(leaf, 1.25);
  ctx.beginPath();
  ctx.ellipse(cx - size * 0.18, cy - size * 0.16, size * 0.22, size * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
}

const SWAY = [0, 1, 0, -1] as const;

function paintTerrain(ctx: Ctx, ox: number, oy: number, terrain: Terrain, hash: number, season: number, frame: number): void {
  const c = terrainColours(terrain, season);
  const r = rng(hash);
  ctx.save();
  diamond(ctx, ox, oy, 1);
  ctx.fillStyle = c.base;
  ctx.fill();
  ctx.clip();
  const winter = season === 3;
  switch (terrain) {
    case Terrain.DeepWater:
    case Terrain.ShallowWater:
    case Terrain.Lake:
    case Terrain.River: {
      speckles(ctx, r, ox, oy, c.detail, 10, 7);
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 1.5;
      const flow = terrain === Terrain.River ? frame * 8 : frame * 3;
      for (let k = 0; k < 5; k++) {
        const [x, y] = inside(r, ox, oy, 0.1);
        const len = 10 + r() * 14;
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.moveTo(x + ((flow + k * 5) % 16) - 8, y);
        ctx.lineTo(x + ((flow + k * 5) % 16) - 8 + len, y + len * 0.5 * (terrain === Terrain.River ? 1 : 0.2));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      break;
    }
    case Terrain.Sand:
      speckles(ctx, r, ox, oy, c.detail, 40, 1.5);
      speckles(ctx, r, ox, oy, c.accent, 25, 1.2);
      break;
    case Terrain.Grassland:
    case Terrain.FertileSoil: {
      speckles(ctx, r, ox, oy, c.detail, 34, 3);
      speckles(ctx, r, ox, oy, c.accent, 22, 2);
      if (terrain === Terrain.FertileSoil) {
        ctx.strokeStyle = shade(c.detail, 0.9);
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.45;
        for (let k = 1; k < 5; k++) {
          ctx.beginPath();
          ctx.moveTo(ox + k * 14, oy + ISO_H / 2 + k * 7 - 26);
          ctx.lineTo(ox + k * 14 + 44, oy + ISO_H / 2 + k * 7 - 4);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      if (!winter && season !== 2) {
        const flower = season === 0 ? '#f0a8c8' : '#f0e070';
        speckles(ctx, r, ox, oy, flower, season === 0 ? 6 : 3, 1.3);
      }
      break;
    }
    case Terrain.Forest:
    case Terrain.DenseForest: {
      speckles(ctx, r, ox, oy, winter ? '#c4ced6' : c.detail, 24, 4);
      ctx.restore();
      ctx.save();
      diamond(ctx, ox, oy, 1);
      ctx.clip();
      const n = terrain === Terrain.DenseForest ? 6 : 3;
      const spots: Array<[number, number]> = [];
      for (let k = 0; k < n; k++) spots.push(inside(r, ox, oy, 0.22));
      spots.sort((a, b) => a[1] - b[1]);
      for (const [x, y] of spots) {
        const leaf = season === 2 ? (AUTUMN_LEAVES[Math.floor(r() * AUTUMN_LEAVES.length)] as string) : c.accent;
        tree(ctx, x, y + 6, 13 + r() * 5, leaf, season, SWAY[(frame + Math.floor(r() * 4)) % 4] ?? 0);
      }
      break;
    }
    case Terrain.Hills: {
      speckles(ctx, r, ox, oy, c.detail, 20, 3);
      for (let k = 0; k < 3; k++) {
        const [x, y] = inside(r, ox, oy, 0.25);
        ctx.fillStyle = c.accent;
        ctx.beginPath();
        ctx.ellipse(x, y, 16, 7, 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = c.detail;
        ctx.beginPath();
        ctx.ellipse(x + 3, y, 14, 4, 0, 0, Math.PI);
        ctx.fill();
      }
      break;
    }
    case Terrain.Mountain: {
      speckles(ctx, r, ox, oy, c.detail, 18, 4);
      const peaks: Array<[number, number]> = [inside(r, ox, oy, 0.3), inside(r, ox, oy, 0.3)];
      peaks.sort((a, b) => a[1] - b[1]);
      for (const [x, y] of peaks) {
        ctx.fillStyle = shade(c.base, 1.15);
        ctx.beginPath();
        ctx.moveTo(x, y - 22);
        ctx.lineTo(x - 18, y + 6);
        ctx.lineTo(x, y + 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = shade(c.base, 0.75);
        ctx.beginPath();
        ctx.moveTo(x, y - 22);
        ctx.lineTo(x + 18, y + 6);
        ctx.lineTo(x, y + 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = c.accent;
        ctx.beginPath();
        ctx.moveTo(x, y - 22);
        ctx.lineTo(x - 5, y - 14);
        ctx.lineTo(x + 5, y - 14);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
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
  diamond(ctx, ox, oy, level === 1 ? 0 : 1);
  ctx.clip();
  if (level === 1) {
    ctx.globalAlpha = 0.5;
    speckles(ctx, r, ox, oy, '#d8be84', 26, 6);
    ctx.globalAlpha = 1;
  } else {
    const base = level === 2 ? '#9b7e54' : level === 3 ? '#a69a82' : '#8e8a84';
    ctx.fillStyle = base;
    ctx.fillRect(ox - 2, oy - 2, ISO_W + 4, ISO_H + 4);
    if (level === 4) {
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
  diamond(ctx, ox, oy, 1);
  ctx.clip();
  ctx.fillStyle = '#7a5532';
  ctx.fillRect(ox, oy, ISO_W, ISO_H);
  ctx.strokeStyle = '#94683d';
  ctx.lineWidth = 3;
  for (let k = -8; k < 16; k++) {
    ctx.beginPath();
    ctx.moveTo(ox + k * 8, oy);
    ctx.lineTo(ox + k * 8 + 64, oy + 32);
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

/** The dimetric tileset for a season and animation frame (same layout as the classic one). */
export function createIsoTilesetCanvas(season = 1, frame = 0): HTMLCanvasElement {
  const total = FOG_MEMORY_INDEX + 1;
  const rows = Math.ceil(total / COLUMNS);
  const sx = ISO_W + TILE_SPACING;
  const sy = ISO_H + TILE_SPACING;
  const canvas = document.createElement('canvas');
  canvas.width = TILE_MARGIN * 2 + COLUMNS * sx - TILE_SPACING;
  canvas.height = TILE_MARGIN * 2 + rows * sy - TILE_SPACING;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const origin = (index: number): [number, number] => [TILE_MARGIN + (index % COLUMNS) * sx, TILE_MARGIN + Math.floor(index / COLUMNS) * sy];

  for (const terrain of ALL_TERRAINS) {
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(terrainTileIndex(terrain, v));
      paintTerrain(ctx, ox, oy, terrain, tileHash(terrain * 31 + 7, v * 17 + 3), season, frame);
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
  diamond(ctx, fx, fy, 1);
  ctx.fillStyle = '#0d0f16';
  ctx.fill();
  const [mx, my] = origin(FOG_MEMORY_INDEX);
  diamond(ctx, mx, my, 1);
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


