/**
 * Settlement planning module — the development adviser.
 *
 * In the game the player orders every building (placement.ts) and the
 * planner only advises: it reads what the settlement needs and ranks it, for
 * the council and the build catalog. With `planning.autoBuild` on (headless
 * soaks, tests and benchmarks) it also places buildings itself.
 *
 * Every PLANNING.INTERVAL_TICKS the planner:
 *   1. reads local conditions into development needs (needs.ts): housing,
 *      food, water, storage, timber/stone demand, tools;
 *   2. weights each need by the government policy behind that building
 *      (priority = urgency × effective policy weight);
 *   3. if fewer projects are active than the Housing & construction policy
 *      allows, takes the highest-priority need and searches for the best site
 *      (sites.ts);
 *   4. records a *planned* building. The construction system takes it from
 *      there once the materials exist.
 *
 * In auto-build, over-building is prevented because every
 * need counts planned and unfinished buildings, the project limit caps
 * concurrent work, and only one project is started per pass.
 */
import { BUILDING_DEFS, BuildingStage, createBuilding, hasWorkOrder, isOperational } from '../buildings';
import { PLANNING, TASKS, TIME } from '../config/balance';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { assignHousing, availableGood } from '../economy';
import { ResourceType, type Good } from '../resources';
import type { BuildingType } from '../config/buildings';
import { PolicyId, policyOf, type PolicyState } from '../policies';
import { activeProjects, assessNeeds } from './needs';
import { orderUpgrade, upgradeInfo } from './placement';
import { chooseSite, createSiteContext } from './sites';
import { logPlanning, type DevelopmentNeed } from './state';

export { assessNeeds, activeProjects, FOOD_PER_DAY } from './needs';
export { chooseSite, createSiteContext, evaluateSite, rectGap, reachableFrom, type SiteContext, type SiteScore, type SiteFactors } from './sites';
export { createPlanningState, logPlanning, type DevelopmentNeed, type PlanningLogEntry, type PlanningState } from './state';
export {
  CATALOG_TYPES,
  buildCatalog,
  buildQueue,
  buildQueueView,
  buildingView,
  cancelProject,
  checkPlacement,
  demolishBuilding,
  moveProject,
  orderUpgrade,
  upgradeInfo,
  type UpgradeInfo,
  orderBuilding,
  settlementForPlacement,
  type BuildingView,
  type CatalogEntry,
  type CommandResult,
  type PlacementCheck,
  type QueueEntry,
} from './placement';
export {
  PathOrderSystem,
  cancelPathOrder,
  checkPathStroke,
  checkPathTile,
  orderPath,
  pathKinds,
  pathOrdersView,
  pathTileCost,
  type PathGrade,
  type PathKind,
  type PathOrderView,
} from './paths';

/** Projects allowed at once for a construction policy weight (0 = build nothing new). */
export function projectLimit(constructionWeight: number): number {
  if (constructionWeight <= 0.02) return 0;
  return Math.max(1, Math.min(PLANNING.PROJECTS_MAX, Math.round(PLANNING.PROJECTS_BASE + PLANNING.PROJECTS_PER_WEIGHT * constructionWeight)));
}

export function prioritise(policies: PolicyState, needs: ReturnType<typeof assessNeeds>): DevelopmentNeed[] {
  return needs
    .map((n) => ({
      type: n.type,
      urgency: Math.round(n.urgency * 1000) / 1000,
      priority: Math.round(n.urgency * policies.effective[BUILDING_DEFS[n.type].policy] * 1000) / 1000,
      reason: n.reason,
      blocked: null,
    }))
    .sort((a, b) => b.priority - a.priority || (a.type < b.type ? -1 : 1));
}

/** Where each building material comes from, for materials gathered from the land. */
const SOURCE: Partial<Record<Good, ResourceType>> = { wood: ResourceType.Timber, stone: ResourceType.Stone };

/** Known, unexhausted deposits of a resource within the settlement's working radius. */
export function knownResourceNearby(state: SimulationState, settlementId: number, type: ResourceType): number {
  const { world, explored } = state;
  const hall = state.buildings.find((b) => b.id === state.settlements.find((s) => s.id === settlementId)?.storageBuildingId)?.access;
  if (!hall) return 0;
  const r = TASKS.WORK_RADIUS;
  let n = 0;
  for (let y = Math.max(0, hall.y - r); y <= Math.min(world.height - 1, hall.y + r); y++) {
    for (let x = Math.max(0, hall.x - r); x <= Math.min(world.width - 1, hall.x + r); x++) {
      // The same circle the task planner gathers within.
      if ((x - hall.x) ** 2 + (y - hall.y) ** 2 > r * r) continue;
      const t = y * world.width + x;
      if (explored[t] === 1 && world.resource[t] === type && (world.resourceAmount[t] as number) > 0) n++;
    }
  }
  return n;
}

/**
 * A material the building needs that the settlement neither has in store nor
 * knows where to gather (a new settlement far from stone, say), or null. Such
 * plans would only sit waiting and hold up the houses behind them.
 */
export function unobtainableMaterial(state: SimulationState, settlementId: number, type: BuildingType): Good | null {
  const cost = BUILDING_DEFS[type].cost as Partial<Record<Good, number>>;
  for (const [good, amount] of Object.entries(cost) as [Good, number][]) {
    if (!amount || availableGood(state, settlementId, good) >= amount) continue;
    const source = SOURCE[good];
    if (source !== undefined && knownResourceNearby(state, settlementId, source) === 0) return good;
  }
  return null;
}

