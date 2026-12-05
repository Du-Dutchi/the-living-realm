/**
 * Expansion module — new settlements and migration between them.
 *
 * The player designates an approximate place. The council judges it against
 * the founding requirements (EXPANSION): people to spare, surplus food,
 * timber and stone, stability, an established home settlement, explored and
 * suitable land, spacing and a walkable route. If everything is met the
 * player may approve it, and the rest is autonomous:
 *
 *   1. Supplies are taken from the home settlement's free stock.
 *   2. Willing households are chosen (people sleeping in the hall first,
 *      healthy working adults preferred, never the old or sick).
 *   3. The new settlement exists at once with status 'expedition': its
 *      stockpile is the carried supplies and the colonists belong to it, so
 *      they eat from them on the road.
 *   4. Colonists walk to the site (citizens/actions.ts, 'journey'), facing
 *      fords, rough ground, hunger, thirst and the weather.
 *   5. Those who arrive raise the communal hall; the settlement becomes
 *      'established' and develops on its own like the first.
 *   6. If everyone dies on the road the expedition is lost with its stores.
 *
 * Migration: every few days households may move to a settlement that offers
 * clearly better work, housing, food and quality of life.
 */
import { BUILDING_DEFS, BuildingType, findAccessTile, placeBuilding } from '../buildings';
import { chronicle } from '../chronicle';
import { EXPANSION, MIGRATION, TASKS, TIME } from '../config/balance';
import { tickToCalendar } from '../core/calendar';
import type { Rng } from '../core/rng';
import type { SimServices, SimSystem, SimulationState, TickContext } from '../core/types';
import type { Citizen, Journey } from '../citizens/types';
import { Activity } from '../citizens/types';
import { availableGood, emptyHouses, housingStatus } from '../economy';
import { surveyAround } from '../exploration';
import { createLocalPolicy } from '../policies';
import { ageDef, maxSettlements, modifiers } from '../progress';
import { householdMembers } from '../population/households';
import { ALL_GOODS, GOOD_NAMES, ResourceType, emptyStockpile, type Good } from '../resources';
import { consumeGoods, depositGoods, foundSettlement, generateSettlementName, type Settlement } from '../settlements';
import { createMetricsState, dailyFoodNeed, recordArrival, recordDeparture, stageOf } from '../wellbeing/metrics';
import { extendDrinkingSpots } from '../world/drinking';
import { TERRAIN_INFO, Terrain } from '../world/terrain';
import { isWalkable, type TilePoint } from '../world/WorldMap';

// ── State ────────────────────────────────────────────────────────────────

/** A settlement on its way: the colonists' destination and the hall they will raise. */
export interface Colony {
  /** The expedition settlement (status 'expedition' until the hall stands). */
  readonly settlementId: number;
  readonly fromSettlementId: number;
  /** Where the player pointed, and the exact hall site the council chose. */
  readonly designated: TilePoint;
  readonly site: TilePoint;
  readonly departedTick: number;
  readonly colonists: number;
  /** Labour put into the hall so far (person-ticks). */
  hallWork: number;
  /** First arrival at the site. */
  arrivedTick: number | null;
}

export interface ExpansionState {
  readonly colonies: Colony[];
  /** Settlements founded by expansion, and expeditions lost. */
  founded: number;
  lost: number;
  /** Tick before which no new expedition may set out (after a loss). */
  cooldownUntil: number;
  /** "from>to" → tick before which no other household makes that move; "h<id>" → before which that household moves again. */
  readonly migrationCooldown: Record<string, number>;
  migrations: number;
}

export function createExpansionState(): ExpansionState {
  return { colonies: [], founded: 0, lost: 0, cooldownUntil: 0, migrationCooldown: {}, migrations: 0 };
}

// ── Requirements ───────────────────────────────────────────────────────────

export interface ExpansionRequirement {
  readonly id: string;
  readonly label: string;
  readonly met: boolean;
  readonly detail: string;
}

export interface ExpansionEvaluation {
  readonly designated: TilePoint;
  /** Exact hall site the council would choose, or null if none fits. */
  readonly site: TilePoint | null;
  readonly suitability: number | null;
  readonly fromSettlementId: number | null;
  readonly fromName: string;
  readonly requirements: readonly ExpansionRequirement[];
  readonly ok: boolean;
  /** Walking route length (tiles) and an estimate of days on the road. */
  readonly routeTiles: number | null;
  readonly travelDays: number | null;
  /** Hazards the colonists would face. */
  readonly risks: readonly string[];
  readonly colonists: number;
  readonly supplies: Readonly<Record<Good, number>>;
}

/** Hall footprint fits at `centre`: in bounds, explored, buildable, free. */
function hallFits(state: SimulationState, centre: TilePoint): boolean {
  const { world, occupancy, explored } = state;
  const def = BUILDING_DEFS[BuildingType.CommunalHall];
  const x0 = centre.x - Math.floor(def.width / 2);
  const y0 = centre.y - Math.floor(def.height / 2);
  for (let y = y0 - 1; y <= y0 + def.height; y++) {
    for (let x = x0 - 1; x <= x0 + def.width; x++) {
      if (x < 0 || y < 0 || x >= world.width || y >= world.height) return false;
      const i = y * world.width + x;
      const inside = x >= x0 && x < x0 + def.width && y >= y0 && y < y0 + def.height;
      if (explored[i] !== 1) return false;
      if (inside && ((occupancy[i] as number) !== 0 || (world.buildSuitability[i] as number) <= 0)) return false;
      if (!inside && !isWalkable(world, x, y) && TERRAIN_INFO[world.terrain[i] as Terrain].isWater) continue;
    }
  }
  return true;
}

