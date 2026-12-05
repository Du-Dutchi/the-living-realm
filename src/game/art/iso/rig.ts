/**
 * Citizen figure rig (graphics Phase 06): pure, DOM-free geometry for the
 * isometric figures, so poses, facing and animation rules can be tested.
 *
 * A figure is posed in its own space: `s` to its right hand, `f` forward
 * (the way it faces), `z` up, in world pixels at 1× (an adult stands about
 * 38 px). `projectPoint` turns that into sprite pixels for one of eight
 * facings, seen from the game's 30° camera, so the same pose yields all
 * directions. The painter (`figures.ts`) draws the parts this returns.
 */
import type { Pose } from '../../visual/rules';

export interface V3 {
  readonly s: number;
  readonly f: number;
  readonly z: number;
}

/** Layers of a figure sprite: `gear` is painted in colour; the others are grey and tinted per citizen. */
export type FigureLayer = 'gear' | 'skin' | 'cloth' | 'trim' | 'hair' | 'hat';

export type ToolKind = 'axe' | 'pick' | 'hoe' | 'hammer' | 'book' | 'bowl' | 'basket' | 'spear' | 'bow' | 'crossbow';

export interface Rig {
  readonly hipL: V3;
  readonly hipR: V3;
  readonly kneeL: V3;
  readonly kneeR: V3;
  readonly footL: V3;
  readonly footR: V3;
  readonly shoulderL: V3;
  readonly shoulderR: V3;
  readonly elbowL: V3;
  readonly elbowR: V3;
  readonly handL: V3;
  readonly handR: V3;
  readonly neck: V3;
  readonly head: V3;
  readonly pelvis: V3;
  readonly chest: V3;
  /** A held tool: grip at `from`, working end at `to`. */
  readonly tool: { readonly kind: ToolKind; readonly from: V3; readonly to: V3 } | null;
  /** Lying on a bedroll (rest, sick): the body is laid along −f. */
  readonly lying: boolean;
  /** The shoulder load (carry pose): a bundle along f on the right shoulder. */
  readonly cargo: { readonly from: V3; readonly to: V3; readonly width: number } | null;
}

export const HEAD_R = 3.72;
export const FIGURE_HEIGHT = 40;

const v = (s: number, f: number, z: number): V3 => ({ s, f, z });

/** Standing defaults. */
const HIP_Z = 18;
const SHOULDER_Z = 28.6;

