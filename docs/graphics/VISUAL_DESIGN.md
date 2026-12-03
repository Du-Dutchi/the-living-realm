# Visual design — high-resolution dimetric

## Direction
- A semi-realistic, high-resolution medieval landscape seen from a fixed 2:1 dimetric camera: a "living miniature" in the tradition of classic historical strategy games.
- **Benchmark:** *Age of Empires II: Definitive Edition* for **dimensionality, materials, terrain blending and visual density** only. No artwork, sprites, textures, names or layouts from it are used or imitated piece by piece. All assets are original (see `ASSETS.md`).

## Projection and scale
- **2:1 dimetric**, `screenX = (x − y) · W/2` and `screenY = (x + y) · H/2`. Display tiles start at **W = 128, H = 64** (configurable).
- Logical tiles are unchanged: one simulation tile is one display diamond.
- **Pre-rendered camera:** orthographic, about 30° elevation, 45° azimuth.
- **Anchors:** sprites are anchored at ground contact; building sprites at the footprint's south (bottom) corner, citizens at the feet.

## Light and colour
- One sun for every asset: from the **upper left** (north-west), warm daylight. Shadows fall to the lower right and are baked separately, so night and seasons can dim them.
- Palette: natural, slightly desaturated greens and earth browns; warm timber; grey-blue stone; clear blue water with depth shading.
- Saturation is saved for small accents: crops, awnings, banners, fire.

## Readability rules
- Buildings must be recognisable at strategic zoom, by silhouette first and colour second.
- Citizens stay legible: work, tools and carried goods are readable when zoomed in, and simplify when zoomed out.
- The fog hides activity: nothing lit, animated or audible from unseen land.

## References
- **Pending.** `references/current-game.webp` (baseline) and `references/target-aoe2.webp` (benchmark) are linked from the phase files but were not supplied.
- Until they are added, the baseline is `baseline/v0.14.0-*.png` and the benchmark is described in words above.
- Reference images are study material only and must never be shipped or imported as assets.

## Asset rules
- Never upscale the classic 16 px art as final art.
- Every asset gets a row in `ASSETS.md` (source, author, licence) before it is added.
- When an asset is missing, show a clearly marked placeholder (labelled in the gallery), never a disguised stand-in.
