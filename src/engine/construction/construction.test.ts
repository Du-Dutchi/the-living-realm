import { describe, expect, it } from 'vitest';
import {
  ALL_BUILDING_TYPES,
  BUILDING_DEFS,
  BuildingStage,
  BuildingType,
  createBuilding,
  isProject,
  storageCapacity,
  type Building,
} from '../buildings';
import { CONSTRUCTION, FOOTPATHS, PLANNING, TIME } from '../config/balance';
import { createRng } from '../core/rng';
import { Simulation } from '../core/Simulation';
import { availableGood, housingStatus, waterCapacity } from '../economy';
import {
  PathLevel,
  canHoldPath,
  createPathNetwork,
  pathCostFactor,
  recordStep,
  updateFootpaths,
  upgradePath,
} from '../infrastructure';
import { Pathfinder } from '../pathfinding';
import { assessNeeds, chooseSite, createSiteContext, evaluateSite, projectLimit, rectGap } from '../planning';
import { setPolicyValue, targetMultipliers, syncLocalPolicy } from '../policies';
import { ResourceType } from '../resources';
import { TERRAIN_INFO, type Terrain } from '../world/terrain';
import { reserveSite } from './index';

const SEED = 'construction-a';
const DAY = TIME.TICKS_PER_DAY;

function settlement(sim: Simulation) {
  const s = sim.state.settlements[0];
  if (!s) throw new Error('no settlement');
  return s;
}

function needOf(sim: Simulation, type: BuildingType) {
  return assessNeeds(sim.state, settlement(sim).id, sim.services.analysis).find((n) => n.type === type);
}

/** Set policy sliders and skip the easing. */
function setPolicies(sim: Simulation, values: Partial<Record<Parameters<typeof setPolicyValue>[1], number>>): void {
  for (const [id, v] of Object.entries(values)) setPolicyValue(sim.state.policies, id as Parameters<typeof setPolicyValue>[1], v);
  Object.assign(sim.state.policies.effective, targetMultipliers(sim.state.policies.values));
  for (const s of sim.state.settlements) {
    syncLocalPolicy(sim.state.policies, s.policy, s.policyOverrides);
    Object.assign(s.policy.effective, targetMultipliers(s.policy.values));
  }
}

function plan(sim: Simulation, type: BuildingType): Building {
  const ctx = createSiteContext(sim.state, sim.services.analysis, settlement(sim).id);
  const site = ctx ? chooseSite(ctx, type, createRng(7)) : null;
  if (!site) throw new Error(`no site for ${type}`);
  const b = createBuilding({
    id: sim.state.nextEntityId++,
    type,
    settlementId: settlement(sim).id,
    centre: site.centre,
    stage: BuildingStage.Planned,
    tick: sim.clock.tick,
    reason: 'test',
    priority: 1,
  });
  sim.state.buildings.push(b);
  return b;
}

// ── Catalogue ──────────────────────────────────────────────────────────────

describe('building catalogue', () => {
  it('defines the settlement and defence buildings', () => {
    expect([...ALL_BUILDING_TYPES].sort()).toEqual(
      ['communal_hall', 'farm', 'granary', 'house', 'lumber_camp', 'market', 'quarry', 'ranch', 'scriptorium', 'warehouse', 'well', 'workshop',
        'fence', 'gate', 'wall', 'tower'].sort(),
    );
  });

  it('gives every building the full set of properties', () => {
    for (const type of ALL_BUILDING_TYPES) {
      const d = BUILDING_DEFS[type];
      expect(d.type).toBe(type);
      expect(d.width).toBeGreaterThanOrEqual(1);
      expect(d.height).toBeGreaterThanOrEqual(1);
      expect(Object.values(d.cost).reduce((a, b) => a + (b ?? 0), 0)).toBeGreaterThan(0); // construction cost / materials
      expect(d.buildWork).toBeGreaterThan(0); // duration
      expect(d.builders).toBeGreaterThanOrEqual(1);
      expect(d.workers).toBeGreaterThanOrEqual(0); // workforce capacity
      expect(d.storage).toBeDefined(); // storage capacity
      expect(d.production === null || typeof d.production.kind === 'string').toBe(true);
      expect(d.terrain.allowed.length).toBeGreaterThan(0); // terrain requirements
      expect(Object.values(d.maintenance).reduce((a, b) => a + (b ?? 0), 0)).toBeGreaterThan(0); // upkeep
      for (const t of d.terrain.allowed) expect(TERRAIN_INFO[t].walkable && !TERRAIN_INFO[t].isWater).toBe(true);
      // Production buildings employ workers; others need none.
      if (d.production?.kind === 'study') expect(d.production.scholars).toBeGreaterThan(0);
      else if (d.production && d.production.kind !== 'gather_base') expect(d.workers).toBeGreaterThan(0);
    }
    expect(BUILDING_DEFS.communal_hall.plannable).toBe(false);
    expect(ALL_BUILDING_TYPES.filter((t) => BUILDING_DEFS[t].plannable)).toHaveLength(15);
  });
});

