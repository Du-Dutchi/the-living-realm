/**
 * Dimetric building volumes (graphics Phase 02). PLACEHOLDER ART: simple
 * extruded walls and roofs sized to each footprint, so occlusion, depth
 * sorting, construction and picking can be built and tested before the real
 * architectural sprites of graphics Phase 04. Original, painted in code.
 *
 * Each canvas puts the footprint's north corner at (anchorX, anchorY); the
 * renderer places that point on the footprint's north corner in the world.
 * Light comes from the upper left: south-west walls are lit, south-east
 * walls in shade.
 */
import { BUILDING_DEFS, BuildingType } from '../../engine';
import type { ArchitectureTier, CropStage } from '../visual/rules';
import { ISO_H, ISO_W } from './isoTiles';

type Ctx = CanvasRenderingContext2D;

export interface IsoArt {
  readonly canvas: HTMLCanvasElement;
  /** Where the footprint's north corner lies in the canvas. */
  readonly anchorX: number;
  readonly anchorY: number;
  /** Height above the ground of the tallest part (pixels), for construction cropping. */
  readonly rise: number;
}

interface Palette {
  readonly wall: string;
  readonly timber: string;
  readonly roof: string;
  readonly roofDark: string;
}

const TIER_PALETTES: readonly Palette[] = [
  { wall: '#d8c49a', timber: '#5a3a22', roof: '#d4a645', roofDark: '#a8822e' },
  { wall: '#ece2c8', timber: '#5a3a22', roof: '#b4523a', roofDark: '#8a3a28' },
  { wall: '#b8b2a6', timber: '#6e6860', roof: '#5c6574', roofDark: '#434b58' },
];

/** Type → wall height, roof height and how it is built (in pixels at 128 × 64 tiles). */
interface Volume {
  readonly wall: number;
  readonly roof: number;
  /** Inset of the building from its footprint edges (tiles). */
  readonly inset: number;
  readonly kind: 'house' | 'hall' | 'open' | 'field' | 'pit' | 'well' | 'stilts' | 'stalls' | 'stone';
  readonly chimney: boolean;
}

const VOLUMES: Readonly<Record<BuildingType, Volume>> = {
  [BuildingType.CommunalHall]: { wall: 54, roof: 60, inset: 0.2, kind: 'hall', chimney: true },
  [BuildingType.House]: { wall: 34, roof: 38, inset: 0.3, kind: 'house', chimney: true },
  [BuildingType.Farm]: { wall: 0, roof: 0, inset: 0, kind: 'field', chimney: false },
  [BuildingType.LumberCamp]: { wall: 26, roof: 16, inset: 0.35, kind: 'open', chimney: false },
  [BuildingType.Quarry]: { wall: 0, roof: 0, inset: 0.1, kind: 'pit', chimney: false },
  [BuildingType.Warehouse]: { wall: 36, roof: 26, inset: 0.15, kind: 'house', chimney: false },
  [BuildingType.Well]: { wall: 12, roof: 26, inset: 0.25, kind: 'well', chimney: false },
  [BuildingType.Granary]: { wall: 30, roof: 40, inset: 0.3, kind: 'stilts', chimney: false },
  [BuildingType.Workshop]: { wall: 32, roof: 32, inset: 0.3, kind: 'house', chimney: true },
  [BuildingType.Market]: { wall: 22, roof: 12, inset: 0.15, kind: 'stalls', chimney: false },
  [BuildingType.Scriptorium]: { wall: 40, roof: 40, inset: 0.3, kind: 'stone', chimney: true },
};

