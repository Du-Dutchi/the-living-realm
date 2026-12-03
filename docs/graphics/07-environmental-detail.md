# Phase 07 — Environmental detail

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Create a rich miniature landscape with natural vegetation and settlement details.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/current-terrain.png)

![Reference B](references/environment.png)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Add seeded tree variants, canopies, trunks, bushes, reeds, rocks, stumps and ground cover. Add crop growth stages, ploughed rows, harvest visuals, barrels, crates, fences and carts. Add restrained smoke, windmill, water and weather animation. Decorative objects must not block paths or create resources.

## Acceptance criteria
Forests and farms look varied; resource depletion is reflected visually; decorations do not affect simulation; culling works.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