/** The best hall site within EXPANSION.SITE_SEARCH_RADIUS of the designated point (explored land only). */
export function chooseColonySite(state: SimulationState, scores: Uint8Array, designated: TilePoint): { site: TilePoint; score: number } | null {
  const { world } = state;
  const r = EXPANSION.SITE_SEARCH_RADIUS;
  let best: { site: TilePoint; score: number; d: number } | null = null;
  for (let y = Math.max(2, designated.y - r); y <= Math.min(world.height - 3, designated.y + r); y++) {
    for (let x = Math.max(2, designated.x - r); x <= Math.min(world.width - 3, designated.x + r); x++) {
      const d = Math.hypot(x - designated.x, y - designated.y);
      if (d > r) continue;
      const score = scores[y * world.width + x] as number;
      if (score === 255 || score <= 0) continue;
      // Prefer the better site; between near-equals, the one nearer where the player pointed.
      const value = score - d * 0.5;
      if (best && value <= best.score - best.d * 0.5) continue;
      if (!hallFits(state, { x, y })) continue;
      best = { site: { x, y }, score, d };
    }
  }
  return best ? { site: best.site, score: best.score } : null;
}

function hallOf(state: SimulationState, s: Settlement): TilePoint | null {
  return state.buildings.find((b) => b.id === s.storageBuildingId)?.access ?? null;
}

/** Households that would go, chosen as the expedition would choose them. */
export function chooseColonists(state: SimulationState, fromId: number): Citizen[] {
  const able = (c: Citizen): boolean =>
    c.expedition === null && c.journey === null && c.shipmentId === null && !state.redOnes.fighters.has(c.id) &&
    c.health >= EXPANSION.MIN_HEALTH && c.sickTicks === 0 && stageOf(c) !== 'elder';
  const hall = state.buildings.find((b) => b.settlementId === fromId && b.type === BuildingType.CommunalHall);
  const candidates = state.households
    .filter((h) => h.settlementId === fromId)
    .map((h) => ({ h, members: householdMembers(state, h) }))
    .filter(({ members }) => members.length > 0 && members.every(able) && members.some((c) => stageOf(c) === 'adult'))
    // People still sleeping in the hall first; then smaller households; then by id (deterministic).
    .sort((a, b) => Number(b.h.homeId === hall?.id) - Number(a.h.homeId === hall?.id) || a.members.length - b.members.length || a.h.id - b.h.id);
  const chosen: Citizen[] = [];
  for (const { members } of candidates) {
    if (chosen.length >= EXPANSION.COLONISTS) break;
    if (chosen.length + members.length > EXPANSION.COLONISTS + 2) continue;
    chosen.push(...members);
  }
  return chosen;
}

/** Sums move cost along a route and lists its hazards. */
function routeProfile(state: SimulationState, route: readonly number[]): { cost: number; fords: number; rough: number } {
  const { world } = state;
  let cost = 0;
  let fords = 0;
  let rough = 0;
  for (const i of route) {
    const t = world.terrain[i] as Terrain;
    const c = world.moveCost[i] as number;
    cost += Number.isFinite(c) ? c : 1;
    if (t === Terrain.River) fords++;
    if (t === Terrain.Hills || t === Terrain.DenseForest) rough++;
  }
  return { cost, fords, rough };
}

/**
 * Judges a proposed settlement near `designated`, from the nearest
 * established settlement. Pure apart from one path search.
 */
