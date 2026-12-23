"""Cloth and pottery stall under a gabled plum and cream tent, with a hanging lamp and a pennant."""
import math

from mathutils import Matrix
from propkit import (BRICK, CREAM, OCHRE, PLUM, TEAL, attach, batten, cloth_strip, dome, face_m, finish, flap, handle, lamp, lit, plate, post,
                     solid_lathe, tile, tongue)
from wdkit import Structure, lathe_bm, tube_bm, xform

s = Structure(seed=33)
RIDGE, MID, EAVE = 2.92, (0.62, 2.36), (1.42, 1.98)  # awning top line: x, z
Y0, Y1 = -0.95, 0.95

# frame: four posts, a tie across each end, a king post on each tie, plates along the eaves, and the ridge pole
for sx in (-1, 1):
    for y in (-0.70, 0.74):
        post(s, sx * 1.2, y, 0, 1.92, 0.2, dx=sx * -0.02)
    lit(s.beam((sx * 1.2, Y0 + 0.08, 1.955), (sx * 1.2, Y1 - 0.08, 1.96), 0.15, depth=0.13, cells=2, bev=0))
for y in (-0.70, 0.74):
    lit(s.beam((-1.26, y, 1.885), (1.26, y, 1.90), 0.14, depth=0.17, cells=3, bev=0.025))
    post(s, 0, y, 1.95, 2.72, 0.15, anchor=False, cells=2, bev=0.02 if y < 0 else 0)
rp = lit(s.beam((0, Y0 - 0.12, 2.775), (0, Y1 + 0.08, 2.78), 0.13, depth=0.13, cells=3, bev=0.025))
attach(rp, dome(0.075, 7, 2), "paint", m=xform((0, Y0 - 0.12, 2.78), (90, 0, 0)), tint=OCHRE, smooth=True)
# pennant on a short pole
attach(rp, tube_bm([(0, Y0 + 0.02, 2.8), (0.01, Y0 + 0.02, 3.42)], [0.03, 0.022], 5, cap=False), "timber", grain="z")
attach(rp, dome(0.045, 6, 1), "paint", at=(0.01, Y0 + 0.02, 3.4), tint=OCHRE)
attach(rp, plate([(0, 0.13), (0.26, 0.10), (0.46, 0.02), (0.24, -0.06), (0, -0.13)], 0.03, back=True), "cloth", m=xform((0.02, Y0 + 0.035, 3.25), (90, 0, 0)), tint=OCHRE)

# counter with painted panels
SZ = (1.12, 0.66, 0.86)
for i, x in enumerate((-0.56, 0.56)):
    with tile(1.6):
        b = s.box(SZ, (x, -0.32, 0.43), "boards", grain="z", anchor=True, cells=4, bev=0, tint=("#b79ac4", "#bda2c8")[i], hp=1.6)
    f = xform((x, -0.32, 0.43)) @ face_m(SZ, "front", -0.004)
    for y, w in ((-0.33, 0.16), (0.33, 0.13)):
        attach(b, batten(1.13, w, 0.05, r=s.r), "timber", m=f @ Matrix.Translation((0, y, 0)), uv_off=(s.r.random(), s.r.random())).shade = 1.25
    attach(b, batten(0.62, 0.13, 0.045, r=s.r), "timber", m=f @ Matrix.Translation((-0.49 if i == 0 else 0.49, 0, 0)) @ Matrix.Rotation(1.5708, 4, "Z")).shade = 1.2
top = lit(s.box((2.42, 0.88, 0.1), (0, -0.33, 0.90), "planks", rot=(0, 0, 0.4), cells=5, bev=0.025, tint="#ffe8c8", hp=1.3), 1.2)
# cloth runner over the front edge
rx, rw = -0.52, 0.86
attach(top, plate([(-rw / 2, -0.42), (rw / 2, -0.42), (rw / 2, 0.42), (-rw / 2, 0.42)], 0.02), "cloth", at=(rx, -0.36, 0.947), tint=OCHRE)
attach(top, flap(rw, (0.50, 0.46, 0.52, 0.47, 0.53, 0.48, 0.54), 0.05), "cloth", m=xform((rx, -0.775, 0.965), (90, 0, 0)), tint=OCHRE)
drops = (0.50, 0.46, 0.52, 0.47, 0.53, 0.48, 0.54)
attach(top, flap(rw, drops, 0.05, start=0.09), "cloth", m=xform((rx, -0.775, 0.965), (90, 0, 0)), tint=CREAM)

