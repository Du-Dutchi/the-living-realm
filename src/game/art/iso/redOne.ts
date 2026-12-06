import { FACINGS, projectPoint, type V3 } from './rig';

export const RED_CELL = { width: 156, height: 126, x: 78, y: 91 };
export const RED_FACINGS = FACINGS;
export const RED_WALK_FRAMES = 8;
export const RED_IDLE_FRAME = RED_WALK_FRAMES;
const RED_IDLE_FRAMES = 4;
export const RED_FIRST_STRIKE_FRAME = RED_IDLE_FRAME + RED_IDLE_FRAMES;
export const RED_STRIKE_FRAMES = 4;
export const RED_FRAMES = RED_FIRST_STRIKE_FRAME + RED_STRIKE_FRAMES;

export function redOneFacing(dx: number, dy: number): number {
  return (Math.round(Math.atan2(dx, dy) * RED_FACINGS / (Math.PI * 2)) + RED_FACINGS) % RED_FACINGS;
}

export function redOneFrame(distance: number, moving: boolean, age: number, strike: number, animated: boolean): number {
  if (strike >= 0 && strike < RED_STRIKE_FRAMES) return RED_FIRST_STRIKE_FRAME + (animated ? Math.floor(strike) : 0);
  if (!animated) return RED_IDLE_FRAME;
  if (moving) return Math.floor(distance * RED_WALK_FRAMES / 0.78) % RED_WALK_FRAMES;
  return RED_IDLE_FRAME + Math.floor(age / 2.5) % RED_IDLE_FRAMES;
}

type Pen = CanvasRenderingContext2D;
type Screen = ReturnType<typeof projectPoint>;
type Ramp = readonly [light: string, mid: string, dark: string];
export const RED_ONE_VARIANTS = ['raker', 'spineback', 'brute'] as const;
export type RedOneVariant = (typeof RED_ONE_VARIANTS)[number];

export const RED_ONE_ART = {
  raker: {
    name: 'Raker', height: 0.76, width: 0.82, mass: 0.86, lean: 5.2,
    skin: ['#be8b7b', '#914b45', '#512f35'], muscle: ['#da9f86', '#a15d51', '#653c43'],
    chitin: ['#c79e8b', '#78574e', '#3a3032'], bone: ['#e1c9ae', '#a68878', '#564047'],
    eye: ['#f7ecce', '#edc48d', '#e17a48'],
  },
  spineback: {
    name: 'Spineback', height: 1, width: 1, mass: 1, lean: 0,
    skin: ['#c17b6b', '#8c4147', '#442331'], muscle: ['#d79576', '#a24e4a', '#552638'],
    chitin: ['#bd8670', '#724047', '#362330'], bone: ['#ead0a3', '#ae8669', '#593840'],
    eye: ['#fff0aa', '#ffb45f', '#e56139'],
  },
  brute: {
    name: 'Brute', height: 1.18, width: 1.28, mass: 1.21, lean: -1.4,
    skin: ['#b27568', '#793842', '#3e202d'], muscle: ['#c98e78', '#813c47', '#4e2435'],
    chitin: ['#9e6870', '#643c51', '#332131'], bone: ['#e6ccb0', '#9f8278', '#56404d'],
    eye: ['#ffe3c4', '#ff8060', '#c44336'],
  },
} as const satisfies Record<RedOneVariant, {
  name: string; height: number; width: number; mass: number; lean: number;
  skin: Ramp; muscle: Ramp; chitin: Ramp; bone: Ramp; eye: Ramp;
}>;
const CLAW: Ramp = ['#c6a384', '#825c51', '#35242f'];
const CREASE = '#34202c';
const v = (s: number, f: number, z: number): V3 => ({ s, f, z });
const mix = (a: V3, b: V3, t: number): V3 => v(a.s + (b.s - a.s) * t, a.f + (b.f - a.f) * t, a.z + (b.z - a.z) * t);

interface Limb {
  readonly side: number;
  readonly hip: V3;
  readonly knee: V3;
  readonly ankle: V3;
  readonly toes: V3;
  readonly shoulder: V3;
  readonly elbow: V3;
  readonly wrist: V3;
  readonly palm: V3;
}

