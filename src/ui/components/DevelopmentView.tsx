import { BUILDING_DEFS, formatCalendar, tickToCalendar } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';

const pct = (v: number): string => `${Math.round(v * 100)}%`;

/**
 * Settlement development: what the council thinks the settlement needs and
 * why (the player orders buildings from the build catalog, B), the
 * projects under way and how far along they are, the buildings in use, and
 * capacities.
 */
export function DevelopmentView() {
  const session = useGameSession();
  // Refresh with every snapshot.
  useGameStore((s) => s.snapshot?.tick);
  const r = session.simulation.getDevelopmentReport(viewedSettlement());

  return (
    <div className="development">
      <div className="gov-section">
        <div className="gov-section__title">
          Needs <span className="dev-dim">(the council's advice, ranked by urgency × policy · order from the build catalog, B)</span>
        </div>
        {r.needs.length === 0 ? (
          <p className="dev-dim dev-empty">No pressing needs. The council reassesses every half day.</p>
        ) : (
          <ul className="dev-needs">
            {r.needs.map((n) => (
              <li key={n.type} className={n.blocked ? 'is-blocked' : ''}>
                <div className="dev-need__head">
                  <strong>{BUILDING_DEFS[n.type].name}</strong>
                  <span className="dev-need__priority" title={`Urgency ${n.urgency} × policy weight`}>
                    {n.priority.toFixed(2)}
                  </span>
                </div>
                <div className="dev-dim">{n.reason}</div>
                {n.blocked && <div className="dev-blocked">{n.blocked}</div>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="gov-section">
        <div className="gov-section__title">
          Projects ({r.projects.filter((p) => p.kind === 'build').length})
        </div>
        {r.projects.length === 0 ? (
          <p className="dev-dim dev-empty">Nothing under construction.</p>
        ) : (
          <ul className="dev-projects">
            {r.projects.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="dev-project__name"
                  onClick={() => session.camera.focusTile(p.location.x, p.location.y)}
                  title="Show on map"
                >
                  {p.kind === 'repair' ? '⚒ ' : ''}
                  {p.name}
                </button>
                <span className="dev-dim"> — {p.stageLabel}</span>
                <div className="dev-progress" aria-label={`${p.name} progress`}>
                  <span style={{ width: pct(p.progress) }} className={p.kind === 'repair' ? 'is-repair' : ''} />
                </div>
                <div className="dev-dim">
                  Materials {p.materials} · Labour {p.work}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="gov-section">
        <div className="gov-section__title">Buildings</div>
        <div className="dev-buildings">
          {r.buildings.map((b) => (
            <span key={b.type} title={b.operating > 0 ? `Worst condition ${Math.round(b.worstCondition)}%` : undefined}>
              {b.name} <strong>{b.operating}</strong>
              {b.underway > 0 && <span className="dev-dim"> +{b.underway}</span>}
            </span>
          ))}
        </div>
      </div>

      <div className="gov-section">
        <div className="gov-section__title">Capacity</div>
        <dl className="gov-stats">
          <dt>Housing</dt>
          <dd className={r.housing.unhoused > 0 ? 'is-warn' : ''}>
            {r.housing.housed} in houses ({r.housing.beds} beds) · {r.housing.unhoused} in the hall
          </dd>
          <dt>Water</dt>
          <dd className={r.water.population > r.water.capacity ? 'is-bad' : ''}>
            supports {r.water.capacity} · population {r.water.population}
          </dd>
          <dt>Storage</dt>
          <dd>
            food {r.capacity.food} · wood {r.capacity.wood} · stone {r.capacity.stone} · tools {r.capacity.tools}
          </dd>
          <dt>Reserved</dt>
          <dd>
            wood {Math.floor(r.reserved.wood)} · stone {Math.floor(r.reserved.stone)}
          </dd>
          <dt>Tools</dt>
          <dd>{pct(r.toolCoverage)} of citizens equipped</dd>
          <dt>Footpaths</dt>
          <dd>{r.footpathTiles} tiles worn into paths</dd>
          <dt>Newcomers</dt>
          <dd>{r.immigration}</dd>
        </dl>
      </div>

      {r.log.length > 0 && (
        <div className="gov-section">
          <div className="gov-section__title">Building log</div>
          <ul className="dev-log">
            {r.log.map((l, i) => (
              <li key={`${l.tick}-${i}`}>
                <span className="dev-dim">{formatCalendar(tickToCalendar(l.tick)).replace('Year ', 'Y')}:</span> {l.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
