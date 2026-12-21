# Cyclone Foundry - machine builder (Blender 5.3.x headless)
"""Builds the full hero scene procedurally and exports GLB assets.

Run:  blender -b --python blender/build_machine.py --python-exit-code 1
"""
import sys
import os
import math

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (mat, add_box, add_cylinder, add_cone, revolve_profile,
                    tube_arc, add_sphere)
import common as common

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
    """Export selected objects by name to GLB."""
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

# ============================================================ scene state
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
coll = scene.collection

# ============================================================ materials
M = {}
M["steel_painted"] = mat("steel_painted", (0.16, 0.18, 0.22, 1), 0.55, 0.35)
M["steel_dark"] = mat("steel_dark", (0.08, 0.09, 0.11, 1), 0.7, 0.5)
M["bronze"] = mat("bronze", (0.58, 0.42, 0.20, 1), 0.32, 1.0)
M["brass_polished"] = mat("brass_polished", (0.85, 0.72, 0.45, 1), 0.12, 1.0)
M["copper_patina"] = mat("copper_patina", (0.36, 0.50, 0.45, 1), 0.5, 0.8)
M["canvas_sand"] = mat("canvas_sand", (0.72, 0.65, 0.50, 1), 0.9, 0.0)
M["concrete_pale"] = mat("concrete_pale", (0.72, 0.71, 0.68, 1), 0.95, 0.0)
M["water_dark"] = mat("water_dark", (0.05, 0.10, 0.12, 1), 0.08, 0.0,
                      transmission=0.5, ior=1.33)
M["glass_lamp"] = mat("glass_lamp", (0.9, 0.95, 1.0, 1), 0.05, 0.0,
                      transmission=0.8, clearcoat=1.0)
M["core_glow"] = mat("core_glow", (0.9, 0.55, 0.25, 1), 0.4, 0.0,
                     emissive=(1.0, 0.62, 0.28), strength=4.0)
M["beacon_red"] = mat("beacon_red", (0.8, 0.1, 0.05, 1), 0.4, 0.0,
                      emissive=(1.0, 0.10, 0.05), strength=3.5)
M["lamp_amber"] = mat("lamp_amber", (1.0, 0.75, 0.40, 1), 0.3, 0.0,
                      emissive=(1.0, 0.75, 0.40), strength=2.5)
M["grass_dark"] = mat("grass_dark", (0.16, 0.24, 0.12, 1), 1.0, 0.0)
M["stone_feld"] = mat("stone_feld", (0.50, 0.49, 0.45, 1), 0.95, 0.0)
M["mesa_grey"] = mat("mesa_grey", (0.42, 0.40, 0.38, 1), 1.0, 0.0)

