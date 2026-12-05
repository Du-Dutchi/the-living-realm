/**
 * Procedural citizen sprites (original pixel art; see ASSETS.md). Each
 * frame is 12 × 16 px, feet on row 15, facing right (the renderer mirrors
 * for left). Two sheets: bodies (one row per tunic × skin) and hair (one
 * row per colour × style), drawn from the same pose geometry so they always
 * line up. Light comes from the upper left, like the terrain and buildings.
 */
import { HAIRS, POSE_ANIMATION, POSES, SKINS, TUNICS, type Pose } from '../visual/rules';

export const CITIZEN_W = 12;
export const CITIZEN_H = 16;

type Ctx = CanvasRenderingContext2D;

const TROUSERS = '#4a3a2a';
const SHOES = '#2a1d12';
const WOOD = '#8a5a2a';
const METAL = '#9aa0a6';
const METAL_LIGHT = '#d8dde2';
const OUTLINE = '#2b1d12';

function px(ctx: Ctx, colour: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number): string => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

/** Every pose's frames in sheet order: [pose, frame]. */
export const FRAME_ORDER: ReadonlyArray<readonly [Pose, number]> = POSES.flatMap((p) => Array.from({ length: POSE_ANIMATION[p].frames }, (_, f) => [p, f] as const));

export function frameName(pose: Pose, frame: number): string {
  return `${pose}-${frame}`;
}

interface Palette {
  readonly tunic: string;
  readonly skin: string;
}

/** Where the head is (top-left of a 4 × 4 head), for hair. */
interface Figure {
  readonly hx: number;
  readonly hy: number;
  readonly lying: boolean;
}

