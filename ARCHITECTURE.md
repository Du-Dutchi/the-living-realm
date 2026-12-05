# Architecture

The isometric and classic renderers share a read-only projection for corruption effects and map picking. Raid orders sent by the world scene are relayed through the UI store to the game session. Save format 7 adds Scar, corruption, and raid state. Existing saves receive the usual grace period before their first Scar.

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
| Persistence | `src/persistence` | engine | Save slots in IndexedDB, autosave, export/import (Phase 14) |
| Audio | `src/audio` | engine types | Procedural music and ambience (Phase 13) |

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
| `settlements/` | ✅ basic | Settlement record + name generation; pooled stockpile, ledger, deposit/take/return helpers |
| `resources/` | ✅ | Resource types and placement data; goods (food, wood, stone, tools) |
| `buildings/` | ✅ | Placed buildings, life-cycle stages, construction state (`kind`: build, repair, upgrade, demolish), occupancy, door finding, capacities. Levels: `level` and a pending `upgradeOrder`; every stat that changes with level goes through `bedsOf`, `storageOf`, `waterOf`, `rateOf` and `ranchCapacityOf`; `upgradeCost`, `workLabel`, `levelFromHistory` (old saves). Catalogue in `config/buildings.ts` |
| `planning/` | ✅ | Player build orders (`placement.ts`: placement checks, order, cancel, demolish, build queue, catalog), player path orders (`paths.ts`: per-tile checks, order a stroke, wait for materials, cancel; road projects marked `byPlayer`; `PathOrderSystem`), settlement planner (needs `needs.ts`, site scoring `sites.ts`, `SettlementPlannerSystem`: advice, or placement with `autoBuild`), development report |
| `construction/` | ✅ | `ConstructionSystem`: reservation, haul/build jobs, completion, decay and repairs; upgrades start once their bill is in store (folding in a repair) and finish with the new level; a demolition calls `pullDown` when its work is done (refund, release of residents and livestock, `removeBuilding`) |
| `infrastructure/` | ✅ footpaths | Traffic, footpath formation/fading, road levels (upgrade API for later), `FootpathSystem` |
| `citizens/` | ✅ | Citizen entity, settler generation, `NeedsSystem`, `CitizenActionSystem` (movement, work, carry, deposit, eat, rest, explore, idle), `CitizenView` |
| `ai/` | ✅ | Utility scoring (`evaluateOptions`), commitment/reassessment/survival triggers, decision records (`CitizenAISystem`) |
| `tasks/` | ✅ | Task board with single-holder reservations, unreachable cooldowns, `TaskPlannerSystem` |
| `policies/` | ✅ | Data-driven policy registry (ages, required features), normalisation, presets, eased effective weights (`PolicySystem`) |
| `pathfinding/` | ✅ | A* (`Pathfinder`), `PathService` with LRU cache and per-tick search budget |
| `exploration/` | ✅ | `VisibilityMap` (incremental sight), feature index and discoveries, region grid and expedition planning, `SuitabilityModel`, `ExplorationSystem` |
| `economy/` | 🟡 | Reservations and available stock, store selection, capacities, housing and water, tools, farm yield, `ProductionSystem` (operate jobs, tool wear). Trade and treasury later |
| `logistics/` | ⬜ | Per-building inventories and carting between stores |
| `population/` | ✅ | Households (`households.ts`), `PopulationSystem` (ageing, old age, marriage, leaving home, births, emigration, immigration), `removeCitizen` |
| `chronicle/` | ✅ | `ChronicleState`, `recordEvent` (called for simulation events), `ChronicleSystem` (daily: seasons, milestones, shortages with start/end tracking, coalesced policy changes) |
| `advisors/` | ✅ | Rule-based council: `reviewAdvice` over twelve rules with hysteresis, cooldowns, snooze; `AdvisorSystem` |
| `reports/` | ✅ | Read-only status bar, resources and progress reports (`buildStatusReport`, `buildProgressReport`) |
| `wildlife/` | ✅ | Six species in two classes (game: deer, boar, rabbits, wildfowl; livestock: sheep, goats): herds (half placed near the realm), roaming with detours round obstacles, startling (people bucketed in a grid), bird perches by the shore, regrowth out of sight (`WildlifeSystem`, after exploration). Its own saved random stream, so animals never shift the realm's randomness. Hunting is the citizens' `hunt` action (`citizens/actions.ts`) and an AI option (`ai/index.ts`). Ranches: livestock is claimed (`handlerId`, `penId`), `led` behind its handler by the `collect` action and `penned` inside the ranch footprint; `ranchUse`, `releaseToWild`, `slaughterOne`. The ProductionSystem posts a butchering job when `slaughterWanted` (`economy/`) |
| `climate/` | ✅ | Temperature, seasonal tables, `ClimateSystem` (wild-food regrowth, spoilage, heating fuel) |
| `wellbeing/` | ✅ metrics | `MetricsSystem`: daily settlement metrics, stability, history, counters (needs themselves live in `citizens/needs.ts`) |
| `technology/` | ⬜ | Knowledge and unlocks |
| `events/` | ⬜ | Seasonal and random world events |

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