interface Pt {
  x: number;
  y: number;
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = (v: number): string => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

function poly(ctx: Ctx, pts: readonly Pt[], fill: string, stroke?: string): void {
  ctx.beginPath();
  pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

/** Ground point (tile-space within the footprint) → canvas pixel, raised by `up` px. */
function makeProject(anchorX: number, anchorY: number): (tx: number, ty: number, up?: number) => Pt {
  return (tx, ty, up = 0) => ({ x: anchorX + (tx - ty) * (ISO_W / 2), y: anchorY + (tx + ty) * (ISO_H / 2) - up });
}

/** A walled box on [x0,x1] × [y0,y1] (tiles), with a gabled roof along its longer side. */
function box(ctx: Ctx, at: ReturnType<typeof makeProject>, x0: number, y0: number, x1: number, y1: number, wall: number, roof: number, pal: Palette, opts: { door?: boolean; windows?: boolean; stone?: boolean; hip?: boolean }): void {
  const W = at(x0, y1);
  const S = at(x1, y1);
  const E = at(x1, y0);
  const Wt = at(x0, y1, wall);
  const St = at(x1, y1, wall);
  const Et = at(x1, y0, wall);
  const Nt = at(x0, y0, wall);
  const lit = opts.stone ? shade(pal.wall, 1.0) : pal.wall;
  const dark = shade(lit, 0.72);
  // South-west wall (lit) and south-east wall (shade).
  poly(ctx, [W, S, St, Wt], lit, shade(lit, 0.6));
  poly(ctx, [S, E, Et, St], dark, shade(lit, 0.5));
  if (opts.stone) {
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    for (let k = 1; k < 4; k++) {
      const f = (k * wall) / 4;
      const a = at(x0, y1, f);
      const b = at(x1, y1, f);
      const c = at(x1, y0, f);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
    }
  } else if (wall > 0) {
    // Timber framing.
    ctx.strokeStyle = pal.timber;
    ctx.lineWidth = 2;
    const posts = (from: Pt, to: Pt, n: number): void => {
      for (let k = 0; k <= n; k++) {
        const x = from.x + ((to.x - from.x) * k) / n;
        const y = from.y + ((to.y - from.y) * k) / n;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - wall);
        ctx.stroke();
      }
    };
    posts(W, S, Math.max(2, Math.round((x1 - x0) * 2)));
    posts(S, E, Math.max(2, Math.round((y1 - y0) * 2)));
    ctx.beginPath();
    ctx.moveTo(Wt.x, Wt.y);
    ctx.lineTo(St.x, St.y);
    ctx.lineTo(Et.x, Et.y);
    ctx.stroke();
  }
  if (opts.door) {
    const mid = at((x0 + x1) / 2, y1);
    poly(ctx, [{ x: mid.x - 7, y: mid.y - 3 }, { x: mid.x + 7, y: mid.y + 4 }, { x: mid.x + 7, y: mid.y - 18 }, { x: mid.x - 7, y: mid.y - 25 }], '#3a2412');
  }
  if (opts.windows) {
    for (const f of [0.25, 0.75]) {
      const p = at(x1, y0 + (y1 - y0) * f, wall * 0.55);
      poly(ctx, [{ x: p.x - 4, y: p.y + 2 }, { x: p.x + 4, y: p.y - 2 }, { x: p.x + 4, y: p.y - 9 }, { x: p.x - 4, y: p.y - 5 }], '#2a1a0e');
      ctx.fillStyle = '#f2c45a';
      ctx.fillRect(p.x - 1, p.y - 5, 2, 3);
    }
  }
  if (roof <= 0) {
    poly(ctx, [Nt, Et, St, Wt], shade(pal.roof, 0.9));
    return;
  }
  const o = 0.12; // eaves
  const alongX = x1 - x0 >= y1 - y0;
  if (opts.hip || Math.abs(x1 - x0 - (y1 - y0)) < 0.01) {
    // Pyramid roof.
    const apex = at((x0 + x1) / 2, (y0 + y1) / 2, wall + roof);
    const eN = at(x0 - o, y0 - o, wall);
    const eE = at(x1 + o, y0 - o, wall);
    const eS = at(x1 + o, y1 + o, wall);
    const eW = at(x0 - o, y1 + o, wall);
    poly(ctx, [eN, eE, apex], shade(pal.roof, 0.85));
    poly(ctx, [eN, eW, apex], shade(pal.roof, 1.05));
    poly(ctx, [eW, eS, apex], pal.roof, pal.roofDark);
    poly(ctx, [eS, eE, apex], pal.roofDark, shade(pal.roofDark, 0.8));
    return;
  }
  if (alongX) {
    const ym = (y0 + y1) / 2;
    const r0 = at(x0 - o, ym, wall + roof);
    const r1 = at(x1 + o, ym, wall + roof);
    const back = [at(x0 - o, y0 - o, wall), at(x1 + o, y0 - o, wall), r1, r0];
    const front = [at(x0 - o, y1 + o, wall), at(x1 + o, y1 + o, wall), r1, r0];
    const gable = [at(x1, y0, wall), at(x1, y1, wall), r1];
    poly(ctx, back, shade(pal.roof, 0.8));
    poly(ctx, gable, dark, shade(lit, 0.5));
    poly(ctx, front, pal.roof, pal.roofDark);
  } else {
    const xm = (x0 + x1) / 2;
    const r0 = at(xm, y0 - o, wall + roof);
    const r1 = at(xm, y1 + o, wall + roof);
    const back = [at(x0 - o, y0 - o, wall), at(x0 - o, y1 + o, wall), r1, r0];
    const front = [at(x1 + o, y0 - o, wall), at(x1 + o, y1 + o, wall), r1, r0];
    const gable = [at(x0, y1, wall), at(x1, y1, wall), r1];
    poly(ctx, back, shade(pal.roof, 1.05));
    poly(ctx, gable, lit, shade(lit, 0.6));
    poly(ctx, front, pal.roofDark, shade(pal.roofDark, 0.8));
  }
  // Thatch / tile courses on the front plane.
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 1;
}

function chimney(ctx: Ctx, at: ReturnType<typeof makeProject>, x: number, y: number, top: number): void {
  const a = at(x, y, top);
  poly(ctx, [{ x: a.x - 4, y: a.y }, { x: a.x + 4, y: a.y + 3 }, { x: a.x + 4, y: a.y - 14 }, { x: a.x - 4, y: a.y - 17 }], '#7c766c', '#4a4744');
}

function shadow(ctx: Ctx, at: ReturnType<typeof makeProject>, _x0: number, y0: number, x1: number, y1: number, height: number): void {
  if (height <= 0) return;
  // Sun from the upper left: the shadow falls to the lower right (+x).
  const reach = Math.min(1.2, height / 60);
  poly(ctx, [at(x1, y0), at(x1 + reach, y0 + reach * 0.2), at(x1 + reach, y1 + reach * 0.4), at(x1, y1)], 'rgba(0,0,0,0.22)');
}

function fieldRows(ctx: Ctx, at: ReturnType<typeof makeProject>, w: number, h: number, crop: CropStage): void {
  poly(ctx, [at(0, 0), at(w, 0), at(w, h), at(0, h)], crop === 'snow' ? '#e6ecf0' : crop === 'bare' ? '#5e4428' : '#6b4f2c');
  const colour: Partial<Record<CropStage, string>> = { sprouts: '#8fd06a', green: '#6fae3a', golden: '#d8b440', stubble: '#b8a060' };
  const c = colour[crop];
  ctx.lineWidth = crop === 'green' || crop === 'golden' ? 5 : 2.5;
  for (let k = 0.25; k < h; k += 0.4) {
    const a = at(0.15, k);
    const b = at(w - 0.15, k);
    ctx.strokeStyle = crop === 'snow' ? '#c8d0d6' : '#5a4024';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y + 2);
    ctx.lineTo(b.x, b.y + 2);
    ctx.stroke();
    if (c) {
      ctx.strokeStyle = c;
      ctx.lineWidth = crop === 'green' || crop === 'golden' ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - (crop === 'golden' ? 3 : 1));
      ctx.lineTo(b.x, b.y - (crop === 'golden' ? 3 : 1));
      ctx.stroke();
    }
  }
  // Fence along the front edges.
  ctx.strokeStyle = '#8a5a2a';
  ctx.lineWidth = 2;
  const f0 = at(0, h);
  const f1 = at(w, h);
  const f2 = at(w, 0);
  ctx.beginPath();
  ctx.moveTo(f0.x, f0.y - 6);
  ctx.lineTo(f1.x, f1.y - 6);
  ctx.lineTo(f2.x, f2.y - 6);
  ctx.stroke();
}

