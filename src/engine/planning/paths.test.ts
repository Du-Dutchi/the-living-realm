import { describe, expect, it } from 'vitest';
import { buildingCentre } from '../buildings';
import { FOOTPATHS, PATHS, TIME } from '../config/balance';
import { Simulation } from '../core/Simulation';
import { PathLevel, pathCostFactor } from '../infrastructure';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import type { TilePoint } from '../world/WorldMap';

const DAY = TIME.TICKS_PER_DAY;
const SEED = 'greenvale';

/** A straight run of `n` tiles east of the hall that can all take a dirt path. */
function freeRun(sim: Simulation, n: number): TilePoint[] {
  const hall = sim.state.buildings.find((b) => b.type === 'communal_hall');
  if (!hall) throw new Error('no hall');
  const c = buildingCentre(hall);
  for (let dy = 3; dy < 12; dy++) {
    for (const sign of [1, -1]) {
      const y = c.y + dy * sign;
      const run = Array.from({ length: n }, (_, k) => ({ x: c.x - 2 + k, y }));
      if (sim.checkPath(run, 2).every((r) => r === null)) return run;
    }
  }
  throw new Error('no free run');
}

function levelAt(sim: Simulation, p: TilePoint): number {
  return sim.state.roads.level[p.y * sim.state.world.width + p.x] as number;
}

