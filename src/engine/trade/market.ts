/**
 * Local supply and demand.
 *
 * Each settlement wants a stock of every good (its target: days of food and
 * fuel, timber and stone for planned projects, a tool for every hand). Prices
 * follow how far the stock is from that target:
 *
 *   price = base × (target / stock) ^ ELASTICITY, clamped to [MIN, MAX] × base
 *
 * so a good is dear where it is scarce and cheap where it piles up. Stock
 * well above target (× keep, lower under a high Trade policy) is surplus a
 * merchant may cart away; stock well below it is a shortage worth buying.
 */
import { hazardEffects } from '../hazards/effects';
import { BuildingType, isOperational } from '../buildings';
import { bySeason, dailyFuelNeed } from '../climate';
import { FOOD, FUEL, PRODUCTION, TIME, TRADE, WORK } from '../config/balance';
import type { SimulationState } from '../core/types';
import { availableGood, pendingMaterialNeeds } from '../economy';
import { labourWeight, policyOf } from '../policies';
import { ALL_GOODS, emptyStockpile, type Good, type Stockpile } from '../resources';
import type { Settlement } from '../settlements';
import { dailyFoodNeed } from '../wellbeing/metrics';
import type { MarketReading } from './types';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** Stock the settlement wants of each good. */
export function desiredStock(state: SimulationState, s: Settlement, tick: number): Stockpile {
  let pop = 0;
  for (const c of state.citizens) if (c.settlementId === s.id) pop++;
  const pending = pendingMaterialNeeds(state, s.id);
  const t = emptyStockpile();
  t.food = Math.max(5, dailyFoodNeed(state, s.id) * bySeason(FOOD.TARGET_DAYS, tick));
  const fuel = Math.max(dailyFuelNeed(state, s.id, tick), bySeason(FUEL.PER_HOME_PER_DAY, tick));
  t.firewood = Math.max(5, fuel * bySeason(FUEL.TARGET_DAYS, tick));
  t.wood = WORK.WOOD_TARGET + pending.wood;
  t.stone = WORK.STONE_TARGET + pending.stone;
  t.tools = Math.max(2, pop * PRODUCTION.TOOLS_PER_CITIZEN);
  return t;
}

/** Gold per unit of `good` at a stock level against its target. */
export function priceFor(good: Good, stock: number, target: number): number {
  const base = TRADE.BASE_PRICE[good];
  const ratio = Math.max(0.05, target) / Math.max(0.5, stock);
  return Math.round(base * clamp(ratio ** TRADE.PRICE_ELASTICITY, TRADE.PRICE_MIN, TRADE.PRICE_MAX) * 100) / 100;
}

/** Stock kept back before anything counts as surplus (a high Trade policy sells sooner). */
export function keepFactor(tradeWeight: number): number {
  const w = clamp(tradeWeight, 0.3, 2);
  return 1 + (TRADE.SURPLUS_KEEP - 1) / w;
}

export function hasMarket(state: SimulationState, settlementId: number): boolean {
  return state.buildings.some((b) => b.settlementId === settlementId && b.type === BuildingType.Market && isOperational(b));
}

/** Units of `good` free to sell: in store, not promised to a building site. */
function spare(state: SimulationState, s: Settlement, good: Good): number {
  return good === 'food' || good === 'wood' || good === 'stone' ? Math.min(s.stockpile[good], availableGood(state, s.id, good)) : s.stockpile[good];
}

function ema(prev: number, value: number): number {
  const k = 1 / TRADE.EMA_DAYS;
  return Math.round((prev + (value - prev) * k) * 100) / 100;
}

/** Re-reads a settlement's market: targets, prices, surpluses, shortages and smoothed flows. */
export function readMarket(state: SimulationState, s: Settlement, tick: number, previous?: MarketReading): MarketReading {
  const target = desiredStock(state, s, tick);
  // Trade assistance: the settlement pays for more food and firewood than usual.
  const assist = hazardEffects(state, s.id).importDemand;
  if (assist !== 1) {
    target.food = Math.round(target.food * assist);
    target.firewood = Math.round(target.firewood * assist);
  }
  const keep = keepFactor(labourWeight(policyOf(state, s.id), 'trade'));
  const price = {} as Record<Good, number>;
  const surplus = emptyStockpile();
  const shortage = emptyStockpile();
  const wanted = emptyStockpile();
  for (const g of ALL_GOODS) {
    const stock = s.stockpile[g];
    price[g] = priceFor(g, stock, target[g]);
    surplus[g] = Math.max(0, Math.floor(Math.min(spare(state, s, g), stock - target[g] * keep)));
    shortage[g] = stock < target[g] * TRADE.SHORTAGE_BELOW ? Math.ceil(target[g] - stock) : 0;
    wanted[g] = surplus[g] > 0 ? 0 : Math.max(0, Math.ceil(target[g] * TRADE.BUY_UP_TO - stock));
  }
  const y = s.ledger.yesterday;
  const book = s.book.yesterday;
  const production = emptyStockpile();
  const consumption = emptyStockpile();
  const imports = emptyStockpile();
  const exports = emptyStockpile();
  for (const g of ALL_GOODS) {
    production[g] = ema(previous?.production[g] ?? y?.produced[g] ?? 0, y?.produced[g] ?? 0);
    consumption[g] = ema(previous?.consumption[g] ?? y?.consumed[g] ?? 0, y?.consumed[g] ?? 0);
    imports[g] = ema(previous?.imports[g] ?? 0, book?.imports[g] ?? 0);
    exports[g] = ema(previous?.exports[g] ?? 0, book?.exports[g] ?? 0);
  }
  return {
    settlementId: s.id,
    target,
    price,
    surplus,
    shortage,
    wanted,
    production,
    consumption,
    imports,
    exports,
    hasMarket: hasMarket(state, s.id),
    day: Math.floor(tick / TIME.TICKS_PER_DAY),
  };
}

/**
 * Units a market would buy at a delivered cost of `unitCost` per unit: as
 * many as keep its own price above that cost (prices fall as stock rises),
 * so towns trade until prices differ by no more than the cost of carting.
 */
export function buyableUnits(m: MarketReading, stock: number, good: Good, unitCost: number, toll: number = TRADE.MARKET_TOLL): number {
  const pt = unitCost / (1 - toll);
  if (m.price[good] <= pt) return 0;
  const rel = clamp(pt / TRADE.BASE_PRICE[good], TRADE.PRICE_MIN, TRADE.PRICE_MAX);
  // price = base × (target / stock) ^ e   ⇒   stock = target × (base / price) ^ (1 / e)
  const stockAt = m.target[good] * (1 / rel) ** (1 / TRADE.PRICE_ELASTICITY);
  return Math.max(0, Math.floor(Math.min(stockAt, m.target[good] * TRADE.MAX_STOCK_OF_TARGET) - stock));
}

/** Share of a good's consumption met by imports (0..1). */
export function importShare(m: MarketReading, good: Good): number {
  const used = Math.max(m.consumption[good], m.imports[good]);
  return used <= 0.01 ? 0 : clamp(m.imports[good] / used, 0, 1);
}
