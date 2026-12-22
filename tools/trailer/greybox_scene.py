"""Builds the grey-box trailer in Blender and renders it as a PNG sequence.

    blender -b --python tools/trailer/greybox_scene.py -- --out /path/frames [--frames 10,200]

Everything is blockout geometry: greys for set dressing, orange for the crew member, teal for things that
matter to play. Run through tools/trailer/build_trailer.py to get captions, sound and an MP4.
"""
import argparse
import math
import random
import sys

import bpy
from mathutils import Vector

FPS = 24
# name, first frame, last frame. build_trailer.py reads the same list for captions and sound.
SHOTS = [('space', 1, 96), ('hub', 97, 192), ('warp', 193, 252), ('mars', 253, 384), ('belt', 385, 480),
         ('lab', 481, 540), ('title', 541, 648)]


def linear(hex_color):
    return tuple((int(hex_color[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1.0,)


DARK, MID, LIGHT, PALE, WHITE = (linear(c) for c in ('70747e', '969aa4', 'bfc2ca', 'dfe1e6', 'ffffff'))
ORANGE, TEAL, AMBER = linear('ff9d4d'), linear('5fe0ca'), linear('ffe08a')

MESHES = {}


def mesh(kind):
    if kind not in MESHES:
        if kind == 'cube':
            bpy.ops.mesh.primitive_cube_add(size=1)
        else:
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.5)
        obj = bpy.context.object
        MESHES[kind] = obj.data
        bpy.data.objects.remove(obj)
    return MESHES[kind]


def add(name, data=None, location=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.parent = parent
    return obj


def box(location, size, color=MID, parent=None, kind='cube'):
    obj = add('b', mesh(kind), location, parent)
    obj.scale = size
    obj.color = color
    return obj


def empty(location=(0, 0, 0), parent=None):
    return add('e', None, location, parent)


def key(obj, path, frame, value):
    setattr(obj, path, value)
    obj.keyframe_insert(path, frame=frame)


def visible(obj, first, last=None):
    """Show an object (and its children) only between two frames."""
    for item in [obj] + list(obj.children_recursive):
        for frame, hidden in ((1, True), (first, False)) + (((last + 1, True),) if last else ()):
            item.hide_render = hidden
            item.keyframe_insert('hide_render', frame=frame)


def camera(name, location, target, ortho=None, lens=40):
    data = bpy.data.cameras.new(name)
    data.clip_end = 600
    if ortho:
        data.type = 'ORTHO'
        data.ortho_scale = ortho
    else:
        data.lens = lens
    cam = add(name, data, location)
    cam.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
    return cam


def iso_camera(name, target, scale):
    t = Vector(target)
    offset = Vector((1, -1, math.sqrt(2) / math.sqrt(3))).normalized() * 60
    return camera(name, t + offset, t, ortho=scale)


def cut(frame, cam):
    marker = bpy.context.scene.timeline_markers.new(cam.name, frame=frame)
    marker.camera = cam


def starfield(centre, count, radius, seed):
    rnd = random.Random(seed)
    for _ in range(count):
        direction = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized()
        size = rnd.uniform(0.12, 0.45) * radius / 90
        box(Vector(centre) + direction * radius * rnd.uniform(0.9, 1.15), (size,) * 3, rnd.choice((WHITE, PALE, LIGHT)))


def voxel_planet(location, radius, voxel, seed):
    """Shell of cubes; lighter patches read as continents."""
    root = empty(location)
    rnd = random.Random(seed)
    blobs = [Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized() for _ in range(9)]
    steps = int(radius / voxel) + 1
    for i in range(-steps, steps + 1):
        for j in range(-steps, steps + 1):
            for k in range(-steps, steps + 1):
                point = Vector((i, j, k)) * voxel
                if abs(point.length - radius) > voxel * 0.55:
                    continue
                normal = point.normalized()
                land = any(normal.dot(b) > 0.88 for b in blobs)
                box(point, (voxel * 1.02,) * 3, LIGHT if land else DARK, root)
    return root


def ship(location):
    root = empty(location)
    box((0, 0, 0), (5, 2.2, 1.1), LIGHT, root)
    box((3, 0, 0), (1.4, 1.6, 0.8), PALE, root)
    box((3.9, 0, 0.05), (0.6, 0.9, 0.45), TEAL, root)
    box((0.4, 0, 0.8), (2.2, 1.4, 0.6), MID, root)
    for side in (-1, 1):
        box((-0.6, side * 2.1, -0.1), (2.2, 2.2, 0.22), MID, root)
        box((-0.9, side * 3.3, -0.1), (2.8, 0.5, 0.5), DARK, root)
        box((-2.8, side * 0.65, 0), (0.8, 0.8, 0.8), DARK, root)
    return root


def thrusters(root, first, last):
    """Flickering block flames behind the engines."""
    rnd = random.Random(11)
    for side in (-1, 1):
        for step in range(3):
            flame = box((-3.5 - step * 0.55, side * 0.65, 0), (0.45,) * 3, AMBER if step == 0 else ORANGE, root)
            for frame in range(first, last + 1, 2):
                size = (0.55 - step * 0.13) * rnd.uniform(0.6, 1.25)
                key(flame, 'scale', frame, (size * 1.3, size, size))


class Crew:
    """Blocky crew member with stepped, limited-frame walk cycle."""

    def __init__(self, location, jetpack=False):
        self.root = empty(location)
        self.body = empty((0, 0, 0), self.root)
        self.legs = [box((0, side * 0.16, 0.27), (0.24, 0.2, 0.54), DARK, self.body) for side in (-1, 1)]
        box((0, 0, 0.88), (0.42, 0.56, 0.68), WHITE, self.body)
        box((0, 0, 1.49), (0.54, 0.6, 0.52), WHITE, self.body)
        box((0.28, 0, 1.52), (0.05, 0.42, 0.26), TEAL, self.body)
        self.arms = [box((0, side * 0.39, 0.88), (0.18, 0.16, 0.56), ORANGE, self.body) for side in (-1, 1)]
        if jetpack:
            box((-0.33, 0, 0.95), (0.24, 0.42, 0.6), MID, self.body)
            box((-0.33, 0, 0.5), (0.14, 0.2, 0.28), ORANGE, self.body)

    def face(self, angle):
        self.root.rotation_euler = (0, 0, angle)

    def walk(self, first, last, start, end):
        for frame in range(first, last + 1, 3):
            progress = (frame - first) / max(1, last - first)
            key(self.root, 'location', frame, Vector(start).lerp(Vector(end), progress))
            swing = (0.16, 0, -0.16, 0)[((frame - first) // 3) % 4]
            for index, side in enumerate((1, -1)):
                key(self.legs[index], 'location', frame, (swing * side, (-0.16, 0.16)[index], 0.27))
                key(self.arms[index], 'location', frame, (-swing * side, (-0.39, 0.39)[index], 0.88))
        for index in range(2):
            key(self.legs[index], 'location', last + 1, (0, (-0.16, 0.16)[index], 0.27))
            key(self.arms[index], 'location', last + 1, (0, (-0.39, 0.39)[index], 0.88))

    def jump(self, first, last, height):
        for frame in range(first, last + 1):
            p = (frame - first) / (last - first)
            key(self.body, 'location', frame, (0, 0, height * 4 * p * (1 - p)))


def burst(origin, first, gravity, color, count, seed, life=40):
    """Debris under the sector's gravity: heavy worlds pull it down, the belt lets it drift."""
    rnd = random.Random(seed)
    for _ in range(count):
        piece = box(origin, (rnd.uniform(0.1, 0.22),) * 3, color)
        angle, speed = rnd.uniform(0, math.tau), rnd.uniform(0.5, 2.2)
        velocity = Vector((math.cos(angle) * speed, math.sin(angle) * speed, rnd.uniform(1.5, 4)))
        for frame in range(first, first + life, 2):
            t = (frame - first) / FPS
            z = max(origin[2] - 0.4, origin[2] + velocity.z * t - 0.5 * gravity * t * t)
            key(piece, 'location', frame, (origin[0] + velocity.x * t, origin[1] + velocity.y * t, z))
        visible(piece, first, first + life)


def pad(location):
    x, y, z = location
    box((x, y, z + 0.06), (1.5, 1.5, 0.12), DARK)
    box((x, y, z + 0.14), (1.0, 1.0, 0.05), TEAL)
    box((x, y, z + 0.18), (0.6, 0.6, 0.05), DARK)


def extractor(location, first, last):
    root = empty(location)
    box((0, 0, 0.25), (1.4, 1.4, 0.5), PALE, root)
    for side in (-1, 1):
        box((side * 0.45, 0, 1.2), (0.22, 0.22, 1.5), DARK, root)
    box((0, 0, 1.95), (1.15, 0.24, 0.24), DARK, root)
    drill = box((0, 0, 1.15), (0.38, 0.38, 1.1), TEAL, root)
    for frame in range(first, last + 1, 4):
        key(drill, 'location', frame, (0, 0, 1.15 if (frame // 4) % 2 else 0.85))
    return root


def harvester(location, first, last):
    root = empty(location)
    box((0, 0, 0.3), (1.4, 1.1, 0.6), PALE, root)
    arms = [box((x, y, 1.0), (0.3, 0.3, h), TEAL, root) for x, y, h in ((-0.4, -0.2, 0.9), (0.05, 0.2, 1.3),
                                                                        (0.45, -0.15, 0.7))]
    for frame in range(first, last + 1, 6):
        for index, arm in enumerate(arms):
            key(arm, 'location', frame, (arm.location.x, arm.location.y, 1.0 + 0.2 * ((frame // 6 + index) % 2)))
    return root


def island(centre, size, seed, underside=False):
    rnd = random.Random(seed)
    half = size // 2
    for i in range(-half, half + 1):
        for j in range(-half, half + 1):
            edge = max(abs(i), abs(j)) == half
            if edge and (abs(i) == abs(j) or rnd.random() < 0.3):
                continue
            x, y = centre[0] + i * 2, centre[1] + j * 2
            height = 0 if max(abs(i), abs(j)) < 2 else rnd.choice((0, 0, 0.18, 0.35))
            box((x, y, centre[2] - 0.75 + height / 2), (2, 2, 1.5 + height), rnd.choice((LIGHT, LIGHT, MID)))
            if underside:
                depth = max(0.5, 4.5 - math.hypot(i, j) * 0.9) * rnd.uniform(0.6, 1.3)
                box((x, y, centre[2] - 1.5 - depth / 2), (1.6, 1.6, depth), DARK)


def rocks(centre, count, seed, spread=3):
    rnd = random.Random(seed)
    for _ in range(count):
        x = centre[0] + rnd.choice((-1, 1)) * rnd.uniform(2.5, spread * 2)
        y = centre[1] + rnd.choice((-1, 1)) * rnd.uniform(2.5, spread * 2)
        size = rnd.uniform(0.5, 1.0)
        box((x, y, centre[2] + size * 0.4), (size, size, size * 0.8), MID)
        box((x + 0.05, y, centre[2] + size), (size * 0.5,) * 3, MID)


# ---------- shots ----------
def shot_space_and_title():
    home = (0, 0, 0)
    starfield(home, 700, 130, 1)
    planet = voxel_planet((14, 40, -16), 17, 1.5, 3)
    key(planet, 'rotation_euler', 1, (0.3, 0, 0))
    key(planet, 'rotation_euler', 648, (0.3, 0, 1.1))

    vessel = ship((-22, 4, 0))
    thrusters(vessel, 1, 96)
    thrusters(vessel, 541, 648)
    key(vessel, 'location', 1, (-16, 9, -1))
    key(vessel, 'location', 96, (2, -1, 0.5))
    opening = camera('opening', (10, -20, 6), (0, 4, 0), lens=38)
    cut(1, opening)

    key(vessel, 'location', 541, (-7, -3, -2.2))
    key(vessel, 'location', 590, (-1, 3, -2.6))
    key(vessel, 'location', 648, (22, 26, -3))
    closing = camera('closing', (2, -24, 4), (2, 0, 0.5), lens=42)
    cut(541, closing)


def shot_hub_and_lab():
    o = Vector((1000, 0, 0))
    starfield(o, 260, 90, 5)
    box(o + Vector((0, 0, -0.3)), (16, 14, 0.6), MID)
    for i in range(8):
        for j in range(7):
            box(o + Vector((-7 + i * 2, -6 + j * 2, 0.02)), (1.94, 1.94, 0.04), PALE if (i + j) % 2 else LIGHT)
    box(o + Vector((0, 7.2, 2.4)), (16.4, 0.4, 4.8), LIGHT)
    box(o + Vector((-8.2, 0, 2.4)), (0.4, 14.4, 4.8), MID)
    box(o + Vector((0, 6.96, 3.2)), (3.6, 0.1, 1.5), linear('151a33'))
    for side in (-5, 5):
        box(o + Vector((side, -5, -1.2)), (1.4, 1.4, 1.2), DARK)

    # pilot console
    box(o + Vector((-4, 5.9, 0.6)), (3.6, 1.3, 1.2), MID)
    for x in (-4.8, -3.2):
        box(o + Vector((x, 6.3, 1.7)), (1.3, 0.2, 1.0), DARK)
        box(o + Vector((x, 6.18, 1.7)), (1.0, 0.05, 0.7), TEAL)
    # gene lab
    box(o + Vector((4.6, 5.9, 0.55)), (3.8, 1.4, 1.1), PALE)
    box(o + Vector((3.6, 5.9, 1.9)), (1.0, 1.0, 1.6), TEAL)
    for index, x in enumerate((4.8, 5.5, 6.2)):
        box(o + Vector((x, 5.9, 1.1 + (0.35 + 0.15 * index) / 2)), (0.3, 0.3, 0.35 + 0.15 * index), LIGHT)
    # cargo, workshop, bunk
    for x, y, z, s in ((-7, 0.6, 0.65, 1.3), (-7, -1, 0.55, 1.1), (-7, 0.4, 1.75, 0.9)):
        box(o + Vector((x, y, z)), (s, s, s), LIGHT)
    box(o + Vector((-7, -4.6, 0.6)), (1.4, 1.8, 1.2), MID)
    box(o + Vector((6.6, -1, 0.35)), (1.7, 3.4, 0.7), MID)
    box(o + Vector((6.6, -1.3, 0.8)), (1.55, 2.3, 0.25), TEAL)
    box(o + Vector((6.6, 0.4, 0.85)), (1.2, 0.7, 0.3), WHITE)

    crew = Crew(o + Vector((1, -3, 0)))
    crew.face(math.radians(130))
    crew.walk(106, 162, o + Vector((1, -3, 0)), o + Vector((-3.6, 3.9, 0)))
    hub_cam = iso_camera('hubcam', o + Vector((0, 0.5, 1)), 25)
    key(hub_cam.data, 'ortho_scale', 97, 27)
    key(hub_cam.data, 'ortho_scale', 192, 20)
    cut(97, hub_cam)

    # Lab close-up: seedlings grow after the splice.
    rnd = random.Random(8)
    for index in range(5):
        x, y = 0.6 + index * 1.35, 3.4
        pot = box(o + Vector((x, y, 0.35)), (0.9, 0.9, 0.7), MID)
        stem = box(o + Vector((x, y, 0.8)), (0.22, 0.22, 0.2), TEAL)
        crown = box(o + Vector((x, y, 0.95)), (0.3, 0.3, 0.3), AMBER if index % 2 else ORANGE)
        for item in (pot, stem, crown):
            visible(item, 481, 540)
        height = rnd.uniform(1.0, 1.9)
        key(stem, 'scale', 492 + index * 3, (0.22, 0.22, 0.2))
        key(stem, 'scale', 522 + index * 3, (0.22, 0.22, height))
        key(stem, 'location', 492 + index * 3, o + Vector((x, y, 0.8)))
        key(stem, 'location', 522 + index * 3, o + Vector((x, y, 0.7 + height / 2)))
        key(crown, 'location', 492 + index * 3, o + Vector((x, y, 0.95)))
        key(crown, 'location', 522 + index * 3, o + Vector((x, y, 0.8 + height)))
        key(crown, 'scale', 492 + index * 3, (0.2, 0.2, 0.2))
        key(crown, 'scale', 522 + index * 3, (0.7, 0.7, 0.55))
    lab_cam = iso_camera('labcam', o + Vector((3.4, 4.2, 1.4)), 13)
    key(lab_cam.data, 'ortho_scale', 481, 14)
    key(lab_cam.data, 'ortho_scale', 540, 10.5)
    cut(481, lab_cam)


def shot_warp():
    o = Vector((0, 1000, 0))
    vessel = ship(o)
    thrusters(vessel, 193, 252)
    rnd = random.Random(21)
    for frame in range(193, 253, 2):
        jitter = 0.02 + 0.16 * (frame - 193) / 60
        key(vessel, 'location', frame, o + Vector((0, rnd.uniform(-jitter, jitter), rnd.uniform(-jitter, jitter))))
    key(vessel, 'location', 252, o + Vector((40, 0, 0)))
    key(vessel, 'location', 240, o)
    for index in range(170):
        streak = box(o, (0.3, 0.07, 0.07), WHITE if index % 4 else TEAL)
        y, z = rnd.uniform(-22, 22), rnd.uniform(-14, 14)
        if abs(y) < 4 and abs(z) < 3:
            z += 7
        start, depth = rnd.uniform(-45, 45), rnd.uniform(-6, 12)
        for frame in range(193, 253, 2):
            p = (frame - 193) / 60
            x = ((start - p * p * 260 - p * 40 + 45) % 90) - 45
            key(streak, 'location', frame, o + Vector((x, y if depth > 0 else y * 0.6, z)))
            key(streak, 'scale', frame, (0.3 + p * p * 11, 0.07, 0.07))
        visible(streak, 193, 252)
    cam = camera('warpcam', o + Vector((11, -17, 6)), o + Vector((0, 0, 0)), lens=34)
    cut(193, cam)


def shot_mars():
    o = Vector((2000, 0, 0))
    starfield(o, 200, 90, 9)
    island(o, 11, 4)
    rocks(o, 9, 13, spread=4)
    for location in ((2, 2, 0), (-4, 3, 0), (3, -4, 0)):
        pad(o + Vector(location))
    moon = voxel_planet(o + Vector((-22, 26, 4)), 3.2, 0.7, 31)
    key(moon, 'rotation_euler', 253, (0, 0, 0))
    key(moon, 'rotation_euler', 384, (0, 0, 0.8))

    crew = Crew(o + Vector((-6, -3, 0)))
    crew.face(math.radians(30))
    crew.walk(258, 282, o + Vector((-6, -3, 0)), o + Vector((-2.6, -1.4, 0)))
    crew.jump(286, 332, 4.2)  # Mars gravity: a long, high hop.

    machine = extractor(o + Vector((2, 2, 12)), 328, 384)
    key(machine, 'location', 300, o + Vector((2, 2, 16)))
    key(machine, 'location', 326, o + Vector((2, 2, 0.1)))
    visible(machine, 300, 384)
    burst(o + Vector((2, 2, 0.6)), 327, 3.7, PALE, 26, 41)
    for frame, seed in ((344, 42), (362, 43), (376, 44)):
        burst(o + Vector((2, 2, 2.4)), frame, 3.7, AMBER, 7, seed, 28)

    cam = iso_camera('marscam', o + Vector((0, 0, 1.8)), 27)
    key(cam.data, 'ortho_scale', 253, 30)
    key(cam.data, 'ortho_scale', 384, 22)
    cut(253, cam)


def shot_belt():
    o = Vector((3000, 0, 0))
    starfield(o, 300, 90, 17)
    island(o, 9, 6, underside=True)
    rocks(o, 6, 23)
    for location in ((-3, -3, 0), (3, 3, 0)):
        pad(o + Vector(location))
    harvester(o + Vector((2.5, -2.5, 0)), 385, 480)
    rnd = random.Random(29)
    for _ in range(46):
        side = rnd.choice((-1, 1))
        base = o + Vector((side * rnd.uniform(11, 22), rnd.uniform(-20, 24), rnd.uniform(-9, 9)))
        size = rnd.uniform(0.5, 2.4)
        rock = box(base, (size, size * 0.8, size * 0.9), rnd.choice((MID, DARK, LIGHT)))
        spin = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
        drift = Vector((rnd.uniform(-2, 2), rnd.uniform(-2, 2), rnd.uniform(-1, 1)))
        key(rock, 'rotation_euler', 385, (0, 0, 0))
        key(rock, 'rotation_euler', 480, spin * 2.4)
        key(rock, 'location', 385, base)
        key(rock, 'location', 480, base + drift)

    crew = Crew(o + Vector((-4, 1, 1.2)), jetpack=True)
    crew.face(math.radians(-20))
    for frame in range(385, 481, 4):
        p = (frame - 385) / 95
        lift = 1.2 + 2.6 * math.sin(p * math.pi) + 0.15 * math.sin(frame / 7)
        key(crew.root, 'location', frame, o + Vector((-4 + 5 * p, 1 - 2 * p, lift)))
    for frame, seed in ((404, 51), (432, 52), (460, 53)):
        burst(o + Vector((2.5, -2.5, 1.9)), frame, 0.35, TEAL, 10, seed, 44)

    cam = iso_camera('beltcam', o + Vector((0, 0, 0.5)), 26)
    key(cam.data, 'ortho_scale', 385, 22)
    key(cam.data, 'ortho_scale', 480, 28)
    cut(385, cam)


def setup_render(out):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.fps = FPS
    scene.frame_start, scene.frame_end = 1, SHOTS[-1][2]
    shading = scene.display.shading
    shading.light = 'STUDIO'
    shading.color_type = 'OBJECT'
    shading.show_shadows = True
    shading.shadow_intensity = 0.38
    shading.show_cavity = True
    shading.cavity_type = 'BOTH'
    scene.display.light_direction = (0.35, -0.45, 0.82)
    scene.display.render_aa = '8'
    scene.view_settings.view_transform = 'Standard'
    scene.world = bpy.data.worlds.new('sky')
    scene.world.color = linear('161a30')[:3]
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = out + '/f'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', required=True)
    parser.add_argument('--frames', help='comma separated frame numbers for a preview')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])

    bpy.ops.wm.read_factory_settings(use_empty=True)
    shot_space_and_title()
    shot_hub_and_lab()
    shot_warp()
    shot_mars()
    shot_belt()
    setup_render(args.out)

    scene = bpy.context.scene
    if args.frames:
        for number in (int(n) for n in args.frames.split(',')):
            scene.frame_set(number)
            for marker in sorted(scene.timeline_markers, key=lambda m: m.frame):
                if marker.frame <= number:
                    scene.camera = marker.camera
            scene.render.filepath = '%s/f%04d' % (args.out, number)
            bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(animation=True)


main()
