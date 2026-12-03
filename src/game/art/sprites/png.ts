/**
 * Minimal PNG decoder for validating sprites (8-bit greyscale/RGB/RGBA,
 * with or without alpha, non-interlaced) — enough for Blender's PNG
 * output. Dependency-free: the zlib inflate is passed in (node:zlib in the
 * CLI and tests). Not used by the game at run time (browsers decode PNGs).
 */
import type { ImageFacts } from './manifest';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function u32(b: Uint8Array, o: number): number {
  return (((b[o] as number) << 24) | ((b[o + 1] as number) << 16) | ((b[o + 2] as number) << 8) | (b[o + 3] as number)) >>> 0;
}

export function decodePng(bytes: Uint8Array, inflate: (data: Uint8Array) => Uint8Array): ImageFacts | null {
  for (let k = 0; k < 8; k++) if (bytes[k] !== SIGNATURE[k]) return null;
  let o = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colour = 0;
  let interlace = 0;
  const idat: Uint8Array[] = [];
  while (o + 8 <= bytes.length) {
    const len = u32(bytes, o);
    const type = String.fromCharCode(bytes[o + 4] as number, bytes[o + 5] as number, bytes[o + 6] as number, bytes[o + 7] as number);
    const data = bytes.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') {
      width = u32(data, 0);
      height = u32(data, 4);
      depth = data[8] as number;
      colour = data[9] as number;
      interlace = data[12] as number;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  if (!width || !height) return null;
  const hasAlpha = colour === 4 || colour === 6;
  const channels = colour === 0 ? 1 : colour === 2 ? 3 : colour === 4 ? 2 : colour === 6 ? 4 : 0;
  // Header facts are enough to reject unsupported formats; pixels only for 8-bit, non-interlaced.
  if (depth !== 8 || interlace !== 0 || channels === 0) return { width, height, hasAlpha };
  const total = idat.reduce((n, d) => n + d.length, 0);
  const joined = new Uint8Array(total);
  let p = 0;
  for (const d of idat) {
    joined.set(d, p);
    p += d.length;
  }
  const raw = inflate(joined);
  const stride = width * channels;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] as number;
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x] as number;
      const a = x >= channels ? (out[dst + x - channels] as number) : 0;
      const b = y > 0 ? (out[dst - stride + x] as number) : 0;
      const c = y > 0 && x >= channels ? (out[dst - stride + x - channels] as number) : 0;
      let pred = 0;
      if (filter === 1) pred = a;
      else if (filter === 2) pred = b;
      else if (filter === 3) pred = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[dst + x] = (v + pred) & 255;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * channels;
    if (channels === 4) rgba.set(out.subarray(s, s + 4), i * 4);
    else if (channels === 3) {
      rgba.set(out.subarray(s, s + 3), i * 4);
      rgba[i * 4 + 3] = 255;
    } else {
      const g = out[s] as number;
      rgba[i * 4] = g;
      rgba[i * 4 + 1] = g;
      rgba[i * 4 + 2] = g;
      rgba[i * 4 + 3] = channels === 2 ? (out[s + 1] as number) : 255;
    }
  }
  return { width, height, hasAlpha, rgba };
}
