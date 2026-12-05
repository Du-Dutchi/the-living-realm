/**
 * Trade module: the connected regional economy.
 *
 * Every settlement keeps its own stores and its own coin. Once a day each
 * settlement re-reads its market (market.ts): what it wants of every good,
 * what each costs there, what it can spare and what it lacks. A settlement
 * with a market, a free cart and a willing merchant then looks along its
 * trade routes for a settlement that lacks what it can spare and can pay for
 * it, at a price that covers the journey:
 *
 *   margin per unit = price there × (1 − market dues) − price here − haul cost per unit
 *
 * The merchant loads the goods (they leave the stores), drives the cart along
 * the route (citizens/actions.ts, 'trade'), sells at the other market (coin
 * leaves that settlement's treasury for the purse), may buy a return load the
 * home settlement lacks, and drives home where the purse and the return load
 * go into store. Nothing is ever in two places: goods and coin are on the
 * cart or in a store, and a merchant who dies on the road loses both.
 *
 * Exploits ruled out: a settlement never imports a good it is exporting,
 * never re-exports a good it imported in the last IMPORT_LOCK_DAYS, and
 * never sends the same good both ways on a route; shipments in transit count
 * against the buyer's shortage and coin, so it is not over-supplied; a load
 * must clear the cost of the journey; a buyer pays only for what its stores
 * can hold and its coin can cover.
 *
 * Routes are surveyed every few days (roads and bridges shorten them).
 * Spring floods may close a route at an unbridged ford for some days; a
 * settlement that depends on imports along a closed route goes short.
 *
 * Taxes: each day a share of the value of yesterday's production (the
 * Taxation policy) is raised in coin. Markets cost a little upkeep.
 */
import { BuildingType, isOperational } from '../buildings';
import { chronicle } from '../chronicle';
import { EXPANSION, TAX, TIME, TRADE } from '../config/balance';
import { tickToCalendar } from '../core/calendar';
import type { SimServices, SimSystem, SimulationState, TickContext } from '../core/types';
import type { Citizen } from '../citizens/types';
import { settlementCapacity } from '../economy';
import { pathCostFactor } from '../infrastructure';
import { Feature, labourWeight, policyOf, policyRate, PolicyId } from '../policies';
import { featureUnlocked, modifiers } from '../progress';
import { hazardEffects } from '../hazards/effects';
import { ALL_GOODS, emptyStockpile, GOOD_NAMES, type Good } from '../resources';
import { takeGoods, type Settlement } from '../settlements';
import { stageOf } from '../wellbeing/metrics';
import { Terrain } from '../world/terrain';
import type { TilePoint } from '../world/WorldMap';
import { buyableUnits, hasMarket, importShare, readMarket } from './market';
import type { Shipment, TradeRoute } from './types';

export * from './types';
export { buyableUnits, desiredStock, hasMarket, importShare, keepFactor, priceFor, readMarket } from './market';

const r2 = (v: number): number => Math.round(v * 100) / 100;
const DAY = TIME.TICKS_PER_DAY;

// ── Helpers ──────────────────────────────────────────────────────────────

/** Where carts load and unload: the market's door, else the hall's. */
export function marketDoor(state: SimulationState, settlementId: number): TilePoint | null {
  const market = state.buildings.find((b) => b.settlementId === settlementId && b.type === BuildingType.Market && isOperational(b) && b.access);
  if (market?.access) return market.access;
  const s = state.settlements.find((x) => x.id === settlementId);
  return state.buildings.find((b) => b.id === s?.storageBuildingId)?.access ?? null;
}

export function routeBetween(state: SimulationState, a: number, b: number): TradeRoute | undefined {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return state.trade.routes.find((r) => r.a === lo && r.b === hi);
}

export function routeOpen(route: TradeRoute, tick: number): boolean {
  return route.tiles.length > 0 && route.closedUntil <= tick;
}

export function shipmentOf(state: SimulationState, id: number | null): Shipment | undefined {
  return id === null ? undefined : state.trade.shipments.find((s) => s.id === id);
}

function settlement(state: SimulationState, id: number): Settlement | undefined {
  return state.settlements.find((s) => s.id === id);
}

function cargoUnits(sh: Shipment): number {
  let n = 0;
  for (const g of ALL_GOODS) n += sh.cargo[g] + sh.bought[g];
  return n;
}

/** Units of a good on carts heading for a settlement (not yet delivered). */
function inTransitTo(state: SimulationState, settlementId: number, good: Good): number {
  let n = 0;
  for (const sh of state.trade.shipments) {
    if (sh.phase === 'outbound' && sh.destId === settlementId) n += sh.cargo[good];
    if (sh.phase === 'returning' && sh.homeId === settlementId) n += sh.bought[good];
  }
  return n;
}

/** Coin a settlement has already promised to carts on their way to it. */
function committedCoin(state: SimulationState, settlementId: number): number {
  const m = state.trade.markets[settlementId];
  if (!m) return 0;
  let n = 0;
  for (const sh of state.trade.shipments) {
    if (sh.phase !== 'outbound' || sh.destId !== settlementId) continue;
    for (const g of ALL_GOODS) n += sh.cargo[g] * m.price[g];
  }
  return n;
}

function routeDirection(route: TradeRoute, fromId: number): 'ab' | 'ba' {
  return route.a === fromId ? 'ab' : 'ba';
}

