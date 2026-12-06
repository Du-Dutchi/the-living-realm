# The Living Realm — Pre-rendered sprite overhaul plan

**Decision requested** — Approve an opt-in prototype using the existing Phaser renderer, one original Blender woodcutter, and one modular house in four visual families. Approve wider production after reviewing the prototype at gameplay zoom and comparing it with the current build. This assessment uses `graphics-overhaul` at `060fbdf`.

## 1. Existing rendering architecture

| Area | Current implementation | Implication for the overhaul |
| --- | --- | --- |
| Simulation and saves | The simulation runs on its own fixed-step driver. Phaser reads `WorldView`, interpolates positions between ticks, and handles visual presentation and picking. Save format 13 records simulation state. | Keep art identifiers and animation frames in the renderer. Reuse existing placement, AI, policy, production, trade, Age progression, and save migrations. Use the existing state digest to check that changing asset packs leaves the simulation deterministic. |
| Camera and coordinates | The isometric view uses a 2:1 dimetric projection with 128 × 64 world-pixel tiles. The default isometric camera zoom is 0.5× and the maximum is 2×. Building placement and picking use the inverse projection and simulation footprints. | Author models against the same ground grid and test at 0.5× first. Reuse the classic renderer and its assets as a supported view. |
| Buildings | `BuildingRenderer` uses the registry, current construction stage, individual building level, season, and orientation. Rendered sprites can replace individual procedural looks. The current visual tiers group Ages I–II, III–IV, and V. | Reuse the registry and anchors. Add a new visual-family mapping keyed by the individual building level. Preserve the procedural mapping for fallback. |
| Existing rendered sprites | The version 1 building manifest supports individual PNGs, anchors, footprints, quarter-turns, shadows, and provenance. `?sprites=fixture` loads a procedural cottage exported through that format. The default pack is empty. A selected pack currently queues its image files together. | Keep the version 1 format readable. Add atlas and animation support alongside it, with page loading by demand and bounded residency. Keep the fixture as a loader regression case. |
| Citizens and animation | `CitizenRenderer` selects poses from activity and movement, uses eight directions with five painted angles and three mirrors, and advances walk and carry frames by distance. It composes tinted layers for gear, skin, clothing, trim, cargo, hair, and hats. | Keep pose selection, facing, distance-based gait, and combat timing. Replace the eligible draw layers with baked clips. Keep participation in a raid and the current trade as visual inputs. |
| Animals, props, and atmosphere | Wildlife, vegetation, and resources have procedural sprite atlases with visibility, season, and zoom handling. Terrain, water, fog, weather, and light have dedicated rendering paths. | Keep these systems in the prototype settlement. Add their models to the same registry in later batches, preserving harvesting, animal behaviour, and fog rules. |
| Depth and performance | Buildings use footprint depth and a front-depth grid for nearby actors. Citizen images are pooled and culled. The debug overlay exposes renderer and simulation counters. Runtime rasterization and texture uploads can cost a frame on first use. | Keep feet and footprint anchors as the sort inputs. Prewarm common pages, preserve culling, and add frame-time and residency measurements. Use separate roof or foreground passes only where a prototype occlusion test demonstrates a need. |

Source files include the [read-only world view](../../src/game/view/WorldView.ts), [dimetric projection](../../src/game/projection/dimetric.ts), [building renderer](../../src/game/scenes/BuildingRenderer.ts), [citizen renderer](../../src/game/scenes/CitizenRenderer.ts), [sprite loader](../../src/game/art/sprites/loader.ts), [default pack](../../public/assets/sprites/manifest.json), and [save reader](../../src/engine/persistence/index.ts).

## 2. Proposed sprite architecture

```mermaid
flowchart LR
    Source[Original Blender scenes and libraries] --> Render[Batch render directions and frames]
    Render --> Pack[Trim, pack and validate atlases]
    Pack --> Registry[Visual asset registry]
    State[Read-only WorldView] --> Resolver[Resolve visual state]
    Registry --> Resolver
    Resolver --> Draw[Existing Phaser scene]
    Fallback[Current procedural art] --> Draw
```