# ============================================================ terrain
def build_terrain():
    # high-res grass field with soft rolling displacement
    bm = __import__("bmesh").new()
    N = 168
    SIZE = 420.0
    for ix in range(N):
        for iy in range(N):
            x = -SIZE + 2 * SIZE * ix / (N - 1)
            y = -SIZE + 2 * SIZE * iy / (N - 1)
            r = math.hypot(x, y)
            h = (math.sin(x * 0.012) * math.cos(y * 0.010) * 2.2
                 + math.sin(x * 0.05 + 1.3) * math.sin(y * 0.045) * 0.9
                 + math.sin(r * 0.02) * 1.4)
            if r < 62:
                h = -0.9 + (r / 62) * 1.4  # sunken yard seems center
            bm.verts.new((x, y, h))
    bm.verts.ensure_lookup_table()
    for ix in range(N - 1):
        for iy in range(N - 1):
            i0 = ix * N + iy
            i1 = i0 + 1
            i2 = i0 + N
            i3 = i2 + 1
            bm.faces.new((bm.verts[i0], bm.verts[i1],
                          bm.verts[i3], bm.verts[i2]))
    bmesh = __import__("bmesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = common.obj_from_bmesh("terrain", bm, coll, "grass_dark")
    return obj

build_terrain()

# concrete pad under machine
add_cylinder("pad", 60, 1.0, (0, 0, -0.75), mat_name="concrete_pale", seg=128)

# mesa background silhouettes
add_cone("mesa_a", 140, 8, 90, (620, -240, 8), mat_name="mesa_grey", seg=48)
add_cone("mesa_b", 90, 5, 60, (-720, 60, 6), mat_name="mesa_grey", seg=40)

# ============================================================ outer ring segment
def build_ring_segment():
    a0 = -math.radians(7.5)
    a1 = math.radians(7.5)
    # rails
    tube_arc("seg_rail_o", 48, 0.55, a0, a1, "steel_painted", seg=8, tube_seg=10)
    tube_arc("seg_rail_m", 44, 0.45, a0, a1, "steel_painted", seg=8, tube_seg=8)
    tube_arc("seg_rail_i", 40, 0.5, a0, a1, "steel_painted", seg=8, tube_seg=8)
    # radial struts + diagonals
    for k in range(6):
        ang = a0 + (a1 - a0) * k / 5
        c, s = math.cos(ang), math.sin(ang)
        # vertical structural beam between radii
        for r0, r1 in ((40, 44), (44, 48)):
            mid = (r0 + r1) / 2
            ln = r1 - r0
            add_box(f"seg_strut_{k}_{int(r0)}", (0.28, ln, 0.9),
                    (c * mid, s * mid, 0.0), (0, 0, ang),
                    "steel_dark")
        # cross brace (diagonal)
        add_cylinder(f"seg_diag_{k}", 0.14, 6.4,
                     (c * 44, s * 44, 1.6), (math.radians(45), 0, ang),
                     "steel_dark", seg=8)
        # top chord
        add_cylinder(f"seg_top_{k}", 0.16, 8.0,
                     (c * 44, s * 44, 3.0), (0, 0, ang),
                     "steel_dark", seg=8)
    # ring node plates
    for k in (0, 5):
        ang = a0 + (a1 - a0) * k / 5
        c, s = math.cos(ang), math.sin(ang)
        add_cylinder(f"seg_node_{k}", 1.1, 1.4, (c * 44, s * 44, 0.0),
                     (0, 0, ang), "bronze", seg=16)

build_ring_segment()

# ============================================================ inner wheel + spokes
def build_inner_wheel():
    for k in range(16):
        ang = math.tau * k / 16
        c, s = math.cos(ang), math.sin(ang)
        # main spoke girder
        add_box(f"spoke_{k}", (0.7, 28.0, 1.15),
                (c * 22, s * 22, 0.35), (0, 0, ang), "steel_painted")
        # lower flange plate near hub
        add_cylinder(f"spoke_hub_{k}", 1.6, 0.8, (c * 8.5, s * 8.5, -0.2),
                     (0, 0, ang), "bronze", seg=14)
        # outer collar where vane mounts
        add_cylinder(f"spoke_collar_{k}", 1.0, 0.9, (c * 38, s * 38, 0.0),
                     (0, 0, ang), "copper_patina", seg=12)
    # mid rim ring (thin torus)
    bm = __import__("bmesh").new()
    bmesh = __import__("bmesh")
    tube_arc("wheel_rim_mid", 22, 0.35, 0, math.tau, "steel_dark",
             seg=64, tube_seg=8)
    tube_arc("wheel_rim_edge", 38, 0.42, 0, math.tau, "steel_dark",
             seg=72, tube_seg=8)

build_inner_wheel()

# ============================================================ hub
def build_hub():
    # bronze housing body (lathe)
    revolve_profile("hub_body", [
        (0.0, 0.0), (4.6, 0.6), (5.4, 1.4), (5.4, 2.6),
        (4.4, 3.4), (4.0, 4.8), (4.4, 6.2), (5.6, 7.0),
        (5.6, 8.2), (4.8, 9.0), (3.2, 9.6), (2.4, 10.4),
        (2.4, 11.2), (1.4, 11.8), (0.0, 12.2),
    ], seg=64, mat_name="bronze")
    # inner reaction core (glowing)
    add_sphere("hub_core", 3.0, (0, 0, 5.4), "core_glow", seg=40)
    # outer cage bands over core
    for z, r in ((5.4, 4.6), (5.4, 5.0), (5.4, 4.4)):
        tube_arc(f"hub_cage_{z}", r, 0.18, 0, math.tau, "brass_polished",
                 seg=48, tube_seg=8)
    # lamp ring
    for k in range(12):
        ang = math.tau * k / 12
        c, s = math.cos(ang), math.sin(ang)
        add_sphere(f"hub_lamp_{k}", 0.32, (c * 5.6, s * 5.6, 8.6),
                   "lamp_amber", seg=12)
    # top lantern dome
    add_sphere("hub_dome", 2.6, (0, 0, 15.6), "glass_lamp", seg=32)
    add_cylinder("hub_dome_rim", 2.6, 0.5, (0, 0, 14.4),
                 mat_name="brass_polished", seg=40)
    # axle stub up
    add_cylinder("hub_axle", 0.55, 4.0, (0, 0, 17.6), mat_name="steel_dark",
                 seg=16)

build_hub()

# counterweight arms (separate rotating group)
def build_counterweights():
    for k in range(2):
        ang = math.pi * k
        c, s = math.cos(ang), math.sin(ang)
        add_box(f"cw_arm_{k}", (0.5, 26.0, 0.5),
                (c * 13, s * 13, 17.8), (0, 0, ang), "steel_dark")
        add_sphere(f"cw_ball_{k}", 2.2, (c * 26, s * 26, 17.8), "bronze",
                   seg=20)

build_counterweights()

# ============================================================ vane
def build_vane():
    # airfoil-ish panel along Y, pivot at origin
    bm = __import__("bmesh").new()
    bmesh = __import__("bmesh")
    half = 4.0
    w = 1.7
    # panel
    bm.verts.new((w, -half, -0.1))
    bm.verts.new((w, half, -0.1))
    bm.verts.new((-w, half, 0.15))
    bm.verts.new((-w, -half, 0.15))
    bm.faces.new(tuple(bm.verts))
    # frame edges
    add_box("vane_frame", (0.12, 8.0, 0.35), (0, 0, 0), (0, 0, 0),
            "steel_dark")
    # shaft along Y
    add_cylinder("vane_shaft", 0.28, 10.0, (0, 0, 0), (0, 0, 0),
                 "bronze", seg=12)
    # end caps
    add_cylinder("vane_cap_a", 0.55, 0.8, (0, -4.9, 0), (0, 0, 0),
                 "bronze", seg=10)
    add_cylinder("vane_cap_b", 0.55, 0.8, (0, 4.9, 0), (0, 0, 0),
                 "bronze", seg=10)

build_vane()

# ============================================================ tower
def build_tower():
    top = 70.0
    base_r = 5.0
    add_cylinder("tw_leg_a", 0.55, top - 2, (base_r * 0.55, base_r * 0.55, top / 2),
                 (0, 0, 0), "steel_painted", seg=10)
    add_cylinder("tw_leg_b", 0.55, top - 2, (-base_r * 0.55, base_r * 0.55, top / 2),
                 (0, 0, 0), "steel_painted", seg=10)
    add_cylinder("tw_leg_c", 0.55, top - 2, (-base_r * 0.55, -base_r * 0.55, top / 2),
                 (0, 0, 0), "steel_painted", seg=10)
    add_cylinder("tw_leg_d", 0.55, top - 2, (base_r * 0.55, -base_r * 0.55, top / 2),
                 (0, 0, 0), "steel_painted", seg=10)
    # X-braces at 8 levels
    for lvl in range(9):
        z = 6 + lvl * 7.5
        for k in range(4):
            ang = math.pi / 4 * k
            c, s = math.cos(ang), math.sin(ang)
            add_cylinder(f"tw_brace_{lvl}_{k}", 0.16, 11.0,
                         (c * base_r * 0.55, s * base_r * 0.55, z),
                         (0, math.radians(60), ang), "steel_dark", seg=6)
    # top platform
    add_box("tw_plat", (9.0, 9.0, 0.8), (0, 0, top - 0.4),
            mat_name="steel_dark")
    # beacon mast + red beacon
    add_cylinder("tw_mast", 0.25, 6.0, (0, 0, top + 3), mat_name="steel_dark",
                 seg=8)
    add_sphere("tw_beacon", 0.8, (0, 0, top + 6.4), "beacon_red", seg=12)
    # anemometer
    add_cylinder("tw_anemo", 0.12, 1.2, (0, 0, top + 6.0),
                 mat_name="steel_dark", seg=6)
    for k in range(4):
        ang = math.tau * k / 4
        c, s = math.cos(ang), math.sin(ang)
        add_sphere("tw_anemo_cup_%d" % k, 0.35, (c * 1.2, s * 1.2, top + 6.6),
                   "brass_polished", seg=8)

build_tower()

# ============================================================ plinth console
def build_plinth():
    add_box("plinth_slab", (14.0, 7.0, 1.4), (64, 26, 0.7), mat_name="concrete_pale")
    add_box("plinth_back", (14.0, 1.0, 3.2), (64, 22.8, 2.6), mat_name="steel_painted")
    # three big dials
    for i, x in enumerate((58.5, 64.0, 69.5)):
        add_cylinder(f"plinth_dial_{i}", 1.7, 0.6, (x, 23.6, 3.9),
                     (math.radians(90), 0, 0), "brass_polished", seg=24)
        add_cylinder(f"plinth_dialdot_{i}", 0.35, 0.5, (x, 23.6, 4.6),
                     (math.radians(90), 0, 0), "beacon_red", seg=12)
    # valve wheels
    for x in (54.0, 74.0):
        revolve_profile(f"plinth_valve_{x}", [
            (0.0, 0.0), (0.9, 0.0), (0.9, 0.3), (0.7, 0.5),
            (0.7, 1.1), (0.9, 1.3), (0.9, 1.6), (0.0, 1.6),
        ], seg=32, mat_name="bronze", loc=(x, 29.4, 1.9),
          rot_euler=(0, math.radians(90), 0))
    # lever bank
    for i, x in enumerate((60.5, 63.0, 65.5, 68.0)):
        add_cylinder(f"plinth_lever_{i}", 0.12, 1.6, (x, 29.0, 2.4),
                     (math.radians(20), 0, 0), "steel_dark", seg=8)
        add_sphere(f"plinth_leverknob_{i}", 0.28,
                   (x - 0.55, 29.0, 3.6), "brass_polished", seg=10)
    # telegraph console
    add_box("plinth_tele", (4.0, 2.2, 0.9), (70.8, 26.0, 2.6), mat_name="steel_dark")
    for i in range(6):
        add_cylinder(f"plinth_key_{i}", 0.14, 0.5,
                     (70.8 + (i - 2.5) * 0.55, 26.4, 3.2),
                     mat_name="brass_polished", seg=8)
    # conduit to machine
    add_cylinder("plinth_conduit", 0.45, 62.0, (33, 13, 0.6),
                 (0, 0, math.atan2(-13, -33)), "steel_dark", seg=10)

build_plinth()

# ============================================================ yard props
def build_yard():
    # tent
    add_cone("yard_tent", 5.0, 0.4, 5.2, (84, 22, 2.6),
             mat_name="canvas_sand", seg=4)
    add_cylinder("yard_tent_pole", 0.15, 6.0, (84, 22, 3.0),
                 mat_name="steel_dark", seg=6)
    # crates
    for i, (x, y, z, s) in enumerate([
            (78, 30, 0.8, 1.6), (81, 31, 0.8, 1.4), (79, 32.5, 0.7, 1.4),
            (82, 29, 0.7, 1.2), (76, 31.5, 0.6, 1.2)]):
        add_box(f"yard_crate_{i}", (s, s, s), (x, y, z),
                mat_name="stone_feld")
    # barrels
    for i, (x, y) in enumerate(((75, 34), (76.5, 34.5), (78, 34))):
        add_cylinder(f"yard_barrel_{i}", 0.8, 1.5, (x, y, 0.75),
                     mat_name="copper_patina", seg=16)
    # pallets
    add_box("yard_pallet", (3.2, 2.4, 0.3), (87, 27, 0.15),
            mat_name="stone_feld")

build_yard()

# ============================================================ moat + waterwheel
def build_moat():
    # concrete annular channel (two rings)
    add_cylinder("moat_outer", 60.5, 2.6, (0, 0, -1.3),
                 mat_name="concrete_pale", seg=128)
    add_cylinder("moat_inner", 54.0, 2.6, (0, 0, -1.3),
                 mat_name="concrete_pale", seg=128)
    # water surface
    add_cylinder("moat_water", 57.0, 0.4, (0, 0, -0.9),
                 mat_name="water_dark", seg=128)
    # waterwheel assembly at angle 30deg radius 58
    ang = math.radians(30)
    c, s = math.cos(ang), math.sin(ang)
    wx, wy = c * 58, s * 58
    add_cylinder("wheel_axle", 0.5, 8.0, (wx, wy, 3.5),
                 (0, math.radians(90), ang), "steel_dark", seg=10)
    # wheel rim + buckets
    for k in range(12):
        a = math.tau * k / 12
        bx = wx + math.cos(a) * 4.0
        by = wy + math.sin(a) * 4.0
        add_box(f"wheel_bucket_{k}", (1.6, 0.9, 1.1), (bx, by, 3.5 + math.sin(a) * 0.6),
                (0, 0, a), "bronze")
    # support A-frame
    add_cylinder("wheel_leg_a", 0.5, 7.0, (wx - 3.4, wy + 2.0, 3.0),
                 (0, math.radians(25), ang), "steel_dark", seg=8)
    add_cylinder("wheel_leg_b", 0.5, 7.0, (wx + 3.4, wy - 2.0, 3.0),
                 (0, math.radians(25), ang), "steel_dark", seg=8)
    # chute from channel to wheel
    add_box("wheel_chute", (5.0, 1.2, 0.8), (wx - 6.0, wy, 2.6),
            (0, math.radians(-12), ang), "concrete_pale")

build_moat()

# ============================================================ grass blade
def build_grass_blade():
    bm = __import__("bmesh").new()
    bmesh = __import__("bmesh")
    bm.verts.new((0.0, 0.0, 0.0))
    bm.verts.new((0.09, 0.0, 0.0))
    bm.verts.new((0.11, 0.02, 0.42))
    bm.verts.new((0.01, 0.03, 0.45))
    bm.faces.new(tuple(bm.verts))
    common.obj_from_bmesh("grass_blade", bm, coll, "grass_dark")

build_grass_blade()

# ============================================================ save source
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRC, "cyclone_scene.blend"))

# ============================================================ exports
_enable_gltf()
export_glb("terrain", ["terrain", "pad", "mesa_a", "mesa_b"])
export_glb("wheel_segment", [o.name for o in bpy.data.objects
                             if o.name.startswith("seg_")])
export_glb("spokes_wheel", [o.name for o in bpy.data.objects
                            if o.name.startswith(("spoke_", "wheel_rim"))])
export_glb("hub", [o.name for o in bpy.data.objects
                   if o.name.startswith(("hub_",))])
export_glb("counterweights", [o.name for o in bpy.data.objects
                             if o.name.startswith("cw_")])
export_glb("vane", [o.name for o in bpy.data.objects
                    if o.name.startswith("vane_")])
export_glb("tower", [o.name for o in bpy.data.objects
                     if o.name.startswith("tw_")])
export_glb("plinth", [o.name for o in bpy.data.objects
                      if o.name.startswith("plinth_")])
export_glb("yard", [o.name for o in bpy.data.objects
                    if o.name.startswith("yard_")])
export_glb("moat", [o.name for o in bpy.data.objects
                    if o.name.startswith(("moat_", "wheel_"))])
export_glb("grass_blade", ["grass_blade"])

print("[done] ALL GLB EXPORTS COMPLETE")