export function evaluateExpansion(
  state: SimulationState,
  services: Pick<SimServices, 'paths'>,
  scores: Uint8Array,
  designated: TilePoint,
  tick: number,
): ExpansionEvaluation {
  const { world } = state;
  const reqs: ExpansionRequirement[] = [];
  const need = (id: string, label: string, met: boolean, detail: string): void => {
    reqs.push({ id, label, met, detail });
  };
  const established = state.settlements.filter((s) => s.status === 'established');
  const from = [...established].sort(
    (a, b) => Math.hypot(a.center.x - designated.x, a.center.y - designated.y) - Math.hypot(b.center.x - designated.x, b.center.y - designated.y),
  )[0];
  const supplies = { ...EXPANSION.SUPPLIES };
  const cap = maxSettlements(state);
  need(
    'realm-size',
    'A realm able to govern another settlement',
    state.settlements.length < cap,
    `${state.settlements.length} of ${cap} settlements the ${ageDef(state.progress.age).name} can hold together`,
  );

  // Site and land.
  const chosen = chooseColonySite(state, scores, designated);
  const site = chosen?.site ?? null;
  need('site', 'A buildable site', site !== null, site ? `Hall at ${site.x}, ${site.y}` : `Nothing explored and buildable within ${EXPANSION.SITE_SEARCH_RADIUS} tiles of the chosen spot`);
  let known = 0;
  let area = 0;
  const centre = site ?? designated;
  const R = EXPANSION.SURVEY_RADIUS;
  for (let y = centre.y - R; y <= centre.y + R; y++) {
    for (let x = centre.x - R; x <= centre.x + R; x++) {
      if (x < 0 || y < 0 || x >= world.width || y >= world.height || Math.hypot(x - centre.x, y - centre.y) > R) continue;
      area++;
      if (state.explored[y * world.width + x] === 1) known++;
    }
  }
  const knownShare = area > 0 ? known / area : 0;
  need('terrain', 'The land around it explored', knownShare >= EXPANSION.SURVEY_SHARE, `${Math.round(knownShare * 100)}% of the surroundings charted (needs ${Math.round(EXPANSION.SURVEY_SHARE * 100)}%)`);
  const suitability = chosen?.score ?? null;
  need('suitability', 'Good land for a settlement', (suitability ?? 0) >= EXPANSION.MIN_SUITABILITY, `Suitability ${suitability ?? '—'}/100 (needs ${EXPANSION.MIN_SUITABILITY})`);
  // Building materials the new settlement could gather itself (houses need timber and stone).
  let timberTiles = 0;
  let stoneTiles = 0;
  if (site) {
    const r = TASKS.WORK_RADIUS;
    for (let y = Math.max(0, site.y - r); y <= Math.min(world.height - 1, site.y + r); y++) {
      for (let x = Math.max(0, site.x - r); x <= Math.min(world.width - 1, site.x + r); x++) {
        if ((x - site.x) ** 2 + (y - site.y) ** 2 > r * r) continue;
        const i = y * world.width + x;
        if (state.explored[i] !== 1 || (world.resourceAmount[i] as number) <= 0) continue;
        if (world.resource[i] === ResourceType.Timber) timberTiles++;
        else if (world.resource[i] === ResourceType.Stone) stoneTiles++;
      }
    }
  }
  need(
    'local-materials',
    'Timber and stone within reach',
    timberTiles >= EXPANSION.MIN_LOCAL_TIMBER && stoneTiles >= EXPANSION.MIN_LOCAL_STONE,
    `${timberTiles} stands of timber and ${stoneTiles} stone outcrops known within ${TASKS.WORK_RADIUS} tiles (needs ${EXPANSION.MIN_LOCAL_TIMBER} and ${EXPANSION.MIN_LOCAL_STONE}) — without them it could never build houses`,
  );
  const nearest = state.settlements.reduce((d, s) => Math.min(d, Math.hypot(s.center.x - centre.x, s.center.y - centre.y)), Infinity);
  need('spacing', 'Room of its own', nearest >= EXPANSION.MIN_SPACING, `${Number.isFinite(nearest) ? Math.round(nearest) : '—'} tiles from the nearest settlement (needs ${EXPANSION.MIN_SPACING})`);

  // Route.
  let routeTiles: number | null = null;
  let travelDays: number | null = null;
  const risks: string[] = [];
  const hall = from ? hallOf(state, from) : null;
  if (hall && site) {
    const route = services.paths.findNow(hall.y * world.width + hall.x, site.y * world.width + site.x);
    if (route) {
      routeTiles = route.length;
      const p = routeProfile(state, route);
      // Tiles per tick at an average walking pace, plus a night's camp per day on the road.
      const ticks = p.cost / (EXPANSION.AVERAGE_SPEED / TIME.TICKS_PER_SECOND);
      travelDays = Math.round((ticks / TIME.TICKS_PER_DAY) * 1.35 * 10) / 10;
      if (p.fords > 0) risks.push(`${p.fords} river crossing${p.fords === 1 ? '' : 's'} to ford — people can be hurt and stores swept away`);
      if (p.rough > 6) risks.push(`${p.rough} tiles of hills and thick forest`);
    }
  }
  const maxRoute = Math.round(EXPANSION.MAX_ROUTE_TILES * (1 + modifiers(state).range));
  need(
    'route',
    'A route the settlers can walk',
    routeTiles !== null && routeTiles <= maxRoute,
    routeTiles === null ? 'No walkable route from the home settlement' : `${routeTiles} tiles, about ${travelDays} days on the road (limit ${maxRoute} tiles)`,
  );

  // The home settlement.
  const pop = from ? state.citizens.filter((c) => c.settlementId === from.id).length : 0;
  const colonists = from ? chooseColonists(state, from.id) : [];
  const adults = colonists.filter((c) => stageOf(c) === 'adult').length;
  need('population', 'People to spare', pop >= EXPANSION.MIN_POPULATION && pop - colonists.length >= EXPANSION.MIN_REMAINING, `${pop} people (needs ${EXPANSION.MIN_POPULATION}, and ${EXPANSION.MIN_REMAINING} must stay)`);
  need(
    'settlers',
    'Willing settlers',
    colonists.length >= EXPANSION.MIN_COLONISTS && adults >= EXPANSION.MIN_COLONIST_ADULTS,
    `${colonists.length} healthy people ready to go, ${adults} of them working adults (needs ${EXPANSION.MIN_COLONISTS} and ${EXPANSION.MIN_COLONIST_ADULTS})`,
  );
  const foodNeed = from ? dailyFoodNeed(state, from.id) : 0;
  const foodHave = from ? availableGood(state, from.id, 'food') : 0;
  const foodWanted = supplies.food + EXPANSION.RESERVE_FOOD_DAYS * foodNeed;
  need('food', 'Surplus food', foodHave >= foodWanted, `${Math.floor(foodHave)} food free; ${supplies.food} for the expedition and ${Math.ceil(EXPANSION.RESERVE_FOOD_DAYS * foodNeed)} kept back (${EXPANSION.RESERVE_FOOD_DAYS} days)`);
  const wood = from ? availableGood(state, from.id, 'wood') : 0;
  const stone = from ? availableGood(state, from.id, 'stone') : 0;
  need('materials', 'Timber and stone', wood >= supplies.wood && stone >= supplies.stone, `${Math.floor(wood)} / ${supplies.wood} timber and ${Math.floor(stone)} / ${supplies.stone} stone free (for the hall and first buildings)`);
  const stability = from?.metrics.latest?.stability ?? 0;
  need('stability', 'A stable home settlement', stability >= EXPANSION.MIN_STABILITY, `Stability ${Math.round(stability)} (needs ${EXPANSION.MIN_STABILITY})`);
  const houses = from ? state.buildings.filter((b) => b.settlementId === from.id && b.type === BuildingType.House && b.stage === 'operating').length : 0;
  const crowded = from ? housingStatus(state, from.id).hallOvercrowding : 0;
  need('housing', 'Housing settled at home', houses >= EXPANSION.MIN_HOUSES && crowded === 0, `${houses} houses (needs ${EXPANSION.MIN_HOUSES})${crowded > 0 ? `; ${crowded} too many in the hall` : '; nobody crowded out'}`);
  const winter = tickToCalendar(tick).seasonIndex === 3;
  need('season', 'Fit weather for travel', !winter || EXPANSION.WINTER_EXPEDITIONS, winter ? 'Nobody sets out in winter' : 'Not winter');
  if (tickToCalendar(tick).seasonIndex === 2) risks.push('Autumn: winter may catch them on the road or before the hall is up');
  const busy = state.expansion.colonies.length >= EXPANSION.MAX_CONCURRENT;
  const cooling = tick < state.expansion.cooldownUntil;
  need('ready', 'No other expedition under way', !busy && !cooling, busy ? 'An expedition is already on the road' : cooling ? 'The council mourns a lost expedition' : 'Ready');

  return {
    designated,
    site,
    suitability,
    fromSettlementId: from?.id ?? null,
    fromName: from?.name ?? '',
    requirements: reqs,
    ok: reqs.every((r) => r.met),
    routeTiles,
    travelDays,
    risks,
    colonists: colonists.length,
    supplies,
  };
}

