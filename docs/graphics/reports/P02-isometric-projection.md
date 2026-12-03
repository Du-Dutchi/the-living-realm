# Phase 02 report: isometric projection

## What changed
- `src/game/projection/dimetric.ts`: `DimetricProjection(128, 64)`.
  - `screenX = (x − y)·W/2` and `screenY = (x + y)·H/2`, with an exact inverse.
  - Tile picking, footprint corners and bounds, map bounds, the view as a diamond in tile space, and the tiles a view can show (for culling and scanning).
  - `depthOf = x + y`.
- `src/game/tiles/isoTiles.ts`: placeholder dimetric tileset painted in code. It uses the same index layout as the classic one, so the tile logic is shared. Contents:
  - every terrain with variants, in four seasons and four water frames;
  - resource overlays, path levels, bridges, fog and remembered fog;
  - suitability diamonds.
- `src/game/tiles/isoBuildings.ts`: placeholder building volumes for every type.
  - Each footprint has lit south-west and shaded south-east walls, gabled or pyramid roofs, palettes for the three architectural tiers, farm crop stages, a quarry pit, a well, a granary on stilts, market stalls and a stone scriptorium.
  - Each has a timber skeleton for construction.
- `WorldScene`:
  - builds isometric Phaser tilemaps. Phaser only parses arrays as orthogonal, so the parsed map is switched to isometric and its tiles re-placed. Layers are offset by −W/2 so diamonds sit exactly on the projection.
  - iso suitability overlay (diff-updated);
  - diamond site markers, scaled carts, per-projection camera limits.
- `BuildingRenderer`:
  - iso art anchored at the footprint's north corner;
  - depth `2 + (x + y + w + h − 1)·0.01`;
  - construction rises by cropping from the ground up;
  - overlays follow the footprint diamond;
  - a "fronts" grid gives, for tiles east or south of a building, the depth a figure there must exceed.
- `CitizenRenderer`: figures at 2.75× on the iso map, with depth from `x + y` raised above any building they stand in front of. Picking and selection are scaled to match.
- `Renderer`: `PhaserMapRenderer(id, projection)`. The renderer ids are now `ortho | iso | none`, there is a new Settings choice "Map view", and `?renderer=iso` still overrides the setting.

## Acceptance gate
- **Round-trip coordinate tests:** `projection.test.ts` has 5 new dimetric tests: 200 random round trips, the corners of a tile pick that tile, footprints, view, depth.
- **Citizens walk behind and in front of structures:** depth sorting plus the fronts grid (see `p02-iso-close.png`, where figures stand in front of the hall and behind the houses).
- **Camera, selection and saves:**
  - pan, zoom and home all work;
  - `pick(700, 425)` returns the tile under the cursor;
  - the minimap shows the view diamond;
  - saves hold no render data, so they are unaffected.
- **Simulation untouched:** seed greenvale at tick 1700 gives the digest `1700:403106991:5b58ce32` with `ortho`, `iso`, `none` and in Node.
- **Results:** `npm run check` passes (286 tests); `npm run build` passes; there are no console errors or warnings in the iso view.

## Screenshots
- `screenshots/p02-iso-overview.png`: zoom 0.5.
- `screenshots/p02-iso-close.png`: closer zoom with activity bubbles.
- `screenshots/p02-classic-same-tick.png`: the classic view at the same tick, unchanged.

## Limitations, carried to later phases
- All iso art is placeholder (Phases 03, 04 and 06 replace it). The tiles are flat diamonds with hard edges between terrain types: no transitions or banks yet (Phase 03).
- Building–building sorting uses the front-corner key. That is correct for the non-overlapping footprints the simulation produces, but long thin footprints side by side could mis-sort in rare cases (to revisit with real sprites in Phase 04).
- Chimney smoke, window glow and hall fires are disabled in iso until sprites carry anchors (Phases 04 and 08). Weather particles are still sized for 16 px tiles (Phase 08).
- Performance was measured only headless (software GL), where it is not meaningful. The tilemaps are culled by Phaser's isometric culler. A GPU measurement is due in Phase 06, with figures on screen.
