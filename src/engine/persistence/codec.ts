/**
 * Lossless JSON encoding for simulation state: plain objects and arrays as
 * they are, plus tagged forms for what JSON cannot hold (typed arrays as
 * base64, Maps, Sets, undefined in arrays, NaN, ±Infinity and −0). Class
 * instances are refused, so hidden state can never slip into a save.
 * Pure and headless (no DOM): base64 is implemented here.
 */

const TYPED = {
  Int8Array,
  Uint8Array,
  Uint8ClampedArray,
  Int16Array,
  Uint16Array,
  Int32Array,
  Uint32Array,
  Float32Array,
  Float64Array,
} as const;
type TypedName = keyof typeof TYPED;
type AnyTyped = InstanceType<(typeof TYPED)[TypedName]>;

export class CodecError extends Error {}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = new Int16Array(128).fill(-1);
for (let i = 0; i < B64.length; i++) B64_INDEX[B64.charCodeAt(i)] = i;

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const parts: string[] = [];
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8) | (bytes[i + 2] as number);
    out += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63) + B64.charAt((n >> 6) & 63) + B64.charAt(n & 63);
    if (out.length > 65536) {
      parts.push(out);
      out = '';
    }
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = (bytes[i] as number) << 16;
    out += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63) + '==';
  } else if (rest === 2) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8);
    out += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63) + B64.charAt((n >> 6) & 63) + '=';
  }
  parts.push(out);
  return parts.join('');
}

export function base64ToBytes(s: string): Uint8Array {
  if (s.length % 4 !== 0) throw new CodecError('Damaged binary data (bad length).');
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((s.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const a = B64_INDEX[s.charCodeAt(i)] ?? -1;
    const b = B64_INDEX[s.charCodeAt(i + 1)] ?? -1;
    const c = s[i + 2] === '=' ? 0 : (B64_INDEX[s.charCodeAt(i + 2)] ?? -1);
    const d = s[i + 3] === '=' ? 0 : (B64_INDEX[s.charCodeAt(i + 3)] ?? -1);
    if (a < 0 || b < 0 || c < 0 || d < 0) throw new CodecError('Damaged binary data (bad characters).');
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

function typedName(v: unknown): TypedName | null {
  for (const name of Object.keys(TYPED) as TypedName[]) if (v instanceof TYPED[name]) return name;
  return null;
}

/** Encodes a value into JSON-safe form. `skip` names object keys to leave out (anywhere). */
export function encode(value: unknown, skip: ReadonlySet<string> = new Set()): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (Object.is(value, -0)) return { $n: '-0' };
    if (Number.isFinite(value)) return value;
    return { $n: Number.isNaN(value) ? 'NaN' : value > 0 ? 'Infinity' : '-Infinity' };
  }
  if (value === undefined) return { $u: 1 };
  if (typeof value !== 'object') throw new CodecError(`Cannot save a ${typeof value}.`);
  const t = typedName(value);
  if (t) {
    const view = value as AnyTyped;
    return { $ta: t, b: bytesToBase64(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)) };
  }
  if (Array.isArray(value)) return value.map((v) => encode(v, skip));
  if (value instanceof Map) return { $map: [...value.entries()].map(([k, v]) => [encode(k, skip), encode(v, skip)]) };
  if (value instanceof Set) return { $set: [...value].map((v) => encode(v, skip)) };
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new CodecError(`Cannot save an instance of ${(proto as { constructor?: { name?: string } }).constructor?.name ?? 'a class'}.`);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (skip.has(k)) continue;
    if (v === undefined) continue; // absent and undefined are the same for optional fields
    out[k] = encode(v, skip);
  }
  return out;
}

/** Reverses `encode`. */
export function decode(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(decode);
  const o = value as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length === 1 && keys[0] === '$u') return undefined;
  if (keys.length === 1 && keys[0] === '$n') return o.$n === 'NaN' ? NaN : o.$n === 'Infinity' ? Infinity : o.$n === '-0' ? -0 : -Infinity;
  if (keys.length === 2 && typeof o.$ta === 'string' && typeof o.b === 'string') {
    const Ctor = TYPED[o.$ta as TypedName];
    if (!Ctor) throw new CodecError(`Unknown array type ${o.$ta}.`);
    const bytes = base64ToBytes(o.b);
    if (bytes.byteLength % Ctor.BYTES_PER_ELEMENT !== 0) throw new CodecError('Damaged binary data (bad size).');
    // A fresh buffer from base64ToBytes: offset 0, so every element type is aligned.
    return new Ctor(bytes.buffer as ArrayBuffer, 0, bytes.byteLength / Ctor.BYTES_PER_ELEMENT);
  }
  if (keys.length === 1 && Array.isArray(o.$map)) return new Map((o.$map as unknown[][]).map(([k, v]) => [decode(k), decode(v)]));
  if (keys.length === 1 && Array.isArray(o.$set)) return new Set((o.$set as unknown[]).map(decode));
  const out: Record<string, unknown> = {};
  for (const k of keys) out[k] = decode(o[k]);
  return out;
}

/** FNV-1a (32-bit) of a string: detects damaged or truncated saves. */
export function checksum(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
