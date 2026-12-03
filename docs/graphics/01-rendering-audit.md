# Phase 01 — Rendering audit

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Separate simulation from rendering before changing appearance.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/current-game.webp)

![Reference B](references/target-aoe2.webp)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Audit repository, actual engine, coordinate assumptions, save schema, pathfinding, input, fog and UI. Create a reversible graphics branch if Git is available; preserve baseline screenshots and saves. Introduce a renderer interface and read-only simulation snapshots. Write VISUAL_DESIGN.md and GRAPHICS_ROADMAP.md. Do not migrate until the audit identifies coupling and risks.

## Acceptance criteria
Baseline build and tests pass; same seeded simulation produces equivalent state with rendering disabled; rollback documented.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
