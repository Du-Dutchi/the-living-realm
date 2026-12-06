"""
Builds an ORIGINAL test cottage from primitives in Blender and renders all
four construction stages through the pipeline (graphics Phase 05). This is
the acceptance test for the pipeline: no external model is needed, so its
provenance is entirely this script.

    blender -b -P tools/blender/build_test_cottage.py -- --out public/assets/sprites/blender-test

Then validate and view it in the game:

    node tools/assets/validate-sprites.ts public/assets/sprites/blender-test/manifest.json
    npm run dev   →   http://localhost:5173/?renderer=iso&sprites=blender-test

Geometry is authored at 1 unit = 1 tile on the 2 x 2 cottage footprint
(X 0..2, Y -2..0), so it is not normalised.
"""

import argparse
import os
import sys

import bpy
import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import realm_pipeline as rp  # noqa: E402

UNIT_PX = 78.38  # 1 unit of height in world px at 1x (see README)


def h(px):
    """World-pixel heights used by the procedural art, in Blender units."""
    return px / UNIT_PX


def material(name, colour, rough=0.85, noise=0.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*colour, 1.0)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*colour, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    if noise > 0:
        tex = nt.nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = 40.0
        tex.inputs["Detail"].default_value = 8.0
        mix = nt.nodes.new("ShaderNodeMixRGB")
        mix.blend_type = "MULTIPLY"
        mix.inputs["Fac"].default_value = noise
        mix.inputs["Color1"].default_value = (*colour, 1.0)
        nt.links.new(tex.outputs["Color"], mix.inputs["Color2"])
        nt.links.new(mix.outputs["Color"], bsdf.inputs["Base Color"])
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.4
        nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def box(name, x0, y0, x1, y1, z0, z1, mat, coll):
    """An axis-aligned box in TILE coordinates (tile y runs along -Y)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = x0 + (v.co.x + 0.5) * (x1 - x0)
        v.co.y = -(y0 + (v.co.y + 0.5) * (y1 - y0))
        v.co.z = z0 + (v.co.z + 0.5) * (z1 - z0)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(mat)
    coll.objects.link(ob)
    return ob


def gable_roof(name, x0, y0, x1, y1, z0, rise, over, mat, coll, upto=1.0):
    """A roof with its ridge along tile x, from the eaves (z0) up by `rise`; `upto` < 1 covers only the lower part."""
    ym = (y0 + y1) / 2
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    t = 0.04
    for side in (-1, 1):
        ye = (y0 - over) if side < 0 else (y1 + over)
        yr = ym + (ye - ym) * (1 - upto)
        zr = z0 + rise * upto
        quad = [(x0 - over, ye, z0), (x1 + over, ye, z0), (x1 + over, yr, zr), (x0 - over, yr, zr)]
        verts = [bm.verts.new((x, -y, z)) for (x, y, z) in quad] + [bm.verts.new((x, -y, z + t)) for (x, y, z) in quad]
        bm.faces.new(verts[0:4])
        bm.faces.new(list(reversed(verts[4:8])))
        for k in range(4):
            bm.faces.new([verts[k], verts[(k + 1) % 4], verts[4 + (k + 1) % 4], verts[4 + k]])
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(mat)
    coll.objects.link(ob)
    return ob


def gable_ends(name, x0, y0, x1, y1, z0, rise, mat, coll):
    ym = (y0 + y1) / 2
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for x in (x0, x1):
        a = bm.verts.new((x, -y0, z0))
        b = bm.verts.new((x, -y1, z0))
        c = bm.verts.new((x, -ym, z0 + rise))
        bm.faces.new([a, b, c])
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(mat)
    coll.objects.link(ob)
    return ob


def build(stage, coll, mats):
    x0, y0, x1, y1 = 0.25, 0.4, 1.7, 1.4
    plinth, wall, roof = h(4), h(30), h(36)
    box("plinth", x0, y0, x1, y1, 0, plinth, mats["stone"], coll)
    beam = 0.035
    # Corner and intermediate posts, sill and top plates: the frame.
    xs = [x0 + (x1 - x0) * k / 4 for k in range(5)]
    ys = [y0 + (y1 - y0) * k / 3 for k in range(4)]
    for x in xs:
        for y in (y0, y1):
            box("post", x - beam, y - beam, x + beam, y + beam, plinth, wall, mats["timber"], coll)
    for y in ys:
        for x in (x0, x1):
            box("post", x - beam, y - beam, x + beam, y + beam, plinth, wall, mats["timber"], coll)
    for y in (y0, y1):
        box("plate", x0 - beam, y - beam, x1 + beam, y + beam, wall - beam * 2, wall, mats["timber"], coll)
    for x in (x0, x1):
        box("plate", x - beam, y0 - beam, x + beam, y1 + beam, wall - beam * 2, wall, mats["timber"], coll)
    if stage == "frame":
        return
    box("walls", x0 + 0.01, y0 + 0.01, x1 - 0.01, y1 - 0.01, plinth, wall - 0.005, mats["daub"], coll)
    gable_ends("gables", x0 + 0.01, y0 + 0.01, x1 - 0.01, y1 - 0.01, wall, roof, mats["daub"], coll)
    box("door", x0 + 0.45, y1 - 0.005, x0 + 0.62, y1 + 0.02, plinth, plinth + h(18), mats["door"], coll)
    if stage == "walls":
        for k in range(7):
            x = x0 + (x1 - x0) * k / 6
            gable_roof("rafters", x - 0.015, y0, x + 0.015, y1, wall, roof, 0.0, mats["timber"], coll)
        return
    gable_roof("roof", x0, y0, x1, y1, wall, roof, 0.13, mats["thatch"], coll, upto=0.55 if stage == "roof" else 1.0)
    if stage == "complete":
        cx, cy = x0 + (x1 - x0) * 0.78, (y0 + y1) / 2 - 0.08
        box("chimney", cx - 0.09, cy - 0.09, cx + 0.09, cy + 0.09, wall + roof * 0.4, wall + roof * 0.85 + h(10), mats["stone"], coll)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="public/assets/sprites/blender-test")
    ap.add_argument("--res", type=float, default=2.0)
    a = ap.parse_args(argv)
    for stage in ("frame", "walls", "roof", "complete"):
        rp.reset_scene()
        rp.add_sun()
        mats = {
            "stone": material("stone", (0.50, 0.48, 0.44), noise=0.5),
            "timber": material("timber", (0.20, 0.12, 0.07), noise=0.3),
            "daub": material("daub", (0.80, 0.72, 0.56), noise=0.25),
            "thatch": material("thatch", (0.66, 0.50, 0.24), rough=0.95, noise=0.7),
            "door": material("door", (0.30, 0.19, 0.10), noise=0.3),
        }
        coll = bpy.data.collections.new(f"stage_{stage}")
        bpy.context.scene.collection.children.link(coll)
        build(stage, coll, mats)
        objects = [o for o in coll.all_objects if o.type == "MESH"]
        rp.render_objects(
            objects,
            "house",
            2,
            2,
            a.out,
            variant=0,
            tier=0,
            stage=stage,
            look="green",
            res=a.res,
            provenance={
                "source": "tools/blender/build_test_cottage.py (built from primitives)",
                "author": "The Living Realm project",
                "licence": "Original, project-owned",
            },
        )


if __name__ == "__main__":
    main()
