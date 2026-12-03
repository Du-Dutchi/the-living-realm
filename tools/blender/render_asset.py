"""
Render a model into game sprites (graphics Phase 05).

    blender -b -P tools/blender/render_asset.py -- \
        --model path/to/cottage.glb --building house --footprint 2x2 \
        --variant 0 --tier 0 --look green --res 2 \
        --out public/assets/sprites \
        --author "Your Name" --licence "CC0-1.0" --source "Modelled for The Living Realm"

Stages: if the model has collections named stage_frame, stage_walls,
stage_roof and stage_complete, each is rendered alone as that construction
stage; otherwise the whole model is rendered as --stage (default complete).

Options:
    --no-normalise   the model is already authored at 1 unit = 1 tile with
                     its footprint on X [0, w], Y [-h, 0] (recommended)
    --directions N   also render N rotations (units, carts): files get _dK
    --frames A:B     render animation frames A..B: files get _fNN

Then validate:  node tools/assets/validate-sprites.ts public/assets/sprites/manifest.json
"""

import argparse
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm_pipeline as rp  # noqa: E402

STAGES = ["frame", "walls", "roof", "complete"]


def parse():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--model", required=True)
    ap.add_argument("--building", required=True, help="simulation building type, e.g. house")
    ap.add_argument("--footprint", required=True, help="WxH in tiles, e.g. 2x2")
    ap.add_argument("--variant", type=int, default=0)
    ap.add_argument("--tier", type=int, default=0, choices=[0, 1, 2])
    ap.add_argument("--stage", default="complete", choices=STAGES)
    ap.add_argument("--look", default="green")
    ap.add_argument("--res", type=float, default=2.0)
    ap.add_argument("--out", default="public/assets/sprites")
    ap.add_argument("--no-normalise", action="store_true")
    ap.add_argument("--directions", type=int, default=1)
    ap.add_argument("--frames", default="")
    ap.add_argument("--author", required=True)
    ap.add_argument("--licence", required=True)
    ap.add_argument("--source", required=True)
    return ap.parse_args(argv)


def main():
    a = parse()
    w, h = (int(v) for v in a.footprint.lower().split("x"))
    rp.reset_scene()
    rp.add_sun()
    objects = rp.import_model(os.path.abspath(a.model))
    if not objects:
        raise SystemExit("No mesh objects were imported")
    if not a.no_normalise:
        rp.normalise(objects, w, h)
    provenance = {"source": a.source, "author": a.author, "licence": a.licence}

    stage_sets = {}
    for st in STAGES:
        coll = bpy.data.collections.get(f"stage_{st}")
        if coll is not None:
            stage_sets[st] = [o for o in coll.all_objects if o.type == "MESH"]
    if not stage_sets:
        stage_sets = {a.stage: objects}

    for stage, objs in stage_sets.items():
        for o in objects:
            o.hide_render = o not in objs
        if a.directions > 1:
            # Rotate about the footprint centre; each direction is its own look (e.g. "green_d1").
            pivot = bpy.data.objects.new("RealmPivot", None)
            bpy.context.scene.collection.objects.link(pivot)
            pivot.location = (w / 2, -h / 2, 0)
            for o in objs:
                if o.parent is None or o.parent.name == "RealmRoot":
                    o.parent = pivot
                    o.location.x -= w / 2
                    o.location.y += h / 2
            for d in range(a.directions):
                pivot.rotation_euler = (0, 0, 2 * math.pi * d / a.directions)
                bpy.context.view_layer.update()
                rp.render_objects(objs, a.building, w, h, a.out, a.variant, a.tier, stage, f"{a.look}_d{d}", a.res, provenance)
        elif a.frames:
            start, end = (int(v) for v in a.frames.split(":"))
            for f in range(start, end + 1):
                bpy.context.scene.frame_set(f)
                rp.render_objects(objs, a.building, w, h, a.out, a.variant, a.tier, stage, f"{a.look}_f{f:02d}", a.res, provenance)
        else:
            rp.render_objects(objs, a.building, w, h, a.out, a.variant, a.tier, stage, a.look, a.res, provenance)


if __name__ == "__main__":
    main()
