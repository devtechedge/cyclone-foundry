# Cyclone Foundry - Blender shared helpers (Blender 5.3.x)
"""Procedural helper library for building the machine scene.

All mesh construction is done manually with bmesh (no reliance on operator
signatures that changed across Blender versions).
"""
import bpy
import bmesh
import math
from mathutils import Vector, Matrix

# ---------------------------------------------------------------- materials
MAT_CACHE = {}


def _set(bsdf, name, value, fallbacks=()):
    """Set a shader input by name with variants, return True if set."""
    for n in (name,) + tuple(fallbacks):
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = value
            return True
    return False


def mat(name, base=(0.8, 0.8, 0.8, 1.0), rough=0.5, metal=0.0,
          emissive=(0.0, 0.0, 0.0), strength=0.0, clearcoat=0.0,
          ior=1.45, transmission=0.0):
    """Get or create a PBR material (glTF-friendly), tolerant to input names."""
    if name in MAT_CACHE:
        return MAT_CACHE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        for nt in m.node_tree.nodes:
            if nt.type == "BSDF_PRINCIPLED":
                bsdf = nt
                break
        if bsdf is None:
            bsdf = m.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
    _set(bsdf, "Base Color", base)
    _set(bsdf, "Roughness", rough)
    _set(bsdf, "Metallic", metal)
    _set(bsdf, "IOR", ior)
    _set(bsdf, "Transmission Weight", transmission, ("Transmission",))
    _set(bsdf, "Clearcoat Weight", clearcoat,
         ("Coat Weight", "Clearcoat", "Coat"))
    if strength > 0:
        _set(bsdf, "Emission Color", (*emissive, 1.0))
        _set(bsdf, "Emission Strength", strength)
    MAT_CACHE[name] = m
    return m


# ---------------------------------------------------------------- mesh utils
def obj_from_bmesh(name, bm, coll=None, mat_name=None):
    """Create an object from a bmesh (with transform applied)."""
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    if coll is None:
        coll = bpy.context.scene.collection
    coll.objects.link(obj)
    if mat_name:
        obj.data.materials.append(mat(mat_name))
    return obj


def _apply_xform(bm, loc=(0, 0, 0), rot_euler=(0, 0, 0)):
    if any(rot_euler):
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0),
                         matrix=Matrix.Rotation(rot_euler[2], 4, 'Z') @
                         Matrix.Rotation(rot_euler[1], 4, 'Y') @
                         Matrix.Rotation(rot_euler[0], 4, 'X'))
    if any(loc):
        bmesh.ops.translate(bm, verts=bm.verts, vec=Vector(loc))