/** Market dues on a sale (TRADE.MARKET_TOLL, lowered by Free Markets). */
export function marketToll(state: SimulationState): number {
  return TRADE.MARKET_TOLL * Math.max(0, 1 + modifiers(state).tradeToll);
}

function haulCost(route: TradeRoute): number {
  return 2 * route.travelDays * TRADE.DAILY_HAUL_COST;
}

/** Merchants a settlement sends out at most (by size and the Trade policy). */
export function merchantLimit(state: SimulationState, s: Settlement): number {
  const w = labourWeight(policyOf(state, s.id), 'trade');
  if (w <= 0.05) return 0;
  let pop = 0;
  for (const c of state.citizens) if (c.settlementId === s.id) pop++;
  return Math.max(1, Math.floor((pop / TRADE.CITIZENS_PER_MERCHANT) * Math.min(2, w) * Math.max(0.2, 1 + modifiers(state).merchants)));
}

export function merchantsOut(state: SimulationState, settlementId: number): number {
  return state.trade.shipments.filter((sh) => sh.homeId === settlementId).length;
}

/**
 * 0..1: how strongly other markets would buy `good` from this settlement now
 * (they want it, and the price there covers the journey with a margin). The
 * citizen AI adds this to the demand for producing the good, so settlements
 * work for export and come to specialise in what they make cheaply.
 */
export function exportPull(state: SimulationState, settlementId: number, good: Good, tick: number): number {
  const here = state.trade.markets[settlementId];
  if (!here?.hasMarket) return 0;
  if (tick - (settlement(state, settlementId)?.lastImportTick[good] ?? -Infinity) < TRADE.IMPORT_LOCK_DAYS * DAY) return 0;
  let best = 0;
  for (const r of state.trade.routes) {
    if ((r.a !== settlementId && r.b !== settlementId) || !routeOpen(r, tick)) continue;
    const otherId = r.a === settlementId ? r.b : r.a;
    const m = state.trade.markets[otherId];
    if (!m?.hasMarket) continue;
    const unitCost = here.price[good] + haulCost(r) / TRADE.CART_CAPACITY + TRADE.MIN_UNIT_MARGIN;
    const other = settlement(state, otherId);
    if (!other || buyableUnits(m, other.stockpile[good] + inTransitTo(state, otherId, good), good, unitCost, marketToll(state)) < TRADE.MIN_LOAD) continue;
    const margin = m.price[good] * (1 - marketToll(state)) - here.price[good] - haulCost(r) / TRADE.CART_CAPACITY;
    best = Math.max(best, Math.min(1, margin / Math.max(0.1, here.price[good])));
  }
  return best;
}

// ── Routes ───────────────────────────────────────────────────────────────

/** Measures a route along its cheapest way now (roads and bridges count). */
export function surveyRoute(state: SimulationState, services: SimServices, route: TradeRoute, tick: number): void {
  const { world } = state;
  route.lastSurveyTick = tick;
  const from = marketDoor(state, route.a);
  const to = marketDoor(state, route.b);
  const path = from && to ? services.paths.findNow(from.y * world.width + from.x, to.y * world.width + to.x) : null;
  if (!path || path.length === 0 || path.length > TRADE.MAX_ROUTE_TILES) {
    route.tiles = [];
    route.cost = 0;
    route.fords = 0;
    route.bridges = 0;
    route.efficiency = 0;
    route.travelDays = 0;
    route.closedReason = path && path.length > TRADE.MAX_ROUTE_TILES ? 'Too far for carts' : 'No passable way';
    return;
  }
  let cost = 0;
  let fords = 0;
  let bridges = 0;
  for (const i of path) {
    const base = world.moveCost[i] as number;
    cost += (Number.isFinite(base) ? base : 1) * pathCostFactor(state.roads, i);
    if (world.terrain[i] === Terrain.River) {
      if (state.roads.bridge[i] === 1) bridges++;
      else fords++;
    }
  }
  route.tiles = path.slice();
  route.cost = r2(cost);
  route.fords = fords;
  route.bridges = bridges;
  route.efficiency = r2(path.length / Math.max(1, cost));
  // A loaded cart covers CART_SPEED × walking speed, moving about two thirds of the day.
  const tilesPerDay = EXPANSION.AVERAGE_SPEED * TRADE.CART_SPEED * (DAY / TIME.TICKS_PER_SECOND) * 0.65;
  route.travelDays = r2(cost / tilesPerDay);
  if (route.closedReason === 'No passable way' || route.closedReason === 'Too far for carts') route.closedReason = null;
}

