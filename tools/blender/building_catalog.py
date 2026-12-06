"""Original modular models for the isometric building catalog."""

import math
import random

import bpy
from mathutils import Vector

from build_test_cottage import box, gable_roof, gable_ends, material
from pilot_house import beam, materials, build_house

DEFENSE = {'fence', 'gate', 'wall'}
CROPS = ('bare', 'ploughed', 'sprouts', 'green', 'golden', 'stubble', 'snow')


class Kit:
    def __init__(self, target, family, season):
        self.target = target
        self.mats = materials(family)
        self.mats.update({key: material(key.replace('_', ' ').title(), colour, .9) for key, colour in {
            'soil': (.18, .118, .069), 'furrow': (.255, .174, .091), 'grass': (.27, .325, .132),
            'leaf': (.22, .34, .067), 'shoot': (.38, .51, .102), 'grain': (.60, .43, .134),
            'snow': (.66, .74, .75), 'water': (.059, .21, .24), 'iron': (.14, .15, .14),
            'red_cloth': (.55, .16, .075), 'cream': (.77, .60, .37), 'blue_cloth': (.16, .29, .38),
            'bark': (.24, .127, .055), 'endgrain': (.53, .33, .15), 'hay': (.56, .41, .14),
        }.items()})
        self.family = family
        self.season = season
        self.lights = {'windows': [], 'chimneys': [], 'braziers': []}

    def block(self, name, x0, y0, x1, y1, z0, z1, mat):
        return box(name, x0, y0, x1, y1, z0, z1, self.mats[mat], self.target)

    def spar(self, name, a, b, thickness, mat='wood'):
        return beam(name, a, b, thickness, self.mats[mat], self.target)

    def column(self, name, a, b, r, mat, sides=9, top_r=None, ends=None):
        start, finish = (Vector((x, -y, z)) for x, y, z in (a, b))
        axis = finish - start
        spin = axis.to_track_quat('Z', 'Y')
        vertices = [
            tuple(point + spin @ Vector((radius * math.cos(i * math.tau / sides), radius * math.sin(i * math.tau / sides), 0)))
            for point, radius in ((start, r), (finish, r if top_r is None else top_r))
            for i in range(sides)
        ]
        caps = [tuple(reversed(range(sides))), tuple(range(sides, sides * 2))]
        faces = caps + [(i, (i+1) % sides, (i+1) % sides + sides, i+sides) for i in range(sides)]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        obj = bpy.data.objects.new(name, mesh)
        self.target.objects.link(obj)
        mesh.materials.append(self.mats[mat])
        if ends:
            mesh.materials.append(self.mats[ends])
            for face in mesh.polygons[:2]:
                face.material_index = 1
        return obj

    def planks(self, name, x0, y0, x1, y1, z, along_x=True):
        length = (y1 - y0) if along_x else (x1 - x0)
        n = max(1, round(length / .10))
        for i in range(n):
            a, b = length * i / n, length * (i + 1) / n - .009
            rect = (x0, y0+a, x1, y0+b) if along_x else (x0+a, y0, x0+b, y1)
            self.block(name, *rect, z, z+.031, 'boards' if i % 4 else 'wood')

    def canvas_strip(self, a, b, edge, ridge, z, rise, end, mat):
        vertices = []
        for i in range(7):
            t = end * i / 6
            y = edge + (ridge - edge) * t
            height = z + rise * t + .058 - .010 * math.sin(math.pi * t)
            vertices.extend(((a, -y, height), (b, -y, height + .007)))
        faces = [(i, i+1, i+3, i+2) for i in range(0, 12, 2)]
        if edge < ridge:
            faces = [tuple(reversed(face)) for face in faces]
        mesh = bpy.data.meshes.new('Striped sailcloth')
        mesh.from_pydata(vertices, [], faces)
        obj = bpy.data.objects.new('Sewn canvas strip', mesh)
        self.target.objects.link(obj)
        mesh.materials.append(self.mats[mat])

    def bricks(self, x0, y0, x1, y1, z0, z1, rows=4):
        self.block('Mortar core', x0, y0, x1, y1, z0, z1, 'stone')
        for i in range(rows):
            a = z0 + (z1-z0)*i/rows
            b = z0 + (z1-z0)*(i+1)/rows - .01
            for x, y, length, is_x in ((x0, y0, x1-x0, True), (x0, y1, x1-x0, True),
                                       (x0, y0, y1-y0, False), (x1, y0, y1-y0, False)):
                count = max(1, round(length/.22))
                cuts = [0] + [length*(j+(.26 if i % 2 else -.11))/count for j in range(1, count)] + [length]
                for j, (u, v) in enumerate(zip(cuts, cuts[1:])):
                    rect = (x+u+.004, y-.015, x+v-.004, y+.015) if is_x else (x-.015, y+u+.004, x+.015, y+v-.004)
                    self.block('Cut masonry', *rect, a, b, 'stone_light' if (i*3+j*5) % 6 <= 1 else 'stone')

    def roof(self, x0, y0, x1, y1, z, rise, stage, cloth=None, over=.10):
        mid = (y0 + y1) / 2
        if stage == 'walls':
            for i in range(7):
                x = x0 + (x1-x0)*i/6
                for y in (y0-over, y1+over):
                    self.spar('Open roof truss', (x, y, z), (x, mid, z+rise), .035)
            return
        end = .63 if stage == 'roof' else 1
        if self.season == 'snow':
            cloth = None
        cover = cloth or ('snow' if self.season == 'snow' else 'straw')
        gable_roof('Roof decking', x0, y0, x1, y1, z, rise, over, self.mats[cover], self.target, upto=end)
        if cloth:
            for edge in (y0-over, y1+over):
                length = (x1 - x0 + over*2) / 7
                for j in range(7):
                    x = x0-over+j*length
                    self.canvas_strip(x,x+length,edge,mid,z,rise,end, cloth if j % 2 == 0 else 'cream')
            return
        for y in (y0-over, y1+over):
            for i in range(math.ceil(7*end)):
                a, b = i/7, min(end, (i+.90)/7)
                if a >= b:
                    continue
                n = max(1, round((x1-x0)/.135))
                for j in range(n):
                    cell = (x1-x0+over*2)/n
                    x = x0-over + (j+.5+(i%2)*.10)*cell
                    mat = 'roof_dark' if cover != 'snow' and (j*11+i*13)%13 == 3 else cover
                    self.spar('Weathered roof course', (x, y+(mid-y)*a, z+rise*a+.028),
                              (x, y+(mid-y)*b, z+rise*b+.029), cell*.86, mat)
            for x in (x0-over, x1+over):
                self.spar('Barge board', (x, y, z+.012), (x, y+(mid-y)*end, z+rise*end+.031), .038, 'boards')
        if end == 1:
            self.spar('Ridge cap', (x0-over, mid, z+rise+.042), (x1+over, mid, z+rise+.042), .067, cover)

    def cabin(self, bounds, height, stage, *, rise=.38, base=.075, open_front=False, awning=None, door=.75, shutters=True):
        x0,y0,x1,y1 = bounds
        z = height
        wood = self.family < 2
        self.bricks(x0-.026, y0-.03, x1+.03, y1+.045, 0, base, max(1, round(base/.08)))
        for x in (x0, (x0+x1)/2, x1):
            for y in (y0,y1):
                self.block('Corner post', x-.036,y-.035,x+.036,y+.036,base,z, 'wood')
        for y in (y0,y1):
            self.spar('Eave plate', (x0,y,z), (x1,y,z), .063)
        if stage == 'frame':
            self.spar('Temporary diagonal brace', (x0+.05,y1,base), (x1-.05,y1,z-.04), .037, 'boards')
            return
        if not awning:
            if not open_front:
                if wood:
                    self.block('Plaster wall', x0+.016,y0+.014,x1-.017,y1-.008,base,z, 'wall')
                else:
                    self.bricks(x0+.016,y0+.014,x1-.017,y1-.008,base,z,round(z/.13))
            else:
                self.block('Back wall', x0+.022,y0,x1-.018,y0+.095,base,z, 'wall')
                self.block('Gable wall', x0+.014,y0,x0+.085,y1,base,z, 'wall')
            gable_ends('Gable infill', x0,y0,x1,y1,z,rise,self.mats['wall'],self.target)
        if not open_front and not awning:
            dx = x0+(x1-x0)*door
            dh = min(.41,z-base-.055)
            self.block('Doorway',dx-.124,y1-.004,dx+.124,y1+.031,base,base+dh, 'shadow')
            for j in range(5):
                xx = dx-.108+j*.044
                self.block('Door board',xx,y1+.026,xx+.04,y1+.044,base+.018,base+dh-.027,'boards')
            self.block('Stone landing',dx-.16,y1+.013,dx+.16,y1+.138,0,base*.56,'stone_light')
            for yy in (y0-.03, y1+.029):
                for fx in (.27,.52):
                    xx, zz = x0+(x1-x0)*fx, base+(z-base)*.62
                    self.block('Shutter frame',xx-.088,yy-.028,xx+.088,yy+.028,zz-.088,zz+.09,'wood')
                    self.block('Leaded glass',xx-.065,yy-.031,xx+.065,yy+.031,zz-.066,zz+.064,'glass')
                    if shutters:
                        for xx2 in (xx-.109, xx+.067):
                            self.block('Shutter',xx2,yy-.039,xx2+.042,yy+.039,zz-.075,zz+.076,'boards')
                    self.lights['windows'].append((xx,yy,zz))
        self.roof(x0,y0,x1,y1,z,rise,stage,awning)

    def barrel(self, x, y, z=0, r=.095):
        self.column('Stave barrel',(x,y,z),(x,y,z+.19),r,'boards',ends='endgrain')
        for a in (.03,.15):
            self.column('Barrel hoop',(x,y,z+a),(x,y,z+a+.023),r+.008,'iron')

    def crate(self, x, y, z=.007, size=.22):
        self.block('Crate',x,y,x+size,y+size,z,z+.18,'boards')
        for yy in (y-.012,y+size+.002):
            for q in (z+.025,z+.145):
                self.block('Crate band',x-.012,yy,x+size+.012,yy+.018,q,q+.028,'wood')
            self.spar('Crate brace',(x+.025,yy,z+.026),(x+size-.025,yy,z+.164),.025,'wood')

    def log_stack(self, x, y, length=.60):
        for row, n in enumerate((4,3,2)):
            for j in range(n):
                yy = y + .113*(j+row*.5)
                zz = .063 + row*.099
                offset = (j*13+row*11)%7*.008
                self.column('Cut timber',(x+offset,yy,zz),(x+length-offset,yy,zz),.058,'bark',ends='endgrain')

    def chimney(self, x, y, base, top):
        self.bricks(x-.095,y-.095,x+.095,y+.095,base,top,4)
        self.block('Chimney lip',x-.127,y-.126,x+.127,y+.126,top-.025,top+.025,'stone_light')
        self.block('Flue',x-.058,y-.058,x+.058,y+.058,top+.022,top+.028,'shadow')
        self.lights['chimneys'].append((x,y,top+.029))

    def rail(self, a, b, height=.28):
        self.spar('Lower fence rail',(*a,height*.42),(*b,height*.42),.045,'boards')
        self.spar('Upper fence rail',(*a,height*.85),(*b,height*.85),.045,'boards')


