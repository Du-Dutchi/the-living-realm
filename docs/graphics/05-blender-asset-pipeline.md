# Phase 05 — Blender asset pipeline

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Produce consistent original pre-rendered sprites from 3D models.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/architecture.png)

![Reference B](references/target-aoe2.webp)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Create Blender Python scripts for model import, scale normalisation, orthographic camera matching projection (approximately 30° elevation for 2:1 ground axes), consistent upper-left lighting, transparent PNG export, separate shadows, directional renders and animation frames. Export anchor/footprint metadata and atlas manifests. Add validation and licence register. If Blender or models are unavailable, provide runnable scripts and setup instructions, not fabricated renders.

## Acceptance criteria
One original test building can be rendered, validated and loaded in game; camera, scale and lighting documented; all asset provenance recorded.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