/** Routes between every pair of established settlements; surveyed every few days. */
function maintainRoutes(state: SimulationState, services: SimServices, tick: number): void {
  const trade = state.trade;
  const est = state.settlements.filter((s) => s.status === 'established');
  for (let i = 0; i < est.length; i++) {
    for (let j = i + 1; j < est.length; j++) {
      const a = est[i] as Settlement;
      const b = est[j] as Settlement;
      if (!hasMarket(state, a.id) || !hasMarket(state, b.id)) continue;
      if (routeBetween(state, a.id, b.id)) continue;
      const route: TradeRoute = {
        id: trade.nextId++,
        a: Math.min(a.id, b.id),
        b: Math.max(a.id, b.id),
        tiles: [],
        cost: 0,
        fords: 0,
        bridges: 0,
        efficiency: 0,
        travelDays: 0,
        lastSurveyTick: -1,
        closedUntil: 0,
        closedReason: null,
        carried: { ab: emptyStockpile(), ba: emptyStockpile() },
        daily: { ab: 0, ba: 0 },
        today: { ab: 0, ba: 0 },
        value: 0,
        trips: 0,
        losses: 0,
      };
      trade.routes.push(route);
      surveyRoute(state, services, route, tick);
      if (route.tiles.length > 0) {
        chronicle(state, tick, {
          category: 'trade',
          severity: 'info',
          title: `A trade route opens between ${a.name} and ${b.name}`,
          detail: `${route.tiles.length} tiles, about ${Math.max(1, Math.round(route.travelDays))} days by cart${route.fords > 0 ? `, fording ${route.fords === 1 ? 'a river' : `rivers at ${route.fords} tiles`}` : ''}.`,
          location: a.center,
        });
      }
    }
  }
  const alive = new Set(est.map((s) => s.id));
  for (let k = trade.routes.length - 1; k >= 0; k--) {
    const r = trade.routes[k] as TradeRoute;
    if (!alive.has(r.a) || !alive.has(r.b)) {
      trade.routes.splice(k, 1);
      continue;
    }
    if (tick - r.lastSurveyTick >= TRADE.SURVEY_DAYS * DAY) surveyRoute(state, services, r, tick);
  }
}

/** Settlements (and goods) that rely on imports carried along a route. */
export function routeDependents(state: SimulationState, route: TradeRoute): Array<{ settlementId: number; good: Good; share: number }> {
  const out: Array<{ settlementId: number; good: Good; share: number }> = [];
  for (const [end, dir] of [
    [route.b, 'ab'],
    [route.a, 'ba'],
  ] as const) {
    const m = state.trade.markets[end];
    if (!m) continue;
    for (const g of ALL_GOODS) {
      if (route.carried[dir][g] <= 0) continue;
      const share = importShare(m, g);
      if (share >= TRADE.DEPENDENCY_SHARE) out.push({ settlementId: end, good: g, share: r2(share) });
    }
  }
  return out;
}

/** Closes a route for `days` (a flood, a washed-out ford). Dependent settlements are warned in the chronicle. */
export function disruptRoute(state: SimulationState, routeId: number, days: number, reason: string, tick: number): boolean {
  const route = state.trade.routes.find((r) => r.id === routeId);
  if (!route) return false;
  route.closedUntil = Math.max(route.closedUntil, tick + Math.round(days * DAY));
  route.closedReason = reason;
  const a = settlement(state, route.a);
  const b = settlement(state, route.b);
  const deps = routeDependents(state, route).map((d) => {
    const other = d.settlementId === route.a ? b : a;
    return `${settlement(state, d.settlementId)?.name ?? '?'} gets ${Math.round(d.share * 100)}% of its ${GOOD_NAMES[d.good].toLowerCase()} from ${other?.name ?? '?'}`;
  });
  chronicle(state, tick, {
    category: 'trade',
    severity: deps.length > 0 ? 'warning' : 'info',
    title: `The road between ${a?.name ?? '?'} and ${b?.name ?? '?'} is closed`,
    detail: `${reason}; carts cannot pass for about ${Math.round(days)} days.${deps.length > 0 ? ` ${deps.join('; ')}: shortages are likely.` : ''}`,
    location: a?.center ?? null,
  });
  return true;
}

/** Spring floods at unbridged fords. */
function floods(ctx: TickContext): void {
  const { state, rng, tick } = ctx;
  if (tickToCalendar(tick).season !== 'Spring') return;
  for (const r of state.trade.routes) {
    if (r.fords === 0 || !routeOpen(r, tick)) continue;
    const crossings = Math.max(1, Math.ceil(r.fords / 2));
    if (rng.next() >= TRADE.FLOOD_CHANCE_PER_FORD * crossings) continue;
    const [lo, hi] = TRADE.FLOOD_DAYS;
    disruptRoute(state, r.id, rng.int(lo, hi + 1), 'Spring floods have made the ford impassable', tick);
  }
}

// ── Taxes and upkeep ─────────────────────────────────────────────────────

/** Tax rate (0..MAX_RATE) in force at a settlement. */
export function taxRate(state: SimulationState, settlementId: number): number {
  if (!featureUnlocked(state, Feature.Taxation)) return 0;
  return policyRate(policyOf(state, settlementId), PolicyId.Taxation) * TAX.MAX_RATE;
}

function collectTaxes(state: SimulationState, s: Settlement): void {
  const y = s.ledger.yesterday;
  if (!y) return;
  let value = 0;
  for (const g of ALL_GOODS) value += y.produced[g] * TRADE.BASE_PRICE[g];
  const tax = r2(value * TAX.MONETISED_SHARE * taxRate(state, s.id) * hazardEffects(state, s.id).taxIncome);
  s.treasury = r2(s.treasury + tax);
  s.book.total.taxes = r2(s.book.total.taxes + tax);
  const markets = state.buildings.filter((b) => b.settlementId === s.id && b.type === BuildingType.Market && isOperational(b)).length;
  const upkeep = Math.min(s.treasury, markets * TRADE.MARKET_UPKEEP);
  s.treasury = r2(s.treasury - upkeep);
  s.book.total.works = r2(s.book.total.works + upkeep);
}

