# Architecture

## Layers

```
┌──────────────────────────── Browser ────────────────────────────┐
│  src/ui  (React HUD, panels)        src/game (Phaser renderer)  │
│        │ reads snapshots                 │ reads state + alpha   │
│        ▼                                 ▼                       │
│  src/state (Zustand store) ◄── publishes ── src/app              │
│                                    (GameSession, SimulationDriver)│
│                                          │ advance(realMs), cmds │
│                                          ▼                       │
│                          src/engine  (headless simulation)       │
└──────────────────────────────────────────────────────────────────┘
```

| Layer | Folder | May depend on | Responsibility |
|---|---|---|---|
| Engine | `src/engine` | nothing outside itself | Deterministic simulation: state, clock, systems |
| Host | `src/app` | engine, state | Creates the session, drives the clock from `requestAnimationFrame`, exposes commands |
| State | `src/state` | engine types | Zustand store of throttled UI snapshots |
| Renderer | `src/game` | engine (read-only) | Phaser canvas, camera, sprites |
| UI | `src/ui` | app, state, engine types | React HUD and management screens |
| Persistence | `src/persistence` | engine | Save/load (IndexedDB) — not yet implemented |
| Audio | `src/audio` | engine events | Soundscape — not yet implemented |

## Data flow per frame

1. `SimulationDriver` (rAF) measures real delta → `simulation.advance(deltaMs)`.
2. `SimulationClock` clamps the delta (≤250 ms), multiplies by speed, and emits N fixed ticks (cap 30/frame; overflow is dropped and an `overload` event fires).
3. For each tick, `Simulation.step()` runs every registered `SimSystem` in order with a `TickContext { tick, dtSeconds, state, rng }`.
4. Phaser's `WorldScene.update()` reads `state` and interpolates entity positions with `clock.alpha`.
5. Every 200 ms (or immediately on pause/speed change) the driver publishes a `SimSnapshot` to Zustand; React re-renders only what changed.

## Simulation clock

- Fixed timestep: 10 ticks per simulated second at 1x (100 ms per tick).
- Speeds: 1x, 2x, 5x, 10x (`SIM_SPEEDS`). Speed multiplies accumulated time, so 10x runs 100 ticks/s with identical per-tick logic — results are speed-independent.
- Pause stops accumulation entirely (no catch-up on resume).
- Calendar: 200 ticks/day, 10 days/season, 4 seasons/year (see BALANCE.md).
- `restore(tick)` exists for save games.

## Engine modules (`src/engine`)

| Module | Status | Purpose |
|---|---|---|
| `core/` | ✅ | `Simulation`, `SimulationClock`, calendar, `EventBus`, seeded `Rng`, noise, shared types |
| `config/` | ✅ | Balance constants (mirrored in BALANCE.md) |
| `world/` | ✅ | Terrain types, `WorldMap` (structure-of-arrays tile data), seeded generator, hydrology, grid utilities, start-site scoring |
| `settlements/` | ✅ basic | Settlement record + name generation; single capital founded at start |
| `resources/` | 🟡 world layer | Resource types (timber, stone, iron, wild food) and placement data; harvesting later |
| `buildings/` | 🟡 basic | Building definitions, placed buildings, occupancy grid; communal hall auto-placed. Planner later |
| `citizens/` | 🟡 placeholder | Citizen entity; placeholder wander system (no pathfinding) |
| `ai/` | ⬜ | Utility AI scoring actions from needs × policy weights |
| `tasks/` | ⬜ | Task board, claiming, reservations |
| `policies/` | ⬜ | Player levers → AI weights / planner thresholds |
| `economy/` | ⬜ | Production chains, consumption, trade, treasury |
| `logistics/` | ⬜ | Stockpiles, hauling, roads |
| `population/` | ⬜ | Births, ageing, deaths, migration |
| `wellbeing/` | ⬜ | Health and happiness |
| `technology/` | ⬜ | Knowledge and unlocks |
| `events/` | ⬜ | Seasonal and random world events |
| `exploration/` | ⬜ | Fog of war, scouting, expansion planner |

Planned modules have a documented `index.ts` stub describing their contract.

## World generation pipeline (`src/engine/world/WorldGenerator.ts`)

1. **Elevation** — 6-octave value-noise fBm, domain-warped; ridged noise adds ranges only where ground is already high; radial+square edge falloff plus a steep border rim. Normalised to 0..1.
2. **Sea level** — 30th-percentile elevation. *Ocean* = sub-sea tiles flood-filled from the border; enclosed sub-sea basins are left for lakes.
3. **Hydrology** (`hydrology.ts`) — priority-flood from ocean/border gives every tile a downstream neighbour (`flowTo`, 4-connected) and a filled elevation. Depressions deeper than `LAKE_MIN_DEPTH` and larger than `LAKE_MIN_SIZE` become **lakes**. Rain-weighted flow accumulation (reverse flood order) marks **rivers** where catchment ≥ `RIVER_FLOW_THRESHOLD`. Because flow follows the flood tree, every river is continuous and reaches a lake, the sea or the map edge — no dead ends, and tributaries merge naturally.
4. **Distances & slope** — multi-source BFS fields (to ocean, land, fresh water); steepest orthogonal slope.
5. **Moisture & fertility** — noise + proximity to water; fertility from moisture, fresh-water proximity, flatness and lowness.
6. **Classification** — sea/shallows by distance to land; lakes; rivers; mountains/hills by land-elevation quantiles; beaches; forest/dense forest from moisture-weighted forest noise; fertile soil; grassland.
7. **Resources** — iron (hills near mountains), stone (hills, foothills), wild food (moist forest edges), timber (forests). One per tile, finite amounts.
8. **Derived** — `moveCost` and `buildSuitability` (terrain base × flatness, zeroed on deposits).

