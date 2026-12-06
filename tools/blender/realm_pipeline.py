"""
The Living Realm — Blender sprite pipeline (graphics Phase 05).

Renders original 3D models into sprites that match the game's dimetric
projection exactly, with a separate shadow pass, and writes the sprite
manifest the game loads (src/game/art/sprites/manifest.ts).

Conventions (see tools/blender/README.md):
  * 1 Blender unit = 1 map tile. Tile x runs along +X, tile y along -Y,
    so a w x h footprint spans X in [0, w], Y in [-h, 0], ground at Z = 0,
    and the footprint's NORTH corner (the sprite anchor) is the origin.
  * Camera: orthographic, rotation (60 deg, 0, 45 deg) = 30 deg elevation,
    45 deg azimuth, which gives exact 2:1 ground axes. At render scale RES,
    one tile's diamond is 128*RES px wide; 1 unit of height = 78.38*RES px.
  * Light: a sun travelling along tile (+1, -0.5) and down 45 deg, so faces
    towards +y (lower left on screen) are lit, faces towards +x are in shade,
    and shadows fall to the lower right; plus a soft sky fill.
  * Colour: 'Standard' view transform, straight alpha, RGBA 8-bit PNG.

Requires Blender 4.2 or later (Cycles). No add-ons.
"""

import json
import math
import os
from datetime import date

import bpy
from mathutils import Vector

TILE_PX = 128.0  # diamond width of one tile at 1x
PPU = TILE_PX / math.sqrt(2.0)  # screen px per unit along the screen axes at 1x
CAM_ROT = (math.radians(60.0), 0.0, math.radians(45.0))
SUN_TRAVEL = Vector((1.0, 0.5, -1.118)).normalized()  # tile (+1, -0.5) => Blender (+1, +0.5); 45 deg down. Keep in step with SUN_SHADOW_PER_PX in src/game/art/registry.ts
PAD_PX = 12


def screen_axes():
    """Camera right and up vectors in world space for CAM_ROT."""
    from mathutils import Euler

    m = Euler(CAM_ROT, "XYZ").to_matrix()
    return m @ Vector((1, 0, 0)), m @ Vector((0, 1, 0)), m @ Vector((0, 0, -1))


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    world = bpy.data.worlds.new("RealmSky")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.62, 0.68, 0.78, 1.0)
    bg.inputs["Strength"].default_value = 0.55
    scene.world = world
    return scene


def add_sun(energy=3.2):
    data = bpy.data.lights.new("RealmSun", type="SUN")
    data.energy = energy
    data.angle = math.radians(2.5)
    sun = bpy.data.objects.new("RealmSun", data)
    sun.rotation_euler = SUN_TRAVEL.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(sun)
    return sun


def import_model(path):
    """Imports .glb/.gltf, .obj, .fbx or every object of a .blend; returns the new mesh objects."""
    before = set(bpy.data.objects)
    ext = os.path.splitext(path)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext == ".blend":
        with bpy.data.libraries.load(path, link=False) as (src, dst):
            dst.objects = list(src.objects)
            dst.collections = list(src.collections)
        for obj in dst.objects:
            if obj is not None and obj.name not in bpy.context.scene.collection.all_objects:
                bpy.context.scene.collection.objects.link(obj)
    else:
        raise ValueError(f"Unsupported model format: {ext}")
    return [o for o in bpy.data.objects if o not in before and o.type == "MESH"]


def world_bbox(objects):
    pts = [o.matrix_world @ Vector(c) for o in objects for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def normalise(objects, w, h, fill=0.94):
    """Scales the model uniformly to fit a w x h footprint (centred) and stands it on the ground."""
    lo, hi = world_bbox(objects)
    size = hi - lo
    s = fill * min(w / max(size.x, 1e-6), h / max(size.y, 1e-6))
    root = bpy.data.objects.new("RealmRoot", None)
    bpy.context.scene.collection.objects.link(root)
    for o in objects:
        if o.parent is None:
            o.parent = root
    root.scale = (s, s, s)
    bpy.context.view_layer.update()
    lo, hi = world_bbox(objects)
    centre = (lo + hi) / 2
    root.location += Vector((w / 2 - centre.x, -h / 2 - centre.y, -lo.z))
    bpy.context.view_layer.update()
    return root


def frame_camera(objects, res, extra_shadow=1.6, bounds=None):
    """Places an orthographic camera so the objects (and the shadow reach) fit; returns (camera, anchor_x, anchor_y)."""
    scene = bpy.context.scene
    right, up, forward = screen_axes()
    lo, hi = bounds if bounds is not None else world_bbox(objects)
    corners = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    # The shadow can reach past the model along the sun's ground direction.
    if extra_shadow is not None:
        reach = Vector((SUN_TRAVEL.x, SUN_TRAVEL.y, 0)).normalized() * (hi.z - lo.z + extra_shadow)
        corners += [c + reach for c in corners if c.z == lo.z]
    corners.append(Vector((0, 0, 0)))
    ppu = PPU * res
    xs = [c.dot(right) * ppu for c in corners]
    ys = [-c.dot(up) * ppu for c in corners]
    pad = PAD_PX * res
    x0, x1 = min(xs) - pad, max(xs) + pad
    y0, y1 = min(ys) - pad, max(ys) + pad
    width = int(math.ceil(x1 - x0))
    height = int(math.ceil(y1 - y0))
    cx = (x0 + x1) / 2
    cy = (y0 + y1) / 2
    centre = right * (cx / ppu) - up * (cy / ppu)
    cam_data = bpy.data.cameras.new("RealmCam")
    cam_data.type = "ORTHO"
    cam_data.sensor_fit = "HORIZONTAL"
    cam_data.ortho_scale = width / ppu
    cam_data.clip_start = 0.01
    cam_data.clip_end = 1000
    cam = bpy.data.objects.new("RealmCam", cam_data)
    cam.rotation_euler = CAM_ROT
    cam.location = centre - forward * 100.0
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.pixel_aspect_x = 1
    scene.render.pixel_aspect_y = 1
    # The world origin (footprint north corner) in image pixels.
    anchor_x = width / 2 - cx
    anchor_y = height / 2 - cy
    return cam, round(anchor_x, 2), round(anchor_y, 2), width, height


def add_shadow_catcher(w, h, margin=4.0):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(w / 2, -h / 2, 0))
    plane = bpy.context.active_object
    plane.name = "RealmShadowCatcher"
    plane.scale = (w + margin * 2, h + margin * 2, 1)
    plane.is_shadow_catcher = True
    return plane


