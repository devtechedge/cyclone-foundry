# Cyclone Foundry - Cycles hero stills (Blender 5.3.x headless)
"""Renders a small set of art-directed stills from the built scene.

Run:  blender -b --python blender/render_hero.py --python-exit-code 1
"""
import os
import math
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCENE = os.path.join(ROOT, "assets", "source", "cyclone_scene.blend")
OUT = os.path.join(ROOT, "docs", "screenshots")
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=SCENE)

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 96
scene.cycles.use_denoising = True
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.film_transparent = False
scene.render.image_settings.file_format = "PNG"

# world
world = bpy.data.worlds.new("cf_world") if "cf_world" not in bpy.data.worlds else bpy.data.worlds["cf_world"]
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
if bg is None:
    bg = world.node_tree.nodes.new("ShaderNodeBackground")
bg.inputs["Color"].default_value = (0.06, 0.09, 0.16, 1.0)
bg.inputs["Strength"].default_value = 1.0

# sun
sun_data = bpy.data.lights.new("cf_sun", "SUN")
sun_data.energy = 3.5
sun_data.color = (1.0, 0.85, 0.62)
sun_obj = bpy.data.objects.new("cf_sun", sun_data)
scene.collection.objects.link(sun_obj)
sun_obj.rotation_euler = (math.radians(58), 0, math.radians(-38))

# warm fill
fill_data = bpy.data.lights.new("cf_fill", "AREA")
fill_data.energy = 900
fill_data.size = 30
fill_data.color = (0.55, 0.7, 1.0)
fill_obj = bpy.data.objects.new("cf_fill", fill_data)
scene.collection.objects.link(fill_obj)
fill_obj.location = (-60, 80, 40)

def setup_camera(name, loc, aim, fov=45):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = 50
    cam_data.sensor_width = 36
    cam = bpy.data.objects.new(name, cam_data)
    scene.collection.objects.link(cam)
    cam.location = loc
    # aim
    direction = (aim[0] - loc[0], aim[1] - loc[1], aim[2] - loc[2])
    import mathutils
    rot = mathutils.Vector(direction).to_track_quat("-Z", "Y")
    cam.rotation_euler = rot.to_euler("XYZ")
    scene.camera = cam
    return cam

def render_to(name):
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)
    print("[render]", name)

# Wide golden hour (Phase B)
setup_camera("cam_wide", (96, -46, 26), (0, 6, 16))
render_to("hero_b_wide.png")

# Storm-side closer, cooler light
sun_obj.rotation_euler = (math.radians(46), 0, math.radians(-64))
sun_data.energy = 2.2
sun_data.color = (0.72, 0.78, 0.9)
setup_camera("cam_storm", (60, -38, 20), (-4, 4, 18))
render_to("hero_b_storm.png")

# Harvest dusk from the plinth side
sun_obj.rotation_euler = (math.radians(14), 0, math.radians(30))
sun_data.energy = 4.6
sun_data.color = (1.0, 0.55, 0.3)
setup_camera("cam_harvest", (82, 36, 9), (-6, 8, 14))
render_to("hero_b_harvest.png")

# Hub close-up
sun_obj.rotation_euler = (math.radians(52), 0, math.radians(-42))
sun_data.energy = 3.8
sun_data.color = (1.0, 0.82, 0.6)
setup_camera("cam_closeup", (34, -26, 18), (0, 8, 16))
render_to("hero_b_closeup.png")

print("[done] HERO RENDERS COMPLETE")