def defenses(k, kind, stage, mask):
    h = {'frame': .13, 'walls': .32, 'roof': .44, 'complete': .50}[stage]
    center = (.5,.5)
    # Same bit order as NEIGHBOURS_4 in the simulation grid.
    legs = [(1,.5),(0,.5),(.5,1),(.5,0)]
    if kind == 'gate':
        # Gate art connects two opposite rails. The opening stays walkable for citizens.
        horizontal = bool(mask & 3) or not mask
        local = (lambda x,y: (x,y)) if horizontal else (lambda x,y: (y,1-x))
        for x in (.17,.83):
            xx,yy=local(x,.5)
            k.column('Gate jamb',(xx,yy,0),(xx,yy,h+.19),.065,'wood',6,ends='endgrain')
            k.block('Stone gate footing',xx-.081,yy-.081,xx+.081,yy+.081,0,.10,'stone')
        if stage != 'frame':
            k.spar('Overhead lintel',(*local(.13,.5),h+.143),(*local(.87,.5),h+.143),.075)
            for x, sign in ((.18,1),(.82,-1)):
                k.spar('Gate corbel',(*local(x,.5),h-.012),(*local(x+sign*.14,.5),h+.137),.046)
                for z in (.10,.26):
                    k.spar('Swing gate leaf',(*local(x,.5),z),(*local(x,.78),z),.04,'boards')
        for i,end in enumerate(legs):
            if not mask & (1 << i) or end not in (local(0,.5),local(1,.5)):
                continue
            start=local(.17 if end == local(0,.5) else .83,.5)
            k.rail(start,end,min(h,.32))
        return

    live = [p for i,p in enumerate(legs) if mask & (1 << i)]
    if not live:
        live = [(.20,.5),(.80,.5)]
    for x,y in live:
        length = math.hypot(x-.5,y-.5)
        if kind == 'wall':
            a,b=sorted((x,.5))
            c,d=sorted((y,.5))
            if a == b: a,b=a-.11,b+.11
            if c == d: c,d=c-.11,d+.11
            k.bricks(a,c,b,d,0,h, max(1,round(h/.09)))
            if stage in ('roof','complete'):
                for t in (.28,.78):
                    xx,yy=.5+(x-.5)*t,.5+(y-.5)*t
                    k.block('Raised coping',xx-.093,yy-.093,xx+.093,yy+.093,h-.008,h+.065,'stone_light')
        else:
            k.rail(center,(x,y),h*.74)
            for i in range(1, max(2,round(length/.10))+1):
                t=min(.91,.19*i)
                xx,yy=.5+(x-.5)*t,.5+(y-.5)*t
                k.column('Sharpened oak stake',(xx,yy,0),(xx,yy,h+.025*((i%3)-1)),.038,'boards',5,top_r=.021)
    if kind == 'wall':
        k.bricks(.372,.372,.628,.628,0,h+.025,max(1,round(h/.09)))
        if stage == 'complete':
            k.block('Junction cap',.36,.36,.64,.64,h,h+.077,'stone_light')
    else:
        k.column('Lash post',(.5,.5,0),(.5,.5,h+.055),.058,'wood',7,top_r=.018)
        for z in (h*.36,h*.64):
            k.column('Rope lash',(.5,.5,z),(.5,.5,z+.032),.062,'hay')


