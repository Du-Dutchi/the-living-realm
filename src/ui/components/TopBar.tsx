import { ALL_GOODS, GOOD_NAMES, formatCalendar } from '../../engine';
import { useGameStore } from '../../state/gameStore';

export function TopBar() {
  const snapshot = useGameStore((s) => s.snapshot);
  if (!snapshot) return null;

  return (
    <header className="top-bar panel">
      <h1 className="title">The Living Realm</h1>
      <div className="top-bar__centre">
        <span className="settlement-name">{snapshot.settlementName}</span>
        <span className="calendar">{formatCalendar(snapshot.calendar)}</span>
        <span className="temperature" title="Air temperature">
          {Math.round(snapshot.temperature)}°C
        </span>
        <span className="day-bar" aria-hidden="true">
          <span className="day-bar__fill" style={{ width: `${snapshot.calendar.dayProgress * 100}%` }} />
        </span>
      </div>
      <div className="top-bar__stats">
        {ALL_GOODS.map((good) => (
          <span key={good} className={`good good--${good}`} title={`${GOOD_NAMES[good]} in communal storage`}>
            {GOOD_NAMES[good]} <strong>{Math.floor(snapshot.stockpile[good])}</strong>
          </span>
        ))}
        <span title="Population">
          Pop. <strong>{snapshot.population}</strong>
        </span>
        {snapshot.metrics && (
          <span title="Settlement stability (P for details)">
            Stability <strong>{Math.round(snapshot.metrics.stability)}</strong>
          </span>
        )}
      </div>
    </header>
  );
}
