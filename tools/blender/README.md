# Blender sprite pipeline

Turns original 3D models into sprites that drop straight into the isometric renderer: same projection, same scale, same sun, with a separate shadow pass and a manifest the game loads. Added in graphics Phase 05.

The game never needs Blender. Without rendered sprites it uses its procedural art (`src/game/art/iso`). Each rendered sprite replaces exactly one procedural look: building, variant, age tier, construction stage and look.

## Install

1. Install **Blender 4.2 LTS or later** from blender.org. It is free and GPL; the renders you make with it are yours. No add-ons are needed.
2. Make sure `blender` is on your PATH, or call it by its full path, for example:

   ```powershell
   & "C:\Program Files\Blender Foundation\Blender 4.2\blender.exe" --version
   ```

3. Node 23 or later runs the validator (`node tools/assets/validate-sprites.ts`); it uses Node's built-in TypeScript support.

## Quick start: the acceptance test building

`build_test_cottage.py` builds an original timber-framed cottage from primitives, so it needs no model. It renders all four construction stages:

```powershell
blender -b -P tools/blender/build_test_cottage.py -- --out public/assets/sprites/blender-test
node tools/assets/validate-sprites.ts public/assets/sprites/blender-test/manifest.json
npm run dev
```

Then open `http://localhost:5173/?renderer=iso&sprites=blender-test`. Cottages whose stable variant is 0 now draw the rendered sprite. In development, `__render.stats.renderedSprites` in the browser console counts them.

## Rendering your own model

```powershell
blender -b -P tools/blender/render_asset.py -- --model models/cottage.glb --building house --footprint 2x2 --variant 0 --tier 0 --look green --out public/assets/sprites --author "Your Name" --licence "CC0-1.0" --source "Modelled for The Living Realm"
```

| Option | Meaning |
|---|---|
| `--model` | `.glb`, `.gltf`, `.obj`, `.fbx`, or a `.blend` (all its objects) |
| `--building` | the simulation's building type: `communal_hall`, `house`, `farm`, `lumber_camp`, `quarry`, `warehouse`, `well`, `granary`, `workshop`, `market`, `scriptorium` |
| `--footprint` | `WxH` in tiles. It must equal the simulation's footprint; the validator checks this |
| `--variant`, `--tier` | which variant, and which age (0 founding, 1 growth, 2 established) |
| `--stage` | `frame`, `walls`, `roof` or `complete`; used when the model has no stage collections |
| `--look` | `green` normally; `snow` for winter; for farms, the crop stage (`bare`, `sprouts`, `green`, `golden`, `stubble`) |
| `--res` | render scale; the default 2 renders at 2× and the game draws at ½ |
| `--no-normalise` | the model is already authored at 1 unit = 1 tile on its footprint (recommended) |
| `--directions N` | render N rotations (units, carts); each becomes look `<look>_dK` |
| `--frames A:B` | render animation frames A..B; each becomes look `<look>_fNN` |
| `--author`, `--licence`, `--source` | provenance; all are required and written into the manifest |

**Construction stages.** If the model has collections named `stage_frame`, `stage_walls`, `stage_roof` and `stage_complete`, each one is rendered on its own as that stage.

Each run adds or replaces entries in `<out>/manifest.json`. `public/assets/sprites/manifest.json` is the set the game loads by default. `?sprites=<name>` loads `public/assets/sprites/<name>/manifest.json` instead, and `?sprites=off` uses the procedural art only.

## Conventions

These are fixed, so that every sprite lines up with the tiles and with every other sprite.

**Units and axes**
- 1 Blender unit = 1 map tile.
- Tile x runs along **+X** and tile y along **−Y**. A `w × h` footprint therefore spans X ∈ [0, w], Y ∈ [−h, 0], with the ground at Z = 0.
- The origin is the footprint's **north corner**, which is the sprite's anchor.

**Camera**
- Orthographic, rotation (60°, 0°, 45°). That is 30° elevation and 45° azimuth, which gives exact 2:1 ground axes.
- At `--res 1`, one tile's diamond is 128 × 64 px, matching `DimetricProjection`:
  - 1 unit along a ground axis = 128/√2 = 90.51 px on screen;
  - 1 unit of height = 90.51 × cos 30° = 78.38 px.
- `frame_camera` sizes the image to the model plus its shadow reach, with 12 px of padding × res.

**Light**
- One sun travelling along Blender (1, 0.5, −1.118), that is tile (+1, −0.5) and 45° down. Light comes from the screen's upper left:
  - the south-west walls (facing +tile y) are lit;
  - the south-east walls (facing +tile x) are in shade;
  - shadows fall to the right.
- A soft sky fill (0.55) keeps the shaded side readable.
- The game's procedural shadows use the same sun (`SUN_SHADOW_PER_PX` in `src/game/art/registry.ts`). A test keeps the two in step.

**Output**
- Cycles, 96 samples, denoised.
- Standard view transform (not Filmic or AgX), so colours match the procedural art.
- RGBA 8-bit PNG with a transparent background and straight alpha.

**Shadow**
- A second render in which the model is invisible to the camera and a shadow-catcher plane receives its shadow.
- The colour is forced to black, so only alpha carries the shadow.
- The game draws it under every building and figure, at the manifest's `alpha` (0.32 by default).

## Manifest

Defined and documented in `src/game/art/sprites/manifest.ts` (version 1). One entry per sprite holds:

| Field | Contents |
|---|---|
| identity | `building`, `variant`, `tier`, `stage`, `look` |
| image | `file`, `width`, `height` |
| `anchor` | the north corner in image pixels |
| `scale` | 1 / res |
| `footprint` | in tiles |
| `shadow` | its own file, size, anchor and alpha |
| `provenance` | `source`, `author`, `licence`, `tool`, `created` |

Sprites are individual PNGs, loaded on demand by `BuildingRenderer`. A texture atlas can be added later without changing the manifest's meaning: the loader would resolve frames instead of files.

## Validation

```powershell
node tools/assets/validate-sprites.ts public/assets/sprites/manifest.json
```

The validator fails (exit 1) on any of these:
- a wrong version or schema;
- duplicate sprites;
- an unknown stage, or a tier outside 0–2;
- a bad scale, or a non-integer footprint;
- a missing image, or a size that differs from the manifest;
- no alpha channel;
- an anchor outside the image;
- pixels touching the image border (a clipped render);
- an empty render;
- black semi-transparent edges (premultiplied alpha);
- light pixels in a shadow pass;
- incomplete provenance or an unknown licence.

The unit tests (`src/game/art/sprites/manifest.test.ts`) also check footprints against the simulation's `BUILDING_DEFS`.

## Provenance rules

- **Models.** Only original models, or models whose licence allows redistribution in a commercial game (CC0 preferred).
- **Before committing a sprite,** record the author, source URL or "original" and licence in the manifest **and** add a row to `ASSETS.md`.
- **Never use** assets of unknown origin, or anything taken from other games. Age of Empires II is a quality benchmark only.
- **The pipeline fixture** (`public/assets/sprites/fixture/`) is the procedural cottage exported through the manifest format to test the loader. It is labelled "NOT a Blender render" and must never be presented as one.
