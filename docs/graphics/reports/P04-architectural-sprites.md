# Phase 04 report: architectural sprites

## What changed
- **`src/game/art/registry.ts`** (new). The `BUILDING_ASSETS` registry holds, per entry:
  - id, simulation type, name, footprint (taken from `BUILDING_DEFS`, never changed), reserved height (rise);
  - variants, tiers, stages;
  - shadow (separate sprite, alpha);
  - status (`procedural` / `placeholder` / `missing`), source, licence, notes.

  It also provides:
  - `variantFor(type, id)`: stable per building;
  - `stageFor(labour)`: frame below 35 %, walls below 70 %, roof below 100 %, then complete;
  - `paintBuilding(type, look)`: returns canvas, anchor, scale and rise;
  - `paintBuildingShadow(type, variant, stage)`.
- **`src/game/art/iso/kit.ts`** (new):
  - projection onto sprite canvases at `RES = 2`;
  - `face()` paints in a face's own (u, v) space via an affine transform clipped to the face, so courses, boards and straw follow the wall and roof planes;
  - materials: thatch, clay tile, slate, shingle, plaster, timber framing, stone, planks, doors, windows, snow.
- **`src/game/art/iso/buildings.ts`** (new):
  - a `house()` composer: plinth, walls, gable, roof (gabled along either axis, or hipped), rafters, chimney, door and windows, all aware of the construction stage;
  - props: blocks, barrels, log piles, fences, yards;
  - one composer per building type;
  - solid volumes recorded for shadows.
- **`BuildingRenderer`**:
  - iso sprites come from the registry, keyed by type, variant, tier, stage and look (crop or snow);
  - they are anchored at the footprint's north corner and scaled ½;
  - the ground shadow is a separate image at depth 1.9 (under all buildings and figures);
  - construction no longer crops; it shows each stage's sprite, with scaffold poles.
- **`createGame` and `WorldScene`**: the iso renderer turns off `pixelArt` and `roundPixels` (smooth filtering for scaled high-resolution art). The classic renderer is unchanged.
- **Removed**: `src/game/tiles/isoBuildings.ts` (the Phase 02 placeholder volumes).

## Acceptance gate
- **Buildings align with footprints:** every sprite's anchor is the footprint's north corner (registry test: footprints equal the simulation's). Yards and plinths sit inside the footprint diamond (`p04-close.png`).
- **They do not overlap incorrectly:** depth uses the footprint's front corner (Phase 02). Shadows are drawn under everything, so they never darken a neighbouring roof.
- **Construction progress shows:** the site, then frame, walls with bare rafters, the roof half covered, and complete. See `p04-catalogue.png` (bottom row); the progress bar remains.
- **Recognisable at strategic zoom** (`p04-far.png`): the hall, cottages, fields and barns all read clearly.
- **Missing assets are explicitly marked:** `tower: missing` (no such building in the simulation) and `bridge: placeholder`. A test asserts exactly these.
- **Results:** `npm run check` passes (296 tests); the build passes; there are no console errors; the tick-1700 digest is unchanged.

## Performance
Sprites are painted lazily, once per type, variant, tier, stage and look, and cached as textures. A 2 × 2 cottage is about 600 × 450 px at 2×. In the screenshots only the textures in use are created (about 25), with roughly 1 ms of painting each.

## Decisions and limitations
- All art is painted in code (original), in line with ASSETS.md. Phase 05 adds a Blender pipeline to replace entries one at a time; only the registry entry's painter, source and status change.
- Chimney smoke and window glow are still off in iso. The registry has no light or smoke anchors yet (Phase 08).
- The bridge is a flat ground tile; a raised deck sprite is outstanding.
- Citizens (still 16 px art scaled up) look soft beside the buildings until Phase 06.