- **Presentation rules are pure** (`game/visual/rules.ts`, unit-tested): `lightingAt` (day and night by season), `visualWeather` (decorative rain and snow from a day hash, the season and the hazards), `poseFor`/`poseFrame` (citizen animation), `cropStage`, `tierForBuilding` (architecture by the age a building was finished in) and `appearanceOf` (tunic by trade, skin and hair by household).
- **Tilemaps, not a single texture.** `tiles/tileset.ts` paints the 16 px tileset per season and animation frame (11 terrains × 4 variants, overlays, fog, paths), padded and edge-extruded to avoid seams. `WorldScene` keeps one canvas texture `tileset` and copies the current season × frame into it (every 280 ms, or on a season change), so the tilemaps never change their indices. Phaser culls off-screen tiles.
- **Citizens** (`CitizenRenderer`) are two images each, a body from `citizen-bodies` (tunic × skin rows) and hair from `citizen-hair` (colour × style rows), with frames `row:pose-frame`. They are mirrored for direction and drawn at 75 % for children. Activity bubbles show from zoom 2.2 or for the observed citizen.
- **Buildings** (`BuildingRenderer`): textures `building-<type>-t<tier>[-<crop>]` are painted on first use. A timber frame (`skeleton-<type>`) shows while the finished image rises with labour.
- **Atmosphere** (`EnvironmentRenderer`):
  - a world-sized night shade (hidden by day), plus pooled additive glows for windows (`WINDOWS`) and hall campfires;
  - one particle emitter each for smoke, leaves or petals, rain and snow, fed by explicit `emitParticleAt` calls from sources rebuilt every second from operating buildings on visible tiles (`CHIMNEYS`) and woods in view;
  - weather particles sit below the fog;
  - 'Reduced' effects skip particles and tile animation.
- **`CameraController`** owns the target centre/zoom and eases towards them (exponential smoothing). Drag is 1:1; keys, minimap and Home glide; wheel zoom keeps the world point under the cursor fixed. Bounds are clamped manually (Phaser bounds fight smoothed zoom). Min zoom fits the whole map. Unit-tested with a fake camera.
- **`CameraBridge`** (owned by `GameSession`) is a tiny event channel between React and Phaser: the scene publishes the visible tile rect (at most once per frame, only when it changes); the minimap draws it on its own canvas without React re-renders; the UI sends `focusTile` / `returnHome` commands.
- **Hover** — the scene writes the hovered tile to the Zustand store only when it changes; `TileInspector` queries `simulation.getTileInfo()`.

## Audio (`src/audio`)

- **Music is data.** `music.ts` defines a tiny tracker format: 16 bars of eighth-note steps, a melody string, one chord per bar, an arpeggio style and a percussion flag. `compileTrack` turns it into note events for the lead, bass, arpeggio, pad, kick and shaker. `tracks.ts` holds the four compositions and `trackFor(season, glow)`. All pure and unit-tested: every part ends inside the loop, and melody notes belong to their chords.
- **Ambience is data.** `ambience.ts` (`ambienceLevels`) maps a `SceneSummary` to a level for each sound. The summary counts only visible tiles in view: river, water and forest tiles, walkers, building sites, markets, zoom, daylight, season and weather. `WorldScene.updateSoundscape` builds it every 500 ms.
- **`AudioEngine`** (Web Audio, one instance `audio`) synthesises everything: a 25 % pulse wave, triangle and noise voices, a lookahead scheduler (60 ms timer, 250 ms ahead), a soft feedback echo, four filtered-noise beds and random one-shots (birds, knocks, steps, voices). Signal path: music and sfx buses → master → compressor. It switches tracks only at loop boundaries and suspends when the tab is hidden. Phaser's own sound manager is disabled (`audio: { noAudio: true }`).
- **Settings** (`state/settingsStore.ts`, Zustand, saved in `localStorage`): music and sound volume, mute and the effects level. `useAudioBootstrap` (App) starts the engine on the first pointer or key press and keeps the volumes in step; `SoundControls` sits in the time controls.
- **Gallery** (`gallery.html`, `src/gallery/main.ts`): a second Vite entry that shows and plays every asset; see ASSETS.md.

## Citizen simulation (Phase 3)

### Systems, in tick order

1. **`NeedsSystem`** — hunger rises; energy drains by activity; health and happiness respond; death at health 0 (releases reservations and emits `citizenDied`).
2. **`TaskPlannerSystem`** (every 20 ticks) — prunes exhausted tasks; tops each category up to `MAX_OPEN` with the nearest *explored* resource tiles within `WORK_RADIUS` of storage, never two tasks per tile.
3. **`CitizenAISystem`** — for each citizen, decides **only when due** (see below), using `evaluateOptions`.
4. **`CitizenActionSystem`** — executes the chosen action: follow path → work/eat/rest/deposit timers → arrival handlers; reveals tiles while walking.

`PathService.beginTick()` runs before the systems to reset the search budget.

### When a citizen decides

| Trigger | Condition | Behaviour |
|---|---|---|
| finished | current action reached `done` | pick the best option |
| critical | hunger ≥ 80 or energy ≤ 15 and not already eating/resting | abandon (release task) and take the best option; survival options carry +10 so they win |
| reassess | idle / exploring / resting and `tick ≥ nextReassessTick` (60–80 ticks) | switch only if an option beats the current one's score × 1.3 |

Work trips (walk → work → carry → deposit) are **committed**: they're not reassessed, only interrupted by a critical need. Every decision stores a `DecisionRecord` (reason + top 6 options with factor breakdowns) for the inspector.

### Reservations

`claimTask` succeeds only when a task is open or already held by the claimant. The AI never scores tasks held by others. A citizen releases the task when leaving the site with its harvest (the task returns to the board, or is removed if exhausted), when interrupted, or on death (`releaseAllFor`). Unreachable sites are removed and cooled down for 1,200 ticks. A test checks every tick that each task has at most one holder and that the holder is actually working it.

### Pathfinding

`Pathfinder` is 8-directional A* without corner cutting, an octile heuristic, and costs from `world.moveCost` (buildings block). Its scratch buffers are reused via search stamps, so searches don't allocate. `PathService` caches results (including "unreachable") in a 256-entry LRU keyed by (from, to) and allows 4 real searches per tick; extra requests get `deferred` and retry next tick. A path is requested once per journey leg and stored on the citizen as `{ tiles, index }`. Gather trips repeat the same legs, so most requests are cache hits.

### World mutation

