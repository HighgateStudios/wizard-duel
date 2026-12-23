"""A pile of plump grain sacks, one open. Every sack is its own element."""
import math

import bmesh
from mathutils import Matrix, Vector
from propkit import BRICK, MOSS, OCHRE, PLUM, attach, finish, outward, plate
from wdkit import Structure, lathe_bm, xform

s = Structure(seed=9)
SEG = 10


def ring(r, z, sq, wob):
    """Rounded square, a little lumpy."""
    out = []
    for i in range(SEG):
        a = (i + 0.5) / SEG * math.tau
        k = r / (abs(math.cos(a)) ** sq + abs(math.sin(a)) ** sq) ** (1 / sq) * wob[i]
        out.append(Vector((k * math.cos(a) * 1.12, k * math.sin(a) * 0.9, z)))
    return out


def sack(at, r, h, rot=(0, 0, 0), tint="#e0bd84", anchor=True, patch=None, neck=True, stripes=(), paint=MOSS):
    m = xform(at, rot)
    wob = [s.r.uniform(0.95, 1.06) for _ in range(SEG)]
    levels = [(0.80, 0.0), (1.0, 0.16), (1.02, 0.44), (0.86, 0.74), (0.42, 0.95)] if neck else [(0.80, 0.0), (1.0, 0.18), (1.0, 0.50), (0.92, 0.86), (0.88, 1.0)]
    pts = [p for k, z in levels for p in ring(r * k, h * z, 2.7, wob)]
    e = s.hull(pts, "cloth", m=m, tint=tint, bev=0, cells=4, hp=2.2, anchor=anchor, vary=0.06, smooth=True, uv="local",
               shade_fn=lambda c: 0.98 + 0.24 * min(1.0, c.z / h))
    if neck:  # gathered top with a cord
        z = h * 0.93
        n = 12
        bm = lathe_bm([(r * 0.40, z - 0.03), (r * 0.24, z + 0.05), (r * 0.46, z + 0.17), (r * 0.12, z + 0.13)], n, cap=False)
        for v in bm.verts:
            i = round(math.atan2(v.co.y, v.co.x) / math.tau * n)
            if i % 2 and v.co.z > z + 0.1:
                v.co.x *= 0.72
                v.co.y *= 0.72
                v.co.z -= 0.025
        attach(e, bm, "cloth", m=m, tint=tint, shade_fn=lambda c: 0.55 if c.z > z + 0.12 and math.hypot(c.x, c.y) < r * 0.28 else 0.86 if c.z < z + 0.05 else 1.1)
        attach(e, lathe_bm([(r * 0.24, z + 0.025), (r * 0.33, z + 0.05), (r * 0.24, z + 0.075)], 8, cap=False), "cloth", m=m, tint=BRICK)
    for z0, z1 in stripes:  # painted bands that follow the swell of the sack
        k = lambda z: next(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) for a, b in zip(levels, levels[1:]) if a[1] <= z <= b[1])
        bm = bmesh.new()
        lo, hi = [[bm.verts.new(p) for p in ring(r * k(z) * 1.012 + 0.003, h * z, 2.7, wob)] for z in (z0, z1)]
        for i in range(SEG):
            bm.faces.new((lo[i], lo[(i + 1) % SEG], hi[(i + 1) % SEG], hi[i]))
        attach(e, outward(bm, (0, 0, h * z0)), "cloth", m=m, tint=paint, smooth=True)
    if patch:
        ang, zz, tp = patch
        pm = m @ Matrix.Rotation(math.radians(ang), 4, "Z") @ Matrix.Translation((r * 1.03, 0, h * zz)) @ xform((0, 0, 0), (90, 0, 90)) @ Matrix.Rotation(0.15, 4, "Z")
        attach(e, plate([(-0.09, -0.08), (0.085, -0.09), (0.09, 0.08), (-0.08, 0.09)], 0.022, c=0.01), "cloth", m=pm, tint=tp)
    return e


sack((-0.34, 0.16, 0), 0.31, 0.50, (0, 0, 12), "#f0d6a4", stripes=((0.46, 0.62),), paint=MOSS)
sack((0.28, 0.24, 0), 0.32, 0.52, (0, 0, -20), "#f6e2ba", stripes=((0.46, 0.62),), paint=BRICK)
sack((-0.02, 0.02, 0.36), 0.27, 0.44, (-74, 0, 24), "#ecd09a", anchor=False, stripes=((0.24, 0.42),), paint=PLUM)
o = sack((0.34, -0.36, 0), 0.29, 0.42, (0, 0, 8), "#f2dcae", neck=False, stripes=((0.34, 0.43), (0.50, 0.59)), paint=BRICK)
sack((-0.40, -0.42, 0), 0.25, 0.40, (0, 0, 40), "#e8c68e", stripes=((0.36, 0.52),), paint=OCHRE)
# the open one: rolled rim and heaped grain
m = xform((0.34, -0.36, 0), (0, 0, 8)) @ Matrix.Diagonal((1.10, 0.92, 1, 1))
attach(o, lathe_bm([(0.245, 0.36), (0.30, 0.385), (0.305, 0.43), (0.255, 0.455), (0.215, 0.41)], 10, cap=False), "cloth", m=m, tint="#fae6c0", smooth=True)
attach(o, outward(lathe_bm([(0.235, 0.405), (0.15, 0.475), (0, 0.51)], 10, cap=False)), "thatch", m=m, tint="#fff0c0", uv_scale=1.4)
finish(s, "Grain sacks")
