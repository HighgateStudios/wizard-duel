"""Corner tower for either end of the wall, 5 x 5 m. Solid stone up to the walk, open on three sides, under a crooked witch-hat roof."""
import math

from fortkit import BAND, EDGE, OCHRE, PLUM, UVS, WALK, Z, Fort, stone_uv
from mathutils import Matrix, Vector
from wdkit import blob_bm, box_points, hull_bm, lathe_bm, tube_bm

s = Fort(seed=17)
R = 2.5
# ---- stone keep: four courses of nine, then paving
CUT = [([-R, -0.66, 1.23, R], [-R, -0.66, 1.23, R], 0.14), ([-R, -0.41, 1.08, R], [-R, -1.41, 0.37, R], 0.04),
       ([-R, -0.37, 0.61, R], [-R, -0.37, 1.60, R], 0.0), ([-R, -0.60, 1.23, R], [-R, -0.60, 0.25, R], 0.0)]
for i, (xs, ys, foot) in enumerate(CUT):
    s.keep(xs, ys, Z[i], Z[i + 1], i, R, foot=foot, anchor=i == 0, hp=2.4 if i == 0 else 1.6, cells=4)
s.keep([-R, -0.89, 0.50, R], [-R, 0.50, R], Z[4], WALK, 4, R, foot=0.0, hp=1.1, wob=0.0, push=0.0, top=0.0, bev=0.04, split=False)
# ---- battlements on the outer side, returning along the ends as far as the wall walk
B0, B1 = 1.98, R + 0.04
UV = (0, (4.0 - BAND) * UVS / 2)
for a, b in ((-B1, -0.89), (-0.89, 0.50), (0.50, B1)):
    s.stones(a, b, B0, B1, WALK - 0.01, BAND, row=4, off=UV, wob=0.01, push=0.0, cells=4, hp=0.8, bev=0.045)
for a, b in ((-B1, -B0), (B0, B1)):
    s.stones(a, b, EDGE + 0.02, B0 + 0.02, WALK - 0.01, BAND, row=4, off=UV, wob=0.01, push=0.0, cells=3, hp=0.8, bev=0.045, split=False)
s.merlon(-0.78, w=0.95, y0=B0, y1=B1, z1=5.05)
s.merlon(0.80, w=0.95, y0=B0, y1=B1, z1=5.05, stone=(1, 3))
for sg in (-1, 1):  # these run along Y
    s.merlon(sg * 1.46, w=0.62, y0=-sg * B1 if sg > 0 else B0, y1=-sg * B0 if sg > 0 else B1, z1=4.98, rot=sg * 90, stone=(0, 1))
# ---- posts, plates, braces
P, ZP = 2.16, 5.74
for x in (-P, P):
    s.box((0.42, 0.42, ZP - WALK + 0.02), (x, -P, (ZP + WALK) / 2 - 0.01), "timber", taper=(0.86, 0.86), bev=0.055, hp=1.4)
    s.box((0.42, 0.42, ZP - BAND + 0.02), (x, P + 0.06, (ZP + BAND) / 2 - 0.01), "timber", taper=(0.88, 0.88), bev=0.055, hp=1.4, cells=2)
for q in (0, 90, 180, 270):
    s.base = Matrix.Rotation(math.radians(q), 4, "Z")
    s.beam((-P - 0.42, -P, ZP + 0.13 + (0.03 if q % 180 else 0)), (P + 0.42, -P, ZP + 0.13 + (0.03 if q % 180 else 0)), 0.32, depth=0.30, cells=4)
    for sg in (-1, 1):
        s.beam((sg * (P - 0.08), -P, ZP - 0.80), (sg * (P - 0.88), -P, ZP + 0.05), 0.20, depth=0.24, cells=2)
s.base = Matrix.Identity(4)
# ---- roof: a flared skirt that can be stood on, then a steep crooked cone
T = 0.30
R0, R1, R2, Z0, KT = 2.98, 1.78, 0.86, 5.48, 1.62
Z1 = Z0 + (R0 - R1) * 0.74
Z2 = Z1 + (R1 - R2) * 1.24
Z3 = Z2 + R2 * KT + 0.52
L0 = math.hypot(R0 - R1, Z1 - Z0)
L1 = math.hypot(R1 - R2, Z2 - Z1)
for side in range(4):
    s.base = Matrix.Identity(4)
    for a, b in ((-1, 0.005), (-0.005, 1)):
        el = s.hip(side, a * R0, b * R0, (R0, Z0), (R1, Z1), T, a * R1, b * R1, lip=0.07, cells=4)
    s.hip(side, -R1, R1, (R1, Z1), (R2, Z2), T, -R2, R2, s0=L0, cells=5)
cap = [Vector((x * R2, y * R2, Z2 + h)) for x in (-1, 1) for y in (-1, 1) for h in (0.0, T / math.cos(math.atan(1.24)))] + [Vector((0, 0, Z3))]
tip = s.hull([p - Vector((0, 0, Z2)) for p in cap], "shingle", at=(0, 0, Z2), bev=0.035, cells=4, tint="#f6e0d4")
# hip tiles, one run per corner and tier, on the slab next to them
n = len(s.els)
for c in range(4):
    m = Matrix.Rotation(math.radians(90 * c), 4, "Z")
    u0, u1 = T / math.cos(math.atan2(Z1 - Z0, R0 - R1)), T / math.cos(math.atan(1.24))  # height of each tier's top side over its underside
    for (ra, za), (rb, zb), el in (((R0 + 0.05, Z0 + u0 - 0.03), (R1, Z1 + u0), s.els[n - 13 + c * 3]), ((R1, Z1 + u1), (R2, Z2 + u1), s.els[n - 13 + c * 3 + 2]),
                                   ((R2, Z2 + u1), (0.04, Z3 - 0.04), tip)):
        a, b = Vector((-ra, -ra, za)), Vector((-rb, -rb, zb))
        d, side = (b - a).normalized(), Vector((1, -1, 0)).normalized()
        nor = side.cross(d) * (1 if side.cross(d).z > 0 else -1)
        s.detail(el, hull_bm([p + side * w + nor * h for p in (a, b) for w, h in ((-0.16, -0.05), (-0.09, 0.09), (0.09, 0.09), (0.16, -0.05))]),
                 "shingle", m=m, tint="#ffd8c0", uv="kit")
# finial and pennant
zt = Z3 - 0.06
s.detail(tip, lathe_bm([(0.0, 0.0), (0.12, 0.02), (0.15, 0.10), (0.10, 0.20), (0.045, 0.24), (0.035, 0.78), (0.0, 0.8)], 6), "iron", at=(0, 0, zt))
s.detail(tip, blob_bm(0.10, 1), "boards", at=(0, 0, zt + 0.82), tint=OCHRE)
s.detail(tip, hull_bm([Vector((x, y, z)) for y in (-0.02, 0.02) for x, z in ((0.03, 0.28), (0.03, 0.74), (0.95, 0.42))]), "cloth", at=(0, 0, zt), tint=PLUM)
# ---- dressing: a lantern inside, a banner on the village face
arm = s.beam((-P, -P + 0.05, 5.12), (-P + 0.62, -P + 0.05, 5.24), 0.12, cells=1)
s.lantern(arm, (-P + 0.52, -P + 0.05, 4.80), 1.2)
s.banner(-0.05, -R - 0.07, 3.28, 1.15, 2.35, lean=1.0)


def crook(p):
    """The hat bends to one side toward its tip."""
    t = max(0.0, p.z - 6.2)
    p.x += 0.060 * t * t
    p.y -= 0.022 * t * t
    return p


s.deform = crook
s.export(label="Wall tower")
