"""Original modular cottage for the Blender graphics pilot."""

import math
import random

import bpy
from mathutils import Matrix, Vector

from build_test_cottage import box, gable_roof, gable_ends, material

FAMILIES = ("early", "feudal", "castle", "imperial")
STAGES = ("frame", "walls", "roof", "complete")


def materials(family):
    walls = ((.39, .25, .13), (.65, .51, .31), (.33, .27, .20), (.48, .42, .32))
    roofs = ((.44, .30, .105), (.24, .15, .09), (.36, .105, .047), (.12, .175, .20))
    return {
        "straw": material("Straw", roofs[family], .95, .36),
        "roof_dark": material("Weathered roof", tuple(v * .68 for v in roofs[family]), .92, .3),
        "wall": material("Wall finish", walls[family], .91, .29),
        "stone": material("Rough fieldstone", (.265, .235, .195), .95, .29),
        "stone_light": material("Dressed stone", (.42, .37, .29), .88, .26),
        "wood": material("Weathered oak", (.17, .082, .036), .87, .32),
        "boards": material("Sawn boards", (.26, .135, .061), .86, .27),
        "shadow": material("Window recess", (.035, .025, .019), .97),
        "glass": material("Muted leaded glass", (.105, .168, .161), .52),
    }


def beam(name, a, b, thickness, mat, coll):
    # Work in tile axes for the architectural kit.
    start = Vector((a[0], -a[1], a[2]))
    end = Vector((b[0], -b[1], b[2]))
    vector = end - start
    half = thickness / 2
    ob = box(name, -half, -half, half, half, 0, vector.length, mat, coll)
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = vector.to_track_quat('Z', 'Y')
    ob.location = start
    return ob


def masonry(b, x0, x1, y0, y1, base, top, rows):
    for row in range(rows):
        low = base + (top - base) * row / rows
        high = base + (top - base) * (row + 1) / rows - .010
        for axis, start, end, faces in ((0, x0, x1, (y0, y1)), (1, y0, y1, (x0, x1))):
            span = end - start
            count = math.ceil(span / .22)
            edges = [start] + [start + span * (j + (row % 2) * .38) / count for j in range(1, count)] + [end]
            for col, (a, c) in enumerate(zip(edges, edges[1:])):
                for face in faces:
                    mat = "stone_light" if (row * 11 + col * 5) % 7 < 3 else "stone"
                    if axis == 0:
                        b("Masonry course", a + .005, face - .015, c - .005, face + .015, low, high, mat)
                    else:
                        b("Masonry course", face - .014, a + .005, face + .014, c - .005, low, high, mat)