/** Builds carts at the market from local timber, up to what the merchants need. */
function buildCarts(state: SimulationState, s: Settlement): void {
  const markets = state.buildings.filter((b) => b.settlementId === s.id && b.type === BuildingType.Market && isOperational(b)).length;
  if (markets === 0) return;
  const w = labourWeight(policyOf(state, s.id), 'trade');
  const wanted = Math.min(merchantLimit(state, s), Math.round(markets * TRADE.CARTS_PER_MARKET * Math.min(1.5, Math.max(0.5, w))));
  const m = state.trade.markets[s.id];
  const spareWood = m ? s.stockpile.wood - m.target.wood * 0.5 : 0;
  if (s.carts < wanted && spareWood >= TRADE.CART_WOOD) {
    s.stockpile.wood -= TRADE.CART_WOOD;
    s.ledger.consumed.wood += TRADE.CART_WOOD;
    s.carts++;
  }
}

// ── Dispatch ─────────────────────────────────────────────────────────────

/** Is the good barred from leaving `from` for `to` (circular or two-way trade)? */
export function barred(state: SimulationState, from: Settlement, to: Settlement, good: Good, tick: number): boolean {
  if (tick - from.lastImportTick[good] < TRADE.IMPORT_LOCK_DAYS * DAY) return true; // no re-exporting imports
  for (const sh of state.trade.shipments) {
    // Never the same good both ways between two places, nor two carts with it to one buyer from one seller.
    if (sh.homeId === to.id && sh.destId === from.id && sh.cargo[good] > 0) return true;
    if (sh.homeId === from.id && sh.destId === to.id && sh.good === good && sh.phase === 'outbound') return true;
    if (sh.homeId === to.id && sh.destId === from.id && sh.bought[good] > 0) return true;
  }
  return false;
}

export interface TradeOffer {
  readonly route: TradeRoute;
  readonly from: Settlement;
  readonly to: Settlement;
  readonly good: Good;
  readonly amount: number;
  readonly buyPrice: number;
  readonly sellPrice: number;
  readonly unitMargin: number;
}

/** The best load `from` could send along its routes now, or null. */
export function bestOffer(state: SimulationState, from: Settlement, tick: number): TradeOffer | null {
  const mFrom = state.trade.markets[from.id];
  if (!mFrom?.hasMarket) return null;
  let best: TradeOffer | null = null;
  for (const route of state.trade.routes) {
    if (route.a !== from.id && route.b !== from.id) continue;
    if (!routeOpen(route, tick)) continue;
    const toId = route.a === from.id ? route.b : route.a;
    const to = settlement(state, toId);
    const mTo = state.trade.markets[toId];
    if (!to || to.status !== 'established' || !mTo?.hasMarket) continue;
    const coin = to.treasury - committedCoin(state, toId);
    const cap = settlementCapacity(state, toId);
    for (const g of ALL_GOODS) {
      const spare = Math.min(mFrom.surplus[g], from.stockpile[g]);
      if (spare < TRADE.MIN_LOAD) continue;
      const sellPrice = mTo.price[g];
      const buyPrice = mFrom.price[g];
      const perUnitHaul = haulCost(route) / TRADE.CART_CAPACITY;
      const lack = buyableUnits(mTo, to.stockpile[g] + inTransitTo(state, toId, g), g, buyPrice + perUnitHaul + TRADE.MIN_UNIT_MARGIN, marketToll(state));
      if (lack < TRADE.MIN_LOAD) continue;
      if (barred(state, from, to, g, tick)) continue;
      const room = Math.max(0, cap[g] - to.stockpile[g] - inTransitTo(state, toId, g));
      const amount = Math.floor(Math.min(spare, lack, TRADE.CART_CAPACITY, room, coin / Math.max(0.01, sellPrice)));
      if (amount < TRADE.MIN_LOAD) continue;
      const unitMargin = sellPrice * (1 - marketToll(state)) - buyPrice - haulCost(route) / amount;
      if (unitMargin < TRADE.MIN_UNIT_MARGIN) continue;
      if (!best || unitMargin * amount > best.unitMargin * best.amount) {
        best = { route, from, to, good: g, amount, buyPrice, sellPrice, unitMargin: r2(unitMargin) };
      }
    }
  }
  return best;
}

