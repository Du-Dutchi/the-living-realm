import { beforeAll, describe, expect, it } from 'vitest';
import { WORLD } from '../config/balance';
import { RESOURCE_INFO, ResourceType } from '../resources';
import { findStartSite, type StartSite } from './StartSite';
import { ALL_TERRAINS, TERRAIN_INFO, Terrain } from './terrain';
import { generateWorld } from './WorldGenerator';
import { getTileInfo, type WorldMap } from './WorldMap';

const SEEDS = [1, 2, 3, 42, 1234, 99999];
const worlds = new Map<number, WorldMap>();
const sites = new Map<number, StartSite>();

beforeAll(() => {
  for (const seed of SEEDS) {
    const world = generateWorld({ seed });
    worlds.set(seed, world);
    sites.set(seed, findStartSite(world));
  }
});

const each = (fn: (world: WorldMap, seed: number) => void): void => {
  for (const [seed, world] of worlds) fn(world, seed);
};

const t = (world: WorldMap, i: number): Terrain => world.terrain[i] as Terrain;

/** Collects rule violations so 65k-tile scans assert once (per-tile expect() is far too slow). */
function violations(world: WorldMap, check: (i: number) => string | null, limit = 5): string[] {
  const found: string[] = [];
  for (let i = 0; i < world.terrain.length && found.length < limit; i++) {
    const problem = check(i);
    if (problem) found.push(`seed ${world.seed} tile ${i % world.width},${Math.floor(i / world.width)}: ${problem}`);
  }
  return found;
}

