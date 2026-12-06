/** Deterministic packing and image validation for Blender atlases. Node's built-in zlib handles PNG compression. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { decodePng } from '../../src/game/art/sprites/png.ts';

export type Point = { x: number; y: number };
interface ImageData { width: number; height: number; rgba: Uint8Array; anchor: Point; scale: number }
export interface SourceFrame extends ImageData { id: string }

const LIMIT = 2048;
const GUTTER = 2;
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function png(width: number, height: number, rgba: Uint8Array): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const row = width * 4;
  const scanlines = Buffer.alloc((row + 1) * height);
  for (let y = 0; y < height; y++) {
    const to = y * (row + 1);
    scanlines[to] = y ? 2 : 0;
    for (let i = 0; i < row; i++) scanlines[to + 1 + i] = rgba[y * row + i]! - (y ? rgba[(y - 1) * row + i]! : 0);
  }
  const chunk = (name: string, body: Uint8Array): Buffer => {
    const block = Buffer.alloc(body.length + 12);
    block.writeUInt32BE(body.length);
    block.write(name, 4, 4, 'ascii');
    block.set(body, 8);
    block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4);
    return block;
  };
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('sRGB', new Uint8Array([0])), chunk('IDAT', deflateSync(scanlines)), chunk('IEND', new Uint8Array())]);
}

export function readFrame(id: string, file: string, anchor: Point, scale: number, shadow = false): SourceFrame {
  const raw = decodePng(readFileSync(file), inflateSync);
  if (!raw?.rgba || !raw.hasAlpha) throw Error(`${file} needs an 8-bit RGBA PNG`);
  const { width, height, rgba } = raw;
  if (anchor.x < 0 || anchor.x >= width || anchor.y < 0 || anchor.y >= height) throw Error(`Anchor outside ${file}`);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const pixel = (y * width + x) * 4;
    const alpha = rgba[pixel + 3]!;
    if (alpha < 4) continue;
    if (shadow && Math.max(rgba[pixel]!, rgba[pixel + 1]!, rgba[pixel + 2]!) > 2) throw Error(`Coloured shadow at ${file}`);
    if ((!x || !y || x === width - 1 || y === height - 1) && alpha > 24) throw Error(`Clipped artwork in ${file}`);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  if (x1 < 0) throw Error(`Empty frame ${file}`);
  x0 = Math.max(0, Math.min(x0 - 1, Math.floor(anchor.x)));
  y0 = Math.max(0, Math.min(y0 - 1, Math.floor(anchor.y)));
  x1 = Math.min(width - 1, Math.max(x1 + 1, Math.ceil(anchor.x)));
  y1 = Math.min(height - 1, Math.max(y1 + 1, Math.ceil(anchor.y)));
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const trim = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) trim.set(rgba.subarray(((y0 + y) * width + x0) * 4, ((y0 + y) * width + x0 + w) * 4), y * w * 4);
  return { id, width: w, height: h, rgba: trim, anchor: { x: anchor.x - x0, y: anchor.y - y0 }, scale };
}

export function projectedShadow(id: string, outline: [number, number][], anchor: Point, scale: number): SourceFrame {
  if (outline.length < 3 || !outline.flat().every(Number.isFinite)) throw Error(`Bad shadow outline for ${id}`);
  const xs = outline.map(p => p[0]);
  const ys = outline.map(p => p[1]);
  const x0 = Math.floor(Math.min(anchor.x, ...xs)) - 5;
  const y0 = Math.floor(Math.min(anchor.y, ...ys)) - 5;
  const width = Math.ceil(Math.max(anchor.x, ...xs)) + 6 - x0;
  const height = Math.ceil(Math.max(anchor.y, ...ys)) + 6 - y0;
  if (width > LIMIT || height > LIMIT) throw Error(`Shadow exceeds page limit ${id}`);
  const area = outline.reduce((sum, [x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length]!;
    return sum + x * ny - y * nx;
  }, 0);
  const edges = outline.map(([x, y], i) => {
    const [nx, ny] = outline[(i + 1) % outline.length]!;
    const k = Math.sign(area) / Math.hypot(nx - x, ny - y);
    return { x, y, a: (ny - y) * k, b: (x - nx) * k };
  });
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let distance = -Infinity;
    for (const edge of edges) distance = Math.max(distance, edge.a * (x + x0 - edge.x) + edge.b * (y + y0 - edge.y));
    rgba[(y * width + x) * 4 + 3] = Math.round(175 * Math.max(0, Math.min(1, (4 - distance) / 8)));
  }
  return { id, width, height, rgba, anchor: { x: anchor.x - x0, y: anchor.y - y0 }, scale };
}

export interface PackedFrame {
  readonly page: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly anchor: Point;
  readonly scale: number;
}

export interface AtlasPage {
  readonly id: string;
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly sha256: string;
}

export function packAtlasGroup(group: readonly SourceFrame[], out: string, prefix: string, firstPage = 0) {
  const frames: Record<string, PackedFrame> = Object.create(null);
  const pages: AtlasPage[] = [];
  const sorted = [...group].sort((a, b) => b.height - a.height || b.width - a.width || a.id.localeCompare(b.id, 'en'));
  let placed: { entry: SourceFrame; x: number; y: number }[] = [];
  let cursorX = 0, cursorY = 0, rowH = 0, usedWidth = 0;
  const flush = () => {
    if (!placed.length) return;
    const id = `${prefix}-${firstPage + pages.length}`;
    const file = `${id}.png`;
    const width = usedWidth;
    const height = cursorY + rowH;
    const pixels = new Uint8Array(width * height * 4);
    for (const { entry, x, y } of placed) {
      for (let py = -GUTTER; py < entry.height + GUTTER; py++) for (let px = -GUTTER; px < entry.width + GUTTER; px++) {
        const sx = Math.max(0, Math.min(entry.width - 1, px));
        const sy = Math.max(0, Math.min(entry.height - 1, py));
        const from = (sy * entry.width + sx) * 4;
        pixels.set(entry.rgba.subarray(from, from + 4), ((y + py) * width + x + px) * 4);
      }
      if (frames[entry.id]) throw Error(`Duplicate frame ${entry.id}`);
      frames[entry.id] = { page: id, x, y, width: entry.width, height: entry.height, anchor: entry.anchor, scale: entry.scale };
    }
    const bytes = png(width, height, pixels);
    writeFileSync(join(out, file), bytes);
    pages.push({ id, file, width, height, sha256: createHash('sha256').update(bytes).digest('hex') });
    placed = []; cursorX = 0; cursorY = 0; rowH = 0; usedWidth = 0;
  };
  for (const entry of sorted) {
    const w = entry.width + 2 * GUTTER;
    const h = entry.height + 2 * GUTTER;
    if (w > LIMIT || h > LIMIT) throw Error(`Frame exceeds page limit ${entry.id}`);
    if (cursorX + w > LIMIT) { cursorY += rowH; cursorX = 0; rowH = 0; }
    if (cursorY + h > LIMIT) {
      // The final row can be empty after the width check. Its start marks the old page height.
      flush();
    }
    placed.push({ entry, x: cursorX + GUTTER, y: cursorY + GUTTER });
    cursorX += w;
    rowH = Math.max(h, rowH);
    usedWidth = Math.max(usedWidth, cursorX);
  }
  flush();
  return { frames, pages };
}