def farm(k,stage,w,h,crop,vegetable=False):
    k.cabin((.29,.22,1.13,.87),.41,stage,rise=.23,open_front=True)
    k.block('Field earth',.085,1.04,w-.09,h-.08,0,.047,'snow' if crop == 'snow' else 'soil')
    rng = random.Random(61)
    for i in range(8):
        x = .24 + i*(w-.40)/8
        k.block('Raised bed',x,1.14,x+.13,h-.18,.023,.065,'snow' if crop == 'snow' else 'furrow')
        if crop in ('bare','ploughed','snow') or stage != 'complete':
            continue
        for j in range(18):
            y=1.23+j*(h-1.51)/17
            a=x+.055+rng.uniform(-.035,.035)
            if vegetable and crop in ('green','golden'):
                for dx,dy in ((-.027,-.023),(.024,-.019),(.009,.024)):
                    k.column('Broad garden leaf',(a,y,.071),(a+dx,y+dy,.14),.022,
                             'leaf' if dx < 0 else 'shoot',5,top_r=.029)
                if crop == 'golden':
                    k.column('Ripe garden crop',(a,y,.073),(a,y,.105),.042,'red_cloth',7,top_r=.026)
                continue
            z={'sprouts':.10,'green':.19,'golden':.27,'stubble':.11}[crop]
            k.column('Cereal stem',(a,y,.06),(a+.018,y-.016,.06+z),.020,'grain' if crop in ('golden','stubble') else 'leaf',4,top_r=.005)
            if crop in ('golden','green'):
                k.column('Seed head',(a+.018,y-.016,.035+z),(a+.030,y-.019,.11+z),.026,'grain' if crop == 'golden' else 'shoot',5,top_r=.009)
    if stage == 'complete':
        k.crate(1.27,.44)
        k.barrel(1.65,.57)


