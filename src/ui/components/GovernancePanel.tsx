import { POLICY_PRESETS, WORKFORCE_BUCKET_LABELS, type GovernanceReport, type Workforce, type WorkforceBucket } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';
import { DevelopmentView } from './DevelopmentView';
import { SettlementView } from './SettlementView';

const BUCKET_COLOURS: Readonly<Record<WorkforceBucket, string>> = {
  food_production: '#c0394a',
  resource_gathering: '#a8733a',
  housing_construction: '#d4a645',
  commerce: '#3a6ea8',
  defence: '#7d7d92',
  infrastructure: '#5f8a3a',
  personal_needs: '#4f9aa0',
  idle: '#5a5048',
};

const BUCKET_ORDER: readonly WorkforceBucket[] = [
  'food_production',
  'resource_gathering',
  'housing_construction',
  'commerce',
  'defence',
  'infrastructure',
  'personal_needs',
  'idle',
];

function WorkforceBar({ label, workforce, total }: { label: string; workforce: Workforce; total: number }) {
  return (
    <div className="workforce-row">
      <span className="workforce-row__label">{label}</span>
      <div className="workforce-bar" role="img" aria-label={`${label} workforce`}>
        {BUCKET_ORDER.filter((b) => workforce[b] > 0).map((b) => (
          <span
            key={b}
            className="workforce-bar__seg"
            style={{ width: `${(workforce[b] / Math.max(1, total)) * 100}%`, background: BUCKET_COLOURS[b] }}
            title={`${WORKFORCE_BUCKET_LABELS[b]}: ${workforce[b]}`}
          >
            {workforce[b]}
          </span>
        ))}
      </div>
    </div>
  );
}

const signed = (n: number): string => (n > 0 ? `+${n}` : `${n}`);

function Stats({ report }: { report: GovernanceReport }) {
  const s = report.stats;
  const y = s.yesterday;
  return (
    <dl className="gov-stats">
      <dt>Population</dt>
      <dd>{s.population}</dd>
      <dt>Food</dt>
      <dd className={s.foodDays < 3 ? 'is-bad' : ''}>
        {Math.floor(s.stockpile.food)} ({Number.isFinite(s.foodDays) ? `${s.foodDays.toFixed(1)} days` : '—'})
      </dd>
      <dt>Wood · Stone · Tools</dt>
      <dd>
        {Math.floor(s.stockpile.wood)} · {Math.floor(s.stockpile.stone)} · {Math.floor(s.stockpile.tools)}
      </dd>
      <dt>Housing</dt>
      <dd>
        {s.housed} in houses · {s.unhoused} in the hall
      </dd>
      <dt>Yesterday</dt>
      <dd>
        {y
          ? `food ${signed(y.produced.food)}/${signed(-y.consumed.food)} · wood ${signed(y.produced.wood)} · stone ${signed(y.produced.stone)}`
          : 'first day in progress'}
      </dd>
      <dt>Avg needs</dt>
      <dd>
        hunger {Math.round(s.averageHunger)} · energy {Math.round(s.averageEnergy)} · mood {Math.round(s.averageHappiness)}
      </dd>
      <dt>Explored</dt>
      <dd>{(s.explored * 100).toFixed(1)}%</dd>
    </dl>
  );
}

/**
 * The government. Sliders set strategic emphasis; the panel shows how that
 * normalises into relative priorities, what the workforce is doing now and
 * where it is heading, and the consequences to watch for.
 */
