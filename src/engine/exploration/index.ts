/**
 * Exploration module: visibility, fog of war, expeditions and discoveries.
 *
 * - visibility.ts:  three tile states (unexplored / explored / visible) kept
 *                   incrementally from viewer positions.
 * - expeditions.ts: regions, the expedition planner and survey waypoints.
 * - features.ts:    static analysis of geographical features and their
 *                   discovery (shared at once near home, or when a scout
 *                   returns).
 * - suitability.ts: settlement suitability, from explored land only.
 *
 * ExplorationSystem (every tick, after citizens act) moves viewers, routes
 * newly explored tiles to regions and discoveries, shares news brought home,
 * records it all in the chronicle and plans expeditions.
 */
import { buildingCentre, isOperational } from '../buildings';
import type { Citizen } from '../citizens/types';
import { chronicle } from '../chronicle';
import { EXPLORATION } from '../config/balance';
import { TOWER } from '../config/redOnes';
import type { SimSystem, SimulationState, SimServices, TickContext } from '../core/types';
import { labourWeight, policyOf } from '../policies';
import { postJob, type WorkTask } from '../tasks';
import type { TilePoint } from '../world/WorldMap';
import {
  expeditionLimit,
  expeditionSeason,
  frontierTile,
  isVisibleVineGrowth,
  rankRegions,
  regionOf,
  type RegionGrid,
} from './expeditions';
import { describeDiscovery, noteExplored, shareDiscoveries, type Discovery, type FeatureIndex, type Witness } from './features';
import type { VisibilityEnv } from './visibility';

export * from './expeditions';
export * from './features';
export { SuitabilityModel, UNKNOWN as SUITABILITY_UNKNOWN, type SuitabilityBreakdown } from './suitability';
export { VisibilityMap, type VisibilityEnv } from './visibility';

export type TileVisibility = 'unexplored' | 'explored' | 'visible';

export function tileVisibility(state: SimulationState, services: Pick<SimServices, 'visibility'>, i: number): TileVisibility {
  if (state.explored[i] !== 1) return 'unexplored';
  return services.visibility.isVisible(i) ? 'visible' : 'explored';
}

export function isExplored(state: Pick<SimulationState, 'world' | 'explored'>, x: number, y: number): boolean {
  const { world } = state;
  return x >= 0 && y >= 0 && x < world.width && y < world.height && state.explored[y * world.width + x] === 1;
}

/** Compass direction of `to` as seen from `from`, e.g. "north-east". */
export function compass(from: TilePoint, to: TilePoint): string {
  const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI; // 0 = east, 90 = south
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return names[(Math.round(angle / 45) + 8) % 8] as string;
}

function homeOf(state: SimulationState, c: Citizen): TilePoint | null {
  const home = state.buildings.find((b) => b.id === c.homeId);
  const hall = state.buildings.find((b) => b.id === state.settlements.find((s) => s.id === c.settlementId)?.storageBuildingId);
  return home?.access ?? hall?.access ?? null;
}

/** Records discoveries that have just become known to the settlement. */
export function chronicleDiscoveries(state: SimulationState, tick: number, found: readonly Discovery[], by: string | null): void {
  if (found.length === 0) return;
  if (found.length === 1 && found[0]) {
    const d = found[0];
    chronicle(state, tick, {
      category: 'discovery',
      severity: 'positive',
      title: by ? `${by} found ${d.name}` : `${d.name} was sighted`,
      detail: describeDiscovery(d),
      location: d.location,
    });
    return;
  }
  chronicle(state, tick, {
    category: 'discovery',
    severity: 'positive',
    title: by ? `${by} returned with news of ${found.length} discoveries` : `${found.length} discoveries`,
    detail: found.map((d) => d.name).join(', ') + '.',
    location: found[0]?.location ?? null,
  });
}

/**
 * Marks tiles explored without anyone seeing them now (the founders' survey).
 * Discoveries made this way are known from the start.
 */
export function surveyAround(state: SimulationState, services: SimServices, cx: number, cy: number, radius: number, tick: number): Discovery[] {
  const { world, explored } = state;
  const found: Discovery[] = [];
  const witness: Witness = { citizenId: null, name: null, away: false };
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) continue;
      const i = y * world.width + x;
      if (explored[i] === 1) continue;
      explored[i] = 1;
      state.changes.push(i);
      const g = services.regions;
      const r = regionOf(i, world.width, g.size, g.cols);
      g.unexplored[r] = (g.unexplored[r] as number) - 1;
      found.push(...noteExplored(state, services.features, i, tick, witness));
    }
  }
  return found;
}

/** Sight radius of a building (operating only). */
function buildingSight(type: string): number {
  if (type === 'tower') return TOWER.RANGE;
  return type === 'communal_hall' ? EXPLORATION.HALL_SIGHT : EXPLORATION.BUILDING_SIGHT;
}

/** Brings home whatever a returning scout found. */
export function returnFromExpedition(state: SimulationState, c: Citizen, tick: number): Discovery[] {
  const shared = shareDiscoveries(state, c.id, tick);
  if (c.expedition) state.exploration.expeditionsReturned++;
  if (shared.length > 0) chronicleDiscoveries(state, tick, shared, c.name);
  else if (c.expedition && c.expedition.charted >= EXPLORATION.CHRONICLE_CHARTED) {
    chronicle(state, tick, {
      category: 'expedition',
      severity: 'info',
      title: `${c.name} charted new land`,
      detail: `${c.expedition.charted} tiles mapped on an expedition; nothing of special note found.`,
    });
  }
  c.expedition = null;
  return shared;
}