describe('world generation', () => {
  it('defaults to a 256×256 map', () => {
    const world = worlds.get(1);
    expect(world?.width).toBe(WORLD.WIDTH);
    expect(world?.height).toBe(WORLD.HEIGHT);
    expect(WORLD.WIDTH).toBe(256);
  });

  it('is fully deterministic: identical seeds give identical layers', () => {
    const a = generateWorld({ seed: 31337 });
    const b = generateWorld({ seed: 31337 });
    expect(b.terrain).toEqual(a.terrain);
    expect(b.elevation).toEqual(a.elevation);
    expect(b.moisture).toEqual(a.moisture);
    expect(b.fertility).toEqual(a.fertility);
    expect(b.resource).toEqual(a.resource);
    expect(b.resourceAmount).toEqual(a.resourceAmount);
    expect(b.buildSuitability).toEqual(a.buildSuitability);
    expect(findStartSite(b)).toEqual(findStartSite(a));
  });

  it('honours custom dimensions and config overrides', () => {
    const small = generateWorld({ seed: 5, width: 96, height: 64, config: { SEA_LEVEL_QUANTILE: 0.5 } });
    expect(small.terrain.length).toBe(96 * 64);
    let water = 0;
    for (let i = 0; i < small.terrain.length; i++) if (TERRAIN_INFO[t(small, i)].isWater) water++;
    expect(water / small.terrain.length).toBeGreaterThan(0.35);
  });

  it('produces every terrain type across a handful of seeds', () => {
    const seen = new Set<Terrain>();
    each((world) => world.terrain.forEach((v) => seen.add(v as Terrain)));
    for (const terrain of ALL_TERRAINS) expect(seen, TERRAIN_INFO[terrain].name).toContain(terrain);
  });

  it('produces every resource type on every seed', () => {
    each((world, seed) => {
      const seen = new Set(world.resource);
      for (const r of [ResourceType.Timber, ResourceType.Stone, ResourceType.Iron, ResourceType.WildFood]) {
        expect(seen.has(r), `seed ${seed} ${RESOURCE_INFO[r].name}`).toBe(true);
      }
    });
  });

  it('keeps a sensible land/water balance with ocean on the map edge', () => {
    each((world) => {
      let land = 0;
      for (let i = 0; i < world.terrain.length; i++) if (!TERRAIN_INFO[t(world, i)].isWater) land++;
      const ratio = land / world.terrain.length;
      expect(ratio).toBeGreaterThan(0.45);
      expect(ratio).toBeLessThan(0.8);
      const { width, height } = world;
      const landOnBorder = violations(world, (i) => {
        const x = i % width;
        const y = (i - x) / width;
        const border = x === 0 || y === 0 || x === width - 1 || y === height - 1;
        return border && !TERRAIN_INFO[t(world, i)].isWater ? TERRAIN_INFO[t(world, i)].name : null;
      });
      expect(landOnBorder).toEqual([]);
    });
  });

  it('forms coastlines: deep sea only borders sea, never land', () => {
    each((world) => {
      const { width, height } = world;
      const problems = violations(world, (i) => {
        if (t(world, i) !== Terrain.DeepWater) return null;
        const x = i % width;
        const y = (i - x) / width;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const n = t(world, ny * width + nx);
          if (n !== Terrain.DeepWater && n !== Terrain.ShallowWater) return `deep sea touches ${TERRAIN_INFO[n].name}`;
        }
        return null;
      });
      expect(problems).toEqual([]);
    });
  });

  it('has rivers on every seed', () => {
    each((world, seed) => {
      const rivers = world.terrain.filter((v) => v === Terrain.River).length;
      expect(rivers, `seed ${seed}`).toBeGreaterThan(200);
    });
  });

  it('routes every river tile continuously downhill to a lake, the sea or the map edge', () => {
    each((world, seed) => {
      const { width } = world;
      const problems: string[] = [];
      for (let start = 0; start < world.terrain.length; start++) {
        if (t(world, start) !== Terrain.River) continue;
        let i = start;
        let steps = 0;
        while (t(world, i) === Terrain.River) {
          const next = world.flowTo[i] as number;
          if (next < 0) break; // drains off the map edge
          // Orthogonally adjacent: no gaps, no diagonal jumps.
          const dx = Math.abs((next % width) - (i % width));
          const dy = Math.abs(Math.floor(next / width) - Math.floor(i / width));
          if (dx + dy !== 1) problems.push(`seed ${seed} river gap at ${i}`);
          // Downstream catchment never shrinks.
          if ((world.flowAccumulation[next] as number) < (world.flowAccumulation[i] as number)) {
            problems.push(`seed ${seed} catchment shrinks at ${i}`);
          }
          i = next;
          if (++steps > world.terrain.length) throw new Error('flow loop');
        }
        const end = world.flowTo[i] as number;
        const outlet = t(world, i);
        if (!(end < 0 || TERRAIN_INFO[outlet].isWater)) problems.push(`seed ${seed} river ends on ${TERRAIN_INFO[outlet].name}`);
        if (problems.length > 5) break;
      }
      expect(problems).toEqual([]);
    });
  });

  it('places resources in geographically appropriate terrain', () => {
    const allowed: Record<number, readonly Terrain[]> = {
      [ResourceType.Timber]: [Terrain.Forest, Terrain.DenseForest],
      [ResourceType.Iron]: [Terrain.Hills],
      [ResourceType.Stone]: [Terrain.Hills, Terrain.Grassland, Terrain.Sand],
      [ResourceType.WildFood]: [Terrain.Grassland, Terrain.FertileSoil, Terrain.Forest],
    };
    each((world) => {
      const problems = violations(world, (i) => {
        const r = world.resource[i] as ResourceType;
        const amount = world.resourceAmount[i] as number;
        if (r === ResourceType.None) return amount === 0 ? null : 'amount without resource';
        if (!allowed[r]?.includes(t(world, i))) return `${RESOURCE_INFO[r].name} on ${TERRAIN_INFO[t(world, i)].name}`;
        return amount > 0 ? null : 'empty resource';
      });
      expect(problems).toEqual([]);
    });
  });

  it('keeps tile data internally consistent', () => {
    each((world) => {
      const problems = violations(world, (i) => {
        const info = TERRAIN_INFO[t(world, i)];
        if (Number.isFinite(world.moveCost[i]) !== info.walkable) return 'move cost vs walkable mismatch';
        if (info.baseSuitability === 0 && world.buildSuitability[i] !== 0) return 'unbuildable terrain has suitability';
        if (RESOURCE_INFO[world.resource[i] as ResourceType].isDeposit && world.buildSuitability[i] !== 0) {
          return 'deposit tile marked buildable';
        }
        const e = world.elevation[i] as number;
        if (e < 0 || e > 1) return `elevation ${e} out of range`;
        if ((info.isWater || t(world, i) === Terrain.Mountain) && world.fertility[i] !== 0) return 'fertile water/mountain';
        return null;
      });
      expect(problems).toEqual([]);
    });
  });

  it('exposes complete per-tile information', () => {
    const world = worlds.get(42);
    if (!world) throw new Error('missing world');
    const tile = getTileInfo(world, 100, 100);
    expect(tile).toMatchObject({ x: 100, y: 100 });
    expect(Object.keys(tile ?? {})).toEqual(
      expect.arrayContaining(['terrain', 'elevation', 'fertility', 'moisture', 'moveCost', 'resource', 'buildSuitability']),
    );
    expect(getTileInfo(world, -1, 0)).toBeNull();
    expect(getTileInfo(world, world.width, 0)).toBeNull();
  });
});

describe('start site', () => {
  it('chooses a site whose 3×3 hall footprint is buildable', () => {
    each((world, seed) => {
      const site = sites.get(seed);
      if (!site) throw new Error('missing site');
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const i = (site.location.y + dy) * world.width + site.location.x + dx;
          expect(world.buildSuitability[i]).toBeGreaterThanOrEqual(60);
        }
      }
    });
  });

  it('settles near fresh water, fertile land, timber and stone on most seeds', () => {
    let qualified = 0;
    each((_world, seed) => {
      const site = sites.get(seed);
      if (!site) throw new Error('missing site');
      expect(site.criteria.freshWaterDistance).toBeLessThanOrEqual(8);
      expect(site.criteria.fertileTiles).toBeGreaterThan(0);
      expect(site.criteria.timberTiles).toBeGreaterThan(0);
      if (site.meetsAllRequirements) qualified++;
    });
    expect(qualified / SEEDS.length).toBeGreaterThanOrEqual(0.8);
  });

  it('prefers relatively flat, open ground', () => {
    each((_world, seed) => {
      const site = sites.get(seed);
      expect(site?.criteria.flatness).toBeGreaterThan(0.3);
      expect(site?.criteria.buildableTiles).toBeGreaterThan(60);
    });
  });
});
