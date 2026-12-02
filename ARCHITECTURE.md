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
| `world/` | ✅ basic | Terrain types, `WorldMap` (flat typed arrays), seeded generator, start-site finder |
| `settlements/` | ✅ basic | Settlement record + name generation; single capital founded at start |
| `citizens/` | 🟡 placeholder | Citizen entity; placeholder wander system (no pathfinding) |
| `ai/` | ⬜ | Utility AI scoring actions from needs × policy weights |
| `tasks/` | ⬜ | Task board, claiming, reservations |
| `policies/` | ⬜ | Player levers → AI weights / planner thresholds |
| `resources/` | ⬜ | Resource types and physical nodes |
| `buildings/` | ⬜ | Definitions, autonomous planner, construction |
| `economy/` | ⬜ | Production chains, consumption, trade, treasury |
| `logistics/` | ⬜ | Stockpiles, hauling, roads |
| `population/` | ⬜ | Births, ageing, deaths, migration |
| `wellbeing/` | ⬜ | Health and happiness |
| `technology/` | ⬜ | Knowledge and unlocks |
| `events/` | ⬜ | Seasonal and random world events |
| `exploration/` | ⬜ | Fog of war, scouting, expansion planner |

Planned modules have a documented `index.ts` stub describing their contract.

## Key decisions

1. **Headless engine enforced by the compiler.** `tsconfig.engine.json` compiles `src/engine` with only the ES library — any DOM/Node/Phaser reference fails `npm run typecheck`. This keeps the path to a Web Worker open.
2. **Driver outside Phaser.** The simulation is not advanced from a Phaser scene's `update`. Phaser is a passive view, so the sim can move to a worker, run headless in tests, or swap renderers.
3. **Session outside React.** `createGameSession()` runs before React mounts, so StrictMode double-effects and re-renders cannot duplicate the simulation.
4. **Throttled snapshots, not live state, for React.** The UI gets an immutable summary at 5 Hz; high-frequency data (positions) stays in the renderer.
5. **Separate RNG streams.** World generation noise is seeded from the seed directly; gameplay uses `createRng(seed ^ const)`. Gameplay changes won't reshape worlds.
6. **Flat typed arrays for the map** (`Uint8Array` terrain, `Float32Array` elevation/moisture) — cheap to serialise, transferable to workers.
7. **Render interpolation** via `clock.alpha` and per-entity `prevX/prevY`, so 10 Hz simulation looks smooth at 60 fps.
8. **TypeScript 5.9** chosen over 7.0 for ecosystem stability at project start; revisit later.

## Known limitations (Phase 1)

- Placeholder citizens walk in straight lines and can cross water diagonally; no pathfinding yet.
- The terrain is a single 2048×2048 canvas texture. Fine for 128×128 tiles; larger maps will need chunked tilemaps.
- When the browser tab is hidden, `requestAnimationFrame` stops, so the simulation effectively pauses (deliberate for now; a worker + timer could change this).
- No save/load, audio, or management panels yet.
- Phaser is ~1.2 MB minified; it is split into its own chunk.

## Future: Web Worker migration

Move `Simulation` + driver into a worker; post `SimSnapshot`s and a compact render buffer (entity ids + positions as a `Float32Array`) to the main thread each frame. Because the engine is already headless and state is plain data, only `src/app` and `WorldScene`'s data source need to change.
