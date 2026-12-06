import type { MetricsSample, SettlementMetrics } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { DevelopmentView } from '../components/DevelopmentView';
import { InfoSection } from '../components/InfoSection';
import { Tip } from '../Tooltip';

const pct = (v: number): string => `${Math.round(v * 100)}%`;

export function Meter({ label, value, explain }: { label: string; value: number; explain: string }) {
  const tone = value >= 0.7 ? 'good' : value >= 0.4 ? 'warn' : 'bad';
  return (
    <Tip
      as="div"
      className="need"
      content={() => (
        <>
          <div className="tooltip__title">
            {label}: {pct(value)}
          </div>
          <p className="tooltip__text">{explain}</p>
        </>
      )}
    >
      <span className="need__label">{label}</span>
      <span className="need__track">
        <span className={`need__fill need__fill--${tone}`} style={{ width: pct(Math.max(0, Math.min(1, value))) }} />
      </span>
      <span className="need__value">{pct(value)}</span>
    </Tip>
  );
}

/** A line chart of history samples (up to two series). */
export function HistoryChart({
  history,
  series,
}: {
  history: readonly MetricsSample[];
  series: ReadonlyArray<{ key: keyof MetricsSample; label: string; className: string; max?: number }>;
}) {
  const w = 300;
  const h = 70;
  if (history.length < 2) return <p className="dim">History appears after a couple of days.</p>;
  const x = (i: number): number => (i / (history.length - 1)) * w;
  return (
    <figure className="chart">
      <svg className="history" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={series.map((s) => s.label).join(' and ')}>
        <rect x="0" y="0" width={w} height={h} className="history__bg" />
        {series.map((s) => {
          const max = s.max ?? Math.max(10, ...history.map((p) => Number(p[s.key])));
          const d = history.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${(h - (Number(p[s.key]) / max) * (h - 4) - 2).toFixed(1)}`).join(' ');
          return <path key={String(s.key)} d={d} className={s.className} vectorEffect="non-scaling-stroke" />;
        })}
      </svg>
      <figcaption className="chart__legend">
        {series.map((s) => (
          <span key={String(s.key)}>
            <i className={`legend-swatch ${s.className}`} /> {s.label}
            {s.max === undefined ? ` (max ${Math.max(...history.map((p) => Number(p[s.key])))})` : ''}
          </span>
        ))}
        <span className="dim">last {history.length} days</span>
      </figcaption>
    </figure>
  );
}

function stabilityWord(m: SettlementMetrics): string {
  if (m.stability >= 75) return 'Thriving';
  if (m.stability >= 55) return 'Stable';
  if (m.stability >= 35) return 'Strained';
  return 'In crisis';
}

/** Settlement overview: stability, what drives it, history, and development. */
export function SettlementPanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const selectedRaids = useGameStore((s) => s.selectedRaids);
  const selectRaids = useGameStore((s) => s.selectRaids);
  const raid = session.simulation.getRaidReport(viewedSettlement());
  const r = session.simulation.getSettlementReport(viewedSettlement());
  const m = r.metrics;

  return (
    <div className="settlement">
      <InfoSection title="Raid Party" details={<p className="small">Raise a party with one quarter of the settlement population, rounded down. Left-click a member or drag to select several parties. Right-click the ground to move or an enemy in range to focus it. Raiders hold their ground and attack automatically after arriving. Their needs pause until you disband them.</p>}>
        <h3 className="section__title">Raid Party</h3>
        <p className="small">{raid.partyId === null ? `${raid.size} recruits` : `${raid.members} on duty`} · {raid.weapon}</p>
        {raid.partyId === null ? (
          <button type="button" className="btn" disabled={!raid.canRaise} onClick={() => {
            const id = session.raiseRaid(viewedSettlement());
            if (id !== null) selectRaids([id]);
          }}>Raise party</button>
        ) : (
          <>
            <button type="button" className="btn" aria-pressed={selectedRaids.includes(raid.partyId)}
              onClick={() => { if (raid.partyId !== null) selectRaids([raid.partyId]); }}>Select</button>{' '}
            <button type="button" className="btn btn--quiet" onClick={() => {
              if (raid.partyId === null) return;
              session.disbandRaid(raid.partyId);
              selectRaids(selectedRaids.filter((id) => id !== raid.partyId));
            }}>Disband</button>
          </>
        )}
      </InfoSection>
      <section className="section">
        <div className="stability">
          <span className="stability__value">{m ? Math.round(m.stability) : '—'}</span>
          <span className="stability__label">Stability{m ? ` · ${stabilityWord(m)}` : ' · first reading at dawn'}</span>
        </div>
      </section>

      {m && (
        <InfoSection title="Wellbeing" details={<>
          <div className="needs">
            <Meter label="Food" value={m.foodSecurity} explain={`${m.foodDays} days of stores at today's consumption, tempered by whether yesterday's harvest covered what was eaten. Full at 10 days.`} />
            <Meter label="Housing" value={m.housingAvailability} explain={`${m.houseBeds} beds in houses; ${m.inHall} people in the communal hall (counted at 70% up to its 12 beds). Families need a house of their own to have children.`} />
            <Meter label="Health" value={m.publicHealth} explain={`Average health, reduced by the ${m.sick} sick and by any water shortage.`} />
            <Meter label="Happiness" value={m.happiness} explain="Average happiness. Hover Happiness in the status bar to see what drives it." />
            <Meter label="Warmth" value={m.warmth} explain={`Share of yesterday's firewood need that was met (${r.fuelNeedPerDay}/day). Homes need four times as much in winter.`} />
            <Meter label="Water" value={m.waterCoverage} explain="Share of the people the river and wells can serve. Short water causes illness and unhappiness." />
            <Meter label="Employment" value={m.employment} explain="Productive share of working-age time (time spent eating, drinking and resting is not counted). Low when stores are full and nothing is needed." />
          </div>
          <dl className="gov-stats">
            <dt>Productivity</dt>
            <dd>{m.productivity} goods per worker per day</dd>
            <dt>Spoilage</dt>
            <dd>{r.spoiledYesterday} food spoiled yesterday</dd>
          </dl>
        </>}>
          <h3 className="section__title">Wellbeing</h3>
          <p className="small">{m.foodDays} days of food · {Math.round(m.publicHealth * 100)}% health</p>
        </InfoSection>
      )}

      <InfoSection title="History" details={
        <HistoryChart
          history={r.history}
          series={[
            { key: 'population', label: 'Population', className: 'history__population' },
            { key: 'stability', label: 'Stability', className: 'history__stability', max: 100 },
          ]}
        />
      }>
        <h3 className="section__title">History</h3>
        <p className="small">{r.history.length} days recorded</p>
      </InfoSection>

      <InfoSection title="Development" details={
        <DevelopmentView />
      }>
        <h3 className="section__title">Development</h3>
      </InfoSection>
    </div>
  );
}
