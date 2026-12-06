# Assets — attribution register and requirements

Beware The Red Ones ships original game art and audio, plus the Grenze Gotisch title font under the SIL Open Font License. The tables below cover both art generated at runtime and pre-rendered sprites. Sprite manifests also record the provenance of baked art. The gallery page (`/gallery.html` in development, `dist/gallery.html` after a build) shows game art and plays the sounds.

## Register

| Asset | Source | Author | Licence | Notes |
|---|---|---|---|---|
| Terrain tileset (11 terrains × 4 variants × 4 seasons × 4 animation frames), resource overlays, fog, footpaths and dirt, wooden-plank and cobbled stone paths, bridge | `src/game/tiles/tileset.ts`, palettes in `src/game/palette.ts` | The Living Realm project (procedural) | Project's own | Water flow and tree sway are the 4 frames |
| Citizen sprites (32 frames across 15 poses; 8 tunics × 3 skins; 4 hair colours × 2 styles) | `src/game/tiles/citizens.ts` | Project (procedural) | Project's own | 12 × 16 px, feet on row 15 |
| Activity bubbles | `src/game/tiles/tileset.ts` (`createActivityIconsCanvas`) | Project (procedural) | Project's own | 11 × 11 px |
| Buildings (11 types × 3 architectural tiers), farm crop stages (7), construction frames | `src/game/tiles/buildings.ts` | Project (procedural) | Project's own | Tiers recolour thatch → clay tiles → slate, wattle → plaster → stone |
| Isometric terrain (128 × 64 diamonds): continuous meadow, earth and rock textures, 4 seasonal palettes, 12 water frames, rounded sandy shorelines, resources, paths, bridge and fog | `src/game/tiles/isoSurface.ts`, `src/game/tiles/isoTiles.ts`, `src/game/tiles/transitions.ts` | Project (procedural) | Project's own | Shared map-space texture samples stitch across diamond edges. A separate water atlas supplies reflections and ripples. |
| Isometric buildings (11 types; 3 cottage variants; 3 ages; frame → walls → roof → complete; crop calendar; winter snow) and their separate ground shadows | `src/game/art/iso/kit.ts` (materials), `src/game/art/iso/buildings.ts` (composition), `src/game/art/registry.ts` (metadata) | Project (procedural) | Project's own | Graphics Phase 04; painted at 2× and drawn at ½. Tower: missing (not in the simulation). Bridge: placeholder ground tile |
| Isometric citizens: 8 facings (5 painted, 3 mirrored), belted tunics, cream linen aprons and sleeves, long gowns, indigo militia coats, occupational hats, tools, weapons and shoulder loads | `src/game/art/iso/rig.ts` (poses), `src/game/art/iso/figures.ts` (painter), `src/game/art/iso/clothing.ts` (dress) | Project (procedural) | Project's own | Painted at 1.5× from a posed 3D rig. Wool follows the citizen's trade and the militia coat appears while they defend or serve in a raid party. |
| Isometric props: broadleaf (3) and conifer (3) trees, stumps, bushes, berry bushes, boulders, iron rock, reeds, grass tufts, ferns, flowers and stones, in 4 seasonal atlases; bare forest-floor tiles | `src/game/art/iso/props.ts` (painter), `src/game/art/iso/scatter.ts` (placement), `src/game/tiles/isoTiles.ts` (forest floors) | Project (procedural) | Project's own | Painted at 2×, lit from the upper left; placement is seeded per tile |
| Red Ones: Raker, Spineback and Brute | `src/game/art/iso/redOne.ts`, `src/game/art/iso/corruption.ts` and `src/game/scenes/RedOnesRenderer.ts` | Project (procedural) | Project's own | Three original silhouettes with eight directions, distance-driven walks, idle breathing and articulated strikes. |
| Red Bug | `src/game/art/iso/redBug.ts`, `src/game/art/iso/corruption.ts` | Project (procedural) | Project's own | Four-legged model with a segmented shell, eight directions and walk, idle and bite animations. |
| Opt-in Blender graphics pilot, woodcutter and four cottage families | `tools/blender/render_pilot.py`, `tools/blender/pilot_woodcutter.py`, `tools/blender/pilot_house.py`, `public/assets/sprites/blender-pilot/` | The Living Realm project | Project's own | Original Blender meshes and armature. Version 2 PNG atlas with baked directional poses, construction stages and ground shadow passes. |
| Blender building catalog for all 16 structures | `tools/blender/building_catalog.py`, `tools/blender/render_building_catalog.py`, `public/assets/sprites/buildings/` | The Living Realm project | Project's own | Original Blender 5.3 models and version 3 PNG atlases with construction, Age, rotation, crop, connection and shadow data. |
| Scar, root beds and remains | `src/game/art/iso/corruption.ts` and `src/game/scenes/RedOnesRenderer.ts` | Project (procedural) | Project's own | Animated rift and seeded ground textures |
| Classic house variants (cottage; low cottage with lean-to and log pile; hipped roof with a fenced garden) and farm variants (grain strips; vegetable beds) chosen per building | `src/game/tiles/buildings.ts` | Project (procedural) | Project's own | Light anchors per variant (`lightAnchorsOf`) |
| Isometric farm variants: grain with stooks after harvest; vegetable beds (cabbages, leeks) | `src/game/art/iso/buildings.ts` | Project (procedural) | Project's own | Graphics Phase 07 |
| Isometric soft fog edges (2 kinds × 15 side masks); light anchors (window panes, chimney tops) recorded from the building painter | `src/game/tiles/isoTiles.ts`, `src/game/art/iso/buildings.ts` | Project (procedural) | Project's own | Graphics Phase 08. Glow, campfire and particles reuse the existing effects art, scaled |
| Wild animals: deer, wild goat, boar, rabbit, wild sheep (graze, walk and run, 2 frames each) and wildfowl (perched and in flight); spear for the hunting pose (both views); hunting activity bubble | `src/game/art/iso/animals.ts` (animals), `src/game/art/iso/rig.ts` and `figures.ts` (dimetric spear), `src/game/tiles/citizens.ts` (classic spear), `src/game/tiles/tileset.ts` (bubble) | Project (procedural) | Project's own | Side views facing right, mirrored for left; one atlas painted at 2× for the dimetric view and 0.42× for the classic view |
| Ranch (paddock, fence with a gate, plank shed, hay rack, trough) in both views; herding (crook) and butchering (cleaver) activity bubbles | `src/game/art/iso/buildings.ts` (`ranch`), `src/game/tiles/buildings.ts` (`paintRanch`), `src/game/tiles/tileset.ts` (bubbles) | Project (procedural) | Project's own | Penned animals reuse the wild-animal atlas |
| Level additions: a clay bread oven by houses and an inner pen with trough and hay bale in ranches (levels 2 and 4); scaffolding and coloured progress bars for upgrades and demolition | `src/game/art/iso/buildings.ts` (`oven`, `ranch`), `src/game/tiles/buildings.ts` (`paintOven`, `paintRanch`), `src/game/scenes/BuildingRenderer.ts` | Project (procedural) | Project's own | Texture keys carry `-x` for the addition; pre-rendered sprites are used only without it |
| Interface title typeface: the system's Palatino Linotype, Book Antiqua, Palatino or Georgia (a CSS font stack; no font file is bundled) | `src/ui/hud.css` | Operating system | The user's installed fonts | Graphics Phase 09. The panel treatment is CSS only |
| Sprite pipeline fixture: cottage (variant 0, age 0, 4 construction stages) and its shadows, 8 PNGs | `public/assets/sprites/fixture/`, exported from `src/game/art/registry.ts` (`paintBuilding`, `paintBuildingShadow`) | Project (procedural) | Project's own | Graphics Phase 05. A test set for the sprite loader and validator, loaded only with `?sprites=fixture`. **Not a Blender render.** |
| Blender sprite pipeline and test cottage model | `tools/blender/` (`realm_pipeline.py`, `render_asset.py`, `build_test_cottage.py`) | Project | Project's own | Graphics Phase 05. Scripts only; no renders are committed yet (Blender was not available when the pipeline was written) |
| Campfire (3 frames), post mill (tower + 4 sail frames), glow, particles (smoke, leaf, rain, snow, petal) | `src/game/tiles/buildings.ts` | Project (procedural) | Project's own | The post mill waits for the Mills technology (planned) |
| UI icons | `src/ui/icons.tsx` | Project (procedural pixel rectangles) | Project's own | |
| Music: *Meadow Morning*, *Harvest Road*, *Winter Hall*, *Hearthside* | Compositions in `src/audio/tracks.ts`, synthesised by `src/audio/AudioEngine.ts` | The Living Realm project | Project's own | Original melodies and chord progressions written for the game; no samples |
| Ambience: birds, river, wind, rain, construction, footsteps, market | Synthesised in `src/audio/AudioEngine.ts` from oscillators and generated noise | Project | Project's own | No recordings |
| Typeface | The browser's monospace and serif system fonts | — | — | Interface text |
| Title typeface: *Grenze Gotisch* (weight 600, Latin subset) | npm `@fontsource/grenze-gotisch`, imported in `src/ui/menu/MainMenu.tsx` | Omnibus-Type (The Grenze Gotisch Project Authors) | SIL Open Font License 1.1 | Main-menu title only; licence text ships in the package and is credited on the Credits screen |
| Main-menu background | `src/ui/menu/menu-background.jpg` (1920 × 1080 JPEG) | The Living Realm project | Project's own | In-game capture of a staged Imperial Age siege on the ironwood seed in autumn. Blender settlement art, live tower fire, Red Ones, Red Bugs and vine growth, with the interface hidden. |
| Official title art | `src/ui/menu/title-art.png` (1024 × 1536 PNG) | Beware The Red Ones project, created with ImageGen | Project's own | The approved portrait of the breached gate, supplied by the project owner. |