/** Two load-bearing legs, a forward lean and an overhand rake that settles after impact. */
function pose(frame: number) {
  const walking = frame < RED_WALK_FRAMES;
  const t = walking ? frame * Math.PI * 2 / RED_WALK_FRAMES : 0;
  const swing = Math.sin(t);
  const lift = Math.cos(t);
  const strike = frame - RED_FIRST_STRIKE_FRAME;
  const reach = [1, 0.78, 0.39, 0.11][strike] ?? 0;
  const sweep = [0.04, 0.73, 0.9, 0.27][strike] ?? 0;
  const breath = frame >= RED_IDLE_FRAME && strike < 0 ? Math.sin((frame - RED_IDLE_FRAME) * Math.PI / 2) : 0;
  const bob = walking ? (1 - swing * swing) * 1.35 : breath * 0.55;
  const crouch = reach * 3.8;
  const hips = v(swing * 0.7, -2 + reach * 2.1, 27 + bob - crouch);
  const chest = v(sweep * -2.2, 4.9 + reach * 8.2, 47 + bob - crouch);
  const neck = v(chest.s * 0.72, chest.f + 1.9, chest.z + 4.9);
  const head = v(neck.s, neck.f + 2.1, neck.z + 4.1);
  const limbs = [-1, 1].map((side): Limb => {
    const footF = side * swing * 11 + (side === -1 ? reach * 8 : -reach * 5);
    const footZ = walking ? Math.max(0, -side * lift) * 3.7 : 0;
    const wristF = 3.5 - side * swing * 6.1 + (side === 1 ? reach * 30 : -reach * 2.4);
    const wristZ = side === 1 ? 19 + bob + reach * 24 - sweep * 7 : 19 + bob + reach * 2;
    const palmS = side === 1 ? 16 - sweep * 15 - reach * 4 : -15 - reach * 1.8;
    return {
      side,
      hip: v(side * 5 + hips.s, hips.f, hips.z),
      knee: v(side * (7.1 + reach * 0.9), 4.7 + footF * 0.62, 14.2 + footZ * 0.55 - crouch * 0.45),
      ankle: v(side * (8.1 + reach), footF - 1.2, 2.8 + footZ),
      toes: v(side * (8.5 + reach), footF + 5.1, 0.9 + footZ),
      shoulder: v(chest.s + side * 11.1, chest.f + side * (swing * 0.95 + reach * 1.7), chest.z - 0.6),
      elbow: v(side === 1 ? 15.9 - sweep * 9 : -15, 1 - side * swing * 4 + (side === 1 ? reach * 22 : -reach * 4), 32.5 + bob + (side === 1 ? reach * 10 : 0)),
      wrist: v(palmS, wristF, wristZ),
      palm: v(palmS - side * 0.4, wristF + 1 + (side === 1 ? reach * 3.2 : 0), wristZ - 3.1),
    };
  });
  return { hips, chest, neck, head, limbs, reach };
}

function form(ctx: Pen, a: Screen, b: Screen, wide: number, narrow: number, ramp: Ramp, sharp = false): void {
  const length = Math.max(0.25, Math.hypot(b.x - a.x, b.y - a.y));
  const dx = (b.x - a.x) / length;
  const dy = (b.y - a.y) / length;
  const nx = dy;
  const ny = -dx;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const radius = Math.max(wide, narrow, 0.2);
  const lit = nx + ny * 0.8 < 0 ? 1 : -1;
  const fill = ctx.createLinearGradient(mx + nx * radius * lit, my + ny * radius * lit, mx - nx * radius * lit, my - ny * radius * lit);
  fill.addColorStop(0, ramp[0]);
  fill.addColorStop(0.39, ramp[1]);
  fill.addColorStop(1, ramp[2]);
  ctx.beginPath();
  ctx.moveTo(a.x + nx * wide, a.y + ny * wide);
  ctx.quadraticCurveTo(mx + nx * radius * 1.05, my + ny * radius * 1.05, b.x + nx * narrow, b.y + ny * narrow);
  ctx.quadraticCurveTo(b.x + dx * narrow, b.y + dy * narrow, b.x - nx * narrow, b.y - ny * narrow);
  ctx.quadraticCurveTo(mx - nx * radius, my - ny * radius, a.x - nx * wide, a.y - ny * wide);
  ctx.quadraticCurveTo(a.x - dx * wide, a.y - dy * wide, a.x + nx * wide, a.y + ny * wide);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (radius > 1.5 && !sharp) {
    ctx.strokeStyle = CREASE;
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }
  if (radius < 2.6 || sharp || length < 4) return;
  ctx.save();
  ctx.clip();
  for (const [offset, start, end] of [[0.61, 0.08, 0.67], [-0.09, 0.22, 0.8], [-0.52, 0.1, 0.61]] as const) {
    const shift = offset * radius * lit;
    const along = length * start;
    const finish = length * end;
    ctx.beginPath();
    ctx.moveTo(a.x + dx * along + nx * shift, a.y + dy * along + ny * shift);
    ctx.quadraticCurveTo(mx + nx * (shift + radius * 0.18), my + ny * (shift + radius * 0.18), a.x + dx * finish + nx * shift * 0.54, a.y + dy * finish + ny * shift * 0.54);
    ctx.strokeStyle = offset > 0 ? '#edb19442' : '#3a1e304f';
    ctx.lineWidth = offset > 0 ? 0.62 : 0.76;
    ctx.stroke();
  }
  ctx.restore();
}

