"""Rough tavern table with two benches, three mugs, a jug, bread and cheese."""
import math

from mathutils import Vector
from propkit import CREAM, attach, finish, handle, lit, loaf_bm, mug, solid_lathe, tile
from wdkit import Structure, hull_bm, lathe_bm, xform

s = Structure(seed=17)
Z = 0.82
# trestles
for sx in (-1, 1):
    pts = [Vector((sx * 0.66 + dx, y, z)) for dx in (-0.075, 0.075) for y, z in ((-0.36, 0), (0.36, 0), (-0.25, Z - 0.09), (0.25, Z - 0.09))]
    lit(s.hull(pts, "timber", grain="z", bev=0.03, anchor=True, cells=3, hp=0.8), 1.2)
lit(s.beam((-0.84, 0, 0.36), (0.84, 0, 0.37), 0.10, depth=0.13, cells=2, bev=0.02), 1.2)
# top: three thick planks of different length
tops = []
for i, (y, x0, x1) in enumerate(((-0.29, -0.97, 0.99), (0.0, -1.0, 0.95), (0.29, -0.96, 1.0))):
    with tile(1.3):
        tops.append(lit(s.box((x1 - x0, 0.29, 0.11), ((x0 + x1) / 2, y, Z - 0.045), "planks", rot=(0, 0, s.r.uniform(-0.8, 0.8)), bev=0.025, cells=3,
                              tint=("#ffe8c8", "#f4d8b0", "#ffe0b8")[i]), 1.2))
TOP = Z + 0.01
# benches, each on two splayed legs
for sy in (-1, 1):
    y = sy * 0.68
    r = s.r.uniform(-3, 3)
    for sx in (-1, 1):
        x = sx * 0.62
        pts = [Vector((x + dx, y + dy, z)) for dx in (-0.06, 0.06) for dy, z in ((-0.17, 0), (0.17, 0), (-0.11, 0.40), (0.11, 0.40))]
        s.hull(pts, "timber", grain="z", bev=0.02, anchor=True, cells=2, hp=0.8)
    lit(s.box((1.78 + 0.08 * sy, 0.32, 0.09), (0.03 * sy, y, 0.43), "planks", rot=(0, 0, r * 0.4), bev=0.025, cells=3, tint="#ffe4c0"), 1.15)
# what is on it
mug(s, tops[0], (-0.52, -0.27, TOP), -120, 1.15)
mug(s, tops[2], (-0.34, 0.27, TOP), 60, 1.1, "#ffd8a0")
mug(s, tops[0], (0.58, -0.30, TOP), -30, 1.15)
m = xform((0.06, 0.06, TOP), (0, 0, 200))
prof = [(0.075, 0), (0.125, 0.10), (0.12, 0.17), (0.06, 0.27), (0.085, 0.35), (0.06, 0.35), (0.04, 0.29)]
jug = solid_lathe(s, prof, [(0.075, 0), (0.125, 0.10), (0.12, 0.17), (0.085, 0.35)], m, "paint", "#6f9f98", 10, cells=3, hp=0.3, shade_fn=lambda c: 0.4 if c.z > 0.29 and math.hypot(c.x, c.y) < 0.06 else 0.8 + c.z)
attach(jug, lathe_bm([(0.128, 0.10), (0.125, 0.165)], 10, cap=False), "paint", m=m, tint=CREAM, smooth=True)
handle(jug, 0.065, 0.10, 0.32, m, 0.09, 0.02, tint="#6f9f98")
# plate with a loaf and a wedge of cheese
pm = xform((0.36, 0.20, TOP), (0, 0, 15))
attach(tops[2], lathe_bm([(0.12, 0), (0.21, 0.03), (0.19, 0.035), (0, 0.02)], 10, cap=False), "timber", m=pm, tint="#e8c890")
attach(tops[2], loaf_bm(0.28, 0.16, 0.12), "paint", m=pm @ xform((-0.02, 0.05, 0.022), (0, 0, 20)), tint="#dda05a", smooth=True, shade_fn=lambda c: 0.8 + 4 * c.z)
attach(tops[2], hull_bm([Vector(p) for p in ((-0.08, -0.05, 0), (0.09, -0.09, 0), (0.09, 0.0, 0), (-0.08, -0.05, 0.075), (0.09, -0.09, 0.075), (0.09, 0.0, 0.075))]), "paint",
       m=pm @ xform((0.02, -0.05, 0.025)), tint="#f6d068").shade = 1.15
finish(s, "Tavern table")
