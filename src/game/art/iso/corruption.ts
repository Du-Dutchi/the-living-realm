type Point = { readonly x: number; readonly y: number };
type Fill = string | CanvasGradient;
type Pen = CanvasRenderingContext2D;

export const RED_CELL = { width: 136, height: 106, x: 68, y: 69 };
export const SCAR_CELL = { width: 148, height: 92, x: 74, y: 55 };
export const ROOT_CELL = { width: 108, height: 56, x: 54, y: 28 };
export const RED_FACINGS = 8;
export const RED_WALK_FRAMES = 8;
export const RED_IDLE_FRAME = RED_WALK_FRAMES;
export const RED_FIRST_STRIKE_FRAME = RED_IDLE_FRAME + 1;
export const RED_FRAMES = RED_FIRST_STRIKE_FRAME + 4;
export const SCAR_FRAMES = 12;
export const ROOT_VARIANTS = 4;
export const REMAINS_FRAME = ROOT_VARIANTS * 3;

export function corruptionHash(value: number): number {
  let n = Math.imul(value ^ 0x437b1d, 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000;
}

function ellipse(ctx: Pen, x: number, y: number, w: number, h: number, fill: Fill, angle = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function polygon(ctx: Pen, points: readonly Point[], fill: Fill): void {
  ctx.beginPath();
  for (const [i, p] of points.entries()) {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function stroke(ctx: Pen, a: Point, b: Point, c: Point, d: Point, width: number, colour: string): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.bezierCurveTo(b.x, b.y, c.x, c.y, d.x, d.y);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function shade(ctx: Pen, x: number, y: number, extent: number, light: string, mid: string, dark: string): CanvasGradient {
  const colour = ctx.createLinearGradient(x - extent * 0.48, y - extent, x + extent * 0.58, y + extent * 0.65);
  colour.addColorStop(0, light);
  colour.addColorStop(0.46, mid);
  colour.addColorStop(1, dark);
  return colour;
}

function glow(ctx: Pen, x: number, y: number, radius: number, hue: string): CanvasGradient {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, hue);
  light.addColorStop(1, '#00000000');
  return light;
}

interface Cell { width: number; height: number; x: number; y: number }

function atlas(cell: Cell, columns: number, rows: number, paint: (ctx: Pen, col: number, row: number) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = cell.width * columns;
  canvas.height = cell.height * rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Corruption art requires a 2D canvas');
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      ctx.save();
      ctx.translate(col * cell.width, row * cell.height);
      ctx.beginPath();
      ctx.rect(0, 0, cell.width, cell.height);
      ctx.clip();
      ctx.translate(cell.x, cell.y);
      paint(ctx, col, row);
      ctx.restore();
    }
  }
  return canvas;
}

/** A low-slung six-legged hunter. The floor is foreshortened independently of height. */
function paintRedOne(ctx: Pen, face: number, frame: number): void {
  const angle = face * Math.PI / 4;
  const length = Math.hypot(Math.cos(angle), Math.sin(angle) * 2);
  const fx = Math.cos(angle) / length;
  const fy = Math.sin(angle) * 2 / length;
  const at = (forward: number, side: number, lift = 0): Point => ({
    x: forward * fx - side * fy,
    y: (forward * fy + side * fx) * 0.5 - lift,
  });
  const walking = frame < RED_WALK_FRAMES;
  const step = walking ? frame * Math.PI * 2 / RED_WALK_FRAMES : 0;
  const lash = [0.24, 0.86, 1, 0.42][frame - RED_FIRST_STRIKE_FRAME] ?? 0;
  const rise = Math.sin(step * 2 + 0.3) * 0.8;
  const bodyAngle = Math.atan2(fy * 0.5, fx);
  ellipse(ctx, 3, 4, 29, 13, glow(ctx, 3, 4, 28, '#14090dd0'));
  const legs = [-1, 1].flatMap((side) => [-1, 0, 1].map((row) => ({
    side, row, near: at(row * 14, side * 22).y > 0,
  })));
  const drawLeg = ({ side, row, near }: (typeof legs)[number]) => {
    const swing = walking ? Math.sin(step + (row + side) * Math.PI / 2) : 0;
    const root = at(row * 9, side * 7, 17 + rise);
    const knee = at(row * 14 + swing * 2, side * (18 - Math.abs(row)), 15);
    const foot = at(row * 17 + swing * 7, side * 23, Math.max(0, swing) * 4.5);
    const toe = at(row * 18 + swing * 7 + 4, side * 25);
    stroke(ctx, root, root, knee, knee, 7, '#201318');
    stroke(ctx, root, root, knee, knee, 4.8, near ? '#724337' : '#4b2c2b');
    stroke(ctx, knee, knee, foot, toe, 5, '#1d1117');
    stroke(ctx, knee, knee, foot, toe, 2.8, near ? '#915348' : '#583332');
    ellipse(ctx, knee.x - 0.6, knee.y - 1, 2.6, 1.8, near ? '#9f6351' : '#694339');
    stroke(ctx, foot, foot, toe, toe, 1.4, '#ba9980');
  };
  for (const leg of legs) if (!leg.near) drawLeg(leg);
  const tail = at(-21, -1, 13);
  const rump = at(-13, 0, 18 + rise);
  stroke(ctx, rump, at(-23, 1, 17), at(-28, 4, 12), at(-34, 4, 8), 4, '#49242b');
  ellipse(ctx, tail.x, tail.y, 8, 5, shade(ctx, tail.x, tail.y, 7, '#815447', '#583230', '#29171d'), bodyAngle);
  // Overlapping plates and two rows of swept-back spines.
  for (let plate = 0; plate < 5; plate++) {
    const f = -16 + plate * 5.8;
    const body = at(f, 0, 17 + Math.sin(plate / 5 * Math.PI) * 5 + rise);
    const span = 8.2 + plate * 0.75;
    ellipse(ctx, body.x, body.y + 2, 9.5, span, '#26171b', bodyAngle);
    ellipse(ctx, body.x, body.y, 8.9, span, shade(ctx, body.x, body.y, 11, '#d2a17e', '#86483c', '#342127'), bodyAngle);
    for (const side of [-1, 1]) {
      const base = at(f + 1, side * 5.8, 20 + rise);
      const end = at(f - 8, side * (10 + plate * 0.65), 29 + rise - plate * 0.4);
      polygon(ctx, [base, end, at(f + 2, side * 9, 18 + rise)], shade(ctx, end.x, end.y, 10, '#bf9c7e', '#794c40', '#40262a'));
    }
    const ridge = at(f - 1.5, -0.5, 26 + rise);
    ellipse(ctx, ridge.x, ridge.y, 2.7, 1.25, '#d29b7d', bodyAngle);
    const seam = at(f + 0.8, 2.2, 24 + rise);
    const outer = at(f - 4.4, 7.1, 22 + rise);
    stroke(ctx, ridge, seam, outer, outer, 1.2, '#462529');
    stroke(ctx, ridge, at(f - 2.2, -2, 26 + rise), seam, outer, 0.55, '#d69a78');
  }
  const head = at(15 + lash * 3, 0, 16);
  ellipse(ctx, head.x, head.y, 10.4, 7.3, shade(ctx, head.x, head.y, 9, '#c2967c', '#7d443b', '#311b24'), bodyAngle);
  const jaw = at(22 + lash * 3, 0, 13 - lash * 2);
  ellipse(ctx, jaw.x, jaw.y, 5.4, 4.5, '#29151b', bodyAngle);
  for (const side of [-1, 1]) {
    const eye = at(18 + lash * 3, side * 4.1, 18.8);
    ellipse(ctx, eye.x, eye.y, 3.9, 2.8, glow(ctx, eye.x, eye.y, 4, '#f85729d0'));
    ellipse(ctx, eye.x - 0.3, eye.y, 1.45, 0.95, '#ffa34b');
    const fang = at(22 + lash * 3, side * 3, 13);
    polygon(ctx, [fang, at(25 + lash * 3, side * 1.9, 10), at(24 + lash * 3, side * 4.1, 14)], '#c6a384');
  }
  for (const leg of legs) if (leg.near) drawLeg(leg);
  for (const side of [-1, 1]) {
    const base = at(20, side * 3.5, 13);
    const bend = at(25 + lash * 14, side * (12 + lash * 5), 10 + lash * 8);
    const hook = at(17 + lash * 27, side * (17 - lash * 8), 5 + lash * 11);
    const tip = at(13 + lash * 42, side * (10 - lash * 5), 8 + lash * 7);
    stroke(ctx, base, bend, hook, tip, 5.5, '#34161d');
    stroke(ctx, base, bend, hook, tip, 3.3, '#8e433d');
    stroke(ctx, { x: base.x - 0.6, y: base.y - 0.9 }, bend, hook, tip, 1.15, '#c57860');
  }
}

/** Eight facings, eight walk frames, a resting pose and four strike frames. */
export function paintRedOneAtlas(): HTMLCanvasElement {
  return atlas(RED_CELL, RED_FACINGS, RED_FRAMES, paintRedOne);
}

export function paintScarAtlas(): HTMLCanvasElement {
  return atlas(SCAR_CELL, SCAR_FRAMES, 1, (ctx, frame) => {
    const pulse = (Math.sin(frame * Math.PI * 2 / SCAR_FRAMES) + 1) * 0.5;
    ellipse(ctx, 0, 0, 69, 27, glow(ctx, 0, 0, 65, '#200e14ec'), -0.17);
    const edge = Array.from({ length: 18 }, (_, i) => {
      const a = i * Math.PI / 9;
      const wobble = 0.77 + corruptionHash(i + 17) * 0.3;
      return { x: Math.cos(a) * 50 * wobble, y: Math.sin(a) * 20 * wobble - Math.cos(a) * 6 };
    });
    polygon(ctx, edge, '#21151a');
    polygon(ctx, edge.map((p) => ({ x: p.x * 0.82, y: p.y * 0.68 - 1 })), shade(ctx, 0, -3, 14, '#31141e', '#0d090e', '#2b121b'));
    ellipse(ctx, 0, -1, 43, 16, glow(ctx, -1, -2, 40, '#a72a2cae'), -0.17);
    for (const [i, a] of edge.entries()) {
      const b = edge[(i + 1) % edge.length]!;
      const lift = 2 + corruptionHash(i + 37) * 13;
      const lip = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 - lift };
      const inner = { x: (a.x + b.x) * 0.37, y: (a.y + b.y) * 0.37 + 1 };
      polygon(ctx, [a, lip, b, inner], shade(ctx, lip.x, lip.y, lift + 6, '#66554b', '#35272b', '#29141c'));
      polygon(ctx, [lip, b, inner], shade(ctx, inner.x, inner.y, 11, '#392329', '#503035', '#8d3536'));
      if (i % 3 !== 0) continue;
      const spur = { x: lip.x * 1.38, y: lip.y * 0.95 + 7 };
      stroke(ctx, lip, a, b, spur, 4, '#272024');
      stroke(ctx, lip, a, b, spur, 1.35, '#755044');
    }
    const seam = [{ x: -32, y: 5 }, { x: -17, y: 5 }, { x: -9, y: 0 }, { x: 4, y: 1 }, { x: 11, y: -5 }, { x: 31, y: -9 }];
    for (let i = 1; i < seam.length; i++) {
      const a = seam[i - 1]!;
      const b = seam[i]!;
      stroke(ctx, a, a, b, b, 6 + pulse * 3, '#7f262d');
      stroke(ctx, a, a, b, b, 2.9 + pulse, '#e64a34');
      stroke(ctx, a, a, b, b, 1.15, '#ffd081');
    }
    for (let i = 0; i < 8; i++) {
      const age = ((i + frame) % SCAR_FRAMES) / SCAR_FRAMES;
      const x = (corruptionHash(i + 33) - 0.5) * 57 + age * 8;
      const y = -4 - corruptionHash(i + 97) * 12 - age * 25;
      ctx.globalAlpha = 1 - age;
      ellipse(ctx, x, y, 4.1, 4.1, glow(ctx, x, y, 5, '#ed4b36c0'));
      ellipse(ctx, x, y, 0.85, 1.35, '#ffb364');
    }
  });
}

