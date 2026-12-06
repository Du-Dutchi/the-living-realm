import { projectPoint, type V3 } from './rig';
import { RED_FIRST_STRIKE_FRAME, RED_IDLE_FRAME, RED_WALK_FRAMES } from './redOne';

export const RED_BUG_CELL = { width: 112, height: 84, x: 56, y: 49 };
export const RED_BUG_SILHOUETTE = { width: 1.1, height: 0.46 };

type Pen = CanvasRenderingContext2D;
type Screen = ReturnType<typeof projectPoint>;
type Shell = readonly [light: string, mid: string, dark: string];

const SHELL: Shell = ['#d77868', '#8e3339', '#391f2b'];
const ABDOMEN: Shell = ['#ad504f', '#642632', '#2d1926'];
const JOINT: Shell = ['#b67b6a', '#704449', '#32202a'];
const BONE: Shell = ['#d7b89a', '#a07869', '#4d3037'];
const EYE: Shell = ['#ffedac', '#ff9038', '#8e312f'];
const point = (s: number, f: number, z: number): V3 => ({ s, f, z });

function plate(ctx: Pen, at: Screen, rx: number, ry: number, material: Shell, angle = 0): void {
  const ramp = ctx.createRadialGradient(at.x - rx * 0.27, at.y - ry * 0.42, 0, at.x, at.y, Math.max(rx, ry) * 1.1);
  ramp.addColorStop(0, material[0]);
  ramp.addColorStop(0.48, material[1]);
  ramp.addColorStop(1, material[2]);
  ctx.beginPath();
  ctx.ellipse(at.x, at.y, rx, ry, angle, 0, Math.PI * 2);
  ctx.fillStyle = ramp;
  ctx.fill();
}

function segment(ctx: Pen, a: Screen, b: Screen, width: number, tip: number, material: Shell): void {
  const length = Math.max(0.15, Math.hypot(b.x - a.x, b.y - a.y));
  const x = (a.y - b.y) / length;
  const y = (b.x - a.x) / length;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const light = (x + y * 0.7 < 0 ? 1 : -1) * width;
  const fill = ctx.createLinearGradient(mx + x * light, my + y * light, mx - x * light, my - y * light);
  fill.addColorStop(0, material[0]);
  fill.addColorStop(0.44, material[1]);
  fill.addColorStop(1, material[2]);
  ctx.beginPath();
  ctx.moveTo(a.x + x * width, a.y + y * width);
  ctx.quadraticCurveTo(mx + x * width * 0.78, my + y * width * 0.78, b.x + x * tip, b.y + y * tip);
  ctx.lineTo(b.x - x * tip, b.y - y * tip);
  ctx.quadraticCurveTo(mx - x * width * 0.73, my - y * width * 0.73, a.x - x * width, a.y - y * width);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = '#3b2028';
  ctx.lineWidth = 0.5;
  ctx.stroke();
}