// ── Launch ───────────────────────────────────────────────────────────────

/** Puts a citizen on the road (colonist or migrant). */
export function startJourney(c: Citizen, journey: Journey, target: TilePoint, tick: number): void {
  c.journey = journey;
  c.path = null;
  c.action = {
    kind: 'journey',
    phase: 'to_target',
    taskId: null,
    category: null,
    buildingId: null,
    targetX: target.x,
    targetY: target.y,
    phaseTicks: 0,
    score: 0,
    startedTick: tick,
    label: journey.kind === 'colonise' ? 'Travel to found a new settlement' : 'Move to another settlement',
  };
  c.activity = Activity.Walking;
}

/**
 * Approves an expedition: supplies, settlers and the new (expedition)
 * settlement. `abandon` releases a citizen's current work. Returns the new
 * settlement, or null if the evaluation is not met.
 */
export function launchExpedition(
  state: SimulationState,
  rng: Rng,
  evaluation: ExpansionEvaluation,
  tick: number,
  abandon: (c: Citizen) => void,
): Settlement | null {
  const from = state.settlements.find((s) => s.id === evaluation.fromSettlementId);
  const site = evaluation.site;
  if (!evaluation.ok || !from || !site) return null;
  const colonists = chooseColonists(state, from.id);
  if (colonists.length < EXPANSION.MIN_COLONISTS) return null;

  const taken = new Set(state.settlements.map((s) => s.name));
  const colony = foundSettlement(
    state.nextEntityId++,
    site,
    rng,
    tick,
    { metrics: createMetricsState(), policy: createLocalPolicy(state.policies) },
    { name: generateSettlementName(rng, taken), status: 'expedition', stockpile: emptyStockpile(), treasury: 0 },
  );
  state.settlements.push(colony);
  // A share of the home treasury travels with them (coin is moved, never minted).
  const purse = Math.floor(from.treasury * EXPANSION.COIN_SHARE);
  from.treasury -= purse;
  colony.treasury += purse;
  // Supplies leave the home settlement's books and enter the new one's.
  for (const g of ALL_GOODS) {
    const amount = Math.min(evaluation.supplies[g], g === 'food' || g === 'wood' || g === 'stone' ? availableGood(state, from.id, g) : from.stockpile[g]);
    const moved = consumeGoods(from, g, amount);
    if (moved > 0) depositGoods(colony, g, moved);
  }
  // The households go together.
  const households = new Set(colonists.map((c) => c.householdId).filter((id): id is number => id !== null));
  for (const h of state.households) {
    if (!households.has(h.id)) continue;
    h.settlementId = colony.id;
    h.homeId = null;
  }
  colonists.forEach((c, k) => {
    abandon(c);
    if (c.inventory.amount > 0 && c.inventory.good && c.inventory.forBuilding === null) {
      depositGoods(from, c.inventory.good, c.inventory.amount);
      c.inventory.amount = 0;
      c.inventory.good = null;
    }
    c.settlementId = colony.id;
    c.homeId = null;
    // Spread out around the site so they don't all stand on one tile.
    const ring = [
      { x: 0, y: 2 },
      { x: 2, y: 0 },
      { x: 0, y: -2 },
      { x: -2, y: 0 },
      { x: 2, y: 2 },
      { x: -2, y: 2 },
      { x: 2, y: -2 },
      { x: -2, y: -2 },
    ];
    const offset = ring[k % ring.length] ?? { x: 0, y: 2 };
    const target = { x: site.x + offset.x, y: site.y + offset.y };
    const walkable = isWalkable(state.world, target.x, target.y) ? target : site;
    startJourney(c, { kind: 'colonise', fromSettlementId: from.id, toSettlementId: colony.id, startedTick: tick, camping: false, water: EXPANSION.WATER_PER_COLONIST, lastTile: -1 }, walkable, tick);
  });
  recordDeparture(from.metrics, colonists.length);
  state.expansion.colonies.push({
    settlementId: colony.id,
    fromSettlementId: from.id,
    designated: evaluation.designated,
    site,
    departedTick: tick,
    colonists: colonists.length,
    hallWork: 0,
    arrivedTick: null,
  });
  chronicle(state, tick, {
    category: 'expansion',
    severity: 'info',
    title: `An expedition sets out to found ${colony.name}`,
    detail:
      `${colonists.length} settlers leave ${from.name} with ${Math.round(colony.stockpile.food)} food, ${Math.round(colony.stockpile.wood)} timber and ${Math.round(colony.stockpile.stone)} stone` +
      (evaluation.travelDays !== null ? `, about ${evaluation.travelDays} days' walk away.` : '.'),
    location: site,
  });
  return colony;
}