/** Draws one standing or lying figure with its tools; returns where the head went. */
function drawBody(ctx: Ctx, ox: number, oy: number, pose: Pose, f: number, pal: Palette): Figure {
  const p = (c: string, x: number, y: number, w = 1, h = 1): void => px(ctx, c, ox + x, oy + y, w, h);
  const tunic = pal.tunic;
  const tunicDark = shade(tunic, 0.72);
  const skin = pal.skin;

  if (pose === 'rest' || pose === 'sick') {
    // Lying on a bedroll, head to the left.
    p('rgba(0,0,0,0.25)', 1, 15, 11, 1);
    p(pose === 'sick' ? '#9a8a7a' : '#7a5a3a', 1, 13, 11, 2); // bedroll
    p(pose === 'sick' ? '#c8d0a0' : skin, 1, 10, 4, 3); // head
    p(OUTLINE, 2, 11);
    p(tunic, 5, 11, 5, 2);
    p(tunicDark, 5, 12, 5, 1);
    p(pose === 'sick' ? '#b8a898' : shade(tunic, 1.15), 6, 10, 5, 1); // blanket fold
    p(SHOES, 10, 11, 1, 2);
    return { hx: 1, hy: 9, lying: true };
  }

  const bob = (pose === 'walk' || pose === 'carry') && f % 2 === 1 ? -1 : pose === 'play' && f === 1 ? -2 : 0;
  const crouch = pose === 'gather' && f === 0 ? 2 : pose === 'farm' && f === 1 ? 1 : 0;
  const lean = (pose === 'farm' && f === 1) || (pose === 'gather' && f === 0) ? 1 : 0;
  const y0 = bob + crouch;

  // Shadow.
  p('rgba(0,0,0,0.25)', 3, 15, 6, 1);
  // Legs.
  if (pose === 'walk' || pose === 'carry') {
    if (f % 2 === 0) {
      p(TROUSERS, 3 + (f === 2 ? 1 : 0), 11 + y0, 2, 3);
      p(shade(TROUSERS, 0.8), 7 - (f === 2 ? 1 : 0), 11 + y0, 2, 3);
      p(SHOES, 3 + (f === 2 ? 1 : 0), 14, 2, 1);
      p(SHOES, 7 - (f === 2 ? 1 : 0), 14, 2, 1);
    } else {
      p(TROUSERS, 4, 11 + y0, 4, 3);
      p(SHOES, 4, 14 + y0, 4, 1);
    }
  } else if (crouch > 0) {
    p(TROUSERS, 4, 12 + bob, 4, 2);
    p(SHOES, 3, 14, 5, 1);
  } else {
    p(TROUSERS, 4, 11 + y0, 2, 3);
    p(shade(TROUSERS, 0.8), 6, 11 + y0, 2, 3);
    p(SHOES, 4, 14 + y0, 4, 1);
  }
  // Tunic: shoulders, belt and a flared hem.
  p(tunic, 4, 6 + y0, 4, 4);
  p(shade(tunic, 1.18), 4, 6 + y0, 1, 3); // lit from the upper left
  p(tunicDark, 3, 10 + y0, 6, 1);
  p('#5a3a22', 4, 9 + y0, 4, 1); // belt
  // Head.
  const hx = 4 + lean;
  const hy = 1 + y0;
  p(skin, hx, hy + 1, 4, 4);
  p(shade(skin, 0.85), hx, hy + 4, 4, 1);
  const blink = pose === 'idle' && f === 1;
  p(blink ? shade(skin, 0.8) : OUTLINE, hx + 3, hy + 2);

  // Back arm.
  p(tunicDark, 3, 6 + y0, 1, 2);
  p(shade(skin, 0.85), 3, 8 + y0);

  const arm = (x: number, y: number): void => {
    p(tunic, x, y, 1, 1);
    p(skin, x, y + 1, 1, 1);
  };
  switch (pose) {
    case 'walk':
      arm(f === 0 ? 8 : f === 2 ? 7 : 8, 6 + y0 + (f === 0 ? 1 : 0));
      break;
    case 'carry':
      // A laden sack on the shoulder, steadied with one hand.
      p('#c9a46a', 1, 3 + y0, 4, 4);
      p('#a8844a', 1, 6 + y0, 4, 1);
      p('#8a6420', 3, 2 + y0, 1, 1);
      arm(8, 5 + y0);
      p(skin, 7, 4 + y0);
      break;
    case 'chop':
    case 'mine':
      if (f === 0) {
        arm(8, 4 + y0);
        p(WOOD, 9, 1 + y0, 1, 4);
        if (pose === 'chop') {
          p(METAL, 10, 0 + y0, 2, 3);
          p(METAL_LIGHT, 11, 0 + y0, 1, 1);
        } else {
          p(METAL, 7, 0 + y0, 5, 1);
          p(METAL_LIGHT, 11, 1 + y0, 1, 1);
        }
      } else {
        arm(8, 7 + y0);
        p(WOOD, 9, 9 + y0, 2, 1);
        p(WOOD, 10, 10 + y0, 1, 1);
        if (pose === 'chop') {
          p(METAL, 11, 9 + y0, 1, 3);
          p(METAL_LIGHT, 11, 11 + y0, 1, 1);
          p('#d8b878', 10, 13, 2, 2); // chips flying
        } else {
          p(METAL, 10, 11 + y0, 2, 1);
          p(METAL, 11, 12 + y0, 1, 2);
          p('#b5b0a8', 9, 14, 3, 1); // stone dust
        }
      }
      break;
    case 'thrust':
    case 'shoot':
    case 'crossbow': {
      const released = f === 2 || f === 3;
      arm(released ? 9 : 8, 6 + y0);
      if (pose === 'thrust') {
        p(WOOD, released ? 6 : 1, 7 + y0, released ? 5 : 9, 1);
        p(METAL_LIGHT, released ? 11 : 10, 7 + y0);
      } else {
        p(WOOD, 10, 5 + y0, 1, 1);
        p(WOOD, 11, 6 + y0, 1, pose === 'shoot' ? 3 : 2);
        p(WOOD, 10, 9 + y0, 1, 1);
        p(METAL_LIGHT, released ? 11 : 9, 7 + y0);
      }
      break;
    }
    case 'hunt':
      // Spear drawn back, then thrown forward.
      if (f === 0) {
        arm(8, 4 + y0);
        p(WOOD, 3, 3 + y0, 8, 1);
        p(METAL, 11, 2 + y0, 1, 3);
        p(METAL_LIGHT, 11, 3 + y0, 1, 1);
      } else {
        arm(8, 6 + y0);
        p(WOOD, 6, 6 + y0, 5, 1);
        p(METAL, 11, 5 + y0, 1, 3);
        p(METAL_LIGHT, 11, 6 + y0, 1, 1);
      }
      break;
    case 'farm':
      if (f === 0) {
        arm(8, 5 + y0);
        p(WOOD, 8, 2 + y0, 1, 3);
        p(WOOD, 9, 1 + y0, 1, 1);
        p(METAL, 9, 0 + y0, 2, 1);
      } else {
        arm(8, 7 + y0);
        p(WOOD, 9, 9 + y0, 1, 1);
        p(WOOD, 10, 10 + y0, 1, 2);
        p(METAL, 10, 12 + y0, 2, 1);
        p('#6b4f2c', 9, 14, 3, 1); // turned earth
      }
      break;
    case 'gather':
      if (f === 0) {
        arm(8, 9 + y0);
        p('#c0394a', 9, 12, 1, 1);
        p('#2f6a26', 9, 13, 3, 2);
      } else {
        arm(8, 7 + y0);
        p('#c0394a', 9, 8 + y0, 1, 1);
        p('#c9a46a', 1, 9 + y0, 3, 3); // basket on the hip
      }
      break;
    case 'build':
      if (f === 0) {
        arm(8, 4 + y0);
        p(WOOD, 9, 3 + y0, 1, 3);
        p('#5a5450', 9, 2 + y0, 2, 1);
      } else {
        arm(8, 7 + y0);
        p(WOOD, 9, 8 + y0, 2, 1);
        p('#5a5450', 11, 7 + y0, 1, 2);
        p('#c9a46a', 8, 11, 4, 1); // a plank
      }
      break;
    case 'eat':
      p('#8a5a2a', 7, 8 + y0, 3, 2); // bowl
      p('#e8c070', 7, 8 + y0, 3, 1);
      if (f === 1) {
        p(tunic, 8, 6 + y0);
        p(skin, 8, 4 + y0, 1, 2);
      } else arm(8, 6 + y0);
      break;
    case 'study':
      p('#efe4c8', 7, 7 + y0, 4, 2);
      p('#6b4a2b', 9, 7 + y0, 1, 2);
      p('#6e6660', f === 0 ? 7 : 10, 8 + y0);
      arm(8, 6 + y0);
      break;
    case 'warm':
      arm(8, 6 + y0);
      p(skin, 9, (f === 0 ? 7 : 6) + y0);
      break;
    case 'talk':
      if (f === 0) {
        p(tunic, 8, 5 + y0);
        p(skin, 9, 4 + y0);
      } else arm(8, 6 + y0);
      break;
    case 'play':
      arm(8, (f === 1 ? 4 : 6) + y0);
      break;
    default:
      arm(8, 6 + y0);
  }
  return { hx, hy, lying: false };
}

