# Phase 08 report: lighting and atmosphere

## What changed
- **Light anchors from the building art.**
  - **Recording:** while a dimetric building is painted (`art/iso/buildings.ts` `house()`), the painter records the centre of every window pane, through the wall face's transform, and every chimney top.
  - **Storage:** the registry returns them with the art (`PaintedArt.lights`, world px from the footprint's north corner).
  - **Lookup:** `BuildingRenderer.lightsOf(b)` gives the anchors of the art a building shows now. So the glow follows the actual windows of each variant, age and construction stage.
- **`EnvironmentRenderer` is now projection-aware.**
  - **Dimetric view:** windows glow at night and chimneys smoke, with smoke scaled to the larger world. The hall campfire burns before the hall's door and sorts among buildings and figures. Rain, snow, leaves and petals are scaled and quickened.
  - **Previously:** in the dimetric view all of this was switched off.
- **Smooth colour grading:** `lightingAt` now blends dusky rose into night blue (smoothstep). Before, it switched colour abruptly at twilight. It is tested: no channel jumps more than 6 per 0.0015 of a day.
- **Soft fog edges** (dimetric): two fringe layers above the fog.
  - Land that is not hidden darkens towards hidden land. Land in sight darkens towards remembered land.
  - The fade always falls on the side you can see, so it never thins the fog over what you cannot.
  - 30 new tiles (2 kinds × 15 side masks).
- **The fog hides activity:** citizens (both views) and merchants' carts on tiles not in sight are no longer drawn. Before, remembered land showed them through its translucent fog. A citizen the player is following stays shown.
- **Quality settings:** the "Reduced visual effects" checkbox became a 3-level *Visual quality* select (sound and effects pop-over), saved with the settings. Old saved values still load.

  | Level | What it shows |
  |---|---|
  | High (`full`, default) | Everything |
  | Standard | Half the smoke and weather particles; no ground-cover props (tufts, flowers, stones, reeds) |
  | Low (`reduced`) | Light, glow and fires only, with no particles and no ground cover |

## Acceptance gate
| Criterion | Result |
|---|---|
| Daylight is clear | ✅ `p08-day.png`: no grade by day; baked light from the upper left on buildings, figures and props. |
| Night remains readable | ✅ `p08-night.png` and `p08-winter-night.png`: about 60% night shade; buildings, roads, fields and figures stay legible; windows and the hall fire glow. |
| Fog hides current activity | ✅ Citizens and carts outside sight are not drawn. Props, smoke and glows come only from tiles in sight or remembered (`p08-fog-edges.png`). The soft edges darken visible land and never reveal hidden land. |
| Seasonal changes preserve gameplay state | ✅ Seasons, weather and light are presentation only. Digests: tick 1700 `1700:403106991:5b58ce32` (unchanged), and identical runs to 1764, 1800, 6100 and 6200 in the browser. |
| Performance measured | ✅ See below. |

**Checks:**
- `npm run check`: typecheck and 328 tests pass, including the new grading test.
- `npm run build` passes.
- No console errors.

## Performance (headless Chrome, SwiftShader software GL, winter dusk, default zoom, running at 1×)
| Quality | Frame median | p90 | Props | Particles |
|---|---|---|---|---|
| High | 333 ms | one 5.3 s hitch (first-use painting of the night and winter textures) | 2,094 | 3 |
| Standard | 350 ms | 383 ms | 1,283 | 2 |
| Low | 317 ms | 667 ms | 1,283 | 0 |

- **Reading these numbers:** software rasterisation dominates (see P06), so the levels differ little here. The difference is in sprite count (−39% props at Standard) and particle count.
- **Fog edges:** 2 more tilemap layers, culled by Phaser like the others.
- **Lights:** collected once a second from buildings in sight.

## Decisions and limitations
- **Shadows:** one baked direction everywhere (Phase 05 sun). Buildings cast their own ground shadow sprite (Phase 04); props and figures carry a soft contact shadow in their art. No second, dynamic shadow is added, so nothing is double-shadowed.
- **The night grade** is a whole-map tint with additive glows, not per-pixel lighting. This is cheap and works under software GL. A post-processing grade (Phaser FX) could follow on hardware that supports it.
- **Window glows draw above the night shade,** so a window hidden behind a nearer building can show a faint glow through it. This is rare, because windows sit on the camera-facing walls.
- **Roof snow** still follows the farm crop calendar ('snow' look). In early winter, before fields turn to snow, roofs are bare (`p08-winter.png`). Unchanged from Phase 04.
- **No reference images** (`docs/graphics/references/current-game.webp`, `lighting.png`) were available.
