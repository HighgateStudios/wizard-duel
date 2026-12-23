"""Broadleaf tree: a fat crooked trunk, four limbs, and six leaf masses that can be blown off one by one. About 7.5 m tall."""
import math

from mathutils import Vector

from wdkit import Structure, hull_bm
from yardkit import clump, extra, limb, rough_ball

s = Structure(seed=11)
BARK = "#d9c2ae"
trunk = limb(s, [(0, 0, 0), (0.16, 0.05, 1.45), (-0.10, 0.02, 2.75), (0.12, 0.10, 4.1)], [0.52, 0.40, 0.36, 0.25], tint=BARK, sides=8, bev=0.05,
             anchor=True, cells=5, hp=1.7)
# root flares: thick wedges that run out into the ground
for i in range(5):
    a = i * math.tau / 5 + s.r.uniform(-0.25, 0.25)
    ln = s.r.uniform(0.82, 1.08)
    d, n = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    pts = [d * 0.25 + n * k + Vector((0, 0, z)) for k in (-0.2, 0.2) for z in (-0.05, 0.42)] + [d * 0.36 + Vector((0, 0, 0.78))]
    pts += [d * ln + n * k + Vector((0, 0, z)) for k, z in ((-0.07, -0.05), (0.07, -0.05), (0, 0.09))]
    pts += [d * 0.62 + n * k + Vector((0, 0, 0.20)) for k in (-0.10, 0.10)]
    extra(trunk[0], hull_bm(pts), "timber", BARK, grain="x", bev=0.03, shade=s.r.uniform(0.86, 1.0))
# a few moss cushions where trunk and roots meet
for x, y, z, q in ((-0.42, -0.30, 0.42, 0.20), (0.34, -0.42, 0.18, 0.22), (-0.62, 0.05, 0.12, 0.17)):
    extra(trunk[0], rough_ball(s.r, (q, q, q * 0.62), 1, 0.12), "grass", "#e4f0a8", at=(x, y, z))

L1 = limb(s, [(0.10, 0.05, 2.5), (1.05, -0.35, 3.35), (1.75, -0.55, 4.25)], [0.24, 0.19, 0.13], tint=BARK, cells=3)
L2 = limb(s, [(-0.05, 0.0, 2.55), (-1.05, -0.40, 3.5), (-1.7, -0.6, 4.3)], [0.23, 0.18, 0.12], tint=BARK, cells=3)
L3 = limb(s, [(0.0, 0.1, 3.0), (0.2, 1.25, 4.3)], [0.22, 0.13], tint=BARK, cells=3)
L4 = limb(s, [(0.05, 0.05, 3.9), (-0.15, -0.35, 5.3)], [0.23, 0.13], tint=BARK, cells=3)

HP = 1.8  # one fireball takes off one mass, not the whole crown
DEEP, MID, SUN = "#e8ffd0", "#ffffb0", "#ffe980"
clump(s, (1.95, -0.60, 4.70), (1.60, 1.45, 1.20), MID, SUN, hp=HP)
clump(s, (-1.85, -0.70, 4.85), (1.62, 1.50, 1.22), DEEP, MID, hp=HP)
clump(s, (0.25, 1.45, 4.95), (1.70, 1.40, 1.22), DEEP, MID, lumps=9, hp=HP)
clump(s, (0.10, -1.30, 5.70), (1.45, 1.20, 1.02), SUN, MID, lumps=9, hp=HP)
clump(s, (-0.10, 0.10, 6.45), (1.75, 1.65, 1.28), MID, SUN, lumps=9, hp=HP)
s.export(label="Oak")