- Keep the asset registry and page cache in `src/game/art`. Each renderer turns the existing entity state into a visual request and receives a verified frame or its existing procedural fallback. Missing directions, unfinished Age families, invalid files, and pages still loading all use that fallback. Preserve `?sprites=off` for control captures and an opt-in pack for the pilot.
- Use stable family IDs such as `citizen.woodcutter` and `building.house`. Represent clip, direction, frame, visual family, variant, stage, condition, and orientation as explicit fields. Record the authored front of every model. Validate the direction table against the renderer using a visibly asymmetric axe or door.
- Split body or building colour from ground shadows and anchor-driven effects. Keep separate metadata for a citizen’s hand or tool, a building’s door, chimney, windows, and production emitters. Keep runtime particles and day/night shading, and use pre-rendered effect loops where they offer a clear visual improvement.
- For a citizen, bake the main body, outfit, and compatible tool together where their occlusion matters. Reuse the same skeleton and clip library offline. Test a single selective cloth-tint mask and compatible cargo overlays before multiplying pages by clothing colour, skin tone, or equipment. A valid combined sprite needs a correct grip and silhouette in every direction it replaces.
- Trim transparent margins while preserving the original frame size, trim offset, and ground anchor. Pack frames into Phaser-compatible PNG atlas pages grouped by assets normally used together. Use stable frame names, non-rotated packed rectangles, gutters, and edge extrusion. Load the common pilot pages before showing real sprites, then stream optional sets between frames. Retain only the pages needed by active scenes and fall back while a page becomes available.
- Building lookup uses the building's saved `level` for finished structures. During an upgrade the old body stays anchored while the existing progress and scaffold overlays play. Completion changes the lookup to the new saved level. New construction continues to use the current Age as its preview and takes the Age assigned by the simulation at completion. Handle rotation, seasonal look, and level additions in the resolver so an oven, ranch pen, or doorway stays aligned.

## 3. Visual and rendering standard

| Topic | Prototype standard |
| --- | --- |
| Perspective and units | Orthographic at 30° elevation and 45° azimuth, using the existing 2:1 dimetric projection. One Blender unit equals one tile. Tile x follows Blender +X and tile y follows −Y. Floors sit at Z = 0. Buildings anchor at the north footprint corner and actors anchor at ground contact beneath the rig. Author dimensions against the game grid. Treat the units as placement scale. |
| Human anatomy and posing | Target about seven heads tall for adults and roughly 30–36 world pixels from ground to crown in the neutral pose. Keep natural shoulder widths and a clear line of action. Use deliberate grip, foot contact, weight transfer, and follow-through. Enlarge the silhouette of tools and hems slightly where a small image needs it. |
| Clothing and progression | Start with linen shirts, wool tunics, leather belts, wrapped hose, and practical shoes. Use muted trade dyes, stronger apron and sleeve contrast, and distinct hats and tools. Later Ages add better-cut wool, finer closures, fitted layers, and improved gear. Preserve the existing civilian versus militia distinction and the weapon supplied by gameplay. |
| Building construction | Give every function a silhouette visible from above. Show load-bearing timbers, door recesses, eaves, masonry reveals, chimney stacks, shutters, and construction joinery with modeled forms. Derive detail density from gameplay zoom. Keep the same footprint and door access across all variants. |
| Surfaces and palette | Use matte straw, weathered timber, limewash, rough fieldstone, fired clay, and restrained iron. Neutral warm stone and ochre plaster sit against the game's mossy greens, blue water, and damp sand. Prefer broad tonal breaks over fine high-contrast scratches that shimmer at a distance. Reserve sharper red contrast for corruption, fire, and combat feedback. |
| Light and seasons | Use the existing upper-left sun, shared ground direction, and consistent sky fill. Keep foot and foundation contact strong. Start calibration with the exporter’s Standard colour transform. Export neutral daylight beauty and a separate ground shadow. Preserve the game's twilight and winter treatment. Test winter with an approved snow pass or the current seasonal fallback. |
| Resolution and animation | Render at 2× world scale and ship straight-alpha RGBA PNG pages. That's about 60–72 source pixels of standing height for a citizen before padding. Render all eight headings for the prototype. Start with 4–6 idle, 8–12 walk, 8–12 carry, and 10–14 chopping samples per heading. Play at about 10–15 visual samples per second as a starting point, with walk and carry driven by distance and strokes aligned to the existing timing. Keep simulation timing independent. |
| Readability check | Review unlabelled workers and buildings at 0.5×, then check 1.0× and 2.0× for material and silhouette quality. Test crowded streets, rear views, foliage, shadowed ground, dusk, and snow. Keep the gameplay reference as a benchmark for clarity and use original clothing, materials, and shapes. |

