import type { MetricsSample, SettlementMetrics } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

const pct = (v: number): string => `${Math.round(v * 100)}%`;

function Meter({ label, value, hint }: { label: string; value: number; hint: string }) {
  const tone = value >= 0.7 ? 'good' : value >= 0.4 ? 'warn' : 'bad';
  return (
    <div className="need" title={hint}>
      <span className="need__label">{label}</span>
      <span className="need__track">
        <span className={`need__fill need__fill--${tone}`} style={{ width: pct(Math.max(0, Math.min(1, value))) }} />
      </span>
      <span className="need__value">{pct(value)}</span>
    </div>
  );
}

/** Population (gold) and stability (blue) over the recorded history. */
function History({ history }: { history: readonly MetricsSample[] }) {
  const w = 300;
  const h = 64;
  if (history.length < 2) return <p className="dev-dim dev-empty">History appears after a couple of days.</p>;
  const maxPop = Math.max(10, ...history.map((s) => s.population));
  const x = (i: number): number => (i / (history.length - 1)) * w;
  const line = (f: (s: MetricsSample) => number, max: number): string =>
    history.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${(h - (f(s) / max) * (h - 4) - 2).toFixed(1)}`).join(' ');
  return (
    <svg className="history" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Population and stability history">
      <rect x="0" y="0" width={w} height={h} className="history__bg" />
      <path d={line((s) => s.stability, 100)} className="history__stability" />
      <path d={line((s) => s.population, maxPop)} className="history__population" />
      <text x="4" y="10" className="history__label">
        pop. max {maxPop}
      </text>
    </svg>
  );
}

function stabilityWord(m: SettlementMetrics): string {
  if (m.stability >= 75) return 'Thriving';
  if (m.stability >= 55) return 'Stable';
  if (m.stability >= 35) return 'Strained';
  return 'In crisis';
}

/**
 * Settlement metrics (observation only): stability and what drives it,
 * population structure and growth, climate and history.
 */
export function SettlementView() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const calendar = useGameStore((s) => s.snapshot?.calendar);
  const r = session.simulation.getSettlementReport();
  const m = r.metrics;
  const t = r.totals;

  return (
    <div className="settlement">
      <div className="gov-section">
        <div className="gov-section__title">
          {calendar?.season} · {r.temperature.toFixed(0)}°C
        </div>
        <div className="stability">
          <span className="stability__value">{m ? Math.round(m.stability) : '—'}</span>
          <span className="stability__label">
            Stability{m ? ` · ${stabilityWord(m)}` : ' · first reading at dawn'}
          </span>
        </div>
      </div>

      {m && (
        <div className="gov-section">
          <div className="gov-section__title">Wellbeing</div>
          <div className="needs">
            <Meter label="Food" value={m.foodSecurity} hint={`Food security: ${m.foodDays} days of stores`} />
            <Meter label="Housing" value={m.housingAvailability} hint={`${m.houseBeds} beds in houses · ${m.inHall} in the hall`} />
            <Meter label="Health" value={m.publicHealth} hint={`${m.sick} sick`} />
            <Meter label="Happiness" value={m.happiness} hint="Average happiness" />
            <Meter label="Warmth" value={m.warmth} hint={`Firewood need met (${r.fuelNeedPerDay}/day)`} />
            <Meter label="Water" value={m.waterCoverage} hint="Share of people the water supply supports" />
            <Meter label="Employment" value={m.employment} hint="Productive share of working-age time" />
          </div>
          <dl className="gov-stats">
            <dt>Productivity</dt>
            <dd>{m.productivity} goods per worker per day</dd>
            <dt>Food</dt>
            <dd>
              {m.foodDays} days in store · {r.spoiledYesterday} spoiled yesterday
            </dd>
          </dl>
        </div>
      )}

      {m && (
        <div className="gov-section">
          <div className="gov-section__title">Population {m.population}</div>
          <dl className="gov-stats">
            <dt>Ages</dt>
            <dd>
              {m.children} children · {m.adults} adults · {m.elders} elders
            </dd>
            <dt>Households</dt>
            <dd>{m.households}</dd>
            <dt>Yesterday</dt>
            <dd>
              +{m.births} born · +{m.arrivals} arrived · −{m.deaths} died · −{m.departures} left
            </dd>
            <dt>Growth</dt>
            <dd className={m.growthRate < 0 ? 'is-bad' : ''}>{m.growthRate.toFixed(2)} % per day (10-day)</dd>
            <dt>Since founding</dt>
            <dd>
              {t.births} born · {t.arrivals} arrived · {t.deaths} died · {t.departures} left
            </dd>
            {t.deaths > 0 && (
              <>
                <dt>Deaths</dt>
                <dd>
                  {Object.entries(t.deathsByCause)
                    .filter(([, n]) => n > 0)
                    .map(([cause, n]) => `${n} ${cause}`)
                    .join(' · ')}
                </dd>
              </>
            )}
            <dt>Births</dt>
            <dd>conditions {pct(r.birthConditions)}</dd>
            <dt>Newcomers</dt>
            <dd>{r.immigration}</dd>
          </dl>
        </div>
      )}

      <div className="gov-section">
        <div className="gov-section__title">
          History <span className="dev-dim">(population · stability)</span>
        </div>
        <History history={r.history} />
      </div>
    </div>
  );
}
