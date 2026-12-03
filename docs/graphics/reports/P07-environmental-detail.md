# Phase 07 report: environmental detail

## What changed
- **`src/game/art/iso/scatter.ts`** (new, pure, tested): decides where props stand.
  - **Prop kinds:** broadleaf and conifer trees, stumps, bushes, berry bushes, boulders, iron rock, reeds, grass tufts, flowers and loose stones.
  - **Placement:** a jittered grid shuffled by the tile hash, so every tile looks the same each time it is seen.
  - **Forests:** 4 trees per forest tile and 6 per dense-forest tile, with a conifer share.
  - **Depletion:** standing trees scale with the timber remaining. Felled trees become stumps in a fixed order, so the trees still standing never move. A cleared forest keeps its stumps.
  - **Berry bushes** (open ground, or the undergrowth of a forest with wild food) are stripped bare when picked clean.
  - **Stone and iron deposits:** boulders shrink from 3 to 1 as the deposit is quarried, plus rubble.
  - **Ground cover:** reeds by water; tufts and flowers on grass; stones on hills and sand.
  - **Roads and footpaths** keep their middle clear.
- **`src/game/art/iso/props.ts`** (new): the prop atlas.
  - Painted at 2×, lit from the upper left like the buildings.
  - One atlas per season: spring blossom, autumn colours, bare broadleaf and snowy conifers in winter.
- **`src/game/scenes/PropRenderer.ts`** (new): props as pooled images, built only for tiles in view.
  - **Sorting:** props share the footprint depth sort with buildings and citizens, so people walk behind and in front of trees.
  - **What it reads:** the remembered map (fogged tiles keep what was last seen) and each tile's remaining amount, measured against the most it has held or a typical full deposit. Tiles under buildings carry none.
  - **Refresh:** when tiles change, when the view moves, and every 400 ms.
- **Level of detail:**
  - Props appear at zoom 0.34 and above and go below 0.30; the gap stops flicker at the threshold.
  - **Close:** forest tiles swap to new bare forest-floor tiles (leaf litter, moss, canopy shade), and the flat resource overlays hide because props show the same thing.
  - **Far:** the Phase 03 painted forest tiles and overlays return.
- **Farms** (`art/iso/buildings.ts`, registry): farms now come in 2 variants.
  - **Variant 0:** grain in long furrows. After the harvest it carries stooks on the stubble.
  - **Variant 1:** vegetable beds of cabbages and leeks, which grow through the crop calendar and stand half cleared after the harvest.
- **`renderStats`:** added `props` and `propMs`.

## Acceptance gate
| Criterion | Result |
|---|---|
| Varied forests and farms | ✅ Mixed broadleaf and conifer stands with undergrowth, seasonal leaves, and 2 farm layouts with harvest states (`p07-forest.png`, `p07-close.png`). |
| Depletion visible | ✅ Felled trees become stumps in place, cleared forest keeps its stumps, picked bushes go bare, and boulders shrink. All are covered by tests; `p07-felling.png` shows thinned stands 3 years in. |
| Decorations do not affect the simulation | ✅ Props are read-only images in the presentation layer; nothing is written back. The tick-1700 digest is unchanged: `1700:403106991:5b58ce32`. |
| Culling | ✅ Props exist only for tiles in view (plus a margin for tall trees), are pooled, and are released entirely below zoom 0.30 (`p07-far.png`: 0 props). |

**Checks:**
- `npm run check`: typecheck and 327 tests pass, including 8 new scatter tests (determinism, felling order, stumps, bare bushes, rubble, path clearance, bounds and sorting).
- `npm run build` passes.
- No console errors.

## Performance (headless Chrome, SwiftShader)
| View | Props in view | Prop refresh |
|---|---|---|
| Default zoom (0.5), settlement and forest | 2,119 | 19.5 ms first build; then under 1 ms per 400 ms check |
| Close (about 1.0) | 820–1,420 | 0.5–0.8 ms |
| Far (under 0.3) | 0 | none |

Prop images reuse a single atlas texture per season, so they batch in one draw call per texture. The atlas costs about 25 ms to paint and is painted once per season.

## Decisions and limitations
- **Procedural, original art,** consistent with the buildings and figures (ASSETS.md). The Blender pipeline (Phase 05) can supply rendered tree sprites later; they would drop into the same atlas frames.
- **Remaining amounts update silently.** The engine reports a tile change only on depletion, so partial felling shows up at the next 400 ms refresh rather than instantly.
- **Saved games:** a forest worked before it was loaded is measured against a typical full deposit, so it looks right without saved render state.
- **Chimney smoke in the dimetric view** moves to Phase 08, together with window glow and fire anchors (all need light and emitter anchors from the building painter).
- **No reference images** (`docs/graphics/references/`) were available for comparison.
- **Existing quirk:** buildings appear a moment after the first frame of a freshly loaded game. This also happened in Phase 06 (`p07-overview.png` was taken before they appeared).
