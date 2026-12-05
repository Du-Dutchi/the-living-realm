import { describe, expect, it } from 'vitest';
import { Terrain } from '../../engine';
import { shoreWetness, shoreIndexAt, surfaceVariant } from './isoSurface';

describe('isometric surfaces', () => {
  it('stitches the four periodic texture quarters throughout the map', () => {
    expect([surfaceVariant(0, 0), surfaceVariant(1, 0), surfaceVariant(0, 1), surfaceVariant(1, 1)]).toEqual([0, 1, 2, 3]);
    expect(surfaceVariant(4, 7)).toBe(surfaceVariant(2, 5));
  });

  it('draws on both sides of a bank, without treating the map boundary as land', () => {
    const at = (x: number, y: number): number => y === 0 ? [Terrain.DeepWater, Terrain.Lake, Terrain.Grassland][x] ?? -1 : -1;
    expect(shoreIndexAt(at, 0, 0)).toBe(-1);
    expect(shoreIndexAt(at, 2, 0)).toBeGreaterThanOrEqual(0);
    expect(shoreIndexAt(at, 1, 0)).toBeGreaterThanOrEqual(0);
    expect(shoreIndexAt(at, 3, 0)).toBe(-1);
  });

  it('agrees across shared edges for every two-by-two arrangement of land and water', () => {
    for (let mask = 0; mask < 16; mask++) {
      const at = (x: number, y: number): number =>
        x >= 0 && x <= 1 && y >= 0 && y <= 1 && (mask & (1 << (x + 2 * y))) ? Terrain.River : Terrain.Sand;
      const wetness = (x: number, y: number, u: number, v: number): number => {
        const index = shoreIndexAt(at, x, y);
        return index < 0 ? Number(at(x, y) === Terrain.River) : shoreWetness(index, u, v);
      };
      for (const t of [0, 0.15, 0.4, 0.5, 0.78, 0.94, 1]) {
        expect(wetness(0, 0, 1, t)).toBeCloseTo(wetness(1, 0, 0, t));
        expect(wetness(0, 0, t, 1)).toBeCloseTo(wetness(0, 1, t, 0));
        expect(wetness(0, 1, 1, t)).toBeCloseTo(wetness(1, 1, 0, t));
        expect(wetness(1, 0, t, 1)).toBeCloseTo(wetness(1, 1, t, 0));
      }
    }
  });
});
