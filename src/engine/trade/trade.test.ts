import { beforeAll, describe, expect, it } from 'vitest';
import { TIME, TRADE } from '../config/balance';
import { Simulation } from '../core/Simulation';
import { pathCostFactor, roadCensus } from '../infrastructure';
import { ALL_GOODS, type Good } from '../resources';
import type { Settlement } from '../settlements';
import { arriveAtMarket, barred, bestOffer, buyableUnits, completeShipment, dispatch, disruptRoute, priceFor, readMarket, routeOpen } from './index';
import type { MarketReading } from './types';

const DAY = TIME.TICKS_PER_DAY;

describe('market prices', () => {
  it('makes scarce goods dear and plentiful goods cheap', () => {
    const base = TRADE.BASE_PRICE.food;
    expect(priceFor('food', 100, 100)).toBeCloseTo(base);
    expect(priceFor('food', 25, 100)).toBeGreaterThan(base * 2);
    expect(priceFor('food', 400, 100)).toBeLessThan(base * 0.5);
    // Clamped at both ends.
    expect(priceFor('food', 0, 100)).toBeLessThanOrEqual(base * TRADE.PRICE_MAX + 0.01);
    expect(priceFor('food', 100_000, 100)).toBeGreaterThanOrEqual(base * TRADE.PRICE_MIN - 0.01);
  });

  it('buys only while its own price stays above the delivered cost', () => {
    const target = { food: 100, wood: 60, stone: 40, tools: 20, firewood: 30 } as Record<Good, number>;
    const price = {} as Record<Good, number>;
    for (const g of ALL_GOODS) price[g] = priceFor(g, 20, target[g]);
    const m = { target, price } as unknown as MarketReading;
    // Cheap delivery: buy a lot (but never beyond twice the target).
    const cheap = buyableUnits(m, 20, 'food', TRADE.BASE_PRICE.food * 0.5);
    expect(cheap).toBeGreaterThan(50);
    expect(20 + cheap).toBeLessThanOrEqual(target.food * TRADE.MAX_STOCK_OF_TARGET);
    // Dearer than the local price: buy nothing.
    expect(buyableUnits(m, 20, 'food', price.food * 1.1)).toBe(0);
    // More stock already: fewer units wanted at the same cost.
    expect(buyableUnits(m, 80, 'food', TRADE.BASE_PRICE.food * 0.5)).toBeLessThan(cheap);
  });
});

