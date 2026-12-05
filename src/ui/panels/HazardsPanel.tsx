import { InfoSection } from '../components/InfoSection';
import { useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import type { DifficultyId, EmergencyId, HazardCategory, HazardReport } from '../../engine';
import { useGameStore, viewedSettlement } from '../../state/gameStore';

const CATEGORY_NAMES: Readonly<Record<HazardCategory, string>> = {
  environmental: 'Environment',
  population: 'People',
  political: 'Politics',
};

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function riskClass(level: number): string {
  return level >= 0.55 ? 'risk--high' : level >= 0.35 ? 'risk--warn' : '';
}

/**
 * Risks, events under way and emergency measures for the settlement in view.
 * Every risk shows its causes, so the player can deal with them before
 * anything happens; emergency measures are temporary and have a price.
 */
export function HazardsPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const r = session.simulation.getHazardReport(viewedSettlement());
  const [message, setMessage] = useState<string | null>(null);
  const order = (id: EmergencyId): void => {
    const res = session.enactEmergency(r.settlementId, id);
    setMessage(res.ok ? null : res.reason);
  };
  const revoke = (id: EmergencyId): void => {
    session.revokeEmergency(r.settlementId, id);
    setMessage(null);
  };

  return (
    <div className="hazards">
      {session.simulation.state.redOnes.scar && <p className="tech-cost">A Scar is active</p>}
      <section className="section">
        <h3 className="section__title">
          {r.settlementName}: {r.active.length === 0 ? 'no events under way' : `${r.active.length} event${r.active.length === 1 ? '' : 's'} under way`}
        </h3>
        <ul className="list">
          {r.active.map((e) => (
            <li key={e.id} className={`hazard-event ${e.severity >= 0.6 ? 'is-severe' : ''}`}>
              <InfoSection title={e.name} details={<>
              <div>
                <strong>{e.name}</strong> <span className="badge">{CATEGORY_NAMES[e.category]}</span>{' '}
                <span className="dim small">
                  severity {pct(e.severity)} · day {e.daysIn + 1} · {e.kind === 'disaster' ? `about ${e.daysLeft} days left` : 'lasts until its causes are dealt with'}
                </span>
              </div>
              <div className="small">{e.note}</div>
              {e.effects.length > 0 && <div className="small tech-cost">{e.effects.join(' · ')}</div>}
              </>}>
              <strong>{e.name}</strong>
              <div className="hazard-event__remedies">
                {e.remedies.map((m) =>
                  m.active ? (
                    <span key={m.id} className="small tech-gain">
                      {m.name} in force
                    </span>
                  ) : (
                    <button key={m.id} type="button" className="btn btn--small" onClick={() => order(m.id)}>
                      Order {m.name.toLowerCase()}
                    </button>
                  ),
                )}
              </div>
              </InfoSection>
            </li>
          ))}
        </ul>
        {message && <p className="small econ--shortage">{message}</p>}
      </section>

      <EmergencySection r={r} order={order} revoke={revoke} />
      <RiskSection r={r} />

      {r.effects.length > 0 && (
        <section className="section">
          <h3 className="section__title">In effect here now</h3>
          <p className="small">{r.effects.join(' · ')}</p>
        </section>
      )}

      <section className="section">
        <h3 className="section__title">Difficulty</h3>
        <DifficultyPicker r={r} />
      </section>

      <InfoSection title="Event history" details={<>
        {r.history.length === 0 ? (
          <p className="dim small">None yet.</p>
        ) : (
          <ul className="list small">
            {r.history.map((h, k) => (
              <li key={k}>
                Day {h.day}: <strong>{h.name}</strong> in {h.settlement} <span className="dim">({pct(h.severity)}, {h.days} days) · {h.outcome}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="dim small">
          Realm: {r.realm.events} events so far · {r.realm.activeEvents} under way · {r.realm.warnings} risks at warning level
        </p>
      </>}>
        <h3 className="section__title">Event history</h3>
        <p className="small">{r.history.length} recorded</p>
      </InfoSection>
    </div>
  );
}

function EmergencySection({ r, order, revoke }: { r: HazardReport; order: (id: EmergencyId) => void; revoke: (id: EmergencyId) => void }) {
  return (
    <InfoSection title="Emergency measures" details={<>
      <p className="dim small">Temporary orders for this settlement. Each has a daily price and lapses if it cannot be paid.</p>
      <ul className="list">
        {r.emergencies.map((m) => (
          <li key={m.id} className={`emergency ${m.active ? 'is-active' : ''}`}>
            <div className="emergency__head">
              <strong>{m.name}</strong>
              {m.active ? (
                <>
                  <span className="badge badge--current">{m.daysLeft} days left</span>
                  <button type="button" className="btn btn--small btn--quiet" onClick={() => revoke(m.id)}>
                    Revoke
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn--small" disabled={m.blocked !== null} title={m.blocked ?? `Order for ${m.days} days`} onClick={() => order(m.id)}>
                  Order ({m.days} days)
                </button>
              )}
            </div>
            <div className="small tech-gain">{m.gains}</div>
            <div className="small tech-cost">{m.costs}</div>
            {!m.active && m.blocked && <div className="small dim">{m.blocked}</div>}
          </li>
        ))}
      </ul>
    </>}>
      <h3 className="section__title">Emergency measures</h3>
    </InfoSection>
  );
}

function RiskSection({ r }: { r: HazardReport }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? r.risks : r.risks.filter((x) => x.level >= 0.15);
  return (
    <InfoSection title="Risks" details={<>
      <p className="dim small">
        A risk at 35 % or more is a warning. Nothing can strike until a risk has stayed at warning level for the difficulty&apos;s warning period, and
        the higher the risk the likelier it becomes. Remove the causes and the risk falls.
      </p>
      <ul className="risks">
        {shown.map((x) => (
          <li key={x.hazard} className={riskClass(x.level)}>
            <details>
              <summary>
                <span className="risks__name">{x.name}</span>
                <span className="risks__bar">
                  <span className="risks__fill" style={{ width: pct(x.level) }} />
                  <span className="risks__mark" />
                </span>
                <span className="risks__value">{pct(x.level)}</span>
              </summary>
              <div className="small">
                {x.warning &&
                  (x.warningDaysLeft === null || x.warningDaysLeft > 0 ? (
                    <div>Warning: could strike in {x.warningDaysLeft ?? '?'} days if it stays this high{x.inSeason ? '' : ' (and once in season)'}.</div>
                  ) : (
                    <div className="econ--shortage">Could strike any day{x.inSeason ? '' : ' once in season'}.</div>
                  ))}
                <ul className="risks__factors">
                  {x.factors.map(([label, v]) => (
                    <li key={label} className={v < 0 ? 'tech-gain' : ''}>
                      {label} <span className="dim">{v >= 0 ? '+' : '−'}{Math.round(Math.abs(v) * 100)}</span>
                    </li>
                  ))}
                </ul>
                <div className="dim">{x.advice}</div>
                {x.remedies.length > 0 && <div className="dim">Emergency remedies: {x.remedies.map((m) => m.name).join(', ')}</div>}
              </div>
            </details>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn--small btn--quiet" onClick={() => setShowAll((v) => !v)}>
        {showAll ? 'Show only notable risks' : `Show all ${r.risks.length} hazards`}
      </button>
    </>}>
      <h3 className="section__title">Risks</h3>
      <p className="small">{r.realm.warnings} realm warnings</p>
    </InfoSection>
  );
}

function DifficultyPicker({ r }: { r: HazardReport }) {
  const session = useGameSession();
  return (
    <div className="difficulty">
      {r.difficulties.map((d) => (
        <button
          key={d.id}
          type="button"
          className={`btn btn--small ${d.id === r.difficulty.id ? 'is-active' : ''}`}
          title={d.description}
          aria-pressed={d.id === r.difficulty.id}
          onClick={() => session.setDifficulty(d.id as DifficultyId)}
        >
          {d.name}
        </button>
      ))}
      <p className="dim small">{r.difficulty.description}</p>
    </div>
  );
}