The existing projection and lighting constants are documented in the [Blender pipeline guide](../../tools/blender/README.md) and [visual design guide](VISUAL_DESIGN.md).

## 4. Architectural style by gameplay Age

The game defines five Ages. Use four structural families for the pilot, with Commercial and Kingdom sharing a masonry family. Later production can differentiate those two through a deliberate material and detail pass while reusing the structural kit. Keep the existing Age names and progression.

| Game Age | Proposed family | Design treatment |
| --- | --- | --- |
| I · Settlement | Early Settlement | Rough split posts, wattle-and-daub infill, long straw thatch, and an earth or fieldstone base. Homes read as small, low, and handmade. |
| II · Agricultural | Feudal Settlement | Braced timber framing, lime plaster, shallow stone plinths, better-fitted thatch or simple shingles, and clearer workshop or storage annexes. |
| III · Commercial | Castle Settlement, market-town treatment | Stone or brick lower walls, exposed timber upper portions, clay tiles, larger shuttered windows, and fronts that serve trades and commerce. |
| IV · Kingdom | Castle Settlement, fortified treatment | Heavier coursed stone, deeper openings, slate or terracotta, stronger chimneys and buttresses. Civic and defensive buildings gain mass and height where their function calls for it. |
| V · Imperial | Imperial Settlement | Dressed masonry, refined slate and brick, better-finished joinery, restrained stone ornament, and monumental forms for public buildings. Homes remain recognisably domestic. |

Render the pilot house as Early, Feudal, Castle, and Imperial. Exercise both III and IV lookups against the Castle family. A production refinement can give IV its own roof and masonry treatment inside that family. For all later eligible buildings, define frame, walls, roof, finished, and operational looks. Use upgrade and damage overlays keyed to states the simulation already exposes. Add ruin or destruction art only where an existing destruction event supports presentation, and use effect anchors for active production. See the [game Age definitions](../../src/engine/config/progress.ts) and [building completion and upgrades](../../src/engine/construction/index.ts).

## 5. Dependencies and Blender production