// ── Site selection ─────────────────────────────────────────────────────────

describe('site selection', () => {
  it('measures the gap between footprints', () => {
    const a = { x: 0, y: 0, width: 2, height: 2 };
    expect(rectGap(a, { x: 2, y: 0, width: 2, height: 2 })).toBe(0); // touching
    expect(rectGap(a, { x: 4, y: 1, width: 1, height: 1 })).toBe(2);
    expect(rectGap(a, { x: 1, y: 1, width: 2, height: 2 })).toBe(-1); // overlapping
  });

  it('only chooses valid, reachable, well-spaced sites', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const { world, explored, occupancy } = sim.state;
    for (const type of [BuildingType.House, BuildingType.Well, BuildingType.Warehouse, BuildingType.Workshop]) {
      const b = plan(sim, type);
      const def = BUILDING_DEFS[type];
      for (let y = b.y; y < b.y + b.height; y++) {
        for (let x = b.x; x < b.x + b.width; x++) {
          const i = y * world.width + x;
          expect(def.terrain.allowed).toContain(world.terrain[i] as Terrain);
          expect(explored[i]).toBe(1);
          expect(occupancy[i]).toBe(0);
          expect(world.resource[i]).toBe(ResourceType.None);
          expect(world.buildSuitability[i] as number).toBeGreaterThanOrEqual(def.terrain.minSuitability);
        }
      }
      for (const other of sim.state.buildings) {
        if (other !== b) expect(rectGap(b, other)).toBeGreaterThanOrEqual(PLANNING.SITE_SPACING);
      }
    }
  });

  it('rejects water, occupied and resource tiles', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const ctx = createSiteContext(sim.state, sim.services.analysis, settlement(sim).id);
    if (!ctx) throw new Error('no context');
    const hall = sim.state.buildings[0] as Building;
    expect(evaluateSite(ctx, BuildingType.House, { x: hall.x + 1, y: hall.y + 1 })).toBeNull(); // on the hall
    const { world } = sim.state;
    let water = -1;
    let resource = -1;
    for (let i = 0; i < world.terrain.length && (water < 0 || resource < 0); i++) {
      if (water < 0 && TERRAIN_INFO[world.terrain[i] as Terrain].isWater) water = i;
      if (resource < 0 && world.resource[i] !== ResourceType.None) resource = i;
    }
    for (const i of [water, resource]) {
      expect(evaluateSite(ctx, BuildingType.Well, { x: i % world.width, y: Math.floor(i / world.width) })).toBeNull();
    }
  });

  it('puts farms on fertile soil and lumber camps beside timber', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const { world } = sim.state;
    const farm = plan(sim, BuildingType.Farm);
    let fertility = 0;
    for (let y = farm.y; y < farm.y + farm.height; y++) for (let x = farm.x; x < farm.x + farm.width; x++) fertility += world.fertility[y * world.width + x] as number;
    expect(fertility / (farm.width * farm.height)).toBeGreaterThanOrEqual(BUILDING_DEFS.farm.terrain.minFertility ?? 0);

    const camp = plan(sim, BuildingType.LumberCamp);
    const req = BUILDING_DEFS.lumber_camp.terrain.nearResource;
    if (!req) throw new Error('lumber camp needs timber');
    let timber = 0;
    const cx = camp.x + 1;
    const cy = camp.y + 1;
    for (let y = cy - req.radius; y <= cy + req.radius; y++) {
      for (let x = cx - req.radius; x <= cx + req.radius; x++) {
        const i = y * world.width + x;
        if ((x - cx) ** 2 + (y - cy) ** 2 <= req.radius ** 2 && world.resource[i] === ResourceType.Timber) timber += world.resourceAmount[i] as number;
      }
    }
    expect(timber).toBeGreaterThanOrEqual(req.minAmount);
  });

  it('clusters homes near the hall rather than on a fixed grid', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const hall = sim.state.buildings[0] as Building;
    const houses = [plan(sim, BuildingType.House), plan(sim, BuildingType.House), plan(sim, BuildingType.House)];
    for (const h of houses) expect(Math.hypot(h.x - hall.x, h.y - hall.y)).toBeLessThan(12);
    // Not all lined up on a single row or column.
    const xs = new Set(houses.map((h) => h.x));
    const ys = new Set(houses.map((h) => h.y));
    expect(xs.size > 1 && ys.size > 1).toBe(true);
  });
});