# rolls of cloth on the runner: two carry a third
def roll(x, y, z, r, L, yaw, tint, end=CREAM, on=None):
    m = xform((x, y, z), (0, 0, yaw)) @ xform((0, 0, 0), (-90, 0, 0)) @ Matrix.Translation((0, 0, -L / 2))
    prof = [(r * 0.9, 0), (r, 0.03), (r, L)]
    shade = lambda c: 1.0 if c.x * 0.4 - c.y > 0 else 0.86
    if on:
        e = on
        attach(e, lathe_bm(prof, 10, cap=False), "cloth", m=m, tint=tint, smooth=True, shade_fn=shade)
    else:
        e = solid_lathe(s, prof, prof, m, "cloth", tint, 10, cells=3, hp=1.0, shade_fn=shade)
    disc = [(r * 0.92 * math.cos(i * 0.6283), r * 0.92 * math.sin(i * 0.6283)) for i in range(10)]
    attach(e, plate(disc, 0), "cloth", m=m @ xform((0, 0, L)), tint=end)
    attach(e, plate(disc, 0), "cloth", m=m @ xform((0, 0, 0), (180, 0, 0)), tint=end)
    attach(e, dome(r * 0.32, 5, 1, 0.4), "timber", m=m @ xform((0, 0, 0), (180, 0, 0)))
    return e


r0 = roll(-0.76, -0.34, 1.085, 0.13, 0.74, 3, TEAL)
roll(-0.49, -0.33, 1.085, 0.13, 0.70, -2, BRICK)
roll(-0.62, -0.35, 1.305, 0.125, 0.72, 1, "#f0d9a8", end=PLUM, on=r0)


# pottery
def jar(x, y, z, r, h, tint, band, yaw=0, handles=2, anchor=False, on=None):
    m = xform((x, y, z), (0, 0, yaw))
    prof = [(r * 0.58, 0), (r * 0.98, h * 0.36), (r * 0.99, h * 0.54), (r * 0.5, h * 0.84), (r * 0.64, h), (r * 0.44, h), (r * 0.3, h * 0.86)]
    hull = [(r * 0.58, 0), (r, h * 0.36), (r, h * 0.54), (r * 0.6, h)]
    shade = lambda c: 0.35 if c.z > h * 0.89 and math.hypot(c.x, c.y) < r * 0.45 else 0.8 + 0.3 * c.z / h
    if on:
        e = on
        attach(e, lathe_bm(prof, 9, cap=False), "paint", m=m, tint=tint, smooth=True, shade_fn=shade)
    else:
        e = solid_lathe(s, prof, hull, m, "paint", tint, 9, cells=4, hp=0.25, anchor=anchor, shade_fn=shade)
    attach(e, lathe_bm([(r * 1.015, h * 0.36), (r * 1.025, h * 0.52)], 9, cap=False), "paint", m=m, tint=band, smooth=True)
    for k in range(handles):
        handle(e, r * 0.5, h * 0.6, h * 0.92, m, r * 0.42, r * 0.11, ang=math.pi * k, tint=tint, segs=3)
    return e


jar(0.80, -0.30, 0.945, 0.19, 0.46, "#c98a5e", CREAM, 20)
jar(0.36, -0.42, 0.945, 0.145, 0.33, TEAL, "#f0d9a8", 60, handles=1, on=top)
attach(top, lathe_bm([(0.06, 0), (0.13, 0.09), (0.115, 0.09), (0.0, 0.03)], 9, cap=False), "paint", at=(0.54, -0.62, 0.945), tint="#e8c890", smooth=True)
jar(0.88, -0.86, 0, 0.24, 0.62, "#c07c54", OCHRE, 80, anchor=True)

# awning
N = 4
for i in range(N):
    u0, u1 = Y0 + (Y1 - Y0) * i / N, Y0 + (Y1 - Y0) * (i + 1) / N
    tint = PLUM if i % 2 == 0 else CREAM
    um, w = (u0 + u1) / 2, (Y1 - Y0) / N
    for sx in (-1, 1):
        ex = EAVE[0] + s.r.uniform(-0.02, 0.03)
        up = cloth_strip(s, (sx * MID[0], MID[1]), (sx * -0.0, RIDGE), u0, u1, axis="y", tint=tint, cells=2, bev=0.012 if i == 0 else 0)
        lo = cloth_strip(s, (sx * ex, EAVE[1]), (sx * MID[0], MID[1]), u0, u1, axis="y", tint=tint, cells=3, bev=0.012 if i in (0, N - 1) else 0)
        attach(lo, tongue(w - 0.012, 0.22), "cloth", m=xform((sx * (ex - 0.035), um, EAVE[1] - 0.012), (90 - 6, 0, sx * 90)), tint=tint)
        if i == 0:  # scallops up the gable
            for el, (a, b) in ((lo, ((ex, EAVE[1]), MID)), (up, (MID, (0, RIDGE)))):
                for k in (0.25, 0.75):
                    x, z = a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k
                    L = abs(b[0] - a[0]) / 2
                    sl = (b[1] - a[1]) / (b[0] - a[0]) * sx
                    bm = tongue(L - 0.01, 0.20)
                    for v in bm.verts:  # shear along the slope so every scallop hangs straight down
                        v.co.y += v.co.x * sl
                    attach(el, bm, "cloth", m=xform((sx * x, Y0 + 0.02, z - 0.012), (90, 0, 0)), tint=CREAM if k == 0.25 else PLUM)
lamp(rp, (0.0, -0.86, 2.25), 0.22, 0.27, 8, hang=0.28)
finish(s, "Cloth stall")
