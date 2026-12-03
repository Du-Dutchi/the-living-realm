# The Living Realm

A browser-based, single-player, 16-bit medieval civilisation simulator. **Govern, don't command.**

> Working title. Phase 13 (presentation and atmosphere) — see [ROADMAP.md](ROADMAP.md).

Sound starts with your first click; the ♪ button beside the speed controls sets music and sound volume and can reduce visual effects. Every sprite and sound is on the gallery page: http://localhost:5173/gallery.html.

## Run it locally

Requires Node.js 20.19+ or 22.12+ (developed on Node 26).

```bash
npm install
npm run dev
```

Open http://localhost:5173. Add `?seed=anything` (e.g. `?seed=riverlands`) to get a reproducible world; without it you get a random seed, shown bottom-right.

### Controls
| Input | Action |
|---|---|
| Drag / WASD / arrows | Pan |
| Mouse wheel | Zoom (towards cursor) |
| Minimap click / drag | Travel there |
| H / Home, or ⌂ Home button | Return to the settlement |
| Hover a tile | Inspect its terrain, fertility, resources, buildings and footpaths (unexplored land shows nothing; land out of sight shows when it was last seen) |
| V, or *Sites* on the minimap | Settlement suitability overlay over known land |
| X, or *Trade* on the minimap | Trade overlay: routes, goods carried each way, volume and closures |
| Click a citizen | Observe them: needs, task and reasoning (observation only) |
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

## Docs
- [CLAUDE.md](CLAUDE.md) — permanent vision, rules and standards
- [GAME_DESIGN.md](GAME_DESIGN.md) — design
- [ARCHITECTURE.md](ARCHITECTURE.md) — code structure and decisions
- [BALANCE.md](BALANCE.md) — tuning values
- [ASSETS.md](ASSETS.md) — asset attribution register and art and audio requirements
- [CHANGELOG.md](CHANGELOG.md)
