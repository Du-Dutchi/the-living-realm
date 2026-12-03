/**
 * Procedural placeholder pixel art for buildings, one canvas per type sized
 * to its footprint (16 px per tile). Real art will replace these behind the
 * same texture keys (`building-<type>`).
 */
import { BUILDING_DEFS, BuildingType } from '../../engine';
import { TILE_SIZE } from '../palette';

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

function paintHouse(ctx: Ctx): void {
  px(ctx, '#8f7a50', 2, 24, 28, 7); // yard
  px(ctx, SHADOW, 5, 14, 24, 16);
  timberWalls(ctx, 4, 14, 24, 14);
  thatchRoof(ctx, 2, 3, 28, 11);
  door(ctx, 14, 21);
  window_(ctx, 7, 18);
  window_(ctx, 22, 18);
  px(ctx, '#6e6660', 23, 1, 3, 4); // chimney
}

function paintFarm(ctx: Ctx, w: number, h: number): void {
  // Ploughed strips with crops.
  px(ctx, '#6b4f2c', 0, 0, w, h);
  for (let y = 1; y < h - 12; y += 4) {
    px(ctx, '#5a4024', 0, y + 2, w, 1);
    for (let x = 2 + (y % 8); x < w - 2; x += 4) {
      px(ctx, '#8fb84a', x, y, 2, 2);
      px(ctx, '#d8c050', x, y, 1, 1);
    }
  }
  // Field hut and fence.
  px(ctx, SHADOW, 3, h - 13, 16, 12);
  timberWalls(ctx, 2, h - 10, 14, 9, 4);
  thatchRoof(ctx, 1, h - 16, 16, 6);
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

/** Paints the finished building for a type, sized to its footprint. */
export function createBuildingCanvas(type: BuildingType): HTMLCanvasElement {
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
    case BuildingType.CommunalHall:
      paintHall(ctx, w);
      break;
    case BuildingType.House:
      paintHouse(ctx);
      break;
    case BuildingType.Farm:
      paintFarm(ctx, w, h);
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
  }
  return canvas;
}

export const buildingTextureKey = (type: BuildingType): string => `building-${type}`;
