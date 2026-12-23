"""Shared Blender kit. Every model script builds through this file.

Space: 1 unit = 1 m, Z up, and the FRONT of a model faces -Y (it becomes +Z in the game).

Two containers:
  Structure  destructible things. Made of convex elements. Each element has an intact mesh, a convex
             collision hull, and pre-cut fragments ("cells") used when it breaks.
  Model      everything else. Named rigid parts on a parent hierarchy (wizards, hands, backdrop).

Materials are only names here. The game binds its own shaders and the generated textures to them.
"""
import json
import math
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

TILE = 2.0  # meters covered by one texture repeat
MATERIALS = {"timber", "planks", "boards", "thatch", "plaster", "stone", "cobble", "grass", "dirt", "shingle",
             "cloth", "robe", "iron", "leaf", "paint", "glow"}
GRAINED = {"timber", "planks", "boards"}
# Fragments per element when the caller does not say, and what fresh breaks look like (sRGB tint).
CELLS = {"timber": 3, "planks": 4, "boards": 4, "thatch": 5, "plaster": 7, "stone": 4, "shingle": 5, "cloth": 4, "iron": 1, "leaf": 4}
INNER = {"timber": "#ffdca0", "planks": "#ffdca0", "boards": "#d8a870", "thatch": "#b08a50", "plaster": "#b08a60", "stone": "#d8d0cc",
         "shingle": "#ffb890", "cloth": "#ffffff", "leaf": "#a08050", "iron": "#909090"}


def lin(c):
    """'#rrggbb' or an sRGB triple -> linear rgb tuple."""
    if isinstance(c, str):
        c = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def xform(at=(0, 0, 0), rot=(0, 0, 0), scale=None):
    """Matrix from a position and XYZ euler DEGREES."""
    m = Matrix.Translation(at) @ Euler([math.radians(a) for a in rot], "XYZ").to_matrix().to_4x4()
    return m @ Matrix.Diagonal((*scale, 1)) if scale else m


# ---------------------------------------------------------------- mesh pieces

class Piece:
    """A bmesh with one material, a UV rule, and a tint. Build it in local space, then place it."""

    def __init__(self, bm, mat, tint="#ffffff", grain="x", uv="auto", uv_off=None, smooth=False, uv_scale=1.0):
        assert mat in MATERIALS, f"unknown material {mat}"
        self.bm, self.mat, self.tint, self.grain = bm, mat, lin(tint), grain
        self.uv = uv if uv != "auto" else ("local" if mat in GRAINED | {"thatch", "shingle", "cloth", "robe", "paint", "glow"} else "kit")
        self.uv_off, self.smooth, self.uv_scale = uv_off, smooth, uv_scale
        self.edge = bm.faces.layers.int.get("edge") or bm.faces.layers.int.new("edge")
        self.uvl = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
        self.shade = 1.0
        self.shade_fn = None  # optional function(face center) -> brightness, evaluated in local space

    def map_uv(self):
        """Box projection in the current space. Grained materials run U along the grain axis.
        uv="cyl" wraps around Z instead (robes, hats, sleeves)."""
        self.bm.normal_update()
        if self.uv == "cyl":
            return self._map_cyl()
        g = "xyz".index(self.grain)
        off = self.uv_off or (0, 0)
        k = self.uv_scale / TILE
        for f in self.bm.faces:
            n = f.normal
            d = max(range(3), key=lambda i: abs(n[i]))
            for lp in f.loops:
                p = lp.vert.co
                if self.mat in GRAINED:
                    if d == g:
                        a, b = [i for i in range(3) if i != g]
                    else:
                        a, b = g, 3 - g - d
                else:
                    a, b = ((1, 2), (0, 2), (0, 1))[d]
                lp[self.uvl].uv = (p[a] * k + off[0], p[b] * k + off[1])
        return self

    def _map_cyl(self):
        rmax = max(math.hypot(v.co.x, v.co.y) for v in self.bm.verts)
        turns = max(1, round(math.tau * rmax * self.uv_scale / TILE * 1.6))
        for f in self.bm.faces:
            c = f.calc_center_median()
            ref = math.atan2(c.y, c.x)
            for lp in f.loops:
                p = lp.vert.co
                a = math.atan2(p.y, p.x) if p.x or p.y else ref
                a = ref + (a - ref + math.pi) % math.tau - math.pi
                lp[self.uvl].uv = (a / math.tau * turns, p.z * self.uv_scale / TILE)
        return self

    def place(self, m):
        if self.shade_fn:
            layer = self.bm.faces.layers.float.new("shade")
            for f in self.bm.faces:
                f[layer] = self.shade_fn(f.calc_center_median())
        if self.uv in ("local", "cyl"):
            self.map_uv()
        self.bm.transform(m)
        if m.determinant() < 0:
            bmesh.ops.reverse_faces(self.bm, faces=self.bm.faces)
        if self.uv == "kit":
            self.map_uv()
        self.bm.normal_update()
        return self


