import { useState } from 'react';
import { formatCalendar, tickToCalendar, type ChronicleCategory, type ChronicleEntry, type ChronicleSeverity } from '../../engine';
import { useGameSession } from '../../app/GameSession';
import { useGameStore } from '../../state/gameStore';

type Filter = 'all' | 'positive' | 'warnings' | 'critical';

const FILTERS: ReadonlyArray<readonly [Filter, string]> = [
  ['all', 'All'],
  ['positive', 'Positive'],
  ['warnings', 'Warnings'],
  ['critical', 'Critical'],
];

const MATCH: Readonly<Record<Filter, (s: ChronicleSeverity) => boolean>> = {
  all: () => true,
  positive: (s) => s === 'positive',
  warnings: (s) => s === 'warning',
  critical: (s) => s === 'critical',
};

const CATEGORY_LABEL: Readonly<Record<ChronicleCategory, string>> = {
  founding: 'Founding',
  building: 'Building',
  birth: 'Birth',
  death: 'Death',
  migration: 'Migration',
  population: 'Population',
  shortage: 'Shortage',
  season: 'Season',
  achievement: 'Achievement',
  policy: 'Policy',
  discovery: 'Discovery',
  expedition: 'Expedition',
  expansion: 'Expansion',
  trade: 'Trade',
  knowledge: 'Knowledge',
  hazard: 'Hazard',
  history: 'History',
};

/** The civilisation chronicle, newest first, grouped by season, with severity and category filters. */
export function ChroniclePanel() {
  const session = useGameSession();
  useGameStore((s) => s.snapshot?.tick);
  const [filter, setFilter] = useState<Filter>('all');
  const [hideRoutine, setHideRoutine] = useState(false);
  const entries = session.simulation.getChronicle();
  const counts: Record<Filter, number> = { all: entries.length, positive: 0, warnings: 0, critical: 0 };
  for (const e of entries) {
    if (e.severity === 'positive') counts.positive++;
    if (e.severity === 'warning') counts.warnings++;
    if (e.severity === 'critical') counts.critical++;
  }
  const routine: ReadonlySet<ChronicleCategory> = new Set(['birth', 'migration', 'building', 'season']);
  const shown = entries.filter((e) => MATCH[filter](e.severity) && !(hideRoutine && routine.has(e.category))).reverse();

  // Group by year and season.
  const groups: Array<{ key: string; label: string; items: ChronicleEntry[] }> = [];
  for (const e of shown) {
    const cal = tickToCalendar(e.tick);
    const key = `${cal.year}-${cal.seasonIndex}`;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(e);
    else groups.push({ key, label: `Year ${cal.year} · ${cal.season}`, items: [e] });
  }

  return (
    <div className="chronicle">
      <div className="filters" role="group" aria-label="Filter the chronicle">
        {FILTERS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`btn btn--small filter filter--${id} ${filter === id ? 'is-active' : ''}`}
            onClick={() => setFilter(id)}
            aria-pressed={filter === id}
          >
            {label} <span className="filter__count">{counts[id]}</span>
          </button>
        ))}
        <label className="toggle">
          <input type="checkbox" checked={hideRoutine} onChange={(e) => setHideRoutine(e.currentTarget.checked)} /> Hide routine
        </label>
      </div>
      {groups.length === 0 && <p className="dim">Nothing recorded yet{filter !== 'all' ? ' for this filter' : ''}.</p>}
      {groups.map((g) => (
        <section key={g.key} className="chronicle__group">
          <h3 className="chronicle__season">{g.label}</h3>
          <ol className="chronicle__list">
            {g.items.map((e) => (
              <li key={e.id} className={`entry entry--${e.severity}`}>
                <div className="entry__head">
                  <span className="entry__category">{CATEGORY_LABEL[e.category]}</span>
                  <span className="entry__date dim">{formatCalendar(tickToCalendar(e.tick)).split(' · ').pop()}</span>
                </div>
                {e.location ? (
                  <button type="button" className="entry__title link" onClick={() => e.location && session.camera.focusTile(e.location.x, e.location.y)} title="Show on the map">
                    {e.title}
                  </button>
                ) : (
                  <div className="entry__title">{e.title}</div>
                )}
                {e.detail && <div className="entry__detail dim">{e.detail}</div>}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
