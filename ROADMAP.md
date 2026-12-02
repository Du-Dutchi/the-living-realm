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

## Phase 2 — Living citizens
- [ ] Richer world gen: rivers, fertility, resource nodes (trees, stone, berries, fish)
- [ ] A* pathfinding on the tile grid (move costs from terrain), path caching
- [ ] Citizen needs (hunger, rest, warmth) and utility AI
- [ ] Task board: gather, haul, eat, sleep
- [ ] Physical resources and a first stockpile
- [ ] Citizen inspector (read-only)

## Phase 3 — Governance and growth
- [ ] Policy system (labour priorities, rationing) wired into AI weights
- [ ] Autonomous building planner + construction (houses, stockpile, woodcutter, gatherer, farm)
- [ ] Population: births, ageing, death, immigration
- [ ] Health and happiness
- [ ] Management panels (policies, ledger, population)

## Phase 4 — Economy and logistics
- [ ] Production chains, workshops, tools
- [ ] Haulers, roads emerging from traffic
- [ ] Seasons affecting farming and needs (winter fuel)
- [ ] Economy overview and treasury/taxation

## Phase 5 — The wider realm
- [ ] Fog of war, scouting, exploration
- [ ] Expansion proposals and new settlements; inter-settlement trade
- [ ] Technology/knowledge
- [ ] Events: weather, fire, disease, bandits, merchants; security as a need

## Phase 6 — Persistence, polish and scale
- [ ] IndexedDB save/load with versioned migrations; autosave
- [ ] Simulation in a Web Worker
- [ ] Chunked tilemap rendering for larger worlds
- [ ] Real pixel-art tilesets and sprites; audio and ambience
- [ ] Settings, accessibility, onboarding
