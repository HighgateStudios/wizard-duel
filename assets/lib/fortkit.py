"""Fortification parts shared by wall_a, wall_b, gate, tower, stairs, and well.

The wall runs along X. -Y is the village side, +Y is outside. Every piece that meets the wall walk ends in the same
flat profile at x = +-length/2: four courses (joints at Z), a stone walk with its top at 3.6 m, and a parapet.

Big blocks: the stone texture is drawn at twice its usual size, so one repeat is 4 m and one painted stone is one real,
beveled block. Course heights and block joints (Z, JOINTS) are read off the mortar lines of the texture. Segments are
4 m long too, so a stone that is cut by a segment border continues in the next segment: it is not beveled there and its
tint is fixed, and the border disappears.
"""
import math

import bmesh
from mathutils import Matrix, Vector

from wdkit import CELLS, GRAINED, Piece, Structure, blob_bm, box_points, hull_bm, lathe_bm, lin, loops_near_border, tube_bm, xform

WALK = 3.6
UVS = 0.5                          # texture scale of the big blocks: one repeat is 4 m
Z = [0.0, 0.84, 1.76, 2.58, 3.20]  # course joints, then the walk slabs up to WALK
JOINTS = [[0.37, 1.23, 1.88, 2.50, 3.34], [0.37, 1.08, 1.64, 2.59, 3.59], [0.61, 1.60, 2.73, 3.63], [0.25, 1.23, 2.21, 3.40],
          [0.50, 1.77, 3.11]]      # mortar lines along x in each row, repeating every 4 m
FACE = 1.04                        # |y| of the wall faces; the walk reaches 1.1
EDGE = 1.1
PAR = 0.56                         # inner face of the parapet
BAND = 4.2                         # top of the low part of the parapet
TOP = 5.0                          # top of the merlons
TINTS = ["#ffffff", "#f6ede4", "#e9e6ee", "#fff6e6", "#e4e0e0"]
# Toughness ranges. A fireball does about 80 to the block it hits, 50 at 0.7 m, 35 at 1.5 m, and more on scorched stone,
# so the front leaf opens after 3 or 4 hits in one place and a passage after 6 to 8.
FRONT, BACK, FOOT, UPPER = (1.2, 1.7), (1.6, 2.1), (2.3, 2.8), (1.1, 1.5)
SEAM = "#f4eee8"                   # blocks that touch a segment border
CREAM, PLUM, OCHRE, LAMP = "#f2e4c4", "#7a5a8c", "#d9a441", "#ffb648"


def stone_uv(row, k, x, z, uvs=UVS):
    """UV offset that puts painted stone k of a texture row around x, with the bottom of the row at z."""
    j = JOINTS[row]
    a, b = j[k], j[k + 1] if k + 1 < len(j) else j[0] + 4
    return ((a + b) / 2 * UVS / 2 - x * uvs / 2, Z[row] * UVS / 2 - z * uvs / 2)


def _bevel(bm, amount, flat):
    """wdkit.bevel, except that edges lying in one of the `flat` planes [(axis, value), ...] stay sharp."""
    if amount <= 0:
        return
    layer = bm.faces.layers.int.get("edge") or bm.faces.layers.int.new("edge")
    on = lambda e: any(all(abs(v.co[a] - k) < 1e-3 for v in e.verts) for a, k in flat)
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.45 and not on(e)]
    res = bmesh.ops.bevel(bm, geom=edges, offset=amount, segments=1, affect="EDGES", profile=0.6, clamp_overlap=True)
    for f in res["faces"]:
        f[layer] = 1


