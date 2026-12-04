# Roadmap

Phases are ordered; scope inside each will be refined as we go.

## Phase 1 — Foundations ✅ (v0.1.0)
- [x] Vite + React + Phaser 3 + TypeScript (strict) + Zustand + Vitest project
- [x] Headless engine, compiler-enforced
- [x] Fixed-timestep simulation clock; pause/resume; 1x/2x/5x/10x
- [x] In-game calendar (days, seasons, years)
- [x] Seeded RNG, noise and placeholder world generation
- [x] Phaser canvas with procedural placeholder tiles, pan/zoom camera
- [x] React HUD (top bar, time controls, footer), keyboard shortcuts
- [x] Founding settlement + placeholder wandering citizens
- [x] Project docs (CLAUDE, GAME_DESIGN, ARCHITECTURE, ROADMAP, CHANGELOG, BALANCE)

## Phase 2 — World generation ✅ (v0.2.0)
- [x] 256×256 configurable seeded world
- [x] Domain-warped elevation, mountain ranges, coastlines, beaches
- [x] Priority-flood hydrology: coherent rivers and lakes
- [x] Moisture, fertility, slope; grassland, fertile soil, forest, dense forest, hills, mountains
- [x] Stone, iron, wild food and timber placed by geography
- [x] Per-tile data: terrain, elevation, moisture, fertility, move cost, resources, building suitability
- [x] Start-site scoring (water, fertile land, timber, stone, flatness, space) + communal hall
- [x] Tilemap renderer, smooth camera with bounds, minimap, Home button, tile inspector

## Phase 3 — Living citizens ✅ (v0.3.0)
- [x] 12 settlers with identity, needs, skills, occupation, inventory, home
- [x] A* pathfinding with LRU path cache and per-tick search budget
- [x] Utility AI: policy, needs, demand, skill, distance, urgency, availability, reservations, stamina
- [x] Task board with reservations; planner on explored land near storage
- [x] Walking, exploring, gathering food, chopping trees, gathering stone, carrying, depositing, eating, resting, idling
- [x] Survival override, work-trip commitment, reassessment with hysteresis
- [x] Physical depletion (forests clear to grassland); fog of war
- [x] Labour priority policies; citizen inspector with reasoning; status icons

## Phase 3.5 — Polish of the living settlement
- [ ] Fish in shallows/lakes; river banks and widening for large rivers
- [ ] Day/night cycle with sleep at night; warmth need in winter
- [ ] Wild food regrowth; forest regrowth
- [ ] Spread citizens around the hall door; simple walk animation

## Phase 4 — Government policy ✅ (v0.4.0)
- [x] Six policies as 0–100 sliders, normalised into relative priorities
- [x] Data-driven registry with historical ages and required features; unavailable policies marked
- [x] Policy weights in AI task scoring and planner task generation; survival override preserved
- [x] Gradual adoption (eased weights) and workforce projection
- [x] Governance panel: sliders, priorities, workforce now/projected, statistics, descriptions, consequences, warnings
- [x] Presets: Survival, Balanced development, Economic growth, Expansion, Security
- [x] Daily production/consumption ledger

## Phase 5 — Settlement planning and construction ✅ (v0.5.0)
- [x] Building catalogue: hall, house, farm, lumber camp, quarry, warehouse, well, granary, workshop
- [x] Settlement planner: needs assessment, policy weighting, multi-criteria organic site selection, project limits
- [x] Construction life cycle with material reservation, physical hauling, builder shifts, completion and operation
- [x] Construction visuals and progress; Development panel
- [x] Maintenance and repairs
- [x] Farms (fertility, seasons), workshops and tools, gathering bases, capacity-limited storage
- [x] Housing, water and happiness effects; immigration
- [x] Organic footpaths from traffic (road levels ready)

## Phase 6 — Settlement survival ✅ (v0.6.0)
- [x] Births, ageing, deaths, households, children and elders, working-age population
- [x] Growth driven by food, housing, health, happiness, stability and warmth; immigration and emigration
- [x] Needs: hunger, thirst, energy, shelter, warmth, health, social satisfaction; sickness
- [x] Seasons: temperature, farming, wild food, movement, needs; spoilage; firewood and winter stockpiling
- [x] Settlement metrics and stability; growth bounded by land, food, fuel and stability
- [x] Extended balance soaks (up to 400 days) with fixes recorded in BALANCE.md

## Phase 7 — Management interface ✅ (v0.7.0)
- [x] Status bar with tooltips; dock of eight panels (government, settlement, population, resources, economy, technology, world map, chronicle)
- [x] Rule-based advisors that explain causes and recommend policy, without nagging
- [x] Civilisation chronicle with severity filters
- [x] Future systems shown locked with their unlock requirements; responsive desktop layout

## Phase 6.5 — Wellbeing depth
- [ ] Diet variety, contagion between neighbours, healers
- [ ] Happiness with stronger behavioural effects (work pace, unrest)
- [x] Player building: build catalog, placement checks, build queue, cancel and demolish (the planner advises)
- [x] Player paths: dirt, wooden and stone paths dragged across the map from the build catalog
- [ ] Relocation, district zoning hints, demolition labour

## Phase 8 — Exploration and fog of war ✅ (v0.8.0)
- [x] Three-state fog (unexplored, remembered, visible) with incremental visibility and a tile change log
- [x] Exploration policy; planned scouting expeditions with rations, water, camping and return rules
- [x] Discoveries (valleys, forests, rivers, lakes, coasts, minerals, passes, settlement sites) shared on return, lost on death
- [x] Settlement suitability overlay over known land; chronicle and advisor integration