`harvestTile` decrements `resourceAmount`. At zero the resource is removed, and forest becomes grassland (move cost and suitability updated). Every change bumps `state.mapRevision` and pushes the tile onto the change log (see *Exploration*). The renderer updates only the tiles the log reports (≤ 4 Hz). The minimap repaints at most once a second.

### UI

- **Selection is observation only.** Clicking (not dragging) picks the nearest citizen into `selectedCitizenId`. The renderer draws a ring, the remaining path and the target. `CitizenInspector` re-reads `simulation.getCitizenView(id)` on each snapshot. No command path exists from selection to the simulation.
- **Policies** are the only gameplay command: `GameSession.setLabourPriority` → `Simulation.setLabourPriority` → `policyChanged` event.
- **Status icons** are an 11×11 procedural texture with one frame per `Activity`, drawn above each citizen. A coloured square shows carried goods.

## Government policy engine (Phase 4)

```
sliders (0–100) ──normalise over available──▶ shares (Σ = 1)
      │                                          │ × N_available, cap 2.5
      │                                          ▼
      │                                   target multipliers (1 = even split)
      │                                          │ PolicySystem: exponential easing, τ = 1 day
      ▼                                          ▼
 presets / UI                          effective multipliers ──▶ AI `policy` factor
                                                                 └▶ planner task counts
```

- **Registry (`policies/registry.ts`)** — `POLICY_DEFS` lists each policy's name, description, consequences (`whenHigh`/`whenLow`), `age` and the `Feature` it `requires`. `IMPLEMENTED_FEATURES` lists the systems that exist. A policy is *available* only when its feature is implemented. Unavailable policies keep their slider value but take no share. Adding a later-age policy means adding a registry entry, and `LABOUR_POLICY` if it steers labour. Nothing else changes, because the multiplier keeps an even split at 1.0 however many policies exist.
- **Normalisation (`policies/normalise.ts`)** — pure functions: `normalisePolicies`, `sharesToMultipliers`, `easeTowards`, `clampPolicyValue`.
- **Gradual change** — the AI reads `state.policies.effective`, which `PolicySystem` eases towards the targets every tick (63 % after a day). Combined with committed work trips and reassessment hysteresis, a policy change ripples through the population over a day or two rather than reassigning everyone at once.
- **AI integration** — `scoreWork(inputs)` is the pure work-utility function: policy × demand × needs × skill × urgency × accessibility × availability × occupation. Scouting reads the Exploration weight (since Phase 8). Survival options never read policy.
- **Planner integration** — `plannedTaskCount(category, weight)` scales the open gather tasks per category (none when ignored, up to 2× when emphasised), and trims surplus *open* tasks when emphasis drops. Reserved tasks are never pulled from under a worker.
- **Governance report (`ai/governance.ts`)** — `Simulation.getGovernanceReport()` returns:
  - **Policy entries:** value, share, effective and target weight, availability.
  - **Current workforce:** citizens' current actions bucketed by policy, or as personal needs or idle.
  - **Projected workforce:** each citizen's best option under the *target* weights, using the real `evaluateOptions`, so the projection can't drift from actual behaviour.
  - **Statistics:** stockpile, food days, yesterday's ledger, average needs, explored share.
  - **Warnings:** dynamic consequences.
- **Ledger** — `depositGoods` and `consumeGoods` record production and consumption; `LedgerSystem` closes each day's books.

Tick order in Phase 4 was `PolicySystem → NeedsSystem → TaskPlannerSystem → CitizenAISystem → CitizenActionSystem → LedgerSystem`; Phase 5 inserts the planner, construction, production, footpath and immigration systems (see below).

## Settlement planning and construction (Phase 5)

### Systems, in tick order

`PolicySystem → NeedsSystem → SettlementPlannerSystem → ConstructionSystem → ProductionSystem → TaskPlannerSystem → CitizenAISystem → CitizenActionSystem → FootpathSystem → ImmigrationSystem → LedgerSystem`

- **Player orders** (`planning/placement.ts`, called between ticks through `Simulation.orderBuilding` and friends): `checkPlacement` applies the planner's hard site rules with a reason for every refusal (the player may exceed the planner's four-farm group limit), then `orderBuilding` records a `planned` building with `byPlayer: true` at the end of its settlement's build queue. `cancelProject` returns delivered materials, `demolishBuilding` returns `PLACEMENT.DEMOLISH_REFUND` of the cost; both free the footprint (`invalidateTiles`), drop open jobs and rehouse residents. Taken jobs end themselves when their citizen finds the building gone. `moveProject` swaps `Building.order`.
- **SettlementPlannerSystem** (every 100 ticks):
  1. `assessNeeds` produces raw needs.
  2. `prioritise` sets priority = urgency × effective policy weight.
  3. Advice (the game, `planning.autoBuild` false): note blockers (unobtainable materials; one site search for the top need) and place nothing.
  4. Auto-build (tests and soaks): if there are fewer active projects than `projectLimit(construction weight)`, it plans the best need on `chooseSite`'s top site, as a `planned` building with no footprint yet.
  5. It records every need, with its blocker, in `state.planning` (the catalog and advisors read it).
- **ConstructionSystem** (every 10 ticks, in build-queue order: `Building.order`, then id):
  - `planned`: reserve the site (stamp the footprint, find the door, reserve the full bill) only when every material is free. Otherwise wait. Drop a planner's plan after 8 days; any plan is dropped if the site became unusable. The player's orders never expire.
  - `supplying`: top up any lost reservation and keep haul jobs open, one per load and at most 3 per site.
  - `constructing`: once everything is delivered, keep build jobs open, one per builder slot.
  - `complete`: apply effects (`assignHousing`, `buildingCompleted` event) and start operating.
  - Daily: wear; open a repair `ConstructionState` below `REPAIR_BELOW`.
- **ProductionSystem** keeps operate jobs at farms and workshops (none when policy ignores them) and wears tools out daily. Lumber camps and quarries are gather bases handled by the `TaskPlannerSystem` (tasks within their radius, tagged with the base).
- **FootpathSystem** decays traffic and promotes or demotes footpaths. `CitizenActionSystem` records a step whenever a citizen enters a tile.

