# Phase 08 — Lighting and atmosphere

## Instructions for Claude Code
Read CLAUDE.md and existing project documentation. Inspect the actual implementation before editing. Preserve the autonomous governance simulation, policies, resources, construction, population, trade, exploration, hazards and save compatibility. Do not add direct citizen commands or manual building placement.

## Goal
Create readable daylight and convincing seasonal/night atmosphere.

## Visual references
Open these local images using your image-reading capability before implementation. They are reference material only, not assets to import into the game.

![Reference A](references/current-game.webp)

![Reference B](references/lighting.png)

The supplied Age of Empires II screenshot is a benchmark for dimensionality, materials, terrain and visual density, not a request to copy its proprietary artwork. Crops retain the original screenshot content.

## Implementation
Match baked directional lighting across assets; use soft contact shadows and avoid double shadows. Add smooth day/night colour grading, window glow, campfires, weather and seasonal textures. Blend fog edges without exposing hidden units, shadows or activity. Add quality settings.

## Acceptance criteria
Daylight is clear; night remains readable; fog hides current activity; seasonal changes preserve gameplay state; performance measured.

## Completion gate
Run available tests, type checks and production build. Capture a comparable screenshot if the environment supports it. Report changed files, test results, performance observations, missing assets, limitations and decisions. Update project documentation. Stop after this phase; do not implement subsequent phases without approval.
