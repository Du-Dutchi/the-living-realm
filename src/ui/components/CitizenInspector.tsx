import { useEffect } from 'react';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

function Bar({ label, value, invert = false }: { label: string; value: number; invert?: boolean }) {
  // For hunger, high is bad: colour by badness, not raw value.
  const goodness = invert ? 100 - value : value;
  const tone = goodness >= 60 ? 'good' : goodness >= 30 ? 'warn' : 'bad';
  return (
    <div className="need">
      <span className="need__label">{label}</span>
      <span className="need__track">
        <span className={`need__fill need__fill--${tone}`} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </span>
      <span className="need__value">{Math.round(value)}</span>
    </div>
  );
}

const pct = (v: number): string => `${Math.round(v * 100)}`;

/**
 * Read-only view of one citizen: attributes, current task and the utility
 * AI's reasoning. Observation only — there are deliberately no commands here.
 */
export function CitizenInspector() {
  const session = useGameSession();
  const selectedId = useGameStore((s) => s.selectedCitizenId);
  const selectCitizen = useGameStore((s) => s.selectCitizen);
  // Re-render whenever a new snapshot arrives (≈5 Hz).
  useGameStore((s) => s.snapshot?.tick);

  const view = selectedId === null ? null : session.simulation.getCitizenView(selectedId);

  useEffect(() => {
    if (selectedId !== null && !view) selectCitizen(null);
  }, [selectedId, view, selectCitizen]);

  if (!view) return null;

  const cycle = (dir: 1 | -1): void => {
    const ids = session.simulation.state.citizens.map((c) => c.id);
    const i = ids.indexOf(view.id);
    const next = ids[(i + dir + ids.length) % ids.length];
    if (next !== undefined) selectCitizen(next);
  };

  return (
    <aside className="citizen-inspector panel" aria-label={`Citizen: ${view.name}`}>
      <div className="citizen-inspector__header">
        <button type="button" className="btn btn--small" onClick={() => cycle(-1)} aria-label="Previous citizen">
          ◀
        </button>
        <div className="citizen-inspector__name">
          <strong>{view.name}</strong>
          <span>
            {view.lifeStageLabel} · {view.sex === 'female' ? '♀' : '♂'} · {view.lifeStage === 'child' ? 'too young to work' : view.occupation} ·
            age {view.age}
          </span>
        </div>
        <button type="button" className="btn btn--small" onClick={() => cycle(1)} aria-label="Next citizen">
          ▶
        </button>
        <button type="button" className="btn btn--small" onClick={() => selectCitizen(null)} aria-label="Close inspector">
          ✕
        </button>
      </div>

      <div className={`activity-badge activity-badge--${view.activityKey}`}>
        {view.activity}
        {view.sick && <span className="sick-badge"> · ill</span>}
      </div>

      <div className="needs">
        <Bar label="Hunger" value={view.hunger} invert />
        <Bar label="Thirst" value={view.thirst} invert />
        <Bar label="Energy" value={view.energy} />
        <Bar label="Warmth" value={view.warmth} />
        <Bar label="Shelter" value={view.shelter} />
        <Bar label="Social" value={view.social} />
        <Bar label="Health" value={view.health} />
        <Bar label="Happiness" value={view.happiness} />
      </div>

      <dl className="facts">
        <dt>Task</dt>
        <dd>{view.task.label}</dd>
        <dt>Stage</dt>
        <dd>
          {view.task.phase}
          {view.task.stepsRemaining > 0 && ` · ${view.task.stepsRemaining} steps`}
        </dd>
        {view.task.taskId !== null && (
          <>
            <dt>Reservation</dt>
            <dd>
              Task #{view.task.taskId} {view.task.reserved ? '(held)' : ''}
            </dd>
          </>
        )}
        <dt>Carrying</dt>
        <dd>{view.inventory}</dd>
        <dt>Home</dt>
        <dd>{view.home}</dd>
        <dt>Family</dt>
        <dd>
          {view.household}
          {view.partner && ` · married to ${view.partner.split(' ')[0]}`}
        </dd>
        <dt>Location</dt>
        <dd>
          {view.location.x}, {view.location.y}
        </dd>
        <dt>Speed</dt>
        <dd>{view.speed.toFixed(2)} tiles/s</dd>
        <dt>Skills</dt>
        <dd>
          Forage {pct(view.skills.foraging)} · Wood {pct(view.skills.woodcutting)} · Stone {pct(view.skills.mining)} · Scout{' '}
          {pct(view.skills.scouting)} · Build {pct(view.skills.building)} · Farm {pct(view.skills.farming)} · Craft{' '}
          {pct(view.skills.crafting)}
        </dd>
        <dt>Record</dt>
        <dd>
          {view.stats.trips} trips · {view.stats.gathered} · built {view.stats.built} · hauled {view.stats.delivered}
          {view.stats.game > 0 && ` · game ${view.stats.gameThisSeason} this season (${view.stats.game} in all)`}
        </dd>
      </dl>

      {view.decision && (
        <div className="reasoning">
          <div className="reasoning__title">
            Reasoning{' '}
            <span>
              (tick {view.decision.tick},{' '}
              {view.nextReassessIn === null ? 'committed until delivered' : `reassess in ${view.nextReassessIn}`})
            </span>
          </div>
          <p className="reasoning__why">{view.decision.reason}</p>
          <ol className="reasoning__options">
            {view.decision.options.map((o) => (
              <li key={o.key} className={o.label === view.decision?.chosen ? 'is-chosen' : ''}>
                <span className="reasoning__score">{o.score.toFixed(2)}</span>
                <span className="reasoning__label">{o.label}</span>
                {Object.keys(o.factors).length > 0 && (
                  <span className="reasoning__factors">
                    {Object.entries(o.factors)
                      .map(([k, v]) => `${k} ${Number.isInteger(v) ? v : v.toFixed(2)}`)
                      .join(' · ')}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="citizen-inspector__note">Observation only — citizens follow policy, not orders.</p>
    </aside>
  );
}
