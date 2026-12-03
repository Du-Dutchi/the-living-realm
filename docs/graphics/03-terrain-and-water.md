# Phase 03 — Terrain and water

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Make terrain look continuous and natural rather than square and repetitive.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/current-terrain.png)

![Reference B](references/terrain.png)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Use seeded texture variants, neighbour-aware transition masks, blended grass/dirt/rock/sand edges, natural shoreline masks and animated water. Separate visual decoration from resource tiles. Preserve terrain collision and resource data. Batch textures and cache static chunks. Do not alter river routes solely for appearance.

## Acceptance criteria
No obvious repeating square boundaries at normal zoom; riverbanks match logical water; same seed yields same visual variation; no gameplay changes.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
