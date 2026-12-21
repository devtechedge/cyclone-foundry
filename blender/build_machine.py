# Cyclone Foundry - machine builder v2 (Blender 5.3.x headless)
"""Phase B visual rebuild: sophisticated machine, landscape, LOD variants.

Run:  blender -b --python blender/build_machine.py --python-exit-code 1
"""
import sys
import os
import math
import random

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (mat, add_box, add_cylinder, add_cone, revolve_profile,
                    tube_arc, add_sphere, obj_from_bmesh)

random.seed(20261221)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets", "glb")
SRC = os.path.join(ROOT, "assets", "source")
os.makedirs(OUT, exist_ok=True)
os.makedirs(SRC, exist_ok=True)


def _enable_gltf():
    try:
        bpy.ops.preferences.addon_enable(module="io_scene_gltf2")
    except Exception:
        pass


def export_glb(name, obj_names):
    bpy.ops.object.select_all(action="DESELECT")
    for n in obj_names:
        if n in bpy.data.objects:
            bpy.data.objects[n].select_set(True)
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_yup=True, export_materials="EXPORT", export_apply=True,
    )
    print(f"[export] {path}")


def _lod_copy(src_name, dst_name, ratio=0.5):
    """Duplicated decimated mesh for LOD exports."""
    src = bpy.data.objects.get(src_name)
    if src is None:
        return None
    dup = src.copy()
    dup.data = src.data.copy()
    dup.name = dst_name
    bpy.context.scene.collection.objects.link(dup)
    mod = dup.modifiers.new("dec", "DECIMATE")
    mod.ratio = ratio
    bpy.context.view_layer.objects.active = dup
    bpy.ops.object.modifier_apply(modifier="dec")
    return dup


# ============================================================ scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
coll = scene.collection

M = {}
M["steel_painted"] = mat("steel_painted", (0.16, 0.18, 0.22, 1), 0.52, 0.38)
M["steel_dark"] = mat("steel_dark", (0.08, 0.09, 0.11, 1), 0.68, 0.52)
M["bronze"] = mat("bronze", (0.55, 0.40, 0.19, 1), 0.30, 1.0)
M["brass_polished"] = mat("brass_polished", (0.82, 0.70, 0.44, 1), 0.12, 1.0)
M["copper_patina"] = mat("copper_patina", (0.34, 0.48, 0.43, 1), 0.48, 0.85)
M["canvas_sand"] = mat("canvas_sand", (0.70, 0.63, 0.49, 1), 0.92, 0.0)
M["concrete_pale"] = mat("concrete_pale", (0.70, 0.69, 0.66, 1), 0.96, 0.0)
M["water_dark"] = mat("water_dark", (0.04, 0.09, 0.11, 1), 0.08, 0.0,
                      transmission=0.45, ior=1.33)
M["glass_lamp"] = mat("glass_lamp", (0.90, 0.95, 1.0, 1), 0.05, 0.0,
                      transmission=0.8, clearcoat=1.0)
M["core_glow"] = mat("core_glow", (0.9, 0.55, 0.25, 1), 0.4, 0.0,
                     emissive=(1.0, 0.62, 0.28), strength=4.0)
M["beacon_red"] = mat("beacon_red", (0.8, 0.1, 0.05, 1), 0.4, 0.0,
                      emissive=(1.0, 0.10, 0.05), strength=3.5)
M["lamp_amber"] = mat("lamp_amber", (1.0, 0.75, 0.40, 1), 0.3, 0.0,
                      emissive=(1.0, 0.75, 0.40), strength=2.5)
M["grass_dark"] = mat("grass_dark", (0.16, 0.24, 0.12, 1), 1.0, 0.0)
M["stone_feld"] = mat("stone_feld", (0.48, 0.47, 0.43, 1), 0.95, 0.0)
M["mesa_grey"] = mat("mesa_grey", (0.40, 0.38, 0.36, 1), 1.0, 0.0)
M["flower_white"] = mat("flower_white", (0.95, 0.93, 0.86, 1), 0.85, 0.0)
M["flower_yellow"] = mat("flower_yellow", (0.95, 0.82, 0.35, 1), 0.85, 0.0)
M["flower_lilac"] = mat("flower_lilac", (0.72, 0.62, 0.80, 1), 0.85, 0.0)
M["soil_track"] = mat("soil_track", (0.32, 0.26, 0.19, 1), 1.0, 0.0)


