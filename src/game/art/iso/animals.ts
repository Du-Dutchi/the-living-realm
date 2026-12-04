/**
 * Wild animals and birds, painted in code (no external assets): deer,
 * rabbits, boar, wild sheep, wild goats and wildfowl, seen from the side and facing right (the renderer
 * mirrors them to face left). Lit from the upper left like the rest of the
 * dimetric art. One atlas serves both views, painted at the resolution each
 * needs.
 */
import type { Species } from '../../../engine';

export type AnimalPose = 'graze' | 'walk' | 'run' | 'perch' | 'fly';

/** Frames per pose (two each: a step, a peck, a wingbeat). */
export const ANIMAL_FRAMES = 2;

/** Atlas cell in world units, and the foot point within it. */
export const ANIMAL_CELL_W = 44;
export const ANIMAL_CELL_H = 48;
export const ANIMAL_FOOT_X = 22;
export const ANIMAL_FOOT_Y = 44;

const POSES_OF: Readonly<Record<Species, readonly AnimalPose[]>> = {
  deer: ['graze', 'walk', 'run'],
  goat: ['graze', 'walk', 'run'],
  boar: ['graze', 'walk', 'run'],
  bird: ['perch', 'fly'],
  rabbit: ['graze', 'walk', 'run'],
  sheep: ['graze', 'walk', 'run'],
};

/** Radius of the soft contact shadow under each species (world units). */
const SHADOW_RADIUS: Readonly<Record<Species, number>> = { deer: 10.5, goat: 8, boar: 10.5, bird: 4, rabbit: 4.5, sheep: 9 };

export function animalFrameName(species: Species, pose: AnimalPose, frame: number): string {
  return `${species}-${pose}-${frame}`;
}

interface Pen {
  readonly ctx: CanvasRenderingContext2D;
  /** World units → canvas pixels, about the foot point. */
  readonly X: (x: number) => number;
  readonly Y: (y: number) => number;
  readonly k: number;
}