def well(k,stage,w,h):
    x,y=.50,.47
    z={'frame':.11,'walls':.22,'roof':.27,'complete':.32}[stage]
    k.column('Stone well rim',(x,y,.018),(x,y,z),.275,'stone',12)
    k.column('Deep opening',(x,y,z-.006),(x,y,z+.004),.197,'shadow',12)
    k.column('Water glint',(x,y,z+.003),(x,y,z+.009),.157,'water',12)
    for i in range(12):
        a=(i+.44)*math.tau/12
        xx,yy=x+math.cos(a)*.240,y+math.sin(a)*.240
        k.block('Dressed well coping',xx-.054,yy-.054,xx+.054,yy+.054,z-.011,z+.025,'stone_light')
    if stage == 'frame':
        return
    for xx in (.20,.80):
        k.spar('Windlass post',(xx,y,.008),(xx,y,.65),.056)
    k.column('Rope windlass',(.19,y,.46),(.81,y,.46),.047,'wood')
    k.spar('Hand crank',(.84,y,.46),(.84,y+.16,.58),.03,'iron')
    k.spar('Bucket rope',(.50,y,.46),(.50,y,.28),.017,'hay')
    k.roof(.16,.24,.84,.72,.65,.18,stage,over=.06)


def tower(k,stage,w,h):
    x,y=w/2,h/2
    hgt={'frame':.25,'walls':.88,'roof':1.17,'complete':1.28}[stage]
    k.bricks(.26,.26,w-.26,h-.26,0,.16,2)
    k.bricks(x-.44,y-.43,x+.44,y+.43,.12,hgt,max(1,round(hgt/.135)))
    if stage == 'frame':
        k.spar('Construction brace',(x-.49,y+.46,0),(x+.31,y+.46,hgt+.18),.05)
        return
    for px,py in ((x-.28,y+.455),(x+.22,y+.455),(x+.46,y-.16)):
        k.block('Arrow slit',px-.035,py-.03,px+.036,py+.03,hgt*.55,hgt*.76,'shadow')
    k.bricks(x-.51,y-.50,x+.51,y+.50,hgt-.05,hgt+.11,2)
    if stage == 'walls':
        return
    for a in (-.41,-.15,.15,.41):
        for px,py in ((x+a,y-.46),(x+a,y+.46),(x-.46,y+a),(x+.46,y+a)):
            k.block('Crenellation',px-.075,py-.063,px+.075,py+.063,hgt+.09,hgt+.251,'stone_light')
            if k.season == 'snow':
                k.block('Snow on battlement',px-.069,py-.058,px+.069,py+.058,hgt+.25,hgt+.267,'snow')
    k.column('Iron brazier pedestal',(x,y,hgt+.10),(x,y,hgt+.22),.085,'iron',9,top_r=.06)
    k.column('Brazier basin',(x,y,hgt+.20),(x,y,hgt+.28),.056,'iron',9,top_r=.135)
    k.column('Glowing coals',(x,y,hgt+.277),(x,y,hgt+.287),.092,'red_cloth',9)
    k.lights['braziers'].append((x,y,hgt+.28))


