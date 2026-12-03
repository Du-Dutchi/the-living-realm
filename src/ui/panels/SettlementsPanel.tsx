import { useGameSession } from '../../app/GameSession';
import { EXPANSION, tickToCalendar, type SettlementSummary } from '../../engine';
import { useGameStore } from '../../state/gameStore';

const dash = (v: number | null, suffix = ''): string => (v === null ? '—' : `${v}${suffix}`);

function tone(v: number | null, good: number, warn: number): string {
  if (v === null) return '';
  return v >= good ? 'is-good' : v >= warn ? 'is-warn' : 'is-bad';
}

/**
 * The realm's settlements side by side: people, stores, wellbeing, output and
 * what each has come to specialise in. Click one to look at it (the other
 * panels then describe it); plan new settlements from here.
 */
export function SettlementsPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const viewed = useGameStore((s) => s.snapshot?.settlementId);
  const setDesignating = useGameStore((s) => s.setDesignating);
  const designating = useGameStore((s) => s.designating);
  const settlements = session.simulation.getSettlements();
  const colonies = session.simulation.getColonies();
  const expansion = session.simulation.state.expansion;
  const sites = session.simulation.getDiscoveries().filter((d) => d.kind === 'settlement_site');

  return (
    <div className="settlements">
      <section className="section">
        <p className="dim small">
          Realm policies apply to every settlement unless one sets its own (Government panel). Click a settlement to look at it; [ and ] step between them.
        </p>
        <div className="table-wrap">
          <table className="table settlements__table">
            <thead>
              <tr>
                <th>Settlement</th>
                <th title="People">Pop.</th>
                <th title="Stability (0–100)">Stab.</th>
                <th title="Happiness / public health">Mood</th>
                <th title="Days of food in store">Food</th>
              </tr>
            </thead>
            <tbody>
              {settlements.map((s) => (
                <SettlementRow key={s.id} s={s} active={s.id === viewed} onView={() => session.viewSettlement(s.id)} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {colonies.length > 0 && (
        <section className="section">
          <h3 className="section__title">Expeditions under way</h3>
          {colonies.map((c) => (
            <div key={c.settlementId} className="colony">
              <button type="button" className="link" onClick={() => session.camera.focusTile(c.site.x, c.site.y)}>
                {c.name}
              </button>{' '}
              <span className="dim small">from {c.fromName}</span>
              <dl className="gov-stats">
                <dt>Settlers</dt>
                <dd className={c.alive < c.colonists ? 'is-warn' : ''}>
                  {c.alive} of {c.colonists} alive{c.arrived > 0 ? `, ${c.arrived} at the site` : ', on the road'}
                </dd>
                <dt>Food carried</dt>
                <dd className={c.food < c.alive * 3 ? 'is-bad' : ''}>{c.food}</dd>
                <dt>Communal hall</dt>
                <dd>{c.hallProgress > 0 ? `${Math.round(c.hallProgress * 100)}% raised` : 'not begun'}</dd>
              </dl>
            </div>
          ))}
        </section>
      )}

      <section className="section">
        <h3 className="section__title">Found a new settlement</h3>
        <p className="dim small">
          Point out roughly where; the council chooses the exact site, chooses willing settlers and sends them with supplies ({EXPANSION.SUPPLIES.food} food,{' '}
          {EXPANSION.SUPPLIES.wood} timber, {EXPANSION.SUPPLIES.stone} stone). Once their hall stands, the new settlement grows on its own.
        </p>
        <button type="button" className={`btn ${designating ? 'is-active' : ''}`} onClick={() => setDesignating(!designating)} title="Click the map where the settlement should go (N)">
          {designating ? 'Click the map… (Esc to cancel)' : 'Plan a settlement on the map (N)'}
        </button>
        {sites.length > 0 && (
          <ul className="site-list">
            {sites.map((d) => (
              <li key={d.id}>
                <button type="button" className="link" onClick={() => session.camera.focusTile(d.location.x, d.location.y)} title="Show on the map">
                  {d.name}
                </button>{' '}
                <span className="dim small">
                  {d.distance} tiles {d.direction}
                </span>{' '}
                <button type="button" className="btn btn--small" onClick={() => useGameStore.getState().setProposal(d.location)}>
                  Plan here
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="dim small">
          Founded {expansion.founded} · expeditions lost {expansion.lost} · households moved between settlements {expansion.migrations}
        </p>
      </section>
    </div>
  );
}

function SettlementRow({ s, active, onView }: { s: SettlementSummary; active: boolean; onView: () => void }) {
  const founded = tickToCalendar(s.foundedTick);
  return (
    <tr className={`is-clickable ${active ? 'is-selected' : ''}`} onClick={onView} title={`Look at ${s.name}`}>
      <td>
        <strong>{s.name}</strong>
        {s.capital && <span className="badge badge--current">capital</span>}
        <div className="dim small">
          {s.status === 'expedition' ? 'Settlers on the road' : s.specialisation}
          {s.status === 'established' && ` · ${s.buildings} buildings`}
          {s.overrides > 0 && ` · ${s.overrides} local polic${s.overrides === 1 ? 'y' : 'ies'}`}
          {!s.capital && s.status === 'established' && ` · founded year ${founded.year}`}
        </div>
        <div className="dim small" title="Timber and stone in store; yesterday's output of food, timber and firewood, stone and tools">
          Stores {s.stockpile.wood} timber, {s.stockpile.stone} stone · made {s.output.food} food, {s.output.wood + s.output.firewood} wood, {s.output.stone} stone
          {s.output.tools > 0 ? `, ${s.output.tools} tools` : ''}
        </div>
      </td>
      <td>{s.population}</td>
      <td className={tone(s.stability, 70, 45)}>{dash(s.stability)}</td>
      <td>
        <span className={tone(s.happiness, 60, 40)} title="Happiness">
          {dash(s.happiness, '%')}
        </span>
        <div className={`small ${tone(s.health, 70, 45)}`} title="Public health">
          {dash(s.health, '%')}
        </div>
      </td>
      <td className={tone(s.foodDays, 8, 3)} title={`${s.stockpile.food} food in store`}>
        {s.foodDays === null ? s.stockpile.food : `${s.foodDays}d`}
      </td>
    </tr>
  );
}