describe('regional trade', () => {
  let sim: Simulation;
  let home: Settlement;
  let away: Settlement;

  const refresh = (): void => {
    const st = sim.state;
    for (const s of st.settlements) st.trade.markets[s.id] = readMarket(st, s, sim.clock.tick, st.trade.markets[s.id]);
  };
  /** Everything of a good in the realm: in stores and on carts. */
  const totalOf = (g: Good): number =>
    sim.state.settlements.reduce((n, s) => n + s.stockpile[g], 0) + sim.state.trade.shipments.reduce((n, sh) => n + sh.cargo[g] + sh.bought[g], 0);
  const coin = (): number => sim.state.settlements.reduce((n, s) => n + s.treasury, 0) + sim.state.trade.shipments.reduce((n, sh) => n + sh.purse, 0);

  beforeAll(() => {
    // Two settlements with markets and a route between them.
    // Markets and coin need the Commercial Age's technologies: start in the Kingdom Age.
    sim = new Simulation({ autoBuild: true, seed: 'highmoor', age: 4, difficulty: 'peaceful' });
    sim.runTicks(80 * DAY);
    // Wait (up to 30 days) for the timber and stone the new settlement needs.
    let r = sim.approveExpansion(212, 156);
    for (let d = 0; d < 30 && r.settlementId === null; d++) {
      sim.runTicks(DAY);
      r = sim.approveExpansion(212, 156);
    }
    expect(r.settlementId).not.toBeNull();
    for (let d = 0; d < 80 && !sim.state.trade.routes.some((x) => x.tiles.length > 0); d++) sim.runTicks(DAY);
    // Let carts already on the road finish so each test starts clean.
    for (let d = 0; d < 15 && sim.state.trade.shipments.length > 0; d++) sim.runTicks(DAY);
    home = sim.state.settlements[0] as Settlement;
    away = sim.state.settlements[1] as Settlement;
  }, 240_000);

  it('opens a route once both settlements have a market', () => {
    const route = sim.state.trade.routes[0];
    expect(route).toBeDefined();
    expect(route?.tiles.length).toBeGreaterThan(10);
    expect(sim.state.trade.markets[home.id]?.hasMarket).toBe(true);
    expect(sim.state.trade.markets[away.id]?.hasMarket).toBe(true);
    expect(route?.travelDays).toBeGreaterThan(0);
  });

  it('carries goods physically: nothing is created or lost by dispatch and sale', () => {
    sim.state.trade.shipments.length = 0;
    home.stockpile.stone = 600;
    away.stockpile.stone = 0;
    // The buyer is well stocked with everything else, so stone is the obvious trade.
    for (const g of ['tools', 'wood', 'food'] as const) away.stockpile[g] = Math.max(away.stockpile[g], 400);
    away.treasury = 500;
    home.carts = Math.max(home.carts, 1);
    refresh();
    const offer = bestOffer(sim.state, home, sim.clock.tick);
    expect(offer).not.toBeNull();
    if (!offer) return;
    expect(offer.good).toBe('stone');
    const stoneBefore = totalOf('stone');
    const coinBefore = coin();
    const sh = dispatch(sim.state, offer, sim.clock.tick, () => {});
    expect(sh).not.toBeNull();
    if (!sh) return;
    // Out of home's stores and onto the cart: the buyer has nothing yet.
    expect(home.stockpile.stone).toBe(600 - offer.amount);
    expect(away.stockpile.stone).toBe(0);
    expect(totalOf('stone')).toBe(stoneBefore);

    // At the market: goods into the buyer's stores, coin into the purse.
    const awayCoin = away.treasury;
    arriveAtMarket(sim.state, sh, sim.clock.tick);
    expect(away.stockpile.stone).toBeGreaterThan(0);
    expect(away.treasury).toBeLessThan(awayCoin);
    expect(sh.purse).toBeGreaterThan(0);
    expect(totalOf('stone')).toBe(stoneBefore);
    expect(coin()).toBeCloseTo(coinBefore, 1);

    // Home again: the purse goes into the treasury.
    const homeCoin = home.treasury;
    const purse = sh.purse;
    completeShipment(sim.state, sh, sim.clock.tick);
    sim.state.trade.shipments.splice(sim.state.trade.shipments.indexOf(sh), 1);
    expect(home.treasury).toBeCloseTo(homeCoin + purse, 1);
    expect(coin()).toBeCloseTo(coinBefore, 1);
  });

  it('prevents circular trade and re-exporting imports', () => {
    const tick = sim.clock.tick;
    // `away` just imported stone: it may not send it back out for a while.
    away.lastImportTick.stone = tick;
    expect(barred(sim.state, away, home, 'stone', tick)).toBe(true);
    expect(barred(sim.state, away, home, 'stone', tick + (TRADE.IMPORT_LOCK_DAYS + 1) * DAY)).toBe(false);
    away.stockpile.stone = 900;
    home.stockpile.stone = 0;
    refresh();
    const offer = bestOffer(sim.state, away, tick);
    expect(offer?.good).not.toBe('stone');
  });

  it('never ships the same good both ways at once', () => {
    sim.state.trade.shipments.length = 0;
    home.stockpile.wood = 500;
    away.stockpile.wood = 0;
    away.treasury = 500;
    home.lastImportTick.wood = -1_000_000;
    away.lastImportTick.wood = -1_000_000;
    refresh();
    const offer = bestOffer(sim.state, home, sim.clock.tick);
    expect(offer).not.toBeNull();
    if (!offer) return;
    const sh = dispatch(sim.state, offer, sim.clock.tick, () => {});
    expect(sh).not.toBeNull();
    // While that cart is out, `away` may not send the same good to `home`.
    expect(barred(sim.state, away, home, offer.good, sim.clock.tick + 20 * DAY)).toBe(true);
    sim.state.trade.shipments.length = 0;
  });

  it('a closed route stops trade and warns the settlements that depend on it', () => {
    const route = sim.state.trade.routes[0];
    if (!route) throw new Error('no route');
    const tick = sim.clock.tick;
    // Make `away` depend on stone carried from `home` (a third of its use is imported).
    const dir = route.a === home.id ? 'ab' : 'ba';
    route.carried[dir].stone += 100;
    const m = sim.state.trade.markets[away.id] as MarketReading;
    sim.state.trade.markets[away.id] = { ...m, imports: { ...m.imports, stone: 3 }, consumption: { ...m.consumption, stone: 4 } };

    expect(disruptRoute(sim.state, route.id, 5, 'A landslide blocks the way', tick)).toBe(true);
    expect(routeOpen(route, tick)).toBe(false);
    const warning = sim.state.chronicle.entries.at(-1);
    expect(warning?.category).toBe('trade');
    expect(warning?.severity).toBe('warning');
    expect(warning?.detail).toMatch(new RegExp(`${away.name} gets \\d+% of its stone`));

    // Nothing moves while it is closed, however good the bargain.
    home.stockpile.stone = 800;
    away.stockpile.stone = 0;
    away.treasury = 500;
    refresh();
    expect(bestOffer(sim.state, home, tick)).toBeNull();
    const carried = route.carried[dir].stone;
    sim.runTicks(4 * DAY);
    expect(route.carried[dir].stone).toBe(carried);
    expect(sim.state.trade.shipments.filter((s) => s.phase === 'outbound')).toHaveLength(0);
    // It reopens on its own.
    sim.runTicks(2 * DAY);
    expect(routeOpen(route, sim.clock.tick)).toBe(true);
  });

  it('builds roads where people and goods travel, and roads are faster', () => {
    const census = roadCensus(sim.state.roads);
    expect(census.levels[1]).toBeGreaterThan(0);
    expect((census.levels[2] ?? 0) + (census.levels[3] ?? 0) + (census.levels[4] ?? 0)).toBeGreaterThan(0);
    const roads = sim.state.roads;
    const factors = [1, 2, 3, 4].map((lv) => {
      const i = roads.level.indexOf(lv);
      return i >= 0 && roads.bridge[i] !== 1 ? pathCostFactor(roads, i) : null;
    });
    const known = factors.filter((f): f is number => f !== null);
    for (let k = 1; k < known.length; k++) expect(known[k]).toBeLessThan(known[k - 1] as number);
  });

  it('collects taxes into each settlement treasury', () => {
    for (const s of sim.state.settlements) expect(s.book.total.taxes).toBeGreaterThan(0);
  });
});