def beam(p0, p1, radius, mat_name, seg=6):
    """Cylinder between two points."""
    p0 = Vector(p0); p1 = Vector(p1)
    mid = (p0 + p1) / 2
    length = (p1 - p0).length
    q = (p1 - p0).normalized().to_track_quat("Z", "Y")
    obj = add_cylinder(f"beam_{len(bpy.data.objects)}", radius, length,
                       tuple(mid), tuple(Euler(q.to_euler("XYZ"))),
                       mat_name, seg=seg)
    return obj


def rivet_ring(name, radius, z, count, r=0.07, ln=0.35, mat_name="brass_polished"):
    for i in range(count):
        ang = math.tau * i / count
        c, s = math.cos(ang), math.sin(ang)
        add_cylinder(f"{name}_riv_{i}", r, ln, (c * radius, s * radius, z),
                     (0, math.radians(90), ang), mat_name, seg=8)


def flange_ring(name, radius, z, thickness=0.6, depth=1.2, mat_name="bronze"):
    """Bolted flange ring around an axis."""
    add_cylinder(f"{name}_fl", radius, thickness, (0, 0, z), mat_name=mat_name, seg=48)
    rivet_ring(f"{name}_riv", radius - 0.35, z, 16, r=0.09, ln=0.4, mat_name="brass_polished")


# ============================================================ terrain v2
def build_terrain():
    N = 220
    SIZE = 440.0
    bm = bmesh.new()
    verts = []
    for ix in range(N):
        row = []
        for iy in range(N):
            x = -SIZE + 2 * SIZE * ix / (N - 1)
            y = -SIZE + 2 * SIZE * iy / (N - 1)
            r = math.hypot(x, y)
            # layered, ridged noise
            h = (math.sin(x * 0.011 + 2.1) * math.cos(y * 0.009) * 2.6
                 + math.sin(x * 0.031 + 0.7) * math.sin(y * 0.027) * 1.5
                 + abs(math.sin(x * 0.004) * math.cos(y * 0.005)) * 18.0
                 + math.sin(r * 0.02) * 1.6)
            if r < 64:
                h = -0.9 + (r / 64) * 1.2
            v = bm.verts.new((x, y, h))
            row.append(v)
        verts.append(row)
    bm.verts.ensure_lookup_table()
    for ix in range(N - 1):
        for iy in range(N - 1):
            i0 = verts[ix][iy]; i1 = verts[ix][iy + 1]
            i2 = verts[ix + 1][iy + 1]; i3 = verts[ix + 1][iy]
            bm.faces.new((i0, i1, i2, i3))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # vertex color per height/slope
    col = bm.loops.layers.color.new("Col")
    for f in bm.faces:
        n = f.normal
        slope = 1.0 - abs(n.z)
        avg_z = sum(v.co.z for v in f.verts) / len(f.verts)
        r = math.hypot(f.calc_center_median().x, f.calc_center_median().y)
        if r < 64:
            c = (0.48, 0.46, 0.42)
        elif slope > 0.35:
            c = (0.42, 0.36, 0.24)
        elif avg_z < 0.5:
            c = (0.16, 0.30, 0.14)
        else:
            c = (0.24, 0.31, 0.16)
        # patchy variation
        vx, vy = f.calc_center_median().x, f.calc_center_median().y
        jitter = 0.03 * (math.sin(vx * 0.7 + vy * 0.5) * 0.5 + 0.5)
        c = (min(1, c[0] + jitter), min(1, c[1] + jitter * 0.6), min(1, c[2] + jitter * 0.4))
        for l in f.loops:
            l[col] = (c[0], c[1], c[2], 1.0)
    return obj_from_bmesh("terrain", bm, coll, "grass_dark")


build_terrain()
add_cylinder("pad", 60, 1.2, (0, 0, -0.9), mat_name="concrete_pale", seg=128)

# distant geographic features
add_cone("mesa_a", 150, 6, 120, (650, -260, 10), mat_name="mesa_grey", seg=48)
add_cone("mesa_b", 95, 4, 75, (-760, 80, 8), mat_name="mesa_grey", seg=40)
add_cone("mesa_c", 70, 3, 55, (120, 800, 6), mat_name="mesa_grey", seg=36)
add_cone("mesa_d", 55, 3, 45, (-520, -620, 6), mat_name="mesa_grey", seg=36)