function paintRootBed(ctx: Pen, variant: number, stage: number): void {
  const thick = stage === 2;
  const radius = 29 + stage * 7.5;
  ellipse(ctx, 1, 1, radius + 8, radius * 0.47, glow(ctx, 1, 1, radius, thick ? '#32191ef5' : stage === 1 ? '#44232cce' : '#4323238a'));
  const seed = variant * 89;
  if (thick) {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + variant;
      const x = Math.cos(a) * (14 + corruptionHash(seed + i) * 18);
      const y = Math.sin(a) * 11;
      ellipse(ctx, x, y, 21, 9, glow(ctx, x, y, 20, '#49212cca'), a * 0.12);
    }
  }
  for (let i = 0; i < 4 + stage * 2; i++) {
    const angle = i * 2.4 + variant * 0.5;
    const reach = radius * (0.55 + corruptionHash(seed + i + 37) * 0.4);
    const a = { x: Math.cos(angle) * 4, y: Math.sin(angle) * 2 };
    const b = { x: Math.cos(angle - 0.42) * reach * 0.35, y: Math.sin(angle - 0.42) * reach * 0.22 };
    const c = { x: Math.cos(angle + 0.45) * reach * 0.74, y: Math.sin(angle + 0.45) * reach * 0.38 };
    const d = { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach * 0.42 };
    stroke(ctx, a, b, c, d, 2.2 + stage * 1.15, '#29171d');
    stroke(ctx, { x: a.x, y: a.y - 0.5 }, b, c, d, 1.1 + stage * 0.7, thick ? '#794047' : '#75413f');
    const branch = { x: c.x * 0.75, y: c.y * 0.65 };
    const tip = { x: c.x * 1.12 - Math.sin(angle) * 5, y: c.y + Math.cos(angle) * 4 };
    stroke(ctx, branch, c, c, tip, thick ? 1.3 : 0.75, '#8e4b48');
  }
  for (let i = 0; i < 12 + stage * 12; i++) {
    const angle = corruptionHash(seed + i * 9) * Math.PI * 2;
    const distance = Math.sqrt(corruptionHash(seed + i * 9 + 4));
    const x = Math.cos(angle) * distance * radius;
    const y = Math.sin(angle) * distance * radius * 0.38;
    const w = 1.2 + corruptionHash(seed + i + 176) * (1.5 + stage * 1.75);
    ellipse(ctx, x + 1, y + 1.4, w + 1.3, w * 0.47 + 0.6, '#25141a86', angle * 0.3);
    ellipse(ctx, x, y, w, w * 0.49, shade(ctx, x, y, w + 2, '#a46554', '#5b2d32', '#2e1a20'), angle * 0.3);
    if (thick && i % 6 === 0) {
      ellipse(ctx, x - 0.7, y - 1.6, w * 0.45, w * 0.23, '#ba6b59aa');
    }
  }
}

export function paintRootAtlas(): HTMLCanvasElement {
  return atlas(ROOT_CELL, REMAINS_FRAME + 1, 1, (ctx, frame) => {
    if (frame !== REMAINS_FRAME) {
      paintRootBed(ctx, frame % ROOT_VARIANTS, Math.floor(frame / ROOT_VARIANTS));
      return;
    }
    ellipse(ctx, 2, 3, 27, 12, glow(ctx, 2, 3, 26, '#391420e0'));
    for (let i = 0; i < 9; i++) {
      const x = Math.cos(i * 2.4) * (4 + i * 1.45);
      const y = Math.sin(i * 2.4) * (3 + i * 0.6);
      ellipse(ctx, x, y, 5.5, 3.2, shade(ctx, x, y, 6, '#bd6c60', '#7f3340', '#371828'), i);
      ellipse(ctx, x - 1.2, y - 1.5, 1.9, 0.55, '#bd7463', i);
    }
  });
}