def bevel(bm, amount, segments=1):
    if amount <= 0:
        return
    layer = bm.faces.layers.int.get("edge") or bm.faces.layers.int.new("edge")
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.45]
    res = bmesh.ops.bevel(bm, geom=edges, offset=amount, segments=segments, affect="EDGES", profile=0.6, clamp_overlap=True)
    for f in res["faces"]:
        f[layer] = 1


def loops_near_border(bm, size, inset):
    """Extra edge loops near the borders of a box so baked shading stays near its edges."""
    for axis in range(3):
        half = size[axis] / 2
        if half > inset * 2.2:
            for s in (-1, 1):
                co = Vector((0, 0, 0))
                co[axis] = s * (half - inset)
                no = Vector((0, 0, 0))
                no[axis] = 1
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)


def box_points(size, taper=(1, 1), rnd=None, wobble=0.0):
    """Eight corners. taper scales the top face (x, y)."""
    pts = []
    for z in (-1, 1):
        for y in (-1, 1):
            for x in (-1, 1):
                k = taper if z > 0 else (1, 1)
                p = Vector((x * size[0] / 2 * k[0], y * size[1] / 2 * k[1], z * size[2] / 2))
                if wobble and rnd:
                    p += Vector([rnd.uniform(-wobble, wobble) for _ in range(3)])
                pts.append(p)
    return pts


def hull_bm(points):
    bm = bmesh.new()
    for p in points:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(3), verts=bm.verts, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def lathe_bm(profile, segs=12, cap=True, squash=(1, 1), phase=0.0):
    """Revolve [(radius, z), ...] around Z."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-4:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * squash[0] * math.cos((i + phase) / segs * math.tau),
                                        r * squash[1] * math.sin((i + phase) / segs * math.tau), z)) for i in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            q = [v for k, v in enumerate(q) if v not in q[:k]]
            if len(q) > 2:
                bm.faces.new(q)
    if cap:
        for ring in (rings[0], rings[-1]):
            if len(ring) > 2:
                bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def tube_bm(path, radii, segs=6, cap=True):
    """Tube through 3D points. radii: one number or one per point."""
    path = [Vector(p) for p in path]
    radii = [radii] * len(path) if isinstance(radii, (int, float)) else radii
    bm = bmesh.new()
    rings, ref = [], Vector((0.13, 0.31, 0.94)).normalized()
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if abs(t.dot(ref)) > 0.97:
            ref = Vector((1, 0, 0))
        u = t.cross(ref).normalized()
        v = t.cross(u)
        ref = v if abs(t.dot(v)) < 0.9 else ref
        rings.append([bm.verts.new(p + (u * math.cos(k / segs * math.tau) + v * math.sin(k / segs * math.tau)) * radii[i])
                      for k in range(segs)])
        ref = u.cross(t)
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            bm.faces.new((a[i], a[(i + 1) % segs], b[(i + 1) % segs], b[i]))
    if cap:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def blob_bm(radius, detail=2, squash=(1, 1, 1), noise=0.0, seed=0):
    """Low-poly rounded lump."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=radius)
    r = random.Random(seed)
    for v in bm.verts:
        v.co = Vector((v.co.x * squash[0], v.co.y * squash[1], v.co.z * squash[2])) * (1 + r.uniform(-noise, noise))
    return bm


