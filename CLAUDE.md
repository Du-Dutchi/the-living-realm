# CLAUDE.md — The Living Realm

Permanent guidance for anyone (human or AI) working on this codebase. Read this first. Keep it current.

## Vision

**The Living Realm** (working title) is a browser-based, single-player, 16-bit medieval civilisation simulator. Top-down, zoomed-out, real-time. Inspired by Age of Empires II, The Settlers, Banished and Foundation.

**Design philosophy: "Govern, don't command."**
The player sets *policies* and decides *what to build and where* (the build catalog); autonomous citizens decide what to do, and carry and build everything by hand. The player never selects, moves or assigns individual citizens. The realm should feel alive, develop organically from its geography, and keep running without constant input — relaxing to watch, challenging to master.

**Priorities:** economic development and governance first. Warfare is secondary (security, banditry, defence) and must never become the core loop.

## Non-negotiable gameplay constraints

1. Citizens work autonomously. Selection boxes and map orders apply to Raid Parties. The player orders buildings from the build catalog, and citizens do the construction.
2. Citizens act through **utility-based AI**. Policies change utility weights and planner thresholds — they never override survival needs (food, warmth, rest, safety).
3. The player orders buildings (what, where, and in which order); the settlement planner advises on what is needed. Citizens raise every building through the construction life cycle.
4. Resources **physically exist** in the world and must be physically carried. No global magic stockpile.
5. Expansion (new settlements) is earned through prosperity and stability.
6. Settlements develop according to their geography (rivers, forests, hills, coast).
7. Every seed produces a different, reproducible world.
8. The simulation must keep running sensibly with zero player input.

## Tech stack

Phaser 3 (rendering/camera) · React 19 (management UI) · TypeScript (strict) · Vite · Zustand (UI state) · Vitest · IndexedDB via `idb` (saves, later) · Web Workers (later, for the sim).

## Architecture rules

See ARCHITECTURE.md for detail. The rules that must never be broken:

- **`src/engine` is headless.** No imports from Phaser, React, Zustand, `src/game`, `src/ui`, `src/app`; no DOM, `window`, `performance`, `console`, timers. Enforced by `tsconfig.engine.json` (ES lib only) — `npm run typecheck` fails if violated.
- **Determinism.** All engine randomness goes through a seeded `Rng` from `TickContext`/the simulation. Never `Math.random()` or wall-clock time in the engine. Same seed + same inputs ⇒ same history.
- **Fixed timestep.** Systems advance in whole ticks (`TIME.TICKS_PER_SECOND`). Speed changes run *more ticks*, never bigger ticks. Systems must not read real time.
- **Rendering is read-only.** Phaser scenes read `simulation.state` and `clock.alpha`; they never mutate state or advance the clock.
- **UI talks through the session.** React reads throttled `SimSnapshot`s from the Zustand store and sends commands via `GameSession`. React never holds references to mutable entities.
- **Data-driven balance.** Gameplay numbers live in `src/engine/config/` and are mirrored in BALANCE.md. No magic numbers inside systems.
- **Systems are ordered, single-purpose and implement `SimSystem`.** Register them in `Simulation` in explicit order.
- Prefer flat typed arrays / plain objects for state so it stays serialisable and worker-transferable. No classes with hidden state inside `SimulationState`.
- **World generation is deterministic per layer.** Each noise layer gets its own `subSeed(seed, layer)`; add new layers with a new layer id rather than reusing one, so existing seeds keep their geography.
- **Test 65k-tile invariants by collecting violations** and asserting once — per-tile `expect()` is far too slow.
- **Citizen AI rules.** New behaviours are new options in `evaluateOptions` with named factors (so the inspector can explain them). Policies may only multiply work (including scouting) scores — never survival options. Tasks held by another citizen must never be scored. Work that spans several steps should be committed and only interruptible by a critical need.
- **Never path-find per frame.** Request a path once per journey leg through `ctx.services.paths` (cached + budgeted), handle `deferred` by waiting a tick, and `unreachable` by giving up/cooling down the task.
- **World changes go through `harvestTile`** (or a similar helper) that bumps `state.mapRevision` and pushes the tile onto `state.changes`; renderers read the change log (`tileChangesSince`) rather than scanning the map.
- **Respect the fog.** Player-facing queries and UI must not reveal unexplored tiles, and must not show live activity on explored tiles out of sight (`getTileVisibility`). Suitability and advice use explored land only.
- **Renderers see a `WorldView` and use a `Projection`.** They never take the `Simulation`, never do tile↔pixel maths inline (no `TILE_SIZE` arithmetic outside `src/game/projection` and the classic art painters), and never call a mutating engine function. `renderIndependence.test.ts` must keep passing.
- **Individual selection is observation only.** Move and attack orders apply to a Raid Party as a group.
- **The player orders buildings; the planner advises.** Player orders go through `planning/placement.ts` (`checkPlacement` explains every refusal, `orderBuilding`, `cancelProject`, `demolishBuilding`, `moveProject`). The planner places buildings itself only when `planning.autoBuild` is on (headless tests, soaks and benchmarks: `new Simulation({ autoBuild: true, … })`). Every building goes through the construction life cycle, in build-queue order (`Building.order`). Never start construction without reserving the full bill of materials through `reserveSite`. Materials move only in citizens' hands (haul tasks). New building types are entries in `config/buildings.ts`.
- **Needs must count projects in progress** (planned and under construction), so the planner never answers (or advises on) the same shortage twice.
- **Stock that is reserved is not available.** Use `availableGood` (stockpile minus reservations) whenever deciding whether goods can be used.
- **Footprint changes invalidate routes through them** (`paths.invalidateTiles`); cost-only changes such as footpaths rely on cache expiry.
- **Remove citizens only through `population.removeCitizen`** (death or departure) so tasks, cargo, households, partners and counters stay consistent.
- **Every stock change goes through the ledger** (`depositGoods`, `consumeGoods`, `recordUse`; `takeGoods`/`returnGoods` only for hauling transfers). The conservation test (stock + in-transit = start + produced − consumed) must keep passing.
- **Seasonal values are per-season tables in `config/balance.ts`**, read with `bySeason(table, tick)`. Never branch on season names in systems.
- **Player-facing text explains causes.** Advisors and tooltips say *why* (with the figures) and what policy could help. New advisor rules need hysteresis (`active` → a safer exit threshold) and must not fire every review.
- **The chronicle records transitions.** Use `chronicle()` for one-off events and `track()` flags for conditions (start/end only).
- **Never fake unavailable systems in the UI.** Show them locked with their real unlock requirement.
- **Policies are data.** Add or change policies in `policies/registry.ts` (`POLICY_DEFS`, `LABOUR_POLICY`); gate them on a `Feature` and flip it on in `IMPLEMENTED_FEATURES` only when the system exists. The AI must read `state.policies.effective` (eased), never raw slider values, so changes stay gradual. Normalise over available policies only.

