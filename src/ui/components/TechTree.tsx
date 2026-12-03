import { useMemo, useState } from 'react';
import { useGameSession } from '../../app/GameSession';
import { TECH_CATEGORIES, type TechView } from '../../engine';
import { useGameStore } from '../../state/gameStore';

const CARD_W = 150;
const CARD_H = 48;
const COL_GAP = 34;
const ROW_GAP = 10;
const HEAD_H = 46;
const AGE_GAP = 18;

const STATE_LABEL: Readonly<Record<TechView['state'], string>> = {
  researched: 'Known',
  researching: 'Researching',
  available: 'Available',
  locked: 'Locked',
  planned: 'Planned',
};

interface Placed {
  readonly tech: TechView;
  readonly x: number;
  readonly y: number;
}

/**
 * The whole technology tree: one band per historical age, prerequisites
 * drawn as lines, every card coloured by its state. Technologies inside an
 * age that need another of the same age sit one column further right.
 */
export function TechTree() {
  const open = useGameStore((s) => s.techTreeOpen);
  const setOpen = useGameStore((s) => s.setTechTree);
  useGameStore((s) => (open ? Math.floor((s.snapshot?.tick ?? 0) / 20) : 0));
  const session = useGameSession();
  const [selected, setSelected] = useState<string | null>(null);
  const r = open ? session.simulation.getProgressReport() : null;
  const techs = r?.techs ?? [];
  const layoutKey = techs.map((t) => t.id).join(',');

  const layout = useMemo(() => {
    const byId = new Map(techs.map((t) => [t.id, t]));
    const depth = new Map<string, number>();
    const depthOf = (t: TechView): number => {
      const known = depth.get(t.id);
      if (known !== undefined) return known;
      let d = 0;
      for (const req of t.requires) {
        const p = byId.get(req.id);
        if (p && p.ageNumber === t.ageNumber) d = Math.max(d, depthOf(p) + 1);
      }
      depth.set(t.id, d);
      return d;
    };
    const placed: Placed[] = [];
    const bands: Array<{ age: number; name: string; x: number; w: number }> = [];
    let x = 0;
    let height = 0;
    for (let age = 1; age <= 5; age++) {
      const list = techs.filter((t) => t.ageNumber === age);
      if (list.length === 0) continue;
      const cols = Math.max(...list.map(depthOf)) + 1;
      for (let c = 0; c < cols; c++) {
        const col = list
          .filter((t) => depthOf(t) === c)
          .sort((a, b) => TECH_CATEGORIES.indexOf(a.category) - TECH_CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name));
        col.forEach((t, i) => {
          const y = HEAD_H + i * (CARD_H + ROW_GAP);
          placed.push({ tech: t, x: x + c * (CARD_W + COL_GAP), y });
          height = Math.max(height, y + CARD_H);
        });
      }
      const w = cols * CARD_W + (cols - 1) * COL_GAP;
      bands.push({ age, name: list[0]?.ageName ?? '', x, w });
      x += w + COL_GAP + AGE_GAP;
    }
    return { placed, bands, width: x - COL_GAP - AGE_GAP, height: height + 10 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey]);

  if (!open || !r) return null;
  const at = new Map(layout.placed.map((p) => [p.tech.id, p]));
  // The cards move with live state; positions come from the memoised layout.
  const live = new Map(techs.map((t) => [t.id, t]));
  const sel = selected ? live.get(selected as TechView['id']) : undefined;

  return (
    <div className="techtree-backdrop" role="dialog" aria-label="Technology tree">
      <div className="techtree panel">
        <header className="techtree__head">
          <h2>Technology tree</h2>
          <span className="small dim">
            Age {r.age.numeral} · {r.age.name} · {r.knowledge} knowledge · {r.knowledgePerDay}/day
            {r.research ? ` · researching ${r.research.tech.name}` : ''}
          </span>
          <span className="techtree__legend small">
            {(['researched', 'researching', 'available', 'locked', 'planned'] as const).map((s) => (
              <span key={s} className={`techtree__key tech-card--${s}`}>
                {STATE_LABEL[s]}
              </span>
            ))}
          </span>
          <button type="button" className="btn btn--small" onClick={() => setOpen(false)} aria-label="Close" title="Close (Esc)">
            ✕
          </button>
        </header>
        <div className="techtree__body">
          <div className="techtree__scroll">
            <div className="techtree__canvas" style={{ width: layout.width, height: layout.height }}>
              {layout.bands.map((b) => (
                <div
                  key={b.age}
                  className={`techtree__band ${b.age === r.age.number ? 'is-current' : b.age > r.age.number ? 'is-future' : ''}`}
                  style={{ left: b.x - 8, width: b.w + 16, height: layout.height }}
                >
                  <div className="techtree__band-title">
                    Age {r.ages[b.age - 1]?.numeral} · {b.name}
                  </div>
                  <div className="techtree__band-sub dim">{r.ages[b.age - 1]?.focus}</div>
                </div>
              ))}
              <svg className="techtree__lines" width={layout.width} height={layout.height}>
                {layout.placed.flatMap((p) =>
                  p.tech.requires.map((req) => {
                    const from = at.get(req.id);
                    if (!from) return null;
                    const x1 = from.x + CARD_W;
                    const y1 = from.y + CARD_H / 2;
                    const x2 = p.x;
                    const y2 = p.y + CARD_H / 2;
                    const mid = x2 - COL_GAP / 2;
                    const t = live.get(p.tech.id);
                    const lit = req.known || (t?.requires.find((q) => q.id === req.id)?.known ?? false);
                    const hot = selected === p.tech.id || selected === req.id;
                    return (
                      <path
                        key={`${req.id}-${p.tech.id}`}
                        d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`}
                        className={`techtree__line ${lit ? 'is-lit' : ''} ${hot ? 'is-hot' : ''}`}
                      />
                    );
                  }),
                )}
              </svg>
              {layout.placed.map((p) => {
                const t = live.get(p.tech.id) ?? p.tech;
                const pct = t.cost > 0 ? Math.min(100, (t.points / t.cost) * 100) : 0;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`tech-card tech-card--${t.state} ${selected === t.id ? 'is-selected' : ''}`}
                    style={{ left: p.x, top: p.y, width: CARD_W, height: CARD_H }}
                    onClick={() => setSelected(selected === t.id ? null : t.id)}
                    title={`${t.name} — ${STATE_LABEL[t.state]}`}
                  >
                    <span className="tech-card__name">{t.name}</span>
                    <span className="tech-card__meta">
                      {t.categoryName} · {t.state === 'planned' ? 'planned' : t.state === 'researched' ? 'known' : `${t.cost}`}
                      {t.priority === 1 && t.state === 'available' ? ' · next' : ''}
                    </span>
                    {(t.state === 'researching' || (t.points > 0 && t.state !== 'researched')) && (
                      <span className="tech-card__progress" style={{ width: `${pct}%` }} />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <aside className="techtree__detail">
            {sel ? (
              <>
                <h3>{sel.name}</h3>
                <p className="small">
                  <span className={`techtree__key tech-card--${sel.state}`}>{STATE_LABEL[sel.state]}</span> · {sel.categoryName} · Age{' '}
                  {r.ages[sel.ageNumber - 1]?.numeral} ({sel.ageName})
                </p>
                <p className="small">
                  <strong>Benefit:</strong> {sel.benefit}
                </p>
                {sel.planned && (
                  <p className="small planned-note">
                    <strong>Planned:</strong> {sel.planned} It is shown so the road ahead is clear, but cannot be researched yet.
                  </p>
                )}
                <p className="small">
                  <strong>Cost:</strong> {sel.cost} knowledge
                  {sel.state !== 'researched' && sel.points > 0 ? ` (${Math.floor(sel.points)} studied)` : ''}
                </p>
                <p className="small">
                  <strong>Needs:</strong>{' '}
                  {sel.requires.length === 0
                    ? 'nothing but its age'
                    : sel.requires.map((q, i) => (
                        <span key={q.id} className={q.known ? 'tech-gain' : 'tech-cost'}>
                          {i > 0 ? ', ' : ''}
                          {q.name}
                          {q.known ? ' ✓' : ''}
                        </span>
                      ))}
                </p>
                <p className="small">
                  <strong>Age:</strong> {sel.ageNumber <= r.age.number ? 'reached' : `needs the ${sel.ageName}`}
                </p>
                {sel.lockedBecause && <p className="small dim">{sel.lockedBecause}.</p>}
                {sel.state === 'available' && sel.priority !== null && (
                  <p className="small dim">
                    The scholars rank it #{sel.priority} by the council&apos;s priorities; raise its field&apos;s policy to bring it forward.
                  </p>
                )}
              </>
            ) : (
              <>
                <h3>How research works</h3>
                <p className="small">
                  Scholars at the communal hall and in scriptoria turn study into knowledge; daily work adds a little more. They work on one
                  technology at a time, choosing the cheapest, most wanted one: each field follows a policy (Food Production for
                  agriculture, Industry for crafts, Trade and Taxation for commerce, Housing for civic life, Infrastructure for engineering,
                  Research for learning).
                </p>
                <p className="small">
                  A new age opens its technologies only once it is proclaimed, and proclaiming needs measured achievements: people, food,
                  output, stability, knowledge, roads and the previous age&apos;s technologies.
                </p>
                <p className="small dim">Select a card for its details.</p>
              </>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
