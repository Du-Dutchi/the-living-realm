# Phase 06 report: citizen graphics

## What changed
- **`src/game/art/iso/rig.ts`** (new, pure, tested):
  - The figure rig: joints (hips, knees, feet, shoulders, elbows, hands, neck, head, pelvis, chest), a held tool, a shoulder load, and a lying flag. Posed per pose and frame, with lean, crouch, jump and lie-down helpers.
  - `projectPoint`: the game's 30° camera at any of 8 facings.
  - `facingOf(dx, dy)`: tile movement to a screen facing. Tile +x+y points straight down the screen.
  - `paintedFacing`: 5 painted facings; NW, W and SW mirror NE, E and SE.
  - `strideFrame`: walk frames follow the distance walked, 0.18 tiles per frame.
  - `figureDetail`: distance LOD.
  - `hatFor`: occupational headwear.
- **`src/game/art/iso/figures.ts`** (new): the painter.
  - **Parts:** rounded, outlined limbs with a highlight toward the light; a tunic hull from shoulders to a flared hem with a lit-left gradient; a belt; a shaded head with eyes when the face is visible; hair as a cap (plus a back drape for long hair); hats; tools; bedding and a ground shadow.
  - **Order:** parts are depth-sorted per facing.
  - **Sheets:** gear (colour), skin, cloth, hair-short and hair-long, 3 hats, and 5 cargo loads.
  - **Erasing:** each sheet is erased wherever a part of a lower layer is in front. Stacking the layers in the renderer therefore reproduces the painted occlusion, and omitting a layer leaves no hole.
- **`CitizenRenderer`**: the dimetric path is rewritten.
  - Each citizen is 6 images: gear, skin, cloth, cargo, hair, hat. Grey layers are tinted from the existing appearance rules (tunic by trade, skin and hair by household).
  - **Facing:** citizens face their movement. At work they face the tile they work on when it is beside them.
  - **Stride:** walking advances by distance, so feet never slide, at 1× or 10×.
  - **Load:** the cargo sheet matches `inventory.good`, and appears only in the carry pose, which needs real goods in hand.
  - **Detail:** below 14 px tall on screen, hair and hats are skipped and work poses hold still.
  - **Updates:** frames, mirroring, scale and layer visibility are applied only when they change. Depths are set only when they change.
  - **Lazy sheets:** hat, long-hair and load sheets are painted on first use.

  The classic path is unchanged apart from a refactor.
- **`visual/rules.ts`**: `depositing` now shows the stooping (gather) pose instead of standing idle at storage, in both views.
- **`renderStats`**: `citizenMs`, `figurePaintMs`, `figureSheets`.

## Acceptance gate
| Criterion | Result |
|---|---|
| Animation matches the actual task | ✅ The pose comes from `activity` and `action.phase` (the AI is unchanged). Tools match the task, the load matches the inventory, and depositing stoops. Tests cover tools, cargo only when carrying, and depositing. |
| No sliding | ✅ The stride is driven by distance walked (`strideFrame`, tested); teleports and journeys (jumps of 2+ tiles) are ignored. |
| No incorrect facing | ✅ 8 facings from the movement vector (`facingOf`, tested on all 8 directions), or from the work tile. Facing is kept while standing still. |
| Occlusion works | ✅ Figures share the footprint depth sort with buildings, using `frontDepthAt`, so they stand in front of walls they are before. In `p06-close.png` a figure behind the lower cottage is hidden, with only its bubble showing. Inside a figure, layer erasing keeps arms, loads and hair in the right order. |
| Large population performance measured | ✅ See below. |

**Checks:**
- `npm run check`: typecheck and 319 tests pass, including 11 new rig and animation tests.
- `npm run build` passes.
- No console errors.
- The tick-1700 digest is unchanged: `1700:403106991:5b58ce32`.

## Performance (headless Chrome, SwiftShader software GL)
612 citizens (600 extra settlers added in the dev page for measurement), all on screen:

| View | Zoom | Posing CPU per frame (avg of 120) | Frame median |
|---|---|---|---|
| Classic | default | 4.3 ms | 125 ms |
| Iso | default | 16.1 ms | 342 ms |
| Iso | close | 21.7 ms | 615 ms |
| Iso | far (simplified) | 6.8 ms | 435 ms |

**Reading these numbers:**
- **Frame times are bound by software rasterisation.** A CPU profile of the iso crowd scene shows the main thread 83% idle, with `poseIso` at 0.4% of samples.
- **The iso path draws more sprites:** 6 per figure against 2 in classic, so 3,600 for 612 citizens. Phaser batches them across the 8 to 13 sheet textures.
- **Real GPUs:** there is no hardware GPU here to measure on. Expect the iso frame cost to scale with sprite count and stay small against a 16 ms budget.

**Sheets:**
- Each sheet is 1152 × 930 (about 4.3 MB of texture); a cargo sheet is 1152 × 186.
- The five base sheets come to about 18 MB; with every hat and long hair in use, about 35 MB.
- Painting all sheets takes about 0.5 s of CPU. Under software GL the texture upload dominates (about 0.4 s per sheet). Lazy sheets keep start-up to what is on screen.

## Decisions and limitations
- **Procedural, original art,** consistent with the buildings (ASSETS.md). The Phase 05 Blender pipeline can later render figures through the same rig conventions: `render_asset.py --directions 8 --frames`.
- **Mirrored facings flip the light** for NW, W and SW, as most isometric games do. Painting all 8 facings would cost 60% more texture memory.
- **Atlases:** the layers are atlas sheets with named frames. Further packing (for example, all hats in one sheet) can come later.
- **Sizing:** figures are drawn at 0.75 of the rig's size, about 30 world px for an adult, so they stay legible next to the buildings. Children are drawn at 0.75 of that.
- **The headless captures are stills.** The stride and facing rules are unit-tested; a live check in a real browser is still worthwhile.
- **Lying figures** (rest and sick) lie along their last facing on a bedroll. A blanket for the sick is not drawn yet.
