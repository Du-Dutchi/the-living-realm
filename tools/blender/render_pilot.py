"""Render the original Blender pilot. The atlas tool consumes the job's metadata."""

import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import convex_hull_2d

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm_pipeline as rp


def settings(samples, engine):
    scene = rp.reset_scene()
    scene.cycles.samples = samples
    scene.cycles.adaptive_threshold = 0.12
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 5
    rp.add_sun(2.45)
    if engine == 'workbench':
        scene.render.engine = 'BLENDER_WORKBENCH'
        scene.display.render_aa = '8'
        view = scene.display.shading
        view.color_type = 'MATERIAL'
        view.light = 'STUDIO'
        view.show_cavity = True
        view.cavity_type = 'BOTH'
        view.curvature_ridge_factor = 1.16
        view.curvature_valley_factor = 0.92
        view.show_shadows = True
    return scene


def point_on_screen(point, matrix):
    world = matrix @ Vector((point[0], -point[1], point[2]))
    right, up, _ = rp.screen_axes()
    return {"x": round(world.dot(right) * rp.PPU, 3), "y": round(-world.dot(up) * rp.PPU, 3)}


def frame_info(ax, ay, scale):
    return {"anchor": {"x": ax, "y": ay}, "scale": 1 / scale}


def shadow_outline(objects, ax, ay, scale):
    right, up, _ = rp.screen_axes()
    ppu = rp.PPU * scale
    points = []
    for ob in objects:
        for corner in ob.bound_box:
            q = ob.matrix_world @ Vector(corner)
            q -= rp.SUN_TRAVEL * (q.z / rp.SUN_TRAVEL.z)
            points.append(Vector((ax + q.dot(right) * ppu, ay - q.dot(up) * ppu)))
    return [list(points[i]) for i in convex_hull_2d(points)]


def houses(args):
    from pilot_house import FAMILIES, STAGES, build_house, materials, orient

    output = []
    for family_index, family in enumerate(FAMILIES):
        for stage in STAGES:
            scene = settings(args.samples, args.engine)
            coll = bpy.data.collections.new(f"{family}_{stage}")
            scene.collection.children.link(coll)
            points = build_house(family_index, stage, coll, materials(family_index))
            bpy.context.view_layer.update()
            if stage == "complete" and args.source:
                bpy.ops.wm.save_as_mainfile(filepath=os.path.join(args.out, f"{family}.blend"))
            objects = list(coll.objects)
            for rotation in range(4):
                if rotation:
                    orient(objects, 1)
                origin = Vector((1, -1, 0))
                transform = Matrix.Translation(origin) @ Matrix.Rotation(-rotation * math.pi / 2, 4, 'Z') @ Matrix.Translation(-origin)
                cam, ax, ay, _, _ = rp.frame_camera(objects, args.res, extra_shadow=.28)
                name = f"house-{family}-{stage}-r{rotation}"
                scene.render.filepath = os.path.join(args.out, f"{name}.png")
                bpy.ops.render.render(write_still=True)
                shadow = shadow_outline(objects, ax, ay, args.res)
                bpy.data.objects.remove(cam, do_unlink=True)
                output.append({
                    "id": name, "kind": "house", "family": family, "stage": stage, "rotation": rotation,
                    "file": f"{name}.png", **frame_info(ax, ay, args.res),
                    "shadowOutline": shadow,
                    "lights": {k: [point_on_screen(point, transform) for point in points.get(k, [])] for k in ("windows", "chimneys")},
                })
                print(f"[pilot] {name}", flush=True)
    return output


def people(args):
    from pilot_woodcutter import CLIPS, Woodcutter

    scene = settings(args.samples, args.engine)
    actor = Woodcutter(scene.collection)
    if args.source:
        actor.actions()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(args.out, "woodcutter.blend"))
        actor.rig.animation_data_clear()
    # Every direction and action uses the same ground anchor and framing envelope.
    _, ax, ay, _, _ = rp.frame_camera([], args.res, None, bounds=(Vector((-.33, -.33, -.06)), Vector((.33, .33, .60))))
    output = []
    for pose, count in CLIPS.items():
        for direction in range(8):
            actor.face(direction)
            for frame in range(count):
                actor.pose(pose, frame / count)
                name = f"woodcutter-{pose}-d{direction}-f{frame:02d}"
                scene.render.filepath = os.path.join(args.out, f"{name}.png")
                bpy.ops.render.render(write_still=True)
                output.append({"id": name, "kind": "woodcutter", "pose": pose, "direction": direction, "index": frame,
                               "file": f"{name}.png", **frame_info(ax, ay, args.res)})
            print(f"[pilot] woodcutter {pose} direction {direction}", flush=True)
    return output


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("part", choices=("houses", "people"))
    parser.add_argument("--out", required=True)
    parser.add_argument("--samples", default=14, type=int)
    parser.add_argument("--engine", choices=('workbench', 'cycles'), default='workbench')
    parser.add_argument("--res", default=2.0, type=float)
    parser.add_argument("--source", action="store_true", help="Retain editable Blender models with the raw exports")
    args = parser.parse_args(argv)
    args.out = os.path.abspath(args.out)
    os.makedirs(args.out, exist_ok=True)
    entries = houses(args) if args.part == "houses" else people(args)
    with open(os.path.join(args.out, "frames.json"), "w", encoding="utf-8") as file:
        json.dump({"generator": f"Blender {bpy.app.version_string} {args.engine}", "frames": entries}, file, indent=2)


if __name__ == "__main__":
    main()