export function GovernancePanel() {
  const session = useGameSession();
  const open = useGameStore((s) => s.governanceOpen);
  const tab = useGameStore((s) => s.governanceTab);
  const setTab = useGameStore((s) => s.setGovernanceTab);
  const toggle = useGameStore((s) => s.toggleGovernance);
  // Recompute with every snapshot (≈5 Hz) and immediately after a policy change.
  useGameStore((s) => s.snapshot?.tick);
  useGameStore((s) => s.snapshot?.policies);

  if (!open) {
    return (
      <button type="button" className="gov-toggle panel btn" onClick={toggle} title="Open governance (G / B)">
        ⚖ Governance
      </button>
    );
  }

  const header = (
    <div className="governance__header">
      <div className="gov-tabs" role="tablist" aria-label="Governance views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'policies'}
          className={`gov-tab ${tab === 'policies' ? 'is-active' : ''}`}
          onClick={() => setTab('policies')}
          title="Policies (G)"
        >
          Policies
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'development'}
          className={`gov-tab ${tab === 'development' ? 'is-active' : ''}`}
          onClick={() => setTab('development')}
          title="Settlement development (B)"
        >
          Development
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'settlement'}
          className={`gov-tab ${tab === 'settlement' ? 'is-active' : ''}`}
          onClick={() => setTab('settlement')}
          title="Settlement wellbeing and population (P)"
        >
          Settlement
        </button>
      </div>
      <button type="button" className="btn btn--small" onClick={toggle} aria-label="Collapse governance panel" title="Collapse">
        ▾
      </button>
    </div>
  );

  if (tab === 'settlement') {
    return (
      <section className="governance panel" aria-label="Settlement">
        {header}
        <SettlementView />
      </section>
    );
  }

  if (tab === 'development') {
    return (
      <section className="governance panel" aria-label="Settlement development">
        {header}
        <DevelopmentView />
      </section>
    );
  }

  const report = session.simulation.getGovernanceReport();
  const total = report.stats.population;

  return (
    <section className="governance panel" aria-label="Governance">
      {header}

      <div className="presets" role="group" aria-label="Policy presets">
        {POLICY_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`btn btn--small preset ${report.presetId === p.id ? 'is-active' : ''}`}
            onClick={() => session.applyPolicyPreset(p.id)}
            title={p.description}
          >
            {p.name}
          </button>
        ))}
        {report.presetId === null && <span className="preset-custom">Custom</span>}
      </div>

      <ul className="policy-list">
        {report.policies.map((p) => (
          <li key={p.id} className={`policy ${p.available ? '' : 'is-unavailable'}`}>
            <div className="policy__head">
              <label htmlFor={`policy-${p.id}`} className="policy__name">
                {p.name}
              </label>
              {p.available ? (
                <span className="policy__share" title="Normalised relative priority">
                  {Math.round(p.share * 100)}%
                </span>
              ) : (
                <span className="policy__badge" title={p.unavailableReason ?? undefined}>
                  Unavailable
                </span>
              )}
            </div>
            <div className="policy__control">
              <input
                id={`policy-${p.id}`}
                type="range"
                min={0}
                max={100}
                step={5}
                value={p.value}
                disabled={!p.available}
                onChange={(e) => session.setPolicy(p.id, Number(e.currentTarget.value))}
                aria-describedby={`policy-${p.id}-desc`}
              />
              <span className="policy__value">{p.value}</span>
            </div>
            {p.available && (
              <div className="policy__sharebar" aria-hidden="true">
                <span style={{ width: `${p.share * 100}%` }} />
              </div>
            )}
            <p id={`policy-${p.id}-desc`} className="policy__desc">
              {p.available ? p.description : p.unavailableReason}
            </p>
            {p.available && (
              <p className="policy__consequences">
                <span>▲ {p.whenHigh}</span>
                <span>▼ {p.whenLow}</span>
                {Math.abs(p.effective - p.target) > 0.01 && (
                  <span className="policy__easing">
                    AI weight ×{p.effective.toFixed(2)} → ×{p.target.toFixed(2)}
                  </span>
                )}
              </p>
            )}
          </li>
        ))}
      </ul>

      <div className="gov-section">
        <div className="gov-section__title">Workforce ({total})</div>
        <WorkforceBar label="Now" workforce={report.workforce.current} total={total} />
        <WorkforceBar label="Projected" workforce={report.workforce.projected} total={total} />
        <div className="workforce-legend">
          {BUCKET_ORDER.filter((b) => report.workforce.current[b] + report.workforce.projected[b] > 0).map((b) => (
            <span key={b}>
              <i style={{ background: BUCKET_COLOURS[b] }} /> {WORKFORCE_BUCKET_LABELS[b]}
            </span>
          ))}
        </div>
      </div>

      <div className="gov-section">
        <div className="gov-section__title">Settlement</div>
        <Stats report={report} />
      </div>

      {report.warnings.length > 0 && (
        <ul className="gov-warnings" aria-label="Consequences">
          {report.warnings.map((w) => (
            <li key={w.message} className={`gov-warning gov-warning--${w.severity}`}>
              {w.message}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