# dirt tracks to towers
def build_tracks():
    bm = bmesh.new()
    for k in range(4):
        ang = math.tau * k / 4 + math.pi / 4
        dirx, diry = math.cos(ang), math.sin(ang)
        start = (dirx * 66, diry * 66)
        pts = [Vector((start[0] + dirx * t, start[1] + diry * t, -0.08))
               for t in (0, 12, 26, 42, 60)]
        # gentle bends
        for i in range(1, len(pts) - 1):
            pts[i].x += (math.sin(i * 2.1 + k) * 3.0)
            pts[i].y += (math.cos(i * 1.7 + k * 2.0) * 3.0)
        W = 2.6
        for i in range(len(pts) - 1):
            a = pts[i]; b = pts[i + 1]
            d = (b - a).normalized()
            side = Vector((-d.y, d.x, 0))
            q0 = a - side * W; q1 = a + side * W
            q2 = b + side * W; q3 = b - side * W
            v0 = bm.verts.new(q0); v1 = bm.verts.new(q1)
            v2 = bm.verts.new(q2); v3 = bm.verts.new(q3)
            bm.faces.new((v0, v1, v2, v3))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj_from_bmesh("tracks", bm, coll, "soil_track")


build_tracks()

# ============================================================ decorative scatter meshes
def build_flower():
    bm = bmesh.new()
    # stem
    bm.verts.new((0, 0, 0)); bm.verts.new((0.02, 0.02, 0.5)); bm.verts.new((-0.02, 0.02, 0.5))
    bm.faces.new(tuple(bm.verts))
    # petals
    for k in range(5):
        a = math.tau * k / 5
        c, s = math.cos(a), math.sin(a)
        bx, by = c * 0.05, s * 0.05
        v0 = bm.verts.new((bx - 0.035, by, 0.5))
        v1 = bm.verts.new((bx + 0.035, by, 0.5))
        v2 = bm.verts.new((c * 0.17, s * 0.17, 0.64))
        bm.faces.new((v0, v1, v2))
    ctr = bm.verts.new((0, 0, 0.56))
    c1 = bm.verts.new((0.03, 0, 0.56))
    c2 = bm.verts.new((0, 0.03, 0.56))
    bm.faces.new((ctr, c1, c2))
    obj_from_bmesh("flower", bm, coll, "flower_white")