# ---------------------------------------------------------------- object output

def _material(name):
    m = bpy.data.materials.get(name)
    if not m:
        # A unique roughness keeps glTF-Transform from merging materials that differ only by name.
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.2 + 0.05 * sorted(MATERIALS).index(name)
    return m


def _object(name, pieces, origin, ao=None, parent=None, smooth_angle=38, inner=None):
    """Join placed pieces into one object whose origin is `origin`. Bakes vertex colors."""
    mesh = bpy.data.meshes.new(name)
    out = bmesh.new()
    uvl, col = out.loops.layers.uv.new("UVMap"), out.loops.layers.float_color.new("Col")
    mats = []
    for pc in pieces:
        if pc.mat not in mats:
            mats.append(pc.mat)
        mi = mats.index(pc.mat)
        cut = pc.bm.faces.layers.int.get("cut")
        shl = pc.bm.faces.layers.float.get("shade")
        vmap = {v: out.verts.new(v.co) for v in pc.bm.verts}
        for f in pc.bm.faces:
            try:
                nf = out.faces.new([vmap[v] for v in f.verts])
            except ValueError:
                continue
            nf.material_index, nf.smooth = mi, pc.smooth
            is_edge, is_cut = f[pc.edge], bool(cut and f[cut])
            base = [t * (1.0 if is_edge else 0.86) * pc.shade * (f[shl] if shl else 1.0) for t in pc.tint]
            if is_cut and inner:
                base = [t * 0.8 for t in inner]
            for a, b in zip(f.loops, nf.loops):
                b[uvl].uv = a[pc.uvl].uv
                k = 0.72 if is_cut else (ao(a.vert.co, f.normal) if ao else 1.0)
                b[col] = (*[min(1.0, c * k) for c in base], 1.0)
    out.transform(Matrix.Translation(-Vector(origin)))
    out.to_mesh(mesh)
    out.free()
    for m in mats:
        mesh.materials.append(_material(m))
    if any(p.smooth for p in pieces):
        mesh.set_sharp_from_angle(angle=math.radians(smooth_angle))
    mesh.color_attributes.active_color_index = 0
    mesh.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    ob.location = origin
    return ob


def make_ao(bms, ground=True, dist=1.1, rays=20, strength=0.62, dirt=0.5):
    """Ambient occlusion plus grime near the ground, as a function of (position, normal)."""
    verts, polys = [], []
    for bm in bms:
        base = len(verts)
        bm.verts.index_update()
        verts += [v.co.copy() for v in bm.verts]
        polys += [[base + v.index for v in f.verts] for f in bm.faces]
    if ground:
        base = len(verts)
        verts += [Vector((x, y, 0)) for x, y in ((-60, -60), (60, -60), (60, 60), (-60, 60))]
        polys.append([base, base + 1, base + 2, base + 3])
    tree = BVHTree.FromPolygons(verts, polys)
    ga = math.pi * (3 - math.sqrt(5))
    dirs = [Vector((math.sqrt(1 - z * z) * math.cos(ga * i), math.sqrt(1 - z * z) * math.sin(ga * i), z))
            for i in range(rays) for z in [0.12 + 0.86 * (i + 0.5) / rays]]
    cache = {}

    def ao(p, n):
        key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
        if key not in cache:
            q = n.to_track_quat("Z", "Y")
            o = p + n * 0.03
            occ = 0.0
            for d in dirs:
                hit = tree.ray_cast(o, q @ d, dist)
                if hit[0] is not None:
                    occ += 1 - (hit[3] / dist) * 0.8
            v = 1 - strength * min(1.0, occ / rays * 1.5)
            if ground:
                v *= 1 - dirt * 0.5 * max(0.0, 1 - p.z / 0.55)
            cache[key] = v
        return cache[key]
    return ao


