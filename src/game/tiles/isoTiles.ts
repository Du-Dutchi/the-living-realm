/**
 * Dimetric ground tiles (graphics Phase 02): 128 × 64 diamonds, painted in
 * code, laid out exactly like the classic tileset (same indices, columns,
 * margin and spacing) so the map layers and their syncing work unchanged.
 *
 * Phase 03 adds transitions: after the shared layout come fringe tiles
 * (each terrain's ground fading in from one diamond edge, and shorelines
 * with wet banks and foam), chosen per edge by `transitions.ts`, and soft
 * low-frequency patches so repeated tiles do not read as a grid.
 * Original, painted in code (see ASSETS.md); not upscaled pixel art.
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
import { CORNERS, EDGE_DIRS, FRINGE_SOURCES, SHORE_KIND, TRANSITION_BASE, TRANSITION_TILES, TRANSITION_VARIANTS, cornerTileIndex, transitionTileIndex } from './transitions';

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

/** Soft light and dark patches larger than the detail, so neighbouring tiles of one terrain do not read as a grid. */
function patches(ctx: Ctx, r: () => number, ox: number, oy: number, base: string, strength: number): void {
  for (let k = 0; k < 4; k++) {
    const [x, y] = inside(r, ox, oy, 0.1);
    const rad = 18 + r() * 26;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const tone = shade(base, k % 2 === 0 ? 1 + strength : 1 - strength);
    g.addColorStop(0, tone);
    g.addColorStop(1, `${tone}00`);
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 0.5);
    ctx.translate(-x, -y);
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    ctx.restore();
  }
}

