/**
 * Development needs: the planner's reading of local conditions.
 *
 * Each plannable building type gets an urgency (0 = not needed) and a reason.
 * Every count includes buildings already planned or under construction, so a
 * shortage that is already being addressed doesn't generate a second project.
 */
import { BUILDING_DEFS, BuildingType, storageOf, sumOver, type Building } from '../buildings';
import { bySeason } from '../climate';
import { FOOD, IMMIGRATION, NEEDS, PLANNING, RANCH, TIME, TRADE, WORK } from '../config/balance';
import { labourWeight, policyOf } from '../policies';
import { buildingUnlocked } from '../progress';
import type { SimulationState, WorldAnalysis } from '../core/types';
import { emptyHouses, housingStatus, isFamilyHousehold, isHouse, pendingMaterialNeeds, toolCoverage, waterCapacity } from '../economy';
import type { Good } from '../resources';
import { speciesClass } from '../wildlife';

export interface RawNeed {
  readonly type: BuildingType;
  readonly urgency: number;
  readonly reason: string;
}

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const any = (): boolean => true;

/** Food eaten per citizen per day. */
export const FOOD_PER_DAY = (NEEDS.HUNGER_PER_TICK * TIME.TICKS_PER_DAY) / NEEDS.FOOD_SATIATION;

