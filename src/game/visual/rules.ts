/**
 * Pure presentation rules (no Phaser, no DOM), so they can be unit-tested:
 * daylight, decorative weather, citizen poses, crop growth and the
 * architectural tier of a building. Renderers read the simulation and
 * these rules; nothing here changes the simulation.
 */

import { orientedSize, turnFootprintPoint, type BuildingRotation } from '../../engine/buildings';

// ── Daylight ─────────────────────────────────────────────────────────────

/** Sunrise and sunset as fractions of the day (0 = midnight), by season. */
export const DAYLIGHT: ReadonlyArray<readonly [number, number]> = [
  [0.25, 0.77], // spring
  [0.21, 0.82], // summer
  [0.27, 0.75], // autumn
  [0.32, 0.7], // winter
];
/** Length of dawn and dusk (fraction of a day). */
export const TWILIGHT = 0.05;
/** Darkest the night gets (alpha of the night shade). */
export const NIGHT_DARKNESS = 0.6;

export interface Lighting {
  /** 0 (full day) … NIGHT_DARKNESS (deep night): alpha of the night shade. */
  readonly darkness: number;
  /** Colour of the shade: deep blue at night, warm amber at dawn and dusk. */
  readonly tint: number;
  /** 0..1: how brightly windows and fires glow. */
  readonly glow: number;
}

export const DUSK_TINT = 0x5a3a52;
export const NIGHT_TINT = 0x0c1430;

