import { LABOUR_CATEGORIES, LABOUR_LABELS, PRIORITY_LABELS, PRIORITY_LEVELS } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

/**
 * Labour priorities: the realm's standing guidance. These weight how
 * attractive each kind of work looks to citizens; they never order anyone
 * and never override hunger or exhaustion.
 */
export function PoliciesPanel() {
  const session = useGameSession();
  const labour = useGameStore((s) => s.snapshot?.policies.labour);
  if (!labour) return null;

  return (
    <section className="policies panel" aria-label="Labour policy">
      <div className="panel__title" title="Policies guide citizens; they never command them">
        Labour priorities
      </div>
      {LABOUR_CATEGORIES.map((category) => (
        <div key={category} className="policy-row">
          <span className="policy-row__label">{LABOUR_LABELS[category]}</span>
          <div className="segmented" role="radiogroup" aria-label={LABOUR_LABELS[category]}>
            {PRIORITY_LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={labour[category] === level}
                className={`segmented__btn level-${level} ${labour[category] === level ? 'is-active' : ''}`}
                title={PRIORITY_LABELS[level]}
                onClick={() => session.setLabourPriority(category, level)}
              >
                {level === 0 ? '✕' : '▮'.repeat(level)}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
