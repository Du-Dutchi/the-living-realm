/**
 * Procedural placeholder pixel art for buildings, one canvas per type sized
 * to its footprint (16 px per tile). Real art will replace these behind the
 * same texture keys (`building-<type>`).
 */
import { BUILDING_DEFS, BuildingType } from '../../engine';
import { TILE_SIZE } from '../palette';
import type { ArchitectureTier, CropStage } from '../visual/rules';

type Ctx = CanvasRenderingContext2D;

function px(ctx: Ctx, colour: string, x: number, y: number, w = 1, h = 1): void {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

const WALL = '#d8c49a';
const TIMBER = '#5a3a22';
const THATCH = '#d4a645';
const THATCH_DARK = '#b8892e';
const SHADOW = 'rgba(0,0,0,0.35)';

/** A pitched thatched roof inside (x, y, w, h). */
function thatchRoof(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  for (let row = 0; row < h; row++) {
    const inset = Math.max(0, Math.round(((h - 1 - row) / h) * (w / 4)));
    px(ctx, row % 3 === 0 ? THATCH_DARK : THATCH, x + inset, y + row, w - inset * 2, 1);
  }
  px(ctx, '#8a6420', x, y + h, w, 1);
}

function timberWalls(ctx: Ctx, x: number, y: number, w: number, h: number, beams = 5): void {
  px(ctx, WALL, x, y, w, h);
  for (let bx = x; bx < x + w; bx += beams) px(ctx, TIMBER, bx, y, 1, h);
  px(ctx, TIMBER, x, y, w, 1);
  px(ctx, TIMBER, x, y + h - 1, w, 1);
}

function door(ctx: Ctx, x: number, y: number, h = 7): void {
  px(ctx, '#3a2412', x, y, 4, h);
  px(ctx, '#6a4426', x + 1, y + 1, 2, h - 1);
}

function window_(ctx: Ctx, x: number, y: number): void {
  px(ctx, '#2a1a0e', x, y, 3, 3);
  px(ctx, '#f2c45a', x + 1, y + 1, 1, 1);
}

function paintHall(ctx: Ctx, S: number): void {
  px(ctx, '#9b7e54', 1, 2, S - 2, S - 3);
  px(ctx, '#8a6d46', 3, S - 6, S - 6, 4);
  px(ctx, SHADOW, 6, 20, 40, 22);
  timberWalls(ctx, 5, 20, 38, 20, 6);
  thatchRoof(ctx, 3, 7, S - 6, 13);
  px(ctx, '#7a4f1c', 16, 6, 16, 2);
  door(ctx, 21, 29, 11);
  window_(ctx, 10, 27);
  window_(ctx, 34, 27);
  px(ctx, '#4a3a2a', 22, 3, 4, 4);
}

/** Three cottages: gabled with two windows; a low cottage with a lean-to and log pile; a hipped cottage with a vegetable garden. */
/** A small clay bread oven with its dark mouth (the level addition). */
function paintOven(ctx: Ctx, x: number, y: number): void {
  px(ctx, '#7c766c', x, y + 4, 7, 2);
  px(ctx, '#b8743e', x + 1, y + 1, 5, 3);
  px(ctx, '#b8743e', x + 2, y, 3, 1);
  px(ctx, '#d0905a', x + 2, y + 1, 2, 1);
  px(ctx, '#2a1a10', x + 3, y + 2, 2, 2);
}

function paintHouse(ctx: Ctx, variant = 0, extra = false): void {
  if (extra) {
    paintHouseBase(ctx, variant);
    paintOven(ctx, variant === 2 ? 2 : variant === 1 ? 14 : 23, 25);
    return;
  }
  paintHouseBase(ctx, variant);
}

function paintHouseBase(ctx: Ctx, variant = 0): void {
  if (variant === 1) {
    px(ctx, '#8f7a50', 1, 25, 30, 6); // yard
    px(ctx, SHADOW, 5, 16, 26, 13);
    timberWalls(ctx, 3, 16, 19, 12, 6);
    thatchRoof(ctx, 1, 6, 23, 10);
    px(ctx, '#6e6660', 5, 2, 3, 5); // chimney on the left
    door(ctx, 13, 21);
    window_(ctx, 6, 19);
    // Lean-to of planks on the right, logs stacked against it.
    px(ctx, '#7a5230', 22, 19, 8, 9);
    for (let y = 20; y < 28; y += 2) px(ctx, '#5e3e22', 22, y, 8, 1);
    px(ctx, '#5a3a22', 21, 17, 10, 2);
    for (const [lx, ly] of [[23, 26], [26, 26], [24.5, 24]] as const) {
      px(ctx, '#8a5a2a', Math.round(lx), ly, 3, 2);
      px(ctx, '#d8b878', Math.round(lx), ly, 1, 1);
    }
    return;
  }
  if (variant === 2) {
    px(ctx, '#8f7a50', 1, 25, 20, 6); // yard
    // Garden: a fenced plot of greens.
    px(ctx, '#6b4f2c', 22, 15, 9, 15);
    for (let y = 17; y < 29; y += 3) for (let x = 23; x < 30; x += 3) px(ctx, (x + y) % 2 ? '#4e7a2e' : '#6a9a3a', x, y, 2, 2);
    for (let y = 14; y < 31; y += 3) px(ctx, '#8a5a2a', 31, y, 1, 2);
    px(ctx, '#8a5a2a', 22, 30, 10, 1);
    px(ctx, SHADOW, 4, 14, 19, 14);
    timberWalls(ctx, 3, 14, 18, 13, 6);
    // Hipped roof: inset at both ends.
    for (let row = 0; row < 11; row++) {
      const inset = Math.max(1, Math.round(((10 - row) / 11) * 7));
      px(ctx, row % 3 === 0 ? THATCH_DARK : THATCH, 1 + inset, 3 + row, 22 - inset * 2, 1);
    }
    px(ctx, '#8a6420', 1, 14, 22, 1);
    door(ctx, 10, 20);
    window_(ctx, 5, 18);
    window_(ctx, 16, 18);
    return;
  }
  px(ctx, '#8f7a50', 2, 24, 28, 7); // yard
  px(ctx, SHADOW, 5, 14, 24, 16);
  timberWalls(ctx, 4, 14, 24, 14);
  thatchRoof(ctx, 2, 3, 28, 11);
  door(ctx, 14, 21);
  window_(ctx, 7, 18);
  window_(ctx, 22, 18);
  px(ctx, '#6e6660', 23, 1, 3, 4); // chimney
}

/** Fields through the year: furrows, sprouts, green rows, gold, stubble with stooks, or snow. */
/** Vegetable beds: square plots of cabbages and leeks between grass paths, the hut on the right. */
function paintVegetableFarm(ctx: Ctx, w: number, h: number, stage: CropStage): void {
  const snow = stage === 'snow';
  px(ctx, snow ? '#e6ecf0' : '#7a8a46', 0, 0, w, h);
  const leaf = stage === 'sprouts' ? '#8fd06a' : stage === 'golden' ? '#9ab83a' : stage === 'stubble' ? '#8a7a4a' : '#4e8a2e';
  for (let by = 2; by < h - 14; by += 11) {
    for (let bx = 2; bx < w - 2; bx += 12) {
      px(ctx, snow ? '#d8e0e4' : stage === 'bare' ? '#5e4428' : '#6b4f2c', bx, by, 10, 9);
      if (snow || stage === 'bare' || stage === 'ploughed') continue;
      for (let y = by + 1; y < by + 8; y += 3) {
        for (let x = bx + 1; x < bx + 9; x += 3) {
          px(ctx, leaf, x, y, 2, 2);
          if (stage === 'green' || stage === 'golden') px(ctx, '#9ad06a', x, y, 1, 1);
        }
      }
    }
  }
  px(ctx, SHADOW, w - 17, h - 13, 16, 12);
  timberWalls(ctx, w - 16, h - 10, 14, 9, 4);
  thatchRoof(ctx, w - 17, h - 16, 16, 6);
  if (snow) px(ctx, '#f2f6f8', w - 15, h - 16, 12, 1);
  door(ctx, w - 11, h - 7, 6);
  for (let x = 1; x < w - 20; x += 4) px(ctx, '#8a5a2a', x, h - 3, 1, 3);
  px(ctx, '#8a5a2a', 1, h - 2, w - 21, 1);
}

/** Fields through the year: furrows, sprouts, green rows, gold, stubble with stooks, or snow. Variant 1: vegetable beds. */
function paintFarm(ctx: Ctx, w: number, h: number, stage: CropStage = 'green', variant = 0): void {
  if (variant === 1) {
    paintVegetableFarm(ctx, w, h, stage);
    return;
  }
  const snow = stage === 'snow';
  px(ctx, snow ? '#e6ecf0' : stage === 'bare' ? '#5e4428' : '#6b4f2c', 0, 0, w, h);
  for (let y = 1; y < h - 12; y += 4) {
    px(ctx, snow ? '#c8d0d6' : '#5a4024', 0, y + 2, w, 1);
    for (let x = 2 + (y % 8); x < w - 2; x += 4) {
      switch (stage) {
        case 'sprouts':
          px(ctx, '#8fd06a', x, y + 1, 1, 1);
          break;
        case 'green':
          px(ctx, '#6fae3a', x, y, 2, 2);
          px(ctx, '#8fd06a', x, y, 1, 1);
          break;
        case 'golden':
          px(ctx, '#c9a227', x, y, 2, 2);
          px(ctx, '#f2d870', x, y - 1, 1, 2);
          break;
        case 'stubble':
          px(ctx, '#b8a060', x, y + 1, 2, 1);
          break;
        default:
          break;
      }
    }
  }
  if (stage === 'stubble') {
    // Stooks of sheaves drying in the field.
    for (const [sx, sy] of [[10, 6], [30, 10], [48, 4]] as const) {
      if (sx > w - 6 || sy > h - 16) continue;
      px(ctx, 'rgba(0,0,0,0.3)', sx, sy + 5, 5, 1);
      px(ctx, '#d8b850', sx + 1, sy, 3, 5);
      px(ctx, '#b8902e', sx + 2, sy + 1, 1, 4);
    }
  }
  // Field hut and fence.
  px(ctx, SHADOW, 3, h - 13, 16, 12);
  timberWalls(ctx, 2, h - 10, 14, 9, 4);
  thatchRoof(ctx, 1, h - 16, 16, 6);
  if (snow) px(ctx, '#f2f6f8', 4, h - 16, 12, 1);
  door(ctx, 7, h - 7, 6);
  for (let x = 20; x < w; x += 4) px(ctx, '#8a5a2a', x, h - 3, 1, 3);
  px(ctx, '#8a5a2a', 20, h - 2, w - 20, 1);
}

function paintLumberCamp(ctx: Ctx): void {
  px(ctx, '#8f7a50', 1, 2, 30, 29);
  // Lean-to.
  px(ctx, SHADOW, 3, 6, 16, 14);
  px(ctx, '#7a4f1c', 2, 4, 16, 3);
  px(ctx, '#9a6a34', 2, 7, 16, 9);
  px(ctx, TIMBER, 3, 7, 1, 12);
  px(ctx, TIMBER, 16, 7, 1, 12);
  // Log pile.
  for (let row = 0; row < 3; row++) {
    for (let n = 0; n < 4 - row; n++) {
      const x = 4 + n * 6 + row * 3;
      const y = 26 - row * 4;
      px(ctx, '#7a4f1c', x, y, 6, 4);
      px(ctx, '#d8b878', x, y + 1, 2, 2);
    }
  }
  // Chopping block and axe.
  px(ctx, '#6a4426', 24, 10, 5, 4);
  px(ctx, '#9aa0a6', 26, 7, 3, 2);
  px(ctx, '#8a5a2a', 25, 6, 1, 5);
}

function paintQuarry(ctx: Ctx): void {
  px(ctx, '#8e8a84', 1, 1, 30, 30);
  px(ctx, '#6e6a64', 3, 3, 18, 14); // cut face
  px(ctx, '#5b5752', 5, 5, 14, 10);
  px(ctx, '#a8a39b', 6, 6, 5, 3);
  px(ctx, '#a8a39b', 12, 10, 5, 3);
  // Stacked blocks.
  for (let n = 0; n < 3; n++) {
    px(ctx, '#4a4744', 4 + n * 7, 22, 6, 6);
    px(ctx, '#c8c4bc', 4 + n * 7, 21, 6, 5);
    px(ctx, '#e6e2da', 5 + n * 7, 21, 2, 1);
  }
  // Crane.
  px(ctx, '#7a4f1c', 25, 4, 2, 24);
  px(ctx, '#7a4f1c', 18, 4, 9, 2);
  px(ctx, '#3a2a1a', 19, 6, 1, 6);
}

function paintWarehouse(ctx: Ctx, w: number): void {
  px(ctx, '#8f7a50', 1, 24, w - 2, 7);
  px(ctx, SHADOW, 4, 12, w - 6, 18);
  timberWalls(ctx, 3, 12, w - 6, 16, 6);
  for (let row = 0; row < 9; row++) px(ctx, row % 2 === 0 ? '#7a5a3a' : '#8a6a46', 1, 3 + row, w - 2, 1); // plank roof
  px(ctx, '#5a3a22', 1, 12, w - 2, 1);
  px(ctx, '#3a2412', w / 2 - 5, 18, 10, 10); // wide doors
  px(ctx, '#6a4426', w / 2 - 4, 19, 3, 9);
  px(ctx, '#6a4426', w / 2 + 1, 19, 3, 9);
  // Crates outside.
  px(ctx, '#9a6a34', 5, 25, 5, 4);
  px(ctx, '#9a6a34', w - 10, 25, 5, 4);
}

function paintWell(ctx: Ctx): void {
  px(ctx, SHADOW, 3, 9, 12, 6);
  px(ctx, '#8e8a84', 2, 7, 12, 7);
  px(ctx, '#6e6a64', 2, 13, 12, 1);
  px(ctx, '#2a4a6a', 4, 8, 8, 4); // water
  px(ctx, '#7fb6dd', 5, 9, 2, 1);
  px(ctx, TIMBER, 2, 1, 1, 7);
  px(ctx, TIMBER, 13, 1, 1, 7);
  px(ctx, '#b8892e', 1, 0, 14, 2);
  px(ctx, '#3a2a1a', 7, 2, 1, 5);
}

function paintGranary(ctx: Ctx): void {
  px(ctx, '#8f7a50', 2, 26, 28, 5);
  // Stilts.
  for (const x of [6, 14, 22]) px(ctx, TIMBER, x, 22, 2, 7);
  px(ctx, SHADOW, 6, 12, 22, 14);
  timberWalls(ctx, 5, 12, 22, 11, 4);
  // Conical thatch.
  for (let row = 0; row < 11; row++) {
    const inset = Math.max(0, 10 - row);
    px(ctx, row % 3 === 0 ? THATCH_DARK : THATCH, 3 + inset, 1 + row, 26 - inset * 2, 1);
  }
  px(ctx, '#3a2412', 14, 16, 4, 6);
  px(ctx, '#e8d070', 8, 25, 3, 2); // spilled grain
}

function paintWorkshop(ctx: Ctx): void {
  px(ctx, '#8f7a50', 2, 24, 28, 7);
  px(ctx, SHADOW, 5, 13, 22, 16);
  timberWalls(ctx, 4, 13, 20, 14);
  thatchRoof(ctx, 2, 3, 24, 10);
  px(ctx, '#6e6660', 21, 0, 4, 6); // forge chimney
  px(ctx, '#c46a3a', 22, 0, 2, 1);
  door(ctx, 9, 20);
  window_(ctx, 17, 17);
  // Anvil outside.
  px(ctx, '#3a3532', 25, 24, 6, 2);
  px(ctx, '#3a3532', 27, 26, 2, 3);
  px(ctx, '#6e6660', 25, 23, 6, 1);
}

/** Market square: three stalls under striped awnings, crates and a cart. */
function paintMarket(ctx: Ctx, w: number): void {
  px(ctx, '#a6987c', 1, 14, w - 2, 17); // trodden square
  for (let i = 0; i < 18; i++) px(ctx, '#8e8268', 2 + ((i * 7) % (w - 4)), 15 + ((i * 5) % 15), 1, 1);
  const awnings = ['#c0433a', '#3a6fb0', '#c9a43a'];
  for (let k = 0; k < 3; k++) {
    const x = 2 + k * 15;
    px(ctx, SHADOW, x + 1, 10, 13, 10);
    px(ctx, TIMBER, x, 6, 1, 14); // posts
    px(ctx, TIMBER, x + 12, 6, 1, 14);
    for (let col = 0; col < 13; col++) px(ctx, col % 4 < 2 ? (awnings[k] as string) : '#efe4c8', x + col, 3, 1, 5);
    px(ctx, '#5a3a22', x, 8, 13, 1);
    px(ctx, '#8a6a46', x + 1, 15, 11, 3); // counter
    px(ctx, k === 0 ? '#e8d070' : k === 1 ? '#8e8a84' : '#7a5a3a', x + 2, 13, 4, 2); // wares
    px(ctx, k === 2 ? '#e8d070' : '#9a6a34', x + 7, 13, 3, 2);
  }
  // Crates and a barrow.
  px(ctx, '#9a6a34', 4, 24, 5, 4);
  px(ctx, '#7a5228', 4, 24, 5, 1);
  px(ctx, '#6b4a2b', w - 14, 23, 10, 4);
  px(ctx, '#2a1a0e', w - 13, 27, 2, 2);
  px(ctx, '#2a1a0e', w - 7, 27, 2, 2);
}

/** Scriptorium: a small stone hall with a slate roof, tall windows and a lectern by the door. */
function paintRanch(ctx: Ctx, w: number, h: number, extra = false): void {
  // Grazed paddock.
  px(ctx, '#6f8a3e', 1, 1, w - 2, h - 2);
  for (let k = 0; k < 90; k++) px(ctx, k % 3 === 0 ? '#5a7430' : '#86a04c', 2 + ((k * 37) % (w - 4)), 2 + ((k * 53) % (h - 4)), 1, 1);
  px(ctx, '#8a6a42', w / 2 - 6, h - 8, 14, 5); // trodden earth by the gate
  // Plank shed with a thatched roof in the back corner.
  px(ctx, SHADOW, 4, 8, 20, 12);
  px(ctx, '#9a6a34', 3, 9, 20, 10);
  for (let x = 3; x < 23; x += 4) px(ctx, '#7a5230', x, 9, 1, 10);
  thatchRoof(ctx, 2, 2, 22, 7);
  px(ctx, '#3a2412', 10, 13, 5, 6);
  // Hay rack and trough.
  px(ctx, '#d6b04a', 30, 5, 10, 6);
  px(ctx, '#b8922e', 30, 10, 10, 1);
  px(ctx, '#7a5230', 44, 6, 14, 4);
  px(ctx, '#3e6a8a', 45, 7, 12, 2);
  if (extra) {
    // The inner pen: a fenced fold on the right, its own trough and a hay bale.
    px(ctx, '#7a5230', 40, 22, w - 41, 1);
    px(ctx, '#7a5230', 40, 22, 1, 26);
    for (let x = 40; x < w - 1; x += 7) px(ctx, '#5a3a22', x, 21, 2, 3);
    for (let y = 22; y < 48; y += 7) px(ctx, '#5a3a22', 39, y, 2, 3);
    px(ctx, '#7a5230', 46, 28, 10, 3);
    px(ctx, '#3e6a8a', 47, 29, 8, 1);
    px(ctx, '#d6b04a', 44, 40, 6, 4);
    px(ctx, '#b8922e', 44, 43, 6, 1);
  }
  // Post-and-rail fence round the edge, open at the gate.
  const rail = '#7a5230';
  const post = '#5a3a22';
  px(ctx, rail, 1, 1, w - 2, 1);
  px(ctx, rail, 1, 1, 1, h - 2);
  px(ctx, rail, w - 2, 1, 1, h - 2);
  px(ctx, rail, 1, h - 2, w / 2 - 6, 1);
  px(ctx, rail, w / 2 + 8, h - 2, w / 2 - 9, 1);
  for (let x = 1; x < w - 1; x += 7) {
    px(ctx, post, x, 0, 2, 3);
    if (x < w / 2 - 6 || x > w / 2 + 7) px(ctx, post, x, h - 3, 2, 3);
  }
  for (let y = 1; y < h - 1; y += 7) {
    px(ctx, post, 0, y, 2, 3);
    px(ctx, post, w - 2, y, 2, 3);
  }
}

function paintScriptorium(ctx: Ctx): void {
  px(ctx, '#8f7a50', 2, 25, 28, 6);
  px(ctx, SHADOW, 5, 12, 23, 17);
  // Stone walls, coursed.
  px(ctx, '#9a948a', 4, 12, 22, 15);
  for (let row = 0; row < 5; row++) {
    px(ctx, '#7c766c', 4, 14 + row * 3, 22, 1);
    for (let k = 0; k < 4; k++) px(ctx, '#7c766c', 5 + ((k * 6 + row * 3) % 20), 12 + row * 3, 1, 2);
  }
  // Slate roof.
  for (let row = 0; row < 9; row++) {
    const inset = Math.max(0, 8 - row);
    px(ctx, row % 2 === 0 ? '#4a5260' : '#5c6574', 2 + inset, 3 + row, 26 - inset * 2, 1);
  }
  px(ctx, '#3a404c', 14, 1, 2, 3); // ridge cross
  px(ctx, '#3a404c', 13, 2, 4, 1);
  // Tall arched windows, lit.
  for (const x of [7, 19]) {
    px(ctx, '#2a2420', x, 15, 3, 7);
    px(ctx, '#e8c860', x + 1, 16, 1, 5);
  }
  // Door.
  px(ctx, '#3a2412', 13, 19, 4, 8);
  px(ctx, '#5a3a22', 14, 20, 2, 7);
  // Lectern with an open book.
  px(ctx, '#6a4426', 27, 22, 1, 6);
  px(ctx, '#6a4426', 25, 21, 5, 1);
  px(ctx, '#efe4c8', 25, 20, 5, 1);
  px(ctx, '#3a2a1a', 27, 20, 1, 1);
}

/** Paints the finished building for a type, in an age's style (and, for farms, a crop stage). */
export function createBuildingCanvas(type: BuildingType, tier: ArchitectureTier = 0, crop: CropStage = 'green', variant = 0, extra = false): HTMLCanvasElement {
  const def = BUILDING_DEFS[type];
  const w = def.width * TILE_SIZE;
  const h = def.height * TILE_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.imageSmoothingEnabled = false;
  switch (type) {
    case BuildingType.Fence:
    case BuildingType.Gate:
    case BuildingType.Wall: {
      const horizontal = variant === 0 || (variant & 3) !== 0;
      const wall = type === BuildingType.Wall;
      const colour = wall ? '#a49a86' : '#88633b';
      if (type === BuildingType.Gate) {
        if (horizontal) {
          px(ctx, colour, 0, 5, 5, 7);
          px(ctx, colour, 11, 5, 5, 7);
        } else {
          px(ctx, colour, 5, 0, 6, 5);
          px(ctx, colour, 5, 11, 6, 5);
        }
      } else {
        if (horizontal) px(ctx, colour, 0, 5, w, 6);
        if (variant & 12) px(ctx, colour, 5, 0, 6, h);
        px(ctx, wall ? '#c1b8a2' : '#bf9363', 6, 6, 4, 4);
      }
      break;
    }
    case BuildingType.Tower:
      px(ctx, '#50483c', 2, 3, 12, 12);
      px(ctx, '#a09882', 3, 2, 10, 10);
      px(ctx, '#68594b', 5, 4, 6, 6);
      px(ctx, '#412f29', 7, 6, 2, 2);
      break;
    case BuildingType.CommunalHall:
      paintHall(ctx, w);
      break;
    case BuildingType.House:
      paintHouse(ctx, variant, extra);
      break;
    case BuildingType.Farm:
      paintFarm(ctx, w, h, crop, variant);
      break;
    case BuildingType.LumberCamp:
      paintLumberCamp(ctx);
      break;
    case BuildingType.Quarry:
      paintQuarry(ctx);
      break;
    case BuildingType.Warehouse:
      paintWarehouse(ctx, w);
      break;
    case BuildingType.Well:
      paintWell(ctx);
      break;
    case BuildingType.Granary:
      paintGranary(ctx);
      break;
    case BuildingType.Workshop:
      paintWorkshop(ctx);
      break;
    case BuildingType.Market:
      paintMarket(ctx, w);
      break;
    case BuildingType.Scriptorium:
      paintScriptorium(ctx);
      break;
    case BuildingType.Ranch:
      paintRanch(ctx, w, h, extra);
      break;
  }
  if (tier > 0) restyle(ctx, w, h, tier);
  return canvas;
}

export const buildingTextureKey = (type: BuildingType, tier: ArchitectureTier = 0, crop?: CropStage, variant = 0, extra = false): string =>
  `building-${type}-t${tier}${crop ? `-${crop}` : ''}${variant > 0 ? `-v${variant}` : ''}${extra ? '-x' : ''}`;

/**
 * Architecture by age: the same buildings, rebuilt in the materials of
 * their time. Thatch becomes clay tiles (Commercial and Kingdom ages) and
 * then slate (Imperial); wattle and daub becomes lime plaster, then stone.
 */
const TIER_COLOURS: ReadonlyArray<Readonly<Record<string, string>>> = [
  {},
  { [THATCH]: '#b4523a', [THATCH_DARK]: '#8e3c2a', '#8a6420': '#6a2a1e', [WALL]: '#ece2c8' },
  { [THATCH]: '#5c6574', [THATCH_DARK]: '#4a5260', '#8a6420': '#3a404c', [WALL]: '#b8b2a6', [TIMBER]: '#6e6860', '#8f7a50': '#9a948a' },
];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function restyle(ctx: Ctx, w: number, h: number, tier: ArchitectureTier): void {
  const map = TIER_COLOURS[tier] ?? {};
  const pairs = Object.entries(map).map(([from, to]) => [hexToRgb(from), hexToRgb(to)] as const);
  if (pairs.length === 0) return;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if ((d[i + 3] ?? 0) < 255) continue;
    for (const [[r, g, b], to] of pairs) {
      if (d[i] === r && d[i + 1] === g && d[i + 2] === b) {
        d[i] = to[0];
        d[i + 1] = to[1];
        d[i + 2] = to[2];
        break;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * The timber frame of a building under construction: sill beams, corner
 * and middle posts, a wall plate and roof rafters, over cleared ground. The
 * finished building rises over it as the work is done.
 */
export function createSkeletonCanvas(type: BuildingType): HTMLCanvasElement {
  const def = BUILDING_DEFS[type];
  const w = def.width * TILE_SIZE;
  const h = def.height * TILE_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  const beam = '#7a4f1c';
  const lit = '#a8733a';
  px(ctx, '#8f7a50', 1, 1, w - 2, h - 2);
  px(ctx, 'rgba(0,0,0,0.15)', 1, h - 4, w - 2, 3);
  const top = Math.round(h * 0.3);
  const bottom = h - 4;
  // Sill and wall plate.
  px(ctx, beam, 3, bottom, w - 6, 2);
  px(ctx, beam, 3, top + 4, w - 6, 1);
  // Posts.
  const posts = Math.max(2, Math.round((w - 6) / 10) + 1);
  for (let k = 0; k < posts; k++) {
    const x = Math.round(3 + (k * (w - 8)) / (posts - 1));
    px(ctx, beam, x, top + 4, 2, bottom - top - 4);
    px(ctx, lit, x, top + 4, 1, bottom - top - 4);
  }
  // Braces and rafters meeting at the ridge.
  const mid = Math.round(w / 2);
  for (let k = 0; k <= top + 3; k++) {
    const t = k / (top + 3);
    px(ctx, beam, Math.round(3 + (mid - 3) * t), top + 4 - k, 1, 1);
    px(ctx, beam, Math.round(w - 4 - (w - 4 - mid) * t), top + 4 - k, 1, 1);
  }
  px(ctx, lit, mid - 1, 1, 2, 1);
  // A ladder and a stack of planks.
  px(ctx, '#9a6a34', w - 6, top + 6, 1, bottom - top - 6);
  px(ctx, '#9a6a34', w - 4, top + 6, 1, bottom - top - 6);
  for (let y = top + 7; y < bottom; y += 3) px(ctx, '#9a6a34', w - 6, y, 3, 1);
  px(ctx, '#c9a46a', 4, bottom - 3, 8, 2);
  px(ctx, '#a8844a', 4, bottom - 1, 8, 1);
  return canvas;
}

/** Where smoke rises (chimneys and forges), in pixels within the building's texture. */
export const CHIMNEYS: Readonly<Partial<Record<BuildingType, ReadonlyArray<readonly [number, number]>>>> = {
  [BuildingType.House]: [[24, 1]],
  [BuildingType.CommunalHall]: [[24, 3]],
  [BuildingType.Workshop]: [[23, 0]],
  [BuildingType.Scriptorium]: [[15, 1]],
};

/** Windows that glow at night (top-left pixel of each pane). */
export const WINDOWS: Readonly<Partial<Record<BuildingType, ReadonlyArray<readonly [number, number]>>>> = {
  [BuildingType.House]: [[8, 19], [23, 19]],
  [BuildingType.CommunalHall]: [[11, 28], [35, 28]],
  [BuildingType.Workshop]: [[18, 18]],
  [BuildingType.Scriptorium]: [[8, 16], [20, 16]],
  [BuildingType.Farm]: [],
};

/** Chimneys and windows of a building's look (cottage variants differ). */
export function lightAnchorsOf(type: BuildingType, variant: number): { chimneys: ReadonlyArray<readonly [number, number]>; windows: ReadonlyArray<readonly [number, number]> } {
  if (type === BuildingType.House && variant === 1) return { chimneys: [[6, 1]], windows: [[7, 20]] };
  if (type === BuildingType.House && variant === 2) return { chimneys: [], windows: [[6, 19], [17, 19]] };
  return { chimneys: CHIMNEYS[type] ?? [], windows: WINDOWS[type] ?? [] };
}

// ── Effect sprites ───────────────────────────────────────────────────────

function sheet(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

/** A ring of stones with a fire: 3 flicker frames of 12 × 12. */
export function createCampfireSheet(): HTMLCanvasElement {
  const [canvas, ctx] = sheet(36, 12);
  for (let f = 0; f < 3; f++) {
    const o = f * 12;
    px(ctx, 'rgba(0,0,0,0.3)', o + 1, 10, 10, 2);
    for (const [x, y] of [[1, 8], [4, 9], [7, 9], [9, 7], [2, 6]] as const) px(ctx, '#8e8a84', o + x, y, 2, 2);
    px(ctx, '#5a3a22', o + 3, 8, 6, 1);
    px(ctx, '#7a4f1c', o + 4, 7, 4, 1);
    const flames: ReadonlyArray<ReadonlyArray<readonly [number, number, number, number]>> = [
      [[5, 2, 2, 5], [4, 4, 4, 3]],
      [[6, 1, 1, 6], [4, 3, 4, 4], [3, 5, 1, 2]],
      [[5, 3, 2, 4], [4, 4, 4, 3], [8, 4, 1, 2]],
    ];
    for (const [x, y, w, h] of flames[f] ?? []) px(ctx, '#e08a50', o + x, y, w, h);
    px(ctx, '#f2c45a', o + 5, 4 + (f === 1 ? -1 : 0), 2, 3);
    px(ctx, '#fff4d6', o + 5, 6, 1, 1);
  }
  return canvas;
}

/** A post mill: tower 16 × 24 and four sail frames (24 × 24) for the Mills technology (planned). */
export function createWindmillSheet(): HTMLCanvasElement {
  const [canvas, ctx] = sheet(24 * 5, 24);
  // Tower (frame 0).
  px(ctx, 'rgba(0,0,0,0.3)', 3, 22, 18, 2);
  px(ctx, '#7a4f1c', 11, 14, 2, 9);
  px(ctx, '#5a3a22', 7, 21, 10, 2);
  px(ctx, WALL, 6, 6, 12, 10);
  px(ctx, TIMBER, 6, 6, 12, 1);
  px(ctx, TIMBER, 6, 15, 12, 1);
  px(ctx, '#ece2c8', 6, 7, 1, 8);
  for (let r = 0; r < 4; r++) px(ctx, r % 2 === 0 ? THATCH_DARK : THATCH, 6 + r, 2 + r, 12 - r * 2, 1);
  px(ctx, '#3a2412', 11, 11, 2, 4);
  // Sails: four arms at 0°, 22.5°, 45°, 67.5°.
  for (let f = 0; f < 4; f++) {
    const o = 24 * (f + 1);
    const a0 = (f * Math.PI) / 8;
    for (let arm = 0; arm < 4; arm++) {
      const a = a0 + (arm * Math.PI) / 2;
      for (let r = 1; r < 11; r++) {
        const x = Math.round(12 + Math.cos(a) * r);
        const y = Math.round(12 + Math.sin(a) * r);
        px(ctx, '#6a4426', o + x, y, 1, 1);
        if (r > 3) {
          const sx = Math.round(12 + Math.cos(a) * r - Math.sin(a) * 2);
          const sy = Math.round(12 + Math.sin(a) * r + Math.cos(a) * 2);
          px(ctx, '#efe4c8', o + sx, sy, 1, 1);
        }
      }
    }
    px(ctx, '#3a2412', o + 11, 11, 2, 2);
  }
  return canvas;
}

/** Soft round glow (window light, firelight), 32 × 32, for additive blending. */
export function createGlowCanvas(): HTMLCanvasElement {
  const [canvas, ctx] = sheet(32, 32);
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255, 210, 130, 0.9)');
  g.addColorStop(0.35, 'rgba(255, 170, 80, 0.35)');
  g.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return canvas;
}

/** Tiny particle sprites: smoke puff, leaf, raindrop, snowflake, petal (frames of 4 × 4). */
export const PARTICLE_FRAMES = ['smoke', 'leaf', 'rain', 'snow', 'petal'] as const;
export function createParticleSheet(): HTMLCanvasElement {
  const [canvas, ctx] = sheet(4 * PARTICLE_FRAMES.length, 4);
  px(ctx, '#d8d4cc', 1, 0, 2, 4);
  px(ctx, '#d8d4cc', 0, 1, 4, 2);
  px(ctx, '#ffffff', 4 + 1, 1, 2, 2); // leaf (tinted per leaf)
  px(ctx, '#ffffff', 4 + 2, 2, 1, 1);
  px(ctx, '#a6d4f2', 8 + 1, 0, 1, 4); // rain
  px(ctx, '#ffffff', 12 + 1, 1, 2, 2); // snow
  px(ctx, '#f8c8d8', 16 + 1, 1, 2, 1); // petal
  return canvas;
}