- **Anything that can change outcomes is saved state.** Caches that influence results (who has company, cached paths, work lists) live in `SimulationState` or are exported with it; a loaded game must continue bit-identically (`persistence.test.ts` checks this). Pure derived caches (memoised lookups) may stay outside.
- **Saves are versioned.** Changing the saved shape means bumping `SAVE_VERSION` and adding a migration in `engine/persistence`.
- **The engine never reads the clock.** Timing for the debug overlay comes from a host-supplied `timer`; save timestamps come from the host.

## Coding standards

- TypeScript strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes`. No `any`; avoid non-null `!` — handle `undefined`.
- Use `as const` objects + union types instead of TS `enum`.
- `import type` for type-only imports (`verbatimModuleSyntax`).
- Small modules; each engine folder exposes its API through `index.ts`.
- Every engine system gets unit tests, including a determinism test where relevant.
- Comment *why*, not *what*. Doc-comment every exported engine type/function.
- British English in player-facing text (civilisation, colour, centre).
- Before finishing any task: `npm run typecheck`, `npm test`, run the game and look at it.

## Presentation rules

- **All assets are original or properly licensed and listed in ASSETS.md** before they are added. Never add an asset of unknown origin.
- **Keep the art direction:** 16 px tiles, 12 × 16 people, light from the upper left, nearest-neighbour filtering, warm natural palette.
- **Presentation never touches the simulation** and never reveals the fog: lights, smoke and sounds come only from visible tiles.
- **Effects must stay cheap:** one emitter per particle type, sources rebuilt on a timer (not per frame), hidden rather than transparent overlays, and a 'reduced' path for every effect.

## Documentation duties

Update with every meaningful change:
- **CHANGELOG.md** — what changed (Keep a Changelog style).
- **ROADMAP.md** — tick off / re-plan phases.
- **ARCHITECTURE.md** — new modules, data flow changes, decisions.
- **GAME_DESIGN.md** — mechanics and design decisions.
- **BALANCE.md** — any tuning constant added or changed.

## Commands

```
npm install        # once
npm run dev        # dev server at http://localhost:5173 (add ?seed=anything)
                   # controls: drag/WASD pan, wheel zoom, H home, Space pause, 1–4 speed,
                   # click citizen to observe (F centre, Esc close), G governance panel
                   # art and sound gallery at http://localhost:5173/gallery.html
npm run typecheck  # app + headless-engine checks
npm run perf       # benchmarks (tick cost by population, save/load) + CPU profile
npm test           # Vitest
npm run build      # typecheck + production bundle in dist/
```
