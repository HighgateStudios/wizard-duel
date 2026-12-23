"""Fishmonger's lean-to: ochre boards, a flat plank roof at 2.05 m to jump onto, and a big painted fish for a sign."""
import math

from mathutils import Matrix, Vector
from propkit import (CREAM, TEAL, attach, batten, dome, face_m, finish, fish, lean, lit, plate, post, solid_lathe, tile)
from wdkit import Structure, box_points, hull_bm, lathe_bm, xform

s = Structure(seed=44)
X, YF, YB = 1.0, -0.62, 0.66

# frame
def strap(el, x, y, z, w=0.245):
    attach(el, hull_bm(box_points((w, w, 0.09))), "iron", at=(x, y, z))


for sx in (-1, 1):  # posts are two pieces each, joined under an iron strap
    for y, z1 in ((YF, 1.86), (YB, 1.92)):
        post(s, sx * X, y, 0, 0.98, 0.22, cells=2, taper=0.96)
        strap(post(s, sx * X, y, 0.96, z1, 0.21, cells=2, anchor=False, taper=0.92), sx * X, y, 0.975)
lit(s.beam((-X - 0.2, YF, 1.88), (X + 0.2, YF, 1.875), 0.18, depth=0.17, cells=3, bev=0.03))
lit(s.beam((-X - 0.2, YB, 1.94), (X + 0.2, YB, 1.945), 0.18, depth=0.17, cells=3, bev=0.03))

# back wall and one side wall of upright painted boards
OCH = ("#ffac50", "#ffb962", "#f6a044")


def wall(w, h, x, y, z, tint, turn=False, **kw):
    with tile(1.5):
        return lit(s.box((0.09, w, h) if turn else (w, 0.09, h), (x, y, z), "boards", grain="z", bev=0.015, tint=tint, hp=1.2, **kw), 1.5)


for i in range(2):
    w = X - 0.08
    x = (i - 0.5) * w
    b = wall(w + 0.01, 0.98, x, YB, 0.49, OCH[i], anchor=True, cells=4)
    attach(b, batten(w, 0.13, 0.045, r=s.r), "timber", m=xform((x, YB, 0.49)) @ face_m((w, 0.09, 0), "back", -0.004) @ Matrix.Translation((0, 0.36, 0))).shade = 1.25
for i in range(3):
    w = (2 * X - 0.16) / 3
    h = 0.905
    x = -X + 0.08 + w * (i + 0.5)
    b = wall(w + 0.01, h, x, YB, 0.965 + h / 2, OCH[(i + 1) % 3], cells=3)
    for side in ("front", "back"):
        attach(b, batten(w, 0.12, 0.045, r=s.r), "timber", m=xform((x, YB, 1.45)) @ face_m((w, 0.09, 0), side, -0.004)).shade = 1.25
wall(YB - YF - 0.18, 1.02, X, (YF + YB) / 2, 0.51, OCH[2], turn=True, anchor=True, cells=4)

# counter
SZ = (0.93, 0.56, 0.80)
for i, x in enumerate((-0.45, 0.45)):
    with tile(1.5):
        b = s.box(SZ, (x, YF + 0.16, 0.40), "boards", grain="z", anchor=True, cells=4, bev=0, tint=OCH[i], hp=1.6)
    lit(b, 1.5)
    f = xform((x, YF + 0.16, 0.40)) @ face_m(SZ, "front", -0.004)
    for y, w in ((-0.31, 0.15), (0.31, 0.13)):
        attach(b, batten(0.92, w, 0.05, r=s.r), "timber", m=f @ Matrix.Translation((0, y, 0)), uv_off=(s.r.random(), s.r.random())).shade = 1.25
    a = 0.52 * (1 if i else -1)
    attach(b, batten(0.88, 0.12, 0.04, r=s.r), "timber", m=f @ Matrix.Rotation(a, 4, "Z")).shade = 1.2
# sloped display: wedge of planks, a bed of ice, fish
m = xform((0, YF + 0.10, 0.78), (0, 0, 0.6))
W, D, lo, hi = 1.88, 0.80, 0.11, 0.27
slab = s.hull([Vector((sx * W / 2, sy * D / 2, z)) for sx in (-1, 1) for sy, z in ((-1, 0), (1, 0), (-1, lo), (1, hi))], "planks", m=m, cells=5, bev=0.025, tint="#ffe8c8", hp=1.2)
lit(slab, 1.2)
top = m @ xform((0, 0, (lo + hi) / 2), (math.degrees(math.atan2(hi - lo, D)), 0, 0))
ice = plate([(-0.88, -0.30), (-0.5, -0.35), (0.1, -0.33), (0.6, -0.36), (0.87, -0.29), (0.88, 0.25), (0.4, 0.33), (-0.3, 0.30), (-0.86, 0.32)], 0.05, c=0.03)
attach(slab, ice, "paint", m=top, tint="#c4d8d8")
attach(slab, hull_bm(box_points((W + 0.02, 0.05, 0.12))), "timber", m=top @ xform((0, -D / 2 + 0.01, 0.02)), tint="#fff0dc").shade = 1.25
for i, (x, y, a, L, t) in enumerate(((-0.66, -0.02, 78, 0.50, 0), (-0.42, 0.0, 84, 0.54, 1), (-0.18, -0.01, 80, 0.50, 0), (0.30, 0.13, 6, 0.62, 2), (0.30, -0.13, 2, 0.58, 0), (0.70, 0.0, 96, 0.52, 1))):
    fish(s, slab, L, top @ xform((x, y, 0.045), (0, 0, a + s.r.uniform(-5, 5))), *(("#8fb8ae", "#3f6f6a"), ("#a8b6c0", "#56687a"), ("#e8a088", "#b8604c"))[t])