// ── On the road and at the site ──────────────────────────────────────────

/** A colonist at the site adds their labour to the hall. */
export function contributeHallWork(state: SimulationState, c: Citizen, work: number, tick: number): void {
  const colony = state.expansion.colonies.find((x) => x.settlementId === c.settlementId);
  if (!colony) return;
  colony.hallWork += work;
  colony.arrivedTick ??= tick;
}

/** Ends a journey: the citizen is home in their new settlement. */
export function completeJourney(state: SimulationState, c: Citizen): void {
  const j = c.journey;
  if (!j) return;
  if (j.kind === 'migrate') {
    const to = state.settlements.find((s) => s.id === j.toSettlementId);
    const from = state.settlements.find((s) => s.id === j.fromSettlementId);
    const hall = to ? state.buildings.find((b) => b.id === to.storageBuildingId) : undefined;
    if (to && hall) {
      c.settlementId = to.id;
      c.homeId = hall.id;
      const h = state.households.find((x) => x.id === c.householdId);
      if (h && h.settlementId !== to.id) {
        h.settlementId = to.id;
        h.homeId = hall.id;
      }
      for (const other of state.citizens) if (other.householdId === c.householdId && other.journey === null && other.settlementId !== to.id) other.homeId = hall.id;
      recordArrival(to.metrics);
      if (from) recordDeparture(from.metrics);
    }
  }
  c.journey = null;
  c.supplies = 0;
}

// ── Founding ─────────────────────────────────────────────────────────────

