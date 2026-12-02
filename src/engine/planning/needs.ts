/**
 * Development needs: the planner's reading of local conditions.
 *
 * Each plannable building type gets an urgency (0 = not needed) and a reason.
 * Every count includes buildings already planned or under construction, so a
 * shortage that is already being addressed doesn't generate a second project.
 */
import { BUILDING_DEFS, BuildingType, sumOver, type Building } from '../buildings';
import { IMMIGRATION, NEEDS, PLANNING, TIME, WORK } from '../config/balance';
import type { SimulationState, WorldAnalysis } from '../core/types';
import { housingStatus, pendingMaterialNeeds, toolCoverage, waterCapacity } from '../economy';
import type { Good } from '../resources';

export interface RawNeed {
  readonly type: BuildingType;
  readonly urgency: number;
  readonly reason: string;
}

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const any = (): boolean => true;

/** Food eaten per citizen per day. */
export const FOOD_PER_DAY = (NEEDS.HUNGER_PER_TICK * TIME.TICKS_PER_DAY) / NEEDS.FOOD_SATIATION;

export function assessNeeds(state: SimulationState, settlementId: number, analysis: WorldAnalysis): RawNeed[] {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  if (!settlement) return [];
  const mine = state.buildings.filter((b) => b.settlementId === settlementId);
  const count = (type: BuildingType): number => mine.filter((b) => b.type === type).length;
  let pop = 0;
  for (const c of state.citizens) if (c.settlementId === settlementId) pop++;
  if (pop === 0) return [];
  const stock = settlement.stockpile;
  const foodDays = stock.food / (pop * FOOD_PER_DAY);
  const pending = pendingMaterialNeeds(state, settlementId);
  const needs: RawNeed[] = [];

  // Housing: everyone should live in a house; keep a couple of spare beds for newcomers.
  const housing = housingStatus(state, settlementId);
  const bedsPlanned = housing.houseBeds + housing.bedsUnderway;
  const deficit = pop - bedsPlanned;
  if (deficit > 0) {
    needs.push({
      type: BuildingType.House,
      urgency: 0.5 + 0.7 * Math.min(1, deficit / pop),
      reason: `${housing.unhoused} of ${pop} citizens sleep in the communal hall`,
    });
  } else if (bedsPlanned - pop < PLANNING.SPARE_BEDS && foodDays >= IMMIGRATION.MIN_FOOD_DAYS) {
    needs.push({ type: BuildingType.House, urgency: 0.25, reason: 'Room for newcomers' });
  }

  // Food: enough farms to feed everyone; more urgent as stores run down.
  const farms = count(BuildingType.Farm);
  const farmsWanted = Math.ceil(pop / PLANNING.FARM_FEEDS);
  if (farms < farmsWanted) {
    const base = foodDays < 3 ? 1.0 : foodDays < 6 ? 0.7 : 0.45;
    needs.push({ type: BuildingType.Farm, urgency: base, reason: `Food for ${pop} needs ${farmsWanted} farms (have ${farms}); stores last ${foodDays.toFixed(1)} days` });
  }

  // Water: natural water near the hall plus wells (including planned ones).
  const water = waterCapacity(state, settlementId, analysis, any);
  if (pop > water) {
    needs.push({
      type: BuildingType.Well,
      urgency: 0.5 + 0.5 * Math.min(1, (pop - water) / pop),
      reason: `Water for ${water} of ${pop} citizens`,
    });
  }

  // Storage: pressure when any good's store is nearly full (planned stores count).
  const capOf = (good: Good): number => sumOver(state.buildings, settlementId, (d) => d.storage[good] ?? 0, any);
  const fill = (good: Good): number => {
    const cap = capOf(good);
    return cap <= 0 ? 1 : (stock[good] + pending[good]) / cap;
  };
  const materialFill = Math.max(fill('wood'), fill('stone'), fill('tools'));
  if (materialFill >= PLANNING.STORAGE_PRESSURE) {
    needs.push({
      type: BuildingType.Warehouse,
      urgency: clamp((materialFill - 0.5) * 2, 0.3, 1),
      reason: `Timber, stone and tool stores ${Math.round(materialFill * 100)}% full`,
    });
  }
  const foodFill = fill('food');
  if (foodFill >= PLANNING.STORAGE_PRESSURE) {
    needs.push({ type: BuildingType.Granary, urgency: clamp((foodFill - 0.5) * 2, 0.3, 1), reason: `Food stores ${Math.round(foodFill * 100)}% full` });
  } else if (farms >= 2 && count(BuildingType.Granary) === 0) {
    needs.push({ type: BuildingType.Granary, urgency: 0.3, reason: 'Harvests need a dry store' });
  }

  // Gather bases: wanted when the settlement is big enough and the material is in demand.
  const baseNeed = (type: BuildingType, good: 'wood' | 'stone', target: number, label: string): void => {
    if (pop < PLANNING.GATHER_BASE_MIN_POP) return;
    if (count(type) >= 1 + Math.floor(pop / 20)) return;
    const pressure = clamp(1.2 - stock[good] / (target + pending[good]), 0, 1.2);
    if (pressure <= 0.1) return;
    needs.push({ type, urgency: 0.2 + 0.4 * pressure, reason: `${label} demand: a base near the source shortens trips and raises yields` });
  };
  baseNeed(BuildingType.LumberCamp, 'wood', WORK.WOOD_TARGET, 'Timber');
  baseNeed(BuildingType.Quarry, 'stone', WORK.STONE_TARGET, 'Stone');

  // Tools: one workshop per 30 citizens once the settlement is established.
  const workshops = count(BuildingType.Workshop);
  if (pop >= 10 && workshops < Math.max(1, Math.floor(pop / 30)) && toolCoverage(state, settlementId) < 0.5) {
    needs.push({ type: BuildingType.Workshop, urgency: 0.35, reason: 'Few tools: a workshop would speed up all work' });
  }

  return needs.filter((n) => BUILDING_DEFS[n.type].plannable && n.urgency > 0);
}

/** Buildings that are planned or under construction. */
export function activeProjects(buildings: readonly Building[], settlementId: number): Building[] {
  return buildings.filter((b) => b.settlementId === settlementId && b.stage !== 'operating');
}
