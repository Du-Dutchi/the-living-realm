"""Original articulated woodcutter. The reusable posing rig works in tile units."""

import math

import bpy
from mathutils import Matrix, Vector

from build_test_cottage import material

CLIPS = {"idle": 4, "walk": 8, "chop": 10, "carry": 8}
TAU = 2 * math.pi


class Woodcutter:
    def __init__(self, coll):
        self.coll = coll
        arms = bpy.data.armatures.new("Woodcutter armature")
        self.rig = bpy.data.objects.new("Woodcutter", arms)
        coll.objects.link(self.rig)
        bpy.context.view_layer.objects.active = self.rig
        self.rig.select_set(True)
        rest = self.joints("idle", 0)
        bpy.ops.object.mode_set(mode="EDIT")
        for name, (a, b) in rest.items():
            bone = arms.edit_bones.new(name)
            bone.head, bone.tail = a, b
        bpy.ops.object.mode_set(mode="OBJECT")
        for bone in self.rig.pose.bones:
            bone.rotation_mode = 'QUATERNION'
        self.rest = rest
        self.mats = {
            "wool": material("Moss-dyed wool", (.095, .165, .087), .9, .23),
            "hem": material("Undyed wool trim", (.32, .29, .172), .93, .2),
            "linen": material("Unbleached linen", (.54, .43, .272), .89, .23),
            "trousers": material("Walnut wool", (.138, .086, .052), .93, .22),
            "leather": material("Russet leather", (.115, .057, .031), .86, .20),
            "belt": material("Dark saddle leather", (.061, .035, .022), .82, .16),
            "brass": material("Worked brass", (.43, .255, .077), .46),
            "skin": material("Warm skin", (.48, .243, .139), .82, .09),
            "hair": material("Dark brown hair", (.073, .039, .025), .89, .19),
            "eye": material("Eye shade", (.025, .015, .012), .8),
            "oak": material("Oiled handle", (.28, .132, .058), .78, .27),
            "iron": material("Forged iron", (.22, .258, .27), .51, .06),
            "edge": material("Honed edge", (.49, .55, .56), .38),
            "bark": material("Split oak bark", (.18, .097, .047), .9, .26),
            "cut": material("Split oak grain", (.51, .33, .16), .85, .2),
        }
        self.tools = {"axe": [], "load": []}
        self.model()

    def mesh(self, label, bone, vertices, faces, surface, smooth=False):
        world = self.rig.data.bones[bone].matrix_local
        mesh = bpy.data.meshes.new(label)
        mesh.from_pydata([world @ Vector(pos) for pos in vertices], [], faces)
        mesh.update()
        ob = bpy.data.objects.new(label, mesh)
        self.coll.objects.link(ob)
        ob.parent = self.rig
        ob.data.materials.append(self.mats[surface])
        for face in mesh.polygons:
            face.use_smooth = smooth and len(face.vertices) == 4
        group = ob.vertex_groups.new(name=bone)
        group.add(list(range(len(vertices))), 1, 'REPLACE')
        ob.modifiers.new("Wardrobe rig", "ARMATURE").object = self.rig
        if bone in self.tools:
            self.tools[bone].append(ob)
        return ob

    def loft(self, label, bone, rings, surface, n=12):
        # Bone-local Y follows the length. X and Z control the cross section.
        verts = [(x + math.cos(k * TAU / n) * rx, y, z + math.sin(k * TAU / n) * rz)
                 for y, x, z, rx, rz in rings for k in range(n)]
        faces = [tuple(range(n))]
        for row in range(len(rings) - 1):
            for j in range(n):
                a, b = row * n + j, row * n + (j + 1) % n
                faces.append((a, a + n, b + n, b))
        faces.append(tuple(reversed(range(len(verts) - n, len(verts)))))
        return self.mesh(label, bone, verts, faces, surface, True)

    def capsule(self, label, bone, radii, surface):
        length = self.rig.data.bones[bone].length
        self.loft(label, bone, [(length * t, 0, 0, x, z) for t, x, z in radii], surface)

    def bead(self, label, bone, centre, radii, surface):
        x, y, z = centre
        rx, ry, rz = radii
        rings = [(y + ry * math.sin(t), x, z, max(.0006, rx * math.cos(t)), max(.0006, rz * math.cos(t)))
                 for t in (-1.56, -.92, -.48, 0, .48, .92, 1.56)]
        self.loft(label, bone, rings, surface, 10)

    def model(self):
        self.capsule("Belted wool coat", "torso", [(-.76, .051, .037), (-.36, .052, .033), (0, .047, .032), (.42, .048, .032), (.88, .058, .031), (1.04, .048, .027)], "wool")
        self.capsule("Woven hem", "torso", [(-.77, .052, .038), (-.68, .052, .038)], "hem")
        self.capsule("Leather belt", "torso", [(-.05, .049, .034), (.08, .048, .034)], "belt")
        self.bead("Belt clasp", "torso", (.008, .001, -.034), (.009, .007, .0035), "brass")
        self.bead("Belt pouch", "torso", (-.042, -.012, -.025), (.014, .020, .012), "leather")
        self.capsule("Linen collar", "torso", [(.93, .022, .026), (1.07, .018, .022)], "linen")
        self.capsule("Head", "head", [(-.22, .013, .014), (-.02, .020, .020), (.29, .024, .023), (.62, .025, .021), (.90, .019, .019), (1.05, .008, .01)], "skin")
        self.loft("Hair", "head", [(.014, 0, .012, .022, .012), (.035, 0, .014, .026, .013), (.044, 0, .01, .025, .017), (.051, 0, .005, .020, .018), (.057, 0, .003, .009, .01)], "hair")
        self.bead("Nose", "head", (0, .024, -.0215), (.0043, .007, .005), "skin")
        self.bead("Short beard", "head", (0, .0045, -.014), (.017, .009, .008), "hair")
        for side in (-1, 1):
            self.bead("Ear", "head", (side * .023, .019, .001), (.004, .007, .0043), "skin")
            self.bead("Eye", "head", (side * .010, .029, -.020), (.0033, .0016, .0025), "eye")
            key = 'L' if side < 0 else 'R'
            upper, lower = f"upper{key}", f"lower{key}"
            self.capsule("Wool sleeve", upper, [(-.19, .019, .020), (.09, .024, .022), (.46, .019, .018), (.92, .015, .016), (1.10, .014, .014)], "wool")
            self.capsule("Rolled linen sleeve", lower, [(-.15, .015, .015), (.24, .017, .017), (.68, .014, .014), (.81, .013, .013)], "linen")
            self.capsule("Wrist and fingers", lower, [(.69, .010, .010), (.91, .010, .010), (1.03, .012, .011), (1.20, .009, .007), (1.30, .005, .005)], "skin")
            self.capsule("Breeches", f"thigh{key}", [(-.06, .024, .023), (.27, .027, .023), (.90, .018, .018), (1.15, .017, .016)], "trousers")
            self.capsule("Wrapped hose", f"shin{key}", [(-.12, .018, .018), (.27, .017, .017), (.84, .012, .012), (1.06, .012, .012)], "linen")
            self.capsule("Leather boot", f"foot{key}", [(-.32, .013, .010), (0, .016, .014), (.55, .017, .010), (1.02, .014, .008), (1.15, .007, .006)], "leather")

        self.capsule("Ash axe handle", "axe", [(-.23, .004, .004), (0, .0047, .0047), (.78, .0047, .0047), (1.06, .0055, .0055)], "oak")
        blade = [(-.012, .132), (.015, .137), (.043, .151), (.040, .185), (.012, .179), (-.012, .171)]
        for label, points, mat, thick in (("Bearded axe head", blade, "iron", .004), ("Sharpened edge", [(.039, .151), (.046, .151), (.044, .185), (.037, .185)], "edge", .0027)):
            n = len(points)
            faces = [tuple(range(n)), tuple(reversed(range(n, n * 2)))] + [(j, (j + 1) % n, (j + 1) % n + n, j + n) for j in range(n)]
            self.mesh(label, "axe", [(x, y, z) for z in (-thick, thick) for x, y in points], faces, mat)
        for n, (x, z) in enumerate(((-.012, -.015), (.012, -.010), (0, .012))):
            length = .13 + n * .008
            self.loft("Split logs", "load", [(-.025, x, z, .012, .014), (length, x, z, .013, .014)], "bark", 6)
            for end in (-.0253, length + .0003):
                self.loft("End grain", "load", [(end, x, z, .010, .012), (end + .0003, x, z, .010, .012)], "cut", 6)
        self.loft("Bundle binding", "load", [(.040, 0, -.001, .029, .03), (.047, 0, -.001, .029, .03)], "belt")

    def joints(self, pose, phase):
        moving = pose in ("walk", "carry")
        step = math.sin(phase * TAU) if moving else 0
        passing = math.cos(phase * TAU) if moving else 0
        # Lift, load, impact, follow-through and return.
        swing = (.05 + .95 * math.sin(min(1, phase / .62) * math.pi)) if pose == 'chop' else 0
        force = math.exp(-((phase - .53) / .16) ** 2) if pose == 'chop' else 0
        bob = .007 * abs(passing) if moving else .002 * math.sin(phase * TAU)
        pelvis = (step * .005, .015 * force, .208 + bob - .024 * force)
        chest = (-step * .006, .008 + .044 * force - .012 * swing, .335 + bob - .038 * force)
        head = (chest[0], chest[1] + .011, chest[2] + .043)
        joints = {"torso": (pelvis, chest), "head": ((head[0], head[1], head[2] - .017), (head[0], head[1], head[2] + .034))}
        grip = (0.004, .10 - .040 * swing + .085 * force, .260 + .235 * swing - .170 * force)
        axe_tip = (.045, grip[1] + .16 * force + .051 - .047 * swing, grip[2] + .114 - .19 * force)
        if pose != 'chop':
            grip = (.073, .036 - .047 * step, .206 + bob)
            axe_tip = (.085, grip[1] + .090, grip[2] + .090)
        if pose == 'carry':
            joints["load"] = ((-.066, .078, .269 + bob), (.085, .083, .284 + bob))
        else:
            joints["load"] = ((-.066, .078, .269), (.085, .083, .284))
        joints["axe"] = (grip, axe_tip)

        for side, key in ((-1, 'L'), (1, 'R')):
            front = .069 * step * side + (side * .043 * force if pose == 'chop' else 0)
            lift = max(0, side * passing) * .034 if moving else 0
            ankle = (side * .037, front, .019 + lift)
            knee = (side * .039, front * .46 + .016, .109 + lift * .46 - .011 * force)
            hip = (pelvis[0] + side * .023, pelvis[1], pelvis[2])
            toe = (ankle[0] + side * .004, ankle[1] + .032, ankle[2] - .009)
            shoulder = (chest[0] + side * .054, chest[1] + side * step * .008, chest[2] - .003)
            if pose == 'carry':
                hand = (side * .044, .092, .263 + bob + side * .008)
                elbow = (side * .062, .050, .239 + bob)
            elif pose == 'chop':
                hand = (grip[0] + side * .018, grip[1] + (.027 if side < 0 else -.006), grip[2] + (.025 if side < 0 else -.012))
                elbow = (side * (.074 - .012 * force), grip[1] * .48, (shoulder[2] + hand[2]) / 2 + .031 * swing - .031)
            else:
                hand = grip if side > 0 else (side * .064, .020 + .047 * step, .204 + bob)
                elbow = (side * .065, hand[1] * .57, .265 + bob)
            joints[f"thigh{key}"] = (hip, knee)
            joints[f"shin{key}"] = (knee, ankle)
            joints[f"foot{key}"] = (ankle, toe)
            joints[f"upper{key}"] = (shoulder, elbow)
            joints[f"lower{key}"] = (elbow, hand)
        return joints

    def face(self, direction):
        self.rig.rotation_euler.z = math.radians(-135 + direction * 45)

    def pose(self, pose, phase):
        for name, (a, b) in self.joints(pose, phase).items():
            bone = self.rig.pose.bones[name]
            a, b = Vector(a), Vector(b)
            length = self.rig.data.bones[name].length
            axes = (b - a).to_track_quat('Y', 'Z').to_matrix().to_4x4()
            # Match each rest bone's roll, then use the same local axes for every pose.
            if name in ('torso', 'head'):
                right = Vector((1, 0, 0))
                along = (b - a).normalized()
                across = right.cross(along).normalized()
                axes = Matrix((along.cross(across), along, across)).transposed().to_4x4()
            bone.matrix = Matrix.Translation(a) @ axes @ Matrix.Diagonal((1, (b - a).length / length, 1, 1))
        for name, items in self.tools.items():
            for item in items:
                item.hide_render = (pose == 'carry') != (name == 'load')
                item.hide_viewport = item.hide_render
        bpy.context.view_layer.update()

    def actions(self):
        self.face(0)
        for clip, count in CLIPS.items():
            self.rig.animation_data_clear()
            for frame in range(count + 1):
                self.pose(clip, (frame % count) / count)
                for bone in self.rig.pose.bones:
                    for channel in ('location', 'rotation_quaternion', 'scale'):
                        bone.keyframe_insert(data_path=channel, frame=1 + frame * 2, group=bone.name)
            action = self.rig.animation_data.action
            action.name = f"Woodcutter {clip}"
            action.use_fake_user = True
        self.rig.animation_data_clear()
        self.pose('idle', 0)