export class ExplorationSystem implements SimSystem {
  readonly id = 'exploration.visibility';

  update(ctx: TickContext): void {
    const { state, services, tick } = ctx;
    const { visibility, regions, features } = services;
    const { world } = state;
    const byId = new Map<number, Citizen>();
    for (const c of state.citizens) byId.set(c.id, c);
    let newlyExplored = 0;

    const env: VisibilityEnv = {
      width: world.width,
      height: world.height,
      explored: state.explored,
      changes: state.changes,
      tick,
      onExplored: (i, viewerId) => {
        newlyExplored++;
        const r = regionOf(i, world.width, regions.size, regions.cols);
        regions.unexplored[r] = Math.max(0, (regions.unexplored[r] as number) - 1);
        const c = viewerId > 0 ? byId.get(viewerId) : undefined;
        if (c?.expedition) c.expedition.charted++;
        const home = c ? homeOf(state, c) : null;
        const away =
          c !== undefined && c.expedition !== null && home !== null && Math.hypot(c.x - home.x, c.y - home.y) > EXPLORATION.SHARE_RADIUS;
        const witness: Witness = { citizenId: c?.id ?? null, name: c?.name ?? null, away };
        const found = noteExplored(state, features, i, tick, witness);
        const sharedNow = found.filter((d) => d.shared);
        if (sharedNow.length > 0) chronicleDiscoveries(state, tick, sharedNow, c?.name ?? null);
      },
    };

    // Citizens see around them; scouts on an expedition see further.
    for (const c of state.citizens) {
      const r = c.expedition ? EXPLORATION.SCOUT_SIGHT : EXPLORATION.CITIZEN_SIGHT;
      c.stats.tilesExplored += visibility.setViewer(c.id, Math.floor(c.x), Math.floor(c.y), r, env);
    }
    if (tick % 10 === 0) {
      // Operating buildings keep a fixed lookout; viewers that are gone are removed.
      const live = new Set<number>(state.citizens.map((c) => c.id));
      for (const b of state.buildings) {
        if (!isOperational(b)) continue;
        const centre = buildingCentre(b);
        visibility.setViewer(-b.id, centre.x, centre.y, buildingSight(b.type), env);
        live.add(-b.id);
      }
      for (const id of visibility.viewerIds()) if (!live.has(id)) visibility.removeViewer(id, env);
      // Scouts close to home share what they found.
      for (const c of state.citizens) {
        if (!c.expedition || !c.expedition.returning) continue;
        const home = homeOf(state, c);
        if (home && Math.hypot(c.x - home.x, c.y - home.y) <= EXPLORATION.SHARE_RADIUS) returnFromExpedition(state, c, tick);
      }
    }
    if (newlyExplored > 0) state.mapRevision++;

    if (tick % EXPLORATION.EXPEDITION_PLANNER_INTERVAL === 7) this.plan(ctx, regions);
  }

  /** Keeps the right number of scout tasks posted, aimed at the most worthwhile regions. */
  private plan(ctx: TickContext, regions: RegionGrid): void {
    const { state, tick, services: { visibility } } = ctx;
    const settlement = state.settlements[0];
    const hall = state.buildings.find((b) => b.id === settlement?.storageBuildingId);
    if (!settlement || !hall?.access) return;
    const limit = expeditionSeason(tick) ? expeditionLimit(labourWeight(policyOf(state, settlement.id), 'exploration'), state.citizens.filter((c) => c.settlementId === settlement.id).length) : 0;
    const mine = state.board.tasks.filter((t): t is Extract<WorkTask, { kind: 'scout' }> => t.kind === 'scout');
    const corrupted = new Set<number>();
    for (const i of state.redOnes.vines.keys()) {
      if (isVisibleVineGrowth(state, visibility, i)) corrupted.add(regionOf(i, state.world.width, regions.size, regions.cols));
    }
    // Withdraw open tasks beyond the limit or in a region with visible vine growth.
    let excess = mine.length - limit;
    for (const t of [...mine].reverse()) {
      if (t.reservedBy !== null) continue;
      if (excess <= 0 && !corrupted.has(t.regionId) && !isVisibleVineGrowth(state, visibility, t.tileIndex)) continue;
      state.board.tasks.splice(state.board.tasks.indexOf(t), 1);
      mine.splice(mine.indexOf(t), 1);
      excess--;
    }
    if (mine.length >= limit || settlement.stockpile.food < EXPLORATION.RATIONS * 2) return;
    const skip = new Set(mine.map((t) => t.regionId));
    for (const region of corrupted) skip.add(region);
    for (const choice of rankRegions(state, regions, hall.access, skip, tick)) {
      if (mine.length >= limit) break;
      const target = frontierTile(state, regions, choice.region, visibility);
      if (!target) {
        state.exploration.regionCooldown[choice.region] = tick + EXPLORATION.REGION_COOLDOWN_TICKS;
        continue;
      }
      const task = postJob(
        state.board,
        {
          kind: 'scout',
          category: 'exploration',
          settlementId: settlement.id,
          buildingId: null,
          regionId: choice.region,
          value: Math.round(choice.value * 1000) / 1000,
          tileIndex: target.y * state.world.width + target.x,
          x: target.x,
          y: target.y,
        },
        tick,
      );
      mine.push(task as Extract<WorkTask, { kind: 'scout' }>);
    }
  }
}

/** Fraction of the map explored (from the region counts: O(regions)). */
export function exploredFraction(regions: RegionGrid, mapSize: number): number {
  let unknown = 0;
  for (const u of regions.unexplored) unknown += u;
  return 1 - unknown / mapSize;
}

export type { FeatureIndex };
