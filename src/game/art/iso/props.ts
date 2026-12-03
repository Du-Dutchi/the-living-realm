/**
 * Decorative prop sprites for the dimetric map (graphics Phase 07):
 * original procedural art, painted at 2× into one atlas per season.
 * Frames are named `${kind}-${variant}`; every frame is a PROP_CELL cell
 * with the prop's foot at (PROP_FOOT_X, PROP_FOOT_Y), so one origin fits
 * all. Light comes from the upper left; shadows fall to the right, along
 * the shared sun (Phase 05).
 */
import { shade } from './kit';
import { PROP_VARIANTS, type PropKind } from './scatter';

export const PROP_RES = 2;
/** Cell size and foot position in world px. */
export const PROP_CELL_W = 60;
export const PROP_CELL_H = 72;
export const PROP_FOOT_X = 25;
export const PROP_FOOT_Y = 64;
const COLS = 8;

type Ctx = CanvasRenderingContext2D;

function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function blob(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A soft ground shadow cast to the right (the shared sun). */
function groundShadow(ctx: Ctx, x: number, y: number, rx: number, ry: number, reach: number, alpha = 0.26): void {
  ctx.save();
  ctx.filter = 'blur(1.2px)';
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(x + reach * 0.55, y - reach * 0.12, rx + reach * 0.5, ry, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** A leafy crown of clustered clumps: dark under, mid body, lit clumps upper left. */
function crown(ctx: Ctx, r: () => number, cx: number, cy: number, rx: number, ry: number, leaf: string, clumps = 14): void {
  blob(ctx, cx + rx * 0.08, cy + ry * 0.12, rx, ry, shade(leaf, 0.62));
  const pts: Array<[number, number, number]> = [];
  for (let k = 0; k < clumps; k++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.72;
    pts.push([cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, (rx + ry) * (0.2 + r() * 0.12)]);
  }
  // Clumps further from the light are darker; draw back (lower right) to front (upper left) so lit ones sit on top.
  pts.sort((p, q) => q[0] + q[1] - (p[0] + p[1]));
  for (const [x, y, s] of pts) {
    const lit = 0.82 + 0.4 * (1 - ((x - (cx - rx)) / (2 * rx) + (y - (cy - ry)) / (2 * ry)) / 2);
    blob(ctx, x, y, s, s * 0.85, shade(leaf, lit));
    blob(ctx, x - s * 0.3, y - s * 0.32, s * 0.45, s * 0.36, shade(leaf, lit * 1.16));
  }
}

function trunk(ctx: Ctx, x: number, y: number, w: number, h: number, bark: string): void {
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, shade(bark, 1.25));
  g.addColorStop(1, shade(bark, 0.7));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.62, y);
  ctx.lineTo(x - w * 0.42, y - h);
  ctx.lineTo(x + w * 0.42, y - h);
  ctx.lineTo(x + w * 0.62, y);
  ctx.closePath();
  ctx.fill();
}

function branches(ctx: Ctx, r: () => number, x: number, y: number, h: number, spread: number, bark: string): void {
  ctx.strokeStyle = bark;
  ctx.lineCap = 'round';
  for (let k = 0; k < 7; k++) {
    const by = y - h * (0.45 + r() * 0.5);
    const dir = k % 2 === 0 ? -1 : 1;
    ctx.lineWidth = 1.4 - k * 0.12;
    ctx.beginPath();
    ctx.moveTo(x, by);
    ctx.quadraticCurveTo(x + dir * spread * 0.4, by - 4, x + dir * spread * (0.6 + r() * 0.4), by - 8 - r() * 8);
    ctx.stroke();
  }
}

const SEASON_LEAF: ReadonlyArray<readonly string[]> = [
  ['#6fae4a', '#7fb854', '#8cc06a'], // spring: fresh greens
  ['#4f8a34', '#5a9238', '#6a9a44'], // summer
  ['#c8862e', '#b8582a', '#d4a83a'], // autumn
  ['#000000', '#000000', '#000000'], // winter: bare
];
const CONIFER = ['#2f5a34', '#35603a'];

function paintProp(ctx: Ctx, kind: PropKind, variant: number, season: number): void {
  const r = rng(kind.length * 977 + variant * 131 + 7);
  const x = PROP_FOOT_X;
  const y = PROP_FOOT_Y;
  const winter = season === 3;
  switch (kind) {
    case 'broadleaf': {
      // 0 oak (broad), 1 elm (tall), 2 birch (pale bark, light crown).
      const tall = variant === 1;
      const birch = variant === 2;
      const h = tall ? 26 : birch ? 22 : 18;
      const rx = tall ? 12 : birch ? 11 : 16;
      const ry = tall ? 17 : birch ? 14 : 14;
      const bark = birch ? '#d8d4c8' : '#5a3e28';
      groundShadow(ctx, x, y, rx * 0.7, 4, h * 0.9);
      trunk(ctx, x, y, birch ? 3.2 : 4.4, h + 4, bark);
      if (birch) {
        ctx.fillStyle = '#3a3a36';
        for (let k = 0; k < 5; k++) ctx.fillRect(x - 1.4, y - 4 - k * 5 - r() * 2, 1.6 + r(), 0.8);
      }
      if (winter) {
        branches(ctx, r, x, y, h + 10, rx, shade(bark, 0.9));
        // Snow resting on the branches.
        ctx.fillStyle = 'rgba(244,248,251,0.85)';
        for (let k = 0; k < 6; k++) ctx.fillRect(x - rx * 0.6 + r() * rx * 1.2, y - h - 6 - r() * 10, 3, 1);
        break;
      }
      const leaf = SEASON_LEAF[season]?.[variant] ?? '#5a9238';
      crown(ctx, r, x, y - h - ry * 0.62, rx, ry, leaf, tall ? 16 : 14);
      if (season === 0 && variant === 0) for (let k = 0; k < 10; k++) blob(ctx, x - rx * 0.7 + r() * rx * 1.4, y - h - ry * 1.1 + r() * ry, 0.9, 0.9, '#f4d8e4');
      break;
    }
    case 'conifer': {
      const h = variant === 0 ? 44 : 36;
      const w = variant === 0 ? 11 : 13;
      groundShadow(ctx, x, y, 6, 3.4, h * 0.8);
      trunk(ctx, x, y, 3, 8, '#4a3220');
      const base = CONIFER[variant] ?? '#2f5a34';
      const tiers = 5;
      for (let k = 0; k < tiers; k++) {
        const t = k / tiers;
        const ty = y - 5 - t * (h - 6);
        const tw = w * (1 - t * 0.8);
        const th = (h - 6) / tiers + 6;
        ctx.fillStyle = shade(base, 0.7);
        ctx.beginPath();
        ctx.moveTo(x, ty - th);
        ctx.lineTo(x + tw, ty);
        ctx.lineTo(x - tw, ty);
        ctx.closePath();
        ctx.fill();
        // The lit left half.
        ctx.fillStyle = shade(base, 1.12);
        ctx.beginPath();
        ctx.moveTo(x, ty - th);
        ctx.lineTo(x - tw, ty);
        ctx.lineTo(x - tw * 0.1, ty - 1);
        ctx.closePath();
        ctx.fill();
        if (winter) {
          ctx.fillStyle = '#eef3f6';
          ctx.beginPath();
          ctx.moveTo(x, ty - th);
          ctx.lineTo(x - tw * 0.75, ty - th * 0.3);
          ctx.lineTo(x + tw * 0.3, ty - th * 0.45);
          ctx.closePath();
          ctx.fill();
        }
      }
      break;
    }
    case 'stump': {
      groundShadow(ctx, x, y, 4, 2, 4, 0.2);
      const w = variant === 0 ? 4.4 : 3.6;
      trunk(ctx, x, y, w, 4, '#5a3e28');
      blob(ctx, x, y - 4, w * 0.62, w * 0.3, '#c89a64');
      blob(ctx, x, y - 4, w * 0.3, w * 0.14, '#a8784a');
      if (variant === 1) {
        // Wood chips.
        ctx.fillStyle = '#d8b07a';
        for (let k = 0; k < 4; k++) ctx.fillRect(x - 7 + r() * 14, y - 1 + r() * 3, 1.6, 0.8);
      }
      if (winter) blob(ctx, x - 0.4, y - 4.3, w * 0.55, w * 0.22, '#eef3f6');
      break;
    }
    case 'bush':
    case 'berrybush': {
      const leaf = winter ? '#6a6a52' : season === 2 ? '#8a7a34' : variant === 0 ? '#4a7f34' : '#5a8a3a';
      groundShadow(ctx, x, y, 6, 2.6, 6, 0.22);
      crown(ctx, r, x, y - 5, 8 - variant, 5.5, leaf, 9);
      if (kind === 'berrybush') {
        const berry = variant === 0 ? '#c8304a' : '#3a3a8a';
        for (let k = 0; k < 9; k++) blob(ctx, x - 6 + r() * 12, y - 9 + r() * 7, 0.95, 0.95, berry);
      }
      if (winter) blob(ctx, x - 1, y - 9, 6, 2, 'rgba(240,245,248,0.9)');
      break;
    }
    case 'boulder':
    case 'ironrock': {
      const iron = kind === 'ironrock';
      const base = iron ? '#5c5a58' : variant === 2 ? '#a8a296' : '#9a948a';
      const s = 7 + variant * 1.5;
      groundShadow(ctx, x, y, s * 0.9, s * 0.35, s * 0.9, 0.28);
      // A faceted rock: lit top and left faces, shaded right.
      const pts = [
        [x - s, y],
        [x - s * 0.8, y - s * 0.7],
        [x - s * 0.2, y - s * 1.05],
        [x + s * 0.6, y - s * 0.8],
        [x + s, y - s * 0.1],
        [x + s * 0.3, y + s * 0.25],
      ];
      ctx.fillStyle = shade(base, 0.72);
      ctx.beginPath();
      pts.forEach(([px, py], k) => (k === 0 ? ctx.moveTo(px as number, py as number) : ctx.lineTo(px as number, py as number)));
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = shade(base, 1.0);
      ctx.beginPath();
      ctx.moveTo(x - s, y);
      ctx.lineTo(x - s * 0.8, y - s * 0.7);
      ctx.lineTo(x - s * 0.2, y - s * 1.05);
      ctx.lineTo(x + s * 0.1, y - s * 0.2);
      ctx.lineTo(x - s * 0.1, y + s * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = shade(base, 1.22);
      ctx.beginPath();
      ctx.moveTo(x - s * 0.8, y - s * 0.7);
      ctx.lineTo(x - s * 0.2, y - s * 1.05);
      ctx.lineTo(x + s * 0.6, y - s * 0.8);
      ctx.lineTo(x + s * 0.1, y - s * 0.45);
      ctx.closePath();
      ctx.fill();
      if (iron) {
        ctx.strokeStyle = '#a8582a';
        ctx.lineWidth = 1.1;
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          const sx = x - s * 0.5 + r() * s;
          ctx.moveTo(sx, y - s * 0.8 + r() * 3);
          ctx.lineTo(sx + 2 + r() * 2, y - s * 0.2 + r() * 2);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = shade(base, 0.6);
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.3, y - s * 0.6);
        ctx.lineTo(x + s * 0.2, y - s * 0.1);
        ctx.stroke();
      }
      if (winter) blob(ctx, x - s * 0.25, y - s * 0.85, s * 0.6, s * 0.2, '#eef3f6');
      break;
    }
    case 'stone': {
      for (let k = 0; k < 3 + variant; k++) {
        const px = x - 7 + r() * 14;
        const py = y - 1 + r() * 3;
        const s = 1.5 + r() * 1.6;
        blob(ctx, px + 0.8, py + 0.4, s, s * 0.5, 'rgba(0,0,0,0.25)');
        blob(ctx, px, py - s * 0.3, s, s * 0.65, winter ? '#dfe6ea' : '#9a948a');
        blob(ctx, px - s * 0.3, py - s * 0.55, s * 0.45, s * 0.3, winter ? '#ffffff' : '#c0bab0');
      }
      break;
    }
    case 'reeds': {
      const stalk = winter ? '#b8ae8a' : season === 2 ? '#9a8a4a' : '#5f8a3a';
      ctx.lineCap = 'round';
      for (let k = 0; k < 11; k++) {
        const bx = x - 7 + r() * 14;
        const h = 9 + r() * 9;
        const lean = (r() - 0.5) * 5;
        ctx.strokeStyle = shade(stalk, 0.8 + r() * 0.4);
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(bx, y + r() * 2);
        ctx.quadraticCurveTo(bx + lean * 0.3, y - h * 0.6, bx + lean, y - h);
        ctx.stroke();
        if (k % 3 === 0 && !winter) {
          ctx.fillStyle = '#5a3a22';
          ctx.fillRect(bx + lean - 0.8, y - h - 1, 1.6, 3.4);
        }
      }
      break;
    }
    case 'tuft': {
      const blade = winter ? '#a89a72' : season === 2 ? '#8a8a3a' : ['#4f8a34', '#5f9a3e', '#6aa046'][variant] ?? '#5f9a3e';
      ctx.lineCap = 'round';
      for (let k = 0; k < 9; k++) {
        const bx = x - 4 + r() * 8;
        const h = 3 + r() * 4;
        ctx.strokeStyle = shade(blade, 0.8 + r() * 0.45);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(bx, y);
        ctx.lineTo(bx + (r() - 0.5) * 4, y - h);
        ctx.stroke();
      }
      break;
    }
    case 'flowers': {
      ctx.lineCap = 'round';
      const petals = season === 0 ? ['#f0a8c8', '#ffffff'] : season === 1 ? ['#f0d040', '#e05050'] : season === 2 ? ['#c88a3a', '#a86a2a'] : ['#c8c0a8', '#c8c0a8'];
      for (let k = 0; k < 6; k++) {
        const bx = x - 5 + r() * 10;
        const h = 3 + r() * 4;
        ctx.strokeStyle = winter ? '#a89a72' : '#4f8a34';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(bx, y);
        ctx.lineTo(bx, y - h);
        ctx.stroke();
        if (!winter) blob(ctx, bx, y - h, 1.1, 1.1, petals[(k + variant) % 2] as string);
      }
      break;
    }
  }
}

export interface PropAtlas {
  readonly canvas: HTMLCanvasElement;
  readonly frames: ReadonlyMap<string, readonly [number, number]>;
  readonly cellW: number;
  readonly cellH: number;
}

export function propFrameName(kind: PropKind, variant: number): string {
  return `${kind}-${variant}`;
}

/** Every prop variant for one season (0 spring … 3 winter). */
export function paintPropAtlas(season: number): PropAtlas {
  const entries = (Object.keys(PROP_VARIANTS) as PropKind[]).flatMap((k) => Array.from({ length: PROP_VARIANTS[k] }, (_, v) => [k, v] as const));
  const cw = PROP_CELL_W * PROP_RES;
  const ch = PROP_CELL_H * PROP_RES;
  const canvas = document.createElement('canvas');
  canvas.width = COLS * cw;
  canvas.height = Math.ceil(entries.length / COLS) * ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const frames = new Map<string, readonly [number, number]>();
  entries.forEach(([kind, variant], n) => {
    const x = (n % COLS) * cw;
    const y = Math.floor(n / COLS) * ch;
    frames.set(propFrameName(kind, variant), [x, y]);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, cw, ch);
    ctx.clip();
    ctx.translate(x, y);
    ctx.scale(PROP_RES, PROP_RES);
    paintProp(ctx, kind, variant, season);
    ctx.restore();
  });
  return { canvas, frames, cellW: cw, cellH: ch };
}