def _reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _export(path):
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_extras=True, export_apply=False,
                              export_normals=True, export_texcoords=True, export_vertex_color="ACTIVE",
                              export_all_vertex_colors=False, export_animations=False, export_skins=False,
                              export_morph=False, export_cameras=False, export_lights=False)
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print(f"WDKIT {path} objects={len(bpy.data.objects)} tris={tris}")


def out_path():
    return sys.argv[sys.argv.index("--") + 1]


def yup(p):
    return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]


# ---------------------------------------------------------------- structures

class Structure:
    """A destructible object made of convex elements."""

    def __init__(self, seed=1):
        _reset()
        self.r = random.Random(seed)
        self.els = []
        self.deform = None  # optional function(Vector) -> Vector for a hand-built, wonky shape

    # -- element constructors. All return the element so callers can attach details.

    def hull(self, points, mat, tint="#ffffff", at=(0, 0, 0), rot=(0, 0, 0), grain="x", bev=0.03, cells=None,
             anchor=False, hp=1.0, uv_off=None, vary=0.07, border=0.0, size=None, uv="auto", smooth=False, m=None, shade_fn=None):
        """Any convex solid from local points. `m` overrides at/rot with a full matrix."""
        m = m or xform(at, rot)
        base = hull_bm(points)
        fine = base.copy()
        if border and size:
            loops_near_border(fine, size, border)
        bevel(fine, bev)
        v = 1 - self.r.uniform(0, vary)
        warm = self.r.uniform(-vary, vary) * 0.35
        t = lin(tint)
        if uv_off is None:
            uv_off = (self.r.random(), self.r.random()) if mat in GRAINED else (0, 0)
        pc = Piece(fine, mat, grain=grain, uv=uv, uv_off=uv_off, smooth=smooth)
        pc.tint = tuple(max(0, min(1, c * v * k)) for c, k in zip(t, (1 + warm, 1, 1 - warm)))
        pc.shade_fn = shade_fn
        pc.place(m)
        base_pc = Piece(base, mat, grain=grain, uv=uv, uv_off=uv_off)
        base_pc.tint = pc.tint
        n = CELLS.get(mat, 3) if cells is None else cells
        frags = [c.place(m) for c in self._fracture(base_pc, n)]
        base_pc.place(m)
        el = {"mat": mat, "pieces": [pc], "base": base_pc, "cells": frags, "anchor": anchor, "hp": hp}
        self.els.append(el)
        return el

    def box(self, size, at, mat, rot=(0, 0, 0), taper=(1, 1), wobble=0.012, **kw):
        """Box centered on `at`. Grain follows the longest side unless given."""
        kw.setdefault("grain", "xyz"[max(range(3), key=lambda i: size[i])])
        if mat in ("plaster", "stone") and "border" not in kw:
            kw["border"] = 0.2
        return self.hull(box_points(size, taper, self.r, wobble), mat, at=at, rot=rot, size=size, **kw)

    def beam(self, a, b, width, mat="timber", depth=None, roll=0.0, **kw):
        """Beam from point a to point b. width is across, depth is the other thickness."""
        a, b = Vector(a), Vector(b)
        d = b - a
        q = d.to_track_quat("X", "Z")
        m = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4() @ Matrix.Rotation(math.radians(roll), 4, "X")
        kw.setdefault("wobble", 0.012)
        w = kw.pop("wobble")
        return self.hull(box_points((d.length, width, depth or width), rnd=self.r, wobble=w), mat, grain="x", m=m, **kw)

    def detail(self, el, bm, mat, at=(0, 0, 0), rot=(0, 0, 0), m=None, **kw):
        """Attach decoration to an element. It vanishes when the element breaks and does not collide."""
        pc = Piece(bm, mat, **kw).place(m or xform(at, rot))
        el["pieces"].append(pc)
        return pc

    def roof(self, x0, x1, eave, ridge, mat="thatch", nx=3, ny=2, thick=0.34, side=1, tint="#ffffff", lip=True, **kw):
        """One roof side. eave and ridge are (y, z) of its underside. Slabs share one texture layout."""
        (ye, ze), (yr, zr) = eave, ridge
        up = Vector((0, yr - ye, zr - ze))
        ln = up.length
        ang = math.atan2(zr - ze, abs(yr - ye))
        yaw = 0 if yr > ye else 180
        rot = Matrix.Rotation(math.radians(yaw), 4, "Z") @ Matrix.Rotation(ang, 4, "X")
        out = []
        for j in range(ny):
            for i in range(nx):
                w, h = (x1 - x0) / nx, ln / ny
                cx, s = x0 + (i + 0.5) * w, (j + 0.5) * h
                c = Vector((cx, ye, ze)) + up.normalized() * s
                loc = Matrix.Translation(c) @ rot @ Matrix.Translation((0, 0, thick / 2))
                pts = box_points((w + 0.02, h + 0.02, thick), rnd=self.r, wobble=0.012)
                if lip and j == 0:  # fat rolled eave
                    pts += [Vector((sx * (w / 2 + 0.01), -h / 2 - 0.10, z)) for sx in (-1, 1) for z in (-0.02, thick / 2 - 0.1)]
                sx = -1 if yaw else 1
                out.append(self.hull(pts, mat, m=loc, bev=0.045 if mat == "thatch" else 0.02, tint=tint, vary=0.06,
                                     uv_off=(sx * cx / TILE, s / TILE), **kw))
        return out

    # -- internals

    def _fracture(self, pc, n):
        """Voronoi cut of a convex piece in its local space. Splinters run along the grain."""
        if n <= 1:
            c = pc.bm.copy()
            c.faces.layers.int.new("cut")
            out = [Piece(c, pc.mat, grain=pc.grain, uv=pc.uv, uv_off=pc.uv_off)]
        else:
            lo = [min(v.co[i] for v in pc.bm.verts) for i in range(3)]
            hi = [max(v.co[i] for v in pc.bm.verts) for i in range(3)]
            g = "xyz".index(pc.grain)
            s = Vector([0.42 if (pc.mat in GRAINED and i == g) else 1.0 for i in range(3)])
            sites, tries = [], 0
            span = max((hi[i] - lo[i]) * s[i] for i in range(3))
            while len(sites) < n and tries < 400:
                tries += 1
                p = Vector([self.r.uniform(lo[i] + (hi[i] - lo[i]) * 0.08, hi[i] - (hi[i] - lo[i]) * 0.08) * s[i] for i in range(3)])
                if all((p - q).length > span / (n ** 0.62) * 0.62 * (1 - tries / 500) for q in sites):
                    sites.append(p)
            out = []
            for i, a in enumerate(sites):
                bm = pc.bm.copy()
                cut = bm.faces.layers.int.new("cut")
                for j, b in enumerate(sites):
                    if i == j or not bm.faces:
                        continue
                    no = Vector([(b - a)[k] * s[k] for k in range(3)]).normalized()
                    mid = (a + b) / 2
                    co = Vector([mid[k] / s[k] for k in range(3)])
                    res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no,
                                                 clear_outer=True, dist=1e-5)
                    edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
                    if len(edges) > 2:
                        try:
                            for f in bmesh.ops.contextual_create(bm, geom=edges)["faces"]:
                                f[cut] = 1
                        except RuntimeError:
                            pass
                if len(bm.verts) >= 4 and len(bm.faces) >= 4:
                    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
                    out.append(Piece(bm, pc.mat, grain=pc.grain, uv=pc.uv, uv_off=pc.uv_off))
        for c in out:
            c.tint = pc.tint
        return out

    def export(self, **meta):
        if self.deform:
            for el in self.els:
                for pc in el["pieces"] + [el["base"]] + el["cells"]:
                    for v in pc.bm.verts:
                        v.co = self.deform(v.co.copy())
                    pc.bm.normal_update()
        ao = make_ao([p.bm for el in self.els for p in el["pieces"]])
        root = bpy.data.objects.new("root", None)
        bpy.context.collection.objects.link(root)
        info = []
        for i, el in enumerate(self.els):
            pts = [v.co.copy() for v in el["base"].bm.verts]
            c = sum(pts, Vector()) / len(pts)
            _object(f"E{i}", el["pieces"], c, ao, root)
            inner = lin(INNER.get(el["mat"], "#ffffff"))
            inner = tuple(a * b for a, b in zip(inner, el["base"].tint))
            for k, cell in enumerate(el["cells"]):
                cp = [v.co for v in cell.bm.verts]
                _object(f"E{i}_c{k}", [cell], sum(cp, Vector()) / len(cp), ao, root, inner=inner)
            info.append({"mat": el["mat"], "hull": [x for p in pts for x in yup(p)], "anchor": bool(el["anchor"]),
                         "hp": el["hp"], "cells": len(el["cells"])})
        root["wd"] = json.dumps({"kind": "structure", "elements": info, **meta}, separators=(",", ":"))
        _export(out_path())