function oval(ctx: Pen, c: Screen, rx: number, ry: number, ramp: Ramp): void {
  const light = ctx.createRadialGradient(c.x - rx * 0.32, c.y - ry * 0.48, 0, c.x, c.y, Math.max(rx, ry) * 1.1);
  light.addColorStop(0, ramp[0]);
  light.addColorStop(0.52, ramp[1]);
  light.addColorStop(1, ramp[2]);
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = light;
  ctx.fill();
}

/** An asymmetric blade with a bright cutting edge and a thicker inside curve. */
function blade(ctx: Pen, root: Screen, bend: Screen, tip: Screen, bone: Ramp): void {
  const angle = Math.atan2(bend.y - root.y, bend.x - root.x);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const edge = ctx.createLinearGradient(bend.x - nx * 4, bend.y - ny * 4, bend.x + nx * 4, bend.y + ny * 4);
  edge.addColorStop(0, bone[0]);
  edge.addColorStop(0.42, bone[1]);
  edge.addColorStop(1, bone[2]);
  ctx.beginPath();
  ctx.moveTo(root.x - nx * 2.2, root.y - ny * 2.2);
  ctx.quadraticCurveTo(bend.x - nx * 4.2, bend.y - ny * 4.2, tip.x, tip.y);
  ctx.quadraticCurveTo(bend.x + nx * 3.1, bend.y + ny * 3.1, root.x + nx * 2.2, root.y + ny * 2.2);
  ctx.closePath();
  ctx.fillStyle = edge;
  ctx.fill();
  ctx.strokeStyle = '#503237';
  ctx.lineWidth = 0.48;
  ctx.stroke();
}