def build_stone():
    bm = bmesh.new()
    rnd = random.Random(7)
    for i in range(8):
        a = math.tau * i / 8 + rnd.uniform(-0.2, 0.2)
        z = rnd.uniform(0.05, 0.42)
        rr = rnd.uniform(0.25, 0.6)
        bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, z))
    bm.verts.new((0, 0, 0))
    bm.verts.ensure_lookup_table()
    for i in range(8):
        j = (i + 1) % 8
        bm.faces.new((bm.verts[i], bm.verts[j], bm.verts[8]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj_from_bmesh("stone", bm, coll, "stone_feld")


build_flower()
build_stone()

# ============================================================ ring segment v2
def build_ring_segment():
    a0 = -math.radians(7.5)
    a1 = math.radians(7.5)
    # main rails with flange profiles
    tube_arc("seg_rail_o", 48, 0.62, a0, a1, "steel_painted", seg=9, tube_seg=12)
    tube_arc("seg_rail_m", 44, 0.5, a0, a1, "steel_painted", seg=9, tube_seg=10)
    tube_arc("seg_rail_i", 40, 0.56, a0, a1, "steel_painted", seg=9, tube_seg=10)
    # Warren truss diagonals and verticals in three planes
    for k in range(7):
        ang = a0 + (a1 - a0) * k / 6
        c, s = math.cos(ang), math.sin(ang)
        # vertical plane between mid and outer
        beam((c * 44, s * 44, -0.5), (c * 48, s * 48, -0.5), 0.18, "steel_dark")
        beam((c * 44, s * 44, 3.4), (c * 48, s * 48, 3.4), 0.18, "steel_dark")
        # diagonal lacing (two planes)
        phase = 1 if k % 2 else -1
        beam((c * 44, s * 44, -0.5), (c * 48, s * 48, 3.4), 0.16, "steel_dark")
        beam((c * 48, s * 48, -0.5), (c * 44, s * 44, 3.4), 0.16, "steel_dark")
        # inner-mid cross ties
        beam((c * 40, s * 40, -0.5), (c * 44, s * 44, 1.4), 0.15, "steel_dark")
        beam((c * 40, s * 40, 3.4), (c * 44, s * 44, 1.4), 0.15, "steel_dark")
        # radial girder pairs
        beam((c * 40, s * 40, 1.2), (c * 48, s * 48, 1.2), 0.26, "steel_painted")
        beam((c * 40, s * 40, 1.8), (c * 48, s * 48, 1.8), 0.26, "steel_painted")
        # top chord
        beam((c * 44, s * 44, 3.5), (c * 48, s * 48, 3.5), 0.2, "steel_dark")
    # gusset plates at joints
    for k in (0, 3, 6):
        ang = a0 + (a1 - a0) * k / 6
        c, s = math.cos(ang), math.sin(ang)
        add_cylinder(f"seg_gusset_{k}", 0.9, 0.25, (c * 46, s * 46, 1.4),
                     (0, 0, ang), "bronze", seg=12)
    # rivets along outer rail top
    rivet_ring(f"seg_riv", 48, 3.3, 10, r=0.06, ln=0.3, mat_name="brass_polished")


build_ring_segment()

# ============================================================ inner wheel v2
def build_inner_wheel():
    for k in range(16):
        ang = math.tau * k / 16
        c, s = math.cos(ang), math.sin(ang)
        # girder with web + flanges
        add_box(f"spoke_{k}", (0.55, 28.0, 1.3),
                (c * 22, s * 22, 0.35), (0, 0, ang), "steel_painted")
        add_box(f"spoke_web_{k}", (0.16, 27.0, 0.8),
                (c * 22, s * 22, 0.35), (0, 0, ang), "steel_dark")
        # hub flange with bolts
        flange_ring(f"spoke_hubfl_{k}", 8.6, 0.0, thickness=0.7, depth=1.2)
        # outer collar with rivets
        add_cylinder(f"spoke_collar_{k}", 1.15, 1.0, (c * 38, s * 38, 0.0),
                     (0, 0, ang), "copper_patina", seg=14)
        rivet_ring(f"spoke_criv_{k}", 38.5, 0.0, 8, r=0.07, ln=0.32,
                   mat_name="brass_polished")
    tube_arc("wheel_rim_mid", 22, 0.42, 0, math.tau, "steel_dark", seg=64, tube_seg=10)
    tube_arc("wheel_rim_edge", 38, 0.5, 0, math.tau, "steel_dark", seg=80, tube_seg=10)
    # station ring walkway between mid and edge
    tube_arc("wheel_walkway", 30, 0.28, 0, math.tau, "steel_dark", seg=72, tube_seg=8)


build_inner_wheel()

# ============================================================ hub v2 (turbine housing)
def build_hub():
    # lower turbine housing with finned stages
    revolve_profile("hub_body", [
        (0.0, 0.0), (4.8, 0.4), (6.2, 1.0), (6.6, 1.9),
        (6.2, 2.6), (5.4, 3.2), (5.6, 4.4), (6.8, 5.2),
        (7.0, 6.2), (6.2, 6.9), (5.2, 7.6), (5.4, 8.8),
        (6.4, 9.6), (6.4, 10.6), (5.6, 11.3), (4.2, 11.8),
        (3.0, 12.4), (2.0, 13.2), (2.0, 14.0), (0.0, 14.6),
    ], seg=72, mat_name="bronze")
    # stage fins
    for stage, z0, z1 in ((0, 1.5, 2.6), (1, 5.4, 6.8), (2, 9.4, 10.6)):
        for f in range(18):
            ang = math.tau * f / 18
            c, s = math.cos(ang), math.sin(ang)
            add_box(f"hub_fin_{stage}_{f}", (0.16, 0.62, z1 - z0),
                    (c * 6.35, s * 6.35, (z0 + z1) / 2), (0, 0, ang),
                    "copper_patina")
    # intake grate ring
    tube_arc("hub_grate", 5.4, 0.3, 0, math.tau, "steel_dark", seg=48, tube_seg=8)
    # flange rings with bolts
    flange_ring("hub_flang1", 6.9, 0.8)
    flange_ring("hub_flang2", 6.9, 7.0)
    flange_ring("hub_flang3", 6.5, 12.6)
    # core glow behind glass ring
    add_sphere("hub_core", 3.1, (0, 0, 6.4), "core_glow", seg=40)
    tube_arc("hub_core_cage", 4.4, 0.18, 0, math.tau, "brass_polished", seg=48, tube_seg=8)
    add_sphere("hub_core_dome", 3.6, (0, 0, 6.4), "glass_lamp", seg=32)
    # lamp ring
    for k in range(12):
        ang = math.tau * k / 12
        c, s = math.cos(ang), math.sin(ang)
        add_sphere(f"hub_lamp_{k}", 0.34, (c * 6.3, s * 6.3, 11.2),
                   "lamp_amber", seg=12)
    # top bearing housing + axle
    add_cylinder("hub_axle", 0.8, 5.0, (0, 0, 16.6), mat_name="steel_dark", seg=16)
    rivet_ring("hub_axle_riv", 2.4, 16.2, 10, r=0.08, ln=0.4)
    # exhaust stator stator blades around upper housing
    for f in range(24):
        ang = math.tau * f / 24
        c, s = math.cos(ang), math.sin(ang)
        add_box(f"hub_stator_{f}", (0.22, 1.4, 0.35),
                (c * 5.4, s * 5.4, 14.8), (0, 0, ang), "steel_dark")


build_hub()

# counterweight arms v2
def build_counterweights():
    for k in range(2):
        ang = math.pi * k
        c, s = math.cos(ang), math.sin(ang)
        # open truss arm
        for off in (-3, 0, 3):
            add_box(f"cw_chord_{k}_{off}", (0.35, 26.0, 0.4),
                    (c * 13, s * 13, 17.8 + off * 0.35), (0, 0, ang), "steel_dark")
        for i in range(6):
            t = i / 5
            x = -13 + 26 * t
            beam((c * x - s * 1.1, s * x + c * 1.1, 17.8 + 1.0),
                 (c * x + s * 1.1, s * x - c * 1.1, 17.8 - 1.0),
                 0.12, "steel_dark")
        # counterweight with meridians
        add_sphere(f"cw_ball_{k}", 2.2, (c * 26, s * 26, 17.8), "bronze", seg=24)
        for m in range(4):
            ma = math.tau * m / 4
            add_cylinder(f"cw_mer_{k}_{m}", 2.25, 0.1,
                         (c * 26, s * 26, 17.8),
                         (0, 0, ang + ma), "brass_polished", seg=12)


build_counterweights()

# ============================================================ vane v2 (airfoil)
def build_vane():
    bm = bmesh.new()
    # NACA-ish loft across 8 stations with taper + twist
    stations = 8
    span = 4.0
    chord0, chord1 = 2.6, 1.9
    twist = math.radians(4.0)
    rows = []
    for i in range(stations + 1):
        t = i / stations
        z = -span + 2 * span * t
        chord = chord0 * (1 - t) + chord1 * t
        ang = twist * t
        # cambered airfoil
        pts = []
        NPROF = 14
        for j in range(NPROF + 1):
            u = j / NPROF
            # half thickness distribution
            th = 0.12 * (0.2969 * math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4)
            camber = 0.06 * math.sin(math.pi * u)
            x = (u - 0.5) * chord
            y = camber * chord * 0.5
            pts.append(Vector((x, y + th * chord * 0.5, z)))
        for j in range(NPROF + 1):
            u = 1 - j / NPROF
            th = 0.12 * (0.2969 * math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4)
            camber = 0.06 * math.sin(math.pi * u)
            x = (u - 0.5) * chord
            y = camber * chord * 0.5
            pts.append(Vector((x, y - th * chord * 0.5, z)))
        pts.append(pts[0])
        row = [bm.verts.new(p) for p in pts]
        if i > 0:
            for j in range(len(row) - 1):
                v0 = rows[i - 1][j]; v1 = rows[i - 1][j + 1]
                v2 = row[j + 1]; v3 = row[j]
                bm.faces.new((v0, v1, v2, v3))
        rows.append(row)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj_from_bmesh("vane_airfoil", bm, coll, "steel_painted")
    # skeleton ribs visible at root/tip
    for z in (-4.05, -2.6, 2.6, 4.05):
        add_cylinder(f"vane_rib_{z}", 0.09, 2.0, (0, 0, z),
                     (0, math.radians(90), 0), "steel_dark", seg=6)
    # shaft with pivot hub
    add_cylinder("vane_shaft", 0.26, 10.4, (0, 0, 0), (0, 0, 0),
                 "bronze", seg=12)
    add_cylinder("vane_pivot", 0.5, 1.2, (0, 0, 0), (0, 0, 0),
                 "brass_polished", seg=10)
    # tip cap + rivets along leading edge
    add_cylinder("vane_cap_tip", 0.6, 0.5, (0, 0, 4.45), (0, 0, 0),
                 "copper_patina", seg=10)
    add_cylinder("vane_cap_root", 0.6, 0.5, (0, 0, -4.45), (0, 0, 0),
                 "copper_patina", seg=10)
    for i in range(11):
        z = -4 + i * 0.8
        add_cylinder(f"vane_riv_{i}", 0.05, 0.2, (0.9, 0, z),
                     (0, math.radians(90), 0), "brass_polished", seg=6)


build_vane()

# ============================================================ tower v2
def build_tower():
    top = 70.0
    base_r = 4.6
    # four lattice legs with diagonal lacings
    for k in range(4):
        ang = math.pi / 4 + math.pi / 2 * k
        c, s = math.cos(ang), math.sin(ang)
        add_cylinder(f"tw_leg_{k}", 0.62, top - 2,
                     (c * base_r * 0.75, s * base_r * 0.75, top / 2),
                     mat_name="steel_painted", seg=12)
        # lacing between adjacent legs
    for lvl in range(12):
        z = 5 + lvl * 5.6
        for k in range(4):
            ang = math.pi / 4 + math.pi / 2 * k
            nxt = math.pi / 4 + math.pi / 2 * ((k + 1) % 4)
            p0 = (math.cos(ang) * base_r * 0.75, math.sin(ang) * base_r * 0.75, z)
            p1 = (math.cos(nxt) * base_r * 0.75, math.sin(nxt) * base_r * 0.75, z + 3.0)
            beam(p0, p1, 0.14, "steel_dark")
            p2 = (math.cos(nxt) * base_r * 0.75, math.sin(nxt) * base_r * 0.75, z)
            p3 = (math.cos(ang) * base_r * 0.75, math.sin(ang) * base_r * 0.75, z + 3.0)
            beam(p2, p3, 0.14, "steel_dark")
    # service platforms at 3 levels with railing
    for z in (20, 40, 60):
        add_cylinder(f"tw_plat_{z}", 4.2, 0.6, (0, 0, z), mat_name="steel_dark", seg=20)
        for k in range(12):
            ang = math.tau * k / 12
            c, s = math.cos(ang), math.sin(ang)
            add_cylinder(f"tw_railpost_{z}_{k}", 0.09, 1.1,
                         (c * 4.0, s * 4.0, z + 0.35), mat_name="steel_dark", seg=6)
        tube_arc(f"tw_rail_{z}", 4.0, 0.07, 0, math.tau, "steel_dark", seg=36, tube_seg=6, loc=(0, 0, z + 0.9))
    # top platform
    add_box("tw_plat_top", (10.0, 10.0, 0.9), (0, 0, top - 0.45), mat_name="steel_dark")
    # lantern frame + mast + beacon
    for k in range(4):
        ang = math.pi / 4 + math.pi / 2 * k
        c, s = math.cos(ang), math.sin(ang)
        add_cylinder(f"tw_lantern_{k}", 0.16, 7.5, (c * 2.2, s * 2.2, top + 3.6),
                     mat_name="steel_dark", seg=6)
    add_cylinder("tw_mast", 0.26, 6.0, (0, 0, top + 3), mat_name="steel_dark", seg=8)
    add_sphere("tw_beacon", 0.85, (0, 0, top + 6.4), "beacon_red", seg=12)
    add_cylinder("tw_anemo", 0.13, 1.2, (0, 0, top + 6.1), mat_name="steel_dark", seg=6)
    for k in range(4):
        ang = math.tau * k / 4
        c, s = math.cos(ang), math.sin(ang)
        add_sphere(f"tw_anemo_cup_{k}", 0.36, (c * 1.2, s * 1.2, top + 6.7),
                   "brass_polished", seg=8)
    # pipe runs alongside tower
    for k in range(2):
        ang = math.pi / 2 * k
        c, s = math.cos(ang), math.sin(ang)
        beam((c * 3.6, s * 3.6, 0), (c * 3.6, s * 3.6, top - 2), 0.22, "copper_patina")


build_tower()

# ============================================================ plinth v2
def build_plinth():
    # stepped base
    add_box("plinth_base1", (18.0, 9.0, 1.0), (64, 26, 0.5), mat_name="concrete_pale")
    add_box("plinth_base2", (15.5, 7.6, 1.0), (64, 26, 1.5), mat_name="concrete_pale")
    add_box("plinth_slab", (14.0, 7.0, 0.9), (64, 26, 2.4), mat_name="bronze")
    add_box("plinth_back", (14.0, 1.2, 3.6), (64, 22.4, 4.2), mat_name="steel_painted")
    # instrument bay with dials
    for i, x in enumerate((57.5, 62.5, 65.5, 68.5, 71.5)):
        add_cylinder(f"plinth_dial_{i}", 1.55, 0.55, (x, 23.4, 4.6),
                     (math.radians(90), 0, 0), "brass_polished", seg=28)
        add_cylinder(f"plinth_dialdot_{i}", 0.32, 0.45, (x, 23.4, 5.2),
                     (math.radians(90), 0, 0), "beacon_red", seg=12)
        rivet_ring(f"plinth_dialriv_{i}", 2.0, 4.6, 8, r=0.05, ln=0.2,
                   mat_name="steel_dark")
    # valve wheels with spokes
    for x in (53.0, 75.0):
        revolve_profile(f"plinth_valve_{x}", [
            (0.0, 0.0), (1.0, 0.0), (1.0, 0.35), (0.7, 0.6),
            (0.7, 1.2), (1.0, 1.45), (1.0, 1.8), (0.0, 1.8),
        ], seg=32, mat_name="bronze", loc=(x, 29.6, 2.6),
          rot_euler=(0, math.radians(90), 0))
        for sp in range(6):
            a = math.tau * sp / 6
            add_box(f"plinth_valve_spoke_{x}_{sp}", (0.14, 1.9, 0.3),
                    (x + math.cos(a) * 0.85, 29.6, 2.6 + math.sin(a) * 0.85),
                    (0, math.radians(90), a), "steel_dark")
    # lever bank
    for i, x in enumerate((59.5, 62.0, 64.5, 67.0, 69.5)):
        add_cylinder(f"plinth_lever_{i}", 0.13, 1.8, (x, 29.2, 3.2),
                     (math.radians(20), 0, 0), "steel_dark", seg=8)
        add_sphere(f"plinth_leverknob_{i}", 0.3,
                   (x - 0.62, 29.2, 4.4), "brass_polished", seg=10)
    # telegraph console
    add_box("plinth_tele", (4.2, 2.4, 1.0), (71.6, 26.0, 3.4), mat_name="steel_dark")
    for i in range(6):
        add_cylinder(f"plinth_key_{i}", 0.15, 0.55,
                     (71.6 + (i - 2.5) * 0.58, 26.5, 4.1),
                     mat_name="brass_polished", seg=8)
    # overhead conduit to machine with flanges
    pts = [Vector((58, 22, 4.8)), Vector((40, 16, 7)), Vector((24, 9, 8)), Vector((0, 0, 9.5))]
    for i in range(len(pts) - 1):
        beam(pts[i], pts[i + 1], 0.42, "steel_dark", seg=10)
        flange_ring(f"plinth_conduit_fl{i}", 0.9, (pts[i].z + pts[i + 1].z) / 2, thickness=0.35, depth=0.9)


build_plinth()

# ============================================================ yard v2
def build_yard():
    add_cone("yard_tent", 5.4, 0.4, 5.6, (86, 21, 2.8), mat_name="canvas_sand", seg=4)
    add_cylinder("yard_tent_pole", 0.16, 6.4, (86, 21, 3.2), mat_name="steel_dark", seg=6)
    for i, (x, y, z, s) in enumerate([
            (79, 31, 0.9, 1.7), (82.5, 32, 0.9, 1.5), (80.5, 33.5, 0.8, 1.5),
            (83.5, 29.5, 0.8, 1.3), (77, 32.5, 0.7, 1.3), (84.5, 34, 0.6, 1.1)]):
        add_box(f"yard_crate_{i}", (s, s, s), (x, y, z), mat_name="stone_feld")
        # planks
        for p in range(3):
            add_box(f"yard_crate_plank_{i}_{p}", (s * 1.02, s * 0.22, 0.06),
                    (x, y - s * 0.3 + p * s * 0.3, z + s * 0.5),
                    mat_name="stone_feld")
    for i, (x, y) in enumerate(((75, 34.5), (76.8, 35), (78.4, 34.2), (74, 36), (77.5, 36.2))):
        add_cylinder(f"yard_barrel_{i}", 0.82, 1.55, (x, y, 0.78),
                     mat_name="copper_patina", seg=16)
        rivet_ring(f"yard_barrel_riv_{i}", 0.85, 0.78, 6, r=0.05, ln=0.18)
    add_box("yard_pallet", (3.4, 2.6, 0.32), (88, 28, 0.16), mat_name="stone_feld")
    # fuel drums + hose coil hint
    add_cylinder("yard_hose", 0.5, 3.0, (73.5, 32, 0.6), (0, math.radians(90), 0.6), "steel_dark", seg=8)


build_yard()

# ============================================================ moat + waterwheel v2
def build_moat():
    add_cylinder("moat_outer", 61.0, 3.0, (0, 0, -1.5), mat_name="concrete_pale", seg=128)
    add_cylinder("moat_inner", 54.0, 3.0, (0, 0, -1.5), mat_name="concrete_pale", seg=128)
    add_cylinder("moat_water", 57.5, 0.4, (0, 0, -0.85), mat_name="water_dark", seg=128)
    ang = math.radians(30)
    c, s = math.cos(ang), math.sin(ang)
    wx, wy = c * 58.5, s * 58.5
    add_cylinder("wheel_axle", 0.55, 7.5, (wx, wy, 3.6),
                 (0, math.radians(90), ang), "steel_dark", seg=10)
    # wheel rim + spokes + buckets
    add_cylinder("wheel_rim", 0.35, 4.0, (wx, wy, 3.6),
                 (0, math.radians(90), ang), "steel_dark", seg=10)
    for k in range(12):
        a = math.tau * k / 12
        bx = wx + math.cos(a) * 4.0
        by = wy + math.sin(a) * 4.0
        add_box(f"wheel_bucket_{k}", (1.7, 1.0, 1.2), (bx, by, 3.6 + math.sin(a) * 0.6),
                (0, 0, a), "bronze")
        add_box(f"wheel_spoke_{k}", (0.25, 0.25, 3.8), (wx, wy, 3.6),
                (0, math.radians(90), a), "steel_dark")
    # paddle board
    add_box("wheel_paddle", (2.4, 0.5, 3.6), (wx, wy, 3.6),
            (0, math.radians(90), ang), "steel_dark")
    for i in range(4):
        a = ang + math.radians(90) + i * math.radians(90)
        add_box(f"wheel_spoke2_{i}", (0.2, 0.2, 4.2), (wx, wy, 3.6),
                (0, math.radians(90), a), "steel_dark")
    add_cylinder("wheel_leg_a", 0.55, 7.5, (wx - 3.6, wy + 2.1, 3.0),
                 (0, math.radians(25), ang), "steel_dark", seg=8)
    add_cylinder("wheel_leg_b", 0.55, 7.5, (wx + 3.6, wy - 2.1, 3.0),
                 (0, math.radians(25), ang), "steel_dark", seg=8)
    add_box("wheel_chute", (5.4, 1.3, 0.9), (wx - 6.2, wy, 2.7),
            (0, math.radians(-12), ang), "concrete_pale")


build_moat()

# ============================================================ grass blade
def build_grass_blade():
    bm = bmesh.new()
    bm.verts.new((0.0, 0.0, 0.0))
    bm.verts.new((0.09, 0.0, 0.0))
    bm.verts.new((0.11, 0.02, 0.45))
    bm.verts.new((0.01, 0.03, 0.48))
    bm.faces.new(tuple(bm.verts))
    obj_from_bmesh("grass_blade", bm, coll, "grass_dark")


build_grass_blade()

# ============================================================ save + LOD + exports
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRC, "cyclone_scene.blend"))
_enable_gltf()