def render_pair(objects, plane, out_base):
    """Beauty pass (model only) and shadow pass (shadow only, model invisible to the camera)."""
    scene = bpy.context.scene
    plane.hide_render = True
    for o in objects:
        o.visible_camera = True
    scene.render.filepath = out_base + ".png"
    bpy.ops.render.render(write_still=True)
    plane.hide_render = False
    for o in objects:
        o.visible_camera = False
    scene.render.filepath = out_base + ".shadow.png"
    bpy.ops.render.render(write_still=True)
    for o in objects:
        o.visible_camera = True
    # Shadow catchers write the shadow into alpha over transparent black: make it pure black.
    import numpy as np

    img = bpy.data.images.load(out_base + ".shadow.png")
    px = np.empty(len(img.pixels), dtype=np.float32)
    img.pixels.foreach_get(px)
    px.reshape(-1, 4)[:, :3] = 0.0
    img.pixels.foreach_set(px)
    img.filepath_raw = out_base + ".shadow.png"
    img.file_format = "PNG"
    img.save()


def write_manifest(out_dir, entry):
    """Adds or replaces one sprite entry in out_dir/manifest.json."""
    path = os.path.join(out_dir, "manifest.json")
    manifest = {"version": 1, "generator": "tools/blender/render_asset.py", "sprites": []}
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            manifest = json.load(f)
    key = lambda s: (s["building"], s["variant"], s["tier"], s["stage"], s["look"])  # noqa: E731
    manifest["sprites"] = [s for s in manifest["sprites"] if key(s) != key(entry)] + [entry]
    manifest["sprites"].sort(key=key)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")


def sprite_entry(building, variant, tier, stage, look, w, h, res, file_base, size, anchor, provenance, shadow_alpha=0.32):
    width, height = size
    return {
        "id": f"building.{building}",
        "building": building,
        "variant": variant,
        "tier": tier,
        "stage": stage,
        "look": look,
        "file": file_base + ".png",
        "width": width,
        "height": height,
        "anchor": {"x": anchor[0], "y": anchor[1]},
        "scale": round(1.0 / res, 6),
        "footprint": {"w": w, "h": h},
        "shadow": {
            "file": file_base + ".shadow.png",
            "width": width,
            "height": height,
            "anchor": {"x": anchor[0], "y": anchor[1]},
            "alpha": shadow_alpha,
        },
        "provenance": {
            "source": provenance.get("source", ""),
            "author": provenance.get("author", ""),
            "licence": provenance.get("licence", ""),
            "tool": f"Blender {bpy.app.version_string} / tools/blender/render_asset.py",
            "created": date.today().isoformat(),
        },
    }


def render_objects(objects, building, w, h, out_dir, variant=0, tier=0, stage="complete", look="green", res=2, provenance=None):
    """Frames, renders (beauty + shadow) and records one sprite of the given objects."""
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    cam, ax, ay, width, height = frame_camera(objects, res)
    plane = add_shadow_catcher(w, h)
    base = f"{building}_v{variant}_t{tier}_{stage}_{look}"
    render_pair(objects, plane, os.path.join(out_dir, base))
    bpy.data.objects.remove(plane, do_unlink=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    write_manifest(out_dir, sprite_entry(building, variant, tier, stage, look, w, h, res, base, (width, height), (ax, ay), provenance or {}))
    print(f"[realm] rendered {base} {width}x{height} anchor=({ax}, {ay})")