export function paintRedOne(ctx: Pen, facing: number, frame: number, variant: RedOneVariant): void {
  const rig = pose(frame);
  const art = RED_ONE_ART[variant];
  const { skin: SKIN, muscle: MUSCLE, chitin: CHITIN, bone: BONE } = art;
  const raker = variant === 'raker';
  const brute = variant === 'brute';
  const P = (p: V3): Screen => projectPoint(v(p.s * art.width, p.f + art.lean * p.z / 60, p.z * art.height), facing);
  const parts: Array<{ depth: number; draw: () => void }> = [];
  const part = (p: V3, draw: () => void, bias = 0): void => { parts.push({ depth: P(p).depth + bias, draw }); };
  const limb = (a: V3, b: V3, w: number, e: number, ramp: Ramp, t = 0.5): void => {
    part(mix(a, b, t), () => form(ctx, P(a), P(b), w * art.mass, e * art.mass, ramp));
  };
  const line = (a: V3, b: V3, c: V3, width: number, color: string): void => {
    const p = P(a), bend = P(b), q = P(c);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(bend.x, bend.y, q.x, q.y);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.stroke();
  };

  ctx.save();
  ctx.translate(3.8, 1.4);
  ctx.scale(art.width, 0.44 * (0.75 + art.width * 0.25));
  const shadow = ctx.createRadialGradient(-2, 0, 0, 0, 0, 24);
  shadow.addColorStop(0, '#1c1119a0');
  shadow.addColorStop(0.53, '#1c111946');
  shadow.addColorStop(1, '#1c111900');
  ctx.fillStyle = shadow;
  ctx.fillRect(-26, -26, 52, 52);
  ctx.restore();

  const { hips, chest, neck, head, reach } = rig;
  for (const leg of rig.limbs) {
    const { side, hip, knee, ankle, toes, shoulder, elbow, wrist, palm } = leg;
    const heavy = brute && side === 1 ? 1.42 : 1;
    limb(hip, knee, 5.8, 3.3, MUSCLE);
    limb(knee, ankle, 3.5, 2.15, SKIN);
    limb(ankle, toes, 2.65, 2.0, CHITIN);
    part(toes, () => {
      for (const digit of [-1, 0, 1]) {
        const a = v(toes.s + digit * 1.1, toes.f - 0.15, toes.z + 0.8);
        const tip = v(a.s + digit * 0.48, a.f + 2.2 - Math.abs(digit) * 0.45, toes.z - 0.25);
        form(ctx, P(a), P(tip), 0.63, 0.09, CLAW, true);
      }
    }, 0.3);
    limb(shoulder, elbow, 4.7 * heavy, 2.85 * heavy, MUSCLE);
    limb(elbow, wrist, 3.25 * heavy, 2.0 * heavy, CHITIN);
    limb(wrist, palm, 2.55 * heavy, 2.8 * heavy, CHITIN, 0.72);
    if (raker) {
      const tendon = mix(elbow, wrist, 0.65);
      const root = v(tendon.s + side * 1.6, tendon.f, tendon.z + 0.65);
      const bend = v(wrist.s + side * 6.7, wrist.f + 7.7 + reach * 2.6, wrist.z - 5.1 + reach * 3.5);
      const tip = v(wrist.s + side * 3.4, wrist.f + 13.8 + reach * 4.4, wrist.z - 12.2 + reach * 8.5);
      part(mix(root, bend, 0.57), () => blade(ctx, P(root), P(bend), P(tip), BONE), 0.2);
    }
    if (brute) {
      // Overlapping plates ride over the dominant arm as the elbow bends.
      for (const fraction of [0.22, 0.46, 0.70]) {
        const joint = mix(elbow, wrist, fraction);
        const a = v(joint.s + side * 1.9, joint.f - 1.1, joint.z + 2.8);
        const b = v(joint.s + side * 3.0, joint.f + 1.5, joint.z - 1.7);
        part(joint, () => form(ctx, P(a), P(b), 3.55 * heavy, 2.0 * heavy, BONE, true), 0.65);
      }
      const shell = v(shoulder.s + side * 1.5, shoulder.f + 0.25, shoulder.z + 0.6);
      part(shell, () => {
        form(ctx, P(v(shell.s - side * 4, shell.f - 1.4, shell.z + 5.8)), P(v(shell.s + side * 4.4, shell.f + 1.4, shell.z - 4)), 4.7 * heavy, 3.5, BONE);
        line(v(shell.s - side * 2, shell.f + 1.8, shell.z + 4.7), v(shell.s + side * 2.5, shell.f + 2.6, shell.z + 0.4), v(shell.s + side * 3.4, shell.f + 1.8, shell.z - 4), 1.12, '#815c61');
      }, 0.25);
    }
    part(palm, () => {
      for (const digit of [-1, 0, 1]) {
        const base = v(palm.s + digit * 1.55 * heavy, palm.f + 0.25, palm.z - 0.4);
        const extended = side === 1 ? reach : 0;
        const knuckle = v(base.s + digit * 0.95, base.f + 1.5 + extended * 5, base.z - 3.2 + extended * 2.1);
        const tip = v(knuckle.s - digit * 0.4, knuckle.f + 1.45 + extended * 3, knuckle.z - 4.2 + Math.abs(digit) * 0.8);
        form(ctx, P(base), P(knuckle), 0.92 * heavy, 0.6 * heavy, SKIN);
        form(ctx, P(knuckle), P(tip), 0.69 * heavy, 0.03, BONE, true);
      }
    }, 0.15);
    if (variant === 'spineback') {
      for (const [i, length] of [12.2, 16.8, 11.4].entries()) {
        const spine = v(shoulder.s - side * (i * 2.6 - 0.5), shoulder.f - 3.1 - i * 1.75, shoulder.z - i * 1.4);
        const tip = v(spine.s + side * (6.5 - i * 2), spine.f - 6.5 - i * 1.5, spine.z + length);
        const bow = v(spine.s + side * 2.7, spine.f - 2.45, spine.z + length * 0.71);
        part(spine, () => blade(ctx, P(spine), P(bow), P(tip), BONE), -0.35);
      }
    }
    const ridge = mix(hip, knee, 0.75);
    const spur = v(ridge.s + side * 3.1, ridge.f + 1.2, ridge.z + 1.2);
    part(spur, () => form(ctx, P(spur), P(v(spur.s + side * 1.4, spur.f - 1.4, spur.z + 4)), 1.45, 0, CHITIN, true), 0.25);
  }

  const belly = mix(hips, chest, 0.46);
  part(mix(hips, chest, 0.58), () => {
    form(ctx, P(hips), P(belly), 7.5 * art.mass, 6.2 * art.mass, CHITIN);
    form(ctx, P(chest), P(belly), 10.9 * art.mass, 6.35 * art.mass, MUSCLE);
    for (const side of [-1, 1]) {
      for (let rib = 0; rib < 4; rib++) {
        const middle = mix(belly, chest, 0.21 + rib * 0.22);
        const span = 5.15 + rib * 1.28;
        const a = v(middle.s + side * 1.1, middle.f + 4.85, middle.z - 0.8);
        const b = v(middle.s + side * span * 0.65, middle.f + 4.45, middle.z + 0.1);
        const c = v(middle.s + side * span, middle.f + 2.4, middle.z + 1.5);
        if (P(b).depth <= P(middle).depth + 0.2) continue;
        line(a, b, c, brute ? 2.35 : 1.5, brute ? BONE[1] : '#5c303a');
        line(v(a.s, a.f, a.z + 0.6), v(b.s, b.f, b.z + 0.6), v(c.s, c.f, c.z + 0.5), brute ? 1.04 : 0.68, brute ? BONE[0] : '#d18b75');
      }
    }
    for (let vertebra = 0; vertebra < 5; vertebra++) {
      const spine = mix(hips, chest, 0.29 + vertebra * 0.155);
      const node = v(spine.s, spine.f - 4.1, spine.z + 0.3);
      if (P(node).depth > P(spine).depth + 0.15) {
        const ridge = v(node.s - 0.3, node.f - 0.8, node.z + 2.35);
        form(ctx, P(node), P(ridge), 1.55 + vertebra * 0.1, 0.27, BONE, true);
      }
    }
  });

  limb(chest, neck, 4.5, 3.55, SKIN, 0.8);
  part(head, () => {
    const crown = v(head.s, head.f - 1.05, head.z + 2.2);
    const jaw = v(head.s, head.f + 1.8 + reach * 1.05, head.z - 4.4 - reach * 0.9);
    form(ctx, P(crown), P(jaw), 5.45 * art.mass, 3.1 * art.mass, MUSCLE);
    if (brute) form(ctx, P(v(crown.s, crown.f - 1.25, crown.z + 1.9)), P(v(crown.s, crown.f + 2.5, crown.z - 2)), 5.4, 5.0, BONE);
    for (const side of [-1, 1]) {
      const base = v(head.s + side * 3.5, head.f - 1.8, head.z + 3.4);
      const tip = v(base.s + side * (brute ? 2.4 : 3), base.f - 3.1, base.z + (brute ? 2.1 : 4.1));
      if (!raker) form(ctx, P(base), P(tip), brute ? 2.7 : 1.75, 0.01, BONE, true);
      const eye = v(head.s + side * 2.3, head.f + 3.8, head.z + 0.15);
      if (P(eye).depth <= P(head).depth + 0.35) continue;
      const brow = v(eye.s + side * 0.95, eye.f - 0.39, eye.z + 1.48);
      form(ctx, P(brow), P(v(eye.s - side, eye.f + 0.37, eye.z + 0.3)), 1.25, 0.58, CHITIN);
      const socket = P(eye);
      oval(ctx, socket, 1.9, 1.31, ['#4c2b30', '#331f2c', '#251622']);
      oval(ctx, { ...socket, y: socket.y - 0.1 }, raker ? 0.76 : 0.96, 0.6, art.eye);
    }
    const mouth = v(head.s, head.f + 4.1, head.z - 2.9);
    if (P(mouth).depth > P(head).depth + 0.55) {
      form(ctx, P(mouth), P(v(jaw.s, jaw.f + 1.25, jaw.z)), 2.05, 1.2, ['#4d2931', '#2e1926', '#1e1220']);
      for (const side of [-1, 1]) {
        const fang = v(mouth.s + side * 1.25, mouth.f + 0.25, mouth.z + 0.1);
        form(ctx, P(fang), P(v(fang.s - side * 0.15, fang.f + 0.18, fang.z - 1.65)), 0.46, 0, BONE, true);
        if (raker) {
          const hinge = v(jaw.s + side * 2.25, jaw.f + 0.15, jaw.z + 0.45);
          const hook = v(hinge.s + side * 2.2, hinge.f + 2.95, hinge.z - 2.45);
          blade(ctx, P(hinge), P(hook), P(v(hook.s - side * 1.05, hook.f + 2.1, hook.z + 1.35)), BONE);
        }
      }
    }
  }, 0.18);

  parts.sort((a, b) => a.depth - b.depth);
  for (const { draw } of parts) draw();
}
