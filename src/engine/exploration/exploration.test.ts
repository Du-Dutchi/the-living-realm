import { describe, expect, it } from 'vitest';
import { EXPLORATION, TIME } from '../config/balance';
import { TileChangeLog } from '../core/changes';
import { tickToCalendar } from '../core/calendar';
import { Simulation } from '../core/Simulation';
import { reviewAdvice } from '../advisors';
import { targetMultipliers } from '../policies';
import { abandonAction } from '../citizens/actions';
import { SuitabilityModel, SUITABILITY_UNKNOWN, VisibilityMap, loseDiscoveries, noteExplored, shareDiscoveries, type VisibilityEnv } from './index';

const SEED = 'riverlands';
const DAY = TIME.TICKS_PER_DAY;

function env(width: number, height: number, explored: Uint8Array, changes: TileChangeLog, found: number[] = []): VisibilityEnv {
  return { width, height, explored, changes, tick: 0, onExplored: (i) => found.push(i) };
}

/** Sets a policy and skips the easing, so the change applies at once. */
function setPolicyNow(sim: Simulation, id: 'exploration', value: number): void {
  sim.setPolicy(id, value);
  Object.assign(sim.state.policies.effective, targetMultipliers(sim.state.policies.values));
  for (const s of sim.state.settlements) Object.assign(s.policy.effective, targetMultipliers(s.policy.values));
}

function hall(sim: Simulation) {
  const h = sim.state.buildings.find((b) => b.id === sim.state.settlements[0]?.storageBuildingId)?.access;
  if (!h) throw new Error('no hall');
  return h;
}

// ── Change log & visibility ────────────────────────────────────────────────

describe('tile change log', () => {
  it('reports what changed since a cursor, and asks for a full refresh after overflowing', () => {
    const log = new TileChangeLog();
    const start = log.cursor;
    log.push(5);
    log.push(9);
    const a = log.since(start);
    expect(a.indices).toEqual([5, 9]);
    expect(a.overflow).toBe(false);
    expect(log.since(a.cursor).indices).toEqual([]);
    for (let k = 0; k < TileChangeLog.CAPACITY + 1; k++) log.push(1);
    expect(log.since(a.cursor).overflow).toBe(true);
  });
});

describe('visibility map', () => {
  it('explores what a viewer sees and forgets nothing when they move on', () => {
    const w = 40;
    const h = 40;
    const explored = new Uint8Array(w * h);
    const changes = new TileChangeLog();
    const found: number[] = [];
    const vis = new VisibilityMap(w, h);
    const e = env(w, h, explored, changes, found);

    const first = vis.setViewer(1, 10, 10, 3, e);
    expect(first).toBeGreaterThan(20);
    expect(found.length).toBe(first);
    expect(vis.isVisible(10 * w + 10)).toBe(true);
    expect(explored[10 * w + 10]).toBe(1);

    vis.setViewer(1, 30, 30, 3, { ...e, tick: 50 });
    // Left behind: explored but no longer in sight, and remembered as last seen at tick 50.
    expect(vis.isVisible(10 * w + 10)).toBe(false);
    expect(explored[10 * w + 10]).toBe(1);
    expect(vis.lastSeen[10 * w + 10]).toBe(50);
    expect(vis.isVisible(30 * w + 30)).toBe(true);

    vis.removeViewer(1, e);
    expect(vis.isVisible(30 * w + 30)).toBe(false);
    expect(vis.viewerIds()).toEqual([]);
  });

  it('counts overlapping viewers, so a tile stays visible while anyone sees it', () => {
    const w = 20;
    const explored = new Uint8Array(w * w);
    const e = env(w, w, explored, new TileChangeLog());
    const vis = new VisibilityMap(w, w);
    vis.setViewer(1, 5, 5, 2, e);
    vis.setViewer(2, 6, 5, 2, e);
    vis.removeViewer(1, e);
    expect(vis.isVisible(5 * w + 5)).toBe(true);
    vis.removeViewer(2, e);
    expect(vis.isVisible(5 * w + 5)).toBe(false);
  });

  it('updates incrementally: a short step touches only the edges of sight, not the map', () => {
    const w = 256;
    const explored = new Uint8Array(w * w);
    const changes = new TileChangeLog();
    const e = env(w, w, explored, changes);
    const vis = new VisibilityMap(w, w);
    vis.setViewer(1, 100, 100, 7, e);
    const before = changes.cursor;
    vis.setViewer(1, 101, 100, 7, e);
    const step = changes.since(before).indices.length;
    expect(step).toBeGreaterThan(0);
    expect(step).toBeLessThan(60); // two arcs of a radius-7 disc
    // Standing still costs nothing.
    const still = changes.cursor;
    vis.setViewer(1, 101, 100, 7, e);
    expect(changes.since(still).indices.length).toBe(0);
  });
});