def build_house(family, stage, coll, mats):
    b = lambda name, x0, y0, x1, y1, z0, z1, mat: box(name, x0, y0, x1, y1, z0, z1, mats[mat], coll)
    x0, x1, y0, y1 = .24, 1.77, .31, 1.64
    z0 = (.065, .105, .13, .15)[family]
    wall = (.49, .62, .86, .97)[family]
    rise = (.54, .44, .52, .38)[family]
    ymid = (y0 + y1) / 2
    ridge = wall + rise
    w = .052 if family < 2 else .038
    door = 1.42
    b("Foundation", x0 - .04, y0 - .04, x1 + .04, y1 + .06, 0, z0, "stone")
    masonry(b, x0 - .04, x1 + .04, y0 - .04, y1 + .055, .004, z0, 1 if family == 0 else 2)
    for x in (x0, (x0 + x1) / 2, x1):
        for y in (y0, y1):
            b("Mortised post", x - w, y - w, x + w, y + w, z0, wall, "wood")
    for y in (y0, y1):
        b("Oak sill", x0, y - w, x1, y + w, z0, z0 + w, "wood")
        b("Roof plate", x0, y - w, x1, y + w, wall - w, wall, "wood")
    for x in (x0, x1):
        b("Cross tie", x - w, y0, x + w, y1, wall - w, wall, "wood")
    if stage == "frame":
        for y in (y0 + .025, y1 - .025):
            beam("Temporary brace", (x0 + .15, y, z0), (x0 + .64, y, wall - .06), .04, mats["boards"], coll)
        for i in range(4):
            b("Stacked timber", .30, 1.84 - i * .045, .91, 1.87 - i * .045, .015, .045, "boards")
        return {}

    inset = .019 if family < 2 else -.006
    b("Wall core", x0 + inset, y0 + inset, x1 - inset, y1 - inset, z0, wall, "wall")
    gable_ends("Gable infill", x0, y0, x1, y1, wall, rise, mats["wall"], coll)
    if family >= 2:
        masonry(b, x0, x1, y0, y1, z0, wall, 5 if family == 2 else 7)
    if family < 2:
        for y in (y0 - .035, y1 + .035):
            for xa, xb in ((x0 + .06, x0 + .52), (x0 + .70, x0 + 1.00)):
                beam("Diagonal oak brace", (xa, y, z0 + .06), (xb, y, wall - .045), .04, mats["wood"], coll)
        for x in (x0 - .026, x1 + .026):
            beam("Gable brace", (x, y0 + .06, wall + .035), (x, ymid, ridge - .035), .035, mats["wood"], coll)
            beam("Gable brace", (x, y1 - .06, wall + .035), (x, ymid, ridge - .035), .035, mats["wood"], coll)

    top = z0 + .32
    b("Door recess", door - .123, y1 + .015, door + .123, y1 + .044, z0, top, "shadow")
    for j in range(5):
        xx = door - .106 + j * .044
        b("Door plank", xx, y1 + .042, xx + .040, y1 + .058, z0 + .014, top - .014, "boards")
    surround = "wood" if family < 2 else "stone_light"
    for xx in (door - .14, door + .112):
        b("Door jamb", xx, y1 + .028, xx + .031, y1 + .077, z0, top + .035, surround)
    b("Door lintel", door - .14, y1 + .025, door + .143, y1 + .079, top, top + .051, surround)
    b("Step", door - .159, y1 + .05, door + .16, y1 + .22, .0, z0 * .7, "stone_light")
    b("Latch", door + .060, y1 + .058, door + .081, y1 + .073, z0 + .12, z0 + .14, "shadow")

    windows = []
    for yy in (y0 - .027, y1 + .027):
        heights = [(.63, z0 + .24)]
        if family >= 2:
            heights.extend(((.66, wall - .19), (1.39, wall - .19)))
        for xx, zz in heights:
            hw, ht = (.105, .105) if family else (.081, .071)
            b("Window casing", xx - hw - .023, yy - .018, xx + hw + .023, yy + .018, zz - ht - .024, zz + ht + .022, surround)
            outward = .017 if yy > ymid else -.019
            b("Lead glass", xx - hw, yy + outward - .005, xx + hw, yy + outward + .005, zz - ht, zz + ht, "glass")
            b("Window mullion", xx - .011, yy + outward - .008, xx + .011, yy + outward + .008, zz - ht, zz + ht, surround)
            b("Window sill", xx - hw - .039, yy - .037, xx + hw + .039, yy + .037, zz - ht - .042, zz - ht - .012, surround)
            windows.append((xx, yy + outward, zz))

    over = (.15, .11, .105, .082)[family]
    if stage == "walls":
        for i in range(8):
            x = x0 + (x1 - x0) * i / 7
            for y in (y0 - over, y1 + over):
                beam("Open rafter", (x, y, wall), (x, ymid, ridge), .031, mats["wood"], coll)
        return {"windows": windows}

    roof_end = .63 if stage == "roof" else 1
    gable_roof("Roof underlay", x0, y0, x1, y1, wall, rise, over, mats["roof_dark"], coll, upto=roof_end)
    rng = random.Random(109 + family)
    courses = 9 if family == 0 else 10
    for side, edge in ((-1, y0 - over), (1, y1 + over)):
        for row in range(math.ceil(courses * roof_end)):
            t0 = row / courses
            t1 = min(roof_end, (row + .88) / courses)
            if t1 <= t0:
                continue
            for col in range(21 if family == 0 else 14):
                count = 21 if family == 0 else 14
                length = (x1 - x0 + over * 2) / count
                xx = x0 - over + (col + (row % 2) * .32) * length
                a = (xx, edge + (ymid - edge) * t0, wall + rise * t0 + .052 + rng.random() * .014)
                end = (xx, edge + (ymid - edge) * t1, wall + rise * t1 + .052)
                beam("Thatch bundle" if family == 0 else "Roof tile", a, end, length * (.97 if family == 0 else .87), mats["straw" if rng.randrange(7) else "roof_dark"], coll)
        for x in (x0 - over, x1 + over):
            beam("Bargeboard", (x, edge, wall + .026), (x, edge + (ymid - edge) * roof_end, wall + rise * roof_end + .066), .038, mats["boards" if family < 2 else "stone_light"], coll)
    chimney = []
    if stage == "complete":
        beam("Ridge cap", (x0 - over - .025, ymid, ridge + .067), (x1 + over + .027, ymid, ridge + .067), .079, mats["straw"], coll)
        cx, cy = .43, .74
        stem = ridge + (.12 if family < 2 else .22)
        for row in range(5):
            low = wall + rise * .50 + row * (stem - wall - rise * .50) / 5
            high = wall + rise * .50 + (row + .91) * (stem - wall - rise * .50) / 5
            b("Chimney block", cx - .089, cy - .098, cx + .089, cy + .098, low, high, "stone_light" if row % 3 == 1 else "stone")
        b("Chimney cap", cx - .12, cy - .12, cx + .12, cy + .12, stem - .023, stem + .025, "stone_light")
        b("Flue", cx - .052, cy - .059, cx + .052, cy + .059, stem + .025, stem + .031, "shadow")
        chimney.append((cx, cy, stem + .03))
    return {"windows": windows, "chimneys": chimney}


def orient(objects, quarter_turn):
    origin = Vector((1.0, -1.0, 0))
    move = Matrix.Translation(origin) @ Matrix.Rotation(-quarter_turn * math.pi / 2, 4, 'Z') @ Matrix.Translation(-origin)
    for ob in objects:
        ob.matrix_world = move @ ob.matrix_world
    bpy.context.view_layer.update()
    return move