/** Upgrade preference for the self-building realm: homes and stores first. */
const UPGRADE_ORDER: readonly BuildingType[] = ['house', 'granary', 'warehouse', 'farm', 'ranch', 'well', 'workshop', 'lumber_camp', 'quarry', 'scriptorium', 'communal_hall', 'market'];

/**
 * The self-building realm (`autoBuild`) authorises one upgrade at a time,
 * when it has twice the materials in store; the player's realm never does.
 */
function autoUpgrade(state: SimulationState, settlementId: number, tick: number): void {
  const mine = state.buildings.filter((b) => b.settlementId === settlementId);
  if (mine.some(hasWorkOrder)) return;
  const candidates = mine
    .filter((b) => isOperational(b) && b.construction === null)
    .sort((a, b) => a.level - b.level || UPGRADE_ORDER.indexOf(a.type) - UPGRADE_ORDER.indexOf(b.type) || a.id - b.id);
  for (const b of candidates) {
    const info = upgradeInfo(state, b);
    if (!info.available || !info.materials.every((m) => m.have >= m.need * 2)) continue;
    orderUpgrade(state, b.id, tick);
    return;
  }
}

export class SettlementPlannerSystem implements SimSystem {
  readonly id = 'planning.settlement';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % TIME.TICKS_PER_DAY === 50) for (const s of state.settlements) if (s.status === 'established') assignHousing(state, s.id);
    if (tick % PLANNING.INTERVAL_TICKS !== 0 || tick === 0) return;

    for (const settlement of state.settlements) {
      if (settlement.status !== 'established') continue;
      const policy = policyOf(state, settlement.id);
      const needs = prioritise(policy, assessNeeds(state, settlement.id, ctx.services.analysis, tick));
      const limit = projectLimit(policy.effective[PolicyId.HousingConstruction]);
      const active = activeProjects(state.buildings, settlement.id).length;
      const capital = settlement === state.settlements[0];
      const where = state.settlements.length > 1 ? `${settlement.name}: ` : '';
      state.planning.lastAssessedTick = tick;
      if (capital) state.planning.projectLimit = limit;

      const result: DevelopmentNeed[] = [];
      let projects = active;
      let acted = false;
      let siteContext: ReturnType<typeof createSiteContext> | undefined;
      if (!state.planning.autoBuild) {
        // Advice only: note what stands in the way of the most pressing need, place nothing.
        let looked = false;
        for (const need of needs) {
          let blocked: string | null = null;
          const missing = unobtainableMaterial(state, settlement.id, need.type);
          if (missing) blocked = `No ${missing === 'wood' ? 'timber' : missing} in store or known nearby`;
          else if (!looked && need.priority >= PLANNING.MIN_PRIORITY) {
            // One site search per round, for the top need: can it go anywhere at all?
            looked = true;
            siteContext ??= createSiteContext(state, ctx.services.analysis, settlement.id);
            if (!siteContext || !chooseSite(siteContext, need.type, ctx.rng)) blocked = 'No suitable site found nearby';
          }
          result.push({ ...need, blocked });
        }
        if (capital) state.planning.needs = result;
        state.planning.local[settlement.id] = { needs: result, projectLimit: limit };
        continue;
      }
      for (const need of needs) {
        if (limit === 0) {
          result.push({ ...need, blocked: 'Construction is not a government priority' });
          continue;
        }
        if (projects >= limit) {
          result.push({ ...need, blocked: `Waiting: ${projects} of ${limit} projects already under way` });
          continue;
        }
        if (acted) {
          result.push({ ...need, blocked: 'Queued for the next planning round' });
          continue;
        }
        if (need.priority < PLANNING.MIN_PRIORITY) {
          result.push({ ...need, blocked: 'Low priority under current policy' });
          continue;
        }
        const missing = unobtainableMaterial(state, settlement.id, need.type);
        if (missing) {
          result.push({ ...need, blocked: `No ${missing === 'wood' ? 'timber' : missing} in store or known nearby` });
          continue;
        }
        siteContext ??= createSiteContext(state, ctx.services.analysis, settlement.id);
        const site = siteContext ? chooseSite(siteContext, need.type, ctx.rng) : null;
        if (!site) {
          result.push({ ...need, blocked: 'No suitable site found nearby' });
          continue;
        }
        const building = createBuilding({
          id: state.nextEntityId++,
          type: need.type,
          settlementId: settlement.id,
          centre: site.centre,
          stage: BuildingStage.Planned,
          tick,
          reason: need.reason,
          priority: need.priority,
        });
        state.buildings.push(building);
        state.mapRevision++;
        acted = true;
        projects++;
        result.push(need);
        const name = BUILDING_DEFS[need.type].name;
        logPlanning(state.planning, tick, `${where}Planned ${name.toLowerCase()} at ${site.centre.x}, ${site.centre.y}: ${need.reason}`);
        ctx.emit('buildingPlanned', { id: building.id, type: building.type, x: site.centre.x, y: site.centre.y, reason: need.reason });
      }
      if (!acted && limit > 0 && projects < limit) autoUpgrade(state, settlement.id, tick);
      if (capital) state.planning.needs = result;
      state.planning.local[settlement.id] = { needs: result, projectLimit: limit };
    }
  }
}