function drawHair(ctx: Ctx, ox: number, oy: number, fig: Figure, colour: string, long: boolean): void {
  const p = (x: number, y: number, w = 1, h = 1): void => px(ctx, colour, ox + x, oy + y, w, h);
  const hi = shade(colour, 1.3);
  if (fig.lying) {
    p(fig.hx, fig.hy + 1, 1, 3);
    p(fig.hx, fig.hy + 1, 3, 1);
    if (long) p(fig.hx - 1 < 0 ? 0 : fig.hx - 1, fig.hy + 2, 1, 3);
    return;
  }
  p(fig.hx, fig.hy, 4, 1);
  p(fig.hx, fig.hy + 1, 1, 2);
  px(ctx, hi, ox + fig.hx + 1, oy + fig.hy, 1, 1);
  if (long) p(fig.hx - 1 < 0 ? 0 : fig.hx - 1, fig.hy + 1, 1, 5);
}

export interface CitizenSheets {
  readonly bodies: HTMLCanvasElement;
  readonly hair: HTMLCanvasElement;
  /** Body sheet rows: tunic × skin. Hair rows: colour × style. */
  bodyRow(tunic: number, skin: number): number;
  hairRow(hair: number, long: boolean): number;
}

/** Paints both sheets (≈ 384 × 384 and 384 × 128 px). */
export function createCitizenSheets(): CitizenSheets {
  const cols = FRAME_ORDER.length;
  const bodyRows = TUNICS.length * SKINS.length;
  const hairRows = HAIRS.length * 2;
  const make = (rows: number): [HTMLCanvasElement, Ctx] => {
    const canvas = document.createElement('canvas');
    canvas.width = cols * CITIZEN_W;
    canvas.height = rows * CITIZEN_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas unavailable');
    ctx.imageSmoothingEnabled = false;
    return [canvas, ctx];
  };
  const [bodies, b] = make(bodyRows);
  const [hair, h] = make(hairRows);
  const figures = new Map<string, Figure>();
  for (let t = 0; t < TUNICS.length; t++) {
    for (let s = 0; s < SKINS.length; s++) {
      const row = t * SKINS.length + s;
      FRAME_ORDER.forEach(([pose, f], col) => {
        const fig = drawBody(b, col * CITIZEN_W, row * CITIZEN_H, pose, f, { tunic: TUNICS[t] as string, skin: SKINS[s] as string });
        figures.set(frameName(pose, f), fig);
      });
    }
  }
  for (let c = 0; c < HAIRS.length; c++) {
    for (const long of [false, true]) {
      const row = c * 2 + (long ? 1 : 0);
      FRAME_ORDER.forEach(([pose, f], col) => {
        const fig = figures.get(frameName(pose, f));
        if (fig) drawHair(h, col * CITIZEN_W, row * CITIZEN_H, fig, HAIRS[c] as string, long);
      });
    }
  }
  return {
    bodies,
    hair,
    bodyRow: (tunic, skin) => tunic * SKINS.length + skin,
    hairRow: (c, long) => c * 2 + (long ? 1 : 0),
  };
}