/** Raises the hall and makes the expedition settlement a settlement in its own right. */
export function establishColony(state: SimulationState, services: SimServices, colony: Colony, tick: number): boolean {
  const s = state.settlements.find((x) => x.id === colony.settlementId);
  if (!s) return false;
  const { world, occupancy } = state;
  // Re-check the site; if something now stands there, the nearest fitting spot.
  let centre: TilePoint | null = hallFits(state, colony.site) ? colony.site : null;
  for (let r = 1; !centre && r <= 6; r++) {
    for (let dy = -r; dy <= r && !centre; dy++) {
      for (let dx = -r; dx <= r && !centre; dx++) {
        const p = { x: colony.site.x + dx, y: colony.site.y + dy };
        if (hallFits(state, p)) centre = p;
      }
    }
  }
  if (!centre) return false;
  const hall = placeBuilding(occupancy, world.width, world.height, {
    id: state.nextEntityId++,
    type: BuildingType.CommunalHall,
    settlementId: s.id,
    centre,
    level: state.progress.age,
  });
  hall.access = findAccessTile(hall, (x, y) => isWalkable(world, x, y), occupancy, world.width);
  state.buildings.push(hall);
  services.paths.invalidate();
  // The hall uses the carried timber and stone (whatever is left of it).
  const cost = BUILDING_DEFS[BuildingType.CommunalHall].cost;
  consumeGoods(s, 'wood', cost.wood ?? 0);
  consumeGoods(s, 'stone', cost.stone ?? 0);
  s.storageBuildingId = hall.id;
  s.status = 'established';
  s.foundedTick = tick;
  for (const h of state.households) if (h.settlementId === s.id) h.homeId = hall.id;
  for (const c of state.citizens) {
    if (c.settlementId !== s.id) continue;
    c.homeId = hall.id;
    // Those already at the site stand down; anyone still on the road walks on and joins on arrival.
    if (c.journey && c.action.phase === 'working') {
      c.journey = null;
      c.action.phase = 'done';
    }
  }
  extendDrinkingSpots(world, services.analysis, centre);
  const known = surveyAround(state, services, centre.x, centre.y, EXPANSION.FOUNDING_SURVEY_RADIUS, tick);
  const people = state.citizens.filter((c) => c.settlementId === s.id).length;
  const days = Math.max(1, Math.round((tick - colony.departedTick) / TIME.TICKS_PER_DAY));
  const from = state.settlements.find((x) => x.id === colony.fromSettlementId);
  chronicle(state, tick, {
    category: 'expansion',
    severity: 'positive',
    title: `${s.name} is founded`,
    detail:
      `${people} of the ${colony.colonists} settlers from ${from?.name ?? 'home'} raised a communal hall after ${days} day${days === 1 ? '' : 's'}.` +
      (known.length > 0 ? ` Nearby: ${known.map((d) => d.name).join(', ')}.` : ''),
    location: centre,
  });
  state.expansion.founded++;
  const i = state.expansion.colonies.indexOf(colony);
  if (i >= 0) state.expansion.colonies.splice(i, 1);
  return true;
}

/** Nobody is left: the expedition and its stores are lost. */
function loseColony(state: SimulationState, colony: Colony, tick: number): void {
  const s = state.settlements.find((x) => x.id === colony.settlementId);
  const from = state.settlements.find((x) => x.id === colony.fromSettlementId);
  chronicle(state, tick, {
    category: 'expansion',
    severity: 'critical',
    title: `The expedition to found ${s?.name ?? 'a new settlement'} was lost`,
    detail: `None of the ${colony.colonists} settlers from ${from?.name ?? 'home'} survived the journey. Their stores are gone with them.`,
    location: colony.site,
  });
  if (s) state.settlements.splice(state.settlements.indexOf(s), 1);
  state.households.splice(0, state.households.length, ...state.households.filter((h) => h.settlementId !== colony.settlementId));
  state.expansion.colonies.splice(state.expansion.colonies.indexOf(colony), 1);
  state.expansion.lost++;
  state.expansion.cooldownUntil = tick + EXPANSION.LOSS_COOLDOWN_DAYS * TIME.TICKS_PER_DAY;
}

// ── Migration ──────────────────────────────────────────────────────────────

export interface Prospects {
  readonly employment: number;
  readonly housing: number;
  readonly food: number;
  readonly life: number;
  readonly score: number;
}

/** 0..1 how attractive a settlement is to live in (from its latest metrics). */
export function settlementProspects(state: SimulationState, s: Settlement): Prospects | null {
  const m = s.metrics.latest;
  if (!m || s.status !== 'established') return null;
  const free = emptyHouses(state, s.id).length;
  const employment = m.employment;
  const housing = Math.min(1, m.housingAvailability + (free > 0 ? 0.3 : 0));
  const food = Math.min(1, m.foodDays / MIGRATION.FOOD_GOOD_DAYS);
  const life = (m.happiness + m.stability / 100 + m.publicHealth) / 3;
  const w = MIGRATION.WEIGHTS;
  return { employment, housing, food, life, score: w.employment * employment + w.housing * housing + w.food * food + w.life * life };
}

function migrationReason(a: Prospects, b: Prospects): string {
  const gains = [
    { k: 'work', d: b.employment - a.employment },
    { k: 'a home of their own', d: b.housing - a.housing },
    { k: 'fuller stores', d: b.food - a.food },
    { k: 'a better life', d: b.life - a.life },
  ].sort((x, y) => y.d - x.d);
  return gains[0]?.k ?? 'a better life';
}

