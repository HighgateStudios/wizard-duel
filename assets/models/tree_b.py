"""Tall spruce: a straight tapering trunk with ragged, drooping skirts of branches. About 9.5 m tall."""
import math

import bmesh
from mathutils import Vector

from wdkit import Structure, hull_bm
from yardkit import boughs, extra, limb, moved, solid

s = Structure(seed=5)
r = s.r
BARK = "#c8b0a4"
trunk = limb(s, [(0, 0, 0), (0.07, 0.03, 1.7), (0.02, -0.03, 3.7), (0.10, 0.02, 5.8), (0.12, 0.0, 7.9)], [0.40, 0.31, 0.26, 0.20, 0.12], tint=BARK,
             sides=7, bev=0.04, anchor=True, cells=4, hp=1.7)
for i in range(5):
    a = i * math.tau / 5 + r.uniform(-0.25, 0.25)
    d, n = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    pts = [d * 0.2 + n * k + Vector((0, 0, z)) for k in (-0.15, 0.15) for z in (-0.05, 0.32)] + [d * 0.28 + Vector((0, 0, 0.6))]
    pts += [d * r.uniform(0.66, 0.8) + n * k + Vector((0, 0, z)) for k, z in ((-0.06, -0.05), (0.06, -0.05), (0, 0.07))]
    extra(trunk[0], hull_bm(pts), "timber", BARK, grain="x", shade=r.uniform(0.86, 1.0))


def skirt(z0, z1, rad, top, n, off, tint, mate):
    """One tier: a convex cone that collides, and two rings of drooping boughs with pointed, folded tips."""
    H = z1 - z0
    ph = r.uniform(0, 6.28)
    at = (off[0], off[1], z0)
    hull = [Vector((math.cos(ph + i / 8 * math.tau) * rad * 0.80, math.sin(ph + i / 8 * math.tau) * rad * 0.80, H * 0.10)) for i in range(8)]
    hull += [Vector((math.cos(ph + i / 5 * math.tau) * top, math.sin(ph + i / 5 * math.tau) * top, H)) for i in range(5)]

    def shade(c):
        q = math.hypot(c.x, c.y) / rad
        return 0.58 + 0.52 * min(1.0, q) ** 1.3 + 0.05 * math.sin(c.x * 40 + c.y * 31)
    cone = hull_bm(hull)
    el = solid(s, hull, "leaf", tint, at=at, show=cone, frags=[moved(b, (0, 0, H * 0.42)) for b in boughs(r, (rad * 0.86, rad * 0.86, H * 0.62), 7, spread=0.5, size=0.5)], hp=1.6, uv_scale=0.6, shade_fn=lambda c: 0.55 if c.z < H * 0.12 else 0.74, vary=0.05)
    for ring, (cnt, reach, za, zb, tn) in enumerate(((n, 1.0, 0.44, -0.10, tint), (n - 1, 0.84, 0.62, 0.10, mate), (n - 3, 0.62, 0.86, 0.36, tint))):
        bm = bmesh.new()
        for i in range(cnt):
            a = ph + (i + 0.5 * ring + r.uniform(-0.16, 0.16)) / cnt * math.tau
            d, t = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
            R = rad * reach * r.uniform(0.86, 1.14)
            w = math.tau * R / cnt * 0.62
            zt = H * zb + r.uniform(-0.08, 0.08)
            base = d * (top * 0.7 + 0.05) + Vector((0, 0, H * za + 0.18))
            mid = d * R * 0.66 + Vector((0, 0, H * (za * 0.45 + zb * 0.55) + 0.12))
            tip = d * R + Vector((0, 0, zt))
            v = [bm.verts.new(p) for p in (base, mid + Vector((0, 0, 0.10)), mid + t * w - Vector((0, 0, 0.13)), mid - t * w - Vector((0, 0, 0.13)), tip,
                                           mid - d * R * 0.25 - Vector((0, 0, 0.22)))]
            for q in ((0, 2, 1), (0, 1, 3), (1, 2, 4), (1, 4, 3), (5, 4, 2), (5, 3, 4)):
                f = bm.faces.new([v[k] for k in q])
                f.normal_update()
        extra(el, bm, "leaf", tn, at=at, shade_fn=shade, uv_scale=0.6, uv_off=(r.random(), r.random()))
    return el


DEEP, MID = "#cfe8c4", "#eef6b0"
tiers = [(1.55, 3.55, 2.05, 0.42), (2.85, 4.85, 1.82, 0.36), (4.15, 6.05, 1.52, 0.30), (5.40, 7.20, 1.22, 0.24), (6.55, 8.30, 0.94, 0.16), (7.60, 9.60, 0.66, 0.03)]
for i, (z0, z1, rad, top) in enumerate(tiers):
    skirt(z0, z1, rad, top, [11, 10, 9, 8, 7, 6][i], (0.06 + r.uniform(-0.06, 0.06), r.uniform(-0.06, 0.06)), DEEP, MID)
s.export(label="Spruce")
