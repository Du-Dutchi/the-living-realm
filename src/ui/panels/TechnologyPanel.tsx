import { useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import type { CharterId, ProgressReport } from '../../engine';
import { useGameStore } from '../../state/gameStore';
import { Icon } from '../icons';
import { InfoSection } from '../components/InfoSection';

/**
 * Historical ages, knowledge and research. The player does not pick
 * technologies: scholars choose by the council's priorities (the policy
 * weights of each field), and the player proclaims a new age once the
 * realm has earned it, choosing one of its two charters.
 */
export function TechnologyPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const setTree = useGameStore((s) => s.setTechTree);
  const r = session.simulation.getProgressReport();

  return (
    <div className="technology">
      <InfoSection title={r.age.name} details={<>
        <p className="small">{r.age.description}</p>
        {r.charters.length > 0 && (
          <ul className="list small">
            {r.charters.map((c) => (
              <li key={c.name}>
                <strong>{c.name}</strong> <span className="dim">({c.age})</span>
                <div className="tech-gain">{c.gains}</div>
                <div className="tech-cost">{c.costs}</div>
              </li>
            ))}
          </ul>
        )}
        <p className="dim small">
          Settlements {r.settlements.count} of {r.settlements.max} · best road: {ROAD_NAMES[r.maxRoadLevel] ?? '—'}
        </p>
        <AgesSection r={r} />
      </>}>
        <h3 className="section__title"><Icon name="age" /> Age {r.age.numeral} · {r.age.name}</h3>
        <p className="small">{r.age.focus}</p>
        <button type="button" className="btn" onClick={() => setTree(true)}>
          Technology tree
        </button>
      </InfoSection>

      <ResearchSection r={r} />
      {r.next && <NextAgeSection r={r} />}
    </div>
  );
}

const ROAD_NAMES: Readonly<Record<number, string>> = { 1: 'footpaths', 2: 'dirt roads', 3: 'improved roads', 4: 'paved roads' };

function ResearchSection({ r }: { r: ProgressReport }) {
  const showPolicy = useGameStore((s) => s.showPolicy);
  const top = Math.max(0.01, ...r.fields.map((f) => f.weight));
  const queue = r.techs.filter((t) => t.priority !== null && t.state === 'available').sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
  const upcoming = queue.slice(r.research ? 0 : 1, (r.research ? 0 : 1) + 3);
  return (
    <InfoSection title="Research" details={<>
      <p className="small"><strong>Knowledge</strong> {r.knowledge} gathered · {r.knowledgePerDay}/day</p>
      <p className="dim small">Scholars study at the communal hall and in scriptoria. Work also generates knowledge. Council priorities guide what scholars study.</p>
      <ul className="fields">
        {r.fields.map((f) => (
          <li key={f.id}>
            <span className="fields__name">{f.name}</span>
            <span className="bar bar--thin"><span className="bar__fill" style={{ width: `${(f.weight / top) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
      {upcoming.length > 0 && <p className="small">Likely next: {upcoming.map((t) => t.name).join(', ')}</p>}
    </>}>
      <h3 className="section__title">Research</h3>
      <dl className="gov-stats">
        <dt>Researching</dt>
        <dd>
          {r.research ? (
            <>
              <strong>{r.research.tech.name}</strong>{' '}
              <span className="dim">
                {Math.floor(r.research.points)} / {r.research.cost}
                {r.research.etaDays !== null ? ` · about ${r.research.etaDays} days` : ' · stalled'}
              </span>
              <span className="bar">
                <span className="bar__fill" style={{ width: `${Math.min(100, (r.research.points / r.research.cost) * 100)}%` }} />
              </span>
            </>
          ) : (
            <span className="dim">
              {queue[0]
                ? `Next: ${queue[0].name}`
                : 'All research for this age is complete'}
            </span>
          )}
        </dd>
      </dl>
      <button type="button" className="btn btn--small" onClick={() => showPolicy('research')}>
        Research priority…
      </button>
    </InfoSection>
  );
}

function NextAgeSection({ r }: { r: ProgressReport }) {
  const session = useGameSession();
  const [choosing, setChoosing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const next = r.next;
  if (!next) return null;
  const unmet = next.requirements.filter((q) => !q.met);
  const proclaim = (id: CharterId): void => {
    const res = session.proclaimAge(id);
    setMessage(res.ok ? `The ${res.age.name} is proclaimed.` : res.reason);
    setChoosing(false);
  };
  return (
    <InfoSection title={next.name} details={<>
      <p className="small">{next.focus}</p>
      <ul className="age-reqs">
        {next.requirements.map((q) => (
          <li key={q.label} className={q.met ? 'is-met' : ''}>
            <span className="age-reqs__mark" aria-hidden="true">
              {q.met ? '✓' : '·'}
            </span>
            <span className="age-reqs__label">{q.label}</span>
            <span className="age-reqs__value">{q.progress}</span>
            <span className="bar bar--thin age-reqs__bar">
              <span className="bar__fill" style={{ width: `${Math.min(100, q.target > 0 ? (q.current / q.target) * 100 : 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </>}>
      <h3 className="section__title"><Icon name={r.ready ? 'age' : 'lock'} /> Next: {next.name}</h3>
      {unmet.length > 0 && <p className="small">{unmet.length} left · {unmet[0]?.label} ({unmet[0]?.progress})</p>}
      {!choosing ? (
        <button
          type="button"
          className="btn"
          disabled={!r.ready}
          onClick={() => setChoosing(true)}
          title={r.ready ? 'Choose a charter and proclaim the new age' : 'Every requirement must be met'}
        >
          Proclaim the {next.name}…
        </button>
      ) : (
        <div className="charters">
          <p className="small">Every age asks one decision of the realm. Choose its charter; the other is closed for good.</p>
          {next.charters.map((c) => (
            <div key={c.id} className="charter">
              <strong>{c.name}</strong>
              <div className="dim small">{c.description}</div>
              <div className="tech-gain small">{c.gains}</div>
              <div className="tech-cost small">{c.costs}</div>
              <button type="button" className="btn btn--small" onClick={() => proclaim(c.id)}>
                Proclaim with {c.name}
              </button>
            </div>
          ))}
          <button type="button" className="btn btn--small btn--quiet" onClick={() => setChoosing(false)}>
            Not yet
          </button>
        </div>
      )}
      {message && <p className="small">{message}</p>}
    </InfoSection>
  );
}

function AgesSection({ r }: { r: ProgressReport }) {
  return (
    <section className="section">
      <h3 className="section__title">The five ages</h3>
      <ol className="ages">
        {r.ages.map((a) => (
          <li key={a.id} className={`ages__item ages__item--${a.status}`}>
            <div>
              <strong>
                {a.numeral}. {a.name}
              </strong>{' '}
              <span className="dim small">{a.focus}</span>
            </div>
            <ul className="ages__unlocks small">
              {a.unlocks.map((u) => (
                <li
                  key={u.name}
                  className={u.planned ? 'is-planned' : u.known ? 'is-known' : ''}
                  title={u.planned ?? (u.tech ? `Researched as ${u.tech}` : 'Available from the start of the age')}
                >
                  {u.planned ? '◌' : u.known ? '✓' : '·'} {u.name}
                  {u.planned && <span className="planned-tag">planned</span>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <p className="dim small">◌ planned: shown so the road ahead is clear, but not yet in the game, so it cannot be researched.</p>
    </section>
  );
}
