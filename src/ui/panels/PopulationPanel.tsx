import { InfoSection } from '../components/InfoSection';
import { useState } from 'react';
import type { CitizenSummary } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { HistoryChart } from './SettlementPanel';

const BANDS = [0, 10, 20, 30, 40, 50, 60, 70, 80] as const;

/** Age pyramid: women left, men right, ten-year bands, oldest at the top. */
function Pyramid({ people }: { people: readonly CitizenSummary[] }) {
  const rows = [...BANDS].reverse().map((from) => {
    const inBand = people.filter((p) => p.age >= from && p.age < from + 10);
    return { from, women: inBand.filter((p) => p.sex === 'female').length, men: inBand.filter((p) => p.sex === 'male').length };
  });
  const max = Math.max(1, ...rows.map((r) => Math.max(r.women, r.men)));
  return (
    <div className="pyramid" role="img" aria-label="Age pyramid: women left, men right">
      {rows.map((r) => (
        <div key={r.from} className="pyramid__row">
          <span className="pyramid__bar pyramid__bar--f" style={{ width: `${(r.women / max) * 100}%` }}>
            {r.women > 0 ? r.women : ''}
          </span>
          <span className="pyramid__label">{r.from === 80 ? '80+' : `${r.from}–${r.from + 9}`}</span>
          <span className="pyramid__bar pyramid__bar--m" style={{ width: `${(r.men / max) * 100}%` }}>
            {r.men > 0 ? r.men : ''}
          </span>
        </div>
      ))}
      <div className="pyramid__axis">
        <span>♀ women</span>
        <span>men ♂</span>
      </div>
    </div>
  );
}

type SortKey = 'name' | 'age' | 'health' | 'happiness';

export function PopulationPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const select = useGameStore((s) => s.selectCitizen);
  const [sort, setSort] = useState<SortKey>('name');
  const r = session.simulation.getSettlementReport(viewedSettlement());
  const m = r.metrics;
  const t = r.totals;
  const settlementId = useGameStore((s) => s.snapshot?.settlementId);
  const people = session.simulation.getCitizenList(settlementId);
  const sorted = [...people].sort((a, b) =>
    sort === 'name' ? a.name.localeCompare(b.name) : sort === 'age' ? b.age - a.age : a[sort] - b[sort],
  );

  const observe = (id: number): void => {
    select(id);
    const c = session.simulation.state.citizens.find((x) => x.id === id);
    if (c) session.camera.focusTile(Math.floor(c.x), Math.floor(c.y));
  };

  return (
    <div className="population">
      {m && (
        <InfoSection title="Population change" details={<>
          <dl className="gov-stats">
            <dt>People</dt>
            <dd>
              {m.population} · {m.children} children · {m.adults} adults · {m.elders} elders
            </dd>
            <dt>Households</dt>
            <dd>{m.households}</dd>
            <dt>Yesterday</dt>
            <dd>
              +{m.births} born · +{m.arrivals} arrived · −{m.deaths} died · −{m.departures} left
            </dd>
            <dt>Growth</dt>
            <dd className={m.growthRate < 0 ? 'is-bad' : ''}>{m.growthRate.toFixed(2)} % per day (10-day average)</dd>
            <dt>Since founding</dt>
            <dd>
              {t.births} born · {t.arrivals} arrived · {t.deaths} died · {t.departures} left
            </dd>
            {t.deaths > 0 && (
              <>
                <dt>Causes of death</dt>
                <dd>
                  {Object.entries(t.deathsByCause)
                    .filter(([, n]) => n > 0)
                    .map(([cause, n]) => `${n} ${cause}`)
                    .join(' · ')}
                </dd>
              </>
            )}
            <dt title="Food, health, happiness, stability and warmth multiply together">Birth conditions</dt>
            <dd>{Math.round(r.birthConditions * 100)}% of the best possible</dd>
            <dt>Newcomers</dt>
            <dd>{r.immigration}</dd>
          </dl>
        </>}>
          <h3 className="section__title">Population change</h3>
          <p className="small">{m.population} people · {m.households} households</p>
        </InfoSection>
      )}

      <InfoSection title="Ages" details={<>
        <Pyramid people={people} />
        <p className="dim small">Lives are compressed: citizens age four years for every year of the calendar.</p>
      </>}>
        <h3 className="section__title">Ages</h3>
      </InfoSection>

      <InfoSection title="Population history" details={<>
        <HistoryChart history={r.history} series={[{ key: 'population', label: 'Population', className: 'history__population' }]} />
      </>}>
        <h3 className="section__title">Population history</h3>
        <p className="small">{r.history.length} days recorded</p>
      </InfoSection>

      <InfoSection title="Citizen directory" details={<>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {(
                  [
                    ['name', 'Name'],
                    ['age', 'Age'],
                    ['health', 'Health'],
                    ['happiness', 'Mood'],
                  ] as const
                ).map(([key, label]) => (
                  <th key={key}>
                    <button type="button" className={`th-sort ${sort === key ? 'is-active' : ''}`} onClick={() => setSort(key)}>
                      {label}
                    </button>
                  </th>
                ))}
                <th>Doing</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p) => (
                <tr key={p.id} onClick={() => observe(p.id)} className="is-clickable" title={`${p.household} household · ${p.occupation}`}>
                  <td>
                    {p.name}
                    {p.sick && <span className="sick-badge"> ill</span>}
                  </td>
                  <td>
                    {p.age} <span className="dim">{p.stage === 'child' ? 'child' : p.stage === 'elder' ? 'elder' : ''}</span>
                  </td>
                  <td className={p.health < 50 ? 'is-bad' : ''}>{p.health}</td>
                  <td className={p.happiness < 45 ? 'is-bad' : ''}>{p.happiness}</td>
                  <td className="dim">{p.activity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}>
        <h3 className="section__title">Citizen directory</h3>
        <p className="small">{people.length} residents · {people.filter((p) => p.sick).length} ill</p>
      </InfoSection>
    </div>
  );
}
