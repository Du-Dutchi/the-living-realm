# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer while pre-1.0 (minor = phase).

## [Unreleased]

## [0.5.0] — 2026-12-02 — Phase 5: Autonomous settlement planning and construction

### Added
- Building catalogue (`config/buildings.ts`): communal hall, house, farm, lumber camp, stone quarry, warehouse, well, granary and workshop. Each defines footprint, construction cost (materials), labour, builder slots, workforce, storage, beds, water, production, terrain requirements, the policy behind it, cluster affinities and repair materials.
- Settlement planner (`planning/`). Every half day it assesses needs (housing, food, water, storage, timber and stone demand, tools), weights them by government policy, and plans the top one on the best site, never more than the construction policy's project limit. Sites are scored on terrain, nearby resources, clustering, distance, free space, flood and slope risk, and infrastructure. Accessibility is a hard requirement. A random jitter breaks near-ties, so layouts grow organically rather than on a grid.
- Construction life cycle (`construction/`): planned → site reserved → supplying → constructing → complete → operating. A site is reserved only when its full bill of materials can be reserved. Haulers physically carry every unit from storage to the site, and builders work in shifts once everything has arrived.
- Construction visuals: survey outline, staked site with material piles, scaffolding with the building rising as labour goes in, and progress bars.
- Maintenance: buildings wear daily. Below 60 % condition a repair job reserves, hauls and builds through the same pipeline.
- Production (`economy/`):
  - Farms: yield follows fertility and season.
  - Workshops: wood and stone into tools.
  - Tools: speed up all work, and wear out.
  - Lumber camps and quarries: gathering bases with nearer drop-off and a yield bonus.
  - Storage is capacity-limited, and pooled across all stores.
- Housing and water. Citizens move into houses, and having a house adds happiness. Water capacity comes from natural fresh water plus wells; a shortage lowers happiness.
- Immigration (`population/`): a newcomer arrives when there are free beds, at least 5 days of food and content citizens.
- Organic footpaths (`infrastructure/`). Foot traffic wears tiles into footpaths that are cheaper to walk, so routes reinforce themselves. Unused paths fade. The layer has dirt-road and paved-road levels ready for the Infrastructure system.
- A Development tab in the governance panel (B), showing ranked needs with reasons and blockers, projects with progress, buildings, capacities, newcomers and the planner log. The tile inspector shows the structure and path on each tile, the minimap shows footprints and paths, and the top bar shows tools.
- 26 tests covering:
  - the building catalogue;
  - site validity and spacing;
  - each need trigger;
  - no reservation without materials;
  - the full staged life cycle with physical delivery;
  - reservation invariants and over-building limits;
  - repairs;
  - policy gating and ordering;
  - footpath formation, fade, preference and upgrades;
  - a 25-day autonomous development run;
  - determinism.