function ellipse(p: Pen, cx: number, cy: number, rx: number, ry: number, fill: string | CanvasGradient, line?: string, rot = 0): void {
  const { ctx } = p;
  ctx.beginPath();
  ctx.ellipse(p.X(cx), p.Y(cy), rx * p.k, ry * p.k, rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (line) {
    ctx.lineWidth = 0.7 * p.k;
    ctx.strokeStyle = line;
    ctx.stroke();
  }
}

function line(p: Pen, x0: number, y0: number, x1: number, y1: number, width: number, colour: string): void {
  const { ctx } = p;
  ctx.beginPath();
  ctx.moveTo(p.X(x0), p.Y(y0));
  ctx.lineTo(p.X(x1), p.Y(y1));
  ctx.lineWidth = width * p.k;
  ctx.lineCap = 'round';
  ctx.strokeStyle = colour;
  ctx.stroke();
}

function poly(p: Pen, pts: ReadonlyArray<readonly [number, number]>, fill: string, stroke?: string): void {
  const { ctx } = p;
  ctx.beginPath();
  pts.forEach(([x, y], n) => (n === 0 ? ctx.moveTo(p.X(x), p.Y(y)) : ctx.lineTo(p.X(x), p.Y(y))));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 0.6 * p.k;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

/** A body lit from above-left: light back, darker belly. */
function bodyFill(p: Pen, cy: number, ry: number, light: string, dark: string): CanvasGradient {
  const g = p.ctx.createLinearGradient(0, p.Y(cy - ry), 0, p.Y(cy + ry));
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  return g;
}

/** Leg swing (world units) for a pose and frame: [front near, front far, back near, back far]. */
function legSwing(pose: AnimalPose, frame: number): readonly [number, number, number, number] {
  if (pose === 'walk') return frame === 0 ? [1.6, -1.2, -1.4, 1.4] : [-1.2, 1.6, 1.4, -1.4];
  if (pose === 'run') return frame === 0 ? [4, 3, -4, -3] : [-1.5, -0.5, 1.5, 2.5];
  return [0.4, -0.3, -0.3, 0.4];
}

function legs(p: Pen, front: number, back: number, top: number, pose: AnimalPose, frame: number, width: number, near: string, far: string, hoof: string): void {
  const [fn, ff, bn, bf] = legSwing(pose, frame);
  const lift = pose === 'run' && frame === 0 ? 1.5 : 0;
  // Far legs first (darker), then near.
  line(p, front - 0.8, top, front - 0.8 + ff, -lift, width, far);
  line(p, back - 0.8, top, back - 0.8 + bf, -lift, width, far);
  line(p, front, top, front + fn, -lift, width, near);
  line(p, back, top, back + bn, -lift, width, near);
  for (const x of [front + fn, back + bn]) line(p, x - 0.2, -lift - 0.3, x + 0.5, -lift, width * 0.9, hoof);
}

function deer(p: Pen, pose: AnimalPose, frame: number): void {
  const bob = pose === 'run' ? (frame === 0 ? -1.5 : 0.5) : 0;
  const by = -17 + bob;
  legs(p, 7, -7, by + 3, pose, frame, 1.5, '#6e4426', '#4e2f1a', '#2a1a10');
  ellipse(p, -10.5, by - 2, 1.6, 1.2, '#f2ece0'); // white tail
  ellipse(p, 0, by, 11, 5.6, bodyFill(p, by, 5.6, '#a26a3c', '#6c4222'), '#3a2414');
  ellipse(p, 0, by + 3.4, 7, 1.6, 'rgba(232,210,170,0.55)'); // pale belly
  const grazing = pose === 'graze';
  const nod = grazing && frame === 1 ? 1 : 0;
  const neck: [number, number, number, number] = grazing ? [7, by - 2, 12, by + 10 + nod] : [7, by - 2, 11.5, by - 10];
  line(p, neck[0], neck[1], neck[2], neck[3], 4.2, '#8e5a30');
  const hx = grazing ? 13.2 : 13;
  const hy = grazing ? by + 12.5 + nod : by - 11;
  ellipse(p, hx, hy, 3.6, 2.1, '#94603a', '#3a2414', grazing ? 0.9 : 0.25);
  ellipse(p, hx + (grazing ? 1 : 2.8), hy + (grazing ? 2.4 : 0.6), 1, 0.9, '#2a1a10'); // nose
  line(p, hx - 1.6, hy - 1.6, hx - 3.4, hy - 3.4, 1.4, '#7a4c2a'); // ear
  if (!grazing) {
    // Antlers.
    const ax = hx - 0.8;
    const ay = hy - 2;
    line(p, ax, ay, ax - 1.5, ay - 7, 0.9, '#d8c6a0');
    line(p, ax - 1, ay - 3.5, ax + 1.8, ay - 6, 0.8, '#d8c6a0');
    line(p, ax - 1.4, ay - 6, ax - 4, ay - 8, 0.8, '#d8c6a0');
    line(p, ax + 0.6, ay, ax + 1.5, ay - 6, 0.8, '#c4b28c');
  }
  ellipse(p, -3, by - 3, 4.5, 1.5, 'rgba(255,240,210,0.22)'); // back highlight
}

function goat(p: Pen, pose: AnimalPose, frame: number): void {
  const bob = pose === 'run' ? (frame === 0 ? -1.2 : 0.4) : 0;
  const by = -12 + bob;
  legs(p, 5.5, -5.5, by + 2.5, pose, frame, 1.4, '#8a8274', '#5e574c', '#2e2a26');
  ellipse(p, -8, by - 2.6, 1.2, 1.4, '#e8e2d4'); // tail up
  ellipse(p, 0, by, 8, 4.8, bodyFill(p, by, 4.8, '#ece4d2', '#a89c86'), '#5a5246');
  const grazing = pose === 'graze';
  const nod = grazing && frame === 1 ? 0.8 : 0;
  line(p, 5.5, by - 1.5, grazing ? 9.5 : 8.5, grazing ? by + 7.5 + nod : by - 7, 3.4, '#ddd4c0');
  const hx = grazing ? 10.5 : 10;
  const hy = grazing ? by + 9.5 + nod : by - 8;
  ellipse(p, hx, hy, 3, 1.9, '#e2dac8', '#5a5246', grazing ? 1 : 0.35);
  // Horns sweep back.
  const ctx = p.ctx;
  ctx.beginPath();
  ctx.moveTo(p.X(hx - 1), p.Y(hy - 1.4));
  ctx.quadraticCurveTo(p.X(hx - 4), p.Y(hy - 6.5), p.X(hx - 6.5), p.Y(hy - 3));
  ctx.lineWidth = 1.3 * p.k;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#6a5a44';
  ctx.stroke();
  if (!grazing) line(p, hx + 1.2, hy + 1.6, hx + 0.8, hy + 4, 1.1, '#bdb29c'); // beard
  ellipse(p, hx + (grazing ? 0.8 : 2.4), hy + (grazing ? 2 : 0.4), 0.7, 0.6, '#3a3430');
  ellipse(p, -2, by - 2.6, 3.5, 1.2, 'rgba(255,255,255,0.3)');
}

function boar(p: Pen, pose: AnimalPose, frame: number): void {
  const bob = pose === 'run' ? (frame === 0 ? -1 : 0.4) : 0;
  const by = -9 + bob;
  legs(p, 6, -6, by + 3.5, pose, frame, 1.8, '#3a2c24', '#261c16', '#141010');
  ellipse(p, 0, by, 10, 5.8, bodyFill(p, by, 5.8, '#5e4a3c', '#2e231c'), '#1c1410');
  // Bristly ridge along the back.
  for (let x = -6; x <= 5; x += 1.6) line(p, x, by - 5.2, x - 0.6, by - 7, 0.9, '#2a201a');
  const grazing = pose === 'graze';
  const root = grazing && frame === 1 ? 0.8 : 0;
  const hx = 10;
  const hy = by + (grazing ? 3 + root : 0.5);
  poly(p, [[hx - 3, hy - 4], [hx + 4.5, hy + 0.5 + (grazing ? 0.6 : 0)], [hx + 4.5, hy + 2.4], [hx - 3, hy + 3]], '#4a3a30', '#1c1410');
  ellipse(p, hx + 4.6, hy + 1.5, 0.9, 1.2, '#5a4236'); // snout
  line(p, hx + 2.4, hy + 2.2, hx + 3.4, hy + 0.2, 0.9, '#efe6d0'); // tusk
  line(p, hx - 1.6, hy - 3.2, hx - 2.8, hy - 5.6, 1.3, '#3a2c24'); // ear
  ellipse(p, hx + 0.4, hy - 1.2, 0.5, 0.5, '#0c0808'); // eye
  line(p, -10, by - 1, -11.5, by + 1.5, 0.7, '#2a201a'); // tail
  ellipse(p, -3, by - 3.6, 4, 1.3, 'rgba(255,235,210,0.14)');
}

/** A brown hare-like rabbit: crouched to nibble, then bounding with ears laid back. */
function rabbit(p: Pen, pose: AnimalPose, frame: number): void {
  const hop = pose === 'run' ? (frame === 0 ? -3 : -0.5) : pose === 'walk' ? (frame === 0 ? -1.4 : 0) : 0;
  const stretch = pose === 'run' && frame === 0 ? 1.25 : 1;
  const by = -3.6 + hop;
  // Hind foot and fore paw.
  ellipse(p, -2.4, -0.7 + Math.min(0, hop * 0.3), 2.2, 0.8, '#6a5440');
  line(p, 2.6, by + 2.2, 3.2 + (pose === 'run' && frame === 0 ? 1.6 : 0), -0.3 + Math.min(0, hop * 0.5), 0.9, '#7a6248');
  ellipse(p, -4.2, by - 0.6, 1.3, 1.2, '#f4efe6'); // white scut
  ellipse(p, 0, by, 4.4 * stretch, 2.9, bodyFill(p, by, 2.9, '#a88a68', '#6e5640'), '#3e3024');
  const nibble = pose === 'graze';
  const hx = 3.8 * stretch + (nibble ? 0.6 : 0);
  const hy = nibble ? by + 1.4 + (frame === 1 ? 0.5 : 0) : by - 1.6;
  ellipse(p, hx, hy, 1.9, 1.5, '#9a7c5a', '#3e3024');
  ellipse(p, hx + 1.5, hy + 0.4, 0.45, 0.4, '#3a2a22'); // nose
  ellipse(p, hx + 0.4, hy - 0.4, 0.4, 0.4, '#140e0a'); // eye
  // Long ears: up when still, laid back when running.
  const back = pose === 'run';
  line(p, hx - 0.6, hy - 1, back ? hx - 4.4 : hx - 1.2, back ? hy - 2.4 : hy - 5.2, 1, '#8e7254');
  line(p, hx - 0.1, hy - 1.1, back ? hx - 3.8 : hx - 0.2, back ? hy - 3 : hy - 5.4, 0.9, '#a2866a');
  ellipse(p, -0.8, by - 1.7, 2.2, 0.8, 'rgba(255,240,215,0.25)');
}

/** A woolly sheep: a cream fleece of tufts, dark face and legs. */
function sheep(p: Pen, pose: AnimalPose, frame: number): void {
  const bob = pose === 'run' ? (frame === 0 ? -1 : 0.3) : 0;
  const by = -10 + bob;
  legs(p, 5, -5, by + 3.4, pose, frame, 1.3, '#3a322c', '#26201c', '#141010');
  // Fleece: overlapping tufts over a base, lit from above-left.
  ellipse(p, 0, by, 8.6, 5.4, bodyFill(p, by, 5.4, '#f2ecdc', '#bdb3a0'), '#7a7064');
  for (const [x, y, r] of [[-5.5, -3, 2.2], [-2, -4.4, 2.4], [1.8, -4.2, 2.3], [5, -2.6, 2], [-6.6, 0.4, 2], [6.2, 0.6, 1.9]] as const) {
    ellipse(p, x, by + y, r, r * 0.85, y < -3 ? '#f8f4ea' : '#e6decc');
  }
  const grazing = pose === 'graze';
  const nod = grazing && frame === 1 ? 0.7 : 0;
  const hx = grazing ? 9.6 : 9.4;
  const hy = grazing ? by + 6.4 + nod : by - 2.6;
  ellipse(p, hx, hy, 2.4, 1.7, '#2e2824', '#141010', grazing ? 0.9 : 0.3);
  ellipse(p, hx - 1.6, hy - 1.2, 1.6, 1.2, '#efe8d8'); // woolly poll
  line(p, hx - 1, hy - 0.6, hx - 2.6, hy + 0.6, 1, '#2e2824'); // ear
  ellipse(p, hx + 0.6, hy - 0.4, 0.4, 0.4, '#d8c890'); // eye glint
  ellipse(p, -8.4, by + 0.4, 1.1, 1.4, '#e6decc'); // tail
}

function bird(p: Pen, pose: AnimalPose, frame: number): void {
  if (pose === 'perch') {
    const peck = frame === 1;
    line(p, -0.4, -2, -0.4, 0, 0.6, '#c88a3a');
    line(p, 0.8, -2, 0.8, 0, 0.6, '#c88a3a');
    ellipse(p, 0, -4, 4.6, 2.8, bodyFill(p, -4, 2.8, '#8a7660', '#4e4234'), '#2a2218');
    ellipse(p, -1.2, -4.4, 3, 1.6, '#6a5844'); // folded wing
    const hx = peck ? 4.6 : 4;
    const hy = peck ? -3.2 : -7;
    line(p, 2.4, -5, hx, hy, 1.8, '#2f5a3a');
    ellipse(p, hx, hy, 1.9, 1.6, '#2f6a40', '#1a2a1e');
    poly(p, [[hx + 1.4, hy - 0.4], [hx + 3.4, hy + 0.2], [hx + 1.4, hy + 0.8]], '#e0a040');
    line(p, -4.4, -4.2, -6, -5, 1.2, '#4a3e30'); // tail
    return;
  }
  // In flight: wings up, then down.
  const up = frame === 0;
  ellipse(p, 0, -1, 4.4, 1.9, bodyFill(p, -1, 1.9, '#8a7660', '#4e4234'), '#2a2218');
  line(p, 3.4, -1.6, 5.4, -2.2, 1.6, '#2f5a3a');
  ellipse(p, 5.6, -2.3, 1.5, 1.3, '#2f6a40');
  poly(p, [[6.8, -2.6], [8.6, -2.3], [6.8, -1.9]], '#e0a040');
  const tip = up ? -8 : 5.5;
  poly(p, [[-2.2, -1.6], [1.8, -1.6], [-0.5, tip], [-3.4, tip + (up ? 1.4 : -1.2)]], up ? '#7a6650' : '#5a4a3a', '#2a2218');
  line(p, -4.2, -1, -6, -1.4, 1.2, '#4a3e30');
}

const PAINTERS: Readonly<Record<Species, (p: Pen, pose: AnimalPose, frame: number) => void>> = { deer, goat, boar, bird, rabbit, sheep };

export interface AnimalAtlas {
  readonly canvas: HTMLCanvasElement;
  readonly frames: ReadonlyMap<string, readonly [number, number]>;
  readonly cellW: number;
  readonly cellH: number;
}

/** Every species' poses and frames, at `res` canvas pixels per world unit. */
export function paintAnimalAtlas(res: number): AnimalAtlas {
  const cellW = Math.ceil(ANIMAL_CELL_W * res);
  const cellH = Math.ceil(ANIMAL_CELL_H * res);
  const names: Array<[Species, AnimalPose, number]> = [];
  for (const species of Object.keys(POSES_OF) as Species[]) for (const pose of POSES_OF[species]) for (let f = 0; f < ANIMAL_FRAMES; f++) names.push([species, pose, f]);
  const cols = 6;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = Math.ceil(names.length / cols) * cellH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const frames = new Map<string, readonly [number, number]>();
  names.forEach(([species, pose, f], n) => {
    const ox = (n % cols) * cellW;
    const oy = Math.floor(n / cols) * cellH;
    frames.set(animalFrameName(species, pose, f), [ox, oy]);
    const pen: Pen = { ctx, k: res, X: (x) => ox + (ANIMAL_FOOT_X + x) * res, Y: (y) => oy + (ANIMAL_FOOT_Y + y) * res };
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, cellW, cellH);
    ctx.clip();
    // Soft contact shadow (none under a bird on the wing: the renderer draws its shadow on the ground).
    if (pose !== 'fly') {
      const r = SHADOW_RADIUS[species];
      ctx.beginPath();
      ctx.ellipse(pen.X(0), pen.Y(0), r * res, r * 0.32 * res, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20,16,10,0.28)';
      ctx.fill();
    }
    PAINTERS[species](pen, pose, f);
    ctx.restore();
  });
  return { canvas, frames, cellW, cellH };
}