/** Paints a building's placeholder volume for its type, architectural tier and (farms) crop stage. */
export function createIsoBuildingArt(type: BuildingType, tier: ArchitectureTier = 0, crop: CropStage = 'green'): IsoArt {
  const def = BUILDING_DEFS[type];
  const vol = VOLUMES[type];
  const w = def.width;
  const h = def.height;
  const rise = vol.wall + vol.roof + 24;
  const width = (w + h) * (ISO_W / 2) + 24;
  const height = (w + h) * (ISO_H / 2) + rise + 8;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const anchorX = h * (ISO_W / 2) + 12;
  const anchorY = rise;
  const at = makeProject(anchorX, anchorY);
  const pal = TIER_PALETTES[tier] ?? (TIER_PALETTES[0] as Palette);
  const i = vol.inset;

  // Trodden ground under the whole footprint.
  if (vol.kind !== 'field') poly(ctx, [at(0, 0), at(w, 0), at(w, h), at(0, h)], 'rgba(143, 122, 80, 0.55)');
  shadow(ctx, at, i, i, w - i, h - i, vol.wall + vol.roof);

  switch (vol.kind) {
    case 'field':
      fieldRows(ctx, at, w, h, crop);
      box(ctx, at, 0.1, h - 1.0, 0.9, h - 0.1, 18, 16, pal, { door: true });
      break;
    case 'pit': {
      poly(ctx, [at(i, i), at(w - i, i), at(w - i, h - i), at(i, h - i)], '#8e8a84');
      poly(ctx, [at(i + 0.3, i + 0.3), at(w - 0.6, i + 0.3), at(w - 0.6, h - 0.6), at(i + 0.3, h - 0.6)], '#5b5752');
      for (let k = 0; k < 3; k++) box(ctx, at, 0.3 + k * 0.5, h - 0.5, 0.7 + k * 0.5, h - 0.15, 8, 0, { ...pal, wall: '#c8c4bc' }, { stone: true });
      const post = at(w - 0.3, 0.3, 0);
      ctx.strokeStyle = '#7a4f1c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(post.x, post.y);
      ctx.lineTo(post.x, post.y - 60);
      ctx.lineTo(post.x - 30, post.y - 50);
      ctx.stroke();
      break;
    }
    case 'well':
      box(ctx, at, i, i, w - i, h - i, vol.wall, 0, { ...pal, wall: '#8e8a84' }, { stone: true });
      poly(ctx, [at(i + 0.12, i + 0.12, vol.wall), at(w - i - 0.12, i + 0.12, vol.wall), at(w - i - 0.12, h - i - 0.12, vol.wall), at(i + 0.12, h - i - 0.12, vol.wall)], '#2a4a6a');
      ctx.strokeStyle = pal.timber;
      ctx.lineWidth = 3;
      for (const [x, y] of [
        [i, h / 2],
        [w - i, h / 2],
      ] as const) {
        const a = at(x, y, vol.wall);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x, a.y - vol.roof);
        ctx.stroke();
      }
      box(ctx, at, i - 0.05, h / 2 - 0.2, w - i + 0.05, h / 2 + 0.2, 0, 0, pal, {});
      break;
    case 'stilts': {
      ctx.strokeStyle = pal.timber;
      ctx.lineWidth = 4;
      for (const [x, y] of [
        [i, h - i],
        [w - i, h - i],
        [w - i, i],
      ] as const) {
        const a = at(x, y);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x, a.y - 14);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(0, -14);
      box(ctx, at, i, i, w - i, h - i, vol.wall - 14, vol.roof, pal, { hip: true });
      ctx.restore();
      break;
    }
    case 'open':
      box(ctx, at, i, i, w - 0.9, h - i, vol.wall, vol.roof, { ...pal, wall: '#9a6a34' }, {});
      for (let k = 0; k < 4; k++) box(ctx, at, w - 0.8, i + k * 0.35, w - 0.15, i + k * 0.35 + 0.25, 10 - k * 2, 0, { ...pal, wall: '#7a4f1c' }, {});
      break;
    case 'stalls': {
      const awnings = ['#c0433a', '#3a6fb0', '#c9a43a'];
      for (let k = 0; k < 3; k++) {
        const x0 = 0.2 + k * ((w - 0.4) / 3);
        const x1 = x0 + (w - 0.4) / 3 - 0.15;
        box(ctx, at, x0, h - 1.1, x1, h - 0.3, vol.wall, vol.roof, { ...pal, wall: '#8a6a46', roof: awnings[k] as string, roofDark: shade(awnings[k] as string, 0.75) }, {});
      }
      break;
    }
    case 'stone':
      box(ctx, at, i, i, w - i, h - i, vol.wall, vol.roof, { ...pal, wall: '#9a948a', roof: '#4a5260', roofDark: '#363c48' }, { stone: true, door: true, windows: true });
      break;
    default:
      box(ctx, at, i, i, w - i, h - i, vol.wall, vol.roof, pal, { door: true, windows: true });
  }
  if (vol.chimney) chimney(ctx, at, w - i - 0.35, i + 0.4, vol.wall + vol.roof * 0.6);
  return { canvas, anchorX, anchorY, rise };
}

