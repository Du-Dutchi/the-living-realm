import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';
import { Icon } from '../icons';

/** Historical ages and technologies: what is here now and what it takes to go further. */
export function TechnologyPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const r = session.simulation.getProgressReport();
  const met = r.requirements.filter((q) => q.met).length;

  return (
    <div className="technology">
      <section className="section">
        <h3 className="section__title">
          <Icon name="age" /> {r.current.name}
          <span className="badge badge--current">current</span>
        </h3>
        <p>{r.current.description}</p>
      </section>

      {r.next && (
        <section className="section">
          <h3 className="section__title">
            <Icon name="lock" /> {r.next.name}
            <span className="badge">
              {met} of {r.requirements.length} requirements
            </span>
          </h3>
          <p className="dim">{r.next.description}</p>
          <ul className="requirements">
            {r.requirements.map((q) => (
              <li key={q.label} className={q.met ? 'is-met' : ''}>
                <span className="requirements__mark" aria-hidden="true">
                  {q.met ? '✓' : '·'}
                </span>
                <span>{q.label}</span>
                <span className="dim">{q.progress}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.later.map((age) => (
        <section key={age.id} className="section section--locked">
          <h3 className="section__title">
            <Icon name="lock" /> {age.name}
          </h3>
          <p className="dim">{age.description}</p>
          <p className="dim small">Requires: {age.requirements.map((q) => q.label).join(' · ')}</p>
        </section>
      ))}

      <section className="section">
        <h3 className="section__title">Technologies</h3>
        <p className="dim small">Research arrives with the Technology system in a later phase. These are the first discoveries planned.</p>
        <ul className="tech-list">
          {r.technologies.map((t) => (
            <li key={t.id} className="tech is-locked">
              <div className="tech__head">
                <Icon name="lock" />
                <strong>{t.name}</strong>
                <span className="badge">{t.ageName}</span>
              </div>
              <div>{t.effect}</div>
              <div className="dim small">Requires: {t.requires}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
