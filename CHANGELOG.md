# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow SemVer while pre-1.0 (minor = phase).

## [Unreleased]

- Citizen needs are now Hunger, Thirst, Rest and Stress. Danger, cold and crowding add stress, and resting helps citizens recover. Save format 9 replaces the old personal meters with stress.

- Shorter summaries and right-click **Info** across the ten management panels.
- Scars, Red Ones, paired defence and Raid Parties on the isometric map.
- Red Ones and thick growth can kill wild animals. Citizens on raid duty can pause to meet urgent needs.
- Isometric is the default for new settings. Save format 7 records corruption and raid orders.
- Red Ones have plated bodies, articulated legs and directional tentacle attacks. Scars are fractured rifts with ember-lit fissures, and the vines spread as branching roots over irregular organic beds.
- Vines spread more slowly and advance from light to medium to thick growth. Citizens brace and wind up before striking, and carry Red One remains back to the communal hall for future use.

### Building upgrades, levels and the building menu
- **Levels:** every building has a level, 1–5: the age it was finished in or last upgraded to. Reaching a new age changes no building; new buildings are finished at the current age's level.
- **Upgrades:** a finished building below the current age can be upgraded one level. The order goes into the build queue, waits until its whole bill is in store, then citizens haul the materials and builders work on it. The building keeps working meanwhile, at half output while builders are on site. When it is done the level goes up, the new numbers apply, condition returns to 100 % and the art changes. Residents, stores and animals stay.
- **What a level gives:** houses 4 → 5 → 6 → 6 → 7 beds. Ranches hold 6 → 9 → 12 → 14 → 16 head. Warehouses and granaries +50 % storage a level, the hall +25 %. Farms, lumber camps and quarries +10 % output a level, workshops and scriptoriums +15 %. Wells serve 4 more people a level.
- **Cost:** 60 % of the building's cost (rounded up), plus stone from level 3 (30 % of its wood cost, at least 2). Labour is half the build work. A repair under way is folded into the upgrade.
- **Demolition is work now:** pulling a building down is an order that citizens carry out (a quarter of the build work). The refund (half the cost, a quarter if derelict) lands when they finish. Stopping the demolition leaves the building as it was. Demolishing during an upgrade cancels the upgrade first and returns its materials. The hall can be upgraded but not pulled down.
- **Building menu:** right-click a building for its name and style, key numbers, the upgrade line with "have / need" for each material (or why it can't be upgraded), and Upgrade, Cancel upgrade or Stop demolition, Demolish (click twice to confirm) and Details. Esc, a click elsewhere or the building going closes it. Focus lands on its first button.
- **Inspector and queue:** the inspector shows the building's style, an Upgrade row with what it gains and costs, and any work order with a Cancel button. Upgrades and demolitions appear in the build queue ("· upgrade", "· pull down") and can be moved like any project.
- **Self-building realm:** with `autoBuild` the realm upgrades one building at a time, oldest level first (houses, then granaries, warehouses, farms…), once it has twice the bill in store.
- **Art:** buildings are drawn by level: levels 1–2 in the first style, 3–4 in the second, 5 in the third. Houses gain a clay bread oven at levels 2 and 4, ranches an inner pen with its own trough. Scaffolding goes up during an upgrade or demolition; a building being pulled down fades as it comes apart. Progress bars are gold (building), blue (repair), green (upgrade) and red (demolition), in both views.
- **Saves:** format 6. Older saves give each building the first level of the style it was drawn in (I–II → 1, III–IV → 3, V → 5), so nothing changes look on load.

### Ranches and livestock
- **Ranch** (Food): a 4×4 fenced paddock with a shed, hay rack and trough, for 25 wood. It holds 6 sheep or goats. Grassland, fertile soil or hills. Available from the Settlement Age.
- **Citizens bring livestock in:** with a ranch that has room, citizens fetch wild sheep and goats from explored ground within 20 tiles and lead them home on foot. Each animal has one handler, and its place in the pen is kept for it, so a ranch never overfills.
- **A living larder:** when food in store falls below 4 days (adjusted by the Food production slider), a citizen slaughters one animal and carries its meat to store (sheep 8, goat 6). Two head are kept back unless food is critical.
- **Let go safely:** an animal whose handler is interrupted, dies or can't reach it in time is released where it stands and rejoins a herd nearby. A ranch pulled down sets its flock free.
- **Council:** suggests a ranch once 8 people live in a settlement with 3 or more wild livestock nearby.
- **Building inspector:** "Livestock 4 / 6 (2 sheep, 2 goats)", how many are being brought in, and when the next slaughter comes.
- **Art:** the ranch in both views, penned animals visible inside the fence, and herding (crook) and butchering (cleaver) activity bubbles.
- **Saves:** format 5. Older saves load with empty pens.
- **Fix: frozen with no fuel.** When homes go unheated, gathering firewood now comes first, and freezing citizens no longer wait by a cold hearth that cannot warm them. Before, a winter with no firewood could leave everyone sitting at home until the realm starved.
- In 60-day runs the realm builds a ranch on days 20–31 and pens 4–6 head; two of three seeds slaughtered when food ran short.


### Hunting refinements
- **Hunters know the land:** they go after game anywhere on explored ground within 20 tiles, not only animals someone happens to be looking at.
- **Game near home:** half of all new land herds appear 11–35 tiles from a hall, still out of sight, so a young realm has game within reach.
- **Per-species chases:** rabbits are hard to hit and soon given up on (300 ticks); deer are worth a long chase (700), boar 600, wildfowl 300.
- **Worth most early:** the hunt score is × 1.2 in the Settlement Age, falling to × 0.5 by Age V as farms carry the load.
- **No over-hunting:** a herd's last animal is spared unless food is critical (under 2 days of stores), and hunters prefer full herds to thin ones.
- **Food advice:** when food runs short, the Steward names the game within 20 tiles ("6 deer, 5 boar…").
- **Citizen inspector:** the record shows game taken this season and in all.
- In 60-day runs, hunting brings in 10–13 % of the food in the Settlement Age and 6–7 % from Age III. No hunted species disappears from around the hall.

### Wildlife: six species in two classes
- **Rabbits** (new game): grassland, fertile soil and forest, in warrens of 3–6. Quick and skittish, 3 food each, and they breed back fastest.
- **Wild sheep** (new livestock): grassland and hills, in flocks of 4–7. Slow, hardly shy, 8 food each.
- **Classes:** deer, boar, rabbits and wildfowl are *game* and may be hunted. Wild sheep and goats are *livestock*: no longer hunted, kept for the coming ranches.
- **Movement:** an animal that meets a building, water or a cliff picks a waypoint round it instead of stopping, and gives up after three tries. Fleeing animals turn aside from obstacles too. No animal ends a tick in a building or in water.
- **Population:** each species has its own herd limit, roaming range, grazing time and regrowth chance. New herds keep 12 tiles from any herd of their kind. About 230–245 animals per world, at most 300.
- **Performance:** the people-near-an-animal check uses an 8-tile grid instead of scanning everyone.
- **Saves:** format 4. Older saves load; rabbits and sheep arrive from out of sight, and goats already on the map become livestock.

### Main menu
- **Background:** a summer village rendered by the game itself (dimetric view), under a dark vignette so the menu stays readable.
- **Title:** 50 % larger (45 px) and set in *Grenze Gotisch*, a calligraphic gothic blackletter (SIL Open Font License, credited on the Credits screen).

### Paths from the build catalog
- **Three path grades** lead the build catalog:
  - **Dirt path:** free, labour only. Walking is 54 % quicker than on open ground.
  - **Wooden path:** 2 wood per tile, planks across the way. 82 % quicker.
  - **Stone path:** 2 stone per tile, cobbles. 122 % quicker.
- **Upgrades:** ordering a grade above a tile's current one pays for every step between, so bare ground to stone path costs 2 wood and 2 stone. A better grade may be ordered over a path that is still being laid.
- **Any land:** grass, sand, forest and hills all take a path. Water, mountains and buildings are refused, with the reason.
- **Drag to lay:** pick a grade, then left-drag across the map. The stroke shows green where the path will go and red where it won't. A single click lays one tile; right click or Esc stops. While laying, a left-drag paints instead of moving the map.
- **Citizens lay them:** each order is split into even stretches of up to 12 tiles, each with its own road gang of two. An order waits, without expiring, until its wood or stone is in store (stock promised to building sites doesn't count), then takes it.
- **Path orders** are listed under the build queue with their progress or what they wait for. Cancelling returns the materials for tiles not yet laid.
- **The realm no longer lays roads itself** while the player builds. It still bridges busy fords. With `autoBuild` the old road works run as before.
- **Names and art:** built road levels are now dirt, wooden and stone paths. Level 3 is repainted as wooden planks in both views.
- The Improved roads and Advanced engineering technologies now only limit the self-building realm's road grades. The player may order any grade from the start.
- **Saves:** unchanged format. Older saves load as before.

### The player builds
- **Build catalog (B, or the Build button):** every building the realm knows, with its footprint and cost.
  - Shows how many are built or under way, and whether the materials are in store.
  - Locked buildings say so.
  - A **!** marks what the council recommends, and the tooltip gives the reason.
- **Placing:** pick a building and move over the map.
  - The footprint shows **green** where it may stand, with its door, and **red** where it may not, with the reason: trees in the way, soil too poor, no reachable door, too far from a hall, a free tile needed between buildings, and so on.
  - A good site shows its quality; a farm shows its soil and its field-group bonus or penalty.
  - Click to order (Shift-click to place several); right click or Esc stops.
- **Citizens still do the work.** An ordered building waits for its whole bill of materials, then citizens haul and build as before. Your orders never expire.
- **Build queue:** shown in the catalog, it decides which project gets materials and builders first. Move a project up, down or to the front.
- **Manage any building:** click it on the map.
  - Unfinished buildings can be cancelled; everything delivered goes back into store.
  - Finished ones can be pulled down for half their cost (two clicks to confirm).
  - The communal hall stays.
- **The council advises instead of building.** The settlement planner still assesses what each settlement needs, but places nothing. Its advice fills the catalog, the Development view and the advisors, who now say "order more houses (B)" or "build a well near the homes".
- **The player may join more than four fields** (the planner never would), and pays the crowding penalty.
- Tutorial: a new "Building" page.
- **Saves:** format 3. Older saves load into the new mode: their buildings join the build queue in age order, and the planner stops building.
- **Headless soaks and tests** keep the self-building realm with `new Simulation({ autoBuild: true })`. Its decisions are unchanged: same buildings in the same places, same generator position. The digest at tick 1700 for greenvale with auto-build is now `1700:3288951862:4088b746`, because buildings carry a queue order.

### Farms, fields and orderly villages
- **Farmers work their fields:** a farmer at work walks the furrows of their own field, row by row and facing along the row, in both views, instead of standing at the gate.
- **Varied homes and farms in the classic view:** houses come in three designs and farms in two (grain strips or vegetable beds), picked per building. Night glows follow each design's own windows and chimney. The dimetric view already had these variants.
- **Farms on ordinary land:** farms may now be built on grassland as well as fertile soil, with a small yield penalty from the poorer soil (about a fifth less). Only the poorest ground is refused.
- **Farm groups:** fields that share an edge form a group.
  - Exactly four together: each yields 10 % more.
  - More than four: each yields 8 % less per extra farm (down to 60 %).
  - A path, a free tile or a corner contact between fields keeps farms apart.

  The planner builds groups of up to four.
- **Symmetry first:** the planner now prizes sites that line up with neighbouring buildings or mirror one of the same kind across the hall, weighted as heavily as resources.
- **Quieter rain:** the rain ambience is half as loud.
- **Determinism:** this changes the simulation, so digests move. The tick-1700 digest for greenvale is now `1700:3288951862:577ae737` (was `1700:1666778331:f63c83c5`).

### Wildlife, hunting and indoor life
- **Wild animals roam the land:**
  - herds of **deer** in the forests and open grass;
  - **wild goats** on the hills;
  - **boar** in the woods.

  They graze, wander their home ranges and bolt from people who come too close.
- **Wildfowl fly the map:** flocks fly between perches, mostly by lakes, rivers and the coast. They can be hunted only on the ground.
- **Hunting:**
  - When game is in the realm's sight, an able citizen may go after it: stalk it, take aim and throw a spear. A hit brings the meat home as food.
  - It competes with foraging under the Food policy, and bigger game is worth more (deer 9, boar 10, goat 6, bird 4).
  - A miss sends the animal running and the hunter after it, up to three throws. A startled bird is gone.
  - New activity: *Hunting*, with a spear pose and a spear bubble.
- **Wildlife regrows only out of sight:** a hunted-out valley refills from beyond the horizon, never in front of you, up to what the land supports.
- **People go inside the buildings they use:** a citizen eating, sleeping, warming at the hearth, in company, storing goods, crafting or studying at a finished building is out of sight until they come out. A selected citizen's ring stays at the door.
- **Saves:** format 2. Older saves load, and their world gains the wildlife of a new world from the same seed.
- **Determinism:** this changes the simulation, so digests move. The tick-1700 digest for greenvale is now `1700:1666778331:f63c83c5` (was `1700:403106991:5b58ce32`).

### Graphics overhaul — Phase 09: Interface refinement (tag `graphics-p09`)
- **Interface size:** 85%, 100%, 115% or 130%, in the sound and effects pop-over. The whole HUD scales and the map does not. Tooltips stay aligned at every size.
- **Observation mode (U):** the interface steps aside so you can watch the realm. Only the dimmed time controls and a small badge remain; U or Esc brings the interface back. Time and camera keys keep working.
- **Polish:**
  - timber panels with a thin bronze inlay and a soft shadow;
  - titles in a book face;
  - larger tooltips with a bronze rule;
  - a gold focus ring for keyboard users.
- **Unchanged:** the layout, controls and icons, the simulation and saves.

### Graphics overhaul — Phase 08: Lighting and atmosphere (tag `graphics-p08`)
- **Nights in the dimetric view:** windows glow, chimneys smoke and the hall's campfire burns before its door. Each glow sits on a window the building art actually painted (anchors are recorded as each building is painted), whatever the building's variant, age or construction stage.
- **Weather and seasonal particles** (rain, snow, leaves, petals) are scaled to the dimetric world.
- **Smooth day-night grade:** twilight blends from dusky rose into night blue instead of switching at once.
- **Soft fog edges:** the fog fades in over the land you can see, never thinning over what you cannot.
- **The fog hides activity:** citizens and merchants' carts outside your sight are no longer drawn (they could show through remembered land before). A citizen you follow stays shown.
- **Visual quality setting:** the sound and effects pop-over now offers High, Standard and Low.
  - **High:** everything.
  - **Standard:** fewer particles and no ground cover.
  - **Low:** light only.

  This replaces the "Reduced visual effects" checkbox; old preferences carry over.
- **Unchanged:** the simulation, saves and digests.

### Graphics overhaul — Phase 07: Environmental detail (tag `graphics-p07`)
- **Trees, stumps, bushes, boulders and ground cover** stand on the dimetric map at close zoom:
  - mixed broadleaf and conifer forests with undergrowth;
  - berry bushes, boulder fields and iron rock on deposits;
  - reeds by water, and grass tufts, flowers and stones by terrain.

  Their places are fixed per tile, so the landscape is the same every visit. They sort with buildings and citizens, so people walk among the trees.
- **Depletion is visible:**
  - felled trees become stumps where they stood, and a cleared forest keeps its stumps;
  - picked berry bushes stand bare;
  - quarried deposits shrink to rubble.
- **Seasons:** blossom in spring, autumn colours, and bare or snow-laden trees in winter.
- **Level of detail:**
  - Close up (zoom 0.34 and above), forest tiles show a bare forest floor under the tree props, and the flat resource markers give way to props.
  - Far out, the painted forest tiles return and the props are released.
  - Only tiles in view carry props, which are pooled.
- **Farms come in two layouts:** grain fields, stooked after the harvest, and vegetable beds of cabbages and leeks. Both follow the crop calendar.
- **Unchanged:** decorations never touch the simulation; the digests and saves are unchanged.

### Graphics overhaul — Phase 06: Citizen graphics (tag `graphics-p06`)
- **New isometric citizens.** Original procedural figures posed from a 3D rig (`src/game/art/iso/rig.ts`) and painted at 1.5× (`art/iso/figures.ts`):
  - **8 facings:** 5 painted, 3 mirrored.
  - **Every pose:** idle, walk, carry, chop, mine, hoe, gather, hammer, eat, study, warm, talk, play, rest and sick.
  - **Tools for the task:** axe, pick, hoe, hammer, bowl, book, basket.
- **Layers tinted per citizen:** skin, clothing by trade, hair (short or long) and occupational headwear (straw hats for farmers and foragers, hoods for woodcutters, quarry workers and scholars, caps for builders, craftsmen and merchants). Layers are erased where a lower layer stands in front, so occlusion inside the figure is correct.
- **Carried goods follow the inventory:** a shoulder load of food (sack), wood (logs), stone, tools or firewood, shown only while the citizen actually carries it. Setting goods down shows a stoop.
- **No sliding:** the walk and carry cycles advance by the ground actually covered, whatever the game speed. Figures face their movement in 8 directions, or face the tile they work on.
- **Occlusion:** figures sort among buildings by footprint, as in Phase 04.
- **Distance simplification:** when figures are under 14 px tall on screen, hair and hats are skipped and work animations hold still. Hat, long-hair and load sheets are painted only when first needed.
- **Unchanged:** the classic view's 16 px citizens (they now also stoop when depositing), the simulation (the decision AI is untouched), saves and the digests.

### Graphics overhaul — Phase 05: Blender asset pipeline (tag `graphics-p05`)
- **Blender scripts** (`tools/blender/`, Blender 4.2+, no add-ons):
  - `realm_pipeline.py`: model import (glTF, OBJ, FBX, .blend) and scale normalisation to the footprint;
  - an orthographic camera at 30° elevation and 45° azimuth that matches the 128 × 64 projection exactly;
  - a fixed upper-left sun and sky fill;
  - transparent straight-alpha PNGs, with a separate shadow-catcher pass;
  - anchor, footprint and provenance written to a sprite manifest.
- `render_asset.py` is the command-line tool: construction-stage collections, directional renders (`--directions`) and animation frames (`--frames`).
- `build_test_cottage.py` builds and renders an original test cottage in all four construction stages.
- **Sprite manifest** (`src/game/art/sprites/manifest.ts`, version 1) and a **validator** (`node tools/assets/validate-sprites.ts`). It checks:
  - schema, sizes, alpha, anchors;
  - clipped renders, premultiplied fringes, dark-only shadows;
  - footprints and complete provenance.

  A dependency-free PNG decoder supports it.
- **The game loads rendered sprites.** `BuildingRenderer` prefers a manifest sprite for a building's exact look and falls back to the procedural art. `?sprites=<set>` picks a sprite set and `?sprites=off` turns them off.
- **Pipeline fixture** (`public/assets/sprites/fixture/`): the procedural cottage exported through the manifest format. It proves the loader end to end and is labelled as not being a Blender render.
- **Shared sun:** procedural building shadows now fall along the Blender sun (to the right; `SUN_SHADOW_PER_PX`), so rendered and painted sprites agree.
- Blender is not installed in the development environment, so no Blender renders are committed. The scripts and instructions are ready (`tools/blender/README.md`).

### Graphics overhaul — Phase 04: Architectural sprites (tag `graphics-p04`)
- **Asset registry** (`src/game/art/registry.ts`). For every structure it records:
  - footprint, ground anchor, bounds and height;
  - variants, ages and construction stages;
  - separate shadow settings;
  - status, source and licence.

  The tower is marked missing (it is not in the simulation) and the bridge is marked placeholder.
- **Material kit** (`art/iso/kit.ts`): thatch, clay tile, slate, wattle and daub with timber framing, stone, planks, doors, shuttered windows and winter snow. Every face is painted in its own surface space at 2× resolution, so materials follow the dimetric planes.
- **Original buildings** for all 11 types (`art/iso/buildings.ts`):
  - a long hall with a porch;
  - three cottages (gabled; gabled with a lean-to and log pile; hipped with a garden);
  - farms whose fields follow the crop calendar, with a barn and a scarecrow;
  - a lumber shed, a stepped quarry and derrick, a warehouse, a well with a windlass, a granary on staddle stones, a smithy, market stalls, and a stone scriptorium with a bell turret.
  - Ages change thatch to tile, then to slate and stone.
- **Construction** goes frame → walls → bare rafters → half-covered roof → complete, each with its own sprite.
- **Ground shadows** are their own sprites, cast from each building's solid volumes and drawn under every building and figure.
- The iso renderer now uses smooth filtering; the classic view stays pixel-perfect.

### Graphics overhaul — Phase 03: Terrain and water (tag `graphics-p03`)
- **Terrain transitions** in the isometric view:
  - each terrain's ground fades in across the edges of lower-ranked neighbours (water < sand < soil < grass < hills < forest < rock), with irregular, seeded boundaries;
  - outer corners get rounded patches, so diagonal coastlines are not hard steps.
- **Shorelines:** narrow wet-mud banks with animated foam where water meets land, kept narrow so banks follow the logical water tiles; shallow water blends into deep water.
- **Less repetition:** soft low-frequency light and dark patches in every terrain tile.
- **Fixes:** no seams when zoomed out. Tiles overlap by 4 px inside their frames, there is a ground-coloured underlay, and remembered fog is edge-exact so it draws no grid.
- **Rules:** `src/game/tiles/transitions.ts` holds the pure, tested transition rules. Fringes share four edge layers (a corner only appears where both edges at that corner are empty) and update incrementally when terrain changes (forest cleared, sight regained).
- **Unchanged:** the simulation, the classic view, saves and the digests.

### Graphics overhaul — Phase 02: Isometric projection (tag `graphics-p02`)
- **Added:** `DimetricProjection` (2:1, 128 × 64 tiles) with tests for the formula, round trips, diamond picking, footprints, the view diamond and depth.
- **Added:** a new renderer `iso` (`?renderer=iso`, or Settings → Map view → "Isometric (in development)"). It is drawn by the same scene through the projection:
  - isometric tilemaps for terrain, paths, resources, fog and the suitability overlay;
  - placeholder building volumes (walls, gabled or hipped roofs, tiers, construction rising, wear) sorted by footprint;
  - citizens scaled up and depth-sorted, so they always stand in front of walls they are before;
  - diamond site markers and carts;
  - its own camera zoom limits.
- **Changed:** `PhaserOrthoRenderer` → `PhaserMapRenderer(id, projection)`. The classic view stays the default and is unchanged.
- **Placeholder art:** every iso tile and building is painted in code as a stand-in for Phases 03–04. Lights, chimney smoke and window glow are off in iso until the real sprites carry their anchors.

### Graphics overhaul — Phase 01: Rendering audit (branch `graphics-overhaul`, tag `graphics-p01`)
- **Added:**
  - a renderer interface (`Renderer`: `PhaserOrthoRenderer`, plus `NullRenderer` chosen with `?renderer=none`);
  - a deep-readonly, zero-copy `WorldView` for renderers;
  - a `Projection` seam (`OrthoProjection`) with tests;
  - a `ViewQuad` camera contract and a minimap polygon;
  - `stateDigest(sim)` and a render-independence test;
  - development hooks `__render.active()` and `__render.digest()`.
- **Docs:** `docs/graphics/` (the roadmap, `RENDERING_AUDIT.md`, `VISUAL_DESIGN.md`, `GRAPHICS_ROADMAP.md`) with baseline screenshots and a baseline save.
- **No visible change.** The same seed gives the identical digest with the classic renderer, with no renderer, and in Node.

## [0.14.0] — 2026-12-03 — Phase 14: Optimisation, saves, menus and QA

### Added
- **Main menu:** Continue (latest save), New game (world seed with a random button, and difficulty), Load game, Settings, How to play (an 8-page guide), and Credits. `?seed=` in the URL still starts a game at once.
- **Save games** in IndexedDB:
  - manual saves in named slots, rename, delete;
  - autosaves (every 2, 5 or 10 in-game days, or off; also when the tab is hidden and on quitting), rotating through three slots;
  - export to `.realm` files and import from them;
  - the world seed and the complete simulation state, under a save format version with migrations;
  - checksums;
  - recovery: a damaged save loads the previous version of its slot, and bad files are refused with a reason.
- **In-game menu** (Esc or ☰): resume, save, save as, load, export to a file, settings, how to play, quit to the main menu. The game pauses while it is open.
- **Debug overlay** (F3, or Settings): frame rate, tick time against budget, ticks per second, citizens (total, idle, drawn), buildings drawn, queued and taken tasks, pathfinding (searches per second, cache hit rate, cached, deferred, unreachable), particles, memory and the costliest systems.
- **Benchmarks:** `npm run perf` times the simulation at 12 to 800 citizens, times saving and loading, and writes a CPU profile.
- **QA suite** (`engine/qa`), with violations collected every simulated day:
  - realm-wide conservation (stores, building sites, carts), task integrity, stuck citizens, unfinished construction and population bounds;
  - runs: 2-year Standard runs on three seeds, a Harsh run with three emergency measures, a trading two-settlement realm and a 400-person village;
  - a data check that every age's requirements are reachable.
- `RELEASE.md`: release-readiness assessment and remaining limitations.

### Changed
- **Faster simulation:** 400 citizens 2.53 → 1.47 ms per tick, 800 citizens 3.76 → 2.78 ms (like-for-like).
  - Happiness and shelter targets are staggered every 5 ticks per citizen.
  - Homes and head counts come from per-tick maps.
  - The footpath update visits only active tiles instead of the whole map.
  - The road census is cached.
- **Faster rendering.** Off-screen citizens skip all per-frame work and their sprites are pooled. Buildings are refreshed every 200 ms and culled to the camera.
- **Hidden state now lives in the saved state:** the needs system's company and crowding caches, the path cache and the footpath work list. A loaded game continues bit-identically.
- `Simulation` accepts a `timer` (host clock) for per-system timing; the engine never reads the clock itself.
- The expansion test waits for the day the realm is ready instead of a fixed date.

### Fixed
- Emergency upkeep was counted twice in the ledger, breaking conservation while a measure was in force.
- Road crews walking to a finished project kept a task that no longer existed. They now stop at once.
- Footpath updates caused periodic whole-map scans (about 13 ms spikes in the browser).

## [0.13.0] — 2026-12-03 — Phase 13: Presentation and atmosphere

### Added
- **Seasonal, animated terrain.** Every tile is repainted per season (spring greens and blossom, autumn gold and russet woods, snow-covered winter with darker water) in four animation frames: rivers flow, water glints, trees and grass sway.
- **Animated citizens.** 12 × 16 px sprites in 15 poses (32 frames): idle, walk, carry, chop, mine, farm, gather, build, eat, rest, sick, study, warm, talk and play. They face the way they walk. Tunics show the trade; skin and hair are shared within a household. Children are drawn smaller.
- **Buildings by stage and age.** A timber frame goes up first and the building rises over it with the work. Finished buildings keep the architecture of the age they were completed in (thatch and wattle, then clay tiles and plaster, then slate and stone). Farms show crop growth through the year.
- **Atmosphere.**
  - Day and night with amber twilight, blue nights and season-length days.
  - Lit windows and a campfire before every hall.
  - Chimney and forge smoke, falling autumn leaves and spring petals.
  - Rain and snow that follow the season and the hazards.
  - Only what is in sight is lit, smokes or makes a sound.
- **Music.** Four original chiptune pieces (*Meadow Morning*, *Harvest Road*, *Winter Hall*, *Hearthside*), synthesised live and looping seamlessly, chosen by hour and season.
- **Ambience.** Birds, river, wind, rain, construction, footsteps and market murmur, mixed from what the camera shows.
- **Sound and effects controls** beside the speed buttons: music volume, sound volume, mute and reduced visual effects. Settings are kept in the browser.
- **Art and sound gallery** (`/gallery.html`) showing every sprite, tile, animation and sound.
- **ASSETS.md:** the asset attribution register (all assets original and procedural) and the requirements for replacement art and audio.

### Changed
- Activity bubbles appear only when zoomed in (or for the observed citizen) and float above heads.
- The seasonal tint is now a faint wash; the seasons live in the tiles themselves.
- Phaser's sound manager is disabled; all audio goes through `src/audio`.
- Building texture keys now include the architectural tier (`building-<type>-t<tier>`).

### Performance
- The simulation is unaffected: 10× speed holds 101–103 ticks/s, before and after.
- Headless Chrome with software WebGL (SwiftShader), seed greenvale, autumn, zoomed in, 10×: 8.3–8.5 fps for v0.12.0 against 6.8–7.2 fps now. The main thread is about 86 % idle in both; the difference is GPU-side, from more textures and draw calls. On a real GPU it should be far smaller (not measured).
- Transparent overlays (the night shade and the seasonal wash) are hidden rather than drawn at zero opacity.

## [0.12.0] — 2026-12-03 — Phase 12: Hazards and emergency governance

### Added
- **Eighteen hazards**, assessed daily for every settlement from its conditions, each with named causes:
  - Environment: drought, flood, wildfire, severe winter, crop failure and resource depletion.
  - People: disease, famine, overcrowding, poor sanitation, unemployment and poverty.
  - Politics: civil unrest, tax resistance, banditry, trade disruption, corruption and regional dissatisfaction.
- **Warnings before events.** A risk at 35 % is a warning; nothing strikes until it has stayed there for the difficulty's warning period, and in season. The advisors warn with the causes, and serious warnings go in the chronicle.
- **Cascades.** Active events raise the risk of others (drought → fire and crop failure → famine → unrest and banditry; flood → disease, sanitation and trade disruption), and their effects reach harvests, stores, buildings, health, happiness, work, taxes, trade and migration.
- **Disasters and conditions.** Disasters run their course; conditions end once their causes are dealt with.
- **Yearly weather** (dry, wet or cold years), rolled each spring and announced by the almanac.
- **Seven emergency measures** (food rationing, disaster recovery, medical response, emergency construction, evacuation, trade assistance, increased security), temporary and per settlement, each with daily costs and trade-offs. They lapse when unaffordable and have a cooldown.
- **Difficulty:** Peaceful, Gentle, Standard and Harsh set frequency, severity, warning time, event length, respite and the most events at once. Choose it in the Hazards panel or with `SimulationOptions.difficulty`.
- **Hazards panel (Z):** events under way with their effects and remedies, emergency measures with their prices, risks with their causes and countdown, combined effects, past events and difficulty.
- Advisors raise a concern per hazard (warning or under way) and can order the recommended measure in one click.
- Death cause *disaster*; chronicle category *Hazard*.

### Changed
- Farm, wild food and gathering yields, work and building speed, illness and recovery, hunger, cold, firewood, taxes, market demand for food and firewood, emigration and mood now include hazard and emergency effects (new mood lines: *Hard times* and *Emergency measures*).
- The expansion and trade tests run on Peaceful so that hazards do not disturb what they measure.

## [0.11.0] — 2026-12-03 — Phase 11: Historical ages and technology

### Added
- **Five historical ages:** Settlement, Agricultural, Commercial, Kingdom and Imperial, each with a focus, a list of what it opens, and configurable requirements: population, days of food, daily output, stability, knowledge, technologies of the current age, road tiles of a given grade and settlements.
- **Proclamation with a charter.** When every requirement is met the Chancellor says so; the player proclaims the age from the Technology panel and chooses one of two exclusive charters (Open fields or Craft villages; Free markets or Guild charters; Crown administration or Chartered towns; Imperial bureaucracy or Patronage of learning). The choice is permanent and recorded in the chronicle.
- **Knowledge and research.** Scholars study at the communal hall and in the new **Scriptorium**; every day's production adds a little knowledge. Research runs one technology at a time, chosen by the council's priorities (each field follows a policy), with no direct picking. Completed technologies are recorded in the chronicle (new *Knowledge* category).
- **Research policy** (labour category `research`), in every preset.
- **35 technologies.** Their effects are summed into modifiers for yields, crafting, knowledge, building speed, spoilage, fuel, skills, happiness, tax tolerance, tolls, merchants, road costs, expedition range and settlements governed.
- **Planned technologies:** hunting, livestock, mills, fortifications, castles, professional guards, hospitals, schools, universities, cultural institutions and diplomacy are shown with the reason they are planned, and cannot be researched.
- **Technology panel** rewritten: current age and charters, knowledge rate, research progress and estimate, research priorities by field, next-age requirements with progress bars, the Proclaim button with charter choice, and the five ages with what each opens (known, to come, planned).
- **Technology tree:** a full-screen view with one band per age, prerequisite lines, colour by state, progress bars and a details pane (benefit, prerequisites, age, why locked or planned).
- Chancellor advice: *ready to proclaim* and *only learning stands in the way*.
- `SimulationOptions.age` starts a game (or test) in a later age, with the earlier ages' technologies known.
- Scholar occupation, `learning` skill, *Studying* activity and icon; Scriptorium sprite.

### Changed
- Granaries need Raised granaries; workshops and the Industry policy need Improved tools; markets, merchants and the Trade policy need Markets and merchants; coin, taxes and paid road works need Currency; bridges need Bridge building; improved and paved roads need Improved roads and Advanced engineering.
- The number of settlements the realm can govern is capped by age and technology (a new founding requirement), and the expedition route limit grows with Settlement charters.
- Tax rate is 0 until Currency is known; the gold chip shows "—" until then.
- Policy requirements: Trade needs the Commercial Age, Industry the Agricultural Age, Defence the Kingdom Age (Defence stays planned).
- Status report `age` uses the new ages; the old fixed progress section is gone.

## [0.10.0] — 2026-12-03 — Phase 10: A connected regional economy

### Added
- **Gold and treasuries.** Each settlement has its own treasury (40 gold at founding; a new settlement takes 20 % of its parent's). Coin never jumps between settlements: it moves only in a merchant's purse.
- **Taxation policy** (a rate, 0–100 → 0–40 % of each day's production, half of it counted as coin). It takes no share of labour. Taxes above 12 % lower happiness (a *Taxes* mood factor).
- **Local markets** (`trade/market.ts`). Once a day each settlement re-reads its market:
  - a target stock per good (days of food and fuel by season, timber and stone for planned work, a tool per person);
  - a price, `base × (target / stock)^0.6`, clamped to 0.35–3 × base;
  - its surplus, shortages and smoothed production, consumption, imports and exports.
- **Market building** (3×2, 30 timber and 10 stone). The planner builds one in a settlement of 8+ people once another settlement exists. The planner's search radius now grows with population beyond 40 people so large towns still find room.
- **Merchants, carts and trade routes** (`trade/index.ts`):
  - A route is surveyed between every pair of market towns (the real walking path, re-surveyed every 4 days), with its length, fords, bridges, efficiency and days by cart.
  - Carts are built from 12 timber; they wear out after 10 trips.
  - Each day a market town with a free cart and a fit adult sends the most profitable load. The margin is the buyer's price after a 5 % market toll, minus the seller's price and the cost of the trip.
  - The goods leave the seller's stores and travel on the cart, driven by a citizen who walks the route. On the road the merchant eats, drinks, camps and risks fords.
  - At the buyer's market the merchant sells as much as the buyer's storage room and coin allow, then buys a return load with the purse. Back home the coin and goods go into store.
- **Anti-exploit rules:**
  - goods are counted in exactly one place (a store or a cart), and coin likewise (a treasury or a purse);
  - a good imported in the last 10 days may not be re-exported;
  - the same good never travels both ways on a route at once;
  - goods already on the way count against the buyer's need and coin;
  - a buyer only takes what keeps its own price above the delivered cost, and never beyond twice its target.
- **Disruption.** Spring floods close routes with unbridged fords for 3–7 days; a cart crossing a ford can lose a quarter of its load. When a route closes, the chronicle names the settlements that depend on it (25 %+ of a good's use imported), and carts on the road turn back. A merchant who dies loses the cart's load and purse. `Simulation.disruptTradeRoute` closes a route on demand.
- **Roads and bridges** (`infrastructure/roadworks.ts`):
  - Footpaths wear in as before. Busy ways are now upgraded to dirt road, improved road and paved road, scored by foot traffic plus 2.5 × trade flow, with thresholds lowered by a high Infrastructure policy.
  - Each project pays local timber, stone and gold up front; citizens then build it tile by tile (`roadwork` tasks).
  - Travel cost per tile: footpath 0.8, dirt road 0.65, improved road 0.55, paved road 0.45.
  - Bridges (up to 4 river tiles, at the narrowest crossing) are built where traffic or trade crosses a ford. A bridged river tile costs 0.25 of a ford.
- **Policies:** Commerce is now **Trade** and is available. **Industry** (new) drives crafting and workshops. **Taxation** (new) is a rate. The Infrastructure policy now drives road building. Presets updated.
- **Economy panel** (E):
  - treasury, tax rate, yesterday's books, trade volume and specialisation;
  - a supply-and-demand table per good (stock and target, price, made, used, imports, exports), with surpluses and shortages marked;
  - trade routes (length, days by cart, efficiency, fords and bridges, trips, gold traded, goods each way, closure and reopening, dependent settlements), merchants on the road and realm totals;
  - road and bridge works, with tiles at each road level.
- **Trade overlay** (X, or *Trade* on the minimap): routes drawn by volume (grey idle, gold busy, red closed), labelled with the goods carried each way, units per day and efficiency. Merchants' carts are drawn on the map at all times.
- **Map tiles** for improved roads and bridges; a market sprite; the tile inspector reports bridges.
- Gold in the status bar (treasury and net per day) and the Resources panel; specialisation notes *market town exporting …*.
- **Chronicle:** a new *Trade* category (routes opening and closing, losses at fords, merchants lost), and bridges completed.
- 9 tests: prices and the buying rule, goods and coin conserved through dispatch, sale and return, re-export and two-way bans, a closed route stopping trade and warning dependent settlements, road upgrades being faster, and taxes.

### Changed
- `PathLevel` has five levels (none, footpath, dirt road, improved road, paved road) and the path network has a bridge layer.
- AI work demand includes export pull: a market town with buyers works a little harder at what it can sell.
- `StatusReport.gold` is now treasury, tax rate and yesterday's taxes, trade and works.
- Expedition and migration filters skip citizens who are out with a cart.

### Fixed
- The road planner said a project "waits for 0 stone" when only gold was missing.

## [0.9.0] — 2026-12-03 — Phase 9: Settlement expansion

### Added
- **Founding new settlements.** The player points out roughly where (press N, or *Plan here* on a discovered site in the Settlements or World map panel); the council chooses the exact hall site (the best-rated, charted, buildable spot within 8 tiles) and judges it against configurable requirements (`EXPANSION`). Each requirement is shown with its numbers:
  - a buildable site, 70 % of its surroundings charted, suitability 50+, 24 tiles from any settlement;
  - known timber and stone within working reach (a settlement that could never build houses is refused);
  - a walkable route of at most 140 tiles from the nearest established settlement (with an estimate of days on the road);
  - 22+ people at home with 15 staying, and 5+ willing, healthy settlers (3+ working adults, whole households, nobody old or sick);
  - surplus food (70 for the expedition plus 6 days kept back), 90 timber and 30 stone free, stability 55+, 4+ houses with nobody crowded into the hall;
  - not winter, and no other expedition under way (and a 20-day pause after one is lost).
- **Expeditions.** On approval, supplies (food, timber, stone, firewood, tools) leave the home settlement's books. The settlers become citizens of a new settlement with status *expedition*, whose stockpile is what they carry, and walk to the site. On the road they eat from the stores, drink at rivers or from waterskins, camp when worn out, and face danger: fords can injure them and sweep part of the stores away, rough ground causes falls, and hunger and cold do the rest. If every settler dies, the expedition is lost with its stores. Those who arrive raise the communal hall from the carried timber and stone; then the settlement is *established*, surveys its surroundings and develops on its own.
- **Independent settlements.** Each settlement keeps its own population, households, stockpile, buildings, ledger, planner assessment, task board share, needs, happiness, health, stability, workforce and daily metrics and history. Specialisation emerges from local land and output: farming village, timber town, quarry town, toolmakers or a mix.
- **Governance hierarchy.** Realm policies are inherited by every settlement. A settlement can override any policy (Government panel → *<name> only*; *Local · follow realm* to drop one, or follow the realm in everything). Overrides ease in like realm changes and are recorded in the chronicle.
- **Migration between settlements.** Every two days a household may move to a settlement within reach whose prospects (employment, housing, food security and quality of life) are clearly better. Households that moved stay 40 days; new settlements keep their settlers for their first 20 days. Migrants carry rations and walk.
- **Settlements panel** (L): every settlement compared (people, stability, happiness and health, food days, stores, yesterday's output, specialisation, local policies), expeditions under way (settlers alive, food carried, hall progress), known sites with *Plan here*, and realm totals.
- **The council's judgement dialog** for a proposed site, listing every requirement, the dangers on the route, and *Send the expedition* (enabled only when everything is met).
- **Viewing a settlement.** A switcher in the status bar and [ / ] step between settlements and move the camera there; the status bar, Settlement, Population, Resources, Economy, Development and Government views all describe the viewed settlement. H returns to its hall.
- **Map:** live settlement labels (an expedition's label sits over its site), dashed hall outlines for expedition sites and the proposed site.
- **Advisors** consider every established settlement (titles prefixed with its name when there are several): the realm could found a new settlement (Chancellor), and settlers on the road are short of food (Steward). The settlement-site advice now points at planning a settlement.
- **Chronicle:** expeditions setting out, stores lost at fords, settlements founded, expeditions lost, households moving, local policy changes; shortages per settlement; realm-wide milestones.
- 9 tests: requirements (young settlement, spacing, unexplored land, unreachable materials), exact site choice, the full expedition (supplies, settlers, households, hall, autonomous development), a lost expedition, policy inheritance and overrides, viewed-settlement reports, and migration.

### Changed
- Settlement metrics, the policy weights citizens act on, and the planner's assessment are per settlement (`settlement.metrics`, `settlement.policy`, `planning.local`); `state.metrics` is gone. Realm policy commands update every settlement at once.
- `getSnapshot`, `getStatusReport`, `getSettlementReport`, `getDevelopmentReport` and `getGovernanceReport` take an optional settlement id (the capital by default). The snapshot adds `settlementId` and a brief list of settlements.
- Drinking places are found around every settlement (`world/drinking.ts`).
- The planner no longer plans a building whose materials are neither in store nor known within reach; it reports *No stone in store or known nearby* instead of letting such plans hold every project slot. "Known within reach" now uses the same circle as gathering, not a square.
- Development-only: the session is on `window.__realm` for inspection and fast-forwarding (stripped from production builds).

### Fixed
- The task planner trimmed excess gathering tasks without regard to settlement, so one settlement's tasks counted against another's limit and a new settlement's tasks were pruned.

## [0.8.0] — 2026-12-03 — Phase 8: Exploration and fog of war

### Added
- **Three-state fog of war:**
  - *Unexplored* land is completely hidden: an opaque fog tile on the map, black on the minimap, and the tile inspector says only "Unexplored" (the engine's `getTileInfo` conceals everything).
  - *Explored* land out of sight is darkened and shows how it **last looked**: harvests, clearing and footpaths there only appear once someone sees the tile again. Live activity (foot traffic, exact resource amounts) is hidden, and the inspector says when it was last seen.
  - *Visible* land is what citizens (radius 4), scouts (7), the hall (9) and other buildings (5) can see now.
- **Incremental visibility** (`exploration/visibility.ts`): per-tile viewer counts. A sight disc is re-stamped only when its viewer moves, and the new disc is added before the old one is removed, so only the edges of a step change. A **tile change log** (`core/changes.ts`, a 65,536-entry ring buffer) tells renderers which tiles changed, so the map never scans the whole world; it falls back to a full refresh only on overflow.
- **Exploration policy** (seventh founding-age policy, default 50) and **scouting expeditions**:
  - The planner divides the realm into 16×16 regions and ranks them by unexplored share, distance and known danger (impassable ground and rivers). It posts at most `round(2 × weight)` scout tasks (max 3, and one per 10 people), none in winter and none while the policy is at zero.
  - Only fit citizens set out. A scout draws 4 rations from the stores, drinks deep, fills a waterskin, then walks a chain of survey legs into the region.
  - In the field they eat rations, drink from rivers and lakes or the waterskin, and camp when tired. They turn back when rations run out, there is no water, it gets cold, they fall ill, or they have been away three days; an unreachable region is put on cooldown.
- **Discoveries** (`exploration/features.ts`): at world creation a static feature index labels fertile valleys, forests, rivers, lakes, coastlines, mineral deposits (stone and iron), mountain passes and up to 12 potential settlement sites, each with a unique, natural name. A feature is discovered once enough of it has been seen.
  - Found near home, news is shared at once. Found by a scout, it is carried home and shared when they return; if the scout dies, it is lost and can be found again.
  - The founders' survey (radius 24) starts the game with what the founders knew.
- **Settlement suitability overlay** (V, or *Sites* on the minimap, or the World map panel): rates known land 0–100 from buildable ground, fertile soil, fresh water, timber and stone nearby, using masked integral images so unexplored land contributes nothing and is never rated. Recomputed only when exploration advances, repainted at most every 1.5 s while shown. With the overlay on, the tile inspector shows the breakdown.
- **World map panel**: scouts in the field (direction, day, rations, findings to report), discoveries grouped by kind (click to travel), the overlay toggle and legend.
- **Chronicle**: *Discovery* entries ("What the founders knew of the land"; "X returned with news of N discoveries"), *Expedition* entries for long charting trips with nothing of note, and lost findings when a scout dies away from home.
- **Advisors**: four new rules: no stone or timber known within reach (Master Builder), no fertile land known for farms (Steward), a promising settlement site reported (Chancellor), and exploration neglected while most land is unknown (Chancellor).
- 20 tests: change log, visibility (exploring, memory, overlap, incremental cost), concealment and memory in `getTileInfo`, change reporting, discovery pending/shared/lost, unique names, expeditions (rations, return, charting), policy at zero, scout cap, no winter departures, determinism, explored-only suitability, and advice.

### Changed
- Exploration is no longer an AI "wander to the frontier" option weighted by Resource gathering. It is a posted scout task under its own policy, and the Resource gathering text no longer mentions scouting.
- The map renderer and minimap read the change log and the visibility state instead of diffing the whole map on every `mapRevision`.
- Tests adjusted: the policy registry has seven policies; gathering-task checks ignore scout tasks; the autonomous-development test runs 30 days instead of 25 (a scout is out for much of the first month, so the workshop opens a few days later); the 41-day chronicle test gets a 30 s timeout.

### Removed
- `AI.EXPLORE_BASE`, `EXPLORE_RADIUS`, `EXPLORE_MIN_DISTANCE`, `VISION_RADIUS`, `SCOUT_VISION_RADIUS` and `STARTING_REVEAL_RADIUS` (replaced by `EXPLORATION`), and `revealAround`.

## [0.7.0] — 2026-12-03 — Phase 7: Management interface

### Added
- A new player-facing layout. The world map stays the backdrop and focus, with the HUD around its edges:
  - **Status bar:** settlement, historical age, population (net change), food (days of supply), timber, stone, firewood, gold (locked, with what unlocks it), happiness, health (number ill), stability, and year/season/day/temperature. Every figure has a tooltip explaining what drives it, such as the happiness drag per factor, stability's weighted components, health risks, and stock in/out/spoiled.
  - **Dock and drawer:** eight management panels — Government (G), Settlement (O), Population (P), Resources (R), Economy (E), Technology (T), World map (M), Chronicle (C) — opened in a drawer. Esc closes it.
- **Panels**:
  - **Government:** policies, presets, workforce and warnings. An advisor's *Review* button opens it with the relevant policy highlighted.
  - **Settlement:** stability, wellbeing meters with tooltips, history chart, and development (needs, projects, buildings, capacity).
  - **Population:** summary, growth, causes of death, birth conditions, newcomers, an age pyramid, a population chart, and a sortable citizen list (click a name to observe them).
  - **Resources:** each good's stock against capacity, reserved, in, used and spoiled, days of supply and a net/day figure, plus a food and firewood history chart. Gold is shown locked.
  - **Economy:** labour now and projected, employment, tools, productivity and production buildings. Trade and treasury are shown locked, with what unlocks them.
  - **Technology:** the current age, the next age's requirements with live progress, later ages, and planned technologies. Anything not yet in the game says so.
  - **World map:** a large travel map with a legend, explored share and settlements.
  - **Chronicle:** described below.
- **Government advisors** (`advisors/`): a rule-based council of Steward, Reeve, Master Builder, Physician and Chancellor.
  - Twelve rules, each explaining *why* with the actual figures and recommending a policy:
    - winter food projection
    - food running out now
    - firewood for winter, and cold homes
    - housing near its limit
    - timber or stone short for construction
    - poor health slowing growth
    - water
    - low agricultural priority
    - full stores
    - idle hands
    - low stability
    - many dependants
  - Anti-nagging: hysteresis, per-severity cooldowns (info 8 days, warning 3, critical 1), dismissal for 5 days, review every quarter day, 5 concerns shown at a time, and forecasts that use a 5-day average.
- **Civilisation chronicle** (`chronicle/`):
  - Records the founding, buildings (the first of each type as an achievement, with location), births, deaths, arrivals and departures, the seasons, anniversaries, population milestones, and the start and end of shortages (famine, low food, cold hearths, water, troubled times).
  - Policy changes are coalesced into one entry a day. The log is capped at 600 entries.
  - Filters: All, Positive, Warnings, Critical, plus *Hide routine*. Entries are grouped by season, and clicking a located entry travels there.
- Ages and technologies as data (`config/progress.ts`), and read-only reports (`reports/`) for the status bar, resources and progress.
- Pixel-art SVG icons; an accessible tooltip that works on hover and keyboard focus and stays on screen.
- Responsive layout for 1280×720 up to 2560×1440. Chip labels and dock labels collapse to icons on narrower screens, and type and panels grow a step on 1440p and larger.
- 17 tests: chronicle (founding, buildings, seasons, shortage start and end only, policy coalescing, severities, cap), advisors (explanations and recommendations, housing, materials, agricultural priority, dismissal, ordering, no flooding over 40 days), and reports.

### Changed
- The governance panel's tabs are replaced by the dock and panels. Happiness is now computed from named factors (`happinessFactors`), so the UI can explain it. The metrics history records daily food produced and eaten.

### Removed
- `TopBar`, `GovernancePanel` and `SettlementView` (replaced by the status bar, Government panel and Settlement/Population panels), and their dead styles.

## [0.6.0] — 2026-12-02 — Phase 6: Settlement survival

### Added
- Population (`population/`):
  - Births, ageing on compressed lifespans, and old-age deaths.
  - Households: founding couples, marriage, grown children moving out.
  - Children (never work, eat less), working-age adults and elders (slower, less willing).
  - Births depend on food, health, happiness, stability and warmth.
  - Immigration of single adults or couples, gated by an empty house, seasonal food stores, stability and heating.
  - Emigration from failing settlements.
- Needs (`citizens/needs.ts`):
  - New needs: thirst, warmth, shelter, social satisfaction and sickness, alongside hunger, energy and health.
  - Citizens drink at wells and riverbanks, warm up by heated hearths at home, socialise at the hall, and stay in bed when ill.
  - Survival needs are ranked when several are critical.
  - Deaths by cause: starvation, dehydration, cold, illness, exhaustion, old age.
- Seasons (`climate/`):
  - Smoothly blended temperatures with a day/night swing.
  - Seasons affect farm yields, wild-food yield and regrowth, walking speed, and hunger and thirst rates.
  - Daily spoilage, reduced by granaries and by winter.
  - Firewood burnt per occupied home, rising in winter, with timber as fallback fuel.
  - Autumn stockpiling of food and firewood.
- Firewood: a good and a gathering category, stored at the hall, warehouses and lumber camps.
- Settlement metrics (`wellbeing/metrics.ts`):
  - Measures food security, housing availability, public health, happiness, employment, productivity, population growth and stability.
  - Kept as a daily history; stability gates growth and drives emigration.
- Settlement tab (P): stability, wellbeing meters, population structure, growth, deaths by cause, newcomers and birth conditions, plus a history chart.
- Citizen inspector: all eight needs, life stage, sex, household and spouse, and illness.
- On the map: a seasonal tint (snowy winter), smaller children, and new activity icons.
- The top bar shows firewood, temperature and stability.
- 28 tests:
  - climate and seasons;
  - each need and its AI response;
  - survival ranking;
  - households, housing and lodging;
  - births, old age, marriage, immigration and emigration gates;
  - removal consistency;
  - metric ranges;
  - goods conservation (no duplication);
  - first-year survival, bounded growth and determinism.

### Changed
- Housing is household-based: one family per house, single adults lodge together, and everyone else shelters in the hall. The planner counts households, keeps one spare house, and wants wells when homes are far from water.
- Gathering demand for food and firewood follows seasonal stock targets.
- Households keep a larder: citizens eat at home or at the nearest store.
- Performance: settlement-wide demand is memoised per tick, and the nearest drinking spot is precomputed (2.5× faster AI).

### Removed
- `PLANNING.SPARE_BEDS` (replaced by `SPARE_HOUSES`).
- `Citizen.age` as a fixed value (now derived from `birthTick`).
- "Explored" from the top bar (still in the governance panel).

## [0.5.0] — 2026-12-02 — Phase 5: Autonomous settlement planning and construction

### Added
- Building catalogue (`config/buildings.ts`): communal hall, house, farm, lumber camp, stone quarry, warehouse, well, granary and workshop. Each defines footprint, construction cost (materials), labour, builder slots, workforce, storage, beds, water, production, terrain requirements, the policy behind it, cluster affinities and repair materials.
- Settlement planner (`planning/`). Every half day it assesses needs (housing, food, water, storage, timber and stone demand, tools), weights them by government policy, and plans the top one on the best site, never more than the construction policy's project limit. Sites are scored on terrain, nearby resources, clustering, distance, free space, flood and slope risk, and infrastructure. Accessibility is a hard requirement. A random jitter breaks near-ties, so layouts grow organically rather than on a grid.
- Construction life cycle (`construction/`): planned → site reserved → supplying → constructing → complete → operating. A site is reserved only when its full bill of materials can be reserved. Haulers physically carry every unit from storage to the site, and builders work in shifts once everything has arrived.
- Construction visuals: survey outline, staked site with material piles, scaffolding with the building rising as labour goes in, and progress bars.
- Maintenance: buildings wear daily. Below 60 % condition a repair job reserves, hauls and builds through the same pipeline.
- Production (`economy/`):
  - Farms: yield follows fertility and season.
  - Workshops: wood and stone into tools.
  - Tools: speed up all work, and wear out.
  - Lumber camps and quarries: gathering bases with nearer drop-off and a yield bonus.
  - Storage is capacity-limited, and pooled across all stores.
- Housing and water. Citizens move into houses, and having a house adds happiness. Water capacity comes from natural fresh water plus wells; a shortage lowers happiness.
- Immigration (`population/`): a newcomer arrives when there are free beds, at least 5 days of food and content citizens.
- Organic footpaths (`infrastructure/`). Foot traffic wears tiles into footpaths that are cheaper to walk, so routes reinforce themselves. Unused paths fade. The layer has dirt-road and paved-road levels ready for the Infrastructure system.
- A Development tab in the governance panel (B), showing ranked needs with reasons and blockers, projects with progress, buildings, capacities, newcomers and the planner log. The tile inspector shows the structure and path on each tile, the minimap shows footprints and paths, and the top bar shows tools.
- 26 tests covering:
  - the building catalogue;
  - site validity and spacing;
  - each need trigger;
  - no reservation without materials;
  - the full staged life cycle with physical delivery;
  - reservation invariants and over-building limits;
  - repairs;
  - policy gating and ordering;
  - footpath formation, fade, preference and upgrades;
  - a 25-day autonomous development run;
  - determinism.

### Changed
- The Housing & construction and Infrastructure policies are now available. Construction steers the project limit and hauling/building labour, and Infrastructure steers wells.
- Tasks are a tagged union (`gather` / `haul` / `build` / `operate`), and the utility AI scores all of them with the same factor model. Construction demand comes from each project's planner priority.
- Gathering demand rises with materials still needed by planned projects, and falls to zero when storage is full.
- Path costs include footpaths (A*'s heuristic is scaled by the cheapest road factor). Cached routes expire after 2 days so they can follow new paths. New footprints invalidate only the routes through them.
- Citizens gained building, farming and crafting skills, the Builder, Farmer and Craftsman occupations, and Constructing, Farming and Crafting activities with icons.

### Removed
- `Building.constructed` (replaced by `stage`); the standalone communal hall painter (now part of the building art).

## [0.4.0] — 2026-12-02 — Phase 4: Government policy

### Added
- Policy engine: six policies (Food production, Resource gathering, Housing & construction, Commerce, Defence, Infrastructure) as 0–100 sliders, normalised into relative priorities over the available policies.
- Data-driven policy registry with historical ages and required gameplay features. Policies whose systems don't exist yet are marked unavailable and excluded from normalisation.
- Eased effective weights (`PolicySystem`, ~1 day time constant), so policy changes shift behaviour gradually.
- Policy weights drive the AI's work and exploration scoring and the planner's task counts (none when ignored, up to 2× when emphasised).
- Pure `scoreWork()` with factors policy, demand, needs, skill, urgency, accessibility, availability and occupation.
- Governance panel: presets (Survival, Balanced development, Economic growth, Expansion, Security), sliders with normalised %, AI-weight easing indicator, descriptions and consequences, current vs projected workforce, settlement statistics, warnings. G toggles it.
- Workforce projection using the real AI scoring under target weights.
- Settlement ledger (production/consumption, yesterday's totals) and the `LedgerSystem`.
- `Simulation.setPolicy()`, `applyPolicyPreset()`, `getGovernanceReport()`.
- Tests: normalisation, registry/availability/extensibility, presets, gradual adoption, task scoring factors, survival-over-policy, planner scaling, projection, shortage warnings (109 total).

### Changed
- Phase 3 labour priorities (Forbidden/Low/Normal/High per category) replaced by the policy engine.
- AI factor names: `distance` → `accessibility`, `stamina` → `needs`.

### Removed
- `PoliciesPanel` and `setLabourPriority`.

## [0.3.0] — 2026-12-02 — Phase 3: Autonomous citizens

### Added
- 12 founding settlers with unique names and ids, age, hunger, energy, health, happiness, movement speed, four skills with a specialty, occupation, current task, inventory, home (communal hall) and location.
- Needs simulation: hunger, energy by activity, health from starvation/exhaustion and recovery, happiness drift, death at health 0.
- Utility-based citizen AI weighing policy, survival needs, resource demand, skill, travel distance, urgency, resource availability, occupation, stamina and existing reservations. Every decision records its reasoning.
- Survival override at critical hunger/energy; whole work trips are committed; other activities reassessed every 60–80 ticks with a 30 % commitment bonus.
- Task board with single-holder reservations, release on leave/interrupt/death, unreachable-site cooldowns; planner posting gather tasks on explored land near storage.
- Activities: walking, exploring, gathering wild food, chopping trees, gathering stone, transporting, depositing into communal storage, eating (or foraging when storage is empty), resting, idling.
- Physical resource depletion; exhausted forests become grassland.
- A* pathfinding (8-dir, no corner cutting) with a 256-entry LRU path cache and a 4-searches-per-tick budget; paths are requested once per journey leg.
- Exploration: explored grid, fog of war on the map and minimap, scouts picking frontier targets.
- Labour priority policies (Forbidden/Low/Normal/High) for food, wood, stone and exploration.
- Click a citizen to observe them: inspector with needs, task, reservation, inventory, skills, record and ranked utility reasoning; selection ring, path and target overlay; ◀ ▶ to cycle; F to centre; Esc to close.
- Activity status icons above each citizen; carried-goods marker; stockpile, population and explored % in the top bar; citizen dots on the minimap.
- `Simulation.runTicks()`, `setLabourPriority()`, `getCitizenView()`; `citizenDied` and `policyChanged` events.
- Tests: pathfinding (12), settlers, reservations, planner, physical gathering, depletion, path reuse, survival (eat, rest, forage, policy-proof, starvation), policy effects and commitment stability (77 total).

### Changed
- Starting reveal radius covers the founders' surveyed area (24 tiles).

### Removed
- Placeholder wandering citizens.

## [0.2.0] — 2026-12-02 — Phase 2: World generation

### Added
- Seeded procedural world generator, 256×256 by default and configurable (size and every tuning constant can be overridden per call).
- Terrain: deep sea, coastal shallows, sand beaches, grassland, fertile soil, forest, dense forest, hills, mountains, rivers, lakes.
- Domain-warped elevation with ridged mountain ranges; quantile-based sea/hill/mountain levels; guaranteed sea border.
- Priority-flood hydrology: every river is continuous and drains to a lake, the sea or the map edge; lakes form in natural depressions.
- Moisture, slope and fertility layers; fertile soil concentrates in river valleys.
- Resource layer: timber (forests), stone (hills/foothills), iron (hills near mountains), wild food (moist forest edges), with finite amounts.
- Per-tile data: terrain, elevation, moisture, fertility, movement cost, resource + amount, building suitability, water flow; `getTileInfo()` / `Simulation.getTileInfo()` query.
- Start-site finder scoring fresh water, fertile land, timber, stone, flatness, space and centrality, with hard requirements and a compromise fallback.
- Buildings module: definitions, placed buildings, occupancy grid; communal hall placed automatically at the founding site.
- Tilemap renderer with a procedural 16-bit tileset (4 variants per terrain, resource overlays) and a pixel-art communal hall.
- Smooth camera: eased keyboard panning, 1:1 drag, cursor-anchored smooth zoom, map-bound clamping, zoom-out to whole map.
- Minimap (click/drag to travel, live viewport rectangle, settlement marker) and Home button; `H`/`Home` hotkey.
- Tile inspector showing the hovered tile's data.
- Tests: world determinism, terrain/resource coverage, coastlines, river continuity, resource placement rules, tile data consistency, start-site quality, hall placement, camera controller (44 total).

### Changed
- World size 128² → 256²; terrain enum extended (renumbered).
- Placeholder citizens avoid rivers and building footprints when choosing targets.

### Removed
- Single-canvas terrain texture and `findStartLocation` (replaced by tilemaps and `findStartSite`).

## [0.1.0] — 2026-12-02 — Phase 1: Foundations

### Added
- Project scaffold: Vite 8, React 19, Phaser 3.90, TypeScript 5.9 (strict), Zustand 5, Vitest 5, `idb`.
- Headless simulation engine (`src/engine`) with a compiler-enforced no-DOM boundary (`tsconfig.engine.json`).
- `SimulationClock`: fixed 10 Hz timestep, pause/resume/toggle, speeds 1x/2x/5x/10x, frame-delta clamp, per-frame tick cap with overload reporting, interpolation alpha, `restore()`.
- Calendar: days, seasons, years.
- Seeded `Rng` (mulberry32), text-seed hashing, value noise + fBm.
- Placeholder world generator (128×128): deep/shallow water, sand, grassland, forest, hills, mountains; start-site finder.
- Founding settlement with generated name; eight placeholder wandering citizens.
- `SimulationDriver` (rAF host) and `GameSession` command surface; Zustand snapshot store.
- Phaser `WorldScene`: procedural 16-bit-style terrain texture, placeholder keep, interpolated citizens, drag/WASD pan, cursor-anchored wheel zoom.
- React HUD: top bar (settlement, date, day progress, population), time controls, paused banner, footer with controls and seed, lag indicator.
- Keyboard shortcuts: Space (pause), 1–4 (speeds).
- `?seed=` URL parameter for reproducible worlds.
- 23 unit tests (clock, calendar, RNG, world-gen and simulation determinism).
- Documentation: CLAUDE.md, GAME_DESIGN.md, ARCHITECTURE.md, ROADMAP.md, BALANCE.md, README.md.
