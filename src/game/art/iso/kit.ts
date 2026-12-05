/**
 * The dimetric architecture kit (graphics Phase 04): projection onto a
 * sprite canvas, face-space painting and procedural materials — thatch,
 * clay tile, slate, wattle and daub, timber framing, stone and planks.
 *
 * Everything is painted in code from seeded generators (original work,
 * see ASSETS.md) at RES × the world scale, so sprites stay crisp when the
 * camera zooms in; the renderer draws them at 1 / RES.
 *
 * Light comes from the upper left: faces towards +y (south-west on screen)
 * are lit, faces towards +x (south-east) are in shade.
 */
import { ISO_H, ISO_W } from '../../tiles/isoSurface';

export const RES = 2;
export type Ctx = CanvasRenderingContext2D;

export interface Pt {
  x: number;
  y: number;
}

/** Tile-space (x, y) and height z (world px) → sprite canvas px. */
export type At = (x: number, y: number, z?: number) => Pt;

export function makeAt(anchorX: number, anchorY: number): At {
  return (x, y, z = 0) => ({ x: anchorX + (x - y) * (ISO_W / 2) * RES, y: anchorY + (x + y) * (ISO_H / 2) * RES - z * RES });
}

/** Small deterministic generator. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const c = (v: number): string =>
    Math.max(0, Math.min(255, Math.round(v * f)))
      .toString(16)
      .padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

export function poly(ctx: Ctx, pts: readonly Pt[], fill: string, stroke?: string, width = 1): void {
  ctx.beginPath();
  pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width * RES;
    ctx.stroke();
  }
}

export function line(ctx: Ctx, a: Pt, b: Pt, colour: string, width: number): void {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width * RES;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

/**
 * Paints inside the parallelogram p0 → pu (u axis), p0 → pv (v axis) in
 * face space: (0, 0) is p0, u runs towards pu and v towards pv, both in
 * canvas pixels. Walls use v = up, so v = 0 is the ground line.
 */