# LOD variants
_lod_copy("terrain", "terrain_lod", ratio=0.55)
_lod_copy("seg_rail_o", "seg_rail_o_lod", ratio=0.5)
_lod_copy("tw_leg_0", "tw_leg_0_lod", ratio=0.5)

export_glb("terrain", ["terrain", "pad", "mesa_a", "mesa_b", "mesa_c", "mesa_d", "tracks"])
export_glb("terrain_lod", ["terrain_lod"])
export_glb("wheel_segment", [o.name for o in bpy.data.objects if o.name.startswith("seg_") and "_lod" not in o.name])
export_glb("wheel_segment_lod", ["seg_rail_o_lod"])
export_glb("spokes_wheel", [o.name for o in bpy.data.objects
                            if o.name.startswith(("spoke_", "wheel_rim", "wheel_walkway"))])
export_glb("hub", [o.name for o in bpy.data.objects if o.name.startswith("hub_")])
export_glb("counterweights", [o.name for o in bpy.data.objects if o.name.startswith("cw_")])
export_glb("vane", [o.name for o in bpy.data.objects if o.name.startswith("vane_")])
export_glb("tower", [o.name for o in bpy.data.objects if o.name.startswith("tw_") and "_lod" not in o.name])
export_glb("tower_lod", ["tw_leg_0_lod"])
export_glb("plinth", [o.name for o in bpy.data.objects if o.name.startswith("plinth_")])
export_glb("yard", [o.name for o in bpy.data.objects if o.name.startswith("yard_")])
export_glb("moat", [o.name for o in bpy.data.objects if o.name.startswith(("moat_", "wheel_"))])
export_glb("grass_blade", ["grass_blade"])
export_glb("flower", ["flower"])
export_glb("stone", ["stone"])

print("[done] ALL GLB EXPORTS COMPLETE")
