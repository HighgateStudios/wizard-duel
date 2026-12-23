"""Terrain: flat where people fight (collision is the plane z = 0), rolling hills beyond the walls.

Vertex color drives the ground shader: R = dirt, G = cobbles, B = brightness.
Keep ROADS and PLAZAS in step with src/world/layout.ts. Coordinates here are GAME x and z.
"""
import math
import random

import bmesh
import bpy
from mathutils import Vector, noise

import wdkit
from wdkit import Model

PLAZA = (0.0, 0.0, 10.5)
ROADS = [  # half width, cobbled (0..1), points
    (2.7, 1.0, [(0, 0), (0.6, -12), (0, -22), (0, -31)]),       # to the north gate
    (2.0, 0.55, [(0, 0), (12, 1.5), (22, -1), (33, -2)]),        # east street
    (1.9, 0.45, [(0, 0), (-12, 2), (-22, 0.5), (-33, 2)]),       # west street
    (2.0, 0.5, [(0, 0), (-0.5, 12), (1.0, 23), (0, 34)]),        # south street
    (1.3, 0.0, [(-26, -25), (-12, -25.5), (0, -24), (14, -25.5), (26, -25)]),  # along the wall
    (1.2, 0.0, [(20, -2), (24, 9), (17, 19), (2, 24), (-14, 22), (-25, 14), (-21, 1)]),  # back lane
]
WORN = [(-12, -6, 6), (12, -5, 6), (-15, 11, 7), (14, 10, 6), (-11, -17, 5), (12, -17, 5), (5, 20, 5), (-6, 20, 5), (24, -17, 5), (22, 21, 5), (-24, 22, 5), (-25, -7, 5)]
HALF = 36.0


def seg(p, a, b):
    ax, ay = a
    dx, dy = b[0] - ax, b[1] - ay
    t = max(0, min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(p[0] - ax - dx * t, p[1] - ay - dy * t)


def sm(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def fbm(x, y, f):
    return noise.fractal(Vector((x * f, y * f, 3.7)), 0.8, 2.0, 4)


def paint(x, z):
    n = fbm(x, z, 0.16) * 0.9
    dirt = cob = 0.0
    d = math.hypot(x - PLAZA[0], z - PLAZA[1]) + n * 1.4
    cob = sm(PLAZA[2] + 0.4, PLAZA[2] - 1.0, d)
    dirt = sm(PLAZA[2] + 3.6, PLAZA[2] + 0.4, d)
    for hw, c, pts in ROADS:
        d = min(seg((x, z), a, b) for a, b in zip(pts, pts[1:])) + n * 0.8
        dirt = max(dirt, sm(hw + 1.1, hw - 0.4, d))
        far = sm(26, 12, math.hypot(x, z)) if c < 1 else 1
        cob = max(cob, sm(hw - 0.2, hw - 1.0, d) * c * far)
    for wx, wz, r in WORN:
        dirt = max(dirt, 0.92 * sm(r + 0.6, r - 2.2, math.hypot(x - wx, z - wz) + n * 2.2))
    dirt = max(dirt, 0.62 * sm(0.25, 0.75, fbm(x + 40, z, 0.07) + 0.2))
    return dirt, cob, 0.90 + 0.10 * fbm(x, z + 20, 0.05)


def height(x, z):
    r = max(abs(x), abs(z)) * 0.72 + math.hypot(x, z) * 0.28
    out = sm(HALF + 3, HALF + 42, r)
    h = out * (9 + 7 * fbm(x, z, 0.018) + 5 * sm(70, 150, r))
    return h - 0.012 + 0.012 * fbm(x, z, 0.5) if r < HALF + 3 else h - 0.012


m = Model()
m.part("ground")
bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")
fine = [i for i in range(-42, 43)]
coarse = [44, 47, 51, 56, 62, 70, 80, 95, 115, 145]
axis = [-c for c in reversed(coarse)] + fine + coarse
grid = [[bm.verts.new((x, -z, height(x, z))) for x in axis] for z in axis]
for j in range(len(axis) - 1):
    for i in range(len(axis) - 1):
        f = bm.faces.new((grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1], grid[j][i]))
        f.smooth = True
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x / 2, lp.vert.co.y / 2)
m.add("ground", bm, "grass", uv="keep", smooth=True)


def splat_export(**meta):
    """Write the blend weights straight into the exported color attribute."""
    real = wdkit._object

    def patched(name, pieces, origin, *a, **k):
        ob = real(name, pieces, origin, *a, **k)
        col = ob.data.color_attributes["Col"].data
        for lp in ob.data.loops:
            p = ob.data.vertices[lp.vertex_index].co
            col[lp.index].color = (*paint(p.x, -p.y), 1.0)
        ob.data.set_sharp_from_angle(angle=math.pi)
        return ob
    wdkit._object = patched
    m.export(ao=False, **meta)


splat_export(label="Ground")
