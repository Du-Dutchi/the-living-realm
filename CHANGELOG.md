# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer while pre-1.0 (minor = phase).

## [Unreleased]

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