// ── In the simulation ──────────────────────────────────────────────────────

describe('fog of war in the simulation', () => {
  it('starts with the founders’ surroundings known and the rest of the realm unexplored', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(11); // viewers take their places on the first ticks
    const h = hall(sim);
    const { width } = sim.state.world;
    expect(sim.getTileVisibility(h.y * width + h.x)).toBe('visible');
    expect(sim.state.explored[h.y * width + h.x]).toBe(1);
    const corner = h.x > width / 2 ? 0 : width - 1;
    expect(sim.getTileVisibility(corner)).toBe('unexplored');
    expect(sim.getSnapshot().explored).toBeGreaterThan(0);
    expect(sim.getSnapshot().explored).toBeLessThan(0.2);
    expect(sim.getChronicle().some((c) => c.title === 'What the founders knew of the land')).toBe(true);
  });

  it('conceals everything about unexplored tiles', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const { world, explored } = sim.state;
    let i = explored.findIndex((v, k) => v === 0 && (world.resourceAmount[k] as number) > 0);
    if (i < 0) i = explored.indexOf(0);
    const info = sim.getTileInfo(i % world.width, Math.floor(i / world.width));
    expect(info?.visibility).toBe('unexplored');
    expect(info?.terrainName).toBe('Unexplored');
    expect(info?.resourceAmount).toBe(0);
    expect(info?.fertility).toBe(0);
    expect(info?.building).toBeNull();
    expect(info?.traffic).toBe(0);
  });

  it('remembers explored land out of sight without revealing what happens there now', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    sim.runTicks(DAY * 2);
    const { world } = sim.state;
    let i = -1;
    for (let k = 0; k < world.width * world.height; k++) {
      // Seen by someone and since left behind (not only known from the founders' survey).
      if (sim.getTileVisibility(k) === 'explored' && (sim.services.visibility.lastSeen[k] as number) >= 0) {
        i = k;
        break;
      }
    }
    expect(i).toBeGreaterThanOrEqual(0);
    sim.state.roads.traffic[i] = 50; // activity nobody is there to see
    const info = sim.getTileInfo(i % world.width, Math.floor(i / world.width));
    expect(info?.visibility).toBe('explored');
    expect(info?.traffic).toBe(0);
    expect(info?.lastSeenDaysAgo).not.toBeNull();
  });

  it('reports changed tiles to renderers as sight moves, rather than the whole map', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const start = sim.tileChangesSince(0).cursor;
    sim.runTicks(20);
    const changes = sim.tileChangesSince(start);
    expect(changes.overflow).toBe(false);
    expect(changes.indices.length).toBeGreaterThan(0);
    expect(changes.indices.length).toBeLessThan(sim.state.world.width * sim.state.world.height);
  });
});

// ── Discoveries ────────────────────────────────────────────────────────────

