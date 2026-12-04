/**
 * Citizen AI — utility-based decision making (no external AI services).
 *
 * Each option a citizen could take is scored as a product of factors:
 *
 *   work    = WORK_BASE × policy × demand × needs × skill × urgency × accessibility × availability × occupation
 *             (gathering, hauling materials, building, farming and crafting all use this form;
 *              for construction jobs `demand` comes from the project's planner priority)
 *   explore = the work formula for a scout task (an expedition the planner posted),
 *             with demand from the region's worth
 *   eat     = curve(hunger)          (+ SURVIVAL_OVERRIDE when critical)
 *   drink   = curve(thirst)          (+ SURVIVAL_OVERRIDE when critical)
 *   warm    = curve(cold) × heating  (+ SURVIVAL_OVERRIDE when critical)
 *   rest    = curve(fatigue)         (+ SURVIVAL_OVERRIDE when critical; more when sick)
 *   socialise = curve(loneliness)
 *   idle    = IDLE_SCORE             (children play)
 *
 * Children never work or explore; elders and the sick are less inclined to
 * (work × ELDER_WORK_INCLINATION / × 0.4).
 *
 * `policy` is the *effective* government weight for that labour (see
 * src/engine/policies): 1.0 for an even split, higher when emphasised, 0 when
 * ignored, easing gradually after a change. `needs` (stamina) discourages
 * trips the citizen can't finish before hunger or fatigue bite. Tasks
 * reserved by someone else are never considered. Policies scale work and
 * exploration only — they cannot suppress eating or resting.
 *
 * Stability: work trips are committed until delivered (only a critical need
 * interrupts them). Other activities are reconsidered every
 * REASSESS_INTERVAL ticks, and the current activity's score gets a
 * COMMITMENT_BONUS so citizens don't flip between near-equal options.
 */
import { RESEARCH, researchable } from '../progress';
import { BUILDING_DEFS, fullyDelivered, type Building } from '../buildings';
import {
  abandonAction,
  beginAction,
  dropOffPoint,
  foodPoint,
  homePoint,
  isActive,
  storagePoint,
  tileOf,
  type ActionPlan,
} from '../citizens/actions';
import {
  OCCUPATION_FOR_CATEGORY,
  SKILL_FOR_CATEGORY,
  SKILL_FOR_LABOUR,
  type Citizen,
  type DecisionRecord,
  type ScoredOption,
} from '../citizens/types';
import { AI, CONSTRUCTION, EXPLORATION, FOOD, FUEL, HUNTING, NEEDS, POPULATION, PRODUCTION, RANCH, TRADE, WELLBEING, WILDLIFE, WORK } from '../config/balance';
import { collectable, herdSize, huntable, ranchWithRoom, SPECIES_NAMES, type Animal } from '../wildlife';
import { exportPull } from '../trade';
import { bySeason, dailyFuelNeed } from '../climate';
import { dailyFoodNeed, stageOf } from '../wellbeing/metrics';
import { canCraft, nearestStore, pendingMaterialNeeds, settlementCapacity } from '../economy';
import type { SimSystem, SimulationState, TickContext } from '../core/types';
import { compass } from '../exploration';
import { PATH_LEVEL_NAMES, roadProject } from '../infrastructure';
import { labourWeight, policyOf, type LabourCategory } from '../policies';
import { RESOURCE_FOR_CATEGORY, ResourceType, type GatherCategory, type Good } from '../resources';
import type { TilePoint } from '../world/WorldMap';

/** An option plus what's needed to start it. */
export interface CandidateOption extends ScoredOption {
  readonly plan: ActionPlan;
  readonly critical: boolean;
}

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const round = (v: number): number => Math.round(v * 1000) / 1000;

function octile(a: TilePoint, b: TilePoint): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

const TASK_KINDS: ReadonlySet<string> = new Set(['work', 'haul', 'build', 'operate', 'explore']);

export function actionKey(kind: string, taskId?: number | null): string {
  return TASK_KINDS.has(kind) ? `${kind}:${taskId ?? '?'}` : kind;
}

export function hungerScore(hunger: number): number {
  if (hunger < NEEDS.EAT_MIN_HUNGER) return 0;
  const t = clamp((hunger - NEEDS.EAT_MIN_HUNGER) / (NEEDS.CRITICAL_HUNGER - NEEDS.EAT_MIN_HUNGER), 0, 1);
  return 0.2 + Math.pow(t, 1.5);
}

export function fatigueScore(energy: number): number {
  if (energy > NEEDS.REST_MAX_ENERGY) return 0;
  const t = clamp((NEEDS.REST_MAX_ENERGY - energy) / (NEEDS.REST_MAX_ENERGY - NEEDS.CRITICAL_ENERGY), 0, 1);
  return 0.15 + Math.pow(t, 1.5);
}

/**
 * Desired stock level for a good, used to turn stockpiles into demand.
 * Materials for projects still waiting on them raise the target, so planned
 * buildings pull gatherers towards what they need.
 */
