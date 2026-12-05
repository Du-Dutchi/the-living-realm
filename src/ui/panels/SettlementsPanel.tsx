import { InfoSection } from '../components/InfoSection';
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
      <section className="section" aria-label="Settlement list">
        {settlements.map((settlement) => (
          <SettlementRow key={settlement.id} s={settlement} active={settlement.id === viewed} onView={() => session.viewSettlement(settlement.id)} />
        ))}
      </section>

      {colonies.length > 0 && (
        <InfoSection title="Expeditions" details={<>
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
        </>}>
          <h3 className="section__title">Expeditions</h3>
          <p className="small">{colonies.length} under way</p>
        </InfoSection>
      )}

      <InfoSection title="Found a settlement" details={<>
        <p className="dim small">
          Point out roughly where; the council chooses the exact site, chooses willing settlers and sends them with supplies ({EXPANSION.SUPPLIES.food} food,{' '}
          {EXPANSION.SUPPLIES.wood} timber, {EXPANSION.SUPPLIES.stone} stone). Once their hall stands, the new settlement grows on its own.
        </p>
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
      </>}>
        <h3 className="section__title">Found a settlement</h3>
        <button type="button" className="btn" onClick={() => setDesignating(!designating)}>{designating ? 'Click the map…' : 'Plan a settlement'}</button>
      </InfoSection>
    </div>
  );
}

function SettlementRow({ s, active, onView }: { s: SettlementSummary; active: boolean; onView: () => void }) {
  const founded = tickToCalendar(s.foundedTick);
  return (
    <InfoSection title={s.name} details={
      <dl className="gov-stats">
        <dt>Status</dt><dd>{s.status === 'expedition' ? 'Settlers on the road' : s.specialisation}</dd>
        <dt>Founded</dt><dd>Year {founded.year}</dd>
        <dt>Buildings</dt><dd>{s.buildings}</dd>
        <dt>Local policies</dt><dd>{s.overrides}</dd>
        <dt>Happiness</dt><dd>{dash(s.happiness, '%')}</dd>
        <dt>Health</dt><dd>{dash(s.health, '%')}</dd>
        <dt>Stocks</dt><dd>{s.stockpile.wood} timber · {s.stockpile.stone} stone</dd>
        <dt>Output</dt><dd>{s.output.food} food · {s.output.wood + s.output.firewood} wood · {s.output.stone} stone · {s.output.tools} tools</dd>
      </dl>
    }>
      <button type="button" className="link" onClick={onView} aria-current={active ? 'true' : undefined}>{s.name}</button>
      <p className="small">{s.population} people · <span className={tone(s.foodDays, 8, 3)}>{dash(s.foodDays, ' days of food')}</span>
        {s.stability !== null && ` · Stability ${s.stability}`}
      </p>
    </InfoSection>
  );
}
