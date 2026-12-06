/**
 * Original dimetric medieval buildings (graphics Phase 04), composed from
 * the kit: stone plinths, timber-framed wattle and daub or stone walls,
 * thatch, clay tile or slate roofs, chimneys, doors, shutters, yards.
 *
 * Each composer paints one building for a footprint, architectural tier,
 * variant and construction stage, and records the solid volumes it built
 * so a separate ground shadow can be cast from them.
 */
import { BuildingType } from '../../../engine';
import { NEIGHBOURS_4 } from '../../../engine/world/grid';
import type { ArchitectureTier, CropStage } from '../../visual/rules';
import { backToFront, type ModelBounds } from './partOrder';
import {
  RES,
  door,
  face,
  line,
  makeAt,
  planks,
  plaster,
  poly,
  rng,
  roofing,
  shade,
  snowCover,
  stone,
  timberFrame,
  triFace,
  window_,
  type At,
  type Ctx,
  type Materials,
  type Pt,
} from './kit';

export type Stage = 'frame' | 'walls' | 'roof' | 'complete';

/** A solid box (tile space, height in world px) that casts a shadow. */
export interface Volume {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly h: number;
}

export interface Painter {
  readonly ctx: Ctx;
  readonly at: At;
  readonly r: () => number;
  readonly mats: Materials;
  readonly stage: Stage;
  readonly tier: ArchitectureTier;
  /** Winter: snow lies on the roofs. */
  readonly snow: boolean;
  /** The level addition (Age II and IV): an oven by a house, an inner pen in a ranch. */
  readonly extra?: boolean;
  readonly volumes: Volume[];
  /** Where windows and chimney tops were painted (canvas pixels), for night glow and smoke. */
  readonly lights?: LightAnchors;
  readonly orientation?: {
    readonly rotation: 1 | 2 | 3;
    readonly point: (x: number, y: number) => Pt;
    readonly groundAt: At;
  };
}

export interface LightAnchors {
  readonly windows: Pt[];
  readonly chimneys: Pt[];
  readonly braziers?: Pt[];
}

const TIER_MATERIALS: readonly Materials[] = [
  { wall: '#d9c7a0', timber: '#4a3020', roof: 'thatch', roofColour: '#c49a4c', stone: '#8f8a80' },
  { wall: '#ece4cc', timber: '#3e2a1c', roof: 'tile', roofColour: '#a8503a', stone: '#9a948a' },
  { wall: '#e8e2d4', timber: '#3a2a20', roof: 'slate', roofColour: '#5a6472', stone: '#a39d92' },
];

export function materialsFor(tier: ArchitectureTier): Materials {
  return TIER_MATERIALS[tier] ?? (TIER_MATERIALS[0] as Materials);
}

const LIT_SW = 1;
const LIT_SE = 0.72;

function turnedBounds(point: (x: number, y: number) => Pt, x0: number, y0: number, x1: number, y1: number) {
  const a = point(x0, y0);
  const b = point(x1, y1);
  return { x0: Math.min(a.x, b.x), y0: Math.min(a.y, b.y), x1: Math.max(a.x, b.x), y1: Math.max(a.y, b.y) };
}

interface ModelPart {
  readonly bounds: ModelBounds;
  readonly draw: () => void;
}

function part(x0: number, y0: number, x1: number, y1: number, draw: () => void): ModelPart {
  return { bounds: { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) }, draw };
}

function housePart(p: Painter, spec: HouseSpec, draw = () => house(p, spec)): ModelPart {
  return { bounds: spec, draw };
}

function paintParts(p: Painter, parts: readonly ModelPart[]): void {
  const point = p.orientation?.point;
  for (const piece of backToFront(parts, ({ bounds: b }) => point ? turnedBounds(point, b.x0, b.y0, b.x1, b.y1) : b)) piece.draw();
}

function barrelPart(p: Painter, x: number, y: number, h?: number): ModelPart {
  return part(x - 0.07, y - 0.07, x + 0.07, y + 0.07, () => barrel(p, x, y, h));
}

function logPart(p: Painter, x0: number, x1: number, y: number, rows: number): ModelPart {
  return part(x0 - 0.04, y - rows * 0.045, x1 + 0.04, y + rows * 0.045, () => logPile(p, x0, x1, y, rows));
}

function visibleSide(p: Painter, side: 'sw' | 'se'): 'sw' | 'se' | null {
  const rotation = p.orientation?.rotation ?? 0;
  if (!rotation) return side;
  if (rotation === 1 && side === 'se') return 'sw';
  if (rotation === 3 && side === 'sw') return 'se';
  return null;
}

/** A small solid block: two visible walls and a top. */
export function block(p: Painter, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, colour: string, kind: 'stone' | 'planks' | 'plain' = 'plain'): void {
  if (z0 === 0) p.volumes.push({ x0, y0, x1, y1, h: z1 });
  const { ctx, r, orientation } = p;
  const at = orientation?.groundAt ?? p.at;
  if (orientation) ({ x0, y0, x1, y1 } = turnedBounds(orientation.point, x0, y0, x1, y1));
  const paint = (lit: number) => (w: number, h: number) => {
    if (kind === 'stone') stone(ctx, w, h, r, colour, lit);
    else if (kind === 'planks') planks(ctx, w, h, r, colour, lit);
    else {
      ctx.fillStyle = shade(colour, lit);
      ctx.fillRect(0, 0, w, h);
    }
  };
  face(ctx, at(x0, y1, z0), at(x1, y1, z0), at(x0, y1, z1), paint(LIT_SW));
  face(ctx, at(x1, y1, z0), at(x1, y0, z0), at(x1, y1, z1), paint(LIT_SE));
  poly(ctx, [at(x0, y0, z1), at(x1, y0, z1), at(x1, y1, z1), at(x0, y1, z1)], shade(colour, 1.12), 'rgba(0,0,0,0.25)', 0.6);
}

