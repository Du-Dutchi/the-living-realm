import { useState } from 'react';
import { ADVISOR_INFO, EMERGENCY_DEFS, POLICY_DEFS, formatCalendar, tickToCalendar, type Advice } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';
import { Icon } from '../icons';

const MAX_SHOWN = 5;

function AdviceCard({ a, isNew }: { a: Advice; isNew: boolean }) {
  const session = useGameSession();
  const showPolicy = useGameStore((s) => s.showPolicy);
  const [open, setOpen] = useState(a.severity === 'critical');
  const advisor = ADVISOR_INFO[a.advisor];
  const policy = a.policy ? POLICY_DEFS.find((d) => d.id === a.policy) : undefined;
  return (
    <li className={`advice advice--${a.severity} ${isNew ? 'is-new' : ''}`}>
      <button type="button" className="advice__head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <Icon name={a.advisor} size={18} />
        <span className="advice__title">{a.title}</span>
        <span className="advice__chevron" aria-hidden="true">
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <div className="advice__body">
          <div className="advice__who">
            {advisor.name} · {advisor.remit} · since {formatCalendar(tickToCalendar(a.since)).replace('Year ', 'Y')}
          </div>
          <p className="advice__why">{a.why}</p>
          <p className="advice__rec">
            <strong>Advice:</strong> {a.recommendation}
          </p>
          <div className="advice__actions">
            {a.emergency && (
              <button
                type="button"
                className="btn btn--small"
                title={EMERGENCY_DEFS[a.emergency].costs}
                onClick={() => {
                  if (a.emergency) session.enactEmergency(a.settlementId, a.emergency);
                }}
              >
                Order {EMERGENCY_DEFS[a.emergency].name.toLowerCase()}
              </button>
            )}
            {policy && (
              <button type="button" className="btn btn--small" onClick={() => showPolicy(policy.id)}>
                Review {policy.name}
              </button>
            )}
            <button
              type="button"
              className="btn btn--small btn--quiet"
              onClick={() => session.dismissAdvice(a.id)}
              title="The advisor stays quiet about this for a few days"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/**
 * The advisors' council: the most pressing concerns, each explaining why it
 * is happening and what policy could help. Collapses to a badge.
 */
export function Council() {
  const session = useGameSession();
  const open = useGameStore((s) => s.councilOpen);
  const toggle = useGameStore((s) => s.toggleCouncil);
  const tick = useGameStore((s) => s.snapshot?.tick ?? 0);
  const advice = session.simulation.getAdvice();
  const shown = advice.slice(0, MAX_SHOWN);
  const worst = advice[0]?.severity ?? 'none';

  return (
    <aside className={`council panel council--${worst}`} aria-label="Advisors">
      <button type="button" className="council__header" onClick={toggle} aria-expanded={open}>
        <Icon name="chancellor" size={18} />
        <span className="council__title">Council</span>
        <span className={`council__count council__count--${worst}`}>{advice.length === 0 ? 'All quiet' : `${advice.length}`}</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <ul className="council__list">
          {shown.length === 0 && <li className="council__quiet">The advisors have no pressing concerns.</li>}
          {shown.map((a) => (
            <AdviceCard key={`${a.id}-${a.since}`} a={a} isNew={tick - a.since < 200} />
          ))}
          {advice.length > MAX_SHOWN && <li className="council__more">+{advice.length - MAX_SHOWN} lesser concerns</li>}
        </ul>
      )}
    </aside>
  );
}