### Material accounting

`ConstructionState` holds `required`, `delivered`, `inTransit` and `reserved` per good. Reserved goods stay in the settlement stockpile, and `availableGood` = stockpile − Σ reserved. Loading moves goods from the stockpile and reserved into inTransit, using `takeGoods`, which isn't counted as consumption. Unloading moves inTransit to delivered and records the use in the ledger.
- An interrupted hauler's cargo is returned to the stockpile and stays reserved.
- A dead hauler's cargo is written off, and the site re-reserves from free stock.

Tests assert that reserved never exceeds the stockpile.

### Tasks and AI

`WorkTask` is a union of `gather | haul | build | operate`. `evaluateOptions` scores each with `scoreWork`. The demand factor comes from stock targets for gathering, from the project's planner priority (or wear) for construction, from food demand for farms and from tool coverage for workshops. All four kinds are committed trips. The action phases are `to_pickup → loading → to_target → unloading` for hauling, `to_target → working` for building, and `to_target → working → to_storage → depositing` for gathering and operating.

### Pathfinding with footpaths

The grid's entry cost is terrain cost × `FOOTPATHS.COST_FACTOR[level]`, and `PathGrid.minCost` scales the octile heuristic so it stays admissible. Cached routes expire after `CACHE_MAX_AGE_TICKS`, so they can drift onto new footpaths; footpath changes don't flush the cache. Reserving a footprint calls `invalidateTiles`, which drops only the routes crossing it.

### Rendering

`BuildingRenderer` keeps one image (`building-<type>`, procedurally painted in `tiles/buildings.ts`) plus one Graphics overlay per building. It redraws only when stage, progress (2 % steps), deliveries or wear change. A footpath tilemap layer sits between terrain and resource overlays and is diffed on `mapRevision`.

## Settlement survival (Phase 6)

Tick order: `Policy → Needs → SettlementPlanner → Construction → Production → TaskPlanner → CitizenAI → CitizenActions → Footpaths → Climate → Population → Ledger → Metrics`.

- **Needs** (every tick) update all seven needs, plus health and sickness, and remove the dead through `population.removeCitizen`. That keeps tasks, cargo, households, partners and counters consistent.
- **Climate** runs daily (tick ≡ 1): regrowth, spoilage (recorded in `ledger.spoiled`), and the firewood burn, which sets `settlement.heating`.
- **Population** runs daily (tick ≡ 50): ageing, then old age, marriages, leaving home, births, emigration, immigration, and finally `assignHousing`.
- **Ledger** closes the day (tick ≡ 0), then **Metrics** takes its daily reading. Each tick, Metrics also counts employment (working vs idle working-age ticks).

**Households** are state (`state.households`), with every member referencing its household. Housing assignment works per household: families get a house of their own, single adults lodge together up to a house's beds, and anyone else uses the hall.

**AI** gains drink, warm and socialise options. Children skip work and exploration. Critical needs carry a survival rank, and `needsCriticalAttention` interrupts only lower-ranked actions. Settlement-wide demand values are memoised per tick while the AI system runs.

**Static analysis** (`services.analysis`) adds `drinkingSpots` and `nearestDrinkingSpot` (a multi-source BFS over the map), so finding water costs O(1).

**Conservation invariant:** stock + in-transit = start + produced − consumed for every good at all times. Spoilage, fuel, tools wear, eating, crafting inputs and construction use all go through the ledger. A test asserts this daily.

## Management interface (Phase 7)

The engine gains three things.
- **Two state slices:**
  - `state.chronicle`: entries, tracked flags, milestones, and a policy baseline for coalescing.
  - `state.advisors`: active concerns, cooldowns and snoozes.
- **Two systems, run after Metrics:**
  - `ChronicleSystem` runs daily.
  - `AdvisorSystem` runs every `ADVISORS.INTERVAL_TICKS`.
- **Event recording:** the `Simulation` subscribes to its own events and calls `recordEvent`. Recording stays in the engine, so it's deterministic and saveable.

Queries added: `getStatusReport`, `getProgressReport`, `getAdvice`, `getChronicle` and `getCitizenList`. The only new command is `dismissAdvice`.

**UI structure:**
- `src/ui/hud/`: `StatusBar`, `Dock` (plus `PanelDrawer` and the `PANELS` registry), `Council`.
- `src/ui/panels/`: one component per panel.
- `src/ui/Tooltip.tsx` (`Tip`) and `src/ui/icons.tsx`: pixel-art SVG icons.
- Layout lives in `src/ui/hud.css`, using CSS variables (`--drawer-w`, `--right-w`, …) and breakpoints at 1600 px, 1280 px, 1100 px, 820 px tall, and 2200×1200.
- The store holds `activePanel`, `focusPolicy` and `councilOpen`.
- Panels read reports on each snapshot (5 Hz). Tooltip contents are built only while open.

## Exploration and fog of war (Phase 8)

**State and services:**
- `state.explored` (0/1 per tile) is what the settlement knows. `services.visibility` (`VisibilityMap`) holds a viewer count per tile and the tick each tile last went out of sight; it is rebuilt on load, like the path cache.
- `state.changes` (`TileChangeLog`) records every tile whose look may have changed: sight gained or lost, harvests, clearing, footpaths.
- `services.features` is a static feature index built once at world creation: labelled components for terrain features, minerals, passes and candidate settlement sites. `state.discoveries` holds what has been found (seen counts per component, and the list with pending/shared flags).
- `services.regions` is a 16×16-tile region grid with unexplored counts; `state.exploration` holds region cooldowns and expedition counters.

