# The Living Realm Blender pilot

Open **Playtest · Blender graphics** on the main menu. It opens a paused Greenvale settlement in the isometric view. Use **Art · Blender** or **Art · Current** in the time controls to compare the same scene. Resume to watch the woodcutter walk, chop and carry logs.

## Art coverage

| Asset | Coverage |
| --- | --- |
| Woodcutter | Eight directions with idle, walk, chop and carry clips. The pilot includes 240 colour frames and a shared ground shadow. |
| House | Early thatch, Feudal timber and plaster, Castle masonry with terracotta, and Imperial dressed stone with slate. Each has four quarter-turns and foundation, walls, roof and completed stages. The 64 colour frames have matching ground shadows. |
| Atlas | 369 frames across five pages, using 51.0 MiB of decoded RGBA before browser or GPU backing copies. House frames use 1.5× export scale and citizen frames use 2×. |

A finished house uses its own saved upgrade level. Ages III and IV share the Castle model. The pilot keeps the game’s existing anchors, depth ordering, placement rules and simulation. The current procedural art covers other professions and character variants, snowy buildings, and any missing pilot frames. The other buildings, terrain and Red Ones use their current models. The pilot art selection is session-only and is independent of the save format.

## Reproducing the pack

The packaged frames were baked with Blender 5.3.0 Workbench. The exporter uses a fixed 2:1 dimetric projection, a stable rig anchor for every citizen pose, and ground-plane shadow silhouettes projected from the house geometry. The packer checks for clipped colour frames, alpha values and anchor bounds. The older Cycles shadow catcher still needs calibration because its render left alpha at the image edges.

From the repository root, set `$blender` to your Blender executable and run the following commands in PowerShell.

```powershell
& $blender --factory-startup --disable-autoexec -b --python tools/blender/render_pilot.py -- houses --out .desktop-cache/pilot-build/houses --res 1.5 --source
& $blender --factory-startup --disable-autoexec -b --python tools/blender/render_pilot.py -- people --out .desktop-cache/pilot-build/people --res 2 --source
node --experimental-strip-types tools/assets/pack-pilot-atlas.ts .desktop-cache/pilot-build/houses .desktop-cache/pilot-build/people public/assets/sprites/blender-pilot
npm run build
```

The `--source` switch also writes editable Blender house files and a woodcutter rig with four actions. The [batch exporter](../../tools/blender/render_pilot.py), [house models](../../tools/blender/pilot_house.py) and [woodcutter rig](../../tools/blender/pilot_woodcutter.py) are the reproducible sources.

## Matched scene checks

Both art modes produced the same simulation digest at the paused comparison point. The renderer reported five baked houses and one baked woodcutter, and switched those draws back to their existing artwork in Current mode. Captures used the same camera positions at 0.5×, 1× and 2×.

The Windows executable opened the isometric pilot, decoded all five atlas pages from its local package, and switched artwork in both directions through the time controls. The files inside the archive were checked against the production build.

The timings below come from 24 warmed samples per mode at 1440 × 900 in Edge WebGL with SwiftShader software rendering. The test kept the simulation paused and manually populated the stress scene to isolate drawing. Citizen CPU timings cover the citizen renderer only.

| Scene | Visible citizens | Current frame p95 | Blender frame p95 | Current citizen CPU p95 | Blender citizen CPU p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Greenvale | 9 | 433.3 ms | 433.4 ms | 0.3 ms | 0.3 ms |
| Stress, 500 citizens total | 247 | 466.7 ms | 466.7 ms | 3.6 ms | 2.6 ms |

The frame-rate targets still need a 1080p measurement on GPU hardware with the simulation running at 1×. The stress result includes one baked citizen and 246 existing citizen draws. A full production atlas needs a separate measurement. Skin and equipment variation, wider occlusion testing, production texture residency, and additional art families remain decisions for the full rollout.