## Phase 9 — Settlement expansion ✅ (v0.9.0)
- [x] Configurable founding requirements (people, surplus food, timber and stone, stability, housing, charted land, route, local materials)
- [x] Expeditions: reserved supplies, willing households, travel with hunger, thirst, fords and rough ground; hall raised on arrival
- [x] Independent settlements with their own stores, buildings, metrics, planner and workforce; natural specialisation
- [x] Realm policies with per-settlement overrides; settlements comparison panel; camera navigation between settlements
- [x] Migration between settlements by employment, housing, food and quality of life

## Phase 10 — A connected regional economy ✅ (v0.10.0)
- [x] Gold per settlement, carried only by merchants; Taxation policy
- [x] Local supply and demand: targets, prices, surpluses, shortages, production and consumption
- [x] Markets, merchants, carts and surveyed trade routes; autonomous, profit-driven trade with anti-exploit rules
- [x] Route disruption (floods, losses at fords) that reaches dependent settlements
- [x] Dirt, improved and paved roads and bridges, driven by traffic, trade, policy, materials and gold
- [x] Trade, Industry and Taxation policies; Economy panel; trade overlay

## Phase 10.5 — Logistics depth
- [ ] Per-building inventories and carting between stores (replace pooled storage)
- [ ] Longer production chains (planks, flour, bread)
- [ ] Trade with more than two goods per trip; caravans along multi-settlement routes

## Phase 11 — Historical ages and technology ✅ (v0.11.0)
- [x] Five ages with measured, configurable requirements; proclamation with an exclusive charter
- [x] Knowledge from scholars (hall, scriptorium) and from work; policy-driven research; Research policy
- [x] 35 technologies gating buildings, features, road grades and settlement numbers; unbuilt systems marked planned
- [x] Technology panel and visual technology tree

## Phase 11.5 — Planned systems the tree already names
- [x] Hunting; wildlife species and classes (rabbits, wild sheep; goats and sheep as livestock)
- [x] Ranches: livestock collection, pens and slaughter on demand
- [x] Building levels and upgrades; demolition by citizens; the building context menu
- [ ] Mills and food chains (see `FEATURE_ROADMAP_wildlife-food-buildings.md`, Phases 5–7)
- [ ] Security: fortifications, castles, guards and the Defence policy
- [ ] Public services: hospitals, schools, universities, culture
- [ ] Diplomacy with other realms

## Phase 12 — Hazards and emergency governance ✅ (v0.12.0)
- [x] Eighteen environmental, population and political hazards with risks from conditions
- [x] Warnings before events; cascading consequences; yearly weather
- [x] Seven temporary emergency measures with costs and trade-offs
- [x] Difficulty settings; advisor warnings; chronicle entries; Hazards panel

## Phase 12.5 — The wider realm
- [ ] Merchants and settlers revealing land on their travels; danger on expeditions
- [ ] Map visuals for floods, fires and bandit camps; travelling merchants as events
- [ ] Security as a citizen need; guards as an occupation rather than a labour share

## Phase 13 — Presentation and atmosphere ✅ (v0.13.0)
- [x] Consistent 16-bit art direction; seasonal palettes; nearest-neighbour rendering
- [x] Flowing water, swaying trees, smoke, campfires, crop growth, falling leaves, rain, snow, day and night
- [x] Citizen animations by activity; buildings by construction stage and age
- [x] Original chiptune music and environmental ambience; music and sound volume controls
- [x] Asset attribution register and replacement-art requirements (ASSETS.md); art and sound gallery

## Phase 13.5 — Art pass
- [ ] Hand-drawn tilesets, sprites and buildings to the ASSETS.md spec (the procedural set stays as a fallback)
- [ ] Terrain transitions (shorelines, forest edges, road joins)
- [ ] Windmills in the world once the Mills technology exists

## Phase 14 — Optimisation, saves, menus and QA ✅ (v0.14.0)
- [x] IndexedDB saves: slots, naming, autosave, versioning, export/import, recovery
- [x] Main menu (new, continue, load, settings, difficulty, seed, tutorial, credits); in-game menu
- [x] Profiling, benchmarks and optimisation; render culling and pooling; debug overlay
- [x] QA suite of whole-realm invariants; defects fixed; release assessment (RELEASE.md)
- [ ] Simulation in a Web Worker (deferred: see RELEASE.md)

## Graphics overhaul (branch `graphics-overhaul`; see docs/graphics/GRAPHICS_ROADMAP.md)
- [x] G01 Rendering audit: renderer interface, read-only view, projection seam, render-independence proof
- [ ] G02 Isometric projection · G03 Terrain and water · G04 Architectural sprites · G05 Blender pipeline · G06 Citizen graphics · G07 Environmental detail · G08 Lighting and atmosphere · G09 Interface refinement

## Phase 15 — Towards 1.0
- [ ] Playtesting: balance, tutorial clarity, music
- [ ] Cross-browser pass (Firefox, Safari, Edge) including saves
- [ ] Spread the settlement planner's periodic cost across ticks
- [ ] Accessibility review; keyboard-only menus
- [ ] Interactive first-game tutorial
- [ ] Larger worlds (512²+) with tilemap chunk streaming