**`ExplorationSystem`** (after `CitizenActionSystem`):
- Every tick, each citizen's sight disc is set; a disc that hasn't moved costs nothing.
- Every 10 ticks, buildings' viewers are updated, stale viewers removed, and scouts back within reach of the hall share their news.
- Newly explored tiles are counted for the region grid and fed to `noteExplored`, which discovers a feature once enough of it has been seen.
- Every 100 ticks the planner ranks regions and posts or withdraws `scout` tasks. Citizens score them like other work; the expedition itself (rations, legs, upkeep, return) lives in `citizens/actions.ts`.

**Rendering:**
- `WorldScene` keeps a remembered copy of terrain, resources and paths, and a three-state fog layer: opaque for unexplored, translucent for out of sight, none for visible. Each sync reads `tileChangesSince(cursor)` and refreshes only those tiles. Terrain, resources and paths are updated only while a tile is visible, which is how remembered land keeps its last-seen look.
- The suitability overlay is a canvas texture, one pixel per tile, scaled by the tile size, between the season tint and the fog. `getSuitability()` is cached by explored count; the scene repaints it at most every 1.5 s while shown.

## Settlement expansion (Phase 9)

**Per-settlement state.** A `Settlement` carries its `status` (`'expedition' | 'established'`), its own `metrics` (`MetricsState`), its `policy` (realm values with `policyOverrides` applied, and its own eased effective weights) and its overrides. `policyOf(state, id)` is what the AI, the task planner and the settlement planner read; `PolicySystem` re-syncs and eases every settlement each tick. `planning.local[id]` keeps each settlement's latest assessment. Systems that run a settlement's daily life (planner, tasks, population, metrics, advisors, chronicle shortages) skip settlements that are still expeditions.

**`expansion/index.ts`:**
- `evaluateExpansion(state, services, scores, designated, tick)` chooses the hall site (`chooseColonySite`, best suitability minus distance within `SITE_SEARCH_RADIUS`, on charted land where the 3×3 footprint fits), finds the source settlement (nearest established), searches the route once with `PathService.findNow`, and returns every requirement with its numbers, the risks and an estimate of days on the road.
- `launchExpedition` creates the expedition settlement, moves supplies with `consumeGoods`/`depositGoods`, moves whole households (`chooseColonists`), and starts each settler's `journey`.
- `ExpansionSystem` (after `PopulationSystem`) raises the hall when the settlers' work reaches `HALL_WORK` (`establishColony`: footprint, door, drinking places via `extendDrinkingSpots`, a founding survey, chronicle), loses expeditions with nobody left, and runs `migrate` every `MIGRATION.INTERVAL_DAYS`.
- `summariseSettlement`, `describeColony` and `specialisation` feed the Settlements panel.