/** A barrel standing at (x, y). */
export function barrel(p: Painter, x: number, y: number, h = 10): void {
  const { ctx, at } = p;
  const b = at(x, y, 0);
  const rx = 4.5 * RES;
  const ry = 2.4 * RES;
  ctx.fillStyle = '#6a4424';
  ctx.fillRect(b.x - rx, b.y - h * RES, rx * 2, h * RES);
  ctx.beginPath();
  ctx.ellipse(b.x, b.y, rx, ry, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#8a5c30';
  ctx.beginPath();
  ctx.ellipse(b.x, b.y - h * RES, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3a2a1c';
  ctx.lineWidth = 0.9 * RES;
  for (const f of [0.25, 0.75]) {
    ctx.beginPath();
    ctx.ellipse(b.x, b.y - h * RES * f, rx, ry, 0, 0, Math.PI);
    ctx.stroke();
  }
}

/** A stack of logs lying along x. */
export function logPile(p: Painter, x0: number, x1: number, y: number, rows = 3): void {
  const { ctx, at, r } = p;
  const rad = 3.2 * RES;
  const turn = p.orientation?.rotation ?? 0;
  for (let row = 0; row < rows; row++) {
    for (let k = 0; k < rows - row; k++) {
      const off = (k - (rows - row - 1) / 2) * 0.09 * (turn === 1 || turn === 2 ? -1 : 1);
      const a = at(x0, y + off, (row * 5.5 + 3) * 1);
      const b = at(x1, y + off, (row * 5.5 + 3) * 1);
      const cut = turn >= 2 ? a : b;
      ctx.strokeStyle = shade('#7a5230', 0.85 + r() * 0.3);
      ctx.lineWidth = rad * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.fillStyle = '#c8a06a';
      ctx.beginPath();
      ctx.ellipse(cut.x, cut.y, rad * 0.8, rad * 0.9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a6438';
      ctx.lineWidth = 0.6 * RES;
      ctx.beginPath();
      ctx.ellipse(cut.x, cut.y, rad * 0.4, rad * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

export interface HouseSpec {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly wall: number;
  readonly roof: number;
  readonly ridge: 'x' | 'y' | 'hip';
  readonly door?: 'sw' | 'se' | null;
  readonly doorAt?: number;
  readonly windows?: number;
  readonly chimney?: number | null;
  readonly plinth?: number;
  readonly walls?: 'daub' | 'stone' | 'planks';
  readonly overhang?: number;
  readonly arched?: boolean;
}

/** A building body: plinth, walls, gable, roof, chimney, door and windows, in construction stage order. */
export function house(p: Painter, s: HouseSpec): void {
  p.volumes.push({ x0: s.x0, y0: s.y0, x1: s.x1, y1: s.y1, h: p.stage === 'frame' ? s.wall * 0.3 : s.wall + s.roof * 0.6 });
  const orientation = p.orientation;
  if (!orientation) {
    drawHouse(p, s);
    return;
  }
  const { point, rotation, groundAt } = orientation;
  const bounds = turnedBounds(point, s.x0, s.y0, s.x1, s.y1);
  const ridge = rotation % 2 === 1 && s.ridge !== 'hip' ? (s.ridge === 'x' ? 'y' : 'x') : s.ridge;
  const facade = s.door === undefined ? 'sw' : s.door;
  const door = facade === null ? null : visibleSide(p, facade);
  const chimney = s.chimney == null ? undefined : point(
    s.x0 + (s.x1 - s.x0) * s.chimney,
    s.ridge === 'y' ? s.y0 + (s.y1 - s.y0) * 0.3 : (s.y0 + s.y1) / 2 - 0.08,
  );
  const { orientation: _local, ...worldPainter } = p;
  drawHouse({ ...worldPainter, at: groundAt }, { ...s, ...bounds, ridge, door }, chimney);
}

function drawHouse(p: Painter, s: HouseSpec, chimney?: Pt): void {
  const { ctx, at, r, mats, stage } = p;
  const { x0, y0, x1, y1, wall, roof } = s;
  const plinthH = s.plinth ?? (p.tier >= 1 ? 7 : 4);
  const o = s.overhang ?? 0.13;
  const xm = (x0 + x1) / 2;
  const ym = (y0 + y1) / 2;
  const wallKind = s.walls ?? (p.tier === 2 ? 'stone' : 'daub');
  const framed = stage === 'frame';

  // Stone plinth.
  face(ctx, at(x0, y1, 0), at(x1, y1, 0), at(x0, y1, plinthH), (w, h) => stone(ctx, w, h, r, mats.stone, LIT_SW));
  face(ctx, at(x1, y1, 0), at(x1, y0, 0), at(x1, y1, plinthH), (w, h) => stone(ctx, w, h, r, mats.stone, LIT_SE));
  if (framed) poly(ctx, [at(x0, y0, plinthH), at(x1, y0, plinthH), at(x1, y1, plinthH), at(x0, y1, plinthH)], shade(mats.stone, 0.9));

  // Walls (the frame alone while it goes up).
  const wallFace = (lit: number, len: number, along: 'sw' | 'se') => (w: number, h: number) => {
    if (!framed) {
      if (wallKind === 'stone') stone(ctx, w, h, r, mats.stone, lit);
      else if (wallKind === 'planks') planks(ctx, w, h, r, '#8a6038', lit);
      else plaster(ctx, w, h, r, mats.wall, lit);
    }
    if (wallKind !== 'stone' || framed) timberFrame(ctx, w, h, mats.timber, lit, !framed);
    if (framed) return;
    // Shadow under the eaves.
    const g = ctx.createLinearGradient(0, h, 0, h - 8 * RES);
    g.addColorStop(0, 'rgba(0,0,0,0.38)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, h - 8 * RES, w, 8 * RES);
    const doorHere = (s.door === undefined ? 'sw' : s.door) === along;
    const doorU = w * (s.doorAt ?? 0.5);
    if (doorHere) door(ctx, doorU, 9 * RES, Math.min(h - 6 * RES, 18 * RES), mats.timber, lit, s.arched);
    const n = s.windows ?? Math.max(1, Math.round(len * 1.2));
    for (let k = 0; k < n; k++) {
      const u = (w * (k + 0.5)) / n;
      if (doorHere && Math.abs(u - doorU) < 10 * RES) continue;
      window_(ctx, u, h * 0.45, 5 * RES, mats.timber, lit, s.arched);
      if (p.lights) {
        // The pane's centre, through the face's transform, in canvas pixels.
        const q = ctx.getTransform().transformPoint({ x: u, y: h * 0.45 + 3 * RES });
        p.lights.windows.push({ x: q.x, y: q.y });
      }
    }
  };
  face(ctx, at(x0, y1, plinthH), at(x1, y1, plinthH), at(x0, y1, wall), wallFace(LIT_SW, x1 - x0, 'sw'));
  face(ctx, at(x1, y1, plinthH), at(x1, y0, plinthH), at(x1, y1, wall), wallFace(LIT_SE, y1 - y0, 'se'));
  if (framed) {
    // Top plates and rafters of the frame.
    const top = [at(x0, y0, wall), at(x1, y0, wall), at(x1, y1, wall), at(x0, y1, wall)];
    for (let k = 0; k < 4; k++) line(ctx, top[k] as Pt, top[(k + 1) % 4] as Pt, shade(mats.timber, 1.1), 2.2);
    for (const [x, y] of [
      [x0, y0],
      [x1, y0],
      [x0, y1],
    ] as const)
      line(ctx, at(x, y, plinthH), at(x, y, wall), shade(mats.timber, 1.1), 2.6);
    rafters(p, s, o, 0);
    return;
  }

  const roofPaint = (lit: number, upto = 1) => (w: number, h: number) => {
    if (upto < 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h * upto);
      ctx.clip();
    }
    roofing(ctx, w, h, r, mats.roof, mats.roofColour, lit);
    if (p.snow) snowCover(ctx, w, h, r);
    if (upto < 1) ctx.restore();
  };
  const covered = stage === 'complete' ? 1 : stage === 'roof' ? 0.55 : 0;
  const gable = (a: Pt, b: Pt, apex: Pt, up: Pt, lit: number) => {
    if (stage === 'walls') return;
    triFace(ctx, a, b, apex, up, (w, h) => {
      if (wallKind === 'stone') stone(ctx, w, h, r, mats.stone, lit);
      else {
        plaster(ctx, w, h, r, mats.wall, lit);
        timberFrame(ctx, w, h, mats.timber, lit, false);
      }
    });
  };

  if (s.ridge === 'x') {
    // Back slope (its far edge shows above the gable), gable at the east end, then the lit front slope.
    if (covered > 0) face(ctx, at(x0 - o, y0 - o, wall), at(x1 + o, y0 - o, wall), at(x0 - o, ym, wall + roof), roofPaint(0.62, covered));
    gable(at(x1, y1, wall), at(x1, y0, wall), at(x1, ym, wall + roof), at(x1, y1, wall + roof), LIT_SE);
    if (covered > 0) {
      face(ctx, at(x0 - o, y1 + o, wall), at(x1 + o, y1 + o, wall), at(x0 - o, ym, wall + roof), roofPaint(1, covered));
      line(ctx, at(x1 + o, y1 + o, wall), at(x1 + o, ym, wall + roof), shade(mats.roofColour, 0.55), 1.6);
      line(ctx, at(x1 + o, ym, wall + roof), at(x1 + o, y0 - o, wall), shade(mats.roofColour, 0.45), 1.6);
    }
  } else if (s.ridge === 'y') {
    if (covered > 0) face(ctx, at(x0 - o, y1 + o, wall), at(x0 - o, y0 - o, wall), at(xm, y1 + o, wall + roof), roofPaint(0.9, covered));
    gable(at(x0, y1, wall), at(x1, y1, wall), at(xm, y1, wall + roof), at(x0, y1, wall + roof), LIT_SW);
    if (covered > 0) {
      face(ctx, at(x1 + o, y1 + o, wall), at(x1 + o, y0 - o, wall), at(xm, y1 + o, wall + roof), roofPaint(0.74, covered));
      line(ctx, at(x0 - o, y1 + o, wall), at(xm, y1 + o, wall + roof), shade(mats.roofColour, 0.55), 1.6);
      line(ctx, at(xm, y1 + o, wall + roof), at(x1 + o, y1 + o, wall), shade(mats.roofColour, 0.5), 1.6);
    }
  } else if (covered > 0) {
    // Hipped roof: a ridge along the longer side, or a point.
    const alongX = x1 - x0 >= y1 - y0;
    const d = alongX ? (y1 - y0) / 2 : (x1 - x0) / 2;
    const r0 = alongX ? at(x0 + d, ym, wall + roof) : at(xm, y0 + d, wall + roof);
    const r1 = alongX ? at(x1 - d, ym, wall + roof) : at(xm, y1 - d, wall + roof);
    const eE = at(x1 + o, y0 - o, wall);
    const eS = at(x1 + o, y1 + o, wall);
    const eW = at(x0 - o, y1 + o, wall);
    const plane = (pts: Pt[], p0: Pt, pu: Pt, pv: Pt, lit: number) => {
      ctx.save();
      ctx.beginPath();
      pts.forEach((q, k) => (k === 0 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y)));
      ctx.closePath();
      ctx.clip();
      face(ctx, p0, pu, pv, roofPaint(lit, covered));
      ctx.restore();
    };
    // The two planes facing the camera: towards +y (lit) and towards +x (shade); r1 is the ridge end nearest the south corner.
    if (alongX) {
      plane([eW, eS, r1, r0], eW, eS, at(x0 - o, ym, wall + roof), 1);
      plane([eS, eE, r1], eS, eE, at(x1 - d, y1 + o, wall + roof), 0.74);
    } else {
      plane([eW, eS, r1], eW, eS, at(x0 - o, y1 - d, wall + roof), 1);
      plane([eS, eE, r0, r1], eS, eE, at(xm, y1 + o, wall + roof), 0.74);
    }
    line(ctx, eS, r1, shade(mats.roofColour, 0.5), 1.4);
    if (r0.x !== r1.x || r0.y !== r1.y) line(ctx, r0, r1, shade(mats.roofColour, 0.6), 1.6);
  }
  if (stage !== 'complete') rafters(p, s, o, covered);

  if (s.chimney != null && stage === 'complete') {
    const cx = chimney?.x ?? x0 + (x1 - x0) * s.chimney;
    const cy = chimney?.y ?? (s.ridge === 'y' ? y0 + (y1 - y0) * 0.3 : ym - 0.08);
    const top = wall + roof * 0.85 + 10;
    block(p, cx - 0.09, cy - 0.09, cx + 0.09, cy + 0.09, wall + roof * 0.4, top, mats.stone, 'stone');
    poly(ctx, [at(cx - 0.06, cy - 0.06, top), at(cx + 0.06, cy - 0.06, top), at(cx + 0.06, cy + 0.06, top), at(cx - 0.06, cy + 0.06, top)], '#1a1410');
    p.lights?.chimneys.push(at(cx, cy, top));
  }
}

/** Bare rafters above the part of a roof not yet covered. */
function rafters(p: Painter, s: HouseSpec, o: number, covered: number): void {
  const { at, mats } = p;
  const { x0, y0, x1, y1, wall, roof } = s;
  const colour = shade(mats.timber, 1.25);
  const xm = (x0 + x1) / 2;
  const ym = (y0 + y1) / 2;
  const n = 6;
  if (s.ridge === 'hip') {
    const alongX = x1 - x0 >= y1 - y0;
    const half = Math.min(x1 - x0, y1 - y0) / 2;
    const ridgeStart = alongX ? at(x0 + half, ym, wall + roof) : at(xm, y0 + half, wall + roof);
    const ridgeEnd = alongX ? at(x1 - half, ym, wall + roof) : at(xm, y1 - half, wall + roof);
    const brace = (eave: Pt, ridge: Pt): void => {
      line(p.ctx, { x: eave.x + (ridge.x - eave.x) * covered, y: eave.y + (ridge.y - eave.y) * covered }, ridge, colour, 1.6);
    };
    line(p.ctx, ridgeStart, ridgeEnd, colour, 2);
    brace(at(x0 - o, y0 - o, wall), ridgeStart);
    brace(at(x1 + o, y1 + o, wall), ridgeEnd);
    brace(at(x1 + o, y0 - o, wall), alongX ? ridgeEnd : ridgeStart);
    brace(at(x0 - o, y1 + o, wall), alongX ? ridgeStart : ridgeEnd);
    brace(at(xm, y0 - o, wall), alongX ? at(xm, ym, wall + roof) : ridgeStart);
    brace(at(xm, y1 + o, wall), alongX ? at(xm, ym, wall + roof) : ridgeEnd);
    brace(at(x0 - o, ym, wall), alongX ? ridgeStart : at(xm, ym, wall + roof));
    brace(at(x1 + o, ym, wall), alongX ? ridgeEnd : at(xm, ym, wall + roof));
    return;
  }
  if (s.ridge === 'y') {
    line(p.ctx, at(xm, y0 - o, wall + roof), at(xm, y1 + o, wall + roof), colour, 2);
    for (let k = 0; k <= n; k++) {
      const y = y0 + ((y1 - y0) * k) / n;
      const lo = at(x1 + o, y, wall);
      const hi = at(xm, y, wall + roof);
      line(p.ctx, { x: lo.x + (hi.x - lo.x) * covered, y: lo.y + (hi.y - lo.y) * covered }, hi, colour, 1.6);
      line(p.ctx, at(x0 - o, y, wall), hi, colour, 1.6);
    }
    return;
  }
  line(p.ctx, at(x0 - o, ym, wall + roof), at(x1 + o, ym, wall + roof), colour, 2);
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n;
    const lo = at(x, y1 + o, wall);
    const hi = at(x, ym, wall + roof);
    line(p.ctx, { x: lo.x + (hi.x - lo.x) * covered, y: lo.y + (hi.y - lo.y) * covered }, hi, colour, 1.6);
    line(p.ctx, at(x, y0 - o, wall), hi, colour, 1.6);
  }
}

/** Trodden earth and a few stones under a building (drawn first). */
function yard(p: Painter, w: number, h: number, colour = '#8c7650'): void {
  const { ctx, at, r } = p;
  poly(ctx, [at(0.04, 0.04), at(w - 0.04, 0.04), at(w - 0.04, h - 0.04), at(0.04, h - 0.04)], `${colour}b0`);
  for (let k = 0; k < 14 * w * h; k++) {
    const q = at(0.1 + r() * (w - 0.2), 0.1 + r() * (h - 0.2));
    ctx.fillStyle = r() < 0.5 ? 'rgba(60,45,25,0.35)' : 'rgba(200,180,140,0.35)';
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, (1 + r() * 2) * RES, (0.6 + r()) * RES, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function fence(p: Painter, pts: ReadonlyArray<readonly [number, number]>, colour = '#7a5230'): void {
  const { ctx, at } = p;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, ay] = pts[k] as readonly [number, number];
    const [bx, by] = pts[k + 1] as readonly [number, number];
    const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.3));
    for (let s = 0; s <= steps; s++) {
      const x = ax + ((bx - ax) * s) / steps;
      const y = ay + ((by - ay) * s) / steps;
      line(ctx, at(x, y, 0), at(x, y, 9), shade(colour, 0.8), 1.6);
    }
    for (const z of [4, 8]) line(ctx, at(ax, ay, z), at(bx, by, z), colour, 1.2);
  }
}

function fenceParts(p: Painter, points: ReadonlyArray<readonly [number, number]>): ModelPart[] {
  return points.slice(1).map((b, i) => {
    const a = points[i]!;
    return part(a[0], a[1], b[0], b[1], () => fence(p, [a, b]));
  });
}

// ── Building types ───────────────────────────────────────────────────────

function hall(p: Painter): void {
  yard(p, 3, 3);
  const stone = p.tier >= 1;
  const parts = [housePart(p, { x0: 0.3, y0: 0.35, x1: 2.75, y1: 2.0, wall: 46, roof: 62, ridge: 'x', door: 'sw', windows: 4, chimney: 0.3, plinth: stone ? 10 : 6, walls: p.tier === 2 ? 'stone' : 'daub' })];
  if (p.stage === 'complete') {
    // Porch over the door, benches and a hearth-stone outside.
    parts.push(
      housePart(p, { x0: 1.2, y0: 2.0, x1: 1.85, y1: 2.55, wall: 26, roof: 20, ridge: 'y', door: null, windows: 0, plinth: 3, walls: 'planks' }),
      barrelPart(p, 2.5, 2.4),
      barrelPart(p, 2.65, 2.25, 9),
      part(0.4, 2.3, 0.95, 2.45, () => block(p, 0.4, 2.3, 0.95, 2.45, 0, 4, '#7a5230', 'planks')),
    );
  }
  paintParts(p, parts);
}

/** A clay bread oven on a stone plinth, with a few logs beside it. */
function oven(p: Painter, x: number, y: number): void {
  const { ctx, at } = p;
  block(p, x, y, x + 0.36, y + 0.3, 0, 3, '#8a8478', 'stone');
  const c = at(x + 0.18, y + 0.15, 3);
  ctx.fillStyle = '#a8662f';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + 2 * RES, 8 * RES, 11 * RES, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,230,190,0.22)';
  ctx.beginPath();
  ctx.ellipse(c.x - 2.5 * RES, c.y, 3.5 * RES, 7 * RES, 0, Math.PI, 0);
  ctx.fill();
  // The mouth faces the front (south-west).
  if (visibleSide(p, 'sw')) {
    const m = at(x + 0.14, y + 0.27, 3);
    ctx.fillStyle = '#2a1a10';
    ctx.beginPath();
    ctx.ellipse(m.x, m.y + RES, 2.6 * RES, 3.6 * RES, 0, Math.PI, 0);
    ctx.fill();
  }
  logPile(p, x + 0.4, x + 0.7, y + 0.3, 1);
}

function ovenPart(p: Painter, x: number, y: number): ModelPart {
  return part(x, y, x + 0.74, y + 0.33, () => oven(p, x, y));
}

/** Three cottages: a gable, a gable with a lean-to, and a hipped roof with a garden. */
function cottage(p: Painter, variant: number): void {
  yard(p, 2, 2, '#8a7a52');
  const parts: ModelPart[] = [];
  if (variant === 1) {
    parts.push(housePart(p, { x0: 0.35, y0: 0.3, x1: 1.45, y1: 1.65, wall: 30, roof: 36, ridge: 'y', door: 'sw', windows: 1, chimney: 0.5 }));
    if (p.stage === 'complete') {
      parts.push(
        housePart(p, { x0: 1.45, y0: 0.75, x1: 1.8, y1: 1.5, wall: 18, roof: 8, ridge: 'y', door: null, windows: 0, plinth: 2, walls: 'planks', overhang: 0.06 }),
        logPart(p, 0.45, 1.0, 1.85, 2),
      );
      if (p.extra) parts.push(ovenPart(p, 1.2, 1.66));
    }
  } else if (variant === 2) {
    parts.push(housePart(p, { x0: 0.3, y0: 0.3, x1: 1.35, y1: 1.35, wall: 30, roof: 32, ridge: 'hip', door: 'sw', windows: 1, chimney: null }));
    if (p.stage === 'complete') {
      parts.push(...fenceParts(p, [[1.15, 1.95], [1.9, 1.95], [1.9, 1.15]]));
      parts.push(part(1.42, 1.42, 1.84, 1.84, () => {
        const { ctx, at, r } = p;
        for (let k = 0; k < 10; k++) {
          const q = at(1.42 + r() * 0.42, 1.42 + r() * 0.42);
          ctx.fillStyle = r() < 0.5 ? '#4e7a2e' : '#6a9a3a';
          ctx.beginPath();
          ctx.ellipse(q.x, q.y - 2 * RES, 3.5 * RES, 2.4 * RES, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }));
      if (p.extra) parts.push(ovenPart(p, 0.2, 1.52));
    }
  } else {
    parts.push(housePart(p, { x0: 0.25, y0: 0.4, x1: 1.7, y1: 1.4, wall: 30, roof: 36, ridge: 'x', door: 'sw', doorAt: 0.35, windows: 2, chimney: 0.78 }));
    if (p.stage === 'complete') {
      parts.push(barrelPart(p, 1.85, 1.6));
      if (p.extra) parts.push(ovenPart(p, 1.05, 1.55));
    }
  }
  paintParts(p, parts);
}

/** Variant 0: grain in long furrows, stooked after harvest. Variant 1: vegetable beds (cabbages and leeks). */
function farm(p: Painter, crop: CropStage, variant = 0): void {
  const { ctx, at, r } = p;
  const w = 4;
  const h = 3;
  const soil = crop === 'snow' ? '#e2e8ec' : crop === 'bare' ? '#5e4428' : '#6b4f2c';
  poly(ctx, [at(0.05, 0.05), at(w - 0.05, 0.05), at(w - 0.05, h - 0.05), at(0.05, h - 0.05)], soil);
  const colour: Partial<Record<CropStage, string>> = { sprouts: '#8fd06a', green: '#5f9e32', golden: '#d8b440', stubble: '#b8a060' };
  const parts: ModelPart[] = [];
  const c = colour[crop];
  const tall = crop === 'green' || crop === 'golden' ? 1 : crop === 'sprouts' ? 0.4 : 0.3;
  if (variant === 1) {
    vegetableBeds(p, crop, w, h, soil);
  } else for (let y = 0.25; y < h - 0.1; y += 0.22) {
    const a = at(0.2, y);
    const b = at(1.0 > y ? w - 1.2 : w - 0.2, y);
    line(ctx, { x: a.x, y: a.y + 1 * RES }, { x: b.x, y: b.y + 1 * RES }, crop === 'snow' ? '#c8d0d6' : shade(soil, 0.72), 1.8);
    if (!c) continue;
    // Plants along the furrow, each a little stroke upward.
    const n = 26;
    for (let k = 0; k <= n; k++) {
      const q = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
      const hgt = (3 + r() * 3) * tall * RES;
      ctx.strokeStyle = shade(c, 0.8 + r() * 0.4);
      ctx.lineWidth = 1.4 * RES;
      ctx.beginPath();
      ctx.moveTo(q.x, q.y);
      ctx.lineTo(q.x + (r() - 0.5) * 2 * RES, q.y - hgt);
      ctx.stroke();
      if (crop === 'golden' && r() < 0.6) {
        ctx.fillStyle = '#e8c860';
        ctx.fillRect(q.x - 1 * RES, q.y - hgt - 1.5 * RES, 2 * RES, 2 * RES);
      }
    }
  }
  // After the grain harvest, sheaves stand in stooks across the stubble.
  if (variant === 0 && crop === 'stubble' && p.stage === 'complete') {
    for (const [sx, sy] of [
      [1.6, 0.7],
      [2.6, 0.9],
      [3.3, 1.6],
      [1.9, 1.9],
      [2.9, 2.4],
      [1.3, 2.6],
    ] as const) {
      const x = sx + (r() - 0.5) * 0.15;
      const y = sy + (r() - 0.5) * 0.15;
      parts.push(part(x - 0.07, y - 0.07, x + 0.07, y + 0.07, () => stook(p, x, y)));
    }
  }
  parts.push(...fenceParts(p, [
    [0.05, h - 0.05],
    [w - 0.05, h - 0.05],
    [w - 0.05, 0.05],
  ]));
  // A small barn in the north corner and a scarecrow.
  parts.push(housePart(p, { x0: 0.15, y0: 0.15, x1: 0.95, y1: 0.95, wall: 20, roof: 22, ridge: 'y', door: 'sw', windows: 0, chimney: null, walls: 'planks', plinth: 2 }));
  if (p.stage === 'complete' && crop !== 'snow') parts.push(part(2.35, 1.45, 2.45, 1.55, () => {
    const s = at(2.4, 1.5);
    line(ctx, s, { x: s.x, y: s.y - 18 * RES }, '#6a4424', 1.6);
    line(ctx, { x: s.x - 6 * RES, y: s.y - 13 * RES }, { x: s.x + 6 * RES, y: s.y - 13 * RES }, '#6a4424', 1.4);
    ctx.fillStyle = '#8a3a2a';
    ctx.fillRect(s.x - 3 * RES, s.y - 14 * RES, 6 * RES, 7 * RES);
    ctx.fillStyle = '#d8b06a';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y - 17 * RES, 2.6 * RES, 2.6 * RES, 0, 0, Math.PI * 2);
    ctx.fill();
  }));
  paintParts(p, parts);
}

function lumberCamp(p: Painter): void {
  yard(p, 2, 2, '#8a6a42');
  const { ctx, at } = p;
  const shed = part(0.3, 0.3, 1.2, 1.0, () => {
    if (p.stage === 'frame' || p.stage === 'walls') {
      house(p, { x0: 0.3, y0: 0.3, x1: 1.2, y1: 1.0, wall: 24, roof: 10, ridge: 'x', door: null, windows: 0, walls: 'planks' });
      return;
    }
    // The posts meet the sloping roof at their own heights.
    for (const x of [0.3, 1.2]) for (const [y, z] of [[0.3, 32.7], [1.0, 25.3]] as const) {
      line(ctx, at(x, y, 0), at(x, y, z), shade(p.mats.timber, 1.2), 2.6);
    }
    p.volumes.push({ x0: 0.3, y0: 0.3, x1: 1.2, y1: 1.0, h: 30 });
    face(ctx, at(0.18, 1.12, 24), at(1.32, 1.12, 24), at(0.18, 0.18, 34), (w, h) => {
      planks(ctx, w, h, p.r, '#7a5230', 0.95, false);
      if (p.snow) snowCover(ctx, w, h, p.r);
    });
  });
  const parts = [shed];
  if (p.stage === 'complete') {
    parts.push(logPart(p, 0.3, 1.2, 1.5, 3), logPart(p, 1.35, 1.85, 0.55, 2));
    parts.push(part(1.5, 1.45, 1.75, 1.7, () => {
      block(p, 1.5, 1.45, 1.75, 1.7, 0, 6, '#8a6438', 'planks');
      line(ctx, at(1.62, 1.57, 6), at(1.7, 1.5, 14), '#4a4a4a', 1.4);
    }));
  }
  paintParts(p, parts);
}

function quarry(p: Painter): void {
  const { ctx, at, r } = p;
  const pit = p.orientation?.groundAt ?? at;
  // A stepped pit cut into the rock.
  poly(ctx, [pit(0.08, 0.08), pit(1.92, 0.08), pit(1.92, 1.92), pit(0.08, 1.92)], '#8e8a84');
  for (let k = 0; k < 3; k++) {
    const i = 0.2 + k * 0.2;
    const depth = 6 + k * 6;
    const end = 2 - i;
    poly(ctx, [pit(i, i, -depth), pit(end, i, -depth), pit(end, end, -depth), pit(i, end, -depth)], shade('#8e8a84', 0.82 - k * 0.1));
    face(ctx, pit(i, i, -depth), pit(end, i, -depth), pit(i, i, -depth + 6), (w, h) => stone(ctx, w, h, r, '#9a948c', 0.7));
    face(ctx, pit(i, i, -depth), pit(i, end, -depth), pit(i, i, -depth + 6), (w, h) => stone(ctx, w, h, r, '#9a948c', 0.95));
  }
  if (p.stage === 'frame') return;
  // A timber derrick and cut blocks.
  const mast = at(1.65, 0.35, 58);
  const boom = at(1.3, 0.65, 44);
  line(ctx, at(1.65, 0.35), mast, '#6a4424', 3);
  line(ctx, mast, boom, '#6a4424', 2.4);
  line(ctx, boom, at(1.3, 0.65, 18), '#3a3a3a', 0.8);
  p.volumes.push({ x0: 1.6, y0: 0.3, x1: 1.7, y1: 0.4, h: 58 });
  for (let k = 0; k < 4; k++) block(p, 0.25 + k * 0.28, 1.7, 0.47 + k * 0.28, 1.88, 0, 7 + (k % 2) * 3, '#c4beb4', 'stone');
}

function warehouse(p: Painter): void {
  yard(p, 3, 2);
  const parts = [housePart(p, { x0: 0.25, y0: 0.3, x1: 2.75, y1: 1.45, wall: 36, roof: 34, ridge: 'x', door: 'sw', doorAt: 0.5, windows: 2, chimney: null, walls: p.tier === 0 ? 'planks' : p.tier === 2 ? 'stone' : 'daub', plinth: 6 })];
  if (p.stage === 'complete') {
    for (let x = 0.3; x < 1; x += 0.3) parts.push(part(x, 1.6, x + 0.22, 1.82, () => block(p, x, 1.6, x + 0.22, 1.82, 0, 8, '#9a6a3a', 'planks')));
    parts.push(barrelPart(p, 2.2, 1.75), barrelPart(p, 2.45, 1.7), barrelPart(p, 2.33, 1.88, 9));
  }
  paintParts(p, parts);
}

function well(p: Painter): void {
  const { ctx, at, r } = p;
  const c = at(0.5, 0.5);
  const rx = 22 * RES;
  const ry = 11 * RES;
  const h = 12 * RES;
  // Stone ring: the front half as a curved wall, the water inside.
  ctx.fillStyle = shade(p.mats.stone, 0.9);
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(c.x - rx, c.y - h);
  ctx.ellipse(c.x, c.y - h, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.8 * RES;
  for (let k = 1; k < 3; k++) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y - (h * k) / 3, rx, ry, 0, 0, Math.PI);
    ctx.stroke();
  }
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(c.x + Math.cos(a) * rx, c.y + Math.sin(a) * ry - h * (r() < 0.5 ? 0.33 : 0.66));
    ctx.lineTo(c.x + Math.cos(a) * rx, c.y + Math.sin(a) * ry - h * (r() < 0.5 ? 0 : 0.33));
    ctx.stroke();
  }
  ctx.fillStyle = shade(p.mats.stone, 1.1);
  ctx.beginPath();
  ctx.ellipse(c.x, c.y - h, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#23405a';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y - h, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();
  p.volumes.push({ x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75, h: 12 });
  if (p.stage === 'frame') return;
  // Posts, a little roof and the windlass.
  const lp = at(0.2, 0.5, 12);
  const rp = at(0.8, 0.5, 12);
  line(ctx, lp, { x: lp.x, y: lp.y - 30 * RES }, p.mats.timber, 2.4);
  line(ctx, rp, { x: rp.x, y: rp.y - 30 * RES }, p.mats.timber, 2.4);
  line(ctx, { x: lp.x, y: lp.y - 22 * RES }, { x: rp.x, y: rp.y - 22 * RES }, '#6a4424', 2);
  line(ctx, { x: c.x, y: c.y - 34 * RES }, { x: c.x, y: c.y - 16 * RES }, '#3a3020', 0.6);
  ctx.fillStyle = '#6a4424';
  ctx.fillRect(c.x - 2.5 * RES, c.y - 18 * RES, 5 * RES, 4 * RES);
  if (p.stage === 'complete') {
    p.volumes.push({ x0: 0.12, y0: 0.15, x1: 0.88, y1: 0.85, h: 45 });
    paintParts(p, [0.12, 0.88].map(x => part(x, 0.15, 0.5, 0.85, () => {
      const lit = visibleSide(p, 'se') === null ? (x === 0.12 ? 1 : 0.8) : (x === 0.88 ? 1 : 0.8);
      face(ctx, at(x, 0.85, 40), at(x, 0.15, 40), at(0.5, 0.85, 52), (w, hh) => {
        roofing(ctx, w, hh, r, p.mats.roof, p.mats.roofColour, lit);
        if (p.snow) snowCover(ctx, w, hh, r);
      });
    })));
  }
}

function granary(p: Painter): void {
  yard(p, 2, 2, '#8a7a52');
  const { ctx, at } = p;
  // Supports on all four sides are visible as the granary turns.
  const supports: ModelPart[] = [];
  for (const x of [0.4, 1.0, 1.6]) for (const y of [0.42, 1.0, 1.55]) {
    if (x === 1.0 && y === 1.0) continue;
    supports.push(part(x - 0.04, y - 0.04, x + 0.04, y + 0.04, () => {
      const b = at(x, y);
      ctx.fillStyle = shade(p.mats.stone, 0.9);
      ctx.fillRect(b.x - 2.4 * RES, b.y - 10 * RES, 4.8 * RES, 10 * RES);
      ctx.fillStyle = shade(p.mats.stone, 1.15);
      ctx.beginPath();
      ctx.ellipse(b.x, b.y - 10 * RES, 5 * RES, 2.6 * RES, 0, 0, Math.PI * 2);
      ctx.fill();
    }));
  }
  paintParts(p, supports);
  const spec: HouseSpec = { x0: 0.35, y0: 0.35, x1: 1.65, y1: 1.6, wall: 26, roof: 36, ridge: 'hip', door: 'sw', windows: 0, chimney: null, walls: 'planks', plinth: 2 };
  const parts = [housePart(p, spec, () => {
    ctx.save();
    ctx.translate(0, -10 * RES);
    house(p, spec);
    ctx.restore();
  })];
  if (p.stage === 'complete') parts.push(part(0.92, 1.6, 1.08, 1.91, () => {
    for (const x of [0.92, 1.08]) line(ctx, at(x, 1.91), at(x, 1.6, 11), '#52391f', 1.2);
    for (let k = 0; k <= 4; k++) line(ctx, at(0.91, 1.91 - k * 0.075, k * 2.6), at(1.09, 1.91 - k * 0.075, k * 2.6), '#795736', 1.3);
  }));
  paintParts(p, parts);
}

function workshop(p: Painter): void {
  yard(p, 2, 2, '#7a6a4a');
  const parts = [housePart(p, { x0: 0.3, y0: 0.3, x1: 1.6, y1: 1.3, wall: 30, roof: 30, ridge: 'x', door: 'sw', doorAt: 0.3, windows: 1, chimney: 0.85, plinth: 6 })];
  if (p.stage === 'complete') {
    // An anvil on a stump and a quench tub out front.
    parts.push(part(0.98, 1.5, 1.22, 1.7, () => {
      block(p, 1.0, 1.5, 1.2, 1.7, 0, 7, '#6a4424', 'planks');
      block(p, 0.98, 1.55, 1.22, 1.65, 7, 10, '#3a3a3e');
    }), barrelPart(p, 1.55, 1.65, 7), logPart(p, 0.35, 0.75, 1.7, 2));
  }
  paintParts(p, parts);
}

function market(p: Painter, w: number, h: number): void {
  yard(p, w, h, '#9a8a62');
  const awnings = ['#b8433a', '#3a6fa8', '#c9a43a', '#4a8a4a'];
  const stalls = Math.max(2, Math.round(w * 1.3));
  const parts: ModelPart[] = [];
  for (let k = 0; k < stalls; k++) {
    const x0 = 0.2 + (k * (w - 0.4)) / stalls;
    const x1 = x0 + (w - 0.4) / stalls - 0.12;
    const y0 = h - 1.05;
    const y1 = h - 0.35;
    const colour = awnings[k % awnings.length] as string;
    parts.push(part(x0, y0, x1, y1, () => marketStall(p, x0, y0, x1, y1, colour)));
  }
  if (p.stage === 'complete') {
    parts.push(barrelPart(p, 0.4, 0.5), barrelPart(p, 0.6, 0.4, 9),
      part(w - 0.7, 0.35, w - 0.4, 0.6, () => block(p, w - 0.7, 0.35, w - 0.4, 0.6, 0, 8, '#9a6a3a', 'planks')));
  }
  paintParts(p, parts);
}

function marketStall(p: Painter, x0: number, y0: number, x1: number, y1: number, colour: string): void {
  const { ctx, at, r } = p;
  block(p, x0, y1 - 0.18, x1, y1, 0, 10, '#8a6038', 'planks');
  if (p.stage === 'frame') return;
  for (const x of [x0, x1]) for (const y of [y0, y1]) line(ctx, at(x, y, 0), at(x, y, 22), '#5a3a20', 1.6);
  p.volumes.push({ x0, y0, x1, y1, h: 22 });
  if (p.stage === 'walls') return;
  if (p.stage === 'complete') {
    for (let g = 0; g < 5; g++) {
      const q = at(x0 + 0.08 + r() * (x1 - x0 - 0.16), y1 - 0.09, 10);
      ctx.fillStyle = ['#d8a030', '#a83a2a', '#6a9a3a', '#c8c0a0'][g % 4] as string;
      ctx.beginPath();
      ctx.ellipse(q.x, q.y - 1.5 * RES, 2.6 * RES, 1.8 * RES, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  face(ctx, at(x0 - 0.05, y1 + 0.08, 20), at(x1 + 0.05, y1 + 0.08, 20), at(x0 - 0.05, y0, 28), (ww, hh) => {
    for (let s = 0; s < ww; s += 6 * RES) {
      ctx.fillStyle = (s / (6 * RES)) % 2 < 1 ? colour : '#efe6d0';
      ctx.fillRect(s, 0, 6 * RES, hh);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.fillRect(0, 0, ww, 2 * RES);
  });
}

function scriptorium(p: Painter, w: number, h: number): void {
  yard(p, w, h, '#8c8268');
  house(p, { x0: 0.3, y0: 0.35, x1: w - 0.3, y1: h - 0.45, wall: 42, roof: 46, ridge: 'x', door: 'sw', windows: 3, chimney: 0.2, walls: 'stone', plinth: 8, arched: true });
  if (p.stage === 'complete') {
    // A small bell turret on the ridge.
    const tx = w - 0.75;
    const ty = (0.35 + h - 0.45) / 2;
    block(p, tx - 0.12, ty - 0.12, tx + 0.12, ty + 0.12, 70, 92, '#d8d0bc');
    const centre = p.orientation?.point(tx, ty) ?? { x: tx, y: ty };
    const at = p.orientation?.groundAt ?? p.at;
    const { x, y } = centre;
    const apex = at(x, y, 110);
    const front = at(x + 0.16, y + 0.16, 92);
    poly(p.ctx, [at(x - 0.16, y + 0.16, 92), front, apex], shade(p.mats.roofColour, 1));
    poly(p.ctx, [front, at(x + 0.16, y - 0.16, 92), apex], shade(p.mats.roofColour, 0.7));
  }
}

/** Paints a building type. */
/** A stook: sheaves leaning together, lit on the left. */
/** A grazed paddock behind a post-and-rail fence (gate at the south door), a plank shed and a hay rack. */
function ranch(p: Painter, w: number, h: number): void {
  const { ctx, at, r } = p;
  poly(ctx, [at(0.05, 0.05), at(w - 0.05, 0.05), at(w - 0.05, h - 0.05), at(0.05, h - 0.05)], '#6f8a3e');
  for (let k = 0; k < 26 * w * h; k++) {
    const q = at(0.15 + r() * (w - 0.3), 0.15 + r() * (h - 0.3));
    ctx.fillStyle = r() < 0.5 ? 'rgba(40,70,20,0.45)' : 'rgba(170,190,90,0.4)';
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, (1 + r() * 1.5) * RES, (0.6 + r() * 0.6) * RES, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Trodden earth inside the gate.
  for (let k = 0; k < 18; k++) {
    const q = at(1.7 + r() * 1.4, h - 0.9 + r() * 0.7);
    ctx.fillStyle = r() < 0.5 ? 'rgba(110,80,45,0.55)' : 'rgba(140,105,60,0.45)';
    ctx.beginPath();
    ctx.ellipse(q.x, q.y, (2 + r() * 3) * RES, (1 + r()) * RES, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const parts = [housePart(p, { x0: 0.2, y0: 0.2, x1: 1.5, y1: 1.2, wall: 22, roof: 18, ridge: 'x', door: 'sw', doorAt: 0.55, windows: 0, chimney: null, walls: 'planks', plinth: 2 })];
  if (p.stage !== 'frame') {
    parts.push(
      ...fenceParts(p, [[1.8, h - 0.1], [0.1, h - 0.1], [0.1, 0.1], [w - 0.1, 0.1], [w - 0.1, h - 0.1], [3.0, h - 0.1]]),
    );
  }
  if (p.stage === 'complete') {
    // Hay rack and a water trough along the back fence.
    parts.push(part(1.75, 0.25, 2.35, 0.66, () => {
      block(p, 1.75, 0.25, 2.35, 0.65, 0, 9, '#d6b04a');
      if (visibleSide(p, 'sw')) {
        for (let k = 0; k < 4; k++) line(ctx, at(1.78 + k * 0.18, 0.66, 0), at(1.78 + k * 0.18, 0.66, 12), '#6a4424', 1);
      }
    }), part(2.7, 0.3, 3.6, 0.5, () => {
      block(p, 2.7, 0.3, 3.6, 0.5, 0, 4, '#7a5230', 'planks');
      poly(ctx, [at(2.75, 0.33, 4), at(3.55, 0.33, 4), at(3.55, 0.47, 4), at(2.75, 0.47, 4)], '#3e6a8a');
    }));
    if (p.extra) {
      // The inner pen: a fenced fold on the right with its own trough and a hay bale.
      parts.push(...fenceParts(p, [[w - 0.1, 1.0], [2.5, 1.0], [2.5, 2.4]]),
        part(3.0, 1.25, 3.6, 1.4, () => {
          block(p, 3.0, 1.25, 3.6, 1.4, 0, 3, '#7a5230', 'planks');
          poly(ctx, [at(3.03, 1.27, 3), at(3.57, 1.27, 3), at(3.57, 1.38, 3), at(3.03, 1.38, 3)], '#3e6a8a');
        }),
        part(2.75, 1.9, 3.1, 2.15, () => block(p, 2.75, 1.9, 3.1, 2.15, 0, 5, '#d6b04a')));
    }
  }
  paintParts(p, parts);
}

function stook(p: Painter, x: number, y: number): void {
  const { ctx, at } = p;
  const base = at(x, y);
  const top = at(x, y, 11);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(base.x + 5 * RES, base.y, 7 * RES, 2.4 * RES, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [dx, lit] of [
    [-3.2, 1.15],
    [3.2, 0.78],
    [0, 1],
  ] as const) {
    ctx.fillStyle = shade('#d8b450', lit);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x + (dx - 2.4) * RES, base.y + 1 * RES);
    ctx.lineTo(base.x + (dx + 2.4) * RES, base.y + 1 * RES);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#8a6a2a';
  ctx.lineWidth = 0.8 * RES;
  ctx.beginPath();
  ctx.moveTo(base.x - 3 * RES, base.y - 5 * RES);
  ctx.lineTo(base.x + 3 * RES, base.y - 5 * RES);
  ctx.stroke();
}

/** Raised beds of cabbages and leeks: sprouts first, full heads at the turn of summer, half cleared after harvest. */
function vegetableBeds(p: Painter, crop: CropStage, w: number, h: number, soil: string): void {
  const { ctx, at, r } = p;
  const size: Partial<Record<CropStage, number>> = { sprouts: 0.35, green: 0.75, golden: 1, stubble: 0.8 };
  const grow = size[crop] ?? 0;
  for (let bed = 0; bed < 5; bed++) {
    const y0 = 0.3 + bed * 0.52;
    const y1 = y0 + 0.36;
    if (y1 > h - 0.1) break;
    const x0 = bed < 2 ? 1.15 : 0.25;
    poly(ctx, [at(x0, y0), at(w - 0.25, y0), at(w - 0.25, y1), at(x0, y1)], crop === 'snow' ? '#d8e0e4' : shade(soil, 0.85), shade(soil, 0.6), 0.6);
    if (grow === 0) continue;
    const leeks = bed % 2 === 1;
    for (let x = x0 + 0.15; x < w - 0.3; x += 0.2) {
      if (crop === 'stubble' && r() < 0.55) continue; // harvested
      const q = at(x + (r() - 0.5) * 0.04, (y0 + y1) / 2);
      if (leeks) {
        ctx.strokeStyle = shade('#7aa85a', 0.85 + r() * 0.3);
        ctx.lineWidth = 1.1 * RES;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(q.x, q.y);
          ctx.lineTo(q.x + k * 1.6 * RES, q.y - 6 * grow * RES);
          ctx.stroke();
        }
      } else {
        const rad = 2.6 * grow * RES;
        ctx.fillStyle = shade('#5f9a4a', 0.7);
        ctx.beginPath();
        ctx.ellipse(q.x + 0.4 * RES, q.y - rad * 0.4, rad * 1.1, rad * 0.75, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = shade('#8ac06a', 0.95 + r() * 0.2);
        ctx.beginPath();
        ctx.ellipse(q.x - 0.2 * RES, q.y - rad * 0.6, rad * 0.75, rad * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

export const TOWER_BRAZIER_HEIGHT = 73;

function paintTower(p: Painter): void {
  block(p, 0.06, 0.06, 0.94, 0.94, 0, 9, '#817465', 'stone');
  if (p.stage === 'frame') return;
  const height = p.stage === 'walls' ? 41 : 62;
  block(p, 0.15, 0.15, 0.85, 0.85, 0, height, '#948b7a', 'stone');
  const { ctx, at } = p;
  if (visibleSide(p, 'sw')) poly(ctx, [at(0.42, 0.85, 8), at(0.61, 0.85, 8), at(0.61, 0.85, 24), at(0.52, 0.85, 28), at(0.42, 0.85, 24)], '#33281e');
  if (p.stage === 'walls') return;
  block(p, 0.06, 0.06, 0.94, 0.94, 59, 65, '#716759', 'stone');
  const parts: ModelPart[] = [];
  for (const x of [0.07, 0.41, 0.75]) for (const y of [0.07, 0.41, 0.75]) {
    parts.push(part(x, y, x + 0.18, y + 0.18, () => {
      if (x === 0.41 && y === 0.41) block(p, x, y, x + 0.18, y + 0.18, 65, TOWER_BRAZIER_HEIGHT, '#51392e');
      else block(p, x, y, x + 0.18, y + 0.18, 65, 74, '#a19682', 'stone');
    }));
  }
  paintParts(p, parts);
}

function paintBarrier(p: Painter, type: BuildingType, mask: number): void {
  const stoneWall = type === BuildingType.Wall;
  const gate = type === BuildingType.Gate;
  const colour = stoneWall ? '#918777' : '#8b603b';
  const material = stoneWall ? 'stone' : 'planks';
  const height = p.stage === 'frame' ? 7 : stoneWall ? 33 : 19;
  const width = stoneWall ? 0.26 : 0.075;
  if (mask === 0) mask = 3;
  if (gate) {
    const alongX = (mask & 3) !== 0;
    for (const offset of [0.2, 0.8]) {
      const x = alongX ? offset : 0.5;
      const y = alongX ? 0.5 : offset;
      block(p, x - 0.07, y - 0.07, x + 0.07, y + 0.07, 0, height + 9, '#61442e', 'planks');
    }
    if (p.stage !== 'frame') {
      const [x, y] = alongX ? [0.9, 0.57] : [0.57, 0.9];
      block(p, 1 - x, 1 - y, x, y, height + 4, height + 9, '#a0764a', 'planks');
    }
    return;
  }
  for (let i = 0; i < NEIGHBOURS_4.length; i++) {
    if (!(mask & (1 << i))) continue;
    const [dx, dy] = NEIGHBOURS_4[i]!;
    const x = 0.5 + dx * 0.5;
    const y = 0.5 + dy * 0.5;
    const x0 = Math.min(0.5, x) - (dy ? width : 0);
    const x1 = Math.max(0.5, x) + (dy ? width : 0);
    const y0 = Math.min(0.5, y) - (dx ? width : 0);
    const y1 = Math.max(0.5, y) + (dx ? width : 0);
    if (stoneWall || p.stage === 'frame') block(p, x0, y0, x1, y1, 0, height, colour, material);
    else {
      for (const z of [6, 13]) block(p, x0, y0, x1, y1, z, z + 4, colour, material);
      block(p, 0.5 + dx * 0.35 - 0.046, 0.5 + dy * 0.35 - 0.046,
        0.5 + dx * 0.35 + 0.046, 0.5 + dy * 0.35 + 0.046, 0, height + 4, '#725032', material);
    }
  }
  block(p, 0.5 - width, 0.5 - width, 0.5 + width, 0.5 + width, 0, height + 3, colour, material);
}

export function paintBuildingType(p: Painter, type: BuildingType, w: number, h: number, variant: number, crop: CropStage): void {
  switch (type) {
    case BuildingType.Fence:
    case BuildingType.Gate:
    case BuildingType.Wall:
      return paintBarrier(p, type, variant);
    case BuildingType.Tower:
      return paintTower(p);
    case BuildingType.CommunalHall:
      return hall(p);
    case BuildingType.House:
      return cottage(p, variant);
    case BuildingType.Farm:
      return farm(p, crop, variant);
    case BuildingType.LumberCamp:
      return lumberCamp(p);
    case BuildingType.Quarry:
      return quarry(p);
    case BuildingType.Warehouse:
      return warehouse(p);
    case BuildingType.Well:
      return well(p);
    case BuildingType.Granary:
      return granary(p);
    case BuildingType.Workshop:
      return workshop(p);
    case BuildingType.Market:
      return market(p, w, h);
    case BuildingType.Scriptorium:
      return scriptorium(p, w, h);
    case BuildingType.Ranch:
      return ranch(p, w, h);
  }
}

export { makeAt, rng };
