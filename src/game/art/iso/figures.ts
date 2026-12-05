/**
 * Isometric citizen sprites (graphics Phase 06): original procedural art.
 *
 * Each frame is a posed rig (`rig.ts`) seen from one of five painted facings
 * (the other three are mirrors). A figure is split into layers that are
 * composited in this order: gear (trousers, shoes, belt, tools, eyes, bedding
 * and shadow, painted in colour), then skin, cloth, linen trim, cargo, hair and hat.
 * Skin, cloth, hair and hat are painted in grey and tinted per citizen, so a
 * few sheets dress any number of people.
 *
 * Each layer's sheet is erased wherever a part of a *lower* layer stands in
 * front of it. Stacking the layers therefore gives correct occlusion (an arm
 * in front of the body, the body in front of the far arm), and leaving out
 * an upper layer (no hat, or hair skipped at a distance) leaves no hole.
 */
import { POSE_ANIMATION, POSES, type Pose } from '../../visual/rules';
import { CITIZEN_OUTFITS, outfitSheet, type CitizenOutfit } from './clothing';
import { shade } from './kit';
import { CARGO_GOODS, HEAD_R, PAINTED_FACINGS, projectPoint, rigFor, type CargoGood, type FigureLayer, type Rig, type V3 } from './rig';

/** Paint resolution: frames are painted at 1.5× and drawn at 1 / 1.5. */
export const FIG_RES = 1.5;
/** Frame size in world px; the feet stand at (FIG_OX, FIG_OY). */
export const FIG_W = 70;
export const FIG_H = 70;
export const FIG_OX = FIG_W / 2;
export const FIG_OY = 52;
const COLUMNS = 16;

export function isoPoseFrames(pose: Pose): number {
  return pose === 'walk' || pose === 'carry' ? 8 : POSE_ANIMATION[pose].frames;
}

export const FIGURE_FRAMES: ReadonlyArray<readonly [Pose, number]> = POSES.flatMap((p) => Array.from({ length: isoPoseFrames(p) }, (_, f) => [p, f] as const));
export const CARGO_FRAMES: ReadonlyArray<readonly [Pose, number]> = FIGURE_FRAMES.filter(([p]) => p === 'carry');

export function figureFrameName(facing: number, pose: Pose, frame: number): string {
  return `${facing}:${pose}-${frame}`;
}

const LAYER_ORDER: Readonly<Record<FigureLayer | 'cargo', number>> = { gear: 0, skin: 1, cloth: 2, trim: 3, cargo: 4, hair: 5, hat: 6 };

/** Grey tones for tinted layers (the tint is the lit colour). */
const T = { lit: '#ffffff', base: '#dcdcdc', shade: '#a8a8a8', deep: '#808080', line: '#5a5a5a' };
const GEAR = { trousers: '#71604a', wraps: '#b4a087', linen: '#cdbb9b', shoes: '#392820', belt: '#503221', wood: '#8a5a2a', metal: '#9aa0a6', metalLight: '#d8dde2', iron: '#5c6064', eye: '#22160e', line: '#22160e' };

const GARMENTS: Readonly<Record<CitizenOutfit, { drop: number; width: number; fullness: number; shadow: string }>> = {
  tunic: { drop: 6.3, width: 5.8, fullness: 3.45, shadow: '#929292' },
  apron: { drop: 8.8, width: 6.3, fullness: 3.65, shadow: '#898989' },
  gown: { drop: 13.3, width: 7.5, fullness: 4.65, shadow: '#868686' },
  militia: { drop: 5.7, width: 6.75, fullness: 3.8, shadow: '#686868' },
};

type Mode = 'paint' | 'erase';

interface Part {
  readonly layer: FigureLayer | 'cargo';
  /** Only in sheets of this variant (e.g. long hair). */
  readonly only?: string;
  readonly underGown?: boolean;
  readonly depth: number;
  draw(ctx: CanvasRenderingContext2D, mode: Mode, variant: string): void;
}

interface P2 {
  x: number;
  y: number;
}

const add = (a: V3, b: V3, k = 1): V3 => ({ s: a.s + b.s * k, f: a.f + b.f * k, z: a.z + b.z * k });
const sub = (a: V3, b: V3): V3 => ({ s: a.s - b.s, f: a.f - b.f, z: a.z - b.z });
const len = (a: V3): number => Math.hypot(a.s, a.f, a.z) || 1;
const norm = (a: V3): V3 => {
  const l = len(a);
  return { s: a.s / l, f: a.f / l, z: a.z / l };
};
const cross = (a: V3, b: V3): V3 => ({ s: a.f * b.z - a.z * b.f, f: a.z * b.s - a.s * b.z, z: a.s * b.f - a.f * b.s });
const lerp = (a: V3, b: V3, t: number): V3 => ({ s: a.s + (b.s - a.s) * t, f: a.f + (b.f - a.f) * t, z: a.z + (b.z - a.z) * t });
const SIDE: V3 = { s: 1, f: 0, z: 0 };

