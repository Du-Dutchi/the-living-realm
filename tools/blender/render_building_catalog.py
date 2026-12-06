"""Bake all catalog structures against the game's existing dimetric grid."""

import argparse
import json
import math
from pathlib import Path
import re
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import realm_pipeline as rp
from building_catalog import build, CROPS, DEFENSE
from pilot_house import FAMILIES, STAGES
from render_pilot import settings, point_on_screen, frame_info, shadow_outline


def catalog():
    source = (Path(__file__).resolve().parents[2] / 'src/engine/config/buildings.ts').read_text(encoding='utf-8')
    names = dict(re.findall(r"^  (\w+): '([a-z_]+)',", source.split('} as const;', 1)[0], re.M))
    defs = re.findall(
        r'^  \[BuildingType\.(\w+)\]: \{(.*?)^  \},', source, re.M | re.S)
    shapes = {}
    for symbol, body in defs:
        def side(label):
            explicit = re.search(r'\b' + label + r':\s*(\d+)', body)
            if explicit:
                return int(explicit.group(1))
            if '...DEFENCE_SITE' in body:
                return 1
            raise ValueError(f'Missing {label} for {symbol}')
        shapes[names[symbol]] = (side('width'), side('height'))
    if not shapes or set(shapes) != set(names.values()):
        raise ValueError('Building footprint definitions have changed')
    return shapes


def requests(kind):
    if kind in DEFENSE:
        for stage in STAGES:
            for mask in range(16):
                yield 'utility', stage, str(mask)
    elif kind == 'farm':
        for stage in STAGES[:-1]:
            yield 'utility', stage, 'bare'
        for crop in CROPS:
            yield 'utility', 'complete', crop
            yield 'utility', 'complete', f'{crop}-vegetable'
    else:
        families = ('utility',) if kind == 'tower' else FAMILIES
        for family in families:
            for stage in STAGES:
                yield family, stage, 'normal'
            yield family, 'complete', 'snow'
            if kind in ('house', 'ranch'):
                yield family, 'complete', 'extra'
                yield family, 'complete', 'snow-extra'


def rotation_matrix(width, height, rotation):
    old = Vector((width / 2, -height / 2, 0))
    new = Vector((height / 2, -width / 2, 0)) if rotation % 2 else old
    return Matrix.Translation(new) @ Matrix.Rotation(-rotation * math.pi / 2, 4, 'Z') @ Matrix.Translation(-old)


def export_building(kind, shape, output, scale, keep_source):
    files = []
    for family, stage, look in requests(kind):
        scene = settings(8, 'workbench')
        scene.display.render_aa = '5'
        coll = bpy.data.collections.new(f'{kind}_{family}_{stage}_{look}')
        scene.collection.children.link(coll)
        palette = FAMILIES.index(family) if family in FAMILIES else 0
        lights = build(kind, shape, palette, stage, look, coll)
        bpy.context.view_layer.update()
        objects = list(coll.objects)
        bases = [obj.matrix_world.copy() for obj in objects]
        saved_example = stage == 'complete' and look in ('normal', 'green', '5') and family in ('early', 'utility')
        for rotation in (range(1) if kind in DEFENSE else range(4)):
            transform = rotation_matrix(*shape, rotation)
            bpy.context.view_layer.update()
            for obj, base in zip(objects, bases):
                obj.matrix_world = transform @ base
            bpy.context.view_layer.update()
            cam, ax, ay, _, _ = rp.frame_camera(objects, scale, extra_shadow=.10)
            name = f'{kind}-{family}-{stage}-{look}-r{rotation}'
            scene.render.filepath = str(output / f'{name}.png')
            if keep_source and saved_example and rotation == 0:
                bpy.ops.wm.save_as_mainfile(filepath=str(output / f'{kind}.blend'))
            bpy.ops.render.render(write_still=True)
            shadow = shadow_outline(objects, ax, ay, scale)
            bpy.data.objects.remove(cam, do_unlink=True)
            files.append({
                'id': name, 'type': kind, 'family': family, 'stage': stage, 'look': look, 'rotation': rotation,
                'file': f'{name}.png', **frame_info(ax, ay, scale), 'shadowOutline': shadow,
                'lights': {tag: [point_on_screen(p, transform) for p in points] for tag, points in lights.items()},
            })
        bpy.data.orphans_purge(do_recursive=True)
    return files


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', required=True)
    parser.add_argument('--select', nargs='+', default=[])
    parser.add_argument('--source', action='store_true')
    parser.add_argument('--res', type=float, default=1.25)
    options = parser.parse_args(args)
    footprints = catalog()
    kinds = options.select or list(footprints)
    for kind in kinds:
        if kind not in footprints:
            parser.error(f'Unknown building {kind}')
        folder = Path(options.out).resolve() / kind.replace('_', '-')
        folder.mkdir(exist_ok=True, parents=True)
        scale = max(options.res, 1.5) if kind == 'house' else options.res
        frames = export_building(kind, footprints[kind], folder, scale, options.source)
        (folder / 'frames.json').write_text(json.dumps({
            'generator': f'Blender {bpy.app.version_string} Workbench', 'type': kind,
            'footprint': list(footprints[kind]), 'frames': frames,
        }, indent=2), encoding='utf-8')
        print(f'CATALOG COMPLETE {kind} {len(frames)} frames', flush=True)


if __name__ == '__main__':
    main()