# tub with fish tails, on the ground
prof = [(0.21, 0), (0.255, 0.42)]
tm = xform((-0.72, -0.98, 0), (0, 0, 10))
tub = solid_lathe(s, prof + [(0.215, 0.42), (0.20, 0.34)], prof, tm, "timber", "#ffe8c8", 10, cells=4, hp=0.6, smooth=False, anchor=True)
for r, z in ((0.226, 0.08), (0.249, 0.31)):
    attach(tub, lathe_bm([(r, z - 0.03), (r + 0.014, z - 0.028), (r + 0.018, z + 0.028), (r, z + 0.03)], 10, cap=False), "iron", m=tm)
attach(tub, plate([(0.205 * math.cos(i * 0.6283), 0.205 * math.sin(i * 0.6283)) for i in range(10)], 0), "paint", m=tm @ xform((0, 0, 0.35)), tint="#dfe9e6")
for x, y, a, tilt in ((-0.05, 0.03, 20, 12), (0.08, -0.04, -35, -14)):
    fish(s, tub, 0.52, tm @ xform((x, y, 0.40), (0, 0, a)) @ xform((0, 0, 0), (0, 82 + tilt, 0)), "#b4c8c2", "#5b817c")

# plank roof, laid front to back. Tops stay within 3 cm of each other so it is good to stand on.
n, x0, x1 = 6, -1.28, 1.28
w = (x1 - x0) / n
for i in range(n):
    d0, d1 = s.r.uniform(-0.05, 0.05), s.r.uniform(-0.05, 0.05)
    x = x0 + w * (i + 0.5)
    y0, y1 = -0.98 + d0, 0.96 + d1
    z0, z1 = 2.055 + 0.018 * (i % 2), 2.115 + 0.018 * (i % 2)  # top surface, front and back
    pts = [Vector((x + sx * (w / 2 + 0.006) + s.r.uniform(-0.008, 0.008), y, z - k)) for y, z in ((y0, z0), (y1, z1)) for sx in (-1, 1) for k in (0, 0.11)]
    el = lit(s.hull(pts, "boards", grain="y", bev=0.02, cells=3, tint=("#e2ab48", "#eebb5c", "#d9a441")[i % 3], hp=1.4), 1.3)
    for y in (YF, YB):
        attach(el, dome(0.03, 5, 1), "iron", at=(x, y, z0 + (z1 - z0) * (y - y0) / (y1 - y0) - 0.004))

# the sign: a fat wooden fish nailed to the roof edge
R = [(0.60, -0.02), (0.44, 0.13), (0.18, 0.21), (-0.10, 0.17), (-0.34, 0.05), (-0.56, 0.22), (-0.50, 0.0), (-0.58, -0.20), (-0.34, -0.06), (-0.10, -0.19), (0.18, -0.22), (0.42, -0.15)]
sm = xform((0.28, -1.0, 1.86), (90 - 4, 0, 0)) @ Matrix.Rotation(math.radians(5), 4, "Z")
hullp = [Vector((x, y, z)) for x, y in R for z in (0, 0.09)]
sg = s.hull(hullp, "boards", m=sm, tint=TEAL, bev=0, cells=3, hp=0.8, grain="x")
sg["pieces"].clear()
attach(sg, plate(R, 0.09, back=True, c=0.02), "boards", m=sm, tint="#6fb8ae")
attach(sg, plate([(0.30, 0.16), (0.24, 0.0), (0.30, -0.17), (0.24, -0.18), (0.17, 0.0), (0.24, 0.18)], 0.016), "paint", m=sm @ xform((0, 0, 0.09)), tint=CREAM)
attach(sg, dome(0.042, 7, 1, 0.5), "paint", m=sm @ xform((0.41, 0.045, 0.088)), tint=CREAM)
attach(sg, dome(0.02, 5, 1), "paint", m=sm @ xform((0.415, 0.045, 0.105)), tint="#2c2a30")
for x in (-0.18, 0.0):
    attach(sg, plate([(x - 0.05, 0.10), (x + 0.03, 0.0), (x - 0.05, -0.11), (x - 0.02, -0.11), (x + 0.075, 0.0), (x - 0.02, 0.11)], 0.014), "paint", m=sm @ xform((0, 0, 0.09)), tint="#3d7f78")
tilt = lean(-0.01, 0.0)


def shape(p):
    """Lean, and squeeze everything above the counter so a jump from a 0.95 m crate clears the roof on every side."""
    if p.z > 1.0:
        p.z = 1.0 + (p.z - 1.0) * 0.94
    return tilt(p)


s.deform = shape
finish(s, "Fishmonger")
