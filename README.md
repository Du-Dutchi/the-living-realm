# The Living Realm

A browser-based, single-player, 16-bit medieval civilisation simulator. **Govern, don't command.**

> Working title. Phase 4 (government policy) — see [ROADMAP.md](ROADMAP.md).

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
| Hover a tile | Inspect its terrain, fertility, resources, buildings and footpaths |
| Click a citizen | Observe them: needs, task and reasoning (observation only) |
| ◀ ▶ in the inspector / F / Esc | Cycle citizens / centre on them / close |
| Governance panel — G (Policies) / B (Development) / P (Settlement) | Policy sliders and presets; what the settlement plans to build and why; stability, wellbeing, population and history |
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
- [CHANGELOG.md](CHANGELOG.md)