### Changed
- The Housing & construction and Infrastructure policies are now available. Construction steers the project limit and hauling/building labour, and Infrastructure steers wells.
- Tasks are a tagged union (`gather` / `haul` / `build` / `operate`), and the utility AI scores all of them with the same factor model. Construction demand comes from each project's planner priority.
- Gathering demand rises with materials still needed by planned projects, and falls to zero when storage is full.
- Path costs include footpaths (A*'s heuristic is scaled by the cheapest road factor). Cached routes expire after 2 days so they can follow new paths. New footprints invalidate only the routes through them.
- Citizens gained building, farming and crafting skills, the Builder, Farmer and Craftsman occupations, and Constructing, Farming and Crafting activities with icons.

### Removed
- `Building.constructed` (replaced by `stage`); the standalone communal hall painter (now part of the building art).

## [0.4.0] — 2026-12-02 — Phase 4: Government policy

### Added
- Policy engine: six policies (Food production, Resource gathering, Housing & construction, Commerce, Defence, Infrastructure) as 0–100 sliders, normalised into relative priorities over the available policies.
- Data-driven policy registry with historical ages and required gameplay features. Policies whose systems don't exist yet are marked unavailable and excluded from normalisation.
- Eased effective weights (`PolicySystem`, ~1 day time constant), so policy changes shift behaviour gradually.
- Policy weights drive the AI's work and exploration scoring and the planner's task counts (none when ignored, up to 2× when emphasised).
- Pure `scoreWork()` with factors policy, demand, needs, skill, urgency, accessibility, availability and occupation.
- Governance panel: presets (Survival, Balanced development, Economic growth, Expansion, Security), sliders with normalised %, AI-weight easing indicator, descriptions and consequences, current vs projected workforce, settlement statistics, warnings. G toggles it.
- Workforce projection using the real AI scoring under target weights.
- Settlement ledger (production/consumption, yesterday's totals) and the `LedgerSystem`.
- `Simulation.setPolicy()`, `applyPolicyPreset()`, `getGovernanceReport()`.
- Tests: normalisation, registry/availability/extensibility, presets, gradual adoption, task scoring factors, survival-over-policy, planner scaling, projection, shortage warnings (109 total).

### Changed
- Phase 3 labour priorities (Forbidden/Low/Normal/High per category) replaced by the policy engine.
- AI factor names: `distance` → `accessibility`, `stamina` → `needs`.

### Removed
- `PoliciesPanel` and `setLabourPriority`.

## [0.3.0] — 2026-12-02 — Phase 3: Autonomous citizens

### Added
- 12 founding settlers with unique names and ids, age, hunger, energy, health, happiness, movement speed, four skills with a specialty, occupation, current task, inventory, home (communal hall) and location.
- Needs simulation: hunger, energy by activity, health from starvation/exhaustion and recovery, happiness drift, death at health 0.
- Utility-based citizen AI weighing policy, survival needs, resource demand, skill, travel distance, urgency, resource availability, occupation, stamina and existing reservations. Every decision records its reasoning.
- Survival override at critical hunger/energy; whole work trips are committed; other activities reassessed every 60–80 ticks with a 30 % commitment bonus.
- Task board with single-holder reservations, release on leave/interrupt/death, unreachable-site cooldowns; planner posting gather tasks on explored land near storage.
- Activities: walking, exploring, gathering wild food, chopping trees, gathering stone, transporting, depositing into communal storage, eating (or foraging when storage is empty), resting, idling.
- Physical resource depletion; exhausted forests become grassland.
- A* pathfinding (8-dir, no corner cutting) with a 256-entry LRU path cache and a 4-searches-per-tick budget; paths are requested once per journey leg.
- Exploration: explored grid, fog of war on the map and minimap, scouts picking frontier targets.
- Labour priority policies (Forbidden/Low/Normal/High) for food, wood, stone and exploration.
- Click a citizen to observe them: inspector with needs, task, reservation, inventory, skills, record and ranked utility reasoning; selection ring, path and target overlay; ◀ ▶ to cycle; F to centre; Esc to close.
- Activity status icons above each citizen; carried-goods marker; stockpile, population and explored % in the top bar; citizen dots on the minimap.
- `Simulation.runTicks()`, `setLabourPriority()`, `getCitizenView()`; `citizenDied` and `policyChanged` events.
- Tests: pathfinding (12), settlers, reservations, planner, physical gathering, depletion, path reuse, survival (eat, rest, forage, policy-proof, starvation), policy effects and commitment stability (77 total).

### Changed
- Starting reveal radius covers the founders' surveyed area (24 tiles).

### Removed
- Placeholder wandering citizens.

## [0.2.0] — 2026-12-02 — Phase 2: World generation

### Added
- Seeded procedural world generator, 256×256 by default and configurable (size and every tuning constant can be overridden per call).
- Terrain: deep sea, coastal shallows, sand beaches, grassland, fertile soil, forest, dense forest, hills, mountains, rivers, lakes.
- Domain-warped elevation with ridged mountain ranges; quantile-based sea/hill/mountain levels; guaranteed sea border.
- Priority-flood hydrology: every river is continuous and drains to a lake, the sea or the map edge; lakes form in natural depressions.
- Moisture, slope and fertility layers; fertile soil concentrates in river valleys.
- Resource layer: timber (forests), stone (hills/foothills), iron (hills near mountains), wild food (moist forest edges), with finite amounts.
- Per-tile data: terrain, elevation, moisture, fertility, movement cost, resource + amount, building suitability, water flow; `getTileInfo()` / `Simulation.getTileInfo()` query.
- Start-site finder scoring fresh water, fertile land, timber, stone, flatness, space and centrality, with hard requirements and a compromise fallback.
- Buildings module: definitions, placed buildings, occupancy grid; communal hall placed automatically at the founding site.
- Tilemap renderer with a procedural 16-bit tileset (4 variants per terrain, resource overlays) and a pixel-art communal hall.
- Smooth camera: eased keyboard panning, 1:1 drag, cursor-anchored smooth zoom, map-bound clamping, zoom-out to whole map.
- Minimap (click/drag to travel, live viewport rectangle, settlement marker) and Home button; `H`/`Home` hotkey.
- Tile inspector showing the hovered tile's data.
- Tests: world determinism, terrain/resource coverage, coastlines, river continuity, resource placement rules, tile data consistency, start-site quality, hall placement, camera controller (44 total).

### Changed
- World size 128² → 256²; terrain enum extended (renumbered).
- Placeholder citizens avoid rivers and building footprints when choosing targets.

### Removed
- Single-canvas terrain texture and `findStartLocation` (replaced by tilemaps and `findStartSite`).

## [0.1.0] — 2026-12-02 — Phase 1: Foundations

### Added
- Project scaffold: Vite 8, React 19, Phaser 3.90, TypeScript 5.9 (strict), Zustand 5, Vitest 5, `idb`.
- Headless simulation engine (`src/engine`) with a compiler-enforced no-DOM boundary (`tsconfig.engine.json`).
- `SimulationClock`: fixed 10 Hz timestep, pause/resume/toggle, speeds 1x/2x/5x/10x, frame-delta clamp, per-frame tick cap with overload reporting, interpolation alpha, `restore()`.
- Calendar: days, seasons, years.
- Seeded `Rng` (mulberry32), text-seed hashing, value noise + fBm.
- Placeholder world generator (128×128): deep/shallow water, sand, grassland, forest, hills, mountains; start-site finder.
- Founding settlement with generated name; eight placeholder wandering citizens.
- `SimulationDriver` (rAF host) and `GameSession` command surface; Zustand snapshot store.
- Phaser `WorldScene`: procedural 16-bit-style terrain texture, placeholder keep, interpolated citizens, drag/WASD pan, cursor-anchored wheel zoom.
- React HUD: top bar (settlement, date, day progress, population), time controls, paused banner, footer with controls and seed, lag indicator.
- Keyboard shortcuts: Space (pause), 1–4 (speeds).
- `?seed=` URL parameter for reproducible worlds.
- 23 unit tests (clock, calendar, RNG, world-gen and simulation determinism).
- Documentation: CLAUDE.md, GAME_DESIGN.md, ARCHITECTURE.md, ROADMAP.md, BALANCE.md, README.md.
