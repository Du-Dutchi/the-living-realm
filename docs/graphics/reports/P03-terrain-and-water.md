# Phase 03 report: terrain and water

## What changed
- **`src/game/tiles/transitions.ts`** (new, pure, with 5 tests in `transitions.test.ts`):
  - Ranks the blend classes from deep water up to mountain.
  - `fringeAt(terrainAt, x, y, dir, hash)` picks, for each of a tile's four edge layers, one of:
    - an edge fringe (the higher neighbour across that edge spreads over this tile);
    - a shoreline, when water meets land;
    - an outer-corner fringe, used only when both edges at that corner are empty, so it can share the layer;
    - nothing.
  - Each boundary is drawn once (only the lower side shows it). This is tested for all terrain pairs.
- **`src/game/tiles/isoTiles.ts`:**
  - fringe tiles for every class, edge, corner and variant (128 tiles), each painted from that terrain's ground with a gradient mask roughened by seeded blobs;
  - shoreline tiles (dark wet bank and pebbles, with foam that moves with the four water frames);
  - soft low-frequency patches on every tile;
  - 4 px overlap inside the frame (no zoomed-out seams); hidden fog grown 3 px, remembered fog edge-exact.
- **`WorldScene`:**
  - four edge layers between terrain and paths;
  - `refreshEdges` updates the 3 × 3 tiles around any terrain change from the tile change log (never a full scan);
  - a ground-coloured underlay polygon under the map.

## Acceptance gate
- **No obvious repeating square boundaries at normal zoom:** see `p03-overview.png` and `p03-close.png`. Zoomed far out (`p03-far.png`), the diamond grid present after Phase 02 is gone.
- **Riverbanks match logical water:** banks are painted inside the water tiles at 24 % depth, so the water's outline stays on the logical tiles (`p03-river.png`).
- **The same seed gives the same visual variation:** every choice is from `tileHash(x, y)` and seeded generators; there is no `Math.random` in the tile paint.
- **No gameplay changes:** the digest at tick 1700 is `1700:403106991:5b58ce32` again, unchanged. `npm run check` passes (291 tests); the build passes; there are no console errors.

## Performance
- **Textures:** one tileset texture (now 2080 × 858 px per frame), so every layer batches in one draw per layer. The four edge layers are mostly empty cells, and Phaser's isometric culling skips off-screen tiles.
- **Painting:** the tileset is painted once per season and water frame (16 canvases, lazily, as before).
- **Static chunks:** caching was considered but not needed. Tilemap layers are already batched, and chunk textures at 128 × 64 tiles would cost about 2 MB each.

## Limitations and decisions
- Diagonal one-tile rivers still show a slight saw-tooth on one bank. Fixing it properly needs the art pipeline (Phase 05) or a vector shoreline.
- Forest edges are hard where trees are clipped to their diamonds. Phase 07 replaces the painted trees with individual tree sprites that can cross tile edges.
- Hills and mountains are still flat-painted; there is no elevation.
- The classic view is unchanged.