describe('player paths', () => {
  it('a dirt path is free and the citizens lay it', () => {
    const sim = new Simulation({ seed: SEED });
    const run = freeRun(sim, 5);
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    const wood = s.stockpile.wood;
    const r = sim.orderPath(run, 2);
    expect(r.ok).toBe(true);
    expect(s.stockpile.wood).toBe(wood);
    expect(sim.getPathOrders()[0]).toMatchObject({ tiles: 5, waiting: null });
    // The tiles are now spoken for.
    expect(sim.checkPath(run, 2).every((x) => x !== null)).toBe(true);
    for (let d = 0; d < 6 && sim.getPathOrders().length > 0; d++) sim.runTicks(DAY);
    expect(sim.getPathOrders()).toHaveLength(0);
    expect(run.every((p) => levelAt(sim, p) === PathLevel.DirtRoad)).toBe(true);
  });

  it('each grade is quicker to walk than the one below', () => {
    const f = FOOTPATHS.COST_FACTOR;
    expect(f[2]).toBeLessThan(f[1]);
    expect(f[3]).toBeLessThan(f[2]);
    expect(f[4]).toBeLessThan(f[3]);
    const sim = new Simulation({ seed: SEED });
    const [p] = freeRun(sim, 1);
    if (!p) throw new Error('no tile');
    const i = p.y * sim.state.world.width + p.x;
    const before = pathCostFactor(sim.state.roads, i);
    sim.state.roads.level[i] = PathLevel.PavedRoad;
    expect(pathCostFactor(sim.state.roads, i)).toBeLessThan(before);
  });

  it('a stone path on bare ground pays for the wooden step too, and waits for materials', () => {
    const sim = new Simulation({ seed: SEED });
    const run = freeRun(sim, 4);
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    s.stockpile.wood = 0;
    s.stockpile.stone = 0;
    expect(sim.orderPath(run, 4).message).toMatch(/waits for materials/);
    const order = sim.getPathOrders()[0];
    expect(order?.waiting).toMatch(/wood.*stone/);
    sim.runTicks(PATHS.CHECK_INTERVAL_TICKS * 2);
    expect(sim.state.roadworks.projects.every((p) => !p.paid)).toBe(true);
    expect(sim.state.board.tasks.some((t) => t.kind === 'roadwork')).toBe(false);
    // Stock arrives: the order takes it and the gang sets out.
    s.stockpile.wood = 100;
    s.stockpile.stone = 100;
    sim.runTicks(PATHS.CHECK_INTERVAL_TICKS + 1);
    expect(s.stockpile.wood).toBe(100 - PATHS.WOOD_PER_TILE * 4);
    expect(s.stockpile.stone).toBe(100 - PATHS.STONE_PER_TILE * 4);
    for (let d = 0; d < 10 && sim.getPathOrders().length > 0; d++) sim.runTicks(DAY);
    expect(run.every((p) => levelAt(sim, p) === PathLevel.PavedRoad)).toBe(true);
  });

  it('an upgrade only pays for the steps above the tile', () => {
    const sim = new Simulation({ seed: SEED });
    const run = freeRun(sim, 3);
    for (const p of run) sim.state.roads.level[p.y * sim.state.world.width + p.x] = PathLevel.ImprovedRoad;
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    s.stockpile.wood = 50;
    s.stockpile.stone = 50;
    expect(sim.checkPath(run, 3).every((r) => r !== null && /Already/.test(r))).toBe(true);
    expect(sim.orderPath(run, 4).ok).toBe(true);
    expect(s.stockpile.wood).toBe(50);
    expect(s.stockpile.stone).toBe(50 - PATHS.STONE_PER_TILE * 3);
  });

  it('paths go on forest and hills but not water or buildings; cancelling refunds', () => {
    const sim = new Simulation({ seed: SEED });
    const { world } = sim.state;
    const find = (pred: (t: Terrain) => boolean): TilePoint | null => {
      for (let i = 0; i < world.terrain.length; i++) {
        if (sim.state.explored[i] === 1 && sim.state.occupancy[i] === 0 && pred(world.terrain[i] as Terrain)) return { x: i % world.width, y: Math.floor(i / world.width) };
      }
      return null;
    };
    const forest = find((t) => t === Terrain.Forest || t === Terrain.DenseForest || t === Terrain.Hills || t === Terrain.Sand);
    if (forest) expect(sim.checkPath([forest], 2)).toEqual([null]);
    const water = find((t) => TERRAIN_INFO[t].isWater);
    if (water) expect(sim.checkPath([water], 2)[0]).toMatch(/water/);
    const hall = sim.state.buildings[0];
    if (!hall) throw new Error('no hall');
    expect(sim.checkPath([{ x: hall.x, y: hall.y }], 2)[0]).toMatch(/building/);

    const run = freeRun(sim, 6);
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    s.stockpile.wood = 40;
    const r = sim.orderPath(run, 3);
    expect(s.stockpile.wood).toBe(40 - PATHS.WOOD_PER_TILE * 6);
    const cancel = sim.cancelPathOrder(r.id as number);
    expect(cancel.ok).toBe(true);
    expect(s.stockpile.wood).toBe(40);
    expect(sim.getPathOrders()).toHaveLength(0);
    expect(sim.state.board.tasks.some((t) => t.kind === 'roadwork')).toBe(false);
  });

  it('long strokes are split into stretches with their own gangs; the realm lays no roads itself', () => {
    const sim = new Simulation({ seed: SEED });
    const run = freeRun(sim, PATHS.STRETCH_TILES + 3);
    sim.orderPath(run, 2);
    expect(sim.getPathOrders().map((o) => o.tiles)).toEqual([8, 7]);
    // The same grade can't be ordered twice; a better one can be ordered over it.
    expect(sim.checkPath(run.slice(0, 2), 2)).toEqual(['Already ordered there.', 'Already ordered there.']);
    expect(sim.checkPath(run.slice(0, 2), 3)).toEqual([null, null]);
    // Heavy traffic would earn a road in auto-build mode; in player mode it doesn't.
    const t = sim.state.roads.traffic;
    for (let i = 0; i < t.length; i++) if (sim.state.roads.level[i] === 0 && sim.state.explored[i] === 1) t[i] = 500;
    sim.runTicks(DAY * 2);
    expect(sim.state.roadworks.projects.every((p) => p.byPlayer || p.kind === 'bridge')).toBe(true);
  });
});
