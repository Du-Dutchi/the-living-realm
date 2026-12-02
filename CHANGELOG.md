# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer while pre-1.0 (minor = phase).

## [Unreleased]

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