/** Four planted legs carry a low, segmented shell. The jaw snaps forward during the strike. */
export function paintRedBug(ctx: Pen, facing: number, frame: number): void {
  const walking = frame < RED_WALK_FRAMES;
  const beat = walking ? frame * Math.PI * 2 / RED_WALK_FRAMES : 0;
  const breath = !walking && frame < RED_FIRST_STRIKE_FRAME ? Math.sin((frame - RED_IDLE_FRAME) * Math.PI / 2) * 0.55 : 0;
  const lunge = [1, 0.74, 0.33, 0.06][frame - RED_FIRST_STRIKE_FRAME] ?? 0;
  const P = (p: V3) => projectPoint(p, facing);
  const parts: Array<{ depth: number; draw: () => void }> = [];
  const add = (at: V3, draw: () => void, bias = 0): void => { parts.push({ depth: P(at).depth + bias, draw }); };

  ctx.save();
  ctx.translate(1.5, 1.6);
  ctx.scale(1, 0.47);
  const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
  shadow.addColorStop(0, '#1e1118ae');
  shadow.addColorStop(1, '#1e111800');
  ctx.fillStyle = shadow;
  ctx.fillRect(-27, -27, 54, 54);
  ctx.restore();

  for (const side of [-1, 1]) {
    for (const pair of [-1, 1]) {
      const phase = side * pair;
      const swing = walking ? Math.sin(beat) * phase : 0;
      const lift = walking ? Math.max(0, Math.cos(beat) * phase) * 3.9 : 0;
      const socket = point(side * 6.4, pair * 7 + lunge * 2, 12 + breath);
      const knee = point(side * 15.8, pair * 10 + swing * 3 + lunge * 2, 13.2 + lift * 0.4);
      const hoof = point(side * 20.5, pair * 15.3 + swing * 6 - (pair < 0 ? lunge * 2 : 0), lift + 0.5);
      add(knee, () => {
        segment(ctx, P(socket), P(knee), pair < 0 ? 3.26 : 2.66, 2, SHELL);
        plate(ctx, P(knee), 2.25, 2.15, JOINT);
        segment(ctx, P(knee), P(hoof), 2.33, 1.0, JOINT);
        segment(ctx, P(hoof), P(point(hoof.s + side * 1.7, hoof.f + 1.55, hoof.z - 0.48)), 1.23, 0.12, BONE);
      });
    }
  }
  const tail = point(0, -13 + lunge * 0.8, 12 + breath);
  const chest = point(0, 4.2 + lunge * 3.2, 15.3 + breath - lunge * 1.2);
  const head = point(0, 12.5 + lunge * 6, 12.7 + breath - lunge * 2.4);
  const shellAngle = Math.atan2(P(chest).y - P(tail).y, P(chest).x - P(tail).x);
  add(tail, () => plate(ctx, P(tail), 10.7, 8.3, ABDOMEN, shellAngle));
  for (const [i, f] of [-9, -4.5, 0, 4.5].entries()) {
    const centre = point(0, f + lunge * 1.3, (i < 3 ? 15.4 + i * 0.95 : 17) + breath);
    add(centre, () => {
      const at = P(centre);
      plate(ctx, at, 8.35 + i * 0.34, 6.45 + i * 0.25, SHELL, shellAngle + Math.PI / 2);
      for (const side of [-1, 1]) {
        const root = point(side * 5.5, centre.f - 0.3, centre.z + 1.7);
        const horn = point(side * (8.6 + i * 0.36), centre.f - 3.7, centre.z + (i === 2 ? 7.1 : 5));
        segment(ctx, P(root), P(horn), 1.55, 0.05, BONE);
      }
    }, i * 0.02);
  }
  add(chest, () => {
    plate(ctx, P(chest), 8.8, 6.45, ABDOMEN, shellAngle + Math.PI / 2);
    plate(ctx, P(point(0, chest.f + 2.1, chest.z + 3.2)), 5.9, 3.8, SHELL);
  }, 0.29);
  add(head, () => {
    plate(ctx, P(head), 6.9, 5.15, SHELL, shellAngle + Math.PI / 2);
    for (const side of [-1, 1]) {
      const eye = point(side * 3.5, head.f + 3.3, head.z + 1.6);
      const base = point(side * 3.2, head.f + 2.4, head.z - 1.6);
      const hook = point(side * (6.25 - lunge * 2.1), head.f + 6.9 + lunge * 2.5, head.z - 2.15);
      const tip = point(side * (3.8 - lunge * 1.8), hook.f + 1.95, hook.z + 1.5);
      if (P(eye).depth > P(head).depth + 0.28) {
        plate(ctx, P(eye), 2.15, 1.4, ABDOMEN);
        plate(ctx, P(eye), 1.13, 0.82, EYE);
      }
      segment(ctx, P(base), P(hook), 1.68, 0.95, BONE);
      segment(ctx, P(hook), P(tip), 1.05, 0.05, BONE);
    }
  }, 0.28);

  parts.sort((a, b) => a.depth - b.depth);
  for (const { draw } of parts) draw();
}
