import { formatCalendar } from '../../engine';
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
        <span className="day-bar" aria-hidden="true">
          <span className="day-bar__fill" style={{ width: `${snapshot.calendar.dayProgress * 100}%` }} />
        </span>
      </div>
      <div className="top-bar__stats">
        <span title="Population">
          Population <strong>{snapshot.population}</strong>
        </span>
      </div>
    </header>
  );
}