def add_box(name, size, loc=(0, 0, 0), rot_euler=(0, 0, 0),
            mat_name=None, coll=None):
    bm = bmesh.new()
    sx, sy, sz = size
    corners = [
        (-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
        (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz),
    ]
    verts = [bm.verts.new(Vector(c)) for c in corners]
    quads = [
        (0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4),
        (2, 3, 7, 6), (1, 2, 6, 5), (0, 3, 7, 4),
    ]
    for q in quads:
        bm.faces.new(tuple(verts[i] for i in q))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _apply_xform(bm, loc, rot_euler)
    return obj_from_bmesh(name, bm, coll, mat_name)


def _disk_verts(bm, r, z, seg, yaw=0.0):
    ring = []
    for i in range(seg):
        a = yaw + math.tau * i / seg
        ring.append(bm.verts.new(Vector((math.cos(a) * r, math.sin(a) * r, z))))
    return ring


def add_cylinder(name, radius, depth, loc=(0, 0, 0), rot_euler=(0, 0, 0),
                 mat_name=None, seg=32, coll=None):
    bm = bmesh.new()
    top = _disk_verts(bm, radius, depth * 0.5, seg)
    bot = _disk_verts(bm, radius, -depth * 0.5, seg)
    ctop = bm.verts.new(Vector((0, 0, depth * 0.5)))
    cbot = bm.verts.new(Vector((0, 0, -depth * 0.5)))
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bm.faces.new([bot[i] for i in range(seg)] + [cbot])
    bm.faces.new([top[i] for i in range(seg)] + [ctop])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _apply_xform(bm, loc, rot_euler)
    return obj_from_bmesh(name, bm, coll, mat_name)


def add_cone(name, r_bottom, r_top, depth, loc=(0, 0, 0),
             rot_euler=(0, 0, 0), mat_name=None, seg=32, coll=None):
    bm = bmesh.new()
    top = _disk_verts(bm, r_top, depth * 0.5, seg)
    bot = _disk_verts(bm, r_bottom, -depth * 0.5, seg)
    cbot = bm.verts.new(Vector((0, 0, -depth * 0.5)))
    if r_top > 1e-5:
        ctop = bm.verts.new(Vector((0, 0, depth * 0.5)))
    for i in range(seg):
        j = (i + 1) % seg
        if r_top > 1e-5:
            bm.faces.new((bot[i], bot[j], top[j], top[i]))
        else:
            bm.faces.new((bot[i], bot[j], ctop))
    bm.faces.new([bot[i] for i in range(seg)] + [cbot])
    if r_top > 1e-5:
        bm.faces.new([top[i] for i in range(seg)] + [ctop])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _apply_xform(bm, loc, rot_euler)
    return obj_from_bmesh(name, bm, coll, mat_name)


def revolve_profile(name, pts, axis='Z', seg=48, mat_name=None, coll=None,
                   loc=(0, 0, 0), rot_euler=(0, 0, 0)):
    """Revolve a 2D profile (list of (r, z)) around Z and create a mesh."""
    bm = bmesh.new()
    n = len(pts)
    rings = []
    for i in range(seg):
        ang = math.tau * i / seg
        ring = []
        for (r, z) in pts:
            ring.append(bm.verts.new(Vector((math.cos(ang) * r,
                                             math.sin(ang) * r, z))))
        rings.append(ring)
    for i in range(seg):
        nxt = (i + 1) % seg
        for j in range(n - 1):
            v0, v1 = rings[i][j], rings[i][j + 1]
            v2, v3 = rings[nxt][j + 1], rings[nxt][j]
            bm.faces.new((v0, v1, v2, v3))
    if n >= 2:
        bm.faces.new([rings[i][-1] for i in range(seg)])
        bm.faces.new([rings[i][0] for i in range(seg)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = obj_from_bmesh(name, bm, coll, mat_name)
    obj.rotation_euler = rot_euler
    obj.location = loc
    return obj


def tube_arc(name, radius, tube_r, a0, a1, mat_name=None, seg=48,
             tube_seg=12, coll=None, loc=(0, 0, 0), rot_euler=(0, 0, 0)):
    """Tube swept along a circular arc (radius, from a0 to a1 radians)."""
    bm = bmesh.new()
    rings = []
    n = max(4, seg)
    for i in range(n + 1):
        ang = a0 + (a1 - a0) * i / n
        c = math.cos(ang), math.sin(ang)
        ring = []
        for j in range(tube_seg):
            ta = math.tau * j / tube_seg
            u = math.cos(ta), math.sin(ta)
            pos = Vector((c[0] * radius, c[1] * radius, 0.0))
            tan = Vector((-c[1], c[0], 0.0))
            radial = Vector((c[0], c[1], 0.0))
            p = pos + radial * (u[0] * tube_r) + tan * (u[1] * tube_r)
            ring.append(bm.verts.new(p))
        rings.append(ring)
    for i in range(n):
        for j in range(tube_seg):
            j2 = (j + 1) % tube_seg
            v0 = rings[i][j]
            v1 = rings[i][j2]
            v2 = rings[i + 1][j2]
            v3 = rings[i + 1][j]
            bm.faces.new((v0, v1, v2, v3))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = obj_from_bmesh(name, bm, coll, mat_name)
    obj.location = loc
    obj.rotation_euler = rot_euler
    return obj


def add_sphere(name, r, loc=(0, 0, 0), mat_name=None, seg=32, coll=None):
    bm = bmesh.new()
    v_seg = max(8, seg // 2)
    verts = []
    for i in range(v_seg + 1):
        phi = math.pi * i / v_seg
        ring = []
        for j in range(seg):
            theta = math.tau * j / seg
            ring.append(bm.verts.new(Vector((
                r * math.sin(phi) * math.cos(theta),
                r * math.sin(phi) * math.sin(theta),
                r * math.cos(phi)))))
        verts.append(ring)
    for i in range(v_seg):
        for j in range(seg):
            j2 = (j + 1) % seg
            if i == 0:
                bm.faces.new((verts[0][j], verts[1][j2], verts[1][j]))
            elif i == v_seg - 1:
                bm.faces.new((verts[i][j], verts[i][j2], verts[i + 1][j]))
            else:
                bm.faces.new((verts[i][j], verts[i][j2],
                              verts[i + 1][j2], verts[i + 1][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _apply_xform(bm, loc)
    return obj_from_bmesh(name, bm, coll, mat_name)