/** Every few days: at most one household per pair of settlements moves towards clearly better prospects. */
export function migrate(ctx: TickContext): void {
  const { state, tick } = ctx;
  const settled = state.settlements.filter((s) => s.status === 'established');
  if (settled.length < 2) return;
  const prospects = new Map<number, Prospects>();
  for (const s of settled) {
    const p = settlementProspects(state, s);
    if (p) prospects.set(s.id, p);
  }
  for (const from of settled) {
    const pf = prospects.get(from.id);
    if (!pf) continue;
    const pop = state.citizens.filter((c) => c.settlementId === from.id).length;
    if (pop <= MIGRATION.MIN_LEFT) continue;
    // The first settlers stay to see the new settlement through its first season.
    if (tick - from.foundedTick < MIGRATION.SETTLING_DAYS * TIME.TICKS_PER_DAY) continue;
    // The most attractive destination within reach.
    let best: { to: Settlement; p: Prospects } | null = null;
    for (const to of settled) {
      const pt = prospects.get(to.id);
      if (to === from || !pt) continue;
      if (Math.hypot(to.center.x - from.center.x, to.center.y - from.center.y) > MIGRATION.MAX_DISTANCE) continue;
      if ((state.expansion.migrationCooldown[`${from.id}>${to.id}`] ?? 0) > tick) continue;
      if (pt.score - pf.score < MIGRATION.MIN_GAIN) continue;
      if (!best || pt.score > best.p.score) best = { to, p: pt };
    }
    if (!best) continue;
    const to = best.to;
    const hall = state.buildings.find((b) => b.id === to.storageBuildingId)?.access;
    if (!hall) continue;
    // Who goes: a household with no house of its own first, then the smallest; everyone at home and well.
    const fromHall = from.storageBuildingId;
    const household = state.households
      .filter((h) => h.settlementId === from.id)
      .map((h) => ({ h, members: householdMembers(state, h) }))
      .filter(({ members }) => members.length > 0 && members.every((c) => c.journey === null && c.expedition === null && c.shipmentId === null &&
        c.sickTicks === 0 && !state.redOnes.fighters.has(c.id)))
      .filter(({ members }) => members.some((c) => stageOf(c) === 'adult'))
      // A household that has just moved stays put a while.
      .filter(({ h }) => (state.expansion.migrationCooldown[`h${h.id}`] ?? 0) <= tick)
      .sort((a, b) => Number(b.h.homeId === fromHall) - Number(a.h.homeId === fromHall) || a.members.length - b.members.length || a.h.id - b.h.id)[0];
    if (!household) continue;
    if (to.metrics.latest && emptyHouses(state, to.id).length === 0 && housingStatus(state, to.id).hallOvercrowding > 0) continue;
    const reason = migrationReason(pf, best.p);
    for (const c of household.members) {
      c.supplies = consumeGoods(from, 'food', MIGRATION.RATIONS);
      startJourney(c, { kind: 'migrate', fromSettlementId: from.id, toSettlementId: to.id, startedTick: tick, camping: false, water: 2, lastTile: -1 }, hall, tick);
    }
    state.expansion.migrationCooldown[`${from.id}>${to.id}`] = tick + MIGRATION.COOLDOWN_DAYS * TIME.TICKS_PER_DAY;
    state.expansion.migrationCooldown[`h${household.h.id}`] = tick + MIGRATION.STAY_DAYS * TIME.TICKS_PER_DAY;
    state.expansion.migrations++;
    chronicle(state, tick, {
      category: 'migration',
      severity: 'info',
      title: `The ${household.h.family} household moves from ${from.name} to ${to.name}`,
      detail: `${household.members.length} ${household.members.length === 1 ? 'person goes' : 'people go'} in search of ${reason}.`,
      location: to.center,
    });
  }
}

// ── System ───────────────────────────────────────────────────────────────

/**
 * Raises halls when enough work is done, loses expeditions with no one left,
 * and runs migration every few days.
 */
export class ExpansionSystem implements SimSystem {
  readonly id = 'expansion';

  update(ctx: TickContext): void {
    const { state, tick } = ctx;
    for (const colony of [...state.expansion.colonies]) {
      const people = state.citizens.some((c) => c.settlementId === colony.settlementId);
      if (!people) {
        loseColony(state, colony, tick);
        continue;
      }
      if (colony.hallWork >= EXPANSION.HALL_WORK) establishColony(state, ctx.services, colony, tick);
    }
    if (tick % (MIGRATION.INTERVAL_DAYS * TIME.TICKS_PER_DAY) === MIGRATION.TICK_OFFSET) migrate(ctx);
  }
}

// ── Reports ──────────────────────────────────────────────────────────────

/** What a settlement is good at, from the land it knows and what it made yesterday. */
export function specialisation(state: SimulationState, s: Settlement): string {
  if (s.status !== 'established') return 'Settlers on the road';
  const hall = hallOf(state, s);
  if (!hall) return '—';
  const { world, explored } = state;
  const r = TASKS.WORK_RADIUS;
  let fertile = 0;
  let timber = 0;
  let stone = 0;
  let area = 0;
  for (let y = Math.max(0, hall.y - r); y <= Math.min(world.height - 1, hall.y + r); y++) {
    for (let x = Math.max(0, hall.x - r); x <= Math.min(world.width - 1, hall.x + r); x++) {
      const i = y * world.width + x;
      if (explored[i] !== 1) continue;
      area++;
      if (world.terrain[i] === Terrain.FertileSoil) fertile++;
      const res = world.resource[i] as number;
      if (res === ResourceType.Timber) timber++;
      if (res === ResourceType.Stone || res === ResourceType.Iron) stone++;
    }
  }
  const share = (n: number): number => (area > 0 ? n / area : 0);
  const y = s.ledger.yesterday?.produced;
  const made = y ? { food: y.food, wood: y.wood + y.firewood, stone: y.stone, tools: y.tools * 3 } : { food: 0, wood: 0, stone: 0, tools: 0 };
  const total = made.food + made.wood + made.stone + made.tools;
  const part = (n: number): number => (total > 0 ? n / total : 0);
  // What the land offers (stone is scarce, so a little counts for a lot) and what the people actually make.
  const land = [
    { label: 'Farming village', v: share(fertile) * 2.5 + part(made.food) },
    { label: 'Timber town', v: share(timber) * 0.6 + part(made.wood) * 0.8 },
    { label: 'Quarry town', v: share(stone) * 8 + part(made.stone) },
    { label: 'Toolmakers', v: part(made.tools) * 1.2 },
  ].sort((a, b) => b.v - a.v);
  const [first, second] = land;
  const base =
    !first || first.v < 0.35
      ? 'Mixed'
      : second && first.v - second.v < 0.1
        ? `${first.label.split(' ')[0]} and ${second.label.split(' ')[0]?.toLowerCase()}`
        : first.label;
  return base + tradeNote(state, s);
}