class Fort(Structure):
    """Structure with a movable frame (`base`) and optional sharp planes (`flat`, in local space)."""

    def __init__(self, seed=1):
        super().__init__(seed)
        self.base = Matrix.Identity(4)
        self.tile = 1.0   # >1 draws smaller roof tiles, for small roofs
        self.phase = 0.0  # x of the texture origin, for assets whose borders are not at +-2 m

    def hull(self, points, mat, tint="#ffffff", at=(0, 0, 0), rot=(0, 0, 0), grain="x", bev=0.03, cells=None, anchor=False, hp=1.0,
             uv_off=None, vary=0.07, border=0.0, size=None, uv="auto", smooth=False, m=None, shade_fn=None, flat=(), look=None, uvs=1.0):
        """`look` is the surface to draw when it differs from what the element is made of."""
        m = self.base @ (m or xform(at, rot))
        base = hull_bm(points)
        fine = base.copy()
        if border and size:
            loops_near_border(fine, size, border)
        _bevel(fine, bev, flat)
        v, warm, t = 1 - self.r.uniform(0, vary), self.r.uniform(-vary, vary) * 0.35, lin(tint)
        draw = look or mat
        if self.tile != 1 and mat in ("shingle", "thatch"):
            uvs, uv_off = self.tile, tuple(o * self.tile for o in uv_off or (0, 0))
        if uv_off is None:
            uv_off = (self.r.random(), self.r.random()) if draw in GRAINED else (0, 0)
        pc = Piece(fine, draw, grain=grain, uv=uv, uv_off=uv_off, smooth=smooth, uv_scale=uvs)
        pc.tint = tuple(max(0, min(1, c * v * k)) for c, k in zip(t, (1 + warm, 1, 1 - warm)))
        pc.shade_fn = shade_fn
        pc.place(m)
        solid = Piece(base, draw, grain=grain, uv=uv, uv_off=uv_off)
        solid.tint = pc.tint
        frags = self._fracture(solid, CELLS.get(mat, 3) if cells is None else cells)
        for c in frags:
            c.uv_scale = uvs
            c.place(m)
        solid.place(m)
        el = {"mat": mat, "pieces": [pc], "base": solid, "cells": frags, "anchor": anchor, "hp": hp}
        self.els.append(el)
        return el

    def detail(self, el, bm, mat, at=(0, 0, 0), rot=(0, 0, 0), m=None, **kw):
        return super().detail(el, bm, mat, m=self.base @ (m or xform(at, rot)), **kw)

    # -- stone

    def _box8(self, x0, x1, y0, y1, z0, z1, foot, fixed, wob, push=0.0, top=0.0):
        pts, r = [], self.r
        for z in (z0, z1):
            for y in (y0, y1):
                for x in (x0, x1):
                    p = Vector((x, y, z + (top if z == z1 else 0)))
                    if z == z0:
                        p.y += -foot[0] if y == y0 else foot[1]
                    if x not in fixed:
                        p.x += r.uniform(-wob, wob) * 0.6
                        p.y += r.uniform(-wob, wob) + (-push if y == y0 else push)
                    pts.append(p)
        return pts

    def stones(self, x0, x1, y0, y1, z0, z1, row=0, half=0.0, foot=(0.0, 0.0), wob=0.02, bev=0.055, off=(0.0, 0.0), push=0.055, top=0.012,
               cuts=None, cells=4, split=True, **kw):
        """One element that shows one beveled block per painted stone. |x| = half is a segment border."""
        border = [x for x in (x0, x1) if half and abs(abs(x) - half) < 1e-6]
        uv_off = (off[0] - self.phase * UVS / 2, off[1])
        # Collision is flat at EDGE on both faces, whatever the visible stones do, so nobody snags while hugging the wall
        f0, f1 = -EDGE if y0 == -FACE else y0, EDGE if y1 == FACE else y1
        level = tuple(0.0 if abs(abs(f) - EDGE) < 1e-6 else k for f, k in ((f0, foot[0]), (f1, foot[1])))
        el = self.hull(self._box8(x0 - (0 if x0 in border else 0.012), x1 + (0 if x1 in border else 0.012), f0, f1, z0, z1, level, border, 0.0, top=top),
                       "stone", bev=0, cells=cells, uvs=UVS, uv_off=uv_off, tint=SEAM, vary=0.0, **kw)
        if cuts is None:
            js = [j + self.phase + 4 * n - off[0] * 2 / UVS for n in range(-3, 3) for j in JOINTS[row]] if split else []
            cuts = [j for j in js if x0 + 0.14 < j < x1 - 0.14 or (border and x0 + 0.05 < j < x1 - 0.05)]
        xs = [x0, *sorted(cuts), x1]
        el["pieces"] = []
        for a, b in zip(xs, xs[1:]):
            edge = [x for x in (a, b) if x in border]
            bm = hull_bm(self._box8(a, b, y0, y1, z0, z1, foot, edge, wob, push=0 if edge else self.r.uniform(-0.2, 1) * push, top=top))
            _bevel(bm, bev, [(0, x) for x in edge])
            pc = Piece(bm, "stone", SEAM if edge else self.r.choice(TINTS), uv="kit", uv_off=uv_off, uv_scale=UVS)
            pc.shade = 1.0 if edge else self.r.uniform(0.93, 1.05)
            el["pieces"].append(pc.place(self.base))
        return el

    def course(self, i, xs, y0, y1, half, hp=FRONT, **kw):
        """Course i of the wall, cut into elements at xs. Use values from JOINTS[i]. Some blocks are weaker than others,
        so repeated hits open a hole that grows instead of dropping everything at once."""
        return [self.stones(a, b, y0, y1, Z[i], Z[i + 1], row=i, half=half, hp=self.r.uniform(*hp), anchor=i == 0, **kw)
                for a, b in zip(xs, xs[1:])]

    def slab(self, x0, x1, y0=-EDGE, y1=PAR + 0.03, half=0.0, cells=4, **kw):
        """Walk paving. The top is exactly WALK and never wobbles."""
        return self.stones(x0, x1, y0, y1, Z[4], WALK, row=4, half=half, wob=0.0, push=0.0, bev=0.04, top=0.0, cells=cells, hp=1.0, **kw)

    def parapet(self, xs, half=0.0, y0=PAR, y1=EDGE, z0=Z[4], z1=BAND, **kw):
        """Low part of the parapet, with the top texture row slid up to end at z1."""
        return [self.stones(a, b, y0, y1, z0, z1, row=4, half=half, wob=0.01, push=0.02, off=(0, (4.0 - z1) * UVS / 2), cells=3, hp=0.8, **kw)
                for a, b in zip(xs, xs[1:])]

    def merlon(self, x, w=1.05, y0=PAR, y1=EDGE, z0=BAND, z1=TOP, yaw=0.0, stone=(0, 4), rot=0.0, **kw):
        """Fat tooth under an overhanging, weathered cap. rot = 90 for walls along Y (x and y swap)."""
        r, d, h = self.r, y1 - y0, z1 - z0
        c, j = h * 0.62, lambda k: r.uniform(-k, k)
        kw.setdefault("tint", r.choice(TINTS))
        m = Matrix.Rotation(math.radians(rot), 4, "Z") @ xform((x, (y0 + y1) / 2, z0), (0, 0, yaw + j(1.8)))
        body = [Vector((sx * w / 2 * k + j(0.015), sy * d / 2 * k + j(0.01), z)) for sx in (-1, 1) for sy in (-1, 1) for k, z in ((1.0, -0.012), (0.95, c + 0.02))]
        cap = [Vector((sx * (w / 2 * k + o) + j(0.012), sy * (d / 2 * q + o) + j(0.01), z)) for sx in (-1, 1) for sy in (-1, 1)
               for k, q, o, z in ((1.0, 1.0, 0.03, c), (1.0, 1.0, 0.05, c + h * 0.17), (0.72, 0.42, 0.0, h))]
        el = self.hull(body + cap, "stone", m=m, bev=0, cells=4, hp=0.7, uvs=UVS, uv="local", uv_off=stone_uv(*stone, 0, 0), **kw)
        el["pieces"] = []
        for pts, off, k in ((body, stone_uv(*stone, 0, 0), 1.0), (cap, stone_uv(3, stone[1] % 4, 0, c - 0.1), 1.06)):
            bm = hull_bm(pts)
            _bevel(bm, 0.045, ())
            pc = Piece(bm, "stone", kw["tint"], uv="local", uv_off=off, uv_scale=UVS)
            pc.shade = k * r.uniform(0.95, 1.03)
            el["pieces"].append(pc.place(self.base @ m))
        return el

    def keep(self, xs, ys, z0, z1, row, lim, foot=0.0, hp=1.0, wob=0.02, push=0.05, top=0.012, bev=0.055, cells=4, split=True, **kw):
        """Solid tower course: a grid of elements. Outer elements show one block per painted stone on their outer faces."""
        r, out = self.r, []
        js = [j + 4 * n for n in range(-2, 3) for j in JOINTS[row]]
        for y0, y1 in zip(ys, ys[1:]):
            for x0, x1 in zip(xs, xs[1:]):
                def corner(x, y, z, k=0.0):
                    f = foot * (1 - (z - z0) / (z1 - z0))
                    ex, ey = (x > 0) - (x < 0) if abs(x) >= lim else 0, (y > 0) - (y < 0) if abs(y) >= lim else 0
                    return Vector((x + ex * (f + k), y + ey * (f + k), z + (top if z == z1 else 0)))
                pts = [corner(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)]
                for p in pts:  # overlap the neighbours a little
                    for a in (0, 1):
                        if abs(p[a]) < lim - 0.01:
                            p[a] += 0.012 if p[a] > (x0 + x1, y0 + y1)[a] / 2 else -0.012
                el = self.hull(pts, "stone", bev=0, cells=cells, uvs=UVS, tint=SEAM, vary=0.0, hp=hp * r.uniform(0.8, 1.15), **kw)
                sx = [j for j in js if x0 + 0.16 < j < x1 - 0.16] if split and max(abs(y0), abs(y1)) >= lim else []
                sy = [j for j in js if y0 + 0.16 < j < y1 - 0.16] if split and max(abs(x0), abs(x1)) >= lim else []
                el["pieces"], inner = [], []
                cx, cy = [x0, *sorted(sx), x1], [y0, *sorted(sy), y1]
                for b0, b1 in zip(cy, cy[1:]):
                    for a0, a1 in zip(cx, cx[1:]):
                        if sx and sy and min(lim - max(abs(a0), abs(a1)), lim - max(abs(b0), abs(b1))) > 0.01:
                            inner.append((a0, a1, b0, b1))
                            continue
                        k = r.uniform(-0.2, 1) * push
                        q = [corner(x, y, z, k) for z in (z0, z1) for y in (b0, b1) for x in (a0, a1)]
                        for v in q:
                            v.x += r.uniform(-wob, wob) * 0.6
                            v.y += r.uniform(-wob, wob) * 0.6
                        bm = hull_bm(q)
                        _bevel(bm, bev, ())
                        pc = Piece(bm, "stone", r.choice(TINTS), uv="kit", uv_off=(0, 0), uv_scale=UVS)
                        pc.shade = r.uniform(0.93, 1.05)
                        el["pieces"].append(pc.place(self.base))
                if inner:  # the core of a corner element is only seen once its neighbours are gone
                    lo, hi = [min(q[i] for q in inner) for i in (0, 2)], [max(q[i] for q in inner) for i in (1, 3)]
                    core = hull_bm([Vector((x, y, z)) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (z0, z1)])
                    el["pieces"].append(Piece(core, "stone", SEAM, uv="kit", uv_off=(0, 0), uv_scale=UVS).place(self.base))
                out.append(el)
        return out

    def hip(self, side, x0, x1, low, high, thick, x0h=None, x1h=None, mat="shingle", s0=0.0, lip=0.0, **kw):
        """Slab of a pyramid roof on one of four sides (0 = village side). low and high are (distance from the axis, z) of the
        underside. x0..x1 is its width at the eave and x0h..x1h at the top. s0 slides the texture along the slope."""
        x0h, x1h = x0 if x0h is None else x0h, x1 if x1h is None else x1h
        (r0, z0), (r1, z1) = low, high
        ang = math.atan2(z1 - z0, r0 - r1)
        m = Matrix.Rotation(math.radians(90 * side), 4, "Z") @ Matrix.Translation((0, -r0, z0)) @ Matrix.Rotation(ang, 4, "X")
        inv, up = m.inverted() @ Matrix.Rotation(math.radians(90 * side), 4, "Z"), thick / math.cos(ang)
        pts = [Vector((x, -r, z + h)) for h in (0, up) for x, r, z in ((x0, r0, z0), (x1, r0, z0), (x0h, r1, z1), (x1h, r1, z1))]
        if lip:
            pts += [Vector((x * (1 + lip / r0), -r0 - lip, z0 + h)) for x in (x0, x1) for h in (-0.06, up * 0.45)]
        kw.setdefault("bev", 0.03)
        return self.hull([inv @ p for p in pts], mat, m=m, uv_off=(0, s0 / 2), vary=0.06, **kw)

    def prism(self, poly, y0, y1, mat="stone", wob=0.0, **kw):
        """Convex outline in (x, z), extruded along Y."""
        j = lambda: self.r.uniform(-wob, wob)
        if mat == "stone":
            kw.setdefault("uvs", UVS)
            kw.setdefault("uv_off", (-self.phase * UVS / 2, 0))
        return self.hull([Vector((x + j(), y + j(), z + j() * 0.4)) for y in (y0, y1) for x, z in poly], mat, **kw)

    # -- dressing

    def flush(self, el, shift=0.0):
        """Pull the collision shape (not the visible one) back behind the flat face of the wall."""
        for pc in [el["base"], *el["cells"]]:
            for v in pc.bm.verts:
                v.co.y = max(v.co.y + shift, -EDGE)
        return el

    def lantern(self, el, at, k=1.0):
        x, y, z = at
        self.detail(el, tube_bm([(x, y, z + 0.40 * k), (x, y, z + 0.14 * k)], 0.02, 4), "iron")
        self.detail(el, hull_bm(box_points((0.21 * k, 0.21 * k, 0.28 * k), (0.8, 0.8))), "glow", at=at, tint=LAMP)
        self.detail(el, hull_bm(box_points((0.30 * k, 0.30 * k, 0.06 * k))), "iron", at=(x, y, z - 0.16 * k))
        self.detail(el, hull_bm(box_points((0.32 * k, 0.32 * k, 0.12 * k), (0.35, 0.35))), "iron", at=(x, y, z + 0.18 * k))

    def banner(self, x, y, z1, w, h, rot=0.0, field=CREAM, mark=PLUM, tip=0.38, lean=2.0, rod=True, **kw):
        """Hanging cloth with a pointed end and a painted border. Its face looks toward local -Y; the top edge is at z1."""
        t = 0.025
        poly = [(-w / 2, 0), (w / 2, 0), (w / 2 * 0.94, -h + tip), (0, -h), (-w / 2 * 0.94, -h + tip)]
        m = xform((x, y, z1), (lean, 0, rot))
        kw.setdefault("cells", 4)
        el = self.hull([Vector((a, s * t, b)) for s in (-1, 1) for a, b in poly], "cloth", tint=field, m=m, bev=0.0, grain="z", vary=0.03, **kw)
        flat = lambda pts, d=0.008, tint=mark, y0=0.0: self.detail(
            el, hull_bm([Vector((a, q, b)) for q in (-t - d + y0, t + d - y0) for a, b in pts]), "cloth", m=m, tint=tint, grain="z")
        for sx in (-1, 1):  # side stripes that follow the point
            a, b = w / 2, w / 2 - 0.13
            flat([(sx * a, -0.02), (sx * b, -0.02), (sx * b * 0.94, -h + tip + 0.055), (sx * a * 0.94, -h + tip)])
            flat([(sx * a * 0.94, -h + tip + 0.04), (sx * a * 0.94, -h + tip), (0, -h), (0, -h + 0.16)], 0.010)
        if rod:
            self.detail(el, tube_bm([(-w / 2 - 0.12, 0, 0.0), (w / 2 + 0.12, 0, 0.0)], 0.05, 6), "timber", m=m)
        cz, q = -(h - tip) * 0.47, w * 0.23  # a four-pointed star over a diamond
        flat([(0, cz + q * 1.9), (q * 0.42, cz), (0, cz - q * 1.9), (-q * 0.42, cz)], 0.008)
        flat([(q * 1.25, cz), (0, cz + q * 0.42), (-q * 1.25, cz), (0, cz - q * 0.42)], 0.011)
        flat([(q * 0.30, cz), (0, cz + q * 0.42), (-q * 0.30, cz), (0, cz - q * 0.42)], 0.016, OCHRE)
        return el

    def ivy(self, el, path, y, width=0.3, n=8, size=0.2, seed=0):
        """Overlapping leaf clumps that climb a wall face at depth y along path [(x, z), ...]."""
        import random
        r = random.Random(seed)
        for i in range(n):
            t = i / max(1, n - 1) * (len(path) - 1)
            k = min(int(t), len(path) - 2)
            (xa, za), (xb, zb) = path[k], path[k + 1]
            f = t - k
            s = size * r.uniform(0.8, 1.25) * (1.1 - 0.3 * i / n)
            x, z = xa + (xb - xa) * f + r.uniform(-width, width), za + (zb - za) * f + r.uniform(-0.12, 0.12)
            tint = r.choice(["#ffffff", "#dce8b8", "#c4dca0", "#f4f0c0"])
            self.detail(el, blob_bm(1.0, 1, squash=(s, r.uniform(0.05, 0.10), s * r.uniform(0.75, 1.0)), noise=0.2, seed=seed * 50 + i), "leaf",
                        at=(x, y - 0.01, z), rot=(r.uniform(-7, 7), r.uniform(-50, 50), r.uniform(-7, 7)), tint=tint)


def arc(a, b, z0, t):
    """Point on an ellipse with half axes a, b centered at (0, z0). t = 0 is the crown, +-90 the springing."""
    t = math.radians(t)
    return a * math.sin(t), z0 + b * math.cos(t)