function base(): Mutable<Rig> {
  return {
    hipL: v(-2.2, 0, HIP_Z),
    hipR: v(2.2, 0, HIP_Z),
    kneeL: v(-2.3, 0.6, 9.4),
    kneeR: v(2.3, 0.6, 9.4),
    footL: v(-2.4, 0, 0.9),
    footR: v(2.4, 0, 0.9),
    shoulderL: v(-5.7, 0, SHOULDER_Z),
    shoulderR: v(5.7, 0, SHOULDER_Z),
    elbowL: v(-6.3, 0.4, 22.6),
    elbowR: v(6.3, 0.4, 22.6),
    handL: v(-6.1, 1.3, 16.8),
    handR: v(6.1, 1.3, 16.8),
    neck: v(0, 0, 30.8),
    head: v(0, 0.2, 35.3),
    pelvis: v(0, 0, HIP_Z),
    chest: v(0, 0, SHOULDER_Z),
    tool: null,
    lying: false,
    cargo: null,
  };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const UPPER: ReadonlyArray<keyof Rig> = ['shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'handL', 'handR', 'neck', 'head', 'chest'];

/** Leans the upper body forward (radians; negative leans back) about the hips. */
function lean(r: Mutable<Rig>, angle: number): void {
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  const tilt = (p: V3): V3 => v(p.s, p.f + (p.z - HIP_Z) * sn, HIP_Z + (p.z - HIP_Z) * c);
  for (const k of UPPER) (r as Record<string, unknown>)[k] = tilt(r[k] as V3);
  if (r.tool) r.tool = { kind: r.tool.kind, from: tilt(r.tool.from), to: tilt(r.tool.to) };
}

/** Raises or lowers the whole figure (jumps, crouches move only the upper body). */
function lift(r: Mutable<Rig>, dz: number, upperOnly = false): void {
  const keys: Array<keyof Rig> = upperOnly ? [...UPPER, 'hipL', 'hipR', 'pelvis'] : (Object.keys(r) as Array<keyof Rig>);
  for (const k of keys) {
    const p = r[k] as V3 | null | boolean | object;
    if (p && typeof p === 'object' && 'z' in p) (r as Record<string, unknown>)[k] = v((p as V3).s, (p as V3).f, (p as V3).z + dz);
  }
  if (r.tool) r.tool = { kind: r.tool.kind, from: v(r.tool.from.s, r.tool.from.f, r.tool.from.z + dz), to: v(r.tool.to.s, r.tool.to.f, r.tool.to.z + dz) };
}

function crouch(r: Mutable<Rig>, depth: number): void {
  lift(r, -depth, true);
  r.kneeL = v(-2.6, 3.2, 8.2 - depth * 0.3);
  r.kneeR = v(2.6, 3.2, 8.2 - depth * 0.3);
}

function stride(r: Mutable<Rig>, swing: number, passing: number): void {
  const liftL = Math.max(0, passing);
  const liftR = Math.max(0, -passing);
  r.footL = v(-2.3, 5 * swing, 0.9 + liftL * 2.1);
  r.footR = v(2.3, -5 * swing, 0.9 + liftR * 2.1);
  r.kneeL = v(-2.3, 2.6 * swing + 1 + liftL * 0.9, 9.4 + liftL * 0.58);
  r.kneeR = v(2.3, -2.6 * swing + 1 + liftR * 0.9, 9.4 + liftR * 0.58);
  lift(r, -0.8 * swing * swing, true);
}

/** The pose's skeleton at one animation frame. */
export function rigFor(pose: Pose, frame: number, frames = 4): Rig {
  const r = base();
  switch (pose) {
    case 'thrust': {
      const reach = [5, 0.5, 14, 11, 7][frame] ?? 5;
      const drive = frame === 2 ? 1 : frame === 3 ? 0.7 : 0;
      lean(r, frame === 1 ? -0.2 : 0.17 + drive * 0.41);
      crouch(r, 1.3 + drive * 2.4);
      r.footL = v(-3.3, 4 + drive * 6, 0.9);
      r.footR = v(3.5, -5, 0.9);
      r.kneeL = v(-3.1, 4 + drive * 5, 8.5);
      r.kneeR = v(3.4, -2.5, 8.4);
      r.elbowR = v(6.8, reach - 5, 20);
      r.handR = v(3.2, reach, 21.5);
      r.elbowL = v(-3.4, reach - 1, 21.5);
      r.handL = v(2.4, reach + 4, 22.2);
      r.tool = { kind: 'spear', from: v(3.7, reach - 12, 19.2), to: v(1.9, reach + 15, 23.6 - drive * 2.6) };
      break;
    }
    case 'shoot':
    case 'crossbow': {
      const bow = pose === 'shoot';
      const aim = frame >= 1 && frame <= 3;
      const f = aim ? 13 : 7;
      const z = aim ? 27 : 20;
      lean(r, bow ? -0.13 : frame === 2 ? -0.12 : 0.14);
      r.footL = v(-3.2, 5, 0.9);
      r.footR = v(4, -4, 0.9);
      r.kneeL = v(-3.1, 3.8, 9);
      r.kneeR = v(3.8, -1.1, 9.2);
      r.handL = v(-0.5, f, z);
      r.elbowL = v(-3.4, f * 0.55, z - 2);
      r.handR = v(bow ? 1.7 : 0.8, bow ? (frame === 1 ? 1.2 : frame === 2 ? -3.5 : f - 4) : f - 7, z - 1);
      r.elbowR = v(7.1, bow ? -2.5 : f - 10, z - 3);
      r.tool = { kind: bow ? 'bow' : 'crossbow', from: r.handR, to: r.handL };
      break;
    }
    case 'idle':
      if (frame === 1) {
        r.chest = v(0, 0, SHOULDER_Z + 0.4);
        r.head = v(0.4, 0.3, 35.6);
      }
      break;
    case 'walk':
    case 'carry': {
      const phase = frame * Math.PI * 2 / frames;
      const swing = Math.sin(phase);
      stride(r, swing, Math.cos(phase));
      if (pose === 'walk') {
        lean(r, 0.075);
        r.shoulderL = v(r.shoulderL.s, r.shoulderL.f - swing * 0.6, r.shoulderL.z);
        r.shoulderR = v(r.shoulderR.s, r.shoulderR.f + swing * 0.6, r.shoulderR.z);
        r.handL = v(-5.4, -4 * swing + 1, 17.4 + 0.6 * swing);
        r.handR = v(5.4, 4 * swing + 1, 17.4 - 0.6 * swing);
        r.elbowL = v(-5.8, -1.8 * swing + 0.4, 22.8);
        r.elbowR = v(5.8, 1.8 * swing + 0.4, 22.8);
      } else {
        // The load sits on the right shoulder, steadied with both hands.
        const z = r.shoulderR.z;
        r.elbowR = v(7.8, 2.2, z - 4.6);
        r.handR = v(6.6, 2.4, z + 1.2);
        r.elbowL = v(-3.6, 4, z - 6);
        r.handL = v(1.8, 3.6, z - 1.5);
        r.cargo = { from: v(6.4, -4.8, z + 3.2), to: v(6.4, 4.4, z + 3.2), width: 5.2 };
      }
      break;
    }
    case 'chop':
    case 'mine':
      if (frame === 0) {
        r.handR = v(0.9, -1.2, 40.5);
        r.handL = v(-0.6, -1.4, 38.4);
        r.elbowR = v(4.2, 0.4, 34.5);
        r.elbowL = v(-4.2, 0.2, 33.4);
        r.tool = { kind: pose === 'chop' ? 'axe' : 'pick', from: v(0.2, -1.3, 39.6), to: v(0.2, -8, 45) };
        lean(r, -0.12);
      } else {
        r.handR = v(0.7, 7.5, 19.5);
        r.handL = v(-0.6, 6.2, 21.5);
        r.elbowR = v(4, 4.2, 24);
        r.elbowL = v(-4, 3.6, 24.5);
        r.tool = { kind: pose === 'chop' ? 'axe' : 'pick', from: v(0.1, 6.8, 20.5), to: v(0.1, 15, pose === 'chop' ? 7 : 3) };
        lean(r, 0.32);
      }
      break;
    case 'hunt':
      // A throwing spear: drawn back over the shoulder, then cast forward.
      if (frame === 0) {
        r.handR = v(4.6, -3.5, 36);
        r.elbowR = v(7, -1.5, 30.5);
        r.handL = v(-3.2, 7, 29);
        r.elbowL = v(-5, 3.5, 25.5);
        r.tool = { kind: 'spear', from: v(4.6, -11, 34.5), to: v(4.6, 9, 38.5) };
        lean(r, -0.1);
      } else {
        r.handR = v(2.4, 8.5, 31);
        r.elbowR = v(5.2, 4.6, 29);
        r.handL = v(-4.6, -1.5, 19.5);
        r.elbowL = v(-5.6, -0.5, 24.5);
        r.tool = { kind: 'spear', from: v(2.4, 2, 31), to: v(2.4, 21, 30) };
        lean(r, 0.22);
      }
      break;
    case 'farm':
      if (frame === 0) {
        r.handR = v(0.8, 5, 27);
        r.handL = v(-0.8, 3.2, 22.5);
        r.elbowR = v(4.6, 2.6, 23);
        r.elbowL = v(-4.6, 2, 21.5);
        r.tool = { kind: 'hoe', from: v(0, 1.5, 17), to: v(0, 9.5, 33) };
        lean(r, 0.15);
      } else {
        r.handR = v(0.8, 7.2, 18.5);
        r.handL = v(-0.8, 5, 22);
        r.elbowR = v(4.4, 4, 21.5);
        r.elbowL = v(-4.4, 3, 23);
        r.tool = { kind: 'hoe', from: v(0, 1, 27), to: v(0, 15, 1.5) };
        lean(r, 0.4);
      }
      break;
    case 'gather':
      crouch(r, 6);
      lean(r, 0.35);
      r.tool = { kind: 'basket', from: v(-5.5, 5, 0), to: v(-5.5, 5, 5) };
      if (frame === 0) {
        r.handR = v(2.6, 10, 2.2);
        r.elbowR = v(4.6, 6.5, 9);
      } else {
        r.handR = v(-3.6, 6, 6.5);
        r.elbowR = v(2.5, 5.5, 11);
      }
      r.handL = v(-3, 4.5, 9.5);
      r.elbowL = v(-5.4, 2.5, 14.5);
      break;
    case 'build':
      lean(r, 0.18);
      r.handL = v(-1.2, 8, 22);
      r.elbowL = v(-4.6, 4, 21.5);
      if (frame === 0) {
        r.handR = v(4.4, 2.5, 36.5);
        r.elbowR = v(6.6, 0.8, 30.5);
        r.tool = { kind: 'hammer', from: v(4.4, 2.5, 36.5), to: v(4.2, 0.2, 41.5) };
      } else {
        r.handR = v(3.4, 8.5, 23.5);
        r.elbowR = v(6.2, 4, 24.5);
        r.tool = { kind: 'hammer', from: v(3.4, 8.5, 23.5), to: v(3.2, 13, 22.5) };
      }
      break;
    case 'eat':
      r.handL = v(-1.5, 5.2, 22.5);
      r.elbowL = v(-5.2, 2, 21.5);
      r.tool = { kind: 'bowl', from: v(-1.2, 5.6, 22.6), to: v(-1.2, 5.6, 24.5) };
      if (frame === 0) {
        r.handR = v(0.6, 5.4, 23.8);
        r.elbowR = v(5, 2.6, 21.5);
      } else {
        r.handR = v(0.9, 4.4, 33);
        r.elbowR = v(5.2, 3.2, 26.5);
      }
      break;
    case 'study':
      r.head = v(0, 1, 34.9);
      r.handL = v(-2, 6, 23.5);
      r.handR = v(2, frame === 1 ? 6.6 : 6, frame === 1 ? 25.2 : 23.5);
      r.elbowL = v(-5.4, 2.4, 22.5);
      r.elbowR = v(5.4, 2.4, 22.5);
      r.tool = { kind: 'book', from: v(0, 6.2, 24), to: v(0, 6.6, 25) };
      break;
    case 'warm': {
      crouch(r, 3);
      lean(r, 0.15);
      const w = frame === 1 ? 1.2 : 2.2;
      r.handL = v(-w, 9.5, 17);
      r.handR = v(w, 9.5, 17.6);
      r.elbowL = v(-4.8, 5, 19);
      r.elbowR = v(4.8, 5, 19.5);
      break;
    }
    case 'talk':
      if (frame === 0) {
        r.handR = v(6.4, 6.5, 29.5);
        r.elbowR = v(7.2, 2.5, 24);
      } else {
        r.handR = v(5.8, 6, 23.5);
        r.elbowR = v(6.6, 2, 23);
      }
      r.head = v(frame === 0 ? 0.5 : -0.3, 0.3, 35.3);
      break;
    case 'play':
      if (frame === 0) {
        r.handL = v(-6.5, 1, 39);
        r.handR = v(6.5, 1, 39);
        r.elbowL = v(-6.4, 0.5, 33.5);
        r.elbowR = v(6.4, 0.5, 33.5);
        r.kneeL = v(-2.6, 3, 9.6);
        r.kneeR = v(2.6, 3, 9.6);
        r.footL = v(-2.6, -0.5, 3.5);
        r.footR = v(2.6, -0.5, 3.5);
        lift(r, 4.5);
      } else {
        r.handL = v(-8.2, 1, 25);
        r.handR = v(8.2, 1, 25);
        r.elbowL = v(-7, 0.5, 26.5);
        r.elbowR = v(7, 0.5, 26.5);
      }
      break;
    case 'rest':
    case 'sick':
      return layDown(r);
  }
  return r;
}

/** Lying along −f on the ground: z (height) becomes distance along −f; f (forward) becomes height. */
function layDown(r: Mutable<Rig>): Rig {
  const lay = (p: V3): V3 => v(p.s, 19 - p.z, 1.6 + Math.max(0, p.f) * 0.5);
  const out = { ...r } as Mutable<Rig>;
  for (const k of Object.keys(r) as Array<keyof Rig>) {
    const p = r[k];
    if (p && typeof p === 'object' && 'z' in p) (out as Record<string, unknown>)[k] = lay(p as V3);
  }
  out.lying = true;
  out.tool = null;
  out.cargo = null;
  return out;
}

// ── Facing ──────────────────────────────────────────────────────────────

/** Eight facings, measured on the ground from "towards the camera" clockwise on screen: S, SE, E, NE, N, NW, W, SW. */
export const FACINGS = 8;
/** Painted facings (S … N); NW, W and SW mirror NE, E and SE. */
export const PAINTED_FACINGS = 5;

/**
 * Facing (0..7) of a movement or look direction given in tiles. Tile +x+y
 * runs straight down the screen (towards the camera) on the dimetric map.
 */
export function facingOf(dx: number, dy: number): number {
  const a = Math.atan2(dx - dy, dx + dy); // 0 = towards the camera, π/2 = screen right
  return (((Math.round(a / (Math.PI / 4)) % FACINGS) + FACINGS) % FACINGS) as number;
}

/** Which painted facing draws a facing, and whether it is mirrored. */
export function paintedFacing(facing: number): { readonly column: number; readonly flip: boolean } {
  const f = ((facing % FACINGS) + FACINGS) % FACINGS;
  return f < PAINTED_FACINGS ? { column: f, flip: false } : { column: FACINGS - f, flip: true };
}

/** Camera: 30° elevation, so heights shrink by cos 30° and depth by sin 30°. */
const COS_E = Math.cos(Math.PI / 6);
const SIN_E = 0.5;

/** Screen offset (from the feet) and depth (towards the camera) of a figure-space point at a facing. */
export function projectPoint(p: V3, facing: number): { x: number; y: number; depth: number } {
  const a = (facing * Math.PI) / 4;
  // Forward on the ground: (screen right, towards camera) = (sin a, cos a); right hand = (−cos a, sin a).
  const gx = p.s * -Math.cos(a) + p.f * Math.sin(a);
  const gt = p.s * Math.sin(a) + p.f * Math.cos(a);
  return { x: gx, y: gt * SIN_E - p.z * COS_E, depth: gt };
}

// ── Animation ───────────────────────────────────────────────────────────

/** Ground covered per walk frame (tiles): four frames make two steps of about 0.36 tiles each. */
export const STRIDE_TILES = 0.18;

/** Walk and carry frames follow the distance walked, so feet never slide whatever the speed. */
export function strideFrame(distanceTiles: number, frames: number): number {
  return Math.floor(Math.max(0, distanceTiles) * (frames / (4 * STRIDE_TILES))) % frames;
}

/** Level of detail from the figure's height on screen (px): 'full', 'simple' (no hair or hats, work held still) or 'dot'-size. */
export function figureDetail(screenHeight: number): 'full' | 'simple' {
  return screenHeight >= 14 ? 'full' : 'simple';
}

// ── Dress and load ──────────────────────────────────────────────────────

export type HatKind = 'brim' | 'hood' | 'cap';

/** Occupational headwear: straw hats in the fields, hoods in the woods and quarries, caps for builders and traders. */
export function hatFor(occupation: string): { readonly kind: HatKind; readonly colour: number } | null {
  switch (occupation) {
    case 'farmer':
    case 'forager':
      return { kind: 'brim', colour: 0xd9bb6a };
    case 'woodcutter':
      return { kind: 'hood', colour: 0x6b5a3a };
    case 'stone_gatherer':
      return { kind: 'hood', colour: 0x7a7a74 };
    case 'builder':
    case 'craftsman':
      return { kind: 'cap', colour: 0x8a5a32 };
    case 'merchant':
      return { kind: 'cap', colour: 0xa8343a };
    case 'scholar':
      return { kind: 'hood', colour: 0x2e4f80 };
    default:
      return null;
  }
}

/** Goods drawn on the shoulder (one painted load per good). */
export const CARGO_GOODS = ['food', 'wood', 'stone', 'tools', 'firewood', 'remains'] as const;
export type CargoGood = (typeof CARGO_GOODS)[number];