Rule for contributions: add a row here **before** adding any asset. Rendered sprites also record source, author, licence, tool and date per sprite in their manifest (`public/assets/sprites/**/manifest.json`); `node tools/assets/validate-sprites.ts <manifest>` refuses incomplete provenance or an unknown licence. See `tools/blender/README.md`. External assets must be public domain (CC0) or carry a licence that allows redistribution in a commercial game; record the author, URL, licence and any attribution text. Never add assets whose origin or licence is unknown.

## Requirements for replacement art

The procedural art is a consistent placeholder set. Real art can replace it behind the same texture keys and frame names without touching game code.

**General**
- 16-bit look, 16 px tiles, drawn at 1×, displayed with nearest-neighbour filtering (`pixelArt: true`, `roundPixels`). No anti-aliased edges and no sub-pixel art.
- Top-down view with a slight front-facing tilt (roofs and fronts visible), as now.
- **Light from the upper left.** Highlights go on the left and top edges and shadows fall to the lower right, on every asset.
- Palette: natural greens and earthy browns, warm timber, muted stone, clear blue water. Keep saturation moderate; reserve strong colours for small accents such as flowers, awnings and fire.

**Tiles** (`tileset`, 16 × 16, 1 px extruded margin, 2 px spacing, 16 columns)
- Per terrain: 4 variants. Per season (spring, summer, autumn, winter): its own palette. Per animation frame: 4 frames, with water moving and tree crowns swaying by 1 px while trunks stay fixed.
- Indices follow `terrainTileIndex`, `overlayTileIndex`, `pathTileIndex`, `FOG_TILE_INDEX`, `BRIDGE_TILE_INDEX` and `FOG_MEMORY_INDEX`.

