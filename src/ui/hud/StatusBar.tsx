import type { ReactNode } from 'react';
import type { GoodStatus, StatusReport } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore, viewedSettlement } from '../../state/gameStore';
import { Icon, SEASON_ICONS, type IconName } from '../icons';
import { Tip } from '../Tooltip';

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const signed = (v: number): string => (v > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`);

function tone(v: number, good: number, warn: number): 'good' | 'warn' | 'bad' {
  return v >= good ? 'good' : v >= warn ? 'warn' : 'bad';
}

function Chip({
  icon,
  label,
  value,
  sub,
  state,
  tip,
}: {
  icon: IconName;
  label: string;
  value: string;
  sub?: string | undefined;
  state?: 'good' | 'warn' | 'bad' | 'locked' | undefined;
  tip: () => ReactNode;
}) {
  return (
    <Tip content={tip} className={`chip chip--${state ?? 'plain'}`} label={`${label}: ${value}${sub ? ` (${sub})` : ''}`}>
      <Icon name={icon} />
      <span className="chip__label">{label}</span>
      <strong className="chip__value">{value}</strong>
      {sub && <span className="chip__sub">{sub}</span>}
    </Tip>
  );
}

function TipTitle({ children }: { children: ReactNode }) {
  return <div className="tooltip__title">{children}</div>;
}

function Rows({ rows }: { rows: ReadonlyArray<readonly [string, string, (string | undefined)?]> }) {
  return (
    <dl className="tooltip__rows">
      {rows.map(([k, v, cls]) => (
        <div key={k} className={cls ? `is-${cls}` : undefined}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function goodTip(g: GoodStatus, explain: string) {
  return () => (
    <>
      <TipTitle>{g.name}</TipTitle>
      <p className="tooltip__text">{explain}</p>
      <Rows
        rows={[
          ['In store', `${Math.floor(g.stock)} / ${g.capacity}`],
          ...(g.reserved > 0 ? ([['Reserved for building', `${Math.floor(g.reserved)}`]] as const) : []),
          ['Brought in yesterday', `${g.producedYesterday}`],
          ['Used yesterday', `${g.consumedYesterday}`],
          ...(g.spoiledYesterday > 0 ? ([['Spoiled yesterday', `${g.spoiledYesterday}`, 'bad']] as const) : []),
          ...(g.daysOfSupply !== null ? ([['Lasts', `${g.daysOfSupply} days at ${g.dailyUse}/day`]] as const) : []),
        ]}
      />
    </>
  );
}

function goodState(g: GoodStatus): 'good' | 'warn' | 'bad' | undefined {
  if (g.daysOfSupply !== null) return tone(g.daysOfSupply, 6, 3);
  if (g.capacity > 0 && g.stock >= g.capacity * 0.95) return 'warn';
  return undefined;
}

/**
 * The top status bar: who and when, the stores, and the settlement's vital
 * signs. Every figure has a tooltip explaining what drives it.
 */
export function StatusBar() {
  const session = useGameSession();
  const snapshot = useGameStore((s) => s.snapshot);
  if (!snapshot) return null;
  const r: StatusReport = session.simulation.getStatusReport(viewedSettlement());
  const good = (g: string): GoodStatus | undefined => r.goods.find((x) => x.good === g);
  const food = good('food');
  const wood = good('wood');
  const stone = good('stone');
  const firewood = good('firewood');
  const m = r.metrics;
  const cal = r.calendar;

  return (
    <header className="status-bar panel" aria-label="Settlement status">
      <div className="status-bar__identity">
        {snapshot.settlements.length > 1 ? (
          <span className="settlement-switch">
            <button type="button" className="btn btn--small btn--quiet" onClick={() => session.cycleSettlement(-1)} title="Previous settlement ([)" aria-label="Previous settlement">
              ‹
            </button>
            <select
              className="status-bar__name settlement-switch__select"
              value={snapshot.settlementId}
              onChange={(e) => session.viewSettlement(Number(e.currentTarget.value))}
              aria-label="Settlement shown"
              title="Settlement the panels describe ([ and ] step between them)"
            >
              {snapshot.settlements.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.status === 'expedition' ? ' (on the road)' : ''}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn--small btn--quiet" onClick={() => session.cycleSettlement(1)} title="Next settlement (])" aria-label="Next settlement">
              ›
            </button>
          </span>
        ) : (
          <span className="status-bar__name">{r.settlementName}</span>
        )}
        <Tip
          className="age-badge"
          content={() => (
            <>
              <TipTitle>{r.age.name}</TipTitle>
              <p className="tooltip__text">{r.age.description}</p>
              {r.age.next && <p className="tooltip__text dim">Next: {r.age.next} — see Technology (T) for what it takes.</p>}
            </>
          )}
        >
          <Icon name="age" />
          {r.age.name}
        </Tip>
      </div>

      <div className="status-bar__stats">
        <Chip
          icon="population"
          label="Population"
          value={`${r.population.total}`}
          sub={m && m.births + m.arrivals - m.deaths - m.departures !== 0 ? signed(m.births + m.arrivals - m.deaths - m.departures) : undefined}
          tip={() => (
            <>
              <TipTitle>Population</TipTitle>
              <p className="tooltip__text">
                Grows through births (couples with room in their house, in good conditions) and newcomers (who need a free house, food
                and stability). Shrinks through deaths and families leaving.
              </p>
              <Rows
                rows={[
                  ['Children · adults · elders', `${r.population.children} · ${r.population.adults} · ${r.population.elders}`],
                  ['Households', `${r.population.households}`],
                  ['Sheltering in the hall', `${r.population.inHall}`, r.population.inHall > 0 ? 'warn' : undefined],
                  ...(m ? ([['Yesterday', `+${m.births} born, +${m.arrivals} arrived, −${m.deaths} died, −${m.departures} left`]] as const) : []),
                ]}
              />
            </>
          )}
        />
        {food && (
          <Chip
            icon="food"
            label="Food"
            value={`${Math.floor(food.stock)}`}
            sub={food.daysOfSupply !== null ? `${food.daysOfSupply}d` : undefined}
            state={goodState(food)}
            tip={goodTip(food, 'Farmed and foraged; eaten at home and at the stores. Spoils in store (much less in a granary). Autumn should fill the stores for winter, when the fields lie nearly fallow.')}
          />
        )}
        {wood && (
          <Chip
            icon="wood"
            label="Timber"
            value={`${Math.floor(wood.stock)}`}
            state={goodState(wood)}
            tip={goodTip(wood, 'Felled by woodcutters; every building and repair needs it. Planned buildings wait until their whole bill is in store. Burnt for heat only when firewood runs out.')}
          />
        )}
        {stone && (
          <Chip
            icon="stone"
            label="Stone"
            value={`${Math.floor(stone.stock)}`}
            state={goodState(stone)}
            tip={goodTip(stone, 'Quarried from outcrops; needed for wells, stores, workshops and houses.')}
          />
        )}
        {firewood && (
          <Chip
            icon="firewood"
            label="Firewood"
            value={`${Math.floor(firewood.stock)}`}
            sub={firewood.daysOfSupply !== null ? `${firewood.daysOfSupply}d` : undefined}
            state={goodState(firewood)}
            tip={goodTip(firewood, 'Every occupied home burns firewood daily for heat and cooking — four times as much in winter. Cold homes mean cold, sick, unhappy people.')}
          />
        )}
        <Chip
          icon="gold"
          label="Gold"
          value={r.gold.coinage ? `${r.gold.treasury}` : '—'}
          sub={r.gold.coinage && r.gold.taxes !== null ? `${signed((r.gold.taxes ?? 0) + (r.gold.trade ?? 0) - (r.gold.works ?? 0))}/d` : undefined}
          state={!r.gold.coinage ? 'locked' : r.gold.treasury < 5 ? 'warn' : undefined}
          tip={() => (
            <>
              <TipTitle>Gold in the treasury</TipTitle>
              {!r.gold.coinage && (
                <p className="tooltip__text">No coin yet: the realm barters. Taxes, treasuries and paid road works arrive with Currency (Commercial Age).</p>
              )}
              <p className="tooltip__text">
                Coin held in this settlement's chest. Taxes ({Math.round(r.gold.taxRate * 100)}% of production) fill it; buying imports, roads and bridges
                empty it. Coin only travels in a merchant's purse.
              </p>
              {r.gold.taxes !== null && (
                <p className="tooltip__text">
                  Yesterday: taxes {signed(r.gold.taxes)}, trade {signed(r.gold.trade ?? 0)}, works {signed(-(r.gold.works ?? 0))}.
                </p>
              )}
            </>
          )}
        />
        <span className="status-bar__divider" aria-hidden="true" />
        <Chip
          icon="happiness"
          label="Happiness"
          value={`${Math.round(r.happiness.average)}`}
          state={tone(r.happiness.average, 65, 45)}
          tip={() => (
            <>
              <TipTitle>Happiness (average)</TipTitle>
              <p className="tooltip__text">Each citizen's mood drifts towards a target: {r.happiness.base}, raised or lowered by how they live. Average effect now:</p>
              <Rows
                rows={r.happiness.factors.map((f) => [f.label, `${f.points > 0 ? '+' : ''}${f.points}`, f.points < -3 ? 'bad' : f.points > 0 ? 'good' : undefined] as const)}
              />
            </>
          )}
        />
        <Chip
          icon="health"
          label="Health"
          value={`${Math.round(r.health.average)}`}
          sub={r.health.sick > 0 ? `${r.health.sick} ill` : undefined}
          state={tone(r.health.average, 85, 60)}
          tip={() => (
            <>
              <TipTitle>Health (average)</TipTitle>
              <p className="tooltip__text">
                Lost to hunger, thirst, cold, exhaustion and illness; recovers when needs are met. Illness is likelier with short water,
                crowding, cold, hunger and age.
              </p>
              <Rows rows={[['Sick now', `${r.health.sick}`], ...r.health.causes.map((c) => ['Risk', c] as const)]} />
            </>
          )}
        />
        <Chip
          icon="stability"
          label="Stability"
          value={r.stability.value === null ? '—' : `${Math.round(r.stability.value)}`}
          state={r.stability.value === null ? undefined : tone(r.stability.value, 65, 45)}
          tip={() => (
            <>
              <TipTitle>Settlement stability</TipTitle>
              <p className="tooltip__text">
                A weighted blend of the settlement's wellbeing. Below 55 no newcomers come; below 30 families start to leave. Measured at
                dawn.
              </p>
              <Rows
                rows={r.stability.components.map((c) => [`${c.label} (×${c.weight})`, pct(c.score), c.score < 0.5 ? 'bad' : c.score < 0.75 ? 'warn' : 'good'] as const)}
              />
            </>
          )}
        />
      </div>

      <Tip
        className="status-bar__time"
        content={() => (
          <>
            <TipTitle>
              {cal.season}, year {cal.year}
            </TipTitle>
            <p className="tooltip__text">
              {
                [
                  'Spring: muddy paths, the fields can be worked again, wild food regrows fastest.',
                  'Summer: warm and thirsty; strong harvests.',
                  'Autumn: the best harvest. Fill the granary and the woodpile for winter.',
                  'Winter: cold and snow; fields nearly fallow, no wild food regrowth, homes burn four times the firewood.',
                ][cal.seasonIndex]
              }
            </p>
            <Rows rows={[['Temperature', `${Math.round(r.temperature)}°C`], ['Day', `${cal.day} of 10`]]} />
          </>
        )}
      >
        <Icon name={SEASON_ICONS[cal.seasonIndex] ?? 'spring'} />
        <span>
          Year {cal.year} · {cal.season} · Day {cal.day}
        </span>
        <span className="status-bar__temp">{Math.round(r.temperature)}°C</span>
        <span className="day-bar" aria-hidden="true">
          <span className="day-bar__fill" style={{ width: `${cal.dayProgress * 100}%` }} />
        </span>
      </Tip>
    </header>
  );
}