/** The fittest free adult of a settlement to drive a cart (merchants first). */
function chooseMerchant(state: SimulationState, settlementId: number): Citizen | null {
  let best: Citizen | null = null;
  let bestScore = -Infinity;
  for (const c of state.citizens) {
    if (c.settlementId !== settlementId || c.journey || c.expedition || c.shipmentId !== null) continue;
    if (state.redOnes.fighters.has(c.id)) continue;
    if (stageOf(c) !== 'adult' || c.sickTicks > 0 || c.health < 60) continue;
    if (c.hunger > 50 || c.thirst > 50 || c.energy < 45) continue;
    const busy = c.action.phase !== 'done' && c.action.kind !== 'idle';
    const score = (c.occupation === 'merchant' ? 3 : 0) + (busy ? 0 : 1) + c.skills.scouting - c.id * 1e-6;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/** Sends a merchant with a load. Returns the shipment, or null if no one could go. */
export function dispatch(state: SimulationState, offer: TradeOffer, tick: number, release: (c: Citizen) => void): Shipment | null {
  const { from, to, route, good } = offer;
  const merchant = chooseMerchant(state, from.id);
  const dest = marketDoor(state, to.id);
  if (!merchant || !dest) return null;
  const loaded = takeGoods(from, good, offer.amount);
  if (loaded <= 0) return null;
  const rations = Math.ceil(2 * route.travelDays * TRADE.RATIONS_PER_DAY) + 1;
  const provisions = takeGoods(from, 'food', Math.min(rations, Math.max(0, from.stockpile.food - 5)));
  from.ledger.consumed.food += provisions; // eaten on the road
  const cargo = emptyStockpile();
  cargo[good] = loaded;
  const sh: Shipment = {
    id: state.trade.nextId++,
    homeId: from.id,
    destId: to.id,
    routeId: route.id,
    merchantId: merchant.id,
    phase: 'outbound',
    cargo,
    bought: emptyStockpile(),
    purse: 0,
    provisions,
    water: EXPANSION.WATER_PER_COLONIST,
    camping: false,
    lastTile: -1,
    startedTick: tick,
    good,
    sold: 0,
    turnedBack: null,
  };
  state.trade.shipments.push(sh);
  release(merchant);
  merchant.shipmentId = sh.id;
  merchant.path = null;
  merchant.action = {
    kind: 'trade',
    phase: 'to_target',
    taskId: null,
    category: 'trade',
    buildingId: null,
    targetX: dest.x,
    targetY: dest.y,
    phaseTicks: 0,
    score: 0,
    startedTick: tick,
    label: `Cart ${loaded} ${GOOD_NAMES[good].toLowerCase()} to ${to.name}`,
  };
  merchant.occupation = 'merchant';
  return sh;
}

// ── On the road ──────────────────────────────────────────────────────────

/**
 * At the buyer's market: sell what its stores and coin allow, pay the dues,
 * and buy a return load the home settlement lacks. Returns the label for the
 * journey home.
 */
export function arriveAtMarket(state: SimulationState, sh: Shipment, tick: number): string {
  const home = settlement(state, sh.homeId);
  const dest = settlement(state, sh.destId);
  const route = state.trade.routes.find((r) => r.id === sh.routeId);
  const mDest = state.trade.markets[sh.destId];
  if (!home || !dest || !mDest) return 'Drive the cart home';
  const dir = route ? routeDirection(route, sh.homeId) : 'ab';
  const cap = settlementCapacity(state, dest.id);
  // Sell.
  for (const g of ALL_GOODS) {
    const have = sh.cargo[g];
    if (have <= 0) continue;
    const price = mDest.price[g];
    const room = Math.max(0, cap[g] - dest.stockpile[g]);
    const sold = Math.floor(Math.min(have, room, dest.treasury / Math.max(0.01, price)));
    if (sold <= 0) continue;
    const pay = r2(sold * price);
    const dues = r2(pay * marketToll(state));
    sh.cargo[g] -= sold;
    dest.stockpile[g] += sold;
    dest.treasury = r2(dest.treasury - pay + dues);
    sh.purse = r2(sh.purse + pay - dues);
    sh.sold = r2(sh.sold + pay);
    dest.book.total.imports[g] += sold;
    dest.book.total.importSpending = r2(dest.book.total.importSpending + pay);
    dest.book.total.tolls = r2(dest.book.total.tolls + dues);
    dest.lastImportTick[g] = tick;
    home.book.total.exports[g] += sold;
    home.book.total.exportIncome = r2(home.book.total.exportIncome + pay - dues);
    if (route) {
      route.carried[dir][g] += sold;
      route.today[dir] += sold;
      route.value = r2(route.value + pay);
    }
    state.trade.totals.units += sold;
    state.trade.totals.value = r2(state.trade.totals.value + pay);
  }
  // Buy a return load.
  const mHome = state.trade.markets[sh.homeId];
  let space = TRADE.CART_CAPACITY - cargoUnits(sh);
  if (mHome && route && routeOpen(route, tick)) {
    const homeCap = settlementCapacity(state, home.id);
    const options = ALL_GOODS.map((g) => {
      const spare = Math.min(mDest.surplus[g], dest.stockpile[g]);
      const lack = buyableUnits(mHome, home.stockpile[g] + inTransitTo(state, home.id, g), g, mDest.price[g] + TRADE.MIN_UNIT_MARGIN, marketToll(state));
      const room = Math.max(0, homeCap[g] - home.stockpile[g]);
      const price = mDest.price[g];
      const amount = Math.floor(Math.min(spare, lack, space, room, sh.purse / Math.max(0.01, price)));
      const unitMargin = mHome.price[g] - price;
      return { g, amount, price, unitMargin };
    })
      .filter((o) => o.amount >= TRADE.MIN_LOAD && o.unitMargin >= TRADE.MIN_UNIT_MARGIN && o.g !== sh.good && !barred(state, dest, home, o.g, tick))
      .sort((x, y) => y.unitMargin * y.amount - x.unitMargin * x.amount);
    const pick = options[0];
    if (pick) {
      const got = takeGoods(dest, pick.g, pick.amount);
      const cost = r2(got * pick.price);
      sh.bought[pick.g] += got;
      sh.purse = r2(sh.purse - cost);
      dest.treasury = r2(dest.treasury + cost);
      dest.book.total.exports[pick.g] += got;
      dest.book.total.exportIncome = r2(dest.book.total.exportIncome + cost);
      home.book.total.importSpending = r2(home.book.total.importSpending + cost);
      route.value = r2(route.value + cost);
      state.trade.totals.value = r2(state.trade.totals.value + cost);
      space -= got;
    }
  }
  sh.phase = 'returning';
  const back = ALL_GOODS.filter((g) => sh.bought[g] > 0);
  return back.length > 0 ? `Cart ${back.map((g) => `${sh.bought[g]} ${GOOD_NAMES[g].toLowerCase()}`).join(', ')} home to ${home.name}` : `Drive the cart home to ${home.name}`;
}

/** Turns an outbound cart around (route closed, no way through, too long on the road). */
export function turnBack(sh: Shipment, reason: string): void {
  sh.phase = 'returning';
  sh.turnedBack = reason;
}

/** Home again: unsold goods, the return load and the purse go into store; the cart is free. */
export function completeShipment(state: SimulationState, sh: Shipment, tick: number): void {
  const home = settlement(state, sh.homeId);
  const route = state.trade.routes.find((r) => r.id === sh.routeId);
  if (home) {
    const cap = settlementCapacity(state, home.id);
    for (const g of ALL_GOODS) {
      const back = sh.cargo[g];
      if (back > 0) home.stockpile[g] += back; // unsold: back into store
      const bought = sh.bought[g];
      if (bought > 0) {
        home.stockpile[g] += Math.min(bought, Math.max(0, cap[g] - home.stockpile[g]));
        home.book.total.imports[g] += bought;
        home.lastImportTick[g] = tick;
        if (route) {
          const dir = routeDirection(route, sh.destId);
          route.carried[dir][g] += bought;
          route.today[dir] += bought;
        }
        state.trade.totals.units += bought;
      }
    }
    home.stockpile.food += Math.floor(sh.provisions); // rations left over
    home.ledger.consumed.food -= Math.floor(sh.provisions);
    home.treasury = r2(home.treasury + sh.purse);
    home.cartTrips++;
    if (home.cartTrips >= TRADE.CART_LIFE_TRIPS) {
      home.cartTrips = 0;
      home.carts = Math.max(0, home.carts - 1); // worn out
    }
  }
  if (route) route.trips++;
  state.trade.totals.trips++;
  removeShipment(state, sh.id);
}

function removeShipment(state: SimulationState, id: number): void {
  const k = state.trade.shipments.findIndex((s) => s.id === id);
  if (k >= 0) state.trade.shipments.splice(k, 1);
}

/** A ford: the cart may lose part of its load to the river. Returns units lost. */
export function fordMishap(state: SimulationState, sh: Shipment, roll: number): number {
  if (roll >= TRADE.FORD_LOSS_CHANCE) return 0;
  let lost = 0;
  for (const g of ALL_GOODS) {
    for (const load of [sh.cargo, sh.bought]) {
      const n = Math.floor(load[g] * TRADE.FORD_LOSS_SHARE);
      load[g] -= n;
      lost += n;
    }
  }
  state.trade.totals.lost += lost;
  return lost;
}

/** Carts whose merchant has died: goods and coin are lost with them. */
function lostShipments(state: SimulationState, tick: number): void {
  for (const sh of [...state.trade.shipments]) {
    const merchant = state.citizens.find((c) => c.id === sh.merchantId);
    if (merchant && merchant.shipmentId === sh.id) continue;
    const home = settlement(state, sh.homeId);
    const route = state.trade.routes.find((r) => r.id === sh.routeId);
    if (route) route.losses++;
    if (home) home.carts = Math.max(0, home.carts - 1);
    state.trade.totals.lost += cargoUnits(sh);
    removeShipment(state, sh.id);
    chronicle(state, tick, {
      category: 'trade',
      severity: 'warning',
      title: `A cart from ${home?.name ?? 'afar'} is lost`,
      detail: `Its merchant did not survive the road; ${cargoUnits(sh)} units of goods and ${Math.round(sh.purse)} gold were lost with the cart.`,
      location: null,
    });
  }
}

/** Folds each day's deliveries into the routes' daily averages. */
function closeRouteDay(state: SimulationState): void {
  const k = 1 / TRADE.EMA_DAYS;
  for (const r of state.trade.routes) {
    r.daily.ab = r2(r.daily.ab + (r.today.ab - r.daily.ab) * k);
    r.daily.ba = r2(r.daily.ba + (r.today.ba - r.daily.ba) * k);
    r.today.ab = 0;
    r.today.ba = 0;
  }
}

// ── System ───────────────────────────────────────────────────────────────

/**
 * Once a day: taxes and upkeep, market readings, routes, floods, carts and
 * new shipments. Merchants on the road are moved by the CitizenActionSystem.
 */
export class TradeSystem implements SimSystem {
  readonly id = 'trade.daily';

  /** `release` frees a citizen from their current work (citizens/actions abandonAction). */
  constructor(private readonly release: (c: Citizen, state: SimulationState) => void) {}

  update(ctx: TickContext): void {
    const { state, tick, services } = ctx;
    if (tick % DAY !== 0 && tick % DAY !== TRADE.TICK_OFFSET) return;
    if (tick % DAY === 0) {
      if (tick > 0) closeRouteDay(state);
      return;
    }
    lostShipments(state, tick);
    const est = state.settlements.filter((s) => s.status === 'established');
    for (const s of est) {
      collectTaxes(state, s);
      state.trade.markets[s.id] = readMarket(state, s, tick, state.trade.markets[s.id]);
    }
    for (const id of Object.keys(state.trade.markets).map(Number)) {
      if (!est.some((s) => s.id === id)) delete state.trade.markets[id];
    }
    maintainRoutes(state, services, tick);
    floods(ctx);
    for (const s of est) buildCarts(state, s);
    // Each settlement sends what it can, best opportunity first.
    for (const s of est) {
      const limit = merchantLimit(state, s);
      while (merchantsOut(state, s.id) < Math.min(limit, s.carts)) {
        const offer = bestOffer(state, s, tick);
        if (!offer) break;
        if (!dispatch(state, offer, tick, (c) => this.release(c, state))) break;
        // Re-read after loading so the next offer sees what left.
        state.trade.markets[s.id] = readMarket(state, s, tick, state.trade.markets[s.id]);
      }
    }
  }
}

// ── Reports ──────────────────────────────────────────────────────────────

export type GoodStatus = 'surplus' | 'shortage' | 'balanced';

export interface GoodEconomy {
  readonly good: Good;
  readonly name: string;
  readonly stock: number;
  readonly target: number;
  readonly price: number;
  /** Smoothed per day. */
  readonly production: number;
  readonly consumption: number;
  readonly imports: number;
  readonly exports: number;
  readonly status: GoodStatus;
  /** Share of consumption met by imports. */
  readonly importShare: number;
}

export interface RouteView {
  readonly id: number;
  readonly otherId: number;
  readonly otherName: string;
  readonly tiles: number;
  readonly travelDays: number;
  /** Tiles per unit of movement cost (1 = open grass). */
  readonly efficiency: number;
  readonly fords: number;
  readonly bridges: number;
  readonly open: boolean;
  readonly reason: string | null;
  readonly reopensInDays: number;
  /** Smoothed units per day out of / into the viewed settlement. */
  readonly dailyOut: number;
  readonly dailyIn: number;
  readonly goodsOut: Array<{ good: Good; units: number }>;
  readonly goodsIn: Array<{ good: Good; units: number }>;
  readonly value: number;
  readonly trips: number;
  readonly losses: number;
  readonly dependencies: Array<{ settlement: string; good: Good; share: number }>;
}

export interface ShipmentView {
  readonly id: number;
  readonly merchant: string;
  readonly from: string;
  readonly to: string;
  readonly phase: 'outbound' | 'returning';
  readonly goods: string;
  readonly purse: number;
  readonly days: number;
  readonly turnedBack: string | null;
}

export interface TradeReport {
  readonly settlementId: number;
  readonly name: string;
  readonly treasury: number;
  readonly taxRate: number;
  readonly hasMarket: boolean;
  readonly carts: number;
  readonly cartsOut: number;
  readonly merchantLimit: number;
  /** Yesterday's books. */
  readonly yesterday: { taxes: number; exportIncome: number; importSpending: number; tolls: number; works: number; net: number; imports: number; exports: number } | null;
  readonly goods: GoodEconomy[];
  readonly shortages: string[];
  readonly routes: RouteView[];
  readonly shipments: ShipmentView[];
  readonly realm: { trips: number; units: number; value: number; lost: number; dailyVolume: number; treasury: number; routes: number; cartsOnRoad: number };
}

export function getTradeReport(state: SimulationState, settlementId: number, tick: number): TradeReport {
  const s = settlement(state, settlementId);
  const m = state.trade.markets[settlementId];
  const name = (id: number): string => settlement(state, id)?.name ?? '?';
  const goods: GoodEconomy[] = ALL_GOODS.map((g) => ({
    good: g,
    name: GOOD_NAMES[g],
    stock: Math.floor(s?.stockpile[g] ?? 0),
    target: Math.round(m?.target[g] ?? 0),
    price: m?.price[g] ?? TRADE.BASE_PRICE[g],
    production: r2(m?.production[g] ?? 0),
    consumption: r2(m?.consumption[g] ?? 0),
    imports: r2(m?.imports[g] ?? 0),
    exports: r2(m?.exports[g] ?? 0),
    status: !m ? 'balanced' : m.shortage[g] > 0 ? 'shortage' : m.surplus[g] > 0 ? 'surplus' : 'balanced',
    importShare: m ? r2(importShare(m, g)) : 0,
  }));
  const y = s?.book.yesterday ?? null;
  const sum = (p: Readonly<Record<Good, number>>): number => ALL_GOODS.reduce((n, g) => n + p[g], 0);
  const routes: RouteView[] = state.trade.routes
    .filter((r) => r.a === settlementId || r.b === settlementId)
    .map((r) => {
      const out = routeDirection(r, settlementId);
      const inn = out === 'ab' ? 'ba' : 'ab';
      const list = (p: Readonly<Record<Good, number>>): Array<{ good: Good; units: number }> =>
        ALL_GOODS.filter((g) => p[g] > 0)
          .map((g) => ({ good: g, units: p[g] }))
          .sort((a, b) => b.units - a.units);
      const otherId = r.a === settlementId ? r.b : r.a;
      return {
        id: r.id,
        otherId,
        otherName: name(otherId),
        tiles: r.tiles.length,
        travelDays: r.travelDays,
        efficiency: r.efficiency,
        fords: r.fords,
        bridges: r.bridges,
        open: routeOpen(r, tick),
        reason: routeOpen(r, tick) ? null : r.closedReason,
        reopensInDays: r.tiles.length > 0 && r.closedUntil > tick ? Math.ceil((r.closedUntil - tick) / DAY) : 0,
        dailyOut: r.daily[out],
        dailyIn: r.daily[inn],
        goodsOut: list(r.carried[out]),
        goodsIn: list(r.carried[inn]),
        value: Math.round(r.value),
        trips: r.trips,
        losses: r.losses,
        dependencies: routeDependents(state, r).map((d) => ({ settlement: name(d.settlementId), good: d.good, share: d.share })),
      };
    });
  const shipments: ShipmentView[] = state.trade.shipments
    .filter((sh) => sh.homeId === settlementId || sh.destId === settlementId)
    .map((sh) => {
      const merchant = state.citizens.find((c) => c.id === sh.merchantId);
      const load = ALL_GOODS.flatMap((g) => {
        const n = sh.cargo[g] + sh.bought[g];
        return n > 0 ? [`${n} ${GOOD_NAMES[g].toLowerCase()}`] : [];
      });
      return {
        id: sh.id,
        merchant: merchant?.name ?? '—',
        from: name(sh.homeId),
        to: name(sh.destId),
        phase: sh.phase,
        goods: load.length > 0 ? load.join(', ') : 'empty',
        purse: Math.round(sh.purse),
        days: r2((tick - sh.startedTick) / DAY),
        turnedBack: sh.turnedBack,
      };
    });
  let dailyVolume = 0;
  for (const r of state.trade.routes) dailyVolume += r.daily.ab + r.daily.ba;
  return {
    settlementId,
    name: s?.name ?? '?',
    treasury: Math.floor(s?.treasury ?? 0),
    taxRate: r2(taxRate(state, settlementId)),
    hasMarket: m?.hasMarket ?? hasMarket(state, settlementId),
    carts: s?.carts ?? 0,
    cartsOut: merchantsOut(state, settlementId),
    merchantLimit: s ? merchantLimit(state, s) : 0,
    yesterday: y
      ? {
          taxes: r2(y.taxes),
          exportIncome: r2(y.exportIncome),
          importSpending: r2(y.importSpending),
          tolls: r2(y.tolls),
          works: r2(y.works),
          net: r2(y.taxes + y.exportIncome + y.tolls - y.importSpending - y.works),
          imports: sum(y.imports),
          exports: sum(y.exports),
        }
      : null,
    goods,
    shortages: goods.filter((g) => g.status === 'shortage').map((g) => g.name),
    routes,
    shipments,
    realm: {
      ...state.trade.totals,
      value: Math.round(state.trade.totals.value),
      dailyVolume: r2(dailyVolume),
      treasury: Math.floor(state.settlements.reduce((n, x) => n + x.treasury, 0)),
      routes: state.trade.routes.filter((r) => r.tiles.length > 0).length,
      cartsOnRoad: state.trade.shipments.length,
    },
  };
}

/** For the trade overlay: every known route with its flows. */
export interface RouteOverlay {
  readonly id: number;
  readonly a: { id: number; name: string };
  readonly b: { id: number; name: string };
  readonly tiles: readonly number[];
  readonly open: boolean;
  /** Why it is closed, if it is. */
  readonly reason: string | null;
  readonly dailyAB: number;
  readonly dailyBA: number;
  /** Main goods each way (most carried first). */
  readonly goodsAB: Good[];
  readonly goodsBA: Good[];
  readonly efficiency: number;
}

export function getRouteOverlay(state: SimulationState, tick: number): RouteOverlay[] {
  const name = (id: number): string => settlement(state, id)?.name ?? '?';
  const top = (p: Readonly<Record<Good, number>>): Good[] =>
    ALL_GOODS.filter((g) => p[g] > 0)
      .sort((x, y) => p[y] - p[x])
      .slice(0, 2);
  return state.trade.routes
    .filter((r) => r.tiles.length > 0)
    .map((r) => ({
      id: r.id,
      a: { id: r.a, name: name(r.a) },
      b: { id: r.b, name: name(r.b) },
      tiles: r.tiles,
      open: routeOpen(r, tick),
      reason: routeOpen(r, tick) ? null : r.closedReason,
      dailyAB: r.daily.ab,
      dailyBA: r.daily.ba,
      goodsAB: top(r.carried.ab),
      goodsBA: top(r.carried.ba),
      efficiency: r.efficiency,
    }));
}

/** Units per day by route touching each tile (road planning weighs trade by it). */
export function tradeFlowByTile(state: SimulationState): Map<number, number> {
  const flow = new Map<number, number>();
  for (const r of state.trade.routes) {
    const v = r.daily.ab + r.daily.ba;
    if (v <= 0) continue;
    for (const i of r.tiles) flow.set(i, (flow.get(i) ?? 0) + v);
  }
  return flow;
}

