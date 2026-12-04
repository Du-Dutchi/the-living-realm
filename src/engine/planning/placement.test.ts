import { describe, expect, it } from 'vitest';
import { buildingCentre, type BuildingType } from '../buildings';
import { TIME } from '../config/balance';
import { Simulation } from '../core/Simulation';
import type { TilePoint } from '../world/WorldMap';

const DAY = TIME.TICKS_PER_DAY;
const SEED = 'greenvale';

function hallOf(sim: Simulation): TilePoint {
  const hall = sim.state.buildings.find((b) => b.type === 'communal_hall');
  if (!hall) throw new Error('no hall');
  return buildingCentre(hall);
}

/** Valid centres for a type, nearest the hall first. */
function sitesFor(sim: Simulation, type: BuildingType, n: number, skip: (p: TilePoint) => boolean = () => false): TilePoint[] {
  const h = hallOf(sim);
  const out: TilePoint[] = [];
  for (let r = 2; r < 20 && out.length < n; r++) {
    for (let dy = -r; dy <= r && out.length < n; dy++) {
      for (let dx = -r; dx <= r && out.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const p = { x: h.x + dx, y: h.y + dy };
        if (!skip(p) && sim.checkPlacement(type, p.x, p.y).ok) out.push(p);
      }
    }
  }
  return out;
}

/** Greedy pick of sites at least 5 tiles apart. */
function spread(points: TilePoint[]): TilePoint[] {
  const out: TilePoint[] = [];
  for (const p of points) if (out.every((q) => Math.abs(q.x - p.x) > 4 || Math.abs(q.y - p.y) > 4)) out.push(p);
  return out;
}

