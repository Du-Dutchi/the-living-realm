import { describe, expect, it } from 'vitest';
import { edgesTouch, farmGroup } from '../buildings';
import { PLANNING, PRODUCTION } from '../config/balance';
import { Simulation } from '../core/Simulation';
import { chooseSite, createSiteContext, symmetryOf } from '../planning/sites';
import { createRng } from '../core/rng';
import { farmGroupFactor } from '.';

const farm = (x: number, y: number) => ({ type: 'farm' as const, x, y, width: 4, height: 3 });

describe('farm groups', () => {
  it('fields join edge to edge; a corner, a path or a free tile keeps them apart', () => {
    expect(edgesTouch(farm(0, 0), farm(4, 0))).toBe(true);
    expect(edgesTouch(farm(0, 0), farm(0, 3))).toBe(true);
    expect(edgesTouch(farm(0, 0), farm(4, 3))).toBe(false); // corner only
    expect(edgesTouch(farm(0, 0), farm(5, 0))).toBe(false); // a tile (or a path) between
  });

  it('counts a group through its members', () => {
    const farms = [farm(0, 0), farm(4, 0), farm(0, 3), farm(4, 3), farm(9, 0)];
    expect(farmGroup(farms, farms[0]!).length + 1).toBe(4);
    expect(farmGroup(farms, farms[4]!).length + 1).toBe(1);
  });

  it('four together yield more; more than four crowd each other', () => {
    expect(farmGroupFactor(1)).toBe(1);
    expect(farmGroupFactor(3)).toBe(1);
    expect(farmGroupFactor(4)).toBeCloseTo(1 + PRODUCTION.FARM_GROUP_BONUS);
    expect(farmGroupFactor(5)).toBeLessThan(1);
    expect(farmGroupFactor(6)).toBeLessThan(farmGroupFactor(5));
    expect(farmGroupFactor(40)).toBe(PRODUCTION.FARM_CROWDING_FLOOR);
  });
});

describe('orderly planning', () => {
  it('scores aligned footprints and mirrored twins as symmetric', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'farm-tests' });
    const ctx = createSiteContext(sim.state, sim.services.analysis, sim.state.settlements[0]!.id)!;
    const hall = sim.state.buildings[0]!;
    const inLine = { x: hall.x, y: hall.y + hall.height + 3, width: 2, height: 2 };
    const askew = { x: hall.x - 1, y: hall.y + hall.height + 3, width: 2, height: 2 };
    expect(symmetryOf(ctx, 'house', inLine, { x: inLine.x + 1, y: inLine.y + 1 })).toBeGreaterThan(symmetryOf(ctx, 'house', askew, { x: askew.x + 1, y: askew.y + 1 }));
  });

  it('never plans a farm that would join a group past four', () => {
    const sim = new Simulation({ autoBuild: true, seed: 'farm-tests' });
    sim.runTicks(200 * 40);
    const farms = sim.state.buildings.filter((b) => b.type === 'farm');
    for (const f of farms) expect(farmGroup(farms, f).length + 1).toBeLessThanOrEqual(PLANNING.FARM_GROUP_MAX);
    // And the next farm site respects it too.
    const ctx = createSiteContext(sim.state, sim.services.analysis, sim.state.settlements[0]!.id)!;
    const site = chooseSite(ctx, 'farm', createRng(1));
    if (site) {
      const rect = { type: 'farm' as const, x: site.origin.x, y: site.origin.y, width: 4, height: 3 };
      const touching = farms.filter((b) => edgesTouch(rect, b));
      const joined = new Set(touching.flatMap((t) => [t, ...farmGroup(farms, t)]));
      expect(joined.size + 1).toBeLessThanOrEqual(PLANNING.FARM_GROUP_MAX);
    }
  }, 120_000);
});