export function face(ctx: Ctx, p0: Pt, pu: Pt, pv: Pt, paint: (w: number, h: number) => void): void {
  const ux = pu.x - p0.x;
  const uy = pu.y - p0.y;
  const vx = pv.x - p0.x;
  const vy = pv.y - p0.y;
  const lu = Math.hypot(ux, uy) || 1;
  const lv = Math.hypot(vx, vy) || 1;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(pu.x, pu.y);
  ctx.lineTo(pu.x + vx, pu.y + vy);
  ctx.lineTo(pv.x, pv.y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(ux / lu, uy / lu, vx / lv, vy / lv, p0.x, p0.y);
  paint(lu, lv);
  ctx.restore();
}

/** A triangle face (gables): clip to the triangle, then paint like `face` over its bounding parallelogram. */
export function triFace(ctx: Ctx, a: Pt, b: Pt, apex: Pt, up: Pt, paint: (w: number, h: number) => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(apex.x, apex.y);
  ctx.closePath();
  ctx.clip();
  face(ctx, a, b, up, paint);
  ctx.restore();
}

// ── Materials (face space: u across, v up; `lit` scales brightness) ──────

export interface Materials {
  readonly wall: string;
  readonly timber: string;
  readonly roof: 'thatch' | 'tile' | 'slate' | 'shingle';
  readonly roofColour: string;
  readonly stone: string;
}

export function plaster(ctx: Ctx, w: number, h: number, r: () => number, base: string, lit: number): void {
  ctx.fillStyle = shade(base, lit);
  ctx.fillRect(0, 0, w, h);
  for (let k = 0; k < (w * h) / (90 * RES * RES); k++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
    const s = (2 + r() * 6) * RES;
    ctx.fillRect(r() * w, r() * h, s, s * 0.6);
  }
  // Damp and dirt splashed up from the ground.
  const g = ctx.createLinearGradient(0, 0, 0, Math.min(h, 10 * RES));
  g.addColorStop(0, 'rgba(60,40,20,0.35)');
  g.addColorStop(1, 'rgba(60,40,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, Math.min(h, 10 * RES));
}

/** Timber framing: sill, posts, a mid rail, the top plate and corner braces. */
export function timberFrame(ctx: Ctx, w: number, h: number, colour: string, lit: number, braces = true): void {
  const c = shade(colour, lit);
  ctx.fillStyle = c;
  const t = 2.6 * RES;
  ctx.fillRect(0, 0, w, t);
  ctx.fillRect(0, h - t, w, t);
  if (h > 24 * RES) ctx.fillRect(0, h * 0.52, w, t * 0.8);
  const n = Math.max(2, Math.round(w / (20 * RES)));
  for (let k = 0; k <= n; k++) {
    const x = Math.max(0, Math.min(w - t, (k * w) / n - t / 2));
    ctx.fillStyle = c;
    ctx.fillRect(x, 0, t, h);
    ctx.fillStyle = shade(colour, lit * 1.36);
    ctx.fillRect(x + t * 0.16, t, RES * 0.6, Math.max(0, h - t * 2));
    ctx.fillStyle = shade(colour, lit * 0.56);
    for (const y of [t * 0.7, h - t * 0.9]) ctx.fillRect(x + t * 0.53, y, RES * 0.78, RES * 0.78);
  }
  if (braces && w > 30 * RES) {
    ctx.strokeStyle = c;
    ctx.lineWidth = t * 0.8;
    ctx.beginPath();
    ctx.moveTo(t, h * 0.52);
    ctx.lineTo(w / n - t, h - t);
    ctx.moveTo(w - t, h * 0.52);
    ctx.lineTo(w - w / n + t, h - t);
    ctx.stroke();
  }
}

export function stone(ctx: Ctx, w: number, h: number, r: () => number, base: string, lit: number): void {
  ctx.fillStyle = shade(base, lit * 0.7);
  ctx.fillRect(0, 0, w, h);
  const course = 6 * RES;
  for (let y = 0, row = 0; y < h; y += course, row++) {
    let x = row % 2 === 0 ? 0 : -5 * RES;
    while (x < w) {
      const bw = (8 + r() * 10) * RES;
      ctx.fillStyle = shade(base, lit * (0.88 + r() * 0.24));
      ctx.fillRect(x + 0.6 * RES, y + 0.6 * RES, bw - 1.2 * RES, course - 1.2 * RES);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 0.6 * RES, y + course - 1.8 * RES, bw - 1.2 * RES, 1 * RES);
      ctx.fillStyle = shade(base, lit * 0.68);
      ctx.fillRect(x + bw * 0.7, y + 1.3 * RES, bw * 0.1, 0.65 * RES);
      ctx.fillStyle = shade(base, lit * 1.2);
      ctx.fillRect(x + bw * 0.29, y + course * 0.52, bw * 0.2, 0.55 * RES);
      x += bw;
    }
  }
}

export function planks(ctx: Ctx, w: number, h: number, r: () => number, base: string, lit: number, vertical = true): void {
  ctx.fillStyle = shade(base, lit);
  ctx.fillRect(0, 0, w, h);
  const step = 5 * RES;
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.8 * RES;
  for (let k = step; k < (vertical ? w : h); k += step) {
    ctx.beginPath();
    if (vertical) {
      ctx.moveTo(k, 0);
      ctx.lineTo(k, h);
    } else {
      ctx.moveTo(0, k);
      ctx.lineTo(w, k);
    }
    ctx.stroke();
  }
  for (let k = 0; k < (w * h) / (120 * RES * RES); k++) {
    ctx.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(r() * w, r() * h, 1.2 * RES, (3 + r() * 6) * RES);
  }
}

/** Roof covering, painted from the eave (v = 0) up to the ridge (v = h). */
export function roofing(ctx: Ctx, w: number, h: number, r: () => number, kind: Materials['roof'], base: string, lit: number): void {
  ctx.fillStyle = shade(base, lit);
  ctx.fillRect(0, 0, w, h);
  const light = ctx.createLinearGradient(0, 0, w, h);
  light.addColorStop(0, 'rgba(30,20,14,0.19)');
  light.addColorStop(0.52, 'rgba(0,0,0,0)');
  light.addColorStop(1, 'rgba(255,225,168,0.13)');
  if (kind === 'thatch') {
    // Bundles of straw laid in courses, lighter where the sun catches them.
    for (let k = 0; k < (w * h) / (7 * RES * RES); k++) {
      const x = r() * w;
      const y = r() * h;
      const len = (5 + r() * 8) * RES;
      const v = r();
      ctx.strokeStyle = v < 0.45 ? shade(base, lit * 0.78) : v < 0.85 ? shade(base, lit * 1.14) : shade(base, lit * 0.6);
      ctx.lineWidth = (0.8 + r() * 0.8) * RES;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 2 * RES, y + len);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    for (let y = 9 * RES; y < h; y += 9 * RES) ctx.fillRect(0, y, w, 1.2 * RES);
    // Thick, darker eave and a bound ridge.
    ctx.fillStyle = shade(base, lit * 0.62);
    ctx.fillRect(0, 0, w, 3 * RES);
    ctx.fillStyle = shade(base, lit * 0.85);
    ctx.fillRect(0, h - 4 * RES, w, 4 * RES);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = 4 * RES; x < w; x += 9 * RES) ctx.fillRect(x, h - 4 * RES, 1 * RES, 4 * RES);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const rowH = (kind === 'slate' ? 3.4 : kind === 'shingle' ? 4 : 4.6) * RES;
  const tileW = (kind === 'slate' ? 5 : kind === 'shingle' ? 5.5 : 6) * RES;
  for (let y = 0, row = 0; y < h; y += rowH, row++) {
    let x = row % 2 === 0 ? 0 : -tileW / 2;
    while (x < w) {
      ctx.fillStyle = shade(base, lit * (0.86 + r() * 0.26));
      ctx.fillRect(x + 0.4 * RES, y, tileW - 0.8 * RES, rowH);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(x + 0.4 * RES, y, tileW - 0.8 * RES, 0.9 * RES);
      ctx.fillStyle = 'rgba(255,231,199,0.13)';
      ctx.fillRect(x + 0.7 * RES, y + rowH - 0.9 * RES, tileW - 1.7 * RES, 0.55 * RES);
      x += tileW;
    }
  }
  if (kind === 'tile') {
    ctx.fillStyle = 'rgba(40,70,30,0.12)';
    for (let k = 0; k < 6; k++) ctx.fillRect(r() * w, r() * h, (6 + r() * 10) * RES, (3 + r() * 4) * RES);
  }
  ctx.fillStyle = shade(base, lit * 0.72);
  ctx.fillRect(0, h - 3 * RES, w, 3 * RES);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
}

/** Lying snow over a roof face (winter): thick on the lower slope, thinner towards the ridge, with gaps. */
export function snowCover(ctx: Ctx, w: number, h: number, r: () => number): void {
  ctx.fillStyle = 'rgba(242,246,250,0.88)';
  ctx.fillRect(0, 0, w, h);
  for (let k = 0; k < (w * h) / (40 * RES * RES); k++) {
    ctx.fillStyle = r() < 0.6 ? 'rgba(200,210,222,0.5)' : 'rgba(120,110,90,0.35)';
    ctx.fillRect(r() * w, r() * h, (2 + r() * 6) * RES, (1 + r() * 1.5) * RES);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(0, 0, w, 2.4 * RES);
}

export function door(ctx: Ctx, u: number, width: number, height: number, timber: string, lit: number, arched = false): void {
  const x = u - width / 2;
  ctx.fillStyle = shade(timber, lit * 0.8);
  ctx.fillRect(x - 1.5 * RES, 0, width + 3 * RES, height + 1.5 * RES);
  ctx.fillStyle = shade('#5a3a20', lit);
  ctx.fillRect(x, 0, width, height);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.8 * RES;
  for (let k = 1; k < 3; k++) {
    ctx.beginPath();
    ctx.moveTo(x + (k * width) / 3, 0);
    ctx.lineTo(x + (k * width) / 3, height);
    ctx.stroke();
  }
  if (arched) {
    ctx.fillStyle = shade('#5a3a20', lit);
    ctx.beginPath();
    ctx.ellipse(u, height, width / 2, width / 3, 0, 0, Math.PI);
    ctx.fill();
  }
  ctx.fillStyle = shade('#9b907b', lit);
  ctx.fillRect(x - 1.5 * RES, 0, width + 3 * RES, 1.4 * RES);
  ctx.fillStyle = shade('#504a42', lit);
  for (const y of [height * 0.23, height * 0.78]) ctx.fillRect(x, y, width * 0.29, 0.8 * RES);
  ctx.fillStyle = '#b0935f';
  ctx.fillRect(x + width * 0.73, height * 0.48, RES, 0.9 * RES);
}

/** A small window with shutters; `glow` lights it from inside. */
export function window_(ctx: Ctx, u: number, v: number, size: number, timber: string, lit: number, arched = false): void {
  const w = size;
  const h = size * 1.2;
  ctx.fillStyle = shade(timber, lit);
  ctx.fillRect(u - w / 2 - 1.5 * RES, v - 1.2 * RES, w + 3 * RES, h + 2.4 * RES);
  const glass = ctx.createLinearGradient(u - w / 2, v, u + w / 2, v + h);
  glass.addColorStop(0, '#1b1918');
  glass.addColorStop(0.65, '#382d23');
  glass.addColorStop(1, '#686052');
  ctx.fillStyle = glass;
  ctx.fillRect(u - w / 2, v, w, h);
  if (arched) {
    ctx.beginPath();
    ctx.ellipse(u, v + h, w / 2, w / 2.5, 0, 0, Math.PI);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(240,200,120,0.35)';
  ctx.fillRect(u - w / 2 + 0.8 * RES, v + h * 0.45, w * 0.35, h * 0.4);
  ctx.fillStyle = shade(timber, lit * 1.2);
  ctx.fillRect(u - 0.35 * RES, v, 0.7 * RES, h);
  ctx.fillRect(u - w / 2, v + h * 0.5, w, 0.65 * RES);
  ctx.fillStyle = shade('#c1ad88', lit * 0.82);
  ctx.fillRect(u - w / 2 - 1.5 * RES, v - 1.4 * RES, w + 3 * RES, 1.2 * RES);
  // Open shutters either side.
  ctx.fillStyle = shade(timber, lit * 1.15);
  ctx.fillRect(u - w / 2 - 4 * RES, v, 2.6 * RES, h);
  ctx.fillRect(u + w / 2 + 1.4 * RES, v, 2.6 * RES, h);
}