/** ", market town exporting stone" when trade is a large part of what a settlement does. */
function tradeNote(state: SimulationState, s: Settlement): string {
  const m = state.trade.markets[s.id];
  if (!m?.hasMarket) return '';
  let exported = 0;
  let made = 0;
  let top: Good | null = null;
  for (const g of ALL_GOODS) {
    exported += m.exports[g];
    made += m.production[g];
    if (m.exports[g] > 0.3 && (top === null || m.exports[g] > m.exports[top])) top = g;
  }
  if (top === null || exported < 1 || exported < made * 0.1) return ', market town';
  return `, market town exporting ${GOOD_NAMES[top].toLowerCase()}`;
}

export interface SettlementSummary {
  readonly id: number;
  readonly name: string;
  readonly status: 'expedition' | 'established';
  readonly capital: boolean;
  readonly foundedTick: number;
  readonly centre: TilePoint;
  /** The hall's door (camera target), or the site for an expedition. */
  readonly focus: TilePoint;
  readonly population: number;
  readonly stockpile: Readonly<Record<Good, number>>;
  readonly stability: number | null;
  readonly happiness: number | null;
  readonly health: number | null;
  readonly foodDays: number | null;
  readonly employment: number | null;
  readonly buildings: number;
  readonly houses: number;
  /** Goods made yesterday. */
  readonly output: Readonly<Record<Good, number>>;
  readonly specialisation: string;
  /** Policies set locally rather than inherited. */
  readonly overrides: number;
  /** For an expedition: settlers, progress on the hall (0..1) and whether they have arrived. */
  readonly expedition: ColonyView | null;
}

export interface ColonyView {
  readonly settlementId: number;
  readonly name: string;
  readonly fromName: string;
  readonly site: TilePoint;
  readonly departedTick: number;
  readonly colonists: number;
  readonly alive: number;
  readonly arrived: number;
  readonly hallProgress: number;
  readonly food: number;
}

export function describeColony(state: SimulationState, colony: Colony): ColonyView {
  const s = state.settlements.find((x) => x.id === colony.settlementId);
  const people = state.citizens.filter((c) => c.settlementId === colony.settlementId);
  return {
    settlementId: colony.settlementId,
    name: s?.name ?? '',
    fromName: state.settlements.find((x) => x.id === colony.fromSettlementId)?.name ?? '',
    site: colony.site,
    departedTick: colony.departedTick,
    colonists: colony.colonists,
    alive: people.length,
    arrived: people.filter((c) => c.action.phase === 'working').length,
    hallProgress: Math.min(1, colony.hallWork / EXPANSION.HALL_WORK),
    food: Math.floor(s?.stockpile.food ?? 0),
  };
}

export function summariseSettlement(state: SimulationState, s: Settlement): SettlementSummary {
  const m = s.metrics.latest;
  const established = s.status === 'established';
  const colony = state.expansion.colonies.find((c) => c.settlementId === s.id);
  const produced = s.ledger.yesterday?.produced;
  const output = emptyStockpile();
  if (produced) for (const g of ALL_GOODS) output[g] = Math.round(produced[g]);
  const stockpile = emptyStockpile();
  for (const g of ALL_GOODS) stockpile[g] = Math.floor(s.stockpile[g]);
  const own = state.buildings.filter((b) => b.settlementId === s.id && b.stage === 'operating');
  return {
    id: s.id,
    name: s.name,
    status: s.status,
    capital: s === state.settlements[0],
    foundedTick: s.foundedTick,
    centre: s.center,
    focus: hallOf(state, s) ?? colony?.site ?? s.center,
    population: state.citizens.filter((c) => c.settlementId === s.id).length,
    stockpile,
    stability: established && m ? Math.round(m.stability) : null,
    happiness: established && m ? Math.round(m.happiness * 100) : null,
    health: established && m ? Math.round(m.publicHealth * 100) : null,
    foodDays: established && m ? Math.round(m.foodDays * 10) / 10 : null,
    employment: established && m ? Math.round(m.employment * 100) : null,
    buildings: own.length,
    houses: own.filter((b) => b.type === BuildingType.House).length,
    output,
    specialisation: specialisation(state, s),
    overrides: Object.keys(s.policyOverrides).length,
    expedition: colony ? describeColony(state, colony) : null,
  };
}