// ── Development needs ─────────────────────────────────────────────────────

describe('development needs', () => {
  it('a housing shortage generates demand for houses, which planned houses satisfy', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const before = needOf(sim, BuildingType.House);
    expect(before?.urgency).toBeGreaterThan(0.5);
    expect(before?.reason).toMatch(/communal hall/);
    // Families need a house each; single adults lodge four to a house.
    let planned = 0;
    while (/communal hall/.test(needOf(sim, BuildingType.House)?.reason ?? '') && planned < 12) {
      plan(sim, BuildingType.House);
      planned++;
    }
    const households = sim.state.households.length;
    expect(planned).toBeGreaterThan(0);
    expect(planned).toBeLessThanOrEqual(households);
    expect(needOf(sim, BuildingType.House)?.reason ?? '').not.toMatch(/communal hall/);
  });

  it('a food shortage generates urgent demand for farms', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    settlement(sim).stockpile.food = 0;
    expect(needOf(sim, BuildingType.Farm)?.urgency).toBe(1);
    settlement(sim).stockpile.food = 500;
    expect(needOf(sim, BuildingType.Farm)?.urgency).toBeLessThan(1);
  });

  it('insufficient storage generates demand for warehouses and granaries', () => {
    // Granaries need Raised granaries (an Agricultural Age technology).
    const sim = new Simulation({ autoBuild: true, seed: SEED, age: 3 });
    expect(needOf(sim, BuildingType.Warehouse)).toBeUndefined();
    // The hall starts at the starting age's level, so its storage is scaled (+25 % a level).
    const cap = storageCapacity(sim.state.buildings, settlement(sim).id);
    settlement(sim).stockpile.wood = Math.round(cap.wood * 0.93);
    expect(needOf(sim, BuildingType.Warehouse)?.urgency).toBeGreaterThan(0);
    settlement(sim).stockpile.food = Math.round(cap.food * 0.95);
    expect(needOf(sim, BuildingType.Granary)?.urgency).toBeGreaterThan(0);
  });

  it('a water shortage generates demand for wells, which a planned well satisfies', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const pop = sim.state.citizens.length;
    expect(waterCapacity(sim.state, settlement(sim).id, sim.services.analysis)).toBeLessThan(pop);
    expect(needOf(sim, BuildingType.Well)?.urgency).toBeGreaterThan(0.5);
    plan(sim, BuildingType.Well);
    expect(needOf(sim, BuildingType.Well)).toBeUndefined();
  });

  it('high timber demand encourages a lumber camp', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    settlement(sim).stockpile.wood = 0;
    const low = needOf(sim, BuildingType.LumberCamp);
    expect(low?.urgency).toBeGreaterThan(0.5);
    settlement(sim).stockpile.wood = 140;
    expect(needOf(sim, BuildingType.LumberCamp)).toBeUndefined();
  });
});