/** `groundOnly` paints the ground without trees, peaks or mounds (for transition fringes). */
function paintTerrain(ctx: Ctx, ox: number, oy: number, terrain: Terrain, hash: number, season: number, frame: number, groundOnly = false): void {
  const c = terrainColours(terrain, season);
  const r = rng(hash);
  ctx.save();
  // Inflated by 4 px (inside the frame) so neighbours overlap: when zoomed out, filtering never reaches a transparent edge.
  diamond(ctx, ox, oy, 4);
  ctx.fillStyle = c.base;
  ctx.fill();
  ctx.clip();
  const winter = season === 3;
  const water = terrain === Terrain.DeepWater || terrain === Terrain.ShallowWater || terrain === Terrain.Lake || terrain === Terrain.River;
  patches(ctx, r, ox, oy, c.base, water ? 0.05 : 0.09);
  switch (terrain) {
    case Terrain.DeepWater:
    case Terrain.ShallowWater:
    case Terrain.Lake:
    case Terrain.River: {
      speckles(ctx, r, ox, oy, c.detail, 10, 7);
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 1.5;
      const flow = frame * 0.25;
      for (let k = 0; k < 5; k++) {
        const [x, y] = inside(r, ox, oy, 0.1);
        const len = 10 + r() * 14;
        const phase = (flow + k * 0.37) % 1;
        const advance = phase * (terrain === Terrain.River ? 24 : 12);
        const lift = terrain === Terrain.River ? advance * 0.5 : advance * 0.12;
        ctx.globalAlpha = 0.18 + Math.sin(phase * Math.PI) * 0.52;
        ctx.lineWidth = 0.9 + Math.sin(phase * Math.PI) * 0.6;
        ctx.beginPath();
        ctx.moveTo(x + advance - 8, y + lift);
        ctx.quadraticCurveTo(x + advance + len * 0.32, y + lift - 2, x + advance + len, y + lift + len * (terrain === Terrain.River ? 0.36 : 0.05));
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
      if (!winter) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = shade(c.detail, 0.86);
        const blades = rng(hash ^ 0x6be1);
        for (let k = 0; k < 12; k++) {
          const [x, y] = inside(blades, ox, oy, 0.04);
          const rise = 2 + blades() * 2.4;
          ctx.beginPath();
          ctx.moveTo(x - 2, y - rise * 0.7);
          ctx.lineTo(x, y);
          ctx.lineTo(x + 2, y - rise);
          ctx.stroke();
        }
      }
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
      if (groundOnly) break;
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
      if (groundOnly) break;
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
      if (groundOnly) break;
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

/**
 * A fringe: `kind`'s ground (or a shoreline) fading in from edge `dir`,
 * with an irregular boundary, clipped to the diamond. Adjacent tiles along
 * one boundary use the same depth, so fringes continue across tile corners.
 */
function paintFringe(ctx: Ctx, ox: number, oy: number, kind: number, dir: number, variant: number, season: number, frame: number, corner = false): void {
  const [maskCanvas, groundCanvas] = scratchCanvases();
  const m = maskCanvas.getContext('2d');
  const g = groundCanvas.getContext('2d');
  if (!m || !g) return;
  const shore = kind === SHORE_KIND;
  const source = FRINGE_SOURCES[kind] ?? Terrain.Grassland;
  const depth = shore ? 0.17 : source === Terrain.ShallowWater ? 0.45 : source === Terrain.Forest || source === Terrain.Mountain ? 0.3 : 0.38;
  const r = rng(tileHash(kind * 97 + dir * 13 + (corner ? 501 : 5), variant * 31 + 17));
  const [mx, my] = EDGE_MID[dir] as readonly [number, number];
  const [cx, cy] = EDGE_MID[(dir + 2) % 4] as readonly [number, number];
  const tx = mx + (cx - mx) * depth;
  const ty = my + (cy - my) * depth;

  const [[ax, ay], [bx, by]] = EDGE_ENDS[dir] as readonly [readonly [number, number], readonly [number, number]];
  m.clearRect(0, 0, ISO_W, ISO_H);
  m.save();
  diamond(m, 0, 0, 1);
  m.clip();
  if (corner) {
    // Mask: a rounded patch from the corner (an ellipse on the ground), so outer corners do not stay hard steps.
    const [px, py] = CORNER_PT[dir] as readonly [number, number];
    const rad = depth * ISO_W * 1.15;
    m.save();
    m.translate(px, py);
    m.scale(1, 0.5);
    const rg = m.createRadialGradient(0, 0, 0, 0, 0, rad);
    rg.addColorStop(0, 'rgba(0,0,0,1)');
    rg.addColorStop(0.6, 'rgba(0,0,0,0.75)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = rg;
    m.fillRect(-rad, -rad, rad * 2, rad * 2);
    m.restore();
  } else {
    // Mask: a gradient from the edge inwards, roughened with blobs along the edge.
    const grad = m.createLinearGradient(mx, my, tx, ty);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.8)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    m.fillStyle = grad;
    m.fillRect(0, 0, ISO_W, ISO_H);
    m.fillStyle = 'rgba(0,0,0,0.75)';
    for (let k = 0; k < 7; k++) {
      const t = 0.08 + r() * 0.84;
      const reach = (0.3 + r() * 0.45) * depth;
      const px = ax + (bx - ax) * t + (cx - mx) * reach;
      const py = ay + (by - ay) * t + (cy - my) * reach;
      const rad = 4 + r() * 8;
      m.beginPath();
      m.ellipse(px, py, rad, rad * 0.55, 0, 0, Math.PI * 2);
      m.fill();
    }
  }
  m.restore();

  // Ground to show through the mask.
  g.clearRect(0, 0, ISO_W, ISO_H);
  if (shore) {
    // A narrow wet bank: dark mud with pebbles, not a bright outline.
    g.fillStyle = season === 3 ? '#c8ced0' : '#6f6248';
    g.fillRect(0, 0, ISO_W, ISO_H);
    speckles(g, r, 0, 0, season === 3 ? '#e6ecef' : '#5a4e38', 30, 1.6);
    speckles(g, r, 0, 0, season === 3 ? '#aab4b8' : '#8a7a58', 24, 1.3);
  } else {
    paintTerrain(g, 0, 0, source, tileHash(source * 31 + 7, variant * 17 + 3), season, frame, true);
  }
  m.globalCompositeOperation = 'source-in';
  m.drawImage(groundCanvas, 0, 0);
  m.globalCompositeOperation = 'source-over';

  if (shore && !corner) {
    // Foam where the bank meets the water, moving with the water frames.
    m.save();
    diamond(m, 0, 0, 1);
    m.clip();
    m.strokeStyle = season === 3 ? 'rgba(240,248,255,0.45)' : 'rgba(226,238,236,0.38)';
    m.lineWidth = 1.6;
    const off = depth * (1.05 + 0.08 * Math.sin((frame / 4) * Math.PI * 2));
    m.beginPath();
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      const wobble = Math.sin(t * Math.PI * 6 + frame * 1.6 + variant * 2) * 1.6;
      const px = ax + (bx - ax) * t + (cx - mx) * off + wobble * 0.5;
      const py = ay + (by - ay) * t + (cy - my) * off + wobble * 0.3;
      if (k === 0) m.moveTo(px, py);
      else m.lineTo(px, py);
    }
    m.stroke();
    m.restore();
  }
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

/** Leaf litter, moss and the dappled shade of a canopy on a bare forest floor. */
function forestFloor(ctx: Ctx, ox: number, oy: number, terrain: Terrain, hash: number, season: number): void {
  const r = rng(hash);
  const c = terrainColours(terrain, season);
  ctx.save();
  diamond(ctx, ox, oy, 4);
  ctx.clip();
  const shadeCount = terrain === Terrain.DenseForest ? 6 : 4;
  for (let k = 0; k < shadeCount; k++) {
    const [x, y] = inside(r, ox, oy, 0.1);
    ctx.fillStyle = 'rgba(10, 20, 8, 0.16)';
    ctx.beginPath();
    ctx.ellipse(x, y, 14 + r() * 12, 6 + r() * 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  speckles(ctx, r, ox, oy, season === 3 ? '#e4ecf0' : season === 2 ? '#b8743a' : shade(c.detail, 0.8), 30, 2.2);
  speckles(ctx, r, ox, oy, season === 3 ? '#c8d2d8' : '#6a5a32', 14, 1.6);
  ctx.restore();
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

/** The dimetric tileset for a season and animation frame (same layout as the classic one, then the transitions, then forest floors and fog edges). */
export function createIsoTilesetCanvas(season = 1, frame = 0): HTMLCanvasElement {
  const total = FOG_FRINGE_BASE + 2 * 15;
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
  for (let kind = 0; kind <= SHORE_KIND; kind++) {
    for (let dir = 0; dir < EDGE_DIRS.length; dir++) {
      for (let v = 0; v < TRANSITION_VARIANTS; v++) {
        const [ox, oy] = origin(transitionTileIndex(kind, dir, v));
        paintFringe(ctx, ox, oy, kind, dir, v, season, frame);
      }
    }
    for (let corner = 0; corner < CORNERS.length; corner++) {
      for (let v = 0; v < TRANSITION_VARIANTS; v++) {
        const [ox, oy] = origin(cornerTileIndex(kind, corner, v));
        paintFringe(ctx, ox, oy, kind, corner, v, season, frame, true);
      }
    }
  }
  FOREST_FLOORS.forEach((terrain, k) => {
    for (let v = 0; v < VARIANTS; v++) {
      const [ox, oy] = origin(FOREST_GROUND_BASE + k * VARIANTS + v);
      paintTerrain(ctx, ox, oy, terrain, tileHash(terrain * 31 + 7, v * 17 + 3), season, frame, true);
      forestFloor(ctx, ox, oy, terrain, tileHash(terrain * 13 + 5, v * 29 + 1), season);
    }
  });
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