def structure(k,kind,w,h,stage,extra):
    yard=w-.17
    if kind == 'communal_hall':
        k.cabin((.24,.27,w-.24,h-.79),.87,stage,rise=.62,door=.57)
        if stage != 'frame':
            k.cabin((w*.39,h-.86,w*.68,h-.28),.59,stage,rise=.25,open_front=True)
        if stage == 'complete':
            k.chimney(w*.35,h*.38,1.13,1.60)
            k.barrel(.47,h-.44)
            k.barrel(.75,h-.43)
    elif kind == 'lumber_camp':
        k.cabin((.20,.20,1.68,.86),.49,stage,rise=.27,open_front=True)
        if stage != 'frame':
            k.log_stack(.28,1.13,.91)
            k.spar('Sawhorse top',(1.17,1.39,.23),(1.70,1.39,.23),.076,'boards')
            for a in (1.26,1.59):
                k.spar('Sawhorse brace',(a,1.25,0),(a,1.47,.24),.05)
    elif kind == 'quarry':
        k.cabin((.19,.20,1.30,.86),.43,stage,rise=.25,open_front=True)
        if stage != 'frame':
            for a,b,z in ((.35,1.18,.22),(.75,1.51,.27),(1.35,1.28,.34)):
                k.column('Hewn rock',(a,b,.006),(a+.018,b-.026,z),z*.88,'stone_light',6,top_r=z*.52)
            for a,b in ((.94,.95),(1.56,.56),(1.41,1.61)):
                k.block('Squared quarry stone',a,b,a+.21,b+.25,0,.13,'stone')
            k.spar('Sledge runner',(.38,1.65,.04),(.94,1.65,.04),.054)
    elif kind == 'warehouse':
        k.cabin((.22,.25,yard,1.57),.70,stage,rise=.39,open_front=True)
        if stage != 'frame':
            for x,y in ((.56,.59),(.88,.65),(w-.54,.80),(1.40,1.27),(w-.55,1.64)):
                k.crate(x,y)
            k.barrel(.44,1.52)
            k.barrel(.71,1.55)
    elif kind == 'granary':
        k.cabin((.32,.25,w-.31,h-.53),.65,stage,rise=.42,base=.20)
        k.planks('Raised loading stair',w*.52,h-.54,w*.80,h-.18,.057,False)
        if stage != 'frame':
            for x in (.44,.66,.88):
                k.column('Tied grain sack',(x,h-.41,0),(x+.017,h-.41,.19),.093,'hay',8,top_r=.064)
    elif kind == 'workshop':
        k.cabin((.20,.22,yard,h-.54),.65,stage,rise=.43,open_front=True)
        if stage != 'frame':
            k.block('Forge stone',.32,.51,.63,.84,0,.26,'stone')
            k.block('Forge opening',.362,.782,.60,.852,.12,.23,'shadow')
            k.block('Hot embers',.40,.755,.57,.843,.128,.15,'red_cloth')
            k.block('Iron anvil',1.08,h-.46,1.37,h-.29,.19,.27,'iron')
            k.block('Anvil stump',1.13,h-.43,1.32,h-.31,0,.21,'bark')
        if stage == 'complete':
            k.chimney(.49,.54,.81,1.32)
    elif kind == 'market':
        for i,(x,y) in enumerate(((.27,.22),(w-1.16,.30),(.37,h-1.13))):
            k.cabin((x,y,x+.83,y+.55),.49,stage,rise=.19,open_front=True,awning='red_cloth' if i!=1 else 'blue_cloth')
            if stage != 'frame':
                k.block('Market counter',x+.07,y+.18,x+.75,y+.47,.27,.33,'boards')
                for j in range(3):
                    k.column('Display basket',(x+.18+j*.20,y+.32,.335),(x+.18+j*.20,y+.32,.43),.063,'hay',7,top_r=.070)
        if stage == 'complete':
            k.barrel(w-.66,h-.60)
    elif kind == 'scriptorium':
        k.cabin((.24,.22,yard,h-.46),.93,stage,rise=.53,door=.5)
        if stage != 'frame':
            k.bricks(w*.47-.26,.43,w*.47+.26,.92,.02,1.17,7)
            k.roof(w*.47-.34,.39,w*.47+.34,.96,1.17,.33,stage,over=.075)
        if stage == 'complete':
            k.spar('Gable finial',(w*.47,.69,1.43),(w*.47,.69,1.64),.046,'iron')
            k.spar('Finial crossbar',(w*.47-.10,.69,1.55),(w*.47+.10,.69,1.55),.037,'iron')
    elif kind == 'ranch':
        k.cabin((.22,.19,1.29,1.01),.60,stage,rise=.31,open_front=True)
        gate = w/2
        sides=[((.12,.13),(w-.13,.13)),((.12,.13),(.12,h-.14)),((w-.13,.13),(w-.13,h-.14)),((.12,h-.14),(gate-.25,h-.14)),((gate+.25,h-.14),(w-.13,h-.14))]
        if extra:
            sides.extend((((1.40,.33),(1.40,h-1.00)),((1.40,h-1.00),(w-1.05,h-1.00))))
        for a,b in sides:
            for i in range(max(2,math.ceil(math.dist(a,b)/.33))+1):
                t=i/max(2,math.ceil(math.dist(a,b)/.33))
                x,y=(a[j]+(b[j]-a[j])*t for j in range(2))
                k.column('Paddock post',(x,y,.008),(x,y,.27 if stage!='frame' else .15),.032,'wood',6)
            if stage != 'frame':
                k.rail(a,b,.26)
        if stage == 'complete':
            k.block('Trough body',w-.85,.38,w-.35,.59,.045,.16,'boards')
            k.block('Drinking water',w-.82,.413,w-.38,.555,.156,.164,'water')
            k.column('Hay rack',(.62,1.17,.06),(.62,1.17,.25),.16,'hay',7)
    else:
        raise ValueError(f'Missing model for {kind}')


def build(kind,shape,family,stage,look,coll):
    w,h=shape
    if kind == 'house':
        mats=materials(family)
        if look.startswith('snow'):
            mats['straw']=material('Snow roof',(.66,.74,.75),.9)
            mats['roof_dark']=material('Snow shade',(.51,.61,.63),.95)
        lights=build_house(family,stage,coll,mats)
        if look.endswith('extra') and stage == 'complete':
            k=Kit(coll,family,'normal')
            k.bricks(.21,1.58,.64,1.92,.003,.28,3)
            k.block('Bake oven mouth',.31,1.913,.54,1.927,.10,.21,'shadow')
            k.chimney(.29,1.69,.20,.42)
            lights['chimneys']+=k.lights['chimneys']
        return lights
    k=Kit(coll,family,'snow' if look.startswith('snow') else look)
    if kind in DEFENSE:
        defenses(k,kind,stage,int(look))
    elif kind == 'farm':
        farm(k,stage,w,h,look.removesuffix('-vegetable'),look.endswith('-vegetable'))
    elif kind == 'well':
        well(k,stage,w,h)
    elif kind == 'tower':
        tower(k,stage,w,h)
    else:
        structure(k,kind,w,h,stage,look.endswith('extra'))
    return k.lights