/** The timber frame of a building under construction, on the same canvas geometry. */
export function createIsoSkeletonArt(type: BuildingType): IsoArt {
  const def = BUILDING_DEFS[type];
  const vol = VOLUMES[type];
  const w = def.width;
  const h = def.height;
  const rise = vol.wall + vol.roof + 24;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((w + h) * (ISO_W / 2) + 24);
  canvas.height = Math.ceil((w + h) * (ISO_H / 2) + rise + 8);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const anchorX = h * (ISO_W / 2) + 12;
  const anchorY = rise;
  const at = makeProject(anchorX, anchorY);
  const i = vol.inset;
  poly(ctx, [at(0, 0), at(w, 0), at(w, h), at(0, h)], 'rgba(143, 122, 80, 0.7)');
  const wall = Math.max(16, vol.wall);
  ctx.strokeStyle = '#7a4f1c';
  ctx.lineWidth = 3;
  const corners: Array<[number, number]> = [
    [i, i],
    [w - i, i],
    [w - i, h - i],
    [i, h - i],
  ];
  for (const [x, y] of corners) {
    const a = at(x, y);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(a.x, a.y - wall);
    ctx.stroke();
  }
  ctx.beginPath();
  corners.forEach(([x, y], k) => {
    const a = at(x, y, wall);
    if (k === 0) ctx.moveTo(a.x, a.y);
    else ctx.lineTo(a.x, a.y);
  });
  ctx.closePath();
  ctx.stroke();
  const apex = at(w / 2, h / 2, wall + vol.roof * 0.8);
  ctx.lineWidth = 2;
  for (const [x, y] of corners) {
    const a = at(x, y, wall);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(apex.x, apex.y);
    ctx.stroke();
  }
  return { canvas, anchorX, anchorY, rise };
}
