import { useState } from 'react';

/** A short illustrated guide: how the game is played, one idea per page. */
const PAGES: ReadonlyArray<{ title: string; body: readonly string[] }> = [
  {
    title: 'Leading the settlement',
    body: [
      'You are the realm’s government, not its foreman. Citizens decide for themselves what to do: gather, farm, build, rest, eat, keep warm.',
      'You never move a person. You decide what to build and where (B opens the build catalog), and citizens carry every log, stone and sack by hand to raise it.',
      'Your levers are buildings, policies, emergency measures, the charters of each new age, and where to found new settlements.',
    ],
  },
  {
    title: 'Looking around',
    body: [
      'Drag the map or use W A S D to pan; scroll to zoom; H returns home. The minimap (bottom right) jumps anywhere you have explored.',
      'Click a citizen to follow them and see why they chose what they are doing. Hover a tile for its details.',
      'Space pauses; 1–4 set the speed. The simulation keeps the same pace whatever your frame rate.',
    ],
  },
  {
    title: 'Building',
    body: [
      'Press B (or the Build button) for the build catalog. Pick a building, then click the map: green means it may go there, red says why not. Shift-click places several; right click or Esc stops.',
      'Paths lead the catalog: a dirt path is free, a wooden path costs wood and a stone path stone, and each grade is quicker to walk. Pick one and drag across the map to lay it.',
      'An ordered building waits until its whole bill of timber and stone is in store, then citizens haul it to the site and build. The build queue decides which project goes first.',
      'Click any building to manage it: move it up the queue, cancel it (materials come back), or pull down a finished one for half its cost. The council marks what it thinks is needed with a !.',
    ],
  },
  {
    title: 'Policies',
    body: [
      'Open Government (G). Each policy is a priority from 0 to 100: food production, gathering, housing, infrastructure, exploration, research and more as they are unlocked.',
      'Priorities are shared out: raising one draws people from the others. Survival always comes first; policies only weigh work.',
      'Presets (Survival, Balanced, Growth …) are good starting points.',
    ],
  },
  {
    title: 'The council',
    body: [
      'Advisors (top right) watch food, housing, health, materials and stability, and explain each concern with the figures behind it.',
      'Their advice names the policy or measure that would help; you decide. Dismiss a concern to quiet it for a few days.',
      'The chronicle (C) records the realm’s history: births, deaths, discoveries, ages and disasters.',
    ],
  },
  {
    title: 'Growing the realm',
    body: [
      'A stable, well-fed settlement grows: families form, children are born, newcomers arrive.',
      'Explore (raise Exploration) to chart land, then found new settlements (N, or the Settlements panel) once the council judges the realm ready.',
      'Settlements with markets trade along roads that grow from use.',
    ],
  },
  {
    title: 'Ages and research',
    body: [
      'Scholars and daily work build knowledge; research follows your priorities (Technology, T).',
      'Each new age is earned with real achievements: people, food, stability, roads and technologies. When you proclaim it, you choose one of two charters, and the other is closed for good.',
    ],
  },
  {
    title: 'Hazards',
    body: [
      'Droughts, floods, fires, disease, famine, unrest and more grow out of conditions, and the Hazards panel (Z) shows every risk with its causes.',
      'Nothing strikes without warning. Fix the causes, or order a temporary emergency measure, each with its price.',
      'Difficulty (in New game and the Hazards panel) sets how often and how hard events strike.',
    ],
  },
  {
    title: 'Scars and Raid Parties',
    body: [
      'Scars spread red vines and release Red Ones. Red Bugs patrol the vines. Towers attack hostiles within sight and range.',
      'Starting in Year 3, corruption gains 25% of its starting health, damage, and spread or spawn rate every two years.',
      'Raise a Raid Party in the Settlement panel (O). Left-click a member or drag to select several parties. Right-click the ground to move or an enemy in range to focus it. Raiders hold their position and attack automatically once they arrive. Their needs pause until you disband them. Middle-drag or use W A S D to pan.',
      'Sealing the Scar stops new growth. Disband the party to send its members back to work. Peaceful difficulty keeps new Scars from opening.',
    ],
  },
  {
    title: 'Saving',
    body: [
      'The game autosaves every few in-game days (Settings) and when you quit to the menu. Esc opens the game menu to save, load or export.',
      'Exported .realm files can be imported on any computer. A damaged save is detected, and the previous version of that slot is offered instead.',
    ],
  },
];

export function Tutorial() {
  const [page, setPage] = useState(0);
  const p = PAGES[page] ?? PAGES[0];
  if (!p) return null;
  return (
    <div className="tutorial">
      <h3>
        {page + 1}. {p.title}
      </h3>
      {p.body.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <div className="tutorial__nav">
        <button type="button" className="btn btn--small" disabled={page === 0} onClick={() => setPage(page - 1)}>
          ‹ Back
        </button>
        <span className="dim small">
          {page + 1} / {PAGES.length}
        </span>
        <button type="button" className="btn btn--small" disabled={page === PAGES.length - 1} onClick={() => setPage(page + 1)}>
          Next ›
        </button>
      </div>
    </div>
  );
}
