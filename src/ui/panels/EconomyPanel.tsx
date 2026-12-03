import { BUILDING_DEFS, WORKFORCE_BUCKET_LABELS } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { Icon } from '../icons';
import { BUCKET_COLOURS, BUCKET_ORDER, WorkforceBar } from './GovernmentPanel';
import { Meter } from './SettlementPanel';

/** Labour, production and the (locked) money economy. */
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
      <section className="section">
        <h3 className="section__title">Labour</h3>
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
      </section>

      <section className="section">
        <h3 className="section__title">Production</h3>
        {producers.length === 0 ? (
          <p className="dim">No farms, camps or workshops yet — the planner builds them as needs arise.</p>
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
      </section>

      <section className="section section--locked">
        <h3 className="section__title">
          <Icon name="lock" /> Trade and treasury
        </h3>
        <p className="dim">
          Gold, markets, prices and trade between settlements arrive with coinage in the Age of Villages, together with the Commerce
          policy. Until then every settlement makes what it needs.
        </p>
      </section>
    </div>
  );
}
