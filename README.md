# The Living Realm

A browser-based, single-player, 16-bit medieval civilisation simulator. **Govern, don't command.**

> Working title. Phase 14 (optimisation, saves, menus and QA) — see [ROADMAP.md](ROADMAP.md) and the release assessment in [RELEASE.md](RELEASE.md).

The game opens on a main menu: start a new realm (choose a seed and difficulty), continue, or load a save. Saves live in your browser (IndexedDB); export them as `.realm` files to keep a copy. Esc or ☰ opens the in-game menu; F3 shows the debug overlay.

Sound starts with your first click; the ♪ button beside the speed controls sets music and sound volume and can reduce visual effects. Every sprite and sound is on the gallery page: http://localhost:5173/gallery.html.

## Run it locally

Requires Node.js 20.19+ or 22.12+ (developed on Node 26).

```bash
npm install
npm run dev
```

Open http://localhost:5173. Add `?seed=anything` (e.g. `?seed=riverlands`) to get a reproducible world; without it you get a random seed, shown bottom-right.

### Windows playtest

Run `npm run desktop:package`, then open `out/The Living Realm-win32-x64/The Living Realm.exe`. Keep the executable with the rest of its folder when sharing the build. The packaged game runs offline and includes its own runtime.

Choose **Playtest · The First Scar** from the main menu. Wilton starts paused with an established village and a Scar sighting in the Chronicle. Build a defense and send a Raid Party to seal the Scar. The encounter can be saved and loaded like any other realm.

Desktop saves live in the Windows app profile, separate from the browser's saves. Use the save list to export or import `.realm` files when moving between the two.

### Controls
| Input | Action |
|---|---|
| Drag / WASD / arrows | Pan |
| R while placing a building | Rotate the preview by 90° |
| I with the Build menu open | Toggle diagonal guides and diagonal path strokes |
| Mouse wheel | Zoom (towards cursor) |
| Minimap click / drag | Travel there |
| H / Home, or ⌂ Home button | Return to the settlement |
| Hover a tile | Inspect its terrain, fertility, resources, buildings and footpaths (unexplored land shows nothing; land out of sight shows when it was last seen) |
| V, or *Sites* on the minimap | Settlement suitability overlay over known land |
| X, or *Trade* on the minimap | Trade overlay: routes, goods carried each way, volume and closures |
| Click a citizen | Observe them: needs, task and reasoning (observation only) |
| Right-click a management panel section | Choose **Info** for its full report |
| Settlement (O) → Raise party | Muster one quarter of that settlement's population |
| Left-click a raid member or drag a box | Select one or more Raid Parties |
| Right-click the map with a raid selected | Move or attack visible corruption |
| Middle-drag | Pan while a Raid Party is raised |
| ◀ ▶ in the inspector / F | Cycle citizens / centre on them |
| G · O · P · R · E · T · Z · M · C (or the dock on the left) | Panels: Government, Settlement, Population, Resources, Economy, Technology, Hazards, World map, Chronicle |
| Esc | Close the open panel, then the citizen inspector |
| Hover any figure in the status bar or a panel | A tooltip explains what it means and what drives it |
| Council (top right) | Advisors' concerns: why, and what to do; *Review* jumps to the policy, *Dismiss* silences it for a few days |
| Space | Pause / resume |
| 1 · 2 · 3 · 4 | 1x · 2x · 5x · 10x speed |

## Scripts
| Script | Purpose |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run typecheck` | Type-check the app and the headless engine boundary |
| `npm test` | Unit tests (Vitest) |
| `npm run check` | Typecheck + tests |
| `npm run build` | Typecheck + production build to `dist/` |
| `npm run preview` | Serve the production build |

## Benchmarks

`npm run perf` times the simulation at 12 to 800 citizens, times saving and loading, and writes a CPU profile (`realm.cpuprofile`). It is not part of `npm test`.

## Docs
- [CLAUDE.md](CLAUDE.md) — permanent vision, rules and standards
- [GAME_DESIGN.md](GAME_DESIGN.md) — design
- [ARCHITECTURE.md](ARCHITECTURE.md) — code structure and decisions
- [BALANCE.md](BALANCE.md) — tuning values
- [ASSETS.md](ASSETS.md) — asset attribution register and art and audio requirements
- [RELEASE.md](RELEASE.md) — release readiness, test coverage, performance and known limitations
- [CHANGELOG.md](CHANGELOG.md)