| Tool | Role |
| --- | --- |
| Blender with bundled Python and Cycles | Blender 5.3.0 is installed on this workstation and its executable reports that version. Use it for the first controlled exporter compatibility check. The production recommendation is one pinned Blender 5.2 LTS patch after confirming its output on the same calibration scene. Record the Blender and exporter versions in every pack. [Blender LTS releases](https://www.blender.org/download/LTS/). |
| Existing Node, TypeScript, Vite, and Phaser 3.90 | Extend the existing validator and add a deterministic offline atlas builder in the repo under `tools/assets`. Node 26.13.1 is available locally. Keep Phaser and the desktop runtime the player already uses. |
| Versioned Blender source libraries | Keep editable `.blend` models, material libraries, textures, source licences, and generation recipes together. Publish only validated game packs with the game. Review large-file storage once measured source sizes warrant it. |
| Benchmark tools | Use the debug overlay, engine performance tests, and Chromium/Electron profiling on a hardware-accelerated Windows run. Software rendering can validate the visuals and fallback paths. |

1. **Calibrate first.** Run the existing original test cottage through `realm_pipeline.py` and the validator on the approved Blender build. Check camera, rotated footprint, straight alpha, shadow catcher plus packaged loading. The current repository fixture demonstrates the runtime path. It does not establish Blender output parity. Blender's background mode supports scripted batches and a failing exit code for Python errors. [Blender command-line guide](https://docs.blender.org/manual/en/latest/advanced/command_line/index.html).
2. **Build source kits.** Start with an original humanoid armature with clean weights, interchangeable clothing, prop sockets, and keyed contact poses. Build foundation, wall, window, door, roof, chimney, and trim modules on the house's canonical grid, with collections for frame, walls, roof, and finished stages. Keep a small common material and texture library with authored UVs and controlled roughness.
3. **Batch the capture.** Extend the existing Python entry points with an asset job containing the source scene, family, clip, stage, directions, sampled frames, and provenance. Support combinations of directions and frames in the same job. Use an evaluated bounds envelope across a clip so the anchor holds while arms, tools, or cargo move. Export named beauty and shadow passes plus anchor and event metadata. Keep camera, lighting, view transform, and pixel scale fixed across a pack.
4. **Pack and validate.** Build deterministic 2,048-pixel atlas pages from validated transparent output. Keep useful source padding and add edge extrusion at pack time. Check author and licence, version, file dimensions, transparent borders, pivot transforms, frame timing, complete direction coverage, texture bounds, and projected footprint. Hash pages and source jobs so an unchanged input need not be re-rendered. Version the pack independently of the save format.
5. **Choose detail intentionally.** Use procedural generation for reusable architectural parts, fixtures, and vegetation shapes. Hand-model or commission the humanoid face, hair, garment folds, weighted rig, hero timber and masonry, and distinctive buildings when the generated silhouette falls short. An external model is eligible once its source, modification and commercial redistribution rights, attribution, and original text or textures are recorded in `ASSETS.md` and the manifest. Use reference artwork to judge quality and commission or build the game assets independently.

## 6. Proposed registry structure

The registry should extend `src/game/art/registry.ts` as the shared lookup entry point. Keep a manifest adapter for the current PNG format and a versioned atlas manifest for new packs. Treat these fields as a proposed format for the prototype.

| Record | Fields and use |
| --- | --- |
| Pack | `schemaVersion`, `packId`, `revision`, `projection`, `renderScale`, `generator`, and `pages`. Each page records ID, relative image URL, dimensions, and content hash. |
| Asset family | Stable ID, kind, supported simulation tags, visual families, canonical footprint or actor extent, default variant, and provenance. The building footprint still comes from simulation definitions. |
| Visual look | Kind-specific selectors for variant, family, quarter-turn or direction, stage, season, upgrade, damage, or production activity. Load look groups by view and current use. |
| Animation clip | Pose ID, direction table, ordered frame IDs, sample durations, loop flag, synchronisation mode, and optional named visual cues. Author contact frames and trigger effects using existing simulation events or established visual timing. |
| Frame and passes | Atlas page ID and rectangle, trim offset, original bounds, anchor, and world scale. Optional shadow and effect frame references and named sockets use their own offsets. |
| Runtime fallback | Exact loaded match, explicitly compatible fallback within the same family when validated, then the existing procedural painter. An unmatched rotation, visible accessory, or construction state retains the correct procedural look. |

Example requests in TypeScript notation

```ts
{ assetId: 'citizen.woodcutter', outfit: 'homespun', pose: 'chop', direction: 'SE' }
{ assetId: 'building.house', variant: 0, family: 'castle', rotation: 1, stage: 'roof', look: 'snow' }
```

## 7. Prototype and benchmark plan

- **Woodcutter.** Make one detailed, original adult with wool and linen workwear, a clearly visible axe, and a bundle of wood. Ship idle, walking, chopping, and carrying in eight directions. Test grip, load, foot planting, loop seams, and work impact timing, and leave every other citizen and unsupported pose on the existing renderer. Design the armature to accept later idle, run, gather, carry, build, farm, hunt, herd, trade, and combat clips. A run clip can express an existing faster activity or movement rate without changing simulation speed.
- **House.** Author one house footprint in four distinct structural families. Produce the existing frame, walls, roof, and finished stages for each family, with all four placed orientations, matching shadows, and door, chimney, and window anchors. Exercise both construction and the existing upgrade transition. Show the four families together and include at least one roof or lean-to in a rotation test.
- **Settlement.** Create a reproducible pilot save or dev-only scene using the current terrain. Include a working woodcutter, a timber stand, and mixed-Age houses near a path and existing props. Provide an opt-in test pack and keep the normal defaults available as the control. Load at least one older `.realm` fixture via the existing migration path.
- **Comparisons.** Capture identical seed or save, tick, camera position, zoom, viewport, season, and effects for current and prototype views. Include a side-by-side at 0.5× and close examples at 1× and 2×, an eight-direction contact sheet, paired motion clips, and a construction and rotation grid. Score silhouette identification, tool and hand readability, silhouette stability, lighting, occlusion, and compatibility with the terrain. Inspect crowded street, roof overlap, winter, and dusk cases as well as the clear showcase.
- **Regression checks.** Compare state digests over a repeatable run using the same input commands with rendered packs on, off, absent, and partially missing. Exercise build footprints, doors, construction progress, policy and resource logic, combat timing, Age advancement, individual upgrades, and save/load. Verify the exact same pack loads from the packaged Windows game offline.

The sampling ranges imply 240–352 woodcutter frames. Four house families × four construction states × four orientations add 64 frames. Allow 608–832 source images if each frame has a dedicated shadow pass, before packing and before optional snow art. Use the pilot to measure how many passes can be shared safely.

## 8. Performance targets and risks

These are proposed acceptance targets. Record the Windows test machine, GPU, resolution, effects level, simulation speed, total population, and visible figures. Measure the current build first and keep its numbers beside the prototype results. Use an ordinary settlement and a seeded stress scene with 500 simulated citizens and up to 250 visible, if the camera and scenario can fit that many. Keep total and visible counts separate. `npm run perf` measures simulation costs separately.

| Metric | Pilot target |
| --- | --- |
| Sustained frame time at 1080p and 1× simulation speed | On the agreed hardware, target 95th-percentile frame time at or under 16.7 ms in the ordinary settlement and 33.3 ms in the stress view. Keep prototype p95 within 10% of the measured current build. |
| Renderer work in the stress view | Target p95 CPU render-update time at or under 8 ms. Record median, p95, p99, visible figures, draw calls, and long frames. Profile Phaser render time separately from the simulation. |
| Decoded prototype textures | Cap additional resident artwork at 64 MiB for pilot pages, including separate shadow or mask pages. One 2,048 × 2,048 RGBA8 page occupies 16 MiB before any extra backing copies. Track upload time and duplicate copies. |
| Cold load and zoom hitches | The fallback appears as soon as normal game art is ready. Prewarm pilot assets and aim to avoid any asset-attributable frame above 50 ms during a warmed pan or zoom. Measure time from opening the settlement to the pilot pack appearing. |
| Correctness | Identical gameplay state digests for identical commands and starting states. Verified retained building style on Age advancement, correct style change on upgrade completion, stable anchors, and usable fallback with the pack missing. |

| Risk | Mitigation |
| --- | --- |
| Exporter and Blender version drift | Use a pinned calibration scene, fixed output settings, and a repeatable builder. Confirm model and shadow pass compatibility before investing in the models. |
| Atlas growth across gear, clips, rotations, seasons, and Ages | Reuse rigs and materials offline, use a selective tint mask, and load small pages by view. Count actual baked combinations after the pilot. Stage production batches by usage. |
| Clipped limbs, jittering feet, and flipped light | Preserve pivots and foot contact across the clip. Render eight directions for the pilot, validate bounds before and after trim, and treat mirrored lighting as a benchmark decision. |
| Roof, doorway, shadow, and effect ordering | Keep shared ground anchors and the existing front-depth logic. Add an occluder pass only for a reproduced failure and verify every rotated house angle. |
| Mixed old and new art, or dark figures disappearing at default zoom | Evaluate the models within the existing landscape, match light and materials, strengthen the silhouette at 0.5×, and keep fallbacks for coherence at low zoom. |
| Legacy saves and per-building Age regressions | Derive the family from the saved level through existing migrations. Include mixed-Age settlement and in-progress upgrade fixtures. Keep asset metadata outside saved gameplay state. |

## 9. Phased implementation roadmap and approval

| Milestone | Work | Completion evidence |
| --- | --- | --- |
| A · Assess and approve | Review this plan, visual-family mapping, render standards, and benchmark scope. | Approval to build the opt-in prototype. |
| B · Calibrate | Validate the existing Blender cottage exporter, lock a scene template, and capture the current build's reference shots and frame timings. | Calibrated projection, shadow, exporter, and current baseline. |
| C · Build the reusable path | Add versioned atlas and frame metadata, deterministic packing and validation, page loading, and exact-match fallback. Create initial humanoid and building component kits. | Valid test pack in development and packaged Windows builds. |
| D · Produce and integrate the pilot | Model and animate the woodcutter, render the four house styles and construction stages, and wire the two asset families into the same settlement. | Side-by-side images and motion, benchmark report, and a playable opt-in prototype. |
| E · Review the pilot | Review quality at gameplay zoom, performance, existing saves, and mixed procedural and pre-rendered appearance. | Explicit approval to begin full production. |
| F · Expand in batches | Extend citizens across professions and Ages, then buildings, livestock and wildlife, vegetation, resources, props, and effects. Preserve procedural coverage until each batch passes its review. | Each asset batch passes visual, performance, licensing, and gameplay-compatibility checks. |
