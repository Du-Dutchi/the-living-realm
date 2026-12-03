# Phase 05 report: Blender asset pipeline

## Summary
The pipeline is built end to end:
- Blender scripts (model, camera, light, renders, shadow pass, manifest);
- a validator;
- a run-time loader that swaps a rendered sprite in for the matching procedural one.

**Blender is not installed in this environment, so the Blender scripts have not been executed and no Blender renders exist.** This follows the phase spec ("provide runnable scripts and setup instructions, not fabricated renders").

The game side (manifest → loader → renderer) is proven with a clearly labelled **fixture**: the procedural cottage exported through the same manifest format. The first real render needs one command on a machine with Blender (see "To finish the acceptance test").

## What changed
- **`tools/blender/realm_pipeline.py`** (new). It sets up:
  - Cycles, the Standard view transform, transparent film and RGBA PNG;
  - the sun and sky;
  - model import (glb, gltf, obj, fbx, blend);
  - normalisation onto a `w × h` footprint;
  - `frame_camera`: orthographic, rotation (60°, 0, 45°), sized to the model plus its shadow reach; returns the anchor;
  - a shadow-catcher pass whose RGB is forced to black;
  - manifest writing (add or replace by key, sorted).
- **`tools/blender/render_asset.py`** (new): the CLI. It handles footprint, variant, tier, stage, look and resolution, `stage_*` collections, `--directions N`, `--frames A:B`, and required provenance flags.
- **`tools/blender/build_test_cottage.py`** (new): an original cottage built from primitives (stone plinth, timber frame, daub, thatch, chimney), with materials from procedural noise, in all four construction stages. This is the acceptance test.
- **`tools/blender/README.md`** (new): install, commands, conventions (units, axes, camera, scale, light, colour, shadow), the manifest, validation and provenance rules.
- **`src/game/art/sprites/manifest.ts`** (new, pure): the manifest schema (version 1), `spriteKey`, and `validateManifest`. It checks:
  - schema, duplicates, stage, tier and scale;
  - footprint against the simulation;
  - provenance;
  - images: present, size, alpha, anchor, border clipping, empty, black fringes, dark-only shadows.
- **`src/game/art/sprites/png.ts`** (new): a dependency-free 8-bit PNG decoder (all five row filters), used by the validator and tests.
- **`tools/assets/validate-sprites.ts`** (new): the validator CLI on Node's type stripping; exits 1 on any problem.
- **`src/game/art/sprites/loader.ts`** (new):
  - `spriteManifestUrl`: default set, `?sprites=<set>` or `?sprites=off`;
  - `fetchSpriteManifest`: a missing or invalid manifest silently falls back to procedural art.
- **`BuildingRenderer`**:
  - loads manifest sprites and their shadows through Phaser's loader;
  - `isoTexture` and `isoShadowTexture` prefer a rendered sprite for the exact building, variant, tier, stage and look;
  - anchoring now uses the art's own size, scale and alpha;
  - `renderStats.renderedSprites` counts the sprites drawn this way.
- **`src/game/art/registry.ts`**: `SUN_SHADOW_PER_PX`. Procedural shadows now fall along the Blender sun (tile (+1, −0.5), 45° down; to the right on screen) instead of the earlier ad hoc lower-right offset. The shadow canvas reach grew from 1.7 to 2.2 tiles.
- **`public/assets/sprites/manifest.json`**: the default set, empty for now.
- **`public/assets/sprites/fixture/`**: 4 sprites and 4 shadows, plus a manifest. Provenance says "NOT a Blender render".
- **`src/main.tsx`**: `__render.stats` (development only).
- **`src/node-test-shims.d.ts`**: minimal types for the three Node built-ins the tests use, instead of adding `@types/node`.

## Acceptance gate
| Criterion | Result |
|---|---|
| One original test building can be rendered | **Script ready, not run here:** `build_test_cottage.py` is original geometry with no external model. Blender is unavailable. |
| …validated | ✅ The validator passes the fixture (`✓ 4 sprite(s) valid`). Unit tests cover every rejection path, plus a round-trip PNG decode with all five filters. |
| …and loaded in game | ✅ With `?renderer=iso&sprites=fixture`, `renderedSprites = 1`: the one cottage whose stable variant is 0. It sits pixel-identically to the procedural one (`p05-fixture-sprites.png` vs `p05-procedural.png`), which proves the anchor, scale and shadow contract. |
| Camera, scale and lighting documented | ✅ `tools/blender/README.md` and the `realm_pipeline.py` header. The sun is shared with the game through a test (`SUN_SHADOW_PER_PX`). |
| All asset provenance recorded | ✅ Per-sprite provenance is required by the validator. ASSETS.md has rows for the fixture and the pipeline. |

**Checks:**
- `npm run check`: typecheck and 308 tests pass. New tests: 11 for manifest, decoder and loader, plus 1 for sun alignment.
- `npm run build` passes.
- No console errors.
- The tick-1700 digest is `1700:403106991:5b58ce32` with sprites on and off (rendering never touches the simulation).

## To finish the acceptance test (needs Blender)
```powershell
blender -b -P tools/blender/build_test_cottage.py -- --out public/assets/sprites/blender-test
node tools/assets/validate-sprites.ts public/assets/sprites/blender-test/manifest.json
npm run dev
```
Then open `http://localhost:5173/?renderer=iso&sprites=blender-test`. If the result is good, copy or merge the entries into `public/assets/sprites/` and add an ASSETS.md row.

## Performance
- Rendered sprites are ordinary textures, loaded once per look through Phaser's loader.
- With an empty default manifest there is one small JSON fetch at start-up and nothing else.
- The headless (software GL) frame rate was unchanged between sprites on and off: about 7–8 fps under SwiftShader, which is not representative of real GPUs.

## Decisions and limitations
- **Individual PNGs, not atlases.** The manifest keys sprites by look, and an atlas can later map the same keys to frames without changing the format. Atlasing pays off once there are dozens of rendered looks.
- **Directions and frames** are encoded in `look` (`green_d3`, `green_f07`). The building renderer only uses whole looks today; units, carts and animations will use them when their phases arrive.
- **Light differs from the procedural art.** The procedural art lights the south-west wall at 100 % and the south-east wall at 72 %. A physical sun from the upper left puts the south-east wall in shade (sky fill only). Rendered sprites will therefore show slightly stronger contrast on that face. Shadows now agree.
- **The fixture is not a render.** It exists only to test the loader, and is loaded only by `?sprites=fixture`.
- **Not executed here:** the Blender scripts are written against the Blender 4.2 Python API, but no Blender was available to run them. Expect small API fixes on first run, for example shadow-catcher and `visible_camera` behaviour, which vary between versions.
