/**
 * Isometric citizen sprites (graphics Phase 06): original procedural art.
 *
 * Each frame is a posed rig (`rig.ts`) seen from one of five painted facings
 * (the other three are mirrors). A figure is split into layers that are
 * composited in this order: gear (trousers, shoes, belt, tools, eyes, bedding
 * and shadow, painted in colour), then skin, cloth, cargo, hair and hat.
 * Skin, cloth, hair and hat are painted in grey and tinted per citizen, so a
 * few sheets dress any number of people.
 *
 * Each layer's sheet is erased wherever a part of a *lower* layer stands in
 * front of it. Stacking the layers therefore gives correct occlusion (an arm
 * in front of the body, the body in front of the far arm), and leaving out
 * an upper layer (no hat, or hair skipped at a distance) leaves no hole.
 */
import { POSE_ANIMATION, POSES, type Pose } from '../../visual/rules';
import { shade } from './kit';
import { CARGO_GOODS, HEAD_R, PAINTED_FACINGS, projectPoint, rigFor, type CargoGood, type FigureLayer, type Rig, type V3 } from './rig';

/** Paint resolution: frames are painted at 1.5× and drawn at 1 / 1.5. */
export const FIG_RES = 1.5;
/** Frame size in world px; the feet stand at (FIG_OX, FIG_OY). */
export const FIG_W = 70;
export const FIG_H = 62;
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

const LAYER_ORDER: Readonly<Record<FigureLayer | 'cargo', number>> = { gear: 0, skin: 1, cloth: 2, cargo: 3, hair: 4, hat: 5 };

/** Grey tones for tinted layers (the tint is the lit colour). */
const T = { lit: '#ffffff', base: '#dcdcdc', shade: '#a8a8a8', deep: '#808080', line: '#5a5a5a' };
const GEAR = { trousers: '#4a3a2a', shoes: '#2a1d12', belt: '#5a3a22', wood: '#8a5a2a', metal: '#9aa0a6', metalLight: '#d8dde2', iron: '#5c6064', eye: '#22160e', line: '#22160e' };

type Mode = 'paint' | 'erase';

