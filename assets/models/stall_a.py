"""Fruit and vegetable stall with a moss and cream awning. The counter is solid cover, the awning can be landed on."""
from mathutils import Matrix, Vector
from propkit import (CREAM, MOSS, apples, attach, batten, cabbage, cloth_strip, face_m, finish, lean, lit, post, pot_points, pumpkin, tile, tongue)
from wdkit import Structure, box_points, hull_bm, xform

s = Structure(seed=21)
FRONT, MID, BACK = (-0.95, 2.03), (0.12, 2.27), (0.95, 2.74)  # awning top line: y, z

# frame
for sx in (-1, 1):
    post(s, sx * 1.24, -0.66, 0, 1.93, 0.21)
    post(s, sx * 1.22, 0.70, 0, 1.12, 0.21, taper=0.95, cells=2)
    u = post(s, sx * 1.22, 0.70, 1.10, 2.42, 0.20, anchor=False, cells=2)
    attach(u, hull_bm(box_points((0.235, 0.235, 0.09))), "iron", at=(sx * 1.22, 0.70, 1.115))  # strap over the joint
    lit(s.beam((sx * 1.21, -0.86, 1.80), (sx * 1.21, 0.86, 2.36), 0.13, depth=0.16, cells=2, bev=0))
lit(s.beam((-1.36, -0.68, 1.945), (1.36, -0.68, 1.935), 0.15, depth=0.16, cells=3, bev=0.025))
lit(s.beam((-1.3, 0.12, 2.12), (1.3, 0.12, 2.13), 0.12, depth=0.14, cells=2, bev=0))
lit(s.beam((-1.36, 0.70, 2.45), (1.36, 0.70, 2.46), 0.15, depth=0.16, cells=3, bev=0.025))

# counter: three bays of upright boards under a thick top
for i, x in enumerate((-0.77, 0, 0.77)):
    with tile(1.6):
        b = s.box((0.76, 0.66, 0.86), (x, -0.3, 0.43), "boards", grain="z", anchor=True, cells=4, bev=0, tint=(CREAM, "#c3d09a", CREAM)[i], hp=1.6)
    f = xform((x, -0.3, 0.43)) @ face_m((0.76, 0.66, 0.86), "front", -0.004)
    for y, w in ((-0.33, 0.16), (0.33, 0.13)):
        attach(b, batten(0.765, w, 0.05, r=s.r), "timber", m=f @ Matrix.Translation((0, y, 0)), tint="#f4dcc0", uv_off=(s.r.random(), s.r.random())).shade = 1.25
for sx in (-1, 1):
    s.box((1.24, 0.86, 0.1), (sx * 0.605, -0.32, 0.90), "planks", rot=(0, 0, sx * 0.6), cells=3, bev=0.025, tint="#ffe8c8", hp=1.3)["pieces"][0].shade = 1.2

# three sloped trays
tops = []
for x, yaw in ((-0.79, 2), (0.0, -1), (0.79, -2)):
    W, D, a, c = 0.72, 0.62, 0.13, 0.30
    m = xform((x, -0.36, 0.945), (0, 0, yaw))
    pts = [Vector((sx * W / 2, sy * D / 2, z)) for sx in (-1, 1) for sy, z in ((-1, 0), (1, 0), (-1, a), (1, c))]
    t = s.hull(pts, "planks", m=m, cells=2, bev=0.015, tint="#d8b890", hp=0.8)
    ang = 15.4
    top = m @ xform((0, 0, (a + c) / 2), (ang, 0, 0))
    for size, at in (((W + 0.04, 0.045, 0.16), (0, -D / 2, 0.0)), ((W + 0.04, 0.045, 0.14), (0, D / 2 + 0.01, 0.0)),
                     ((0.045, D, 0.13), (-W / 2, 0, 0.0)), ((0.045, D, 0.13), (W / 2, 0, 0.0))):
        attach(t, hull_bm(box_points(size)), "timber", m=top @ xform(at), tint="#fff0dc", grain="x" if size[0] > 0.1 else "y").shade = 1.2
    tops.append((t, top))
t, top = tops[0]
apples(s, t, [(-0.25 + 0.165 * i + 0.03 * (j % 2), -0.21 + 0.15 * j, 0.03 + 0.012 * ((i + j) % 2)) for j in range(4) for i in range(4)][:12] + [(-0.09, -0.06, 0.13), (0.1, 0.03, 0.135)], top, 0.088)
t, top = tops[1]
for x, y, r in ((-0.17, -0.1, 0.155), (0.17, -0.08, 0.17), (0.0, 0.17, 0.15)):
    pumpkin(s, t, r, top @ xform((x, y, -0.02), (-8, s.r.uniform(-8, 8), s.r.uniform(0, 90))), tint=("#d98f3e", "#cf7f34", "#dca04c")[int(r * 100) % 3])
t, top = tops[2]
for x, y, r in ((-0.19, -0.13, 0.135), (0.13, -0.12, 0.145), (0.2, 0.17, 0.125), (-0.12, 0.16, 0.13)):
    cabbage(s, t, r, top @ xform((x, y, 0.085), (s.r.uniform(-12, 12), s.r.uniform(-12, 12), s.r.uniform(0, 60))))

# one big pumpkin for the ground
R, m = 0.27, xform((-0.62, -0.80, 0), (0, 0, 20))
p = s.hull(pot_points([(R * 0.62, 0), (R * 0.95, R * 0.53), (R * 0.78, R * 1.14), (R * 0.2, R * 1.3)], 8), "paint", m=m, tint="#d98a3a", anchor=True, cells=4, hp=0.3, bev=0)
p["pieces"].clear()
pumpkin(s, p, R, m, ribs=8)

# awning: seven stripes, each in two pieces that rest on the rails
N, W = 7, 2.8
for i in range(N):
    u0, u1 = -W / 2 + W * i / N, -W / 2 + W * (i + 1) / N
    tint = CREAM if i % 2 else MOSS
    d = s.r.uniform(-0.02, 0.02)
    e = cloth_strip(s, (FRONT[0] + d, FRONT[1]), MID, u0, u1, tint=tint, cells=3)
    attach(e, tongue(W / N - 0.012, 0.25 + d), "cloth", m=xform(((u0 + u1) / 2, FRONT[0] + d + 0.035, FRONT[1] - 0.012), (90 - 6, 0, 0)), tint=tint)
    cloth_strip(s, MID, BACK, u0, u1, tint=tint, cells=2, bev=0.012 if i in (0, N - 1) else 0)
s.deform = lean(0.012, -0.008)
finish(s, "Fruit stall")
