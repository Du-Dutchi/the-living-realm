# Phase 09 — Interface refinement

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Retain existing medieval UI identity while improving readability and polish.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/current-interface.png)

![Reference B](references/target-aoe2.webp)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Preserve resource bar, left navigation, council warnings, minimap, simulation speed, policy sliders and inspection panels. Refine timber/bronze/parchment treatment, icons, spacing, typography and tooltips. Add UI scaling and observation mode. Target screenshot is world-art reference only, not a UI layout reference.

## Acceptance criteria
All existing controls remain functional; panels do not obscure excessive world area; keyboard shortcuts and multiple desktop sizes tested.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
