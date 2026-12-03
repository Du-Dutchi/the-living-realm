/**
 * Trade state: routes between settlements, shipments on the road and each
 * settlement's market reading (prices, surpluses, shortages). Everything a
 * shipment carries has left one settlement's stores and has not yet reached
 * another's: goods and coin are never in two places at once.
 */
import type { Good, Stockpile } from '../resources';

/** A settlement's market, re-read once a day. */
export interface MarketReading {
  readonly settlementId: number;
  /** Stock the settlement wants of each good (its demand). */
  readonly target: Stockpile;
  /** Gold per unit here today. */
  readonly price: Record<Good, number>;
  /** Units it can spare (above target × keep). */
  readonly surplus: Stockpile;
  /** Units it lacks (below target × SHORTAGE_BELOW, up to the target). */
  readonly shortage: Stockpile;
  /** Units it would buy at a fair price (up to target × BUY_UP_TO). */
  readonly wanted: Stockpile;
  /** Smoothed daily production, consumption and imports (EMA over TRADE.EMA_DAYS). */
  readonly production: Stockpile;
  readonly consumption: Stockpile;
  readonly imports: Stockpile;
  readonly exports: Stockpile;
  /** Whether it has an operating market. */
  hasMarket: boolean;
  /** Day the reading was taken. */
  day: number;
}

export type RouteStatus = 'open' | 'closed';

/** A way between two settlements' markets, surveyed from time to time. */
export interface TradeRoute {
  readonly id: number;
  /** The two ends (a < b). */
  readonly a: number;
  readonly b: number;
  /** Tiles from a's market to b's (empty when no way is known). */
  tiles: number[];
  /** Movement cost along the way (grass = 1 per tile). */
  cost: number;
  /** Unbridged river tiles on the way. */
  fords: number;
  /** Bridged river tiles on the way. */
  bridges: number;
  /** Tiles per unit of movement cost: 1 on open grass, higher on roads, lower through forest and fords. */
  efficiency: number;
  /** Estimated one-way travel for a loaded cart, in days. */
  travelDays: number;
  lastSurveyTick: number;
  /** Closed (flood, no way) until this tick, with the reason. */
  closedUntil: number;
  closedReason: string | null;
  /** Units carried each way since the route opened, by good. */
  readonly carried: { readonly ab: Stockpile; readonly ba: Stockpile };
  /** Smoothed units per day each way (for the overlay and road planning). */
  readonly daily: { ab: number; ba: number };
  /** Units delivered today (folded into `daily` at day end). */
  readonly today: { ab: number; ba: number };
  /** Coin that changed hands on this route. */
  value: number;
  trips: number;
  /** Shipments lost on it (merchant died, cart lost). */
  losses: number;
}

export type ShipmentPhase = 'outbound' | 'returning';

/** A merchant's cart on the road, with everything it carries. */
export interface Shipment {
  readonly id: number;
  /** The merchant's settlement: owns the cart, the purse and what comes home. */
  readonly homeId: number;
  /** Where the cargo is sold. */
  readonly destId: number;
  readonly routeId: number;
  readonly merchantId: number;
  phase: ShipmentPhase;
  /** Goods on the cart. */
  readonly cargo: Stockpile;
  /** Goods on the cart that were bought abroad (on the way home). */
  readonly bought: Stockpile;
  /** Coin in the merchant's purse. */
  purse: number;
  /** Food for the merchant on the road. */
  provisions: number;
  /** Draughts in the waterskin. */
  water: number;
  camping: boolean;
  /** Last tile checked for fords. */
  lastTile: number;
  readonly startedTick: number;
  /** The main good carried out (for labels). */
  readonly good: Good;
  /** Value sold at the destination (for the books). */
  sold: number;
  /** Why the merchant turned back, if they did. */
  turnedBack: string | null;
}

export interface TradeState {
  readonly routes: TradeRoute[];
  readonly shipments: Shipment[];
  readonly markets: Record<number, MarketReading>;
  nextId: number;
  /** Lifetime counters. */
  readonly totals: { trips: number; units: number; value: number; lost: number };
}

export function createTradeState(): TradeState {
  return { routes: [], shipments: [], markets: {}, nextId: 1, totals: { trips: 0, units: 0, value: 0, lost: 0 } };
}
