"""Street lamp: a crooked timber post, an iron arm toward +X, and a fat glowing lantern."""
import math

from mathutils import Vector
from propkit import attach, finish, lamp, lit
from wdkit import Structure, bevel, box_points, hull_bm, tube_bm

s = Structure(seed=27)
# footing stones and a post in three crooked lengths
s.box((0.56, 0.52, 0.26), (0, 0, 0.12), "stone", rot=(0, 0, 14), taper=(0.78, 0.78), wobble=0.03, bev=0.05, anchor=True, cells=3, hp=1.5, border=0)
P = [(0, 0, 0.0), (-0.05, 0.0, 1.10), (-0.10, 0.01, 2.10), (0.0, 0.0, 3.02)]
W = [0.27, 0.235, 0.205, 0.175]
for i in range(3):
    a, b = Vector(P[i]), Vector(P[i + 1])
    pts = [c + Vector((sx * w / 2, sy * w / 2, dz)) for c, w, dz in ((a, W[i], 0 if i == 0 else -0.02), (b, W[i + 1], 0)) for sx in (-1, 1) for sy in (-1, 1)]
    e = lit(s.hull(pts, "timber", grain="z", bev=0.035, anchor=i == 0, cells=3, hp=1.2, uv_off=(0.3, 0.1)), 1.3)
    if i < 2:  # iron bands over the joints
        w = W[i + 1] + 0.05
        attach(e, hull_bm(box_points((w, w, 0.10))), "iron", at=(b.x, b.y, b.z - 0.02))
cap = hull_bm(box_points((0.27, 0.27, 0.12), (0.45, 0.45)))
bevel(cap, 0.015)
attach(e, cap, "iron", at=(0.0, 0, 3.06), rot=(0, 5, 0))
# wall of the arm: a square iron bar with a scroll brace under it
AX, AZ = 0.74, 2.74
arm = s.beam((-0.18, 0, AZ - 0.02), (AX + 0.08, 0, AZ + 0.03), 0.075, depth=0.085, mat="iron", cells=1, bev=0.014, hp=0.6)
attach(arm, tube_bm([(-0.0, 0, 2.18), (0.13, 0, 2.22), (0.34, 0, 2.42), (0.50, 0, 2.70)], [0.038, 0.036, 0.034, 0.03], 5), "iron")
curl = [(AX + 0.06 + 0.075 * math.sin(t), 0, AZ + 0.11 - 0.075 * math.cos(t)) for t in (0.0, 0.9, 1.8, 2.7, 3.6, 4.5)]
attach(arm, tube_bm(curl, [0.034, 0.032, 0.03, 0.028, 0.026, 0.022], 5), "iron")
# the lantern: its own element, so it can be shot down
LW, LH, LZ = 0.38, 0.46, 2.21
hull = [Vector((sx * k * LW, sy * k * LW, z)) for k, z in ((0.50, -0.30), (0.62, -0.25), (0.62, 0.27), (0.18, 0.46)) for sx in (-1, 1) for sy in (-1, 1)]
L = s.hull(hull, "iron", at=(AX, 0, LZ), rot=(0, 0, 6), cells=1, bev=0, hp=0.4)
L["pieces"].clear()
lamp(L, (AX, 0, LZ), LW, LH, 6)
attach(L, tube_bm([(AX, 0, LZ + 0.40), (AX - 0.045, 0, LZ + 0.46), (AX, 0, LZ + 0.53), (AX + 0.045, 0, LZ + 0.46), (AX, 0, LZ + 0.40)], 0.02, 4, cap=False), "iron")
finish(s, "Street lamp")