function mixColour(a: number, b: number, t: number): number {
  const ch = (shift: number): number => Math.round(((a >> shift) & 0xff) * (1 - t) + ((b >> shift) & 0xff) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Light at a moment of the day in a season. */
export function lightingAt(dayProgress: number, season: number): Lighting {
  const [rise, set] = DAYLIGHT[((season % 4) + 4) % 4] ?? [0.25, 0.77];
  const t = ((dayProgress % 1) + 1) % 1;
  let night: number;
  if (t >= rise + TWILIGHT && t <= set - TWILIGHT) night = 0;
  else if (t < rise - TWILIGHT || t > set + TWILIGHT) night = 1;
  else if (t < (rise + set) / 2) night = 1 - (t - (rise - TWILIGHT)) / (2 * TWILIGHT);
  else night = (t - (set - TWILIGHT)) / (2 * TWILIGHT);
  night = Math.max(0, Math.min(1, night));
  // Twilight glows dusky rose and deepens smoothly into night blue.
  const toNight = night <= 0.35 ? 0 : night >= 1 ? 1 : (night - 0.35) / 0.65;
  const tint = mixColour(DUSK_TINT, NIGHT_TINT, toNight * toNight * (3 - 2 * toNight));
  return { darkness: night * NIGHT_DARKNESS, tint, glow: Math.max(0, Math.min(1, night * 1.25)) };
}

// ── Decorative weather ───────────────────────────────────────────────────

export type WeatherKind = 'clear' | 'rain' | 'snow';

export interface VisualWeather {
  readonly kind: WeatherKind;
  /** 0..1 */
  readonly intensity: number;
}

/** Chance of a wet day by season (snow in winter, rain otherwise). */
export const WET_DAY_CHANCE = [0.3, 0.15, 0.35, 0.45] as const;

function hash2(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2d);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Rain or snow for a day. Decorative only (the simulation's weather is the
 * yearly almanac and its hazards), but it follows them: no rain in a
 * drought, more in a wet year or a flood, snow in winter.
 */
export function visualWeather(day: number, season: number, seed: number, flags: { drought?: boolean; wet?: number; flood?: boolean } = {}): VisualWeather {
  if (flags.drought && season !== 3) return { kind: 'clear', intensity: 0 };
  const chance = Math.min(0.8, (WET_DAY_CHANCE[((season % 4) + 4) % 4] ?? 0.2) + (flags.wet ?? 0) + (flags.flood ? 0.3 : 0));
  const roll = hash2(seed, day);
  if (roll >= chance) return { kind: 'clear', intensity: 0 };
  const intensity = 0.35 + 0.65 * hash2(seed + 17, day);
  return { kind: season === 3 ? 'snow' : 'rain', intensity: Math.round(intensity * 100) / 100 };
}

// ── Citizen poses ────────────────────────────────────────────────────────

export const POSES = ['idle', 'walk', 'carry', 'chop', 'mine', 'farm', 'gather', 'build', 'eat', 'rest', 'sick', 'study', 'warm', 'talk', 'play', 'hunt', 'thrust', 'shoot', 'crossbow'] as const;
export type Pose = (typeof POSES)[number];

/** Frames and milliseconds per frame of each pose's animation. */
export const POSE_ANIMATION: Readonly<Record<Pose, { readonly frames: number; readonly ms: number }>> = {
  idle: { frames: 2, ms: 700 },
  walk: { frames: 4, ms: 140 },
  carry: { frames: 4, ms: 170 },
  chop: { frames: 2, ms: 320 },
  mine: { frames: 2, ms: 300 },
  farm: { frames: 2, ms: 420 },
  gather: { frames: 2, ms: 380 },
  build: { frames: 2, ms: 260 },
  eat: { frames: 2, ms: 450 },
  rest: { frames: 1, ms: 1000 },
  sick: { frames: 1, ms: 1000 },
  study: { frames: 2, ms: 900 },
  warm: { frames: 2, ms: 500 },
  talk: { frames: 2, ms: 400 },
  play: { frames: 2, ms: 220 },
  hunt: { frames: 2, ms: 600 },
  thrust: { frames: 5, ms: 100 },
  shoot: { frames: 5, ms: 120 },
  crossbow: { frames: 5, ms: 110 },
};

/** What a citizen is doing, as far as drawing is concerned. */
export interface PoseInput {
  readonly activity: string;
  readonly phase: string;
  readonly carrying: boolean;
  readonly sick: boolean;
}

const WORK_POSES: Readonly<Record<string, Pose>> = {
  chopping_wood: 'chop',
  gathering_stone: 'mine',
  farming: 'farm',
  gathering_food: 'gather',
  gathering_remains: 'gather',
  hunting: 'hunt',
  butchering: 'build',
  collecting_firewood: 'gather',
  constructing: 'build',
  crafting: 'build',
  depositing: 'gather',
  eating: 'eat',
  drinking: 'eat',
  studying: 'study',
  playing: 'play',
};

/** Guard, wind-up, release, follow-through and recovery driven by the combat clock. */
export function strikeFrame(start: number, release: number, now: number): number | null {
  if (now < start || now >= release + 4) return null;
  if (now < release) return now - start < (release - start) / 2 ? 0 : 1;
  if (now < release + 1) return 2;
  if (now < release + 2.4) return 3;
  return 4;
}

/** The pose to draw: moving people walk (or carry), working people show their trade. */
export function poseFor(c: PoseInput, moving: boolean): Pose {
  if (c.phase === 'resting') return c.sick ? 'sick' : 'rest';
  if (moving) return c.carrying ? 'carry' : c.activity === 'playing' ? 'play' : 'walk';
  if (c.sick) return 'idle';
  return WORK_POSES[c.activity] ?? 'idle';
}

/** Stages spent inside a building: eating, sleeping, by the hearth, in company, storing or fetching goods. */
const INDOOR_PHASES: ReadonlySet<string> = new Set(['eating', 'resting', 'depositing', 'loading', 'unloading']);
/** Trades worked indoors (the farmer, woodcutter and builder work out of doors). */
const INDOOR_WORK: ReadonlySet<string> = new Set(['crafting', 'studying']);

/**
 * Is the citizen inside the building at whose door they stand? Then they are
 * out of sight and not drawn. `atDoor`: standing on the access tile of a
 * finished building.
 */
export function isIndoors(c: Pick<PoseInput, 'activity' | 'phase'>, moving: boolean, atDoor: boolean): boolean {
  if (moving || !atDoor) return false;
  return INDOOR_PHASES.has(c.phase) || (c.phase === 'working' && INDOOR_WORK.has(c.activity));
}

/** Tiles a second a farmer works along a row. */
export const FIELD_WORK_SPEED = 0.12;

/**
 * Where a farmer at work is drawn: out on the field, working slowly up and
 * down a row (each farmer their own row), clear of the barn and hut. The
 * simulation keeps them at the field's door; this is presentation only.
 */
export function fieldSpot(farm: { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly rotation?: BuildingRotation }, id: number, timeMs: number): { x: number; y: number } {
  const frac = (v: number): number => v - Math.floor(v);
  const rotation = farm.rotation ?? 0;
  const { width, height } = orientedSize(farm.width, farm.height, rotation);
  const span = Math.max(0.5, width - 1.6);
  const t = frac((timeMs / 1000) * (FIELD_WORK_SPEED / (2 * span)) + frac(id * 0.37)) * 2;
  const u = t < 1 ? t : 2 - t;
  const row = 1.1 + frac(id * 0.618) * Math.max(0, height - 2.2);
  const point = turnFootprintPoint(0.8 + u * span, row, width, height, rotation);
  return { x: farm.x + point.x, y: farm.y + point.y };
}

/** Frame of a pose's animation at a time; `phase` (0..1) staggers people so they don't move in lockstep. */
export function poseFrame(pose: Pose, timeMs: number, phase: number): number {
  const a = POSE_ANIMATION[pose];
  return Math.floor(timeMs / a.ms + phase * a.frames) % a.frames;
}

// ── Crops ────────────────────────────────────────────────────────────────

/** Crop stages drawn on farms: bare earth, ploughed, sprouts, green, golden, stubble, snow. */
export const CROP_STAGES = ['bare', 'ploughed', 'sprouts', 'green', 'golden', 'stubble', 'snow'] as const;
export type CropStage = (typeof CROP_STAGES)[number];

/** Crops follow the calendar: sown in spring, ripe at the turn of summer, harvested in autumn. */
export function cropStage(season: number, day: number): CropStage {
  switch (((season % 4) + 4) % 4) {
    case 0:
      return day <= 3 ? 'ploughed' : 'sprouts';
    case 1:
      return day <= 5 ? 'green' : 'golden';
    case 2:
      return day <= 4 ? 'golden' : 'stubble';
    default:
      return day <= 2 ? 'bare' : 'snow';
  }
}

// ── Architecture by age ──────────────────────────────────────────────────

/** 0: thatch and wattle (Ages I–II); 1: clay tiles and plaster (III–IV); 2: slate and stone (V). */
export type ArchitectureTier = 0 | 1 | 2;

export function tierForAge(age: number): ArchitectureTier {
  return age >= 5 ? 2 : age >= 3 ? 1 : 0;
}

/**
 * The small addition a building gains at the second level of an art tier
 * (Age II and Age IV): a bread oven by a house, an inner pen in a ranch.
 */
export function levelAddition(type: string, level: number): boolean {
  return (type === 'house' || type === 'ranch') && level % 2 === 0;
}

/**
 * A building keeps the style of the age it was finished in, so a realm's
 * history shows in its streets; unfinished buildings follow the current age.
 * `ageTicks[n]` is the tick age n + 1 began; ages up to the current one with
 * no entry were reached at the start (a game begun in a later age).
 */
export function tierForBuilding(completedTick: number | null, ageTicks: ReadonlyArray<number | undefined>, currentAge: number): ArchitectureTier {
  if (completedTick === null) return tierForAge(currentAge);
  let age = 1;
  for (let n = 1; n < currentAge; n++) {
    const t = ageTicks[n] ?? 0;
    if (t <= completedTick) age = n + 1;
  }
  return tierForAge(age);
}

// ── Citizen appearance ───────────────────────────────────────────────────

/** Tunic colours, by trade, so work is readable at a glance (index into the sprite sheet). */
export const TUNICS = ['#7a6a52', '#5f8a3a', '#8a5a2a', '#7c7a82', '#c0702a', '#3a6ea8', '#a8343a', '#6a4a9a'] as const;
export const SKINS = ['#f0d2a8', '#d8a878', '#a8784a'] as const;
export const HAIRS = ['#3a2412', '#a8743a', '#2a1d12', '#d8b878'] as const;

const TRADE_TUNIC: Readonly<Record<string, number>> = {
  settler: 0,
  forager: 1,
  farmer: 1,
  woodcutter: 2,
  stone_gatherer: 3,
  builder: 4,
  craftsman: 4,
  scholar: 5,
  scout: 5,
  merchant: 6,
};

export interface Appearance {
  readonly tunic: number;
  readonly skin: number;
  readonly hair: number;
  readonly longHair: boolean;
}

function mix(n: number): number {
  let h = Math.imul(n ^ 0x2c1b3c6d, 0x297a2d39);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * How a citizen looks: tunic by trade (a settler's homespun until they
 * take one up), skin and hair shared within a household so families look
 * related, and a stable personal touch from their id.
 */
export function appearanceOf(c: { readonly id: number; readonly occupation: string; readonly sex: string; readonly householdId: number | null }): Appearance {
  const family = mix(c.householdId ?? c.id + 7919);
  const own = mix(c.id);
  return {
    tunic: TRADE_TUNIC[c.occupation] ?? 7,
    skin: family % SKINS.length,
    hair: (family >>> 4) % HAIRS.length,
    longHair: (c.sex === 'female') !== (own % 5 === 0),
  };
}