describe('discoveries', () => {
  /** Feeds a not-yet-found feature's tiles to `noteExplored` until it is discovered. */
  function discoverOne(sim: Simulation, witness: { citizenId: number | null; name: string | null; away: boolean }) {
    const index = sim.services.features;
    const id = index.components.findIndex((c, k) => sim.state.discoveries.found[k] === 0 && c.kind !== 'settlement_site');
    expect(id).toBeGreaterThanOrEqual(0);
    for (const map of [index.terrainMap, index.mineralMap, index.passMap]) {
      for (let i = 0; i < map.length; i++) {
        if (map[i] !== id) continue;
        const found = noteExplored(sim.state, index, i, sim.clock.tick, witness);
        const hit = found.find((d) => d.componentId === id);
        if (hit) return hit;
      }
    }
    throw new Error('feature was never discovered');
  }

  it('records a feature once enough of it has been seen, shared at once when found near home', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const d = discoverOne(sim, { citizenId: null, name: null, away: false });
    expect(d.shared).toBe(true);
    expect(sim.getDiscoveries().some((v) => v.id === d.id)).toBe(true);
  });

  it('keeps a scout’s findings pending until they return, and loses them if they die', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const scout = sim.state.citizens[0];
    if (!scout) throw new Error('no citizen');
    const a = discoverOne(sim, { citizenId: scout.id, name: scout.name, away: true });
    expect(a.shared).toBe(false);
    expect(sim.getDiscoveries().some((v) => v.id === a.id)).toBe(false);
    expect(shareDiscoveries(sim.state, scout.id, sim.clock.tick).map((x) => x.id)).toEqual([a.id]);
    expect(sim.getDiscoveries().some((v) => v.id === a.id)).toBe(true);

    const b = discoverOne(sim, { citizenId: scout.id, name: scout.name, away: true });
    const lost = loseDiscoveries(sim.state, sim.services.features, scout.id);
    expect(lost.map((x) => x.id)).toEqual([b.id]);
    expect(sim.state.discoveries.list.some((x) => x.id === b.id)).toBe(false);
    expect(sim.state.discoveries.found[b.componentId]).toBe(0); // can be found again
  });

  it('gives every feature a distinct, natural name', () => {
    for (const seed of [SEED, 'construction-a', 'advisor-tests']) {
      const sim = new Simulation({ autoBuild: true, seed });
      const names = sim.services.features.components.map((c) => c.name);
      expect(new Set(names).size).toBe(names.length);
      expect(names.filter((n) => /\d/.test(n))).toEqual([]);
    }
  });
});

// ── Expeditions ────────────────────────────────────────────────────────────

describe('scouting expeditions', () => {
  it('turns a scout back before they enter visible vine growth on an existing route', () => {
    const sim = new Simulation({ seed: SEED });
    sim.runTicks(2);
    const { state } = sim;
    const scout = state.citizens[0]!;
    abandonAction(scout, state);
    const home = hall(sim);
    const x = [home.x + 1, home.x - 1].find((x) => state.occupancy[home.y * state.world.width + x] === 0 &&
      Number.isFinite(state.world.moveCost[home.y * state.world.width + x]))!;
    const vine = home.y * state.world.width + x;
    expect(sim.services.visibility.isVisible(vine)).toBe(true);
    scout.x = home.x + 0.5;
    scout.y = home.y + 0.5;
    scout.thirst = scout.hunger = scout.stress = scout.sickTicks = 0;
    scout.energy = 90;
    scout.supplies = EXPLORATION.RATIONS;
    scout.expedition = {
      regionId: 1, startedTick: sim.clock.tick, legs: 1, returning: false, returnReason: null,
      water: EXPLORATION.WATERSKIN, camping: false, charted: 0,
    };
    scout.action = { ...scout.action, kind: 'explore', phase: 'to_target', targetX: x, targetY: home.y, taskId: null };
    scout.path = { tiles: [vine], index: 0 };
    state.redOnes.vines.set(vine, { stage: 'light', health: 2, stageAt: Infinity });
    sim.runTicks(1);
    expect(scout.x).toBe(home.x + 0.5);
    expect(scout.expedition).toMatchObject({ returning: true, returnReason: 'red vines blocked the way' });
    expect(state.exploration.regionCooldown[1]).toBeGreaterThan(sim.clock.tick);
  });

  it('sends scouts with rations to the frontier; they chart new land and come home', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const startExplored = sim.getSnapshot().explored;
    let sawRations = false;
    for (let t = 0; t < DAY * 16; t += 20) {
      sim.runTicks(20);
      if (sim.state.citizens.some((c) => c.expedition && !c.expedition.returning && c.supplies > 0)) sawRations = true;
    }
    expect(sim.state.exploration.expeditionsSent).toBeGreaterThan(0);
    expect(sim.state.exploration.expeditionsReturned).toBeGreaterThan(0);
    expect(sawRations).toBe(true);
    expect(sim.getSnapshot().explored).toBeGreaterThan(startExplored + 0.01);
    expect(sim.getDiscoveries().length).toBeGreaterThan(0);
  });

  it('sends nobody while Exploration has no priority', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    setPolicyNow(sim, 'exploration', 0);
    sim.runTicks(DAY * 8);
    expect(sim.state.exploration.expeditionsSent).toBe(0);
    expect(sim.state.board.tasks.some((t) => t.kind === 'scout')).toBe(false);
  });

  it('never sends a small settlement’s people out in numbers', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    setPolicyNow(sim, 'exploration', 100);
    let most = 0;
    for (let d = 0; d < 6; d++) {
      sim.runTicks(DAY);
      most = Math.max(most, sim.state.citizens.filter((c) => c.expedition).length);
    }
    const spare = Math.max(1, Math.floor(sim.state.citizens.length / EXPLORATION.POP_PER_SCOUT));
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(Math.min(EXPLORATION.MAX_EXPEDITIONS, spare + 1));
  });

  it('sets out on no new expeditions in winter', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const winter = 3 * TIME.DAYS_PER_SEASON * DAY;
    sim.runTicks(winter + DAY);
    const starts: number[] = [];
    for (let d = 0; d < 6; d++) {
      sim.runTicks(DAY);
      for (const c of sim.state.citizens) if (c.expedition) starts.push(c.expedition.startedTick);
      expect(sim.state.board.tasks.some((t) => t.kind === 'scout' && t.reservedBy === null)).toBe(false);
    }
    for (const t of starts) if (t > winter + 10) expect(tickToCalendar(t).seasonIndex).not.toBe(3);
  });

  it('is deterministic', () => {
    const run = () => {
      const sim = new Simulation({ autoBuild: true, seed: SEED });
      sim.runTicks(DAY * 6);
      return { explored: Array.from(sim.state.explored).join(''), found: sim.state.discoveries.list.map((d) => `${d.name}@${d.tick}`) };
    };
    expect(run()).toEqual(run());
  });
});

