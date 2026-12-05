import { Terrain } from '../../engine';
import { terrainColours } from '../palette';
import { CORNERS, EDGE_DIRS, isWaterClass, terrainClass } from './transitions';

export const ISO_W = 128;
export const ISO_H = 64;
export const ISO_WATER_TERRAINS: readonly Terrain[] = [Terrain.DeepWater, Terrain.ShallowWater, Terrain.River, Terrain.Lake];

type Colour = readonly [number, number, number];

const MEADOW: readonly Colour[] = [[116, 149, 80], [109, 140, 74], [134, 139, 78], [214, 223, 224]];
const EARTH: readonly Colour[] = [[127, 106, 69], [131, 108, 71], [138, 105, 65], [129, 126, 107]];
const FOREST: readonly Colour[] = [[82, 108, 62], [77, 101, 56], [109, 109, 59], [181, 196, 196]];
const SAND: readonly Colour[] = [[194, 168, 124], [199, 171, 126], [185, 158, 117], [194, 187, 166]];
const WET_SAND: readonly Colour[] = [[137, 123, 92], [148, 130, 94], [136, 117, 89], [126, 136, 126]];
const WATER: readonly Colour[] = [[37, 94, 129], [47, 114, 141], [39, 104, 137], [42, 103, 134]];
const WATER_WINDS: readonly [number, number][] = [[17, 3], [19, 2], [16, -5], [14, 2]];
const TAU = Math.PI * 2;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(low: number, high: number, v: number): number {
  const t = Math.max(0, Math.min(1, (v - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function mix(a: Colour, b: Colour, t: number): Colour {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x + seed, 0x9e3779b1) ^ Math.imul(y - seed, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae3d);
  return ((h ^ (h >>> 16)) >>> 0) / 0x100000000;
}

/** Smooth periodic noise in map space. Neighbouring diamonds sample the same field at a shared edge. */
function noise(u: number, v: number, columns: number, rows: number, seed: number): number {
  const x = (u * columns) / 2;
  const y = (v * rows) / 2;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const a = ((ix % columns) + columns) % columns;
  const b = ((iy % rows) + rows) % rows;
  const c = (a + 1) % columns;
  const d = (b + 1) % rows;
  const s = smooth(0, 1, x - ix);
  const t = smooth(0, 1, y - iy);
  return lerp(lerp(hash(a, b, seed), hash(c, b, seed), s), lerp(hash(a, d, seed), hash(c, d, seed), s), t);
}

export function surfaceVariant(x: number, y: number): number {
  return (x & 1) + (y & 1) * 2;
}

interface SurfacePixel {
  readonly u: number;
  readonly v: number;
  readonly offset: number;
  readonly alpha: number;
}

const pixels: SurfacePixel[] = [];
for (let y = 0; y < ISO_H; y++) {
  for (let x = 0; x < ISO_W; x++) {
    const a = (x + 0.5 - ISO_W / 2) / ISO_W;
    const b = (y + 0.5) / ISO_H;
    const u = b + a;
    const v = b - a;
    // One pixel of bleed keeps filtered diamonds opaque at their shared edge.
    const edge = Math.min(u, v, 1 - u, 1 - v);
    if (edge < -0.03) continue;
    pixels.push({ u, v, offset: (y * ISO_W + x) * 4, alpha: smooth(-0.03, -0.006, edge) });
  }
}

interface GroundGrain {
  readonly patch: number;
  readonly mottling: number;
  readonly grit: number;
  readonly fleck: number;
  readonly slope: number;
}

const grain = Array.from({ length: 4 }, (_, variant): GroundGrain[] => pixels.map(({ u, v }) => {
  const x = u + (variant & 1);
  const y = v + (variant >> 1);
  return {
    patch: noise(x, y, 3, 3, 21) * 0.62 + noise(x, y, 7, 6, 43) * 0.38,
    mottling: noise(x, y, 22, 18, 71),
    grit: noise(x, y, 70, 62, 247),
    fleck: noise(x, y, 168, 146, 308),
    slope: noise(x + 0.035, y - 0.035, 4, 4, 153) - noise(x - 0.035, y + 0.035, 4, 4, 153),
  };
}));

function groundColour(terrain: Terrain, season: number, g: GroundGrain, stone: Colour): Colour {
  const meadow = MEADOW[season] as Colour;
  const earth = EARTH[season] as Colour;
  const forest = FOREST[season] as Colour;
  const growth = g.patch * 0.7 + g.mottling * 0.3;
  let base: Colour;
  switch (terrain) {
    case Terrain.Sand:
      base = mix(SAND[season] as Colour, WET_SAND[season] as Colour, smooth(0.45, 0.85, growth) * 0.33);
      break;
    case Terrain.FertileSoil:
      base = mix(meadow, earth, smooth(0.36, 0.75, growth) * (season === 3 ? 0.36 : 0.82) + 0.09);
      break;
    case Terrain.Forest:
    case Terrain.DenseForest:
      base = mix(forest, earth, smooth(0.44, 0.76, growth) * 0.43);
      if (terrain === Terrain.DenseForest) base = mix(base, [45, 65, 47], season === 3 ? 0.13 : 0.3);
      break;
    case Terrain.Hills:
      base = mix(meadow, earth, smooth(0.3, 0.76, growth) * 0.58 + 0.13);
      break;
    case Terrain.Mountain:
      base = mix(stone, season === 3 ? [208, 219, 218] : [106, 104, 82], smooth(0.34, 0.74, growth));
      break;
    default:
      base = mix(meadow, earth, smooth(0.49, 0.8, growth) * (season === 3 ? 0.59 : 0.35));
  }
  const depth = terrain === Terrain.Hills ? 33 : terrain === Terrain.Mountain ? 48 : 15;
  const tone = g.slope * depth + (g.patch - 0.5) * 19 + (g.mottling - 0.5) * 14 + (g.grit - 0.5) * 19 + (g.fleck - 0.5) * 23;
  return [base[0] + tone, base[1] + tone, base[2] + tone * 0.8];
}

function waterColour(style: number, season: number, u: number, v: number, phase: number): Colour {
  const base = WATER[style] as Colour;
  const [frequency, lean] = WATER_WINDS[style] as readonly [number, number];
  const x = u - v;
  const y = u + v;
  const broad = noise(x, y, 4, 5, 903);
  const swell = noise(x + phase / TAU * 2, y, 7, 13, 417);
  const texture = noise(x - phase / TAU * 2, y, 26, 46, 28);
  const wave = Math.sin(Math.PI * (y * frequency + x * lean) + swell * 6.5 - phase);
  const crest = smooth(0.45, 1, wave) * smooth(0.38, 0.79, texture) * (style === 0 ? 0.32 : 0.43);
  const reflected = broad * 15 + swell * 13 + texture * 11 + wave * 2 - 17;
  const light = mix(base, [176, 218, 223], crest);
  const cold = season === 3 ? 10 : 0;
  return [light[0] + reflected - cold * 0.5, light[1] + reflected - cold, light[2] + reflected * 0.72 - cold * 0.5];
}

export function paintIsoSurface(ctx: CanvasRenderingContext2D, ox: number, oy: number, terrain: Terrain, variant: number, season: number, phase = 0): void {
  const image = ctx.createImageData(ISO_W, ISO_H);
  const water = ISO_WATER_TERRAINS.indexOf(terrain);
  const fields = grain[variant] as GroundGrain[];
  const stoneHex = parseInt(terrainColours(terrain, season).base.slice(1), 16);
  const stone: Colour = [stoneHex >> 16, (stoneHex >> 8) & 255, stoneHex & 255];
  pixels.forEach(({ u, v, offset, alpha }, i) => {
    const colour = water < 0
      ? groundColour(terrain, season, fields[i] as GroundGrain, stone)
      : waterColour(water, season, u + (variant & 1), v + (variant >> 1), phase);
    image.data[offset] = colour[0];
    image.data[offset + 1] = colour[1];
    image.data[offset + 2] = colour[2];
    image.data[offset + 3] = alpha * 255;
  });
  ctx.putImageData(image, ox, oy);
}

const NEIGHBOURS = [...EDGE_DIRS, ...CORNERS];
const SHORE_MASKS = (1 << NEIGHBOURS.length) - 1;
export const ISO_SHORE_TILES = SHORE_MASKS * 2;

/** The neighbour mask is relative to the centre so open water and inland ground need no overlay. */
export function shoreIndexAt(at: (x: number, y: number) => number, x: number, y: number): number {
  const terrain = at(x, y);
  if (terrain < 0) return -1;
  const water = isWaterClass(terrainClass(terrain));
  let different = 0;
  NEIGHBOURS.forEach(({ dx, dy }, bit) => {
    const neighbour = at(x + dx, y + dy);
    if (neighbour >= 0 && isWaterClass(terrainClass(neighbour)) !== water) different |= 1 << bit;
  });
  return different ? (water ? SHORE_MASKS : 0) + different - 1 : -1;
}

interface ShoreWeights {
  readonly bits: readonly [number, number, number];
  readonly weights: readonly [number, number, number];
}

function shoreWeights(u: number, v: number): ShoreWeights {
  const west = u < 0.5;
  const north = v < 0.5;
  const side = smooth(0.18, 0.82, west ? 0.5 - u : u - 0.5);
  const front = smooth(0.18, 0.82, north ? 0.5 - v : v - 0.5);
  return {
    bits: [1 << (west ? 3 : 1), 1 << (north ? 0 : 2), 1 << (north ? (west ? 4 : 5) : (west ? 7 : 6))],
    weights: [side * (1 - front), front * (1 - side), side * front],
  };
}

function oppositeFraction(mask: number, { bits, weights }: ShoreWeights): number {
  return ((mask & bits[0]) ? weights[0] : 0)
    + ((mask & bits[1]) ? weights[1] : 0)
    + ((mask & bits[2]) ? weights[2] : 0);
}

/** Smooth wetness through a shared bank, sampled in the local grid of one tile. */
export function shoreWetness(index: number, u: number, v: number): number {
  const opposite = oppositeFraction(index % SHORE_MASKS + 1, shoreWeights(u, v));
  return index >= SHORE_MASKS ? 1 - opposite : opposite;
}

const shorePixels = pixels.map(({ u, v }) => {
  // Wrap at one grid unit so the small changes in bank width meet on shared edges.
  const px = u * 2;
  const py = v * 2;
  const breaks = noise(px, py, 13, 12, 177);
  const bendU = (noise(px, py, 4, 6, 413) - 0.5) * 0.16;
  const bendV = (noise(px, py, 6, 4, 63) - 0.5) * 0.16;
  return {
    ...shoreWeights(u + bendU, v + bendV),
    grain: noise(px, py, 88, 92, 712) - 0.5,
    foam: smooth(0.33, 0.76, breaks),
  };
});

export function paintIsoShore(ctx: CanvasRenderingContext2D, ox: number, oy: number, index: number, season: number): void {
  const image = ctx.createImageData(ISO_W, ISO_H);
  const sand = SAND[season] as Colour;
  const wet = WET_SAND[season] as Colour;
  const shallows: Colour = season === 3 ? [93, 139, 147] : [68, 142, 154];
  const foam: Colour = season === 3 ? [227, 234, 227] : [211, 227, 215];
  const water = index >= SHORE_MASKS;
  const mask = index % SHORE_MASKS + 1;
  pixels.forEach(({ offset, alpha }, i) => {
    const field = shorePixels[i]!;
    const other = oppositeFraction(mask, field);
    const wetness = water ? 1 - other : other;
    const opacity = water ? 1 - smooth(0.61, 0.997, wetness) : smooth(0.055, 0.37, wetness);
    if (opacity <= 0.005) return;
    const shallowness = smooth(0.51, 0.67, wetness);
    const foamWeight = (1 - smooth(0.012, 0.08, Math.abs(wetness - 0.614))) * field.foam * 0.78;
    const beach = mix(sand, wet, smooth(0.22, 0.59, wetness));
    const bank = mix(beach, shallows, shallowness);
    const colour = mix(bank, foam, foamWeight);
    const detail = field.grain * lerp(38, 12, shallowness);
    image.data[offset] = colour[0] + detail;
    image.data[offset + 1] = colour[1] + detail;
    image.data[offset + 2] = colour[2] + detail;
    image.data[offset + 3] = alpha * opacity * 255;
  });
  ctx.putImageData(image, ox, oy);
}
