# Rendering audit (graphics Phase 01)

Baseline: v0.14.0 (tag `v0.14.0`); work branch `graphics-overhaul`. Baseline screenshots and a baseline save are in `baseline/`.

## What was already right
- **The simulation is headless.** `src/engine` imports no DOM, Phaser or React, and `tsconfig.engine.json` makes that a compile error.
- **It is deterministic:** seeded generators and fixed ticks. Saves hold only simulation state, and a loaded game continues bit-identically.
- **Speed is independent of frame rate.** `SimulationDriver` feeds real time to a fixed-step clock, and the renderer never advances it.
- **The fog is a query.** `getTileVisibility` and `tileChangesSince` are the only way the renderer learns what is seen.
- **No commands from the renderer.** Input selects or observes citizens, hovers tiles and proposes a settlement site; nothing orders a citizen.

## Coupling found, and what Phase 01 did about it

| # | Finding | Risk for the overhaul | Phase 01 action |
|---|---|---|---|
| 1 | Square-tile maths inlined about 70 times (`TILE_SIZE` × or ÷ in WorldScene 29, EnvironmentRenderer 11, BuildingRenderer 8, CitizenRenderer 7) | Dimetric would need every site changed by hand | All renderer, picking, culling, camera and view conversions now go through `Projection` (`src/game/projection`). `OrthoProjection` reproduces the old maths exactly; tests cover the round-trips. |
| 2 | The view published to the minimap was a tile-space rectangle | A dimetric view is a diamond in tile space | `CameraBridge` publishes a `ViewQuad` (four corners); the minimap draws the polygon |
| 3 | Camera bounds assumed a world starting at (0, 0), `width × 16` wide | Dimetric bounds start at negative x | `CameraSettings.worldX` and `worldY`, from `projection.worldBounds()` |
| 4 | Renderers held the mutable `Simulation` | A renderer could change the realm | Renderers get a `WorldView`: deep-readonly and zero-copy (`src/game/view`) |
| 5 | No renderer abstraction: `PhaserGame` built the scene directly | Old and new views could not coexist | `Renderer` interface: `PhaserOrthoRenderer`, `NullRenderer`, `?renderer=` or the setting; public `pick()` |
| 6 | Fixed depth per layer, no per-entity sorting | Dimetric occlusion (walking behind houses) | Recorded. `Projection.depthOf` exists; sorting is Phase 02. |
| 7 | Procedural 16 px painters (`tiles/*`) | Cannot be upscaled into the target look | Kept as the classic renderer's assets. The pure rules (`visual/rules.ts`: poses, crops, tiers, light, weather) carry over to new renderers. |
| 8 | UI panels read `simulation.state` for data | Not a rendering risk | Left as is: React reads data, not drawing |
| 9 | Tilemap layers and the suitability overlay assume square cells | Dimetric needs its own ground layer | Marked in code; the Phase 02 renderer builds its own ground |

## Proof that rendering does not change the simulation
- **`stateDigest(sim)`** (`engine/persistence`) fingerprints the whole simulation: state, tick, generator and path cache.
- **Node test** (`src/game/view/renderIndependence.test.ts`): two runs of the same seed for 12 days, one with a stand-in renderer reading everything through `WorldView` every 5 ticks. The digests are equal every day.
- **Browser check** (headless Chrome over DevTools): seed greenvale paused at tick 1700 gives `1700:403106991:5b58ce32` with `?renderer=ortho`, with `?renderer=none`, and in Node. It is unchanged after 2.5 s of rendering.

## Limits of the read-only guarantee
TypeScript treats a `readonly` property as assignable to a mutable one. `WorldView` therefore stops direct writes from renderer code, but cannot stop a mutating engine helper that takes a mutable type. The digest test is the backstop, and renderer code must only call pure helpers.

## Rollback
- Everything is on branch `graphics-overhaul`; `main` and tag `v0.14.0` are unchanged.
- To return: `git switch main`, or check out tag `v0.14.0`.
- Inside the branch, the classic renderer stays the default (`renderer = 'ortho'`) until a later phase is approved. `?renderer=ortho` always brings it back.
- Saves are renderer-independent: the format is unchanged in this phase, and the baseline save in `baseline/` loads on both.