function stockTarget(state: SimulationState, category: GatherCategory, settlementId: number, tick: number): number {
  if (category === 'food') {
    // Days of food wanted rise in autumn: stockpiling for winter.
    return Math.max(1, dailyFoodNeed(state, settlementId) * bySeason(FOOD.TARGET_DAYS, tick));
  }
  if (category === 'firewood') {
    // Fuel for the coming days; autumn lays in a winter store.
    const need = Math.max(dailyFuelNeed(state, settlementId, tick), bySeason(FUEL.PER_HOME_PER_DAY, tick));
    return Math.max(5, need * bySeason(FUEL.TARGET_DAYS, tick));
  }
  const pending = pendingMaterialNeeds(state, settlementId)[category];
  return (category === 'wood' ? WORK.WOOD_TARGET : WORK.STONE_TARGET) + pending;
}

/** 0 when the stores for it are full; otherwise DEMAND_FLOOR (surplus) … 1.2 (empty). */
/**
 * Settlement-wide demand values are the same for every citizen deciding in
 * one tick, so the AI system memoises them per tick (they read totals over
 * buildings and citizens, which would otherwise be recomputed per task).
 */
const demandMemo = { active: false, tick: -1, values: new Map<string, number>() };

function memo(key: string, tick: number, compute: () => number): number {
  if (!demandMemo.active) return compute();
  if (demandMemo.tick !== tick) {
    demandMemo.tick = tick;
    demandMemo.values.clear();
  }
  const hit = demandMemo.values.get(key);
  if (hit !== undefined) return hit;
  const value = compute();
  demandMemo.values.set(key, value);
  return value;
}

export function demandFactor(state: SimulationState, category: GatherCategory, settlementId: number, tick = 0): number {
  return memo(`d:${settlementId}:${category}`, tick, () => computeDemand(state, category, settlementId, tick));
}

function computeDemand(state: SimulationState, category: GatherCategory, settlementId: number, tick: number): number {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const stock = settlement?.stockpile[category] ?? 0;
  if (stock >= settlementCapacity(state, settlementId)[category]) return 0;
  const local = clamp(1.2 - stock / stockTarget(state, category, settlementId, tick), AI.DEMAND_FLOOR, 1.2);
  return Math.max(local, exportDemand(state, settlementId, category, tick));
}

/** Work for export: other markets would buy the good at a profit (scaled by the Trade policy). */
function exportDemand(state: SimulationState, settlementId: number, good: Good, tick: number): number {
  const pull = exportPull(state, settlementId, good, tick);
  if (pull <= 0) return 0;
  return pull * TRADE.EXPORT_DEMAND * Math.min(1.5, labourWeight(policyOf(state, settlementId), 'trade'));
}

export function thirstScore(thirst: number): number {
  if (thirst < WELLBEING.DRINK_MIN_THIRST) return 0;
  const t = clamp((thirst - WELLBEING.DRINK_MIN_THIRST) / (WELLBEING.CRITICAL_THIRST - WELLBEING.DRINK_MIN_THIRST), 0, 1);
  return 0.25 + Math.pow(t, 1.5);
}

export function coldScore(warmth: number): number {
  if (warmth > WELLBEING.WARM_MIN_WARMTH) return 0;
  const t = clamp((WELLBEING.WARM_MIN_WARMTH - warmth) / (WELLBEING.WARM_MIN_WARMTH - WELLBEING.CRITICAL_WARMTH), 0, 1);
  return 0.2 + Math.pow(t, 1.5);
}

export function lonelinessScore(social: number): number {
  if (social >= WELLBEING.SOCIALISE_MIN_NEED) return 0;
  return 0.08 + 0.45 * ((WELLBEING.SOCIALISE_MIN_NEED - social) / WELLBEING.SOCIALISE_MIN_NEED);
}

/** How inclined a citizen is to work at all (children 0, elders and the sick less). */
export function workInclination(c: Citizen): number {
  const stage = stageOf(c);
  if (stage === 'child') return 0;
  return (stage === 'elder' ? POPULATION.ELDER_WORK_INCLINATION : 1) * (c.sickTicks > 0 ? 0.4 : 1);
}

/** Nearest place to drink: a working well, or the bank of a river or lake. */
export function nearestWaterPoint(state: SimulationState, analysis: { nearestDrinkingSpot: Int32Array }, c: Citizen): TilePoint | null {
  const here = tileOf(c);
  let best: TilePoint | null = null;
  let bestD = Infinity;
  for (const b of state.buildings) {
    if (b.settlementId !== c.settlementId || b.type !== 'well' || b.stage !== 'operating' || b.condition <= 0 || !b.access) continue;
    const d = octile(here, b.access);
    if (d < bestD) {
      bestD = d;
      best = b.access;
    }
  }
  const w = state.world.width;
  const spot = analysis.nearestDrinkingSpot[here.y * w + here.x] ?? -1;
  if (spot >= 0) {
    const p = { x: spot % w, y: Math.floor(spot / w) };
    if (octile(here, p) < bestD) best = p;
  }
  return best;
}

/** Demand for tools: high when citizens lack them, 0 when stores are full. */
/** How much the realm wants scholars at work: much while something can be researched, little otherwise. */
export function studyDemand(state: SimulationState): number {
  return state.progress.research || researchable(state).length > 0 ? RESEARCH.STUDY_DEMAND : RESEARCH.STUDY_DEMAND_IDLE;
}