describe('player building', () => {
  it('the planner only advises: nothing is built unless ordered', () => {
    const sim = new Simulation({ seed: SEED });
    sim.runTicks(DAY * 3);
    expect(sim.state.buildings.map((b) => b.type)).toEqual(['communal_hall']);
    expect(sim.state.planning.needs.length).toBeGreaterThan(0);
    expect(sim.getDevelopmentReport().needs.every((n) => n.blocked === null || typeof n.blocked === 'string')).toBe(true);
  });

  it('explains why a site is refused', () => {
    const sim = new Simulation({ seed: SEED });
    const h = hallOf(sim);
    expect(sim.checkPlacement('house', h.x, h.y)).toMatchObject({ ok: false, reason: expect.stringMatching(/already built|Overlaps/) });
    expect(sim.checkPlacement('house', h.x + 80, h.y)).toMatchObject({ ok: false, reason: expect.stringMatching(/Too far|explored/) });
    expect(sim.checkPlacement('communal_hall', h.x + 6, h.y).reason).toMatch(/new settlement/);
    expect(sim.orderBuilding('house', h.x, h.y).ok).toBe(false);
    expect(sim.state.buildings).toHaveLength(1);
  });

  it('an ordered house is built by the citizens', () => {
    const sim = new Simulation({ seed: SEED });
    const [site] = sitesFor(sim, 'house', 1);
    if (!site) throw new Error('no house site');
    const check = sim.checkPlacement('house', site.x, site.y);
    expect(check.ok).toBe(true);
    expect(check.access).not.toBeNull();
    const order = sim.orderBuilding('house', site.x, site.y);
    expect(order.ok).toBe(true);
    const house = sim.state.buildings.find((b) => b.id === order.id);
    expect(house).toMatchObject({ type: 'house', stage: 'planned', byPlayer: true });
    // The same spot is now taken by the plan.
    expect(sim.checkPlacement('house', site.x, site.y).ok).toBe(false);
    for (let d = 0; d < 12 && house?.stage !== 'operating'; d++) sim.runTicks(DAY);
    expect(house?.stage).toBe('operating');
  });

  it('player orders never expire while they wait for materials', () => {
    const sim = new Simulation({ seed: SEED });
    const sites = sitesFor(sim, 'warehouse', 1);
    const site = sites[0];
    if (!site) throw new Error('no site');
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    const order = sim.orderBuilding('warehouse', site.x, site.y);
    expect(order.ok).toBe(true);
    // Long past the planner's expiry, with nothing in store.
    const plan = sim.state.buildings.find((b) => b.id === order.id) as unknown as { plannedTick: number };
    plan.plannedTick = -DAY * 100;
    s.stockpile.wood = 0;
    s.stockpile.stone = 0;
    sim.runTicks(40);
    expect(sim.state.buildings.some((b) => b.id === order.id && b.stage === 'planned')).toBe(true);
  });

  it('cancelling returns the delivered materials; demolishing is carried out, returns half the cost and rehouses', () => {
    const sim = new Simulation({ seed: SEED });
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    const [a, b] = spread(sitesFor(sim, 'house', 80));
    if (!a || !b) throw new Error('no sites');
    const first = sim.orderBuilding('house', a.x, a.y);
    // Let it start receiving materials, then cancel.
    let house = sim.state.buildings.find((x) => x.id === first.id);
    for (let t = 0; t < DAY * 4 && house && (house.construction?.delivered.wood ?? 0) === 0; t += 20) sim.runTicks(20);
    house = sim.state.buildings.find((x) => x.id === first.id);
    const delivered = house?.construction?.delivered.wood ?? 0;
    const woodBefore = s.stockpile.wood;
    const cancel = sim.cancelBuilding(first.id as number);
    expect(cancel.ok).toBe(true);
    expect(sim.state.buildings.some((x) => x.id === first.id)).toBe(false);
    expect(s.stockpile.wood).toBe(woodBefore + delivered);
    expect(Array.from(sim.state.occupancy).includes(first.id as number)).toBe(false);

    // A finished house: demolish it.
    const second = sim.orderBuilding('house', b.x, b.y);
    const built = sim.state.buildings.find((x) => x.id === second.id);
    for (let d = 0; d < 14 && built?.stage !== 'operating'; d++) sim.runTicks(DAY);
    expect(built?.stage).toBe('operating');
    sim.runTicks(DAY);
    const residents = sim.state.citizens.filter((c) => c.homeId === second.id).length;
    expect(residents).toBeGreaterThan(0);
    const wood = s.stockpile.wood;
    const result = sim.demolishBuilding(second.id as number);
    expect(result.ok).toBe(true);
    // Demolition is an order: citizens pull the house down, and the refund lands when they finish.
    expect(sim.state.buildings.some((x) => x.id === second.id)).toBe(true);
    expect(s.stockpile.wood).toBe(wood);
    for (let t = 0; t < DAY * 6 && sim.state.buildings.some((x) => x.id === second.id); t += 10) sim.runTicks(10);
    expect(sim.state.buildings.some((x) => x.id === second.id)).toBe(false);
    expect(s.stockpile.wood).toBeGreaterThan(wood);
    expect(sim.state.citizens.some((c) => c.homeId === second.id)).toBe(false);
    sim.runTicks(DAY);
    expect(sim.state.citizens.length).toBeGreaterThan(0);

    // The hall stays.
    const hall = sim.state.buildings.find((x) => x.type === 'communal_hall');
    expect(sim.demolishBuilding(hall?.id as number).ok).toBe(false);
  });

  it('the build queue decides which project gets materials first', () => {
    const sim = new Simulation({ seed: SEED });
    const s = sim.state.settlements[0];
    if (!s) throw new Error('no settlement');
    const sites = spread(sitesFor(sim, 'house', 80));
    const [a, b, c] = sites;
    if (!a || !b || !c) throw new Error('no sites');
    const ids = [a, b, c].map((p) => sim.orderBuilding('house', p.x, p.y).id as number);
    expect(sim.getBuildQueue(s.id)).toEqual(ids);
    expect(sim.moveInBuildQueue(ids[2] as number, 'first').ok).toBe(true);
    expect(sim.getBuildQueue(s.id)).toEqual([ids[2], ids[0], ids[1]]);
    sim.moveInBuildQueue(ids[0] as number, 'down');
    expect(sim.getBuildQueue(s.id)).toEqual([ids[2], ids[1], ids[0]]);
    // Enough wood and stone for one house only: the front of the queue gets it.
    s.stockpile.wood = 20;
    s.stockpile.stone = 4;
    sim.runTicks(30);
    const stage = (id: number): string | undefined => sim.state.buildings.find((x) => x.id === id)?.stage;
    expect(stage(ids[2] as number)).not.toBe('planned');
    expect(stage(ids[0] as number)).toBe('planned');
  });

  it('the player may join more than four fields (and pays the crowding penalty)', () => {
    const sim = new Simulation({ seed: SEED });
    const farms = sitesFor(sim, 'farm', 1);
    const start = farms[0];
    if (!start) throw new Error('no farm site');
    expect(sim.orderBuilding('farm', start.x, start.y).ok).toBe(true);
    // Keep adding fields that touch the group until a fifth is refused or placed.
    let placed = 1;
    let note = '';
    for (let k = 0; k < 40 && placed < 5; k++) {
      const next = sitesFor(sim, 'farm', 60).find((p) => {
        const check = sim.checkPlacement('farm', p.x, p.y);
        return check.ok && check.notes.some((n) => /group of/.test(n));
      });
      if (!next) break;
      const check = sim.checkPlacement('farm', next.x, next.y);
      sim.orderBuilding('farm', next.x, next.y);
      placed++;
      if (placed === 5) note = check.notes.join(' ');
    }
    if (placed === 5) expect(note).toMatch(/crowds the land/);
  });
});