// ── Construction process ───────────────────────────────────────────────────

describe('construction process', () => {
  it('never reserves a site without the full bill of materials', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const s = settlement(sim);
    s.stockpile.wood = 5;
    s.stockpile.stone = 0;
    const house = plan(sim, BuildingType.House);
    expect(reserveSite(sim.state, house)).toBe(false);
    expect(house.stage).toBe(BuildingStage.Planned);
    expect(sim.state.occupancy[house.y * sim.state.world.width + house.x]).toBe(0);

    s.stockpile.wood = 30;
    s.stockpile.stone = 10;
    expect(reserveSite(sim.state, house)).toBe(true);
    expect(house.stage).toBe(BuildingStage.SiteReserved);
    expect(sim.state.occupancy[house.y * sim.state.world.width + house.x]).toBe(house.id);
    expect(house.construction?.reserved.wood).toBe(20);
    expect(availableGood(sim.state, s.id, 'wood')).toBe(10);
    expect(availableGood(sim.state, s.id, 'stone')).toBe(6);
  });

  it('goes planned → site reserved → supplying → constructing → complete → operating, with materials carried by hand', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    setPolicies(sim, { housing_construction: 100 });
    const s = settlement(sim);
    s.stockpile.wood = 60;
    s.stockpile.stone = 20;
    const house = plan(sim, BuildingType.House);
    const stages = new Set<string>([house.stage]);
    let carried = 0;
    let workBeforeDelivery = 0;
    let completed = false;
    sim.events.on('buildingCompleted', ({ id }) => {
      if (id === house.id) completed = true;
    });
    for (let t = 0; t < DAY * 6 && house.stage !== BuildingStage.Operating; t++) {
      sim.runTicks(1);
      stages.add(house.stage);
      for (const c of sim.state.citizens) if (c.inventory.forBuilding === house.id) carried = Math.max(carried, c.inventory.amount);
      const job = house.construction;
      if (job && house.stage === BuildingStage.Supplying) workBeforeDelivery = Math.max(workBeforeDelivery, job.work);
    }
    expect([...stages]).toEqual(
      expect.arrayContaining(['planned', 'site_reserved', 'supplying', 'constructing', 'complete', 'operating']),
    );
    expect(carried).toBeGreaterThan(0); // someone physically carried materials
    expect(workBeforeDelivery).toBe(0); // no building before everything arrived
    expect(completed).toBe(true);
    expect(house.construction).toBeNull();
    // The new house is lived in, by one family or by lodgers, within its beds.
    const residents = sim.state.citizens.filter((c) => c.homeId === house.id);
    expect(residents.length).toBeGreaterThan(0);
    expect(residents.length).toBeLessThanOrEqual(BUILDING_DEFS.house.housing);
    // Everyone counted as housed lives in a house (another may have been finished meanwhile).
    const inHouses = sim.state.citizens.filter((c) => sim.state.buildings.some((b) => b.id === c.homeId && b.type === BuildingType.House && b.stage === BuildingStage.Operating));
    expect(housingStatus(sim.state, s.id).housed).toBe(inHouses.length);
  });

  it('never lets reservations exceed what is in storage', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    for (let t = 0; t < DAY * 6; t++) {
      sim.runTicks(1);
      for (const g of ['wood', 'stone'] as const) {
        expect(availableGood(sim.state, settlement(sim).id, g)).toBeGreaterThanOrEqual(0);
        const reserved = sim.state.buildings.reduce((n, b) => n + (b.construction?.reserved[g] ?? 0), 0);
        expect(reserved).toBeLessThanOrEqual(settlement(sim).stockpile[g] + 1e-9);
      }
    }
  });

  it('prevents excessive construction: projects stay within the policy limit and homes within need', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    for (let day = 0; day < 12; day++) {
      for (let t = 0; t < DAY; t += 10) {
        sim.runTicks(10);
        const projects = sim.state.buildings.filter((b) => isProject(b)).length;
        expect(projects).toBeLessThanOrEqual(PLANNING.PROJECTS_MAX);
      }
      // Never more houses than households, plus the spare and those started this round.
      const houses = sim.state.buildings.filter((b) => b.type === 'house').length;
      expect(houses).toBeLessThanOrEqual(sim.state.households.length + PLANNING.SPARE_HOUSES + PLANNING.PROJECTS_MAX);
    }
  });

  it('repairs worn buildings through the same pipeline', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 2);
    const hall = sim.state.buildings[0] as Building;
    hall.condition = CONSTRUCTION.REPAIR_BELOW - 1;
    settlement(sim).stockpile.wood += 20;
    settlement(sim).stockpile.stone += 10;
    sim.runTicks(DAY - (sim.clock.tick % DAY)); // next daily wear check opens the repair
    expect(hall.construction?.kind).toBe('repair');
    sim.runTicks(DAY * 3);
    expect(hall.construction).toBeNull();
    // Restored to 100, less any wear since.
    expect(hall.condition).toBeGreaterThan(100 - 3 * CONSTRUCTION.DECAY_PER_DAY - 1);
  });
});

