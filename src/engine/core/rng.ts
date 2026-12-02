/**
 * Seeded, deterministic random number generation.
 *
 * All simulation randomness MUST flow through an Rng instance so that a given
 * seed always reproduces the same world and the same history. Never call
 * Math.random() inside src/engine.
 */

export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, maxExclusive). */
  int(min: number, maxExclusive: number): number;
  /** Float in [min, max). */
  range(min: number, max: number): number;
  /** Uniformly pick an element; throws on an empty array. */
  pick<T>(items: readonly T[]): T;
  /** Current internal state, for save games. */
  getState(): number;
  setState(state: number): void;
}

/** mulberry32: small, fast, good-enough statistical quality for games. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int: (min, maxExclusive) => min + Math.floor(next() * (maxExclusive - min)),
    range: (min, max) => min + next() * (max - min),
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new Error('Rng.pick called with an empty array');
      return items[Math.floor(next() * items.length)] as T;
    },
    getState: () => state,
    setState: (s) => {
      state = s >>> 0;
    },
  };
}

/** FNV-1a hash so human-readable seeds ("riverlands") map to a stable number. */
export function hashSeed(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Accepts either a numeric or text seed and normalises it to uint32. */
export function normaliseSeed(seed: number | string): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.trunc(seed) >>> 0;
  const text = String(seed).trim();
  return /^\d+$/.test(text) ? Number(text) >>> 0 : hashSeed(text);
}