**Journeys** (`citizen.journey`, action kind `'journey'`): the AI ignores travellers (`thinkFor` returns at once). `stepJourney` in `citizens/actions.ts` handles eating (colonists from their settlement's carried stores, migrants from rations), drinking, camping, walking (the usual `moveTowardTarget`), hazards on each new tile, arrival, and labour on the hall. Migrants change settlement and household on arrival (`completeJourney`).

**UI.** `viewedSettlementId` (store) selects the settlement the snapshot and the reports describe; the driver passes it to `getSnapshot`. `designating` and `proposal` drive the site-picking click in `WorldScene` and the `ExpansionDialog`. `WorldScene` keeps a label per settlement and draws expedition and proposal markers, synced every 0.5 s.

## Regional economy (Phase 10)

**State.** `state.trade` (`TradeState`) holds routes, shipments, each settlement's `MarketReading` and lifetime totals. `state.roadworks` holds road and bridge projects. `Settlement` adds `treasury`, `carts`, `cartTrips`, `lastImportTick` per good, and `book` (daily trade books: imports, exports, export income, import spending, tolls, taxes, works; closed by `LedgerSystem` like the goods ledger).

**Conservation.** A shipment owns its `cargo`, `bought` goods and `purse`; `dispatch` takes goods out of stores with `takeGoods`, `arriveAtMarket` moves goods into the buyer's stores and coin from the buyer's treasury into the purse (minus the toll, which the buyer keeps), and `completeShipment` puts what is left into the home stores and treasury. Losses (merchant death, fords) remove goods from the world explicitly and are counted.

**`TradeSystem`** (after `ExpansionSystem`): at the day boundary it folds each route's deliveries into its smoothed daily flow; at `TRADE.TICK_OFFSET` it re-reads markets (`readMarket`), collects taxes and market upkeep, builds carts, surveys and opens routes (`maintainRoutes`, `PathService.findNow`), rolls spring floods, and dispatches at most one cart per settlement per day (`bestOffer` → `dispatch`). Merchants are citizens with `shipmentId` set; the AI skips them and `stepTrade` in `citizens/actions.ts` drives the trip (eating, drinking, camping, fords, turning back on closure or after `MAX_TRIP_DAYS`).

**Buying rule.** `buyableUnits(reading, stock, good, deliveredCost)` inverts the price curve: a market takes units until its own price would fall to the delivered cost (or stock reaches 2 × target). This one rule bounds every trade and makes arbitrage self-limiting.

**Roads.** `PathNetwork` has `level` (0–4) and a `bridge` layer; `pathCostFactor` reads both, so pathfinding gains from roads without special cases. `RoadWorksSystem` (after `ConstructionSystem`, daily at `ROADS.TICK_OFFSET`) scores tiles by traffic plus `tradeFlowByTile`, grows a segment along the busiest connected tiles (`growSegment`), or picks a bridge (`bridgeCandidate`, narrowest crossing near traffic), pays materials and gold, and posts `roadwork` tasks. `contributeRoadWork` raises a tile's level (or lays a bridge, invalidating the path cache) and records the tile change for renderers.

**Rendering.** The path layer shows the road level or a bridge deck (`roadTileIndex`). `WorldScene` draws carts under merchants every frame and, when the trade overlay is on, route polylines and labels from `getRouteOverlay()`, refreshed each second.

**Queries.** `Simulation.getTradeReport`, `getRouteOverlay`, `getRoadWorks` and `disruptTradeRoute`.

## Hazards (Phase 12)

**Data.** `config/hazards.ts` holds the hazard definitions (category, disaster or condition, length, chance, seasons, remedies, advice), the emergency measures (effects, upkeep, mitigation, requirements), the difficulties and the `HAZARD` constants.

**State.** `state.hazards` (`HazardState`, in `hazards/effects.ts`) holds:
- the difficulty, the generator state, risk readings per settlement and hazard (level, factors, when the warning began);
- active events, history, cooldowns and respite, and emergency orders;
- woodland and quarry baselines, the smoothed idle share and productivity, and the year's weather;
- the derived combined effects per settlement.

**Own random stream.** Hazards draw from a generator seeded from the world seed and saved in `rngState`, never from the shared gameplay generator. Changing difficulty therefore changes nothing but hazards, and Peaceful runs exactly as before Phase 12 apart from the effects of measures the player orders.

**`HazardSystem`** (after `ProgressSystem`) samples the idle share every 25 ticks. Daily at tick 95 it:
1. rolls the year's weather;
2. expires or charges emergency measures;
3. applies Disaster recovery;
4. applies ongoing harm, then ends events (disasters by time, conditions when their risk falls below 0.7 × WARN);
5. reassesses every risk (`hazardInputs` → `RISK_RULES` → minus mitigation) and records warnings;
6. rolls for events whose warning period has passed;
7. rebuilds the combined effects.

`begin` applies an event's onset (damage, losses, injuries, theft, closed routes) and records it in the chronicle.

**Effects.** `hazardEffects(state, settlementId)` (`hazards/effects.ts`, no engine imports, so any module can read it) returns multipliers and additions. They are read by:
- `farmYield`;
- gathering, work durations and building (`citizens/actions.ts`);
- the needs loop: illness, recovery, hunger, cold, water and two mood lines;
- `dailyFuelNeed`;
- `collectTaxes`;
- `readMarket` (food and firewood demand);
- emigration.

**Advisors.** One rule per hazard (`hazard-<id>`) reports an event under way or a risk at warning level, with an optional `emergency` that the council card can order.

**Queries and commands.** `Simulation.getHazardReport`, `enactEmergency`, `revokeEmergency`, `setDifficulty` and `triggerHazard` (scenarios and tests), exposed through `GameSession`. UI: `HazardsPanel` (dock key Z).

## Civilisation progress (Phase 11)

**Data.** `config/progress.ts` holds the ages (requirements, unlock lists, settlement caps, charters), 35 technologies (category, cost, prerequisites, benefit text and what they grant: `effects`, `features`, `buildings`, `roadLevel`, or a `planned` reason) and the charters. `progress/index.ts` re-exports it and owns all logic.

**State.** `state.progress` (`ProgressState`): current age, researched ids, the research in hand (`techId`, `points`), lifetime knowledge, today's gain and the smoothed daily rate, chosen charters, the tick each age began, and `version`, bumped whenever a technology or charter is gained.

**Derived values.** `modifiers`, `unlockedFeatures`, `buildingUnlocked`, `maxRoadLevel` and `maxSettlements` are derived from the state and memoised in a `WeakMap` per `version`, so the many hooks pay nothing per tick. Hooks: farm, forage and gathering yields and crafting (`citizens/actions.ts`, `economy`), building and road-work rate, skill practice, spoilage and fuel (`climate`), mood (`citizens/needs.ts`: tax tolerance, happiness, home comfort), tolls and merchant numbers (`trade`), road grade cap, bridges and costs (`infrastructure/roadworks.ts`), the planner (`planning/needs.ts` filters by `buildingUnlocked`), expansion (settlement cap, route range), taxes (`taxRate` is 0 without Currency) and policy availability (`PolicySystem`, `policyShares` and `describePolicyEntries` take the unlocked feature set).

**Knowledge.** The communal hall and the scriptorium have a `study` production. `ProductionSystem` posts `operate` jobs in the `research` labour category, the AI scores them by the `learning` skill and `studyDemand`, and a finished shift calls `gainKnowledge(studyYield(...))`. `gainKnowledge` adds to the totals, starts research if idle (`chooseResearch`: field policy weight ÷ cost^0.5), and completes technologies, carrying any overflow on.

**`ProgressSystem`** (after `TradeSystem`, daily at tick 90): learning by doing from yesterday's goods, the smoothed rate, research start, and a one-time chronicle notice when the next age is ready. `proclaimAge(state, charterId, tick)` checks the requirements (`requirementStatus` over `realmMeasures`) and the charter, then advances the age.

**Queries and commands.** `Simulation.getProgressReport()` (`ProgressReport`: ages with requirement status, unlocks and charters; technologies as `TechView` with state, progress, priority and reason locked; field weights; modifiers) and `Simulation.proclaimAge(charterId)`, exposed through `GameSession.proclaimAge`.

**UI.** `TechnologyPanel` (drawer) and `TechTree` (overlay toggled by `techTreeOpen` in the store; Esc closes it first). The tree's layout puts each age in a band and shifts a technology one column right for each prerequisite in the same age; positions are memoised by the technology list, while states refresh with the simulation.

## Saves, menus and performance (Phase 14)

**Saving (engine side, `engine/persistence`).**
- *Codec.* `codec.ts` encodes state losslessly as JSON: plain objects and arrays as they are, typed arrays as tagged base64, and tagged forms for Maps, Sets, `undefined` in arrays, NaN, ±Infinity and −0. It refuses class instances, so hidden state cannot slip into a save. A checksum (FNV-1a) guards the state.
- *Export.* `Simulation.exportState()` saves:
  - the state, with only the world layers that change in play (terrain, fertility, movement cost, build suitability, resources); elevation, moisture and drainage are regenerated from the seed;
  - the tick, the gameplay generator's position and the path cache.
- *Load.* `loadSave` validates the file (format, version, fields, checksum, fit to its world), builds a `Simulation` from the seed and calls `importState`. That copies arrays in place (services hold references to them), assigns the rest, and rebuilds sight (`VisibilityMap.reset`) and explored regions.
- *Versions.* `SAVE_VERSION` with a `MIGRATIONS` table: older saves are upgraded, newer ones refused with a reason.
- *Errors.* A `SaveError` has a `kind`: damaged, version or invalid.

**Determinism across a load.** A loaded game continues bit-identically to an uninterrupted one (tested over 10 days). This needs every cache that can change outcomes to be part of the saved state:
- the needs system's company list and hall crowding (`state.wellbeing`);
- the path cache (`PathService.exportCache`/`importCache`), because a cached route can differ from a fresh search;
- the footpath work list (`roads.active`).

**Browser saves (`src/persistence`).** IndexedDB through `idb`, with two stores:
- `slots`: metadata, listed quickly;
- `files`: the gzip-compressed save, plus the version it replaced.

Saving over a slot keeps the previous version; `loadGame` falls back to it when the current one is damaged. Autosaves rotate through `auto-1…3` (`nextAutosaveSlot`). Saves export as `.realm` files (gzip JSON) and import from them; plain JSON is accepted too. An import is validated, and proven to load, before it is stored. The game version comes from `package.json`, and the host supplies the save time, because the engine never reads the clock.

**App shell.**
- `main.tsx` renders `Root`: the main menu, or the game.
- `?seed=` skips the menu.
- `state/appStore` holds the current session and slot.
- `app/gameActions` is the one place that starts, loads, saves and quits. A running game is replaced only once its successor is ready.
- `GameSession` now accepts a seed (plus difficulty) or a ready `Simulation`, and passes `performance.now` as the simulation's timer.
- `useAutosave` saves every N in-game days and when the tab is hidden.
- UI: `ui/menu/*` holds the main menu (continue, new game with seed and difficulty, load, settings, how to play, credits), the in-game menu (Esc or ☰: save, save as, load, export, settings, quit; the game pauses while it is open), the save list (load, rename, export, delete, import), the notice banner and the debug overlay (F3).

**Measuring.**
- *Per-system timing.* `SimulationOptions.timer`, a host clock, makes `step` time each system (exponential average plus the worst tick in a 200-tick window); `getPerfStats()` reports it. Without a timer, nothing is measured.
- *Debug overlay.* It shows frame rate, tick time against the speed's budget, ticks/s against target, citizens (total, idle, drawn), buildings (drawn), tasks (queued, taken), pathfinding (searches/s, cache hit rate, cached, deferred, unreachable), particles, heap and the costliest systems. The renderer publishes its counts through `game/renderStats`.
- *Benchmarks and profiling.* `npm run perf` (`vitest.perf.config.ts`, `src/perf/*.perf.*`) times ticks at 12 to 800 citizens (`engine/scenarios.addSettlers` grows a settlement like immigration would), times saving and loading, and writes a CPU profile (`profile.perf.mjs`, via `node:inspector`).

**Optimisations.**
- *Simulation, batched and staggered:*
  - happiness and shelter targets every `NEEDS.MOOD_UPDATE_TICKS` per citizen;
  - per-tick maps for homes and head counts;
  - the footpath update visits only active tiles;
  - the road census is cached by `mapRevision`;
  - the AI already re-decides on staggered timers, and paths are cached (LRU 256, 400-tick age) and budgeted (4 searches a tick).
- *Rendering:*
  - citizens outside the camera are hidden and skip all per-frame work, and their sprites are pooled;
  - buildings are refreshed every 200 ms and culled to the camera;
  - glows and particles are pooled, and tilemaps cull themselves.

**Decided against, for now.**
- *Aggregate simulation of distant settlements.* It would break physical carriage and exact ledgers, and the headroom is ample.
- *A simulation Web Worker.* The UI and renderer read state synchronously, and the main thread is mostly idle. Save compression already runs off-thread in the browser's streams.

## Renderer layer (graphics Phase 01)

- **Read-only view.** The map is drawn by a `Renderer` (`src/game/Renderer.ts`), chosen by `?renderer=` or the `renderer` setting:
  - `PhaserOrthoRenderer`: the classic top-down view;
  - `NullRenderer`: draws nothing.

  A renderer receives a `WorldView` (`src/game/view/WorldView.ts`): a zero-copy, deep-readonly face of the simulation (state, clock tick and alpha, visibility, the tile change log, suitability, route overlay). It never receives the `Simulation`.
- **Projection.** Every conversion between tile space and world pixels goes through a `Projection` (`src/game/projection`): `tileToWorld`, `worldToTile`, `tileAt`, `footprintBounds`, `worldBounds`, `tilesInView`, `viewQuad` and `depthOf`. `OrthoProjection(16)` is the classic view; graphics Phase 02 adds a dimetric one.
- **Camera contract.** `CameraBridge` publishes the view as a `ViewQuad` (four tile-space corners), and the minimap draws it as a polygon. `CameraController` takes world bounds with an origin.
- **Render independence.** `stateDigest(sim)` (`engine/persistence`) fingerprints a realm. `renderIndependence.test.ts` proves that reading through `WorldView` every tick changes nothing.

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
13. **Utility AI, not behaviour trees or LLMs.** Scores are products of named factors, so every decision can be explained in the inspector, tuned in BALANCE.md and tested deterministically.
14. **Commit whole work trips** rather than re-scoring them mid-trip: simpler, stable, and it matches how people actually work. Survival is the only interrupt.
15. **Tasks are posted lazily near storage** (a handful per category) rather than one per resource tile. The board stays tiny, so scoring is O(tasks) per decision.
16. **Pathfinder lives in services, not state.** Caches and scratch buffers aren't saved; a loaded game simply rebuilds them.
17. **`runTicks(n)`** runs the simulation headless and synchronously, used by tests and future fast-forward.
18. **Relative, not absolute, policy.** Sliders are normalised so they express emphasis, not headcounts. The multiplier scale (even split = 1) keeps the AI's absolute score ranges, and therefore the balance against needs and idling, stable as policies are added across ages.
19. **Unavailable policies are excluded from normalisation** rather than silently absorbing share, so the player's real levers always sum to 100 %.
20. **Projection reuses the live scoring function** instead of a separate model, so the panel's forecast and real behaviour can't disagree.
21. **Orders propose; the construction system disposes** (player orders and the planner's alike). Planning stores intent only (no footprint, no goods). Commitment happens all at once when the materials exist, so a plan never blocks land or hoards stock it can't use.
22. **Pooled storage with physical drop-off points.** Goods are carried to and from real buildings, but count against one settlement stockpile. That gives physical hauling and capacity now, without the inventory-routing problem; per-building inventories come with logistics.
23. **Needs count projects in progress**, so the planner reacts to shortages exactly once. A hard project limit from policy and one plan per pass stop runaway building.
24. **Footpaths are an emergent cost layer, not a construction**, so they need no planner. Road levels above footpath are reserved for the Infrastructure system, and the decay logic never touches them.
25. **Cache expiry instead of flushing.** Cost changes are spread across route refreshes, which keeps the cache hit rate high while still letting traffic follow new paths.
26. **Compressed lifespans, real calendar.** Ageing runs four times faster than the calendar, so generations matter within a session, while seasons and food stay on the real clock.
27. **Housing is per household.** Families need their own house, singles lodge together. That keeps room for children, keeps the house count (and winter fuel) sensible, and gives marriage a real effect on housing.
28. **Growth is gated, not capped.** Births and arrivals depend on food, housing, warmth and stability, so the settlement levels off where its land and fuel give out. The 150-person cap is only a safety net.
29. **Survival needs are ranked** (water > food > warmth > rest), and interrupts respect the rank, so simultaneous emergencies are resolved instead of thrashing.
30. **Advisors are rules, not a model.** Each rule reads the same metrics the player can see and writes its explanation from them, so advice is always explainable and testable. Repetition is controlled by the review loop (hysteresis, cooldowns, snooze), not by the rules themselves.
31. **The chronicle records transitions, not states.** Shortages are tracked as flags and written only when they begin and end, and policy edits are coalesced per day, so the log reads as history rather than telemetry.
32. **Locked, not hidden.** Systems not yet in the game (gold, trade, technology, later ages) appear greyed out with honest unlock requirements, so the player can see where the game is going without anything pretending to work.
33. **Visibility is reference-counted and incremental.** Each viewer stamps its disc into a count grid only when it moves, and a change log tells renderers what changed. The cost scales with movement, not map size, and the same log will serve save/load and a worker boundary.
34. **Features are precomputed, discoveries are not.** The world's valleys, forests and sites are labelled once at creation (static data), but only become known as people see them. Discovery is then cheap per explored tile, and features can be named consistently.
35. **Knowledge travels with people.** A scout's findings are pending until they return and are lost if they die, so exploration has real risk and the settlement only knows what someone has brought home.
36. **Suitability judges known land only.** The model masks unexplored tiles out of its integral images, so the overlay never leaks what lies under the fog.
37. **An expedition is a settlement from the moment it sets out.** Its stockpile is the carried stores and its citizens already belong to it, so eating, death, the ledger and the chronicle need no special case; only systems that run a settlement's daily life wait for the hall.
38. **Inherit by syncing, not by lookup.** Each settlement holds a full local copy of the policy values (realm values with overrides applied). Every consumer reads one `PolicyState` the same way; the realm stays the source of truth for inherited values.

## Known limitations

- Lifespans are compressed (4 years per calendar year); there's no infant care, inheritance or schooling yet.
- Illness doesn't spread between people; there's no diet variety.
- Households keep a larder abstractly (food is drawn from the pooled stock at home).
- Storage is pooled: goods are dropped at the nearest store, but there's no carting between stores, and a workshop draws inputs from the pool without fetching them.
- Demolition is instant (no labour) and refunds a fixed share; nothing is relocated. In auto-build, a dropped plan is retried only when the need comes back.
- Farm work is a generic shift; there are no planting/harvest cycles or crop types.
- Expeditions reach about 80 tiles from home; the realm beyond needs new settlements. Danger only steers route choice; nothing on an expedition can hurt a scout yet (no wildlife or bandits).
- Merchants and settlers don't exist yet, so only citizens, scouts and buildings reveal land.
- Path cache entries aren't invalidated when forest is cleared (paths stay valid, just slightly suboptimal).
- Happiness affects only immigration so far (not work speed or behaviour).
- Citizens at the hall door overlap visually.
- Rivers are one tile wide with no bank autotiling; large rivers don't widen yet.
- Timber and stone do not regrow (wild food does). No fish resource yet.
- The start-site search can only relax to a compromise; it never regenerates the world.
- When the browser tab is hidden, `requestAnimationFrame` stops, so the simulation effectively pauses (deliberate for now; a worker + timer could change this).
- Saves live in this browser's IndexedDB; export them to keep a copy elsewhere.
- No aggregate simulation for distant settlements and no simulation Web Worker (see Phase 14).
- Phaser is ~1.2 MB minified; it is split into its own chunk.

## Future: Web Worker migration

Deferred in Phase 14 (measured: the main thread is mostly idle and 800 citizens cost about 3 ms per tick; see RELEASE.md). When it is needed:

Move `Simulation` + driver into a worker; post `SimSnapshot`s and a compact render buffer (entity ids + positions as a `Float32Array`) to the main thread each frame. Because the engine is already headless and state is plain data, only `src/app` and `WorldScene`'s data source need to change.
