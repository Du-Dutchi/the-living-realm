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

## Phase 3 — Living citizens
- [ ] Fish in shallows/lakes; river banks and widening for large rivers
- [ ] A* pathfinding on the tile grid (move costs from terrain), path caching
- [ ] Citizen needs (hunger, rest, warmth) and utility AI
- [ ] Task board: gather, haul, eat, sleep
- [ ] Physical resources and a first stockpile
- [ ] Citizen inspector (read-only)

## Phase 4 — Governance and growth
- [ ] Policy system (labour priorities, rationing) wired into AI weights
- [ ] Autonomous building planner + construction (houses, stockpile, woodcutter, gatherer, farm)
- [ ] Population: births, ageing, death, immigration
- [ ] Health and happiness
- [ ] Management panels (policies, ledger, population)

## Phase 5 — Economy and logistics
- [ ] Production chains, workshops, tools
- [ ] Haulers, roads emerging from traffic
- [ ] Seasons affecting farming and needs (winter fuel)
- [ ] Economy overview and treasury/taxation

## Phase 6 — The wider realm
- [ ] Fog of war, scouting, exploration
- [ ] Expansion proposals and new settlements; inter-settlement trade
- [ ] Technology/knowledge
- [ ] Events: weather, fire, disease, bandits, merchants; security as a need

## Phase 7 — Persistence, polish and scale
- [ ] IndexedDB save/load with versioned migrations; autosave
- [ ] Simulation in a Web Worker
- [ ] Larger worlds (512²+) with tilemap chunk streaming
- [ ] Real pixel-art tilesets and sprites; audio and ambience
- [ ] Settings, accessibility, onboarding