// ── Policy integration ─────────────────────────────────────────────────────

describe('construction and government policy', () => {
  it('maps the construction weight to a project limit', () => {
    expect(projectLimit(0)).toBe(0);
    expect(projectLimit(1)).toBe(2);
    expect(projectLimit(2.5)).toBe(PLANNING.PROJECTS_MAX);
    expect(projectLimit(2.5)).toBeGreaterThan(projectLimit(0.5));
  });

  it('builds nothing new when construction is not a priority', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    setPolicies(sim, { housing_construction: 0, infrastructure: 0 });
    sim.runTicks(DAY * 3);
    expect(sim.state.buildings).toHaveLength(1);
    expect(sim.state.planning.needs.every((n) => n.blocked !== null)).toBe(true);
  });

  it('policy weights reorder what the planner wants first', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    setPolicies(sim, { food_production: 100, housing_construction: 10, infrastructure: 10 });
    sim.runTicks(PLANNING.INTERVAL_TICKS);
    const first = sim.state.planning.needs[0];
    expect(first?.type).toBe('farm');

    const sim2 = new Simulation({ autoBuild: true, seed: SEED });
    setPolicies(sim2, { food_production: 10, housing_construction: 100, infrastructure: 10 });
    sim2.runTicks(PLANNING.INTERVAL_TICKS);
    expect(sim2.state.planning.needs[0]?.type).toBe('house');
  });
});

// ── Footpaths ──────────────────────────────────────────────────────────────