**Citizens** (`citizen-bodies`, `citizen-hair`, 12 × 16 frames)
- Frames per pose:

  | Pose | Frames |
  |---|---|
  | idle | 2 |
  | walk | 4 |
  | carry | 4 |
  | chop | 2 |
  | mine | 2 |
  | farm | 2 |
  | gather | 2 |
  | build | 2 |
  | eat | 2 |
  | rest | 1 |
  | sick | 1 |
  | study | 2 |
  | warm | 2 |
  | talk | 2 |
  | play | 2 |

  Frame order is `FRAME_ORDER` and the timings are `POSE_ANIMATION` (both in `src/game/visual/rules.ts`).
- Facing right; the renderer mirrors for left. Feet on row 15. Hair is a separate layer aligned to the same frames. Children are the adult frames at 75 %.
- Tunic colour identifies the trade (`TUNICS` in `src/game/visual/rules.ts`).

**Buildings** (`building-<type>-t<tier>[-<crop>]`, footprint × 16 px)
- Three architectural tiers:
  - tier 0, Ages I–II: thatch and wattle;
  - tier 1, Ages III–IV: clay tile and plaster;
  - tier 2, Age V: slate and stone.
- Farms: one image per crop stage (`CROP_STAGES`).
- Construction frame `skeleton-<type>`.
- Chimney and window anchors must match `CHIMNEYS` and `WINDOWS` in `src/game/tiles/buildings.ts`, or those tables must be updated.

**Effects**
- Campfire: 3 frames of 12 × 12.
- Post mill: tower plus 4 sail frames, 24 × 24 each.
- Glow: 32 × 32 radial, drawn with additive blending.
- Particles: 4 × 4 each.

**Audio**
- Music:
  - calm, nostalgic, medieval-inspired chiptune (pulse, triangle and soft noise), 56–100 bpm, minimal percussion;
  - seamless loops of whole bars;
  - one piece for each mood: day, harvest, winter and night.
- Ambience: loopable beds for river, wind, rain and market murmur, plus short one-shots for birdsong, hammering and footsteps. Normalise to around −20 LUFS so the mix in `ambienceLevels` holds.
- Formats: OGG with an MP3 fallback, 44.1 kHz.
