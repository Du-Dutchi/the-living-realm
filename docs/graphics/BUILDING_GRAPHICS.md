# Isometric building graphics

The Blender building pack is enabled by default in the isometric view. The **Playtest · Blender graphics** option opens a paused Greenvale settlement with all 16 structures, mixed-age houses and an active construction site. **Art · Blender / Current** switches the artwork in place.

## Coverage

| Design | Details |
| --- | --- |
| Settlement | Communal hall, cottages and well. Completed structures use their own saved Age. |
| Food and trade | Grain fields and vegetable beds follow seven seasonal states. Granaries, market stalls and livestock paddocks have their own models. The Age II and IV house oven and inner ranch pen have independent looks. |
| Industry and study | Lumber camp, quarry, warehouse, workshop and scriptorium have distinct silhouettes, props and materials. |
| Defense | Fences, gates and walls respond to the same 16 connection patterns as the original renderer. The tower’s baked brazier anchor sets the position of its glow, flame and flaming arrows. |
| Construction | Each buildable type has a frame, walls, roof assembly and completed look. Rotatable structures use four views. Connected barriers use the same footprint orientation and neighbour mask as placement. |

The pack uses original Blender Workbench models, dimetric colour renders and projected shadows. The runtime requests pages for visible structures and placement previews with a 64 MiB decoded-texture budget. The existing render path supplies the artwork while a page is downloading or if a page is missing. The save format and simulation use the same structures and footprints.

The finished catalog contains 1,224 looks across 1,080 atlas pages. The Greenvale comparison drew all 20 placed structures and used 14.1 MiB of decoded building textures. Both art modes had the same simulation digest at the comparison point. The rendered tower’s brazier aligned with the flame in the close-up capture.

## Rebuild

From the repo root, set `$blender` to the Blender executable and run these commands in PowerShell.

```powershell
& $blender --factory-startup --disable-autoexec -b --python-exit-code 29 --python tools/blender/render_building_catalog.py -- --out .desktop-cache/building-catalog-bake --source
node tools/assets/pack-building-catalog.ts .desktop-cache/building-catalog-bake public/assets/sprites/buildings
npm run build
```

`--select` takes one or more building IDs for a partial rebake. `--source` saves representative editable Blender scenes alongside the individual frames. The packer validates alpha and anchors, trims the frames and writes the content digest for each atlas page. The catalog test checks the resulting matrix against the simulation’s building catalogue.

[Model sources](../../tools/blender/building_catalog.py) · [Render job](../../tools/blender/render_building_catalog.py) · [Atlas packer](../../tools/assets/pack-building-catalog.ts)
