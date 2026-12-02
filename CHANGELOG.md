# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer while pre-1.0 (minor = phase).

## [Unreleased]

## [0.8.0] — 2026-12-03 — Phase 8: Exploration and fog of war

### Added
- **Three-state fog of war:**
  - *Unexplored* land is completely hidden: an opaque fog tile on the map, black on the minimap, and the tile inspector says only "Unexplored" (the engine's `getTileInfo` conceals everything).
  - *Explored* land out of sight is darkened and shows how it **last looked**: harvests, clearing and footpaths there only appear once someone sees the tile again. Live activity (foot traffic, exact resource amounts) is hidden, and the inspector says when it was last seen.
  - *Visible* land is what citizens (radius 4), scouts (7), the hall (9) and other buildings (5) can see now.
- **Incremental visibility** (`exploration/visibility.ts`): per-tile viewer counts. A sight disc is re-stamped only when its viewer moves, and the new disc is added before the old one is removed, so only the edges of a step change. A **tile change log** (`core/changes.ts`, a 65,536-entry ring buffer) tells renderers which tiles changed, so the map never scans the whole world; it falls back to a full refresh only on overflow.
- **Exploration policy** (seventh founding-age policy, default 50) and **scouting expeditions**:
  - The planner divides the realm into 16×16 regions and ranks them by unexplored share, distance and known danger (impassable ground and rivers). It posts at most `round(2 × weight)` scout tasks (max 3, and one per 10 people), none in winter and none while the policy is at zero.
  - Only fit citizens set out. A scout draws 4 rations from the stores, drinks deep, fills a waterskin, then walks a chain of survey legs into the region.
  - In the field they eat rations, drink from rivers and lakes or the waterskin, and camp when tired. They turn back when rations run out, there is no water, it gets cold, they fall ill, or they have been away three days; an unreachable region is put on cooldown.
- **Discoveries** (`exploration/features.ts`): at world creation a static feature index labels fertile valleys, forests, rivers, lakes, coastlines, mineral deposits (stone and iron), mountain passes and up to 12 potential settlement sites, each with a unique, natural name. A feature is discovered once enough of it has been seen.
  - Found near home, news is shared at once. Found by a scout, it is carried home and shared when they return; if the scout dies, it is lost and can be found again.
  - The founders' survey (radius 24) starts the game with what the founders knew.
- **Settlement suitability overlay** (V, or *Sites* on the minimap, or the World map panel): rates known land 0–100 from buildable ground, fertile soil, fresh water, timber and stone nearby, using masked integral images so unexplored land contributes nothing and is never rated. Recomputed only when exploration advances, repainted at most every 1.5 s while shown. With the overlay on, the tile inspector shows the breakdown.
- **World map panel**: scouts in the field (direction, day, rations, findings to report), discoveries grouped by kind (click to travel), the overlay toggle and legend.
- **Chronicle**: *Discovery* entries ("What the founders knew of the land"; "X returned with news of N discoveries"), *Expedition* entries for long charting trips with nothing of note, and lost findings when a scout dies away from home.
- **Advisors**: four new rules: no stone or timber known within reach (Master Builder), no fertile land known for farms (Steward), a promising settlement site reported (Chancellor), and exploration neglected while most land is unknown (Chancellor).
- 20 tests: change log, visibility (exploring, memory, overlap, incremental cost), concealment and memory in `getTileInfo`, change reporting, discovery pending/shared/lost, unique names, expeditions (rations, return, charting), policy at zero, scout cap, no winter departures, determinism, explored-only suitability, and advice.

### Changed
- Exploration is no longer an AI "wander to the frontier" option weighted by Resource gathering. It is a posted scout task under its own policy, and the Resource gathering text no longer mentions scouting.
- The map renderer and minimap read the change log and the visibility state instead of diffing the whole map on every `mapRevision`.
- Tests adjusted: the policy registry has seven policies; gathering-task checks ignore scout tasks; the autonomous-development test runs 30 days instead of 25 (a scout is out for much of the first month, so the workshop opens a few days later); the 41-day chronicle test gets a 30 s timeout.

### Removed
- `AI.EXPLORE_BASE`, `EXPLORE_RADIUS`, `EXPLORE_MIN_DISTANCE`, `VISION_RADIUS`, `SCOUT_VISION_RADIUS` and `STARTING_REVEAL_RADIUS` (replaced by `EXPLORATION`), and `revealAround`.

## [0.7.0] — 2026-12-03 — Phase 7: Management interface

### Added
- A new player-facing layout. The world map stays the backdrop and focus, with the HUD around its edges:
  - **Status bar:** settlement, historical age, population (net change), food (days of supply), timber, stone, firewood, gold (locked, with what unlocks it), happiness, health (number ill), stability, and year/season/day/temperature. Every figure has a tooltip explaining what drives it, such as the happiness drag per factor, stability's weighted components, health risks, and stock in/out/spoiled.
  - **Dock and drawer:** eight management panels — Government (G), Settlement (O), Population (P), Resources (R), Economy (E), Technology (T), World map (M), Chronicle (C) — opened in a drawer. Esc closes it.
- **Panels**:
  - **Government:** policies, presets, workforce and warnings. An advisor's *Review* button opens it with the relevant policy highlighted.
  - **Settlement:** stability, wellbeing meters with tooltips, history chart, and development (needs, projects, buildings, capacity).
  - **Population:** summary, growth, causes of death, birth conditions, newcomers, an age pyramid, a population chart, and a sortable citizen list (click a name to observe them).
  - **Resources:** each good's stock against capacity, reserved, in, used and spoiled, days of supply and a net/day figure, plus a food and firewood history chart. Gold is shown locked.
  - **Economy:** labour now and projected, employment, tools, productivity and production buildings. Trade and treasury are shown locked, with what unlocks them.
  - **Technology:** the current age, the next age's requirements with live progress, later ages, and planned technologies. Anything not yet in the game says so.
  - **World map:** a large travel map with a legend, explored share and settlements.
  - **Chronicle:** described below.
- **Government advisors** (`advisors/`): a rule-based council of Steward, Reeve, Master Builder, Physician and Chancellor.
  - Twelve rules, each explaining *why* with the actual figures and recommending a policy:
    - winter food projection
    - food running out now
    - firewood for winter, and cold homes
    - housing near its limit
    - timber or stone short for construction
    - poor health slowing growth
    - water
    - low agricultural priority
    - full stores
    - idle hands
    - low stability
    - many dependants
  - Anti-nagging: hysteresis, per-severity cooldowns (info 8 days, warning 3, critical 1), dismissal for 5 days, review every quarter day, 5 concerns shown at a time, and forecasts that use a 5-day average.
- **Civilisation chronicle** (`chronicle/`):
  - Records the founding, buildings (the first of each type as an achievement, with location), births, deaths, arrivals and departures, the seasons, anniversaries, population milestones, and the start and end of shortages (famine, low food, cold hearths, water, troubled times).
  - Policy changes are coalesced into one entry a day. The log is capped at 600 entries.
  - Filters: All, Positive, Warnings, Critical, plus *Hide routine*. Entries are grouped by season, and clicking a located entry travels there.
- Ages and technologies as data (`config/progress.ts`), and read-only reports (`reports/`) for the status bar, resources and progress.
- Pixel-art SVG icons; an accessible tooltip that works on hover and keyboard focus and stays on screen.
- Responsive layout for 1280×720 up to 2560×1440. Chip labels and dock labels collapse to icons on narrower screens, and type and panels grow a step on 1440p and larger.
- 17 tests: chronicle (founding, buildings, seasons, shortage start and end only, policy coalescing, severities, cap), advisors (explanations and recommendations, housing, materials, agricultural priority, dismissal, ordering, no flooding over 40 days), and reports.

### Changed
- The governance panel's tabs are replaced by the dock and panels. Happiness is now computed from named factors (`happinessFactors`), so the UI can explain it. The metrics history records daily food produced and eaten.

### Removed
- `TopBar`, `GovernancePanel` and `SettlementView` (replaced by the status bar, Government panel and Settlement/Population panels), and their dead styles.

## [0.6.0] — 2026-12-02 — Phase 6: Settlement survival

### Added
- Population (`population/`):
  - Births, ageing on compressed lifespans, and old-age deaths.
  - Households: founding couples, marriage, grown children moving out.
  - Children (never work, eat less), working-age adults and elders (slower, less willing).
  - Births depend on food, health, happiness, stability and warmth.
  - Immigration of single adults or couples, gated by an empty house, seasonal food stores, stability and heating.
  - Emigration from failing settlements.
- Needs (`citizens/needs.ts`):
  - New needs: thirst, warmth, shelter, social satisfaction and sickness, alongside hunger, energy and health.
  - Citizens drink at wells and riverbanks, warm up by heated hearths at home, socialise at the hall, and stay in bed when ill.
  - Survival needs are ranked when several are critical.
  - Deaths by cause: starvation, dehydration, cold, illness, exhaustion, old age.
- Seasons (`climate/`):
  - Smoothly blended temperatures with a day/night swing.
  - Seasons affect farm yields, wild-food yield and regrowth, walking speed, and hunger and thirst rates.
  - Daily spoilage, reduced by granaries and by winter.
  - Firewood burnt per occupied home, rising in winter, with timber as fallback fuel.
  - Autumn stockpiling of food and firewood.
- Firewood: a good and a gathering category, stored at the hall, warehouses and lumber camps.
- Settlement metrics (`wellbeing/metrics.ts`):
  - Measures food security, housing availability, public health, happiness, employment, productivity, population growth and stability.
  - Kept as a daily history; stability gates growth and drives emigration.
- Settlement tab (P): stability, wellbeing meters, population structure, growth, deaths by cause, newcomers and birth conditions, plus a history chart.
- Citizen inspector: all eight needs, life stage, sex, household and spouse, and illness.
- On the map: a seasonal tint (snowy winter), smaller children, and new activity icons.
- The top bar shows firewood, temperature and stability.
- 28 tests:
  - climate and seasons;
  - each need and its AI response;
  - survival ranking;
  - households, housing and lodging;
  - births, old age, marriage, immigration and emigration gates;
  - removal consistency;
  - metric ranges;
  - goods conservation (no duplication);
  - first-year survival, bounded growth and determinism.

### Changed
- Housing is household-based: one family per house, single adults lodge together, and everyone else shelters in the hall. The planner counts households, keeps one spare house, and wants wells when homes are far from water.
- Gathering demand for food and firewood follows seasonal stock targets.
- Households keep a larder: citizens eat at home or at the nearest store.
- Performance: settlement-wide demand is memoised per tick, and the nearest drinking spot is precomputed (2.5× faster AI).

### Removed
- `PLANNING.SPARE_BEDS` (replaced by `SPARE_HOUSES`).
- `Citizen.age` as a fixed value (now derived from `birthTick`).
- "Explored" from the top bar (still in the governance panel).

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