interface Part {
  readonly layer: FigureLayer | 'cargo';
  /** Only in sheets of this variant (e.g. long hair). */
  readonly only?: string;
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
  const limb = (layer: FigureLayer, a: V3, b: V3, w: number, colour: string, opts: { only?: string; bias?: number; cap?: CanvasLineCap } = {}): void => {
    const tinted = layer !== 'gear';
    parts.push({
      layer,
      ...(opts.only ? { only: opts.only } : {}),
      depth: D(lerp(a, b, 0.5)) + (opts.bias ?? 0),
      draw(ctx, mode) {
        const pa = P(a);
        const pb = P(b);
        ctx.lineCap = opts.cap ?? 'round';
        setMode(ctx, mode);
        if (mode === 'erase') {
          strokeLine(ctx, pa, pb, w, '#000');
          return;
        }
        strokeLine(ctx, pa, pb, w + 1.1, tinted ? T.line : shade(colour, 0.55));
        strokeLine(ctx, pa, pb, w, tinted ? T.base : colour);
        if (w >= 2.2) {
          const o = w * 0.2;
          strokeLine(ctx, { x: pa.x - o, y: pa.y - o * 0.6 }, { x: pb.x - o, y: pb.y - o * 0.6 }, w * 0.38, tinted ? T.lit : shade(colour, 1.22));
        }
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
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(c.x + 1.5, c.y + 0.4, rig.lying ? 15 : 7.5, rig.lying ? 7 : 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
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
    limb('gear', hip, knee, 4.3, GEAR.trousers);
    limb('gear', knee, foot, 3.8, shade(GEAR.trousers, 0.9));
    const toe = rig.lying ? add(foot, { s: 0, f: 0, z: 2.4 }) : add(foot, { s: 0, f: 2.6, z: -0.3 });
    limb('gear', foot, toe, 2.8, GEAR.shoes, { bias: 0.05 });
  }

  // ── Torso (cloth): a tunic from the shoulders to a flared hem ──────────
  const ring = (centre: V3, rs: number, rf: number, n = 10): V3[] =>
    Array.from({ length: n }, (_, k) => {
      const a = (k / n) * Math.PI * 2;
      return add(add(centre, SIDE, Math.cos(a) * rs), fwd, Math.sin(a) * rf);
    });
  const hem = add(rig.pelvis, up, -7.2);
  const torsoPts = [...ring(add(rig.chest, up, 0.4), 5.4, 2.9), ...ring(add(rig.pelvis, up, 1.2), 4.6, 2.9), ...ring(hem, 5.9, 3.8)];
  parts.push({
    layer: 'cloth',
    depth: D(lerp(rig.chest, rig.pelvis, 0.5)),
    draw(ctx, mode) {
      const pts = hull(torsoPts.map(P));
      setMode(ctx, mode);
      if (mode === 'erase') {
        fillPoly(ctx, pts, '#000');
        return;
      }
      const xs = pts.map((p) => p.x);
      const g = ctx.createLinearGradient(Math.min(...xs), 0, Math.max(...xs), 0);
      g.addColorStop(0, T.lit);
      g.addColorStop(0.45, T.base);
      g.addColorStop(1, T.shade);
      fillPoly(ctx, pts, g, T.line);
      // The hem's lower edge, darker.
      const front = ring(hem, 5.9, 3.8, 16).filter((p) => D(p) >= D(hem) - 0.5).map(P);
      if (front.length > 1) {
        ctx.strokeStyle = T.deep;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        front.sort((a, b) => a.x - b.x).forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.stroke();
      }
    },
  });
  // Belt: the front half of a band at the waist.
  const waist = add(rig.pelvis, up, 1.4);
  parts.push({
    layer: 'gear',
    depth: D(lerp(rig.chest, rig.pelvis, 0.5)) + 0.02,
    draw(ctx, mode) {
      const front = ring(waist, 4.75, 3.05, 20).filter((p) => D(p) >= D(waist)).map(P);
      if (front.length < 2) return;
      setMode(ctx, mode);
      front.sort((a, b) => a.x - b.x);
      ctx.strokeStyle = mode === 'erase' ? '#000' : GEAR.belt;
      ctx.lineWidth = 1.3;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      front.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    },
  });

  // ── Arms: sleeves (cloth) and hands (skin) ─────────────────────────────
  for (const [shoulder, elbow, hand] of [
    [rig.shoulderL, rig.elbowL, rig.handL],
    [rig.shoulderR, rig.elbowR, rig.handR],
  ] as const) {
    limb('cloth', shoulder, elbow, 3.6, '', { bias: 0.01 });
    limb('cloth', elbow, lerp(elbow, hand, 0.8), 3.1, '', { bias: 0.02 });
    ball('skin', hand, 1.6, '', { bias: 0.03 });
  }

  // ── Neck and head (skin), eyes (gear) ──────────────────────────────────
  limb('skin', add(rig.chest, up, -0.5), rig.neck, 2.6, '', { bias: -0.05 });
  ball('skin', rig.head, HEAD_R, '', { bias: 0.04 });
  const hfwd = norm(cross(norm(sub(rig.head, rig.neck)), SIDE));
  const hup = norm(sub(rig.head, rig.neck));
  for (const side of [-1, 1]) {
    const eye = add(add(add(rig.head, hfwd, HEAD_R * 0.9), SIDE, side * 1.55), hup, 0.3);
    if (D(eye) > D(rig.head) + 0.4) {
      parts.push({
        layer: 'gear',
        depth: D(rig.head) + 0.06,
        draw(ctx, mode) {
          const p = P(eye);
          setMode(ctx, mode);
          disc(ctx, p, 0.6, mode === 'erase' ? '#000' : GEAR.eye);
        },
      });
    }
  }

  // ── Hair (grey, tinted): a cap of hair behind and above the face; long hair falls to the shoulders ──
  const hairC = add(add(rig.head, hfwd, -1.25), hup, 0.85);
  ball('hair', hairC, HEAD_R + 0.45, '', { bias: 0.035 });
  limb('hair', add(rig.head, hfwd, -2.1), add(add(rig.head, hfwd, -2.5), hup, -7.8), 6.6, '', { only: 'long', bias: -0.02 });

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
      const brimC = add(rig.head, hup, 3.1);
      const brim = Array.from({ length: 20 }, (_, k) => {
        const a = (k / 20) * Math.PI * 2;
        return P(add(add(brimC, SIDE, Math.cos(a) * 6.8), cross(hup, SIDE), Math.sin(a) * 6.8));
      });
      fillPoly(ctx, brim, T.base, T.line);
      const crown = P(add(rig.head, hup, 3.9));
      ctx.beginPath();
      ctx.ellipse(crown.x, crown.y, 3.5, 2.9, 0, 0, Math.PI * 2);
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
          const string = mode === 'erase' ? '#000' : '#c9b99a';
          strokeLine(ctx, P(top), P(from), 0.55, string);
          strokeLine(ctx, P(from), P(bottom), 0.55, string);
          const bow = mode === 'erase' ? '#000' : '#a87642';
          ctx.beginPath();
          const a = P(top), b = P(middle), c = P(bottom);
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = bow;
          ctx.stroke();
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

/** The sheets: gear, skin, cloth, hair-short, hair-long, hat-<kind>, cargo-<good>. */
export const FIGURE_SHEETS: ReadonlyArray<{ readonly id: string; readonly layer: FigureLayer | 'cargo'; readonly variant: string }> = [
  { id: 'gear', layer: 'gear', variant: '' },
  { id: 'skin', layer: 'skin', variant: '' },
  { id: 'cloth', layer: 'cloth', variant: '' },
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
        } else if (LAYER_ORDER[part.layer] < order && !part.only) {
          part.draw(ctx, 'erase', spec.variant);
        }
      }
      ctx.restore();
    }
  }
  return { canvas, frames, frameW: fw, frameH: fh };
}
