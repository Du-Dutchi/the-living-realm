# Phase 02 — Isometric projection

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Replace orthogonal display with fixed 2:1 dimetric projection, without changing logical tiles.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/current-game.webp)

![Reference B](references/architecture.png)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Implement screenX=(x-y)*tileWidth/2 and screenY=(x+y)*tileHeight/2, with inverse transform, camera offsets and zoom. Start with configurable 128×64 display tiles; calibrate scale against existing footprints. Anchor sprites at ground contact. Implement footprint-aware occlusion, stable depth ordering, picking, interpolation, culling, minimap and fog alignment. Keep old renderer selectable during migration.

## Acceptance criteria
Round-trip coordinate tests pass; citizens walk behind and in front of structures correctly; camera, selection and saves still work.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