describe('organic footpaths', () => {
  function tinyState() {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    return { sim, state: { world: sim.state.world, occupancy: sim.state.occupancy, roads: createPathNetwork(sim.state.world.width * sim.state.world.height) } };
  }

  it('turns frequently travelled tiles into footpaths, and lets unused ones fade', () => {
    const { sim, state } = tinyState();
    const hall = sim.state.buildings[0] as Building;
    const i = (hall.access?.y ?? 0) * sim.state.world.width + (hall.access?.x ?? 0);
    expect(canHoldPath(state, i)).toBe(true);
    for (let n = 0; n < FOOTPATHS.FOOTPATH_AT; n++) recordStep(state.roads, i);
    updateFootpaths(state, 1);
    expect(state.roads.level[i]).toBe(PathLevel.Footpath);
    expect(pathCostFactor(state.roads, i)).toBeLessThan(1);
    // A few days without traffic and the grass grows back.
    for (let d = 0; d < 20; d++) updateFootpaths(state, FOOTPATHS.DAILY_RETENTION);
    expect(state.roads.level[i]).toBe(PathLevel.None);
  });

  it('never forms paths on water or under buildings, but keeps built roads', () => {
    const { sim, state } = tinyState();
    const hall = sim.state.buildings[0] as Building;
    const under = hall.y * sim.state.world.width + hall.x;
    for (let n = 0; n < 100; n++) recordStep(state.roads, under);
    updateFootpaths(state, 1);
    expect(state.roads.level[under]).toBe(PathLevel.None);

    const road = (hall.access?.y ?? 0) * sim.state.world.width + (hall.access?.x ?? 0);
    expect(upgradePath(state.roads, road, PathLevel.DirtRoad)).toBe(true);
    for (let d = 0; d < 30; d++) updateFootpaths(state, FOOTPATHS.DAILY_RETENTION);
    expect(state.roads.level[road]).toBe(PathLevel.DirtRoad);
    expect(pathCostFactor(state.roads, road)).toBeLessThan(FOOTPATHS.COST_FACTOR[1]);
  });

  it('pathfinding prefers footpaths when they are cheaper', () => {
    // Open 9×5 field; a footpath bends along the top. A* should take it over the straight middle line.
    const width = 9;
    const height = 5;
    const roads = createPathNetwork(width * height);
    for (let x = 0; x < width; x++) roads.level[x] = PathLevel.PavedRoad;
    roads.level[width] = PathLevel.PavedRoad; // (0,1)
    roads.level[width + width - 1] = PathLevel.PavedRoad; // (8,1)
    const pf = new Pathfinder({
      width,
      height,
      minCost: 0.45,
      cost: (i) => FOOTPATHS.COST_FACTOR[roads.level[i] as 0 | 1 | 2 | 3 | 4] ?? 1,
    });
    const path = pf.findPath(width * 1 + 0, width * 1 + 8) ?? [];
    expect(path.some((t) => t < width)).toBe(true); // used the top row
  });

  it('settlements wear real footpaths into the ground over time', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 8);
    let paths = 0;
    for (const l of sim.state.roads.level) if (l >= PathLevel.Footpath) paths++;
    expect(paths).toBeGreaterThan(5);
  });
});

// ── Autonomous development ─────────────────────────────────────────────────

describe('autonomous development (no player input)', () => {
  it('a settlement plans, builds and uses a range of buildings on its own and keeps everyone alive', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const deaths: string[] = [];
    sim.events.on('citizenDied', ({ name }) => deaths.push(name));
    // 30 days: since Phase 8 a scout is out for much of the first month, so the
    // workshop opens a few days later than it used to.
    sim.runTicks(DAY * 30);
    const operating = new Set(sim.state.buildings.filter((b) => b.stage === 'operating').map((b) => b.type));
    expect(operating.size).toBeGreaterThanOrEqual(6);
    for (const t of ['house', 'farm', 'well'] as const) expect(operating.has(t)).toBe(true);
    expect(deaths).toEqual([]);
    expect(sim.state.citizens.length).toBeGreaterThanOrEqual(12);
    expect(housingStatus(sim.state, settlement(sim).id).housed).toBeGreaterThan(0);
    // Farms produced and scholars studied; a workshop must wait for Improved tools.
    expect(settlement(sim).ledger.produced.food).toBeGreaterThan(0);
    expect(sim.state.progress.knowledge).toBeGreaterThan(0);
    expect(sim.state.buildings.some((b) => b.type === 'workshop')).toBe(false);
  });

  it('once Improved tools is known it also builds a workshop that makes tools', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED, age: 3 });
    // Scholars take a share of the labour, so the workshop opens around day 30.
    sim.runTicks(DAY * 40);
    expect(sim.state.buildings.some((b) => b.type === 'workshop' && b.stage === 'operating')).toBe(true);
    expect(settlement(sim).stockpile.tools).toBeGreaterThan(0);
  }, 30_000);

  it('develops identically from the same seed', () => {
    const a = new Simulation({ autoBuild: true, seed: SEED });
    const b = new Simulation({ autoBuild: true, seed: SEED });
    a.runTicks(DAY * 3);
    b.runTicks(DAY * 3);
    expect(a.state.buildings).toEqual(b.state.buildings);
    expect(Array.from(a.state.roads.level)).toEqual(Array.from(b.state.roads.level));
  });
});
