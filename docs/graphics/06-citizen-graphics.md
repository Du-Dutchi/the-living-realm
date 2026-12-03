# Phase 06 — Citizen graphics

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Make autonomous activity visually legible through detailed directional sprites.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/current-game.webp)

![Reference B](references/citizens.png)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Support eight directions where assets permit, idle/walk/work/carry/eat/rest animations, occupational clothing and tools, and actual inventory-driven carried goods. Interpolate movement and anchor feet consistently. Use atlases and distance-based animation simplification. Keep decision AI unchanged.

## Acceptance criteria
Animation matches actual task; no sliding or incorrect facing; occlusion works; large population performance measured.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
