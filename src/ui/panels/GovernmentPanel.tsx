import { POLICY_PRESETS, TAX, WORKFORCE_BUCKET_LABELS, type GovernanceReport, type Workforce, type WorkforceBucket } from '../../engine';
import { useEffect, useRef, useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';

export const BUCKET_COLOURS: Readonly<Record<WorkforceBucket, string>> = {
  food_production: '#c0394a',
  resource_gathering: '#a8733a',
  housing_construction: '#d4a645',
  trade: '#3a6ea8',
  industry: '#b0603a',
  taxation: '#c9a227',
  defence: '#7d7d92',
  infrastructure: '#5f8a3a',
  exploration: '#8a5ac0',
  research: '#4a7fc0',
  personal_needs: '#4f9aa0',
  idle: '#5a5048',
};

export const BUCKET_ORDER: readonly WorkforceBucket[] = [
  'food_production',
  'resource_gathering',
  'housing_construction',
  'trade',
  'industry',
  'defence',
  'infrastructure',
  'exploration',
  'research',
  'personal_needs',
  'idle',
];

export function WorkforceBar({ label, workforce, total }: { label: string; workforce: Workforce; total: number }) {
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
 * The government: sliders set strategic emphasis. The panel shows how that
 * normalises into relative priorities, what the workforce is doing now and
 * where it is heading, and the consequences to watch for. An advisor can open
 * it with a policy highlighted.
 */
export function GovernmentPanel() {
  const session = useGameSession();
  const focus = useGameStore((s) => s.focusPolicy);
  // Recompute with every snapshot (≈5 Hz) and immediately after a policy change.
  useGameStore((s) => s.snapshot?.tick);
  useGameStore((s) => s.snapshot?.policies);
  const focusRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focus]);

  const report = session.simulation.getGovernanceReport(viewedSettlement());
  const total = report.stats.population;
  const many = useGameStore((s) => (s.snapshot?.settlements.length ?? 1) > 1);
  // Realm policies (every settlement inherits them) or this settlement's own overrides.
  const [scopeChoice, setScope] = useState<'realm' | 'local'>('realm');
  const scope = many ? scopeChoice : 'realm';
  const local = scope === 'local';
  const overridden = (id: string): boolean => Object.prototype.hasOwnProperty.call(report.overrides, id);
  const valueOf = (p: { id: keyof typeof report.realmValues; value: number }): number => (local ? p.value : report.realmValues[p.id]);
  const presetId = local ? report.presetId : report.realmPresetId;
  const setValue = (id: keyof typeof report.realmValues, value: number): void => {
    if (local) session.setSettlementPolicy(report.settlementId, id, value);
    else session.setPolicy(id, value);
  };
  const overrideCount = Object.keys(report.overrides).length;

  return (
    <div className="government">
      {many && (
        <div className="gov-scope" role="group" aria-label="Which policies to set">
          <button type="button" className={`btn btn--small ${!local ? 'is-active' : ''}`} onClick={() => setScope('realm')} title="Policies every settlement follows unless it sets its own">
            Realm
          </button>
          <button type="button" className={`btn btn--small ${local ? 'is-active' : ''}`} onClick={() => setScope('local')} title={`Priorities for ${report.settlementName} alone`}>
            {report.settlementName} only
          </button>
          <span className="dim small">
            {local
              ? overrideCount > 0
                ? `${overrideCount} set locally; the rest follow the realm.`
                : `Follows the realm in everything. Move a slider to set it locally.`
              : overrideCount > 0
                ? `${report.settlementName} sets ${overrideCount} of its own.`
                : 'Every settlement follows these.'}
          </span>
          {local && overrideCount > 0 && (
            <button type="button" className="link small" onClick={() => session.clearSettlementPolicies(report.settlementId)}>
              Follow the realm in everything
            </button>
          )}
        </div>
      )}

      {!local && (
      <div className="presets" role="group" aria-label="Policy presets">
        {POLICY_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`btn btn--small preset ${presetId === p.id ? 'is-active' : ''}`}
            onClick={() => session.applyPolicyPreset(p.id)}
            title={p.description}
          >
            {p.name}
          </button>
        ))}
        {presetId === null && <span className="preset-custom">Custom</span>}
      </div>
      )}

      <ul className="policy-list">
        {report.policies.map((p) => (
          <li
            key={p.id}
            ref={p.id === focus ? focusRef : undefined}
            className={`policy ${p.available ? '' : 'is-unavailable'} ${p.id === focus ? 'is-focused' : ''}`}
          >
            <div className="policy__head">
              <label htmlFor={`policy-${p.id}`} className="policy__name">
                {p.name}
              </label>
              {many && p.available && (local || overridden(p.id)) && (
                overridden(p.id) ? (
                  local ? (
                    <button type="button" className="policy__local" onClick={() => session.setSettlementPolicy(report.settlementId, p.id, null)} title={`Return to the realm's ${report.realmValues[p.id]}`}>
                      Local · follow realm
                    </button>
                  ) : (
                    <span className="policy__local" title={`${report.settlementName} sets this itself`}>
                      {report.settlementName}: {p.value}
                    </span>
                  )
                ) : (
                  <span className="policy__inherited dim small">inherited</span>
                )
              )}
              {p.available && p.kind === 'rate' ? (
                <span className="policy__share" title="Tax rate on each day's production">
                  {Math.round((valueOf(p) / 100) * TAX.MAX_RATE * 100)}% tax
                </span>
              ) : p.available ? (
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
                value={valueOf(p)}
                disabled={!p.available}
                onChange={(e) => setValue(p.id, Number(e.currentTarget.value))}
                aria-describedby={`policy-${p.id}-desc`}
              />
              <span className="policy__value">{valueOf(p)}</span>
            </div>
            {p.available && p.kind !== 'rate' && (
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
                {Math.abs(p.effective - p.target) > 0.01 && p.kind === 'rate' && (
                  <span className="policy__easing">
                    Rate {Math.round((p.effective / 2) * TAX.MAX_RATE * 100)}% → {Math.round((p.target / 2) * TAX.MAX_RATE * 100)}%
                  </span>
                )}
                {Math.abs(p.effective - p.target) > 0.01 && p.kind !== 'rate' && (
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
    </div>
  );
}
