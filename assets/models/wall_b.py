"""Town wall with a thatched guard shelter over the walk, a banner, and ivy. Same interface as wall_a."""
from fortkit import BACK, BAND, EDGE, FACE, FOOT, PAR, UPPER, WALK, Fort
from wdkit import box_points, hull_bm

s = Fort(seed=23)
H = 2.0
c0 = s.course(0, [-H, -0.66, 1.23, H], -FACE, FACE, H, foot=(0.05, 0.05), cells=5, hp=FOOT)
c1 = s.course(1, [-H, -0.41, 1.08, H], -FACE, 0.05, H)
s.course(1, [-H, 0.37, H], 0.03, FACE, H, hp=BACK, split=False)
c2 = s.course(2, [-H, -0.37, 0.61, H], -FACE, -0.10, H)
s.course(2, [-H, 0.61, H], -0.12, FACE, H, hp=BACK, split=False)
c3 = s.course(3, [-H, -0.60, 1.23, H], -FACE, 0.05, H, hp=UPPER)
s.course(3, [-H, 0.25, H], 0.03, FACE, H, hp=BACK)
s.slab(-H, 0.50, half=H, cells=5)
s.slab(0.50, H, half=H)
s.parapet([-H, 0.50, H], half=H)
# Shelter: beams laid in the walk carry the front posts, the back posts stand on the parapet. The beams stick out over
# the village side at 3.44 m, high enough to pass under while climbing stairs that start in front of this segment.
P, YF, YB, ZP = 1.02, -1.32, 0.84, 5.62
for x in (-P, P):
    b = s.beam((x, -1.60, 3.53), (x, 0.50, 3.53), 0.30, depth=0.17, cells=3, hp=1.2, wobble=0.002)
    s.detail(b, hull_bm(box_points((0.26, 0.60, 0.24))), "timber", at=(x, -1.22, 3.36), grain="y")
    s.detail(b, hull_bm(box_points((0.15, 0.46, 0.15))), "timber", at=(x, -1.18, 3.14), rot=(-45, 0, 0), grain="y")
    s.box((0.28, 0.28, ZP - 3.58), (x, YF, (ZP + 3.58) / 2), "timber", taper=(0.88, 0.88), bev=0.045)
    s.box((0.28, 0.28, ZP - BAND + 0.02), (x, YB, (ZP + BAND) / 2 - 0.01), "timber", taper=(0.88, 0.88), bev=0.045, cells=2)
for y in (YF, YB):
    s.beam((-1.46, y, ZP + 0.10), (1.46, y, ZP + 0.10), 0.24, depth=0.24, cells=4)
s.box((1.80, 0.14, 0.86), (0, YB + 0.05, BAND + 0.42), "planks", rot=(1, 0, 0.6), cells=4, bev=0.025, grain="z", tint="#f0dcc0")
ym, half, k = (YF + YB) / 2, (YB - YF) / 2, 0.88
zr = ZP + 0.2 + half * k
for sg in (-1, 1):
    for el in s.roof(-1.74, 1.74, (ym + sg * (half + 0.46), zr - (half + 0.46) * k), (ym, zr), "thatch", 2, 1, 0.36, cells=5):
        pass
for i in (-1, 1):  # ridge roll
    s.detail(s.els[-1 if i > 0 else -2], hull_bm([(i * 0.89 + sx * 0.90, ym + y, zr + z) for sx in (-1, 1) for y, z in
             ((-0.34, 0.12), (-0.26, 0.34), (-0.08, 0.57), (0.08, 0.57), (0.26, 0.34), (0.34, 0.12))]), "thatch", tint="#e6cfa8", uv="kit")
s.flush(s.banner(0.02, -EDGE - 0.03, 3.12, 1.0, 1.95, lean=1.0), 0.075)
# Ivy climbs the right-hand side
for el, path, n, sd in ((c0[2], [(1.7, 0.1), (1.45, 0.8)], 7, 1), (c1[2], [(1.4, 0.95), (1.6, 1.7)], 6, 2), (c2[2], [(1.35, 1.85), (1.75, 2.5)], 6, 3),
                        (c3[2], [(1.75, 2.7), (1.7, 3.1)], 3, 5), (c0[0], [(-1.8, 0.1), (-1.5, 0.45)], 4, 4)):
    s.ivy(el, path, -FACE - 0.03, 0.26, n, 0.29, sd)
s.export(label="Town wall with a shelter")
