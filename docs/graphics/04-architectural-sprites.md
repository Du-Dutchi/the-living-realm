# Phase 04 — Architectural sprites

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Replace flat buildings with original dimensional medieval architectural sprites.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/current-game.webp)

![Reference B](references/architecture.png)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Create asset registry for hall, cottage, farm, lumber camp, quarry, warehouse, granary, well, workshop, marketplace, tower and bridge. Include footprint, ground anchor, bounds, variants, age, construction stages and separate shadow metadata. Use timber, thatch and stone with consistent lighting and scale. Start with hall, three cottages and farms. Never upscale old pixel art as final assets.

## Acceptance criteria
Buildings align with footprints, do not overlap incorrectly, show construction progress and are recognisable at strategic zoom. Missing assets are explicitly marked.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