Each layer uses its own sub-seed (`subSeed(seed, layer)`), so tweaking one layer never reshuffles the others. Generation takes ~150–250 ms for 256×256.

`StartSite.ts` scores candidate tiles using BFS distance fields (fresh water, stone) and summed-area tables (fertile, forest, buildable and suitability counts in O(1) per candidate), with hard requirements and a weighted soft score. A deterministic best-compromise fallback guarantees every seed gets a site.

## Rendering & camera (`src/game`)

- **Tilemaps, not a single texture.** `tiles/tileset.ts` procedurally paints a 16 px tileset (11 terrains × 4 variants + 3 resource overlays × 4 variants), padded and edge-extruded to avoid seams at fractional zoom. `WorldScene` builds a terrain tilemap and a sparse resource-overlay tilemap; Phaser culls off-screen tiles.
- **`CameraController`** owns the target centre/zoom and eases towards them (exponential smoothing). Drag is 1:1; keys, minimap and Home glide; wheel zoom keeps the world point under the cursor fixed. Bounds are clamped manually (Phaser bounds fight smoothed zoom). Min zoom fits the whole map. Unit-tested with a fake camera.
- **`CameraBridge`** (owned by `GameSession`) is a tiny event channel between React and Phaser: the scene publishes the visible tile rect (at most once per frame, only when it changes); the minimap draws it on its own canvas without React re-renders; the UI sends `focusTile` / `returnHome` commands.
- **Hover** — the scene writes the hovered tile to the Zustand store only when it changes; `TileInspector` queries `simulation.getTileInfo()`.

## Key decisions

1. **Headless engine enforced by the compiler.** `tsconfig.engine.json` compiles `src/engine` with only the ES library — any DOM/Node/Phaser reference fails `npm run typecheck`. This keeps the path to a Web Worker open.
2. **Driver outside Phaser.** The simulation is not advanced from a Phaser scene's `update`. Phaser is a passive view, so the sim can move to a worker, run headless in tests, or swap renderers.
3. **Session outside React.** `createGameSession()` runs before React mounts, so StrictMode double-effects and re-renders cannot duplicate the simulation.
4. **Throttled snapshots, not live state, for React.** The UI gets an immutable summary at 5 Hz; high-frequency data (positions) stays in the renderer.
5. **Separate RNG streams.** World generation noise is seeded from the seed directly; gameplay uses `createRng(seed ^ const)`. Gameplay changes won't reshape worlds.
6. **Flat typed arrays for the map** (`Uint8Array` terrain, `Float32Array` elevation/moisture) — cheap to serialise, transferable to workers.
7. **Render interpolation** via `clock.alpha` and per-entity `prevX/prevY`, so 10 Hz simulation looks smooth at 60 fps.
8. **TypeScript 5.9** chosen over 7.0 for ecosystem stability at project start; revisit later.
9. **Quantile-based elevation bands** keep land/highland proportions stable across seeds instead of depending on noise luck.
10. **Priority-flood hydrology** instead of "walk downhill from random sources": guarantees coherent, connected rivers and natural lakes in one deterministic pass.
11. **Static world data may be read directly by the renderer/UI** (terrain arrays for tilemaps and the minimap). Mutable entities still go through snapshots/queries.
12. **Rivers are fordable** (walkable, cost 4) until bridges exist, so a river can't cut a settlement off from its land.

## Known limitations

- Placeholder citizens walk in straight lines and can cross lakes; no pathfinding yet.
- Rivers are one tile wide with no bank autotiling; large rivers don't widen yet.
- Resources are static (no harvesting/regrowth yet). No fish resource yet.
- The start-site search can only relax to a compromise; it never regenerates the world.
- The minimap paints terrain once; it will need refreshing when terrain becomes mutable (clearing forest, roads).
- When the browser tab is hidden, `requestAnimationFrame` stops, so the simulation effectively pauses (deliberate for now; a worker + timer could change this).
- No save/load, audio, or management panels yet.
- Phaser is ~1.2 MB minified; it is split into its own chunk.

## Future: Web Worker migration

Move `Simulation` + driver into a worker; post `SimSnapshot`s and a compact render buffer (entity ids + positions as a `Float32Array`) to the main thread each frame. Because the engine is already headless and state is plain data, only `src/app` and `WorldScene`'s data source need to change.