export function toolDemand(state: SimulationState, settlementId: number, tick = 0): number {
  return memo(`t:${settlementId}`, tick, () => computeToolDemand(state, settlementId, tick));
}

function computeToolDemand(state: SimulationState, settlementId: number, tick: number): number {
  const settlement = state.settlements.find((s) => s.id === settlementId);
  const pop = state.citizens.filter((c) => c.settlementId === settlementId).length;
  if (!settlement || pop === 0) return 0;
  if (settlement.stockpile.tools >= settlementCapacity(state, settlementId).tools) return 0;
  const local = clamp(1.2 - settlement.stockpile.tools / (pop * PRODUCTION.TOOLS_PER_CITIZEN), AI.DEMAND_FLOOR, 1.2);
  return Math.max(local, exportDemand(state, settlementId, 'tools', tick));
}

/** Construction "demand": a project's planner priority (repairs: how worn the building is). */
export function projectDemand(b: Building): number {
  const pressure = b.construction?.kind === 'repair' ? 1 - b.condition / 100 + 0.4 : b.priority;
  return CONSTRUCTION.DEMAND_MIN + (CONSTRUCTION.DEMAND_MAX - CONSTRUCTION.DEMAND_MIN) * clamp(pressure, 0, 1);
}

/**
 * 1 when the citizen can finish the trip comfortably; falls towards
 * STAMINA_FLOOR when the estimated trip would push hunger or fatigue past the
 * point where they'd want to stop — so tired, hungry people don't set off on
 * long hauls. Survival options themselves are unaffected.
 */
export function staminaFactor(c: Citizen, tripTiles: number, workTicks: number): number {
  const walkTicks = (tripTiles / c.speed) * 10 * 1.4; // ×1.4 for rough terrain
  const ticks = walkTicks + workTicks;
  const hungerAfter = c.hunger + ticks * NEEDS.HUNGER_PER_TICK;
  const energyAfter = c.energy - walkTicks * NEEDS.ENERGY_DRAIN_WALK - workTicks * NEEDS.ENERGY_DRAIN_WORK;
  const thirstAfter = c.thirst + ticks * WELLBEING.THIRST_PER_TICK;
  const hungerOver = Math.max(0, hungerAfter - AI.STAMINA_HUNGER_LIMIT) / 30;
  const thirstOver = Math.max(0, thirstAfter - AI.STAMINA_THIRST_LIMIT) / 30;
  const energyUnder = Math.max(0, AI.STAMINA_ENERGY_LIMIT - energyAfter) / 30;
  return clamp(1 - Math.max(hungerOver, thirstOver, energyUnder), AI.STAMINA_FLOOR, 1);
}

