# Graphics roadmap and status

The source plan is in this folder (`01-…` to `10-…`). Each phase ends with tests, a type check, a production build, screenshots where possible, a report, and a commit tagged `graphics-pNN` on branch `graphics-overhaul`.

| Phase | Title | Status | Acceptance gate |
|---|---|---|---|
| 01 | Rendering audit | ✅ done (`graphics-p01`) | Baseline build and tests pass; same seed gives the same state with rendering disabled; rollback documented |
| 02 | Isometric projection | ✅ done (`graphics-p02`) | Round-trip coordinate tests; citizens walk behind and in front of structures; camera, selection and saves work |
| 03 | Terrain and water | ✅ done (`graphics-p03`) | No obvious square seams at normal zoom; banks match logical water; deterministic variation |
| 04 | Architectural sprites | ✅ done (`graphics-p04`) | Buildings align to footprints, sort correctly, show construction, are recognisable; missing assets marked |
| 05 | Blender asset pipeline | ✅ done (`graphics-p05`); scripts not yet run (no Blender here) | One original test building rendered, validated and loaded; camera, scale and light documented |
| 06 | Citizen graphics | ✅ done (`graphics-p06`) | Animation matches the task; no sliding or wrong facing; occlusion works; performance measured |
| 07 | Environmental detail | ✅ done (`graphics-p07`) | Varied forests and farms; depletion visible; decorations do not affect the simulation; culling |
| 08 | Lighting and atmosphere | ✅ done (`graphics-p08`) | Clear day, readable night; the fog hides activity; performance measured |
| 09 | Interface refinement | ✅ done (`graphics-p09`) | All controls work; UI scaling; keyboard shortcuts; several desktop sizes |

Phase reports are in `reports/`, screenshots in `screenshots/`.

## Rules that hold in every phase
- The simulation is never changed for appearance. `renderIndependence.test.ts` and the browser digest check must pass.
- The classic renderer stays selectable (`?renderer=ortho`) until the new one is complete, so a playable game exists throughout.
- No asset of unknown origin; nothing copied from the benchmark.

## Rollback
See `RENDERING_AUDIT.md`. The short version: `main` and tag `v0.14.0` are untouched; every phase is a tagged commit on `graphics-overhaul`, so `git checkout graphics-pNN` returns to any phase.
