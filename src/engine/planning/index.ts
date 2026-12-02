/**
 * Settlement planning module — the autonomous development AI.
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
 * The player never places buildings. Over-building is prevented because every
 * need counts planned and unfinished buildings, the project limit caps
 * concurrent work, and only one project is started per pass.
 */
import { BUILDING_DEFS, BuildingStage, createBuilding } from '../buildings';
import { PLANNING, TIME } from '../config/balance';
import type { SimSystem, TickContext } from '../core/types';
import { assignHousing } from '../economy';
import { PolicyId, type PolicyState } from '../policies';
import { activeProjects, assessNeeds } from './needs';
import { chooseSite, createSiteContext } from './sites';
import { logPlanning, type DevelopmentNeed } from './state';

export { assessNeeds, activeProjects, FOOD_PER_DAY } from './needs';
export { chooseSite, createSiteContext, evaluateSite, rectGap, reachableFrom, type SiteContext, type SiteScore, type SiteFactors } from './sites';
export { createPlanningState, logPlanning, type DevelopmentNeed, type PlanningLogEntry, type PlanningState } from './state';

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

export class SettlementPlannerSystem implements SimSystem {
  readonly id = 'planning.settlement';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    if (tick % TIME.TICKS_PER_DAY === 50) for (const s of state.settlements) assignHousing(state, s.id);
    if (tick % PLANNING.INTERVAL_TICKS !== 0 || tick === 0) return;

    for (const settlement of state.settlements) {
      const needs = prioritise(state.policies, assessNeeds(state, settlement.id, ctx.services.analysis, tick));
      const limit = projectLimit(state.policies.effective[PolicyId.HousingConstruction]);
      const active = activeProjects(state.buildings, settlement.id).length;
      state.planning.lastAssessedTick = tick;
      state.planning.projectLimit = limit;

      const result: DevelopmentNeed[] = [];
      let projects = active;
      let acted = false;
      let siteContext: ReturnType<typeof createSiteContext> | undefined;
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
        logPlanning(state.planning, tick, `Planned ${name.toLowerCase()} at ${site.centre.x}, ${site.centre.y}: ${need.reason}`);
        ctx.emit('buildingPlanned', { id: building.id, type: building.type, x: site.centre.x, y: site.centre.y, reason: need.reason });
      }
      state.planning.needs = result;
    }
  }
}