/** Nearest explored wild-food tile not reserved by someone else. */
function nearestWildFood(state: SimulationState, from: TilePoint, radius = 40): TilePoint | null {
  const { world, explored, board } = state;
  const reserved = new Set(board.tasks.filter((t) => t.reservedBy !== null).map((t) => t.tileIndex));
  let best: TilePoint | null = null;
  let bestD = Infinity;
  for (let y = Math.max(0, from.y - radius); y <= Math.min(world.height - 1, from.y + radius); y++) {
    for (let x = Math.max(0, from.x - radius); x <= Math.min(world.width - 1, from.x + radius); x++) {
      const i = y * world.width + x;
      if (world.resource[i] !== ResourceType.WildFood || (world.resourceAmount[i] as number) <= 0) continue;
      if (explored[i] !== 1 || reserved.has(i)) continue;
      const d = (x - from.x) ** 2 + (y - from.y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/** Everything that goes into a work task's score. All factors are ≥ 0. */
export interface WorkScoreInputs {
  /** Effective policy multiplier (1 = even split). */
  readonly policy: number;
  /** DEMAND_FLOOR (surplus) … 1.2 (empty stores). */
  readonly demand: number;
  /** Personal-needs factor (stamina), STAMINA_FLOOR … 1. */
  readonly needs: number;
  /** Skill level 0..1. */
  readonly skillLevel: number;
  /** Ticks the task has waited unclaimed. */
  readonly waitedTicks: number;
  /** Estimated round-trip tiles (citizen → site → storage). */
  readonly tripTiles: number;
  /** Units left at the site and units per trip. */
  readonly amount: number;
  readonly yieldPerTrip: number;
  /** Is this the citizen's current trade? */
  readonly sameOccupation: boolean;
}

export interface FactorScore {
  readonly score: number;
  readonly factors: Readonly<Record<string, number>>;
}

/**
 * Pure work-task utility, exported for unit tests and forecasts. Covers the
 * six evaluation criteria (policy, demand, personal needs, skill, urgency,
 * accessibility) plus resource availability and occupation.
 */
export function scoreWork(i: WorkScoreInputs): FactorScore {
  const skill = 0.7 + 0.6 * clamp(i.skillLevel, 0, 1);
  const urgency = 1 + Math.min(AI.URGENCY_MAX_BONUS, Math.max(0, i.waitedTicks) / AI.URGENCY_GROWTH_TICKS);
  const accessibility = 1 / (1 + Math.max(0, i.tripTiles) / (2 * AI.DISTANCE_HALF));
  const availability = i.yieldPerTrip > 0 ? Math.min(1, Math.max(0, i.amount) / i.yieldPerTrip) : 0;
  const occupation = i.sameOccupation ? AI.OCCUPATION_BONUS : 1;
  const score =
    AI.WORK_BASE * Math.max(0, i.policy) * i.demand * i.needs * skill * urgency * accessibility * availability * occupation;
  return {
    score,
    factors: {
      policy: round(i.policy),
      demand: round(i.demand),
      needs: round(i.needs),
      skill: round(skill),
      urgency: round(urgency),
      accessibility: round(accessibility),
      availability: round(availability),
      occupation,
    },
  };
}

export interface EvaluateOptions {
  /** Override the policy weight per labour category (used for workforce projection). */
  readonly weightOf?: (category: LabourCategory) => number;
}

/** Scores every option open to a citizen, best first. */
export function evaluateOptions(c: Citizen, ctx: TickContext, opts: EvaluateOptions = {}): CandidateOption[] {
  const { state, tick } = ctx;
  const here = tileOf(c);
  const storage = storagePoint(state, c.settlementId);
  const home = homePoint(state, c) ?? storage;
  const settlement = state.settlements.find((s) => s.id === c.settlementId);
  const weightOf = opts.weightOf ?? ((category: LabourCategory) => labourWeight(policyOf(state, c.settlementId), category));
  const options: CandidateOption[] = [];

  // ── Survival: eating ────────────────────────────────────────────────
  const hunger = hungerScore(c.hunger);
  if (hunger > 0) {
    const critical = c.hunger >= NEEDS.CRITICAL_HUNGER;
    const override = critical ? AI.SURVIVAL_OVERRIDE + AI.SURVIVAL_RANK.eat : 0;
    const hasStock = (settlement?.stockpile.food ?? 0) >= 1;
    if (hasStock && foodPoint(state, c)) {
      options.push({
        key: 'eat',
        label: 'Eat from the food stores',
        score: hunger + override,
        factors: { hunger: round(c.hunger), need: round(hunger), critical: critical ? 1 : 0 },
        plan: { kind: 'eat', label: 'Eat at the food stores', score: hunger + override },
        critical,
      });
    } else {
      const bush = nearestWildFood(state, here);
      if (bush) {
        const distance = 1 / (1 + octile(here, bush) / AI.DISTANCE_HALF);
        const score = hunger * 0.9 * distance + override;
        options.push({
          key: 'forage_eat',
          label: 'Forage wild food to eat (storage empty)',
          score,
          factors: { hunger: round(c.hunger), need: round(hunger), distance: round(distance), critical: critical ? 1 : 0 },
          plan: { kind: 'forage_eat', label: `Forage to eat at ${bush.x}, ${bush.y}`, score, target: bush },
          critical,
        });
      }
    }
  }

  // ── Survival: drinking ──────────────────────────────────────────────
  const thirst = thirstScore(c.thirst);
  if (thirst > 0) {
    const water = nearestWaterPoint(state, ctx.services.analysis, c);
    if (water) {
      const critical = c.thirst >= WELLBEING.CRITICAL_THIRST;
      const distance = 1 / (1 + octile(here, water) / (2 * AI.DISTANCE_HALF));
      const score = thirst * (0.6 + 0.4 * distance) + (critical ? AI.SURVIVAL_OVERRIDE + AI.SURVIVAL_RANK.drink : 0);
      options.push({
        key: 'drink',
        label: 'Fetch a drink of water',
        score,
        factors: { thirst: round(c.thirst), need: round(thirst), distance: round(distance), critical: critical ? 1 : 0 },
        plan: { kind: 'drink', label: `Drink at ${water.x}, ${water.y}`, score, target: water },
        critical,
      });
    }
  }

  // ── Survival: warming up ────────────────────────────────────────────
  const chill = coldScore(c.warmth);
  if (chill > 0 && home) {
    const heating = settlement?.heating ?? 1;
    // A cold hearth warms no one: with no fuel burnt, freezing is no reason to sit at home
    // (work brings the firewood in instead).
    const critical = c.warmth <= WELLBEING.CRITICAL_WARMTH && heating > WELLBEING.MIN_HEATING_TO_SHELTER;
    const score = chill * (0.4 + 0.6 * heating) + (critical ? AI.SURVIVAL_OVERRIDE + AI.SURVIVAL_RANK.warm : 0);
    options.push({
      key: 'warm',
      label: 'Warm up by the fire',
      score,
      factors: { warmth: round(c.warmth), need: round(chill), heating: round(heating), critical: critical ? 1 : 0 },
      plan: { kind: 'warm', label: 'Warm up by the fire at home', score },
      critical,
    });
  }

  // ── Social ──────────────────────────────────────────────────────────
  const lonely = lonelinessScore(c.social);
  if (lonely > 0 && storage) {
    options.push({
      key: 'socialise',
      label: 'Gather with others at the hall',
      score: lonely,
      factors: { social: round(c.social), need: round(lonely) },
      plan: { kind: 'socialise', label: 'Gather with others at the hall', score: lonely, target: storage },
      critical: false,
    });
  }

  // ── Survival: resting ───────────────────────────────────────────────
  const fatigue = Math.max(fatigueScore(c.energy), c.sickTicks > 0 ? 0.6 : 0);
  if (fatigue > 0 && home) {
    const critical = c.energy <= NEEDS.CRITICAL_ENERGY;
    const score = fatigue + (critical ? AI.SURVIVAL_OVERRIDE : 0);
    const where = state.buildings.find((b) => b.id === c.homeId);
    const place = where && where.type !== 'communal_hall' ? 'Rest at home' : 'Rest in the communal hall';
    options.push({
      key: 'rest',
      label: place,
      score,
      factors: { energy: round(c.energy), need: round(fatigue), critical: critical ? 1 : 0 },
      plan: { kind: 'rest', label: place, score },
      critical,
    });
  }

  // ── Work from the task board ────────────────────────────────────────
  const inclination = workInclination(c);
  if (storage && inclination > 0) {
    for (const task of state.board.tasks) {
      if (task.settlementId !== c.settlementId) continue;
      if (task.reservedBy !== null && task.reservedBy !== c.id) continue; // reserved by someone else
      const policy = weightOf(task.category);
      if (policy <= 0) continue;
      const site = { x: task.x, y: task.y };
      const building = task.buildingId === null ? undefined : state.buildings.find((b) => b.id === task.buildingId);
      const common = { policy, waitedTicks: tick - task.createdTick, sameOccupation: c.occupation === OCCUPATION_FOR_CATEGORY[task.category] };
      let inputs: WorkScoreInputs | null = null;
      let verb = '';
      let kind: ActionPlan['kind'] = 'work';
      /** × the score for work worth more than its factors show (butchering when food is short). */
      let boost = 1;

      switch (task.kind) {
        case 'gather': {
          const amount = state.world.resourceAmount[task.tileIndex] as number;
          if (state.world.resource[task.tileIndex] !== RESOURCE_FOR_CATEGORY[task.category] || amount <= 0) continue;
          const drop = dropOffPoint(state, c.settlementId, site, task.category) ?? storage;
          const skillLevel = c.skills[SKILL_FOR_CATEGORY[task.category]];
          const tripTiles = octile(here, site) + octile(site, drop);
          inputs = {
            ...common,
            demand: demandFactor(state, task.category, c.settlementId, tick),
            needs: staminaFactor(c, tripTiles, WORK.WORK_TICKS[task.category] / (0.6 + 0.8 * skillLevel)),
            skillLevel,
            tripTiles,
            amount,
            yieldPerTrip: WORK.YIELD[task.category],
          };
          verb = WORK_VERB[task.category] + (building ? ` (${BUILDING_DEFS[building.type].name.toLowerCase()})` : '');
          // Homes going unheated: fuel is a matter of survival, not just stock.
          if (task.category === 'firewood') boost = 1 + FUEL.UNHEATED_BOOST * (1 - clamp(settlement?.heating ?? 1, 0, 1));
          break;
        }
        case 'haul': {
          if (!building?.construction || !building.access) continue;
          const store = nearestStore(state, c.settlementId, building.access, task.good);
          if (!store?.access) continue;
          const tripTiles = octile(here, store.access) + octile(store.access, building.access);
          inputs = {
            ...common,
            demand: projectDemand(building),
            needs: staminaFactor(c, tripTiles, CONSTRUCTION.LOAD_TICKS + CONSTRUCTION.UNLOAD_TICKS),
            skillLevel: 0.5,
            tripTiles,
            amount: 1,
            yieldPerTrip: 1,
          };
          kind = 'haul';
          verb = `Haul ${task.good} to the ${BUILDING_DEFS[building.type].name.toLowerCase()} site`;
          break;
        }
        case 'build': {
          if (!building?.construction || !fullyDelivered(building.construction)) continue;
          const skillLevel = c.skills.building;
          const tripTiles = octile(here, site);
          inputs = {
            ...common,
            demand: projectDemand(building),
            needs: staminaFactor(c, tripTiles, CONSTRUCTION.BUILD_SHIFT_TICKS),
            skillLevel,
            tripTiles,
            amount: 1,
            yieldPerTrip: 1,
          };
          kind = 'build';
          verb = `${{ build: 'Build', repair: 'Repair', upgrade: 'Upgrade', demolish: 'Pull down' }[building.construction.kind]} the ${BUILDING_DEFS[building.type].name.toLowerCase()}`;
          break;
        }
        case 'scout': {
          // An expedition: committed, provisioned with rations, so stamina is judged on the way out only.
          const g = ctx.services.regions;
          const unknown = (g.unexplored[task.regionId] as number) / Math.max(1, g.area[task.regionId] as number);
          if (unknown < 0.05) continue;
          // Only the fit set out on an expedition.
          if (c.energy < EXPLORATION.DEPART_MIN_ENERGY || c.hunger > EXPLORATION.DEPART_MAX_HUNGER || c.thirst > EXPLORATION.DEPART_MAX_THIRST) continue;
          const tripTiles = octile(here, site);
          inputs = {
            ...common,
            demand: 0.6 + 0.6 * Math.min(1, task.value * 2),
            needs: staminaFactor(c, tripTiles, 0),
            skillLevel: c.skills.scouting,
            tripTiles,
            amount: 1,
            yieldPerTrip: 1,
          };
          kind = 'explore';
          verb = `Scout the land to the ${compass(storage, site)} (${Math.round(unknown * 100)}% unknown)`;
          break;
        }
        case 'roadwork': {
          const project = roadProject(state, task.projectId);
          if (!project) continue;
          const skillLevel = c.skills.building;
          const tripTiles = octile(here, site);
          inputs = {
            ...common,
            demand: project.kind === 'bridge' ? 0.8 : 0.55,
            needs: staminaFactor(c, tripTiles, CONSTRUCTION.BUILD_SHIFT_TICKS),
            skillLevel,
            tripTiles,
            amount: 1,
            yieldPerTrip: 1,
          };
          kind = 'roadwork';
          verb = project.kind === 'bridge' ? 'Build the bridge' : `Lay ${PATH_LEVEL_NAMES[project.level ?? 2].toLowerCase()}`;
          break;
        }
        case 'operate': {
          if (!building) continue;
          const production = BUILDING_DEFS[building.type].production;
          if (production?.kind === 'study') {
            // Scholars: no load to carry; the shift is the whole job.
            const skillLevel = c.skills.learning;
            const tripTiles = octile(here, site);
            inputs = {
              ...common,
              demand: studyDemand(state),
              needs: staminaFactor(c, tripTiles, production.workTicks / (0.6 + 0.8 * skillLevel)),
              skillLevel,
              tripTiles,
              amount: 1,
              yieldPerTrip: 1,
            };
            kind = 'operate';
            verb = building.type === 'scriptorium' ? 'Study at the scriptorium' : 'Study with the elders at the hall';
            break;
          }
          if (production?.kind === 'ranch') {
            // Butchering: posted only when food runs short, so it is as pressing as food is.
            const drop = dropOffPoint(state, c.settlementId, site, 'food') ?? storage;
            const skillLevel = c.skills[SKILL_FOR_LABOUR[task.category]];
            const tripTiles = octile(here, site) + octile(site, drop);
            inputs = {
              ...common,
              demand: demandFactor(state, 'food', c.settlementId, tick),
              needs: staminaFactor(c, tripTiles, production.workTicks / (0.6 + 0.8 * skillLevel)),
              skillLevel,
              waitedTicks: AI.URGENCY_GROWTH_TICKS * AI.URGENCY_MAX_BONUS,
              tripTiles,
              amount: 1,
              yieldPerTrip: 1,
            };
            boost = RANCH.BUTCHER_FACTOR;
            kind = 'operate';
            verb = 'Butcher an animal at the ranch';
            break;
          }
          if (!production || (production.kind !== 'farm' && production.kind !== 'craft')) continue;
          const output = production.kind === 'farm' ? 'food' : production.output;
          if (production.kind === 'craft' && !canCraft(state, building)) continue;
          const drop = dropOffPoint(state, c.settlementId, site, output) ?? storage;
          const skillLevel = c.skills[SKILL_FOR_LABOUR[task.category]];
          const tripTiles = octile(here, site) + octile(site, drop);
          inputs = {
            ...common,
            demand: production.kind === 'farm' ? demandFactor(state, 'food', c.settlementId, tick) : toolDemand(state, c.settlementId, tick),
            needs: staminaFactor(c, tripTiles, production.workTicks / (0.6 + 0.8 * skillLevel)),
            skillLevel,
            tripTiles,
            amount: 1,
            yieldPerTrip: 1,
          };
          kind = 'operate';
          verb = production.kind === 'farm' ? 'Tend the farm' : 'Craft tools at the workshop';
          break;
        }
      }
      if (!inputs) continue;
      const scored = scoreWork(inputs);
      const score = scored.score * inclination * boost;
      const factors = { ...scored.factors, ...(inclination === 1 ? {} : { inclination: round(inclination) }), ...(boost === 1 ? {} : { boost }) };
      const label = `${verb} at ${task.x}, ${task.y}`;
      options.push({
        key: actionKey(kind, task.id),
        label,
        score,
        factors,
        plan: { kind, label, score, taskId: task.id, category: task.category },
        critical: false,
      });
    }
  }

  // ── Hunting: game in sight ──────────────────────────────────────────
  if (storage && inclination > 0 && stageOf(c) !== 'child') {
    const policy = weightOf('food');
    const found = policy > 0 ? quarryFor(c, ctx) : null;
    if (found) {
      const { animal: quarry, plenty } = found;
      const spot = { x: Math.floor(quarry.x), y: Math.floor(quarry.y) };
      const drop = dropOffPoint(state, c.settlementId, spot, 'food') ?? storage;
      const skillLevel = c.skills.foraging;
      const tripTiles = octile(here, spot) + octile(spot, drop);
      const meat = WILDLIFE.SPECIES[quarry.species].food;
      const scored = scoreWork({
        policy,
        demand: demandFactor(state, 'food', c.settlementId, tick),
        needs: staminaFactor(c, tripTiles, HUNTING.WORK_TICKS),
        skillLevel,
        // Game will not wait: it is as pressing as the longest-waiting task.
        waitedTicks: AI.URGENCY_GROWTH_TICKS * AI.URGENCY_MAX_BONUS,
        tripTiles,
        amount: meat,
        yieldPerTrip: Math.min(meat, WORK.YIELD.food),
        sameOccupation: c.occupation === OCCUPATION_FOR_CATEGORY.food,
      });
      // Game is worth more than a basket of berries (a deer feeds more than a bird).
      // …worth most to a young realm, and less from a thin herd.
      const ageFactor = HUNTING.AGE_FACTOR[state.progress.age - 1] ?? 1;
      const game = HUNTING.SCORE_FACTOR * clamp(meat / WORK.YIELD.food, 0.8, 1.6) * ageFactor * plenty;
      const score = scored.score * inclination * game;
      const label = `Hunt the ${SPECIES_NAMES[quarry.species]} at ${spot.x}, ${spot.y}`;
      options.push({
        key: actionKey('hunt', quarry.id),
        label,
        score,
        factors: { ...scored.factors, game: round(game) },
        plan: { kind: 'hunt', label, score, category: 'food', animalId: quarry.id },
        critical: false,
      });
    }
  }

  // ── Livestock: wild sheep and goats to a ranch with room ──────────────
  if (storage && inclination > 0 && stageOf(c) !== 'child') {
    const policy = weightOf('food');
    const found = policy > 0 ? livestockFor(c, ctx) : null;
    if (found?.ranch.access) {
      const { animal, ranch } = found;
      const spot = { x: Math.floor(animal.x), y: Math.floor(animal.y) };
      const tripTiles = octile(here, spot) + octile(spot, found.ranch.access);
      const value = WILDLIFE.SPECIES[animal.species].food;
      const scored = scoreWork({
        policy,
        demand: demandFactor(state, 'food', c.settlementId, tick),
        needs: staminaFactor(c, tripTiles, HUNTING.WORK_TICKS),
        skillLevel: c.skills.foraging,
        // Unlike game, a grazing flock will wait a while.
        waitedTicks: AI.URGENCY_GROWTH_TICKS * AI.URGENCY_MAX_BONUS * RANCH.COLLECT_URGENCY,
        tripTiles,
        amount: value,
        yieldPerTrip: Math.min(value, WORK.YIELD.food),
        sameOccupation: c.occupation === OCCUPATION_FOR_CATEGORY.food,
      });
      const score = scored.score * inclination * RANCH.COLLECT_FACTOR;
      const label = `Bring the ${SPECIES_NAMES[animal.species]} at ${spot.x}, ${spot.y} to the ranch`;
      options.push({
        key: actionKey('collect', animal.id),
        label,
        score,
        factors: { ...scored.factors, herd: RANCH.COLLECT_FACTOR },
        plan: { kind: 'collect', label, score, category: 'food', animalId: animal.id, ranchId: ranch.id },
        critical: false,
      });
    }
  }

  const playing = stageOf(c) === 'child';
  options.push({
    key: 'idle',
    label: playing ? 'Play' : 'Idle',
    score: AI.IDLE_SCORE,
    factors: {},
    plan: { kind: 'idle', label: playing ? 'Playing near home' : 'Idle — nothing worth doing', score: AI.IDLE_SCORE },
    critical: false,
  });

  // Stable order: score desc, then key.
  options.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return options;
}

/**
 * The nearest game on explored ground within reach that no one else is
 * hunting (flying birds can't be hit, livestock is never game). A herd's last
 * animal is spared unless food is critical; `plenty` (≤ 1) lowers the score
 * for a thin herd so hunters move on.
 */
function quarryFor(c: Citizen, ctx: TickContext): { animal: Animal; plenty: number } | null {
  const { state, tick } = ctx;
  const width = state.world.width;
  const s = state.settlements.find((x) => x.id === c.settlementId);
  const critical = (s?.metrics.latest?.foodDays ?? 99) < HUNTING.CRITICAL_FOOD_DAYS;
  let best: Animal | null = null;
  let bestSize = 0;
  let bestD: number = HUNTING.SEEK_RADIUS;
  for (const a of state.wildlife.animals) {
    if ((a.hunterId !== null && a.hunterId !== c.id) || !huntable(a)) continue;
    const dx = Math.abs(a.x - c.x);
    const dy = Math.abs(a.y - c.y);
    if (dx > bestD || dy > bestD) continue;
    const d = Math.hypot(dx, dy);
    if (d >= bestD) continue;
    if (state.explored[Math.floor(a.y) * width + Math.floor(a.x)] !== 1) continue;
    const size = herdSize(state, a.herd, tick);
    if (size <= 1 && !critical) continue;
    best = a;
    bestSize = size;
    bestD = d;
  }
  if (!best) return null;
  const plenty = critical ? 1 : clamp((bestSize - 1) / HUNTING.PLENTY_HERD, HUNTING.PLENTY_FLOOR, 1);
  return { animal: best, plenty };
}

/** The nearest wild sheep or goat on explored ground within reach, if a ranch of the settlement has room for it. */
function livestockFor(c: Citizen, ctx: TickContext): { animal: Animal; ranch: Building } | null {
  const { state } = ctx;
  const ranch = ranchWithRoom(state, c.settlementId, c);
  if (!ranch) return null;
  const width = state.world.width;
  let best: Animal | null = null;
  let bestD: number = RANCH.SEEK_RADIUS;
  for (const a of state.wildlife.animals) {
    if (!collectable(a)) continue;
    const dx = Math.abs(a.x - c.x);
    const dy = Math.abs(a.y - c.y);
    if (dx > bestD || dy > bestD) continue;
    const d = Math.hypot(dx, dy);
    if (d >= bestD) continue;
    if (state.explored[Math.floor(a.y) * width + Math.floor(a.x)] !== 1) continue;
    best = a;
    bestD = d;
  }
  return best ? { animal: best, ranch } : null;
}

const WORK_VERB: Readonly<Record<GatherCategory, string>> = {
  food: 'Gather wild food',
  wood: 'Chop trees',
  stone: 'Gather stone',
  firewood: 'Collect firewood',
};

type Trigger = 'finished' | 'critical' | 'reassess';

/** Survival rank of what the citizen is doing now (−1 = not a survival action). */
function currentSurvivalRank(c: Citizen): number {
  const ranks: Readonly<Record<string, number>> = AI.SURVIVAL_RANK;
  return ranks[c.action.kind] ?? -1;
}

/**
 * A critical need interrupts the current action unless that action already
 * serves a need of equal or higher rank (so needs don't keep interrupting
 * one another).
 */
function needsCriticalAttention(c: Citizen): boolean {
  const current = currentSurvivalRank(c);
  const R = AI.SURVIVAL_RANK;
  if (c.thirst >= WELLBEING.CRITICAL_THIRST && current < R.drink) return true;
  if (c.hunger >= NEEDS.CRITICAL_HUNGER && current < R.eat) return true;
  if (c.warmth <= WELLBEING.CRITICAL_WARMTH && current < R.warm) return true;
  if (c.energy <= NEEDS.CRITICAL_ENERGY && current < R.rest) return true;
  return false;
}

/** Work, haul, build and operate trips are committed; only idle, exploring and resting are reconsidered on the timer. */
function isInterruptible(c: Citizen): boolean {
  const k = c.action.kind;
  // Expeditions are committed like work trips; only a critical need turns a scout back.
  return k === 'idle' || k === 'rest' || k === 'socialise';
}

/** Runs the decision for one citizen if one is due. Exported for tests. */
export function thinkFor(c: Citizen, ctx: TickContext): void {
  // Travellers follow the road (citizens/actions.ts stepJourney), not the AI.
  if (c.journey || c.shipmentId !== null) return;
  let trigger: Trigger | null = null;
  if (!isActive(c.action)) trigger = 'finished';
  else if (needsCriticalAttention(c)) trigger = 'critical';
  else if (ctx.tick >= c.nextReassessTick && isInterruptible(c)) trigger = 'reassess';
  if (!trigger) return;

  const options = evaluateOptions(c, ctx);
  const currentKey = actionKey(c.action.kind, c.action.taskId);
  const current = isActive(c.action) ? options.find((o) => o.key === currentKey) : undefined;

  for (const option of options) {
    let reason: string;
    if (trigger === 'reassess' && current) {
      // Hysteresis: only switch for a clearly better option.
      const held = current.score * (1 + AI.COMMITMENT_BONUS);
      if (option.key === current.key || option.score <= held) {
        c.nextReassessTick = ctx.tick + AI.REASSESS_INTERVAL_TICKS + ctx.rng.int(0, AI.REASSESS_JITTER_TICKS + 1);
        record(c, ctx, current, `Reassessed and kept "${current.label}" (commitment bonus +${AI.COMMITMENT_BONUS * 100}%)`, options);
        return;
      }
      reason = `Switched: "${option.label}" clearly beat "${current.label}"`;
    } else if (trigger === 'critical') {
      reason = option.critical ? 'Survival need is critical — overrides all work' : 'Critical need, but no way to meet it';
    } else if (trigger === 'reassess') {
      reason = 'Reassessed: previous activity no longer applies';
    } else {
      reason = 'Previous activity finished';
    }

    if (trigger === 'critical' && isActive(c.action)) abandonAction(c, ctx.state);
    if (beginAction(c, option.plan, ctx)) {
      record(c, ctx, option, reason, options);
      return;
    }
    // Could not start (e.g. task just taken) — try the next best.
  }
}

function record(c: Citizen, ctx: TickContext, chosen: ScoredOption, reason: string, options: readonly CandidateOption[]): void {
  const decision: DecisionRecord = {
    tick: ctx.tick,
    chosen: chosen.label,
    score: round(chosen.score),
    reason,
    // Several slots at one site (builders, farm hands) look identical: show each once.
    options: options
      .filter((o, i) => options.findIndex((p) => p.label === o.label) === i)
      .slice(0, 6)
      .map(({ key, label, score, factors }) => ({ key, label, score: round(score), factors })),
  };
  c.lastDecision = decision;
}

/** The decision system: lets each citizen think when a decision is due. */
export class CitizenAISystem implements SimSystem {
  readonly id = 'ai.citizens';

  update(ctx: TickContext): void {
    demandMemo.active = true;
    demandMemo.tick = -1;
    try {
      this.decide(ctx);
    } finally {
      demandMemo.active = false;
    }
  }

  private decide(ctx: TickContext): void {
    for (const c of ctx.state.citizens) {
      thinkFor(c, ctx);
    }
  }
}
