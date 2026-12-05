import { InfoSection } from '../components/InfoSection';
import { Fragment } from 'react';
import { BUILDING_DEFS, FOOTPATHS, PATH_LEVEL_NAMES, TRADE, WORKFORCE_BUCKET_LABELS, type TradeGoodStatus } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { BUCKET_COLOURS, BUCKET_ORDER, WorkforceBar } from './GovernmentPanel';
import { Meter } from './SettlementPanel';

const ROAD_SPEED = FOOTPATHS.COST_FACTOR;

/** Labour, production, treasury, markets, trade routes and roads. */
export function EconomyPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const gov = session.simulation.getGovernanceReport(viewedSettlement());
  const dev = session.simulation.getDevelopmentReport(viewedSettlement());
  const m = session.simulation.getSettlementReport(viewedSettlement()).metrics;
  const total = gov.stats.population;
  const producers = dev.buildings.filter((b) => {
    const p = BUILDING_DEFS[b.type].production;
    return p !== null;
  });

  return (
    <div className="economy">
      <InfoSection title="Labour" details={<>
        <WorkforceBar label="Now" workforce={gov.workforce.current} total={total} />
        <WorkforceBar label="Projected" workforce={gov.workforce.projected} total={total} />
        <div className="workforce-legend">
          {BUCKET_ORDER.filter((b) => gov.workforce.current[b] + gov.workforce.projected[b] > 0).map((b) => (
            <span key={b}>
              <i style={{ background: BUCKET_COLOURS[b] }} /> {WORKFORCE_BUCKET_LABELS[b]}
            </span>
          ))}
        </div>
        <p className="dim small">Nobody is assigned: each citizen weighs the council's priorities, the settlement's needs and their own.</p>
        {m && (
          <div className="needs">
            <Meter label="Employment" value={m.employment} explain="Productive share of working-age time yesterday (personal needs excluded)." />
            <Meter label="Tools" value={dev.toolCoverage} explain="Tools per person. Full coverage speeds every job by 25%." />
          </div>
        )}
        {m && (
          <dl className="gov-stats">
            <dt>Productivity</dt>
            <dd>{m.productivity} goods per worker per day</dd>
          </dl>
        )}
      </>}>
        <h3 className="section__title">Labour</h3>
        <p className="small">{m ? Math.round(m.employment * 100) + "% working time" : "First report at dawn"}</p>
      </InfoSection>

      <InfoSection title="Production" details={<>
        {producers.length === 0 ? (
          <p className="dim">No farms, camps or workshops yet — order them from the build catalog (B).</p>
        ) : (
          <ul className="list">
            {producers.map((b) => {
              const p = BUILDING_DEFS[b.type].production;
              const what =
                p?.kind === 'farm'
                  ? 'food, by fertility and season'
                  : p?.kind === 'gather_base'
                    ? `${p.category === 'wood' ? 'timber' : 'stone'} (+25% yields nearby)`
                    : p?.kind === 'craft'
                      ? 'tools from timber and stone'
                      : p?.kind === 'study'
                        ? `knowledge (${p.scholars} scholars)`
                        : '';
              return (
                <li key={b.type}>
                  <strong>
                    {b.operating} {b.name.toLowerCase()}
                    {b.operating === 1 ? '' : 's'}
                  </strong>{' '}
                  <span className="dim">
                    — {what}
                    {b.underway > 0 && ` · ${b.underway} being built`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </>}>
        <h3 className="section__title">Production</h3>
        <p className="small">{producers.reduce((n, b) => n + b.operating, 0)} sites in use</p>
      </InfoSection>

      <TradeSection />
      <RoadsSection />
    </div>
  );
}

const STATUS_CLASS: Record<TradeGoodStatus, string> = { surplus: 'econ--surplus', shortage: 'econ--shortage', balanced: '' };

function signed(v: number): string {
  const n = Math.round(v * 10) / 10;
  return n > 0 ? `+${n}` : `${n}`;
}

/** Treasury, the day's books, local markets and the goods moving between settlements. */
function TradeSection() {
  const session = useGameSession();
  const t = session.simulation.getTradeReport(viewedSettlement());
  const spec = session.simulation.getSettlements().find((s) => s.id === t.settlementId)?.specialisation ?? '—';
  const y = t.yesterday;
  const showTrade = useGameStore((s) => s.tradeOverlay);
  const toggleTrade = useGameStore((s) => s.toggleTrade);
  return (
    <>
      <InfoSection title="Treasury" details={<>
        <dl className="gov-stats">
          <dt>Treasury</dt>
          <dd>
            <strong>{t.treasury}</strong> gold
          </dd>
          <dt>Tax rate</dt>
          <dd>
            {Math.round(t.taxRate * 100)}% of production <span className="dim">(Taxation policy)</span>
          </dd>
          {y && (
            <>
              <dt>Yesterday</dt>
              <dd>
                taxes {signed(y.taxes)} · exports {signed(y.exportIncome)} · tolls {signed(y.tolls)} · imports {signed(-y.importSpending)} · works{' '}
                {signed(-y.works)} = <strong>{signed(y.net)}</strong>
              </dd>
              <dt>Trade volume</dt>
              <dd>
                {y.imports} units in · {y.exports} units out yesterday
              </dd>
            </>
          )}
          <dt>Specialisation</dt>
          <dd>{spec}</dd>
        </dl>
        <p className="dim small">Coin stays in this settlement's chest; it only travels in a merchant's purse.</p>
      </>}>
        <h3 className="section__title">Treasury</h3>
        <p className="small">{t.treasury} gold</p>
      </InfoSection>

      <InfoSection title="Market" details={<>
        {!t.hasMarket && (
          <p className="dim small">
            No market yet. One is built once the settlement has {TRADE.MARKET_MIN_POP} people and a neighbour to trade with; until then
            it lives on what it makes.
          </p>
        )}
        {t.shortages.length > 0 && <p className="econ--shortage small">Short of: {t.shortages.join(', ')}</p>}
        <div className="table-wrap">
          <table className="table econ-table">
            <thead>
              <tr>
                <th>Good</th>
                <th title="In store / wanted">Stock</th>
                <th title="Gold per unit here">Price</th>
                <th title="Made per day (smoothed)">Made</th>
                <th title="Used per day (smoothed)">Used</th>
                <th title="Imported per day">In</th>
                <th title="Exported per day">Out</th>
              </tr>
            </thead>
            <tbody>
              {t.goods.map((g) => (
                <tr key={g.good} className={STATUS_CLASS[g.status]} title={g.importShare > 0 ? `${Math.round(g.importShare * 100)}% of use is imported` : g.status}>
                  <td>{g.name}</td>
                  <td>
                    {g.stock}
                    <span className="dim">/{g.target}</span>
                  </td>
                  <td>{g.price.toFixed(2)}</td>
                  <td>{g.production.toFixed(1)}</td>
                  <td>{g.consumption.toFixed(1)}</td>
                  <td>{g.imports > 0.05 ? g.imports.toFixed(1) : '—'}</td>
                  <td>{g.exports > 0.05 ? g.exports.toFixed(1) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="dim small">Prices rise as stock falls below what the settlement wants. Merchants buy where goods are cheap and sell where they are dear.</p>
      </>}>
        <h3 className="section__title">Market</h3>
        <p className="small">{t.hasMarket ? 'Market open' : 'No market'}</p>
      </InfoSection>

      <InfoSection title="Trade routes" details={<>
        <p className="small">
          Carts {t.carts - t.cartsOut}/{t.carts} at home · up to {t.merchantLimit} merchant{t.merchantLimit === 1 ? '' : 's'} on the road
        </p>
        {t.routes.length === 0 ? (
          <p className="dim">No trade routes. A route opens when two settlements both have a market and a way between them.</p>
        ) : (
          <ul className="list">
            {t.routes.map((r) => (
              <li key={r.id}>
                <strong>{r.otherName}</strong>{' '}
                <span className={r.open ? 'dim' : 'econ--shortage'}>
                  {r.open ? `${r.tiles} tiles · ${r.travelDays} days by cart` : `closed: ${r.reason ?? 'blocked'}, reopens in ${r.reopensInDays} days`}
                </span>
                <div className="small">
                  Efficiency {Math.round(r.efficiency * 100)}% · {r.fords} ford{r.fords === 1 ? '' : 's'} · {r.bridges} bridge{r.bridges === 1 ? '' : 's'} ·{' '}
                  {r.trips} trips · {Math.round(r.value)} gold traded{r.losses > 0 ? ` · ${r.losses} lost` : ''}
                </div>
                <div className="small dim">
                  Out {r.dailyOut}/day: {r.goodsOut.map((g) => `${g.good} ${g.units}`).join(', ') || '—'} · In {r.dailyIn}/day:{' '}
                  {r.goodsIn.map((g) => `${g.good} ${g.units}`).join(', ') || '—'}
                </div>
                {r.dependencies.length > 0 && (
                  <div className="small econ--depends">
                    Depends on it:{' '}
                    {r.dependencies.map((d) => `${d.settlement} (${Math.round(d.share * 100)}% of its ${d.good})`).join(', ')}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {t.shipments.length > 0 && (
          <>
            <h4 className="section__subtitle">On the road</h4>
            <ul className="list">
              {t.shipments.map((sh) => (
                <li key={sh.id} className="small">
                  <strong>{sh.merchant}</strong> {sh.phase === 'outbound' ? `taking ${sh.goods} to ${sh.to}` : `bringing ${sh.goods} home from ${sh.to}`}{' '}
                  <span className="dim">
                    · purse {sh.purse} · {sh.days} days out{sh.turnedBack ? ` · turned back: ${sh.turnedBack}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="dim small">
          Realm: {t.realm.routes} route{t.realm.routes === 1 ? '' : 's'} · {t.realm.cartsOnRoad} cart{t.realm.cartsOnRoad === 1 ? '' : 's'} on the road ·{' '}
          {t.realm.trips} trips, {t.realm.units} units, {Math.round(t.realm.value)} gold so far
          {t.realm.lost > 0 ? ` · ${t.realm.lost} shipments lost` : ''}
        </p>
      </>}>
        <h3 className="section__title">Trade routes</h3>
        <p className="small">{t.routes.length} routes · {t.shipments.length} shipments</p>
        <button type="button" className="btn btn--small" aria-pressed={showTrade} onClick={toggleTrade}>
          {showTrade ? 'Hide on map' : 'Show on map'}
        </button>
      </InfoSection>
    </>
  );
}

/** Roads and bridges: what the network looks like and what is being built. */
function RoadsSection() {
  const session = useGameSession();
  const rw = session.simulation.getRoadWorks(viewedSettlement());
  const levels = rw.census.levels;
  return (
    <InfoSection title="Roads and bridges" details={<>
      <dl className="gov-stats">
        {([1, 2, 3, 4] as const).map((lv) => (
          <Fragment key={lv}>
            <dt>{PATH_LEVEL_NAMES[lv]}s</dt>
            <dd>
              {levels[lv] ?? 0} tiles <span className="dim">({Math.round((1 - (ROAD_SPEED[lv] ?? 1)) * 100)}% faster)</span>
            </dd>
          </Fragment>
        ))}
        <dt>Bridges</dt>
        <dd>
          {rw.census.bridges} span{rw.census.bridges === 1 ? '' : 's'}
        </dd>
      </dl>
      {rw.projects.length > 0 ? (
        <ul className="list">
          {rw.projects.map((p) => (
            <li key={p.id}>
              <strong>{p.label}</strong> <span className="dim">{Math.round(p.progress * 100)}%</span>
              <div className="small dim">{p.reason}</div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="dim small">No road works underway.</p>
      )}
      {rw.waiting && <p className="small econ--shortage">{rw.waiting}</p>}
      <p className="dim small">
        Footpaths wear in where people walk. Busy ways and trade routes are upgraded to dirt, improved and paved roads, paid from local
        timber, stone and gold, faster under a high Infrastructure policy. Bridges replace fords where they shorten important journeys.
      </p>
    </>}>
      <h3 className="section__title">Roads and bridges</h3>
    </InfoSection>
  );
}