// ── Suitability ────────────────────────────────────────────────────────────

describe('settlement suitability', () => {
  it('rates explored land only', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const scores = sim.getSuitability();
    const { explored } = sim.state;
    let rated = 0;
    for (let i = 0; i < scores.length; i++) {
      if (explored[i] === 1) {
        expect(scores[i]).toBeLessThanOrEqual(100);
        rated++;
      } else expect(scores[i]).toBe(SUITABILITY_UNKNOWN);
    }
    expect(rated).toBeGreaterThan(0);
    const h = hall(sim);
    expect(sim.explainSuitability(h.x, h.y)).not.toBeNull();
    const far = explored.indexOf(0);
    expect(sim.explainSuitability(far % sim.state.world.width, Math.floor(far / sim.state.world.width))).toBeNull();
  });

  it('ignores unexplored resources when judging a site', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    const all = new SuitabilityModel(sim.state.world, null);
    const known = new SuitabilityModel(sim.state.world, sim.state.explored);
    // Near the edge of what is known, the full-knowledge model sees more around it.
    let differs = 0;
    const { width, height } = sim.state.world;
    for (let i = 0; i < width * height; i += 7) {
      if (sim.state.explored[i] !== 1) continue;
      const x = i % width;
      const y = Math.floor(i / width);
      if (all.explain(x, y)?.score !== known.explain(x, y)?.score) differs++;
    }
    expect(differs).toBeGreaterThan(0);
  });
});

// ── Advisors ───────────────────────────────────────────────────────────────

describe('exploration advice', () => {
  it('the chancellor speaks up when exploration is neglected and most of the land is unknown', () => {
    const sim = new Simulation({ autoBuild: true, seed: SEED });
    setPolicyNow(sim, 'exploration', 0);
    sim.runTicks(DAY * 11);
    reviewAdvice(sim.state, sim.services, sim.clock.tick);
    if (sim.getSnapshot().explored <= 0.08) {
      expect(sim.getAdvice().some((a) => a.id === 'explore-neglected')).toBe(true);
    }
    setPolicyNow(sim, 'exploration', 80);
    reviewAdvice(sim.state, sim.services, sim.clock.tick);
    expect(sim.getAdvice().some((a) => a.id === 'explore-neglected')).toBe(false);
  });
});