function hull(points: P2[]): P2[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length < 3) return pts;
  const crossZ = (o: P2, a: P2, b: P2): number => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: P2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && crossZ(lower[lower.length - 2] as P2, lower[lower.length - 1] as P2, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P2[] = [];
  for (let k = pts.length - 1; k >= 0; k--) {
    const p = pts[k] as P2;
    while (upper.length >= 2 && crossZ(upper[upper.length - 2] as P2, upper[upper.length - 1] as P2, p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** Builds the depth-sorted parts of one rig at one facing. */
function partsOf(rig: Rig, facing: number): Part[] {
  const P = (p: V3): P2 => {
    const q = projectPoint(p, facing);
    return { x: FIG_OX + q.x, y: FIG_OY + q.y };
  };
  const D = (p: V3): number => projectPoint(p, facing).depth;
  const parts: Part[] = [];

  const setMode = (ctx: CanvasRenderingContext2D, mode: Mode): void => {
    ctx.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';
  };
  const strokeLine = (ctx: CanvasRenderingContext2D, a: P2, b: P2, w: number, colour: string): void => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  const fillPoly = (ctx: CanvasRenderingContext2D, pts: P2[], fill: string | CanvasGradient, line?: string): void => {
    ctx.beginPath();
    pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  };
  const disc = (ctx: CanvasRenderingContext2D, c: P2, r: number, fill: string | CanvasGradient, line?: string): void => {
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (line) {
      ctx.strokeStyle = line;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  };

  /** A rounded limb segment with an outline and a highlight towards the light (upper left). */
  const limb = (layer: FigureLayer, a: V3, b: V3, w: number, colour: string, opts: { only?: string; bias?: number; cap?: CanvasLineCap; underGown?: boolean } = {}): void => {
    const tinted = layer !== 'gear';
    parts.push({
      layer,
      ...(opts.only ? { only: opts.only } : {}),
      ...(opts.underGown ? { underGown: true } : {}),
      depth: D(lerp(a, b, 0.5)) + (opts.bias ?? 0),
      draw(ctx, mode) {
        const pa = P(a);
        const pb = P(b);
        ctx.lineCap = opts.cap ?? 'round';
        setMode(ctx, mode);
        if (mode === 'erase') {
          strokeLine(ctx, pa, pb, w + 0.5, '#000');
          return;
        }
        const length = Math.hypot(pb.x - pa.x, pb.y - pa.y);
        const nx = length > 0.1 ? (pb.y - pa.y) / length : 1;
        const ny = length > 0.1 ? (pa.x - pb.x) / length : 0;
        const light = nx + ny * 0.6 > 0 ? -w / 2 : w / 2;
        const g = ctx.createLinearGradient(pa.x + nx * light, pa.y + ny * light, pa.x - nx * light, pa.y - ny * light);
        g.addColorStop(0, tinted ? T.lit : shade(colour, 1.36));
        g.addColorStop(0.45, tinted ? T.base : colour);
        g.addColorStop(1, tinted ? T.shade : shade(colour, 0.65));
        strokeLine(ctx, pa, pb, w + 0.65, tinted ? T.line : shade(colour, 0.55));
        ctx.strokeStyle = g;
        ctx.lineWidth = w;
        ctx.stroke();
      },
    });
  };

  /** A shaded ball (head, hands). */
  const ball = (layer: FigureLayer, c: V3, r: number, colour: string, opts: { only?: string; bias?: number } = {}): void => {
    const tinted = layer !== 'gear';
    parts.push({
      layer,
      ...(opts.only ? { only: opts.only } : {}),
      depth: D(c) + (opts.bias ?? 0),
      draw(ctx, mode) {
        const p = P(c);
        setMode(ctx, mode);
        if (mode === 'erase') {
          disc(ctx, p, r, '#000');
          return;
        }
        const g = ctx.createRadialGradient(p.x - r * 0.4, p.y - r * 0.45, r * 0.1, p.x, p.y, r * 1.05);
        g.addColorStop(0, tinted ? T.lit : shade(colour, 1.2));
        g.addColorStop(0.55, tinted ? T.base : colour);
        g.addColorStop(1, tinted ? T.shade : shade(colour, 0.7));
        disc(ctx, p, r, g, tinted ? T.line : shade(colour, 0.5));
        if (layer === 'hair') {
          ctx.lineCap = 'round';
          ctx.strokeStyle = '#bcbcbc';
          ctx.lineWidth = 0.47;
          for (const offset of [-1.8, -0.3, 1.25]) {
            ctx.beginPath();
            ctx.moveTo(p.x + offset, p.y - r * 0.81);
            ctx.quadraticCurveTo(p.x + offset - 2.05, p.y - 0.55, p.x + offset - 0.9, p.y + r * 0.56);
            ctx.stroke();
          }
        }
      },
    });
  };

  // Body axes (they follow a lean or lying down).
  const up = norm(sub(rig.chest, rig.pelvis));
  const fwd = norm(cross(up, SIDE));

  // ── Gear: shadow and bedding ───────────────────────────────────────────
  parts.push({
    layer: 'gear',
    depth: -1e3,
    draw(ctx, mode) {
      if (mode === 'erase') return;
      setMode(ctx, 'paint');
      const c = P(rig.lying ? { s: 0, f: 0, z: 0 } : lerp(rig.footL, rig.footR, 0.5));
      ctx.save();
      ctx.translate(c.x + 2.1, c.y + 0.65);
      ctx.scale(rig.lying ? 15 : 8, rig.lying ? 7 : 3.6);
      const shadow = ctx.createRadialGradient(-0.26, -0.16, 0, 0, 0, 1);
      shadow.addColorStop(0, '#16181373');
      shadow.addColorStop(0.57, '#1618133a');
      shadow.addColorStop(1, '#16181300');
      ctx.fillStyle = shadow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    },
  });
  if (rig.lying) {
    const roll = (f0: number, f1: number, h: number): V3[] => [
      { s: -6.5, f: f0, z: h },
      { s: 6.5, f: f0, z: h },
      { s: 6.5, f: f1, z: h },
      { s: -6.5, f: f1, z: h },
    ];
    parts.push({
      layer: 'gear',
      depth: -500,
      draw(ctx, mode) {
        if (mode === 'erase') return;
        setMode(ctx, 'paint');
        fillPoly(ctx, roll(-23, 21, 0.6).map(P), '#7a5a3a', '#4a3424');
        fillPoly(ctx, roll(-23, -15, 1.4).map(P), '#c8b898', '#7a6a52'); // pillow end
      },
    });
  }

  // ── Legs (gear) ────────────────────────────────────────────────────────
  for (const [hip, knee, foot] of [
    [rig.hipL, rig.kneeL, rig.footL],
    [rig.hipR, rig.kneeR, rig.footR],
  ] as const) {
    limb('gear', hip, knee, 4.3, GEAR.trousers, { bias: -1.15, underGown: true });
    const shin = lerp(knee, foot, 0.35);
    limb('gear', knee, shin, 3.65, GEAR.trousers, { underGown: true });
    limb('gear', shin, foot, 3.35, GEAR.wraps, { underGown: true });
    const bootTop = lerp(foot, knee, 0.35);
    limb('gear', bootTop, foot, 3.45, '#483023', { bias: 0.09, underGown: true });
    const toe = rig.lying ? add(foot, { s: 0, f: 0, z: 2.4 }) : add(foot, { s: 0, f: 2.6, z: -0.3 });
    limb('gear', foot, toe, 3.1, GEAR.shoes, { bias: 0.12 });
    limb('gear', lerp(bootTop, foot, 0.22), lerp(bootTop, foot, 0.34), 3.7, '#6e5038', { bias: 0.15, cap: 'butt', underGown: true });
  }

  // ── Torso (cloth): a tunic from the shoulders to a flared hem ──────────
  const ring = (centre: V3, rs: number, rf: number, n = 10): V3[] =>
    Array.from({ length: n }, (_, k) => {
      const a = (k / n) * Math.PI * 2;
      return add(add(centre, SIDE, Math.cos(a) * rs), fwd, Math.sin(a) * rf);
    });
  const waist = add(rig.pelvis, up, 1.4);
  const hemOf = (drop: number): V3 => {
    const hem = add(rig.pelvis, up, -(rig.lying ? Math.min(drop, 8.8) : drop));
    return add(add(hem, SIDE, 0.14 * (rig.footL.z - rig.footR.z)), fwd, 0.085 * (rig.footL.f - rig.footR.f));
  };
  const bodice = hull([...ring(add(rig.chest, up, 0.5), 5.45, 3.04), ...ring(waist, 4.53, 2.81)].map(P));
  parts.push({
    layer: 'cloth',
    depth: D(lerp(rig.chest, rig.pelvis, 0.5)),
    draw(ctx, mode, variant) {
      const outfit = GARMENTS[variant as CitizenOutfit] ? variant as CitizenOutfit : 'tunic';
      const { drop, width, fullness, shadow } = GARMENTS[outfit];
      const hem = hemOf(drop);
      const skirt = hull([...ring(waist, 4.6, 2.9), ...ring(hem, width, fullness)].map(P));
      setMode(ctx, mode);
      if (mode === 'erase') {
        fillPoly(ctx, bodice, '#000');
        fillPoly(ctx, skirt, '#000');
        return;
      }
      const wx = P(waist).x;
      const g = ctx.createLinearGradient(wx - width - 1.1, 0, wx + width + 1.1, 0);
      g.addColorStop(0, '#f6f6f6');
      g.addColorStop(0.35, '#dedede');
      g.addColorStop(0.64, '#bfbfbf');
      g.addColorStop(1, shadow);
      fillPoly(ctx, skirt, g, T.line);
      ctx.save();
      ctx.clip();
      for (let panel = 0; panel < 10; panel++) {
        const angle = panel * Math.PI / 5;
        const s = Math.cos(angle);
        const f = Math.sin(angle);
        const a = add(add(waist, SIDE, s * 3.85), fwd, f * 2.64);
        const b = add(add(hem, SIDE, s * width * 0.91), fwd, f * fullness * 0.93);
        if (D(b) <= D(hem) + 0.2) continue;
        const p = P(a);
        const q = P(b);
        const ridge = P(lerp(a, b, 0.49));
        fillPoly(ctx, [p, { x: ridge.x - 0.52, y: ridge.y + 0.38 }, { x: q.x - 0.8, y: q.y }, { x: q.x + 0.38, y: q.y + 0.22 }], '#57575766');
        strokeLine(ctx, { x: p.x - 0.38, y: p.y + 0.4 }, { x: q.x - 0.71, y: q.y - 0.6 }, 0.55, '#f4f4f49c');
      }
      ctx.restore();
      const front = ring(hem, width, fullness, 20).filter((p) => D(p) >= D(hem) - 0.25).map(P);
      if (front.length > 1) {
        ctx.strokeStyle = outfit === 'gown' ? '#d2d2d2' : '#707070';
        ctx.lineWidth = outfit === 'militia' ? 1.3 : 0.8;
        ctx.beginPath();
        front.sort((a, b) => a.x - b.x).forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      }
      fillPoly(ctx, bodice, g, T.line);
      const collar = add(add(rig.chest, up, 0.65), fwd, 2.82);
      const viewFront = D(collar) > D(rig.chest) + 0.4;
      if (viewFront) {
        const end = P(add(collar, up, -3.0));
        for (const side of [-1, 1]) {
          const p = P(add(collar, SIDE, side * 2.07));
          strokeLine(ctx, p, end, 1.13, '#737373');
          strokeLine(ctx, { x: p.x - 0.37, y: p.y - 0.14 }, { x: end.x - 0.31, y: end.y }, 0.48, '#f9f9f9');
        }
      }
      if (outfit === 'militia') {
        const sign = viewFront ? 1 : -1;
        const coat = (height: number, side: number): P2 => P(add(add(lerp(waist, rig.chest, height), SIDE, side), fwd, sign * 3.0));
        for (const s of [-3.2, -1.6, 0, 1.6, 3.2]) {
          strokeLine(ctx, coat(0.82, s), coat(0.16, s * 0.91), 0.65, '#727272');
          strokeLine(ctx, coat(0.79, s + 0.49), coat(0.18, s * 0.91 + 0.49), 0.5, '#efefef');
        }
        strokeLine(ctx, coat(0.85, -3.85), coat(0.08, 3.05), 1.8, '#646464');
        strokeLine(ctx, coat(0.85, -4.08), coat(0.08, 2.82), 0.6, '#e8e8e8');
      }
    },
  });
  // A separate linen layer keeps the work apron cream when the wool is tinted for a trade.
  const apronFront = add(waist, fwd, 3.56);
  if (D(apronFront) > D(waist) + 0.58) {
    parts.push({
      layer: 'trim',
      only: 'apron',
      depth: D(apronFront) + 0.08,
      draw(ctx, mode) {
        const bottom = add(hemOf(GARMENTS.apron.drop - 0.95), fwd, 3.58);
        const top = add(apronFront, up, -0.55);
        const a = P(add(top, SIDE, -2.6));
        const b = P(add(top, SIDE, 2.6));
        const c = P(add(bottom, SIDE, 3.42));
        const d = P(add(bottom, SIDE, -3.42));
        const centre = P(bottom);
        setMode(ctx, mode);
        const linen = ctx.createLinearGradient(Math.min(a.x, b.x, c.x, d.x) - 0.1, 0, Math.max(a.x, b.x, c.x, d.x) + 0.1, 0);
        linen.addColorStop(0, '#efe0bd');
        linen.addColorStop(0.58, '#d4c19a');
        linen.addColorStop(1, '#a99172');
        fillPoly(ctx, [a, b, c, { x: centre.x, y: centre.y + 0.55 }, d], linen, '#78664d');
        for (const s of [-1.55, 1.43]) {
          strokeLine(ctx, P(add(top, SIDE, s * 0.75)), P(add(bottom, SIDE, s)), 0.55, '#ab9572');
        }
        strokeLine(ctx, { x: d.x, y: d.y - 0.88 }, { x: c.x, y: c.y - 0.88 }, 0.63, '#eee2c3');
      },
    });
  }
  // Belt: the front half of a band at the waist.
  parts.push({
    layer: 'gear',
    depth: D(lerp(rig.chest, rig.pelvis, 0.5)) + 0.02,
    draw(ctx, mode) {
      const front = ring(waist, 4.75, 3.05, 20).filter((p) => D(p) >= D(waist)).map(P);
      if (front.length < 2) return;
      setMode(ctx, mode);
      front.sort((a, b) => a.x - b.x);
      ctx.strokeStyle = mode === 'erase' ? '#000' : GEAR.belt;
      ctx.lineWidth = 1.55;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      front.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
      const buckle = add(waist, fwd, 3.23);
      if (D(buckle) > D(waist) + 1.2) {
        const p = P(buckle);
        ctx.fillStyle = mode === 'erase' ? '#000' : '#b3945e';
        ctx.fillRect(p.x - 0.82, p.y - 0.72, 1.64, 1.44);
        if (mode === 'paint') {
          ctx.fillStyle = GEAR.belt;
          ctx.fillRect(p.x - 0.38, p.y - 0.34, 0.76, 0.68);
        }
      }
    },
  });

  // ── Arms: sleeves (cloth) and hands (skin) ─────────────────────────────
  for (const [shoulder, elbow, hand] of [
    [rig.shoulderL, rig.elbowL, rig.handL],
    [rig.shoulderR, rig.elbowR, rig.handR],
  ] as const) {
    limb('cloth', shoulder, lerp(shoulder, elbow, 0.89), 3.7, '', { bias: 0.01 });
    limb('gear', elbow, lerp(elbow, hand, 0.83), 3.15, GEAR.linen, { bias: 0.02 });
    limb('gear', lerp(elbow, hand, 0.68), lerp(elbow, hand, 0.83), 3.36, '#8e775e', { bias: 0.04, cap: 'butt' });
    ball('skin', hand, 1.6, '', { bias: 0.03 });
  }

  // ── Neck and head (skin), eyes (gear) ──────────────────────────────────
  limb('skin', add(rig.chest, up, -0.5), rig.neck, 2.6, '', { bias: -0.05 });
  const hfwd = norm(cross(norm(sub(rig.head, rig.neck)), SIDE));
  const hup = norm(sub(rig.head, rig.neck));
  parts.push({
    layer: 'skin',
    depth: D(rig.head) + 0.04,
    draw(ctx, mode) {
      const head = P(rig.head);
      const chin = P(add(add(rig.head, hup, -2.85), hfwd, 1.23));
      setMode(ctx, mode);
      ctx.beginPath();
      ctx.moveTo(head.x + HEAD_R * 0.94, head.y - 0.35);
      ctx.ellipse(head.x, head.y - 0.35, HEAD_R * 0.94, HEAD_R * 0.96, 0, 0, Math.PI * 2);
      ctx.moveTo(chin.x + 2.32, chin.y - 0.76);
      ctx.ellipse(chin.x, chin.y - 0.76, 2.32, 1.85, 0, 0, Math.PI * 2);
      if (mode === 'erase') {
        ctx.fillStyle = '#000';
      } else {
        const g = ctx.createRadialGradient(head.x - 1.5, head.y - 1.95, 0, head.x, head.y + 0.2, 4.6);
        g.addColorStop(0, T.lit);
        g.addColorStop(0.54, '#ececec');
        g.addColorStop(1, T.shade);
        ctx.fillStyle = g;
      }
      ctx.fill();
      if (mode === 'erase') return;
      const nose = add(add(rig.head, hfwd, HEAD_R + 0.35), hup, -0.58);
      if (D(nose) > D(rig.head) + 0.5) {
        const p = P(nose);
        disc(ctx, p, 0.64, '#eeeeee');
        const mouth = P(add(nose, hup, -1.48));
        strokeLine(ctx, { x: mouth.x - 0.62, y: mouth.y }, { x: mouth.x + 0.49, y: mouth.y + 0.1 }, 0.46, '#929292');
      }
      for (const side of [-1, 1]) {
        const ear = add(add(rig.head, SIDE, side * 3.43), hup, -0.85);
        if (D(ear) > D(rig.head) + 0.36) disc(ctx, P(ear), 0.73, '#bcbcbc');
      }
    },
  });
  for (const side of [-1, 1]) {
    const eye = add(add(add(rig.head, hfwd, HEAD_R * 0.9), SIDE, side * 1.55), hup, 0.3);
    if (D(eye) > D(rig.head) + 0.4) {
      parts.push({
        layer: 'gear',
        depth: D(rig.head) + 0.06,
        draw(ctx, mode) {
          const p = P(eye);
          setMode(ctx, mode);
          disc(ctx, p, 0.48, mode === 'erase' ? '#000' : GEAR.eye);
        },
      });
    }
  }

  // ── Hair (grey, tinted): a cap of hair behind and above the face; long hair falls to the shoulders ──
  const hairC = add(add(rig.head, hfwd, -1.08), hup, 0.73);
  ball('hair', hairC, HEAD_R + 0.31, '', { bias: 0.035 });
  const tie = add(add(rig.head, hfwd, -2.6), hup, -2.26);
  limb('hair', hairC, tie, 5.2, '', { only: 'long', bias: -0.03 });
  limb('hair', tie, add(add(tie, hfwd, -0.78), hup, -5.3), 3.2, '', { only: 'long' });

  // ── Hats (grey, tinted), one part per kind so each sorts against the face and hair its own way ──
  const radial = (ctx: CanvasRenderingContext2D, c: P2, r: number): CanvasGradient => {
    const g = ctx.createRadialGradient(c.x - r * 0.4, c.y - r * 0.45, r * 0.1, c.x, c.y, r * 1.05);
    g.addColorStop(0, T.lit);
    g.addColorStop(1, T.shade);
    return g;
  };
  const above = Math.max(D(rig.head), D(hairC));
  parts.push({
    layer: 'hat',
    only: 'brim',
    depth: above + 0.06,
    draw(ctx, mode) {
      if (mode === 'erase') return;
      setMode(ctx, 'paint');
      const brimC = add(rig.head, hup, 2.9);
      const brim = Array.from({ length: 20 }, (_, k) => {
        const a = (k / 20) * Math.PI * 2;
        return P(add(add(brimC, SIDE, Math.cos(a) * 6.18), cross(hup, SIDE), Math.sin(a) * 5.9));
      });
      fillPoly(ctx, brim, T.base, T.line);
      const crown = P(add(rig.head, hup, 3.9));
      ctx.beginPath();
      ctx.ellipse(crown.x, crown.y, 3.2, 2.63, 0, 0, Math.PI * 2);
      ctx.fillStyle = radial(ctx, crown, 3.6);
      ctx.fill();
      ctx.strokeStyle = T.line;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    },
  });
  // A hood sits further back than the hair: behind the face, over the back of the head.
  const hoodC = add(add(rig.head, hfwd, -1.5), hup, 0.5);
  parts.push({
    layer: 'hat',
    only: 'hood',
    depth: D(hoodC) + 0.035,
    draw(ctx, mode) {
      if (mode === 'erase') return;
      setMode(ctx, 'paint');
      const c = P(hoodC);
      disc(ctx, c, HEAD_R + 1.2, radial(ctx, c, HEAD_R + 1.2), T.line);
    },
  });
  parts.push({
    layer: 'hat',
    only: 'cap',
    depth: above + 0.06,
    draw(ctx, mode) {
      if (mode === 'erase') return;
      setMode(ctx, 'paint');
      const c = P(add(add(rig.head, hup, 1.7), hfwd, -0.3));
      ctx.save();
      ctx.beginPath();
      ctx.rect(c.x - 8, c.y - 8, 16, 8.6);
      ctx.clip();
      disc(ctx, c, HEAD_R + 0.4, radial(ctx, c, HEAD_R + 0.4), T.line);
      ctx.restore();
    },
  });
  // The hood falls over the shoulders.
  parts.push({
    layer: 'hat',
    only: 'hood',
    depth: D(add(rig.neck, hfwd, -1.5)) - 0.1,
    draw(ctx, mode) {
      if (mode === 'erase') return;
      setMode(ctx, 'paint');
      const a = P(add(rig.head, hfwd, -1.8));
      const b = P(add(add(rig.neck, hfwd, -1.4), hup, -2.2));
      ctx.lineCap = 'round';
      strokeLine(ctx, a, b, 9.2, T.line);
      strokeLine(ctx, a, b, 8.2, T.shade);
    },
  });

  // ── Tools (gear) ───────────────────────────────────────────────────────
  if (rig.tool) {
    const { kind, from, to } = rig.tool;
    const d = norm(sub(to, from));
    const b = norm(cross(d, SIDE));
    if (kind === 'axe' || kind === 'pick' || kind === 'hoe' || kind === 'hammer') {
      limb('gear', from, to, 1.35, GEAR.wood, { bias: 0.08 });
      parts.push({
        layer: 'gear',
        depth: D(to) + 0.09,
        draw(ctx, mode) {
          setMode(ctx, mode);
          const col = mode === 'erase' ? '#000' : kind === 'hammer' ? GEAR.iron : GEAR.metal;
          if (kind === 'axe') {
            fillPoly(ctx, [P(add(to, d, -2.2)), P(add(to, d, 0.6)), P(add(add(to, d, 1.6), b, 3.4)), P(add(add(to, d, -3.2), b, 3.4))], col, mode === 'paint' ? '#3c4044' : undefined);
            if (mode === 'paint') strokeLine(ctx, P(add(add(to, d, 1.5), b, 3.3)), P(add(add(to, d, -3.1), b, 3.3)), 0.8, GEAR.metalLight);
          } else if (kind === 'pick') {
            ctx.lineCap = 'round';
            strokeLine(ctx, P(add(add(to, b, 4.2), d, -1.2)), P(add(to, b, 0)), 1.6, col);
            strokeLine(ctx, P(add(to, b, 0)), P(add(add(to, b, -4.2), d, -1.2)), 1.6, col);
          } else if (kind === 'hoe') {
            ctx.lineCap = 'butt';
            strokeLine(ctx, P(to), P(add(add(to, b, 2.8), d, -0.6)), 2, col);
          } else {
            ctx.lineCap = 'butt';
            strokeLine(ctx, P(add(to, b, 1.9)), P(add(to, b, -1.9)), 2.4, col);
          }
        },
      });
    } else if (kind === 'spear') {
      limb('gear', from, to, 1.1, GEAR.wood, { bias: 0.08 });
      parts.push({
        layer: 'gear',
        depth: D(to) + 0.09,
        draw(ctx, mode) {
          setMode(ctx, mode);
          const col = mode === 'erase' ? '#000' : GEAR.metal;
          // A leaf-shaped iron head.
          fillPoly(ctx, [P(add(to, d, 4.2)), P(add(add(to, d, 0.4), b, 1.4)), P(add(to, d, -1)), P(add(add(to, d, 0.4), b, -1.4))], col, mode === 'paint' ? '#3c4044' : undefined);
        },
      });
    } else if (kind === 'bow' || kind === 'crossbow') {
      const crossbow = kind === 'crossbow';
      const spread = crossbow ? SIDE : { s: 0, f: 0, z: 1 };
      const middle = add(to, d, 1.2);
      const top = add(add(middle, spread, 7), d, -3.2);
      const bottom = add(add(middle, spread, -7), d, -3.2);
      if (crossbow) limb('gear', from, add(to, d, 4), 2.2, GEAR.wood, { bias: 0.08 });
      parts.push({
        layer: 'gear',
        depth: D(to) + 0.1,
        draw(ctx, mode) {
          setMode(ctx, mode);
          const string = mode === 'erase' ? '#000' : '#e0caa7';
          strokeLine(ctx, P(top), P(from), 0.61, string);
          strokeLine(ctx, P(from), P(bottom), 0.61, string);
          const bow = mode === 'erase' ? '#000' : '#a87642';
          ctx.beginPath();
          const a = P(top), b = P(middle), c = P(bottom);
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
          ctx.lineWidth = 1.55;
          ctx.strokeStyle = bow;
          ctx.stroke();
          if (mode === 'paint') {
            ctx.strokeStyle = '#dfb981';
            ctx.lineWidth = 0.46;
            ctx.stroke();
          }
        },
      });
    } else if (kind === 'book') {
      parts.push({
        layer: 'gear',
        depth: D(from) + 0.1,
        draw(ctx, mode) {
          setMode(ctx, mode);
          const corner = (ds: number, df: number, dz: number): P2 => P(add(from, { s: ds, f: df, z: dz }));
          const pts = [corner(-3.2, -1.2, 1.4), corner(3.2, -1.2, 1.4), corner(3.2, 1.4, -0.4), corner(-3.2, 1.4, -0.4)];
          if (mode === 'erase') {
            fillPoly(ctx, pts, '#000');
            return;
          }
          fillPoly(ctx, pts, '#5a3020', '#2a1810');
          const inner = [corner(-2.8, -0.9, 1.6), corner(2.8, -0.9, 1.6), corner(2.8, 1.1, -0.1), corner(-2.8, 1.1, -0.1)];
          fillPoly(ctx, inner, '#eadfc4');
          strokeLine(ctx, corner(0, -0.9, 1.7), corner(0, 1.1, 0), 0.6, '#8a7a5a');
        },
      });
    } else if (kind === 'bowl') {
      parts.push({
        layer: 'gear',
        depth: D(from) + 0.1,
        draw(ctx, mode) {
          setMode(ctx, mode);
          const c = P(from);
          ctx.beginPath();
          ctx.ellipse(c.x, c.y, 2.6, 1.6, 0, 0, Math.PI);
          ctx.closePath();
          ctx.fillStyle = mode === 'erase' ? '#000' : '#7a4a26';
          ctx.fill();
          if (mode === 'paint') {
            ctx.beginPath();
            ctx.ellipse(c.x, c.y, 2.6, 1.1, 0, 0, Math.PI * 2);
            ctx.fillStyle = '#c89a50';
            ctx.fill();
          }
        },
      });
    } else if (kind === 'basket') {
      parts.push({
        layer: 'gear',
        depth: D(from) + 0.1,
        draw(ctx, mode) {
          setMode(ctx, mode);
          const bottom = Array.from({ length: 12 }, (_, k) => P(add(from, { s: Math.cos((k / 12) * Math.PI * 2) * 2.6, f: Math.sin((k / 12) * Math.PI * 2) * 2.6, z: 0 })));
          const top = Array.from({ length: 12 }, (_, k) => P(add(from, { s: Math.cos((k / 12) * Math.PI * 2) * 3.4, f: Math.sin((k / 12) * Math.PI * 2) * 3.4, z: 4.5 })));
          const shape = hull([...bottom, ...top]);
          if (mode === 'erase') {
            fillPoly(ctx, shape, '#000');
            return;
          }
          fillPoly(ctx, shape, '#a07a40', '#5a4020');
          fillPoly(ctx, top, '#6a8a3a', '#5a4020'); // gathered greens
          for (let k = 1; k < 4; k++) {
            const y = P(add(from, { s: 0, f: 3, z: k * 1.1 })).y;
            strokeLine(ctx, { x: Math.min(...top.map((p) => p.x)) + 0.6, y }, { x: Math.max(...top.map((p) => p.x)) - 0.6, y }, 0.5, '#7a5a2a');
          }
        },
      });
    }
  }

  // ── Cargo on the shoulder (its own sheet per good) ─────────────────────
  if (rig.cargo) {
    const { from, to, width } = rig.cargo;
    parts.push({
      layer: 'cargo',
      depth: D(lerp(from, to, 0.5)),
      draw(ctx, mode, variant) {
        setMode(ctx, mode);
        const a = P(from);
        const bb = P(to);
        ctx.lineCap = 'round';
        if (mode === 'erase') {
          strokeLine(ctx, a, bb, width, '#000');
          return;
        }
        paintCargo(ctx, variant as CargoGood, from, to, width, P, strokeLine);
      },
    });
  }

  return parts.sort((a, b) => a.depth - b.depth);
}

/** A good's load, always within the same shoulder bundle silhouette (body sheets erase that silhouette). */
function paintCargo(ctx: CanvasRenderingContext2D, good: CargoGood, from: V3, to: V3, width: number, P: (p: V3) => P2, line: (ctx: CanvasRenderingContext2D, a: P2, b: P2, w: number, c: string) => void): void {
  const a = P(from);
  const b = P(to);
  const strands = (colour: string, end: string, n: number, w: number): void => {
    const offs = n === 3 ? [-1, 0, 1] : [-1.5, -0.75, 0, 0.75, 1.5];
    line(ctx, a, b, width + 1, shade(colour, 0.5));
    for (const o of offs) {
      const dz = o * (width / 2 - w / 2) * 0.9;
      const ds = (n === 3 ? (o === 0 ? 0.7 : -0.4) : (o % 1 === 0 ? 0.4 : -0.3)) * 0.8;
      const pa = P({ s: from.s + ds, f: from.f, z: from.z + dz });
      const pb = P({ s: to.s + ds, f: to.f, z: to.z + dz });
      line(ctx, pa, pb, w, colour);
      line(ctx, { x: pa.x - 0.4, y: pa.y - 0.5 }, { x: pb.x - 0.4, y: pb.y - 0.5 }, w * 0.35, shade(colour, 1.25));
      ctx.beginPath();
      const near = pa.y > pb.y ? pa : pb;
      ctx.arc(near.x, near.y, w / 2, 0, Math.PI * 2);
      ctx.fillStyle = end;
      ctx.fill();
    }
  };
  switch (good) {
    case 'remains':
      strands('#833b46', '#be716c', 3, width * 0.50);
      break;
    case 'wood':
      strands('#8a5a2a', '#d0a066', 3, width * 0.5);
      break;
    case 'firewood':
      strands('#9a6a34', '#c89a5a', 5, width * 0.34);
      break;
    case 'stone':
      strands('#a8a49c', '#c8c4bc', 3, width * 0.52);
      break;
    case 'tools':
      line(ctx, a, b, width + 1, '#3a2e24');
      line(ctx, a, b, width, '#7a6a5a');
      line(ctx, a, b, width * 0.3, '#9a8a7a');
      ctx.beginPath();
      ctx.arc((a.y > b.y ? a : b).x, (a.y > b.y ? a : b).y, width * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = GEAR.metal;
      ctx.fill();
      break;
    default: {
      // Food: a full sack, tied, with greens at the mouth.
      line(ctx, a, b, width + 1, '#6a5030');
      line(ctx, a, b, width, '#c9a46a');
      line(ctx, { x: a.x - 0.6, y: a.y - 0.8 }, { x: b.x - 0.6, y: b.y - 0.8 }, width * 0.35, '#e0c48c');
      const mouth = a.y < b.y ? a : b;
      ctx.beginPath();
      ctx.arc(mouth.x, mouth.y - 0.6, width * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = '#5f8a3a';
      ctx.fill();
    }
  }
}

export interface FigureSheet {
  readonly canvas: HTMLCanvasElement;
  /** Frame name → [x, y] in canvas pixels. */
  readonly frames: ReadonlyMap<string, readonly [number, number]>;
  readonly frameW: number;
  readonly frameH: number;
}

/** Shared gear, skin, hair, hats and loads, plus garment cuts and the linen apron. */
export const FIGURE_SHEETS: ReadonlyArray<{ readonly id: string; readonly layer: FigureLayer | 'cargo'; readonly variant: string }> = [
  { id: 'gear', layer: 'gear', variant: '' },
  { id: 'skin', layer: 'skin', variant: '' },
  ...CITIZEN_OUTFITS.map((outfit) => ({ id: outfitSheet(outfit), layer: 'cloth' as const, variant: outfit })),
  { id: 'trim-apron', layer: 'trim', variant: 'apron' },
  { id: 'hair-short', layer: 'hair', variant: 'short' },
  { id: 'hair-long', layer: 'hair', variant: 'long' },
  ...(['brim', 'hood', 'cap'] as const).map((k) => ({ id: `hat-${k}`, layer: 'hat' as const, variant: k })),
  ...CARGO_GOODS.map((g) => ({ id: `cargo-${g}`, layer: 'cargo' as const, variant: g })),
];

/** Paints one sheet (every painted facing × every pose frame; cargo sheets only the carry frames). */
export function paintFigureSheet(id: string): FigureSheet {
  const spec = FIGURE_SHEETS.find((s) => s.id === id);
  if (!spec) throw new Error(`Unknown figure sheet ${id}`);
  const frameList = spec.layer === 'cargo' ? CARGO_FRAMES : FIGURE_FRAMES;
  const fw = Math.ceil(FIG_W * FIG_RES);
  const fh = Math.ceil(FIG_H * FIG_RES);
  const total = frameList.length * PAINTED_FACINGS;
  const cols = Math.min(COLUMNS, total);
  const canvas = document.createElement('canvas');
  canvas.width = cols * fw;
  canvas.height = Math.ceil(total / cols) * fh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const frames = new Map<string, readonly [number, number]>();
  const order = LAYER_ORDER[spec.layer];
  const gown = spec.layer === 'cloth' && spec.variant === 'gown';
  let n = 0;
  for (let facing = 0; facing < PAINTED_FACINGS; facing++) {
    for (const [pose, f] of frameList) {
      const x = (n % cols) * fw;
      const y = Math.floor(n / cols) * fh;
      n++;
      frames.set(figureFrameName(facing, pose, f), [x, y]);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, fw, fh);
      ctx.clip();
      ctx.translate(x, y);
      ctx.scale(FIG_RES, FIG_RES);
      for (const part of partsOf(rigFor(pose, f, isoPoseFrames(pose)), facing)) {
        if (part.layer === spec.layer) {
          if (part.only && part.only !== spec.variant) continue;
          part.draw(ctx, 'paint', spec.variant);
        } else if (LAYER_ORDER[part.layer] < order && !part.only && !(gown && part.underGown)) {
          part.draw(ctx, 'erase', spec.variant);
        }
      }
      ctx.restore();
    }
  }
  return { canvas, frames, frameW: fw, frameH: fh };
}