# ---------------------------------------------------------------- models with named parts

class Model:
    """Named rigid parts on a hierarchy. Coordinates are model space; pivots are where parts rotate."""

    def __init__(self, seed=1):
        _reset()
        self.r = random.Random(seed)
        self.parts = {}

    def part(self, name, parent=None, pivot=(0, 0, 0)):
        self.parts[name] = {"parent": parent, "pivot": Vector(pivot), "pieces": []}
        return name

    def add(self, part, bm, mat, tint="#ffffff", at=(0, 0, 0), rot=(0, 0, 0), scale=None, m=None, bev=0.0, shade=1.0, shade_fn=None, **kw):
        if bev:
            bevel(bm, bev)
        pc = Piece(bm, mat, tint, **kw)
        pc.shade, pc.shade_fn = shade, shade_fn
        self.parts[part]["pieces"].append(pc.place(m or xform(at, rot, scale)))
        return pc

    def box(self, part, size, at, mat, tint="#ffffff", rot=(0, 0, 0), taper=(1, 1), bev=0.02, **kw):
        kw.setdefault("grain", "xyz"[max(range(3), key=lambda i: size[i])])
        return self.add(part, hull_bm(box_points(size, taper)), mat, tint, at, rot, bev=bev, **kw)

    def export(self, ground=False, ao_dist=0.5, ao_strength=0.55, ao=True, **meta):
        fn = make_ao([p.bm for d in self.parts.values() for p in d["pieces"]], ground=ground, dist=ao_dist,
                     strength=ao_strength) if ao else None
        obs = {}
        for name, d in self.parts.items():
            if d["pieces"]:
                ob = _object(name, d["pieces"], d["pivot"], fn)
            else:
                ob = bpy.data.objects.new(name, None)
                bpy.context.collection.objects.link(ob)
            pv = d["pivot"]
            if d["parent"]:
                ob.parent = obs[d["parent"]]
                pv = pv - self.parts[d["parent"]]["pivot"]
            ob.location = pv
            obs[name] = ob
        first = next(iter(obs.values()))
        parts = [{"name": n, "parent": d["parent"], "pivot": yup(d["pivot"])} for n, d in self.parts.items()]
        first["wd"] = json.dumps({"kind": "model", "parts": parts, **meta}, separators=(",", ":"))
        _export(out_path())
