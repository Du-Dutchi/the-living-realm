/** Seeded 2D value noise and fractal Brownian motion for world generation. */

export type Noise2D = (x: number, y: number) => number;

function hash2D(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Returns a smooth noise function with output in [0, 1). */
export function createValueNoise2D(seed: number): Noise2D {
  const s = seed | 0;
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smoothstep(x - x0);
    const fy = smoothstep(y - y0);
    const top = lerp(hash2D(x0, y0, s), hash2D(x0 + 1, y0, s), fx);
    const bottom = lerp(hash2D(x0, y0 + 1, s), hash2D(x0 + 1, y0 + 1, s), fx);
    return lerp(top, bottom, fy);
  };
}

/** Layered noise, normalised back to [0, 1]. */
export function fbm(noise: Noise2D, x: number, y: number, octaves = 5, lacunarity = 2, gain = 0.5): number {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * frequency, y * frequency) * amplitude;
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return sum / norm;
}