export function assessNeeds(state: SimulationState, settlementId: number, analysis: WorldAnalysis, tick = 0): RawNeed[] {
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
  // Housing: every household wants a house of its own; keep one spare for newcomers.
  const housing = housingStatus(state, settlementId);
  const households = state.households.filter((h) => h.settlementId === settlementId);
  const hallHouseholds = households.filter((h) => !isHouse(state.buildings.find((b) => b.id === h.homeId)));
  const inHall = hallHouseholds.length;
  const familiesInHall = hallHouseholds.filter((h) => isFamilyHousehold(state, h)).length;
  const lodgersInHall = inHall - familiesInHall;
  const housesUnderway = mine.filter((b) => b.type === BuildingType.House && b.stage !== 'operating').length;
  const empty = emptyHouses(state, settlementId).length;
  const deficit = familiesInHall + Math.ceil(lodgersInHall / BUILDING_DEFS.house.housing) - housesUnderway - empty;
  if (deficit > 0) {
    needs.push({
      type: BuildingType.House,
      urgency: 0.5 + 0.7 * Math.min(1, deficit / Math.max(1, households.length)),
      reason: `${inHall} households (${housing.unhoused} people) live in the communal hall`,
    });
  } else if (empty + housesUnderway < PLANNING.SPARE_HOUSES && foodDays >= IMMIGRATION.MIN_FOOD_DAYS) {
    needs.push({ type: BuildingType.House, urgency: 0.25, reason: 'Room for newcomers' });
  }

  // Food: enough farms to feed everyone; more urgent as stores run down.
  const farms = count(BuildingType.Farm);
  const farmsWanted = Math.ceil(pop / PLANNING.FARM_FEEDS);
  const seasonalTarget = bySeason(FOOD.TARGET_DAYS, tick);
  if (farms < farmsWanted || (foodDays < seasonalTarget * 0.6 && farms < farmsWanted + 2)) {
    const base = foodDays < 3 ? 1.0 : foodDays < 6 ? 0.7 : 0.45;
    needs.push({ type: BuildingType.Farm, urgency: base, reason: `Food for ${pop} needs ${farmsWanted} farms (have ${farms}); stores last ${foodDays.toFixed(1)} days` });
  }

  // Livestock: wild sheep and goats grazing nearby are food on the hoof once there's a ranch to keep them.
  if (pop >= RANCH.PLAN_MIN_POP && count(BuildingType.Ranch) === 0) {
    const c = settlement.center;
    let near = 0;
    for (const a of state.wildlife.animals) {
      if (speciesClass(a.species) !== 'livestock' || a.penId !== null) continue;
      if (Math.hypot(a.x - c.x, a.y - c.y) <= RANCH.PLAN_RADIUS && state.explored[Math.floor(a.y) * state.world.width + Math.floor(a.x)] === 1) near++;
    }
    if (near >= RANCH.PLAN_MIN_LIVESTOCK) needs.push({ type: BuildingType.Ranch, urgency: 0.3, reason: `${near} wild sheep and goats graze nearby: a ranch would keep them as food on the hoof` });
  }

  // Water: natural water near the hall plus wells (including planned ones);
  // and homes should be within reach of a well or a riverbank.
  const water = waterCapacity(state, settlementId, analysis, any);
  if (pop > water) {
    needs.push({
      type: BuildingType.Well,
      urgency: 0.5 + 0.5 * Math.min(1, (pop - water) / pop),
      reason: `Water for ${water} of ${pop} citizens`,
    });
  } else {
    const farHomes = homesFarFromWater(state, settlementId, analysis);
    if (farHomes > 0) {
      needs.push({ type: BuildingType.Well, urgency: 0.3 + 0.1 * Math.min(4, farHomes), reason: `${farHomes} homes are far from water` });
    }
  }

  // Storage: pressure when any good's store is nearly full (planned stores count).
  const capOf = (good: Good): number => sumOver(state.buildings, settlementId, (_d, b) => storageOf(b)[good] ?? 0, any);
  const fill = (good: Good): number => {
    const cap = capOf(good);
    return cap <= 0 ? 1 : (stock[good] + pending[good]) / cap;
  };
  const materialFill = Math.max(fill('wood'), fill('stone'), fill('tools'), fill('firewood'));
  if (materialFill >= PLANNING.STORAGE_PRESSURE) {
    needs.push({
      type: BuildingType.Warehouse,
      urgency: clamp((materialFill - 0.5) * 2, 0.3, 1),
      reason: `Timber, stone, tool and firewood stores ${Math.round(materialFill * 100)}% full`,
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

  // Tools: one workshop per 30 citizens once the settlement is established;
  // Industrial development wants more of them, and tools to spare for trade.
  const workshops = count(BuildingType.Workshop);
  const industry = clamp(labourWeight(policyOf(state, settlementId), 'crafting'), 0, 2);
  const wantedShops = Math.max(1, Math.floor((pop * Math.max(0.5, industry)) / 30));
  if (industry > 0.05 && pop >= 10 && workshops < wantedShops && toolCoverage(state, settlementId) < clamp(0.5 * industry, 0.3, 0.9)) {
    needs.push({ type: BuildingType.Workshop, urgency: 0.35, reason: workshops === 0 ? 'Few tools: a workshop would speed up all work' : 'Industrial development: more workshops, tools to spare' });
  }

  // Markets: once there is another settlement to trade with.
  const partners = state.settlements.filter((x) => x.id !== settlementId).length;
  if (partners > 0 && pop >= TRADE.MARKET_MIN_POP && count(BuildingType.Market) === 0) {
    needs.push({ type: BuildingType.Market, urgency: 0.45, reason: `A market and carts to trade with ${partners === 1 ? 'the other settlement' : `${partners} other settlements`}` });
  }

  // Learning: a scriptorium per ~40 people once the council values research.
  const learning = clamp(labourWeight(policyOf(state, settlementId), 'research'), 0, 2);
  const scriptoria = count(BuildingType.Scriptorium);
  const wantedScriptoria = Math.max(1, Math.floor((pop * Math.max(0.5, learning)) / 40));
  if (learning > 0.2 && pop >= 20 && scriptoria < wantedScriptoria) {
    needs.push({ type: BuildingType.Scriptorium, urgency: 0.2 + 0.15 * learning, reason: scriptoria === 0 ? 'Scholars need a scriptorium to copy and study texts' : 'Research priority: more scholars at their desks' });
  }

  return needs.filter((n) => BUILDING_DEFS[n.type].plannable && n.urgency > 0 && buildingUnlocked(state, n.type));
}

/** Houses whose door is more than PLANNING.WELL_REACH tiles from a well (any stage) or a riverbank. */
export function homesFarFromWater(state: SimulationState, settlementId: number, analysis: WorldAnalysis): number {
  const wells = state.buildings.filter((b) => b.settlementId === settlementId && b.type === BuildingType.Well);
  const w = state.world.width;
  let far = 0;
  for (const h of state.buildings) {
    if (h.settlementId !== settlementId || h.type !== BuildingType.House || !h.access) continue;
    const door = h.access;
    const near = (x: number, y: number): boolean => Math.max(Math.abs(x - door.x), Math.abs(y - door.y)) <= PLANNING.WELL_REACH;
    const spot = analysis.nearestDrinkingSpot[door.y * w + door.x] ?? -1;
    if (spot >= 0 && near(spot % w, Math.floor(spot / w))) continue;
    if (wells.some((b) => near(b.x, b.y))) continue;
    far++;
  }
  return far;
}

/** Buildings that are planned or under construction. */
export function activeProjects(buildings: readonly Building[], settlementId: number): Building[] {
  return buildings.filter((b) => b.settlementId === settlementId && b.stage !== 'operating');
}
