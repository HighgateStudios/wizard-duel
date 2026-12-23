"""The smithy: rough stone on three sides, open to the street on timber posts, a lopsided tile roof, and a fat forge chimney."""
import math

from mathutils import Matrix, Vector

import barnkit as bk
import housekit as hk
from wdkit import Structure, blob_bm, box_points, hull_bm, lathe_bm, tube_bm, xform

s = Structure(seed=12)
XL, XR, YF, YB = -2.85, 2.3, -1.95, 2.0  # wall and post lines
T, HW = 0.26, 2.46                       # half thickness and height of the stone
YE, ZE, YR, ZR, SB = -2.8, 2.32, 0.5, 4.2, 0.88  # front eave, ridge (underside), back slope
SF = (ZR - ZE) / (YR - YE)
under = lambda y: ZR - (YR - y) * SF if y < YR else ZR - (y - YR) * SB
WOOD, PALE, RED, TILE = "#fff0e0", bk.STRAW, "#dc6c52", "#dcdcd2"

# ---- floor and stone walls
for x0, x1 in ((XL + 0.2, -0.3), (-0.32, XR - 0.2)):
    s.box((x1 - x0, 4.0, 0.1), ((x0 + x1) / 2, -0.12, 0.02), "stone", anchor=True, hp=6, cells=4, border=0, tint="#f0dcc8")
R0, R1, R2 = (0, 0.86), (0.86, 1.7), (1.7, HW)
xo0, xo1, yo1 = XL - T, XR + T, YB + T
L = {}
for i, (z, cuts) in enumerate(((R0, (-1.72, 0.3, yo1 - 0.5)), (R1, (-1.68, -0.2, yo1 - 0.5)), (R2, (-1.72, 0.45, yo1 - 0.5)))):
    for a, b in zip(cuts, cuts[1:]):
        L[i, a] = bk.masonry(s, xo0, XL + T, a, b, *z, anchor=i == 0)
BW = {}
for i, (z, cuts) in enumerate(((R0, (xo0, -1.1, 0.9, xo1)), (R1, (xo0, -1.45, 0.72)), (R1, (1.62, xo1)), (R2, (xo0, -0.9, 1.0, xo1)))):
    for a, b in zip(cuts, cuts[1:]):
        BW[i, a] = bk.masonry(s, a, b, YB - T, yo1, *z, anchor=i == 0)
rr = [bk.masonry(s, XR - T, xo1, 0.32, yo1 - 0.5, *z, anchor=z is R0) for z in (R0, R1, R2)]
low = [bk.masonry(s, XR - T, xo1, a, b, 0, 0.98, anchor=True, border=0) for a, b in ((-1.7, -0.7), (-0.7, 0.33))]
for k, z in enumerate((0.16, 0.62, 1.08, 1.5, 1.98, 2.3)):  # corner stones
    el = BW[0 if z < 0.86 else 1 if z < 1.7 else 3, xo0]
    bk.quoin(s, el, (xo0 + 0.12, yo1 - 0.1, z), (0.5, 0.36, 0.25) if k % 2 else (0.36, 0.5, 0.25))
    el = BW[0, 0.9] if z < 0.86 else BW[2, 1.62] if z < 1.7 else BW[3, 1.0]
    bk.quoin(s, el, (xo1 - 0.12, yo1 - 0.1, z), (0.36, 0.5, 0.25) if k % 2 else (0.5, 0.36, 0.25))
for z in (0.3, 1.2, 2.05):
    bk.quoin(s, L[0 if z < 0.86 else 1 if z < 1.7 else 2, -1.68 if 0.86 < z < 1.7 else -1.72], (XL, -1.6, z), (0.6, 0.34, 0.26))
# rail on the low wall, window in the back wall, brick-red shutters
s.beam((XR, -1.75, 1.03), (XR, 0.36, 1.03), 0.62, depth=0.14, tint=WOOD)
s.beam((0.62, YB + 0.04, 0.93), (1.72, YB + 0.04, 0.93), 0.62, depth=0.15, cells=2, tint=WOOD)
s.beam((0.58, YB, 1.69), (1.76, YB, 1.69), 0.6, depth=0.18, cells=2, tint=WOOD)


def shutter(c, w, h, yaw, out):
    el = s.box((w, 0.09, h), c, "boards", rot=(0, s.r.uniform(-1.5, 1.5), yaw), tint=RED, grain="z", cells=3, bev=0.02)
    for z in (-h * 0.3, h * 0.3):
        s.detail(el, bk.bx((w * 0.94, 0.05, 0.1), bev=0.012), "iron", m=xform(c, (0, 0, yaw)) @ xform((0, out * 0.06, z)))
    return el


shutter((0.43, yo1 + 0.05, 1.32), 0.5, 0.86, 0, 1)
shutter((1.92, yo1 + 0.05, 1.32), 0.5, 0.86, 0, 1)
shutter((xo1 + 0.05, 0.82, 1.62), 0.92, 1.24, 90, -1)

# ---- timber frame
PX = (-2.75, -0.25, 2.2)
for x in PX:
    s.box((0.56, 0.56, 0.3), (x, YF, 0.13), "stone", taper=(0.86, 0.86), anchor=True, hp=2, border=0, bev=0.05, cells=3)
    s.box((0.34, 0.34, 2.18), (x, YF, 1.35), "timber", taper=(0.9, 0.9), bev=0.045, hp=1.3)
s.beam((XL - 0.3, YF, 2.55), (-0.23, YF, 2.55), 0.3, depth=0.3, tint=WOOD)
s.beam((-0.27, YF, 2.55), (XR + 0.35, YF, 2.55), 0.3, depth=0.3, tint=WOOD)
for x, d in ((PX[0], 1), (PX[1], -1), (PX[1], 1), (PX[2], -1)):  # knee braces
    s.beam((x + d * 0.08, YF, 1.82), (x + d * 0.66, YF, 2.46), 0.17, depth=0.19, cells=2, tint=WOOD)
for x in (XL, XR):
    s.beam((x, YF - 0.1, HW + 0.12), (x, YB + 0.1, HW + 0.12), 0.3, depth=0.26)
s.beam((XL - 0.1, YB, HW + 0.12), (-0.2, YB, HW + 0.12), 0.32, depth=0.26)
s.beam((-0.24, YB, HW + 0.12), (XR + 0.1, YB, HW + 0.12), 0.32, depth=0.26)
tie = s.beam((PX[1], YF, 2.56), (PX[1], YB, 2.56), 0.24, depth=0.26, tint=WOOD)
s.beam((PX[1], YR, 2.66), (PX[1], YR, ZR - 0.16), 0.22, depth=0.22, tint=WOOD, cells=2)
for x in (XL, -0.95, 0.55, XR):
    s.beam((x, YE + 0.1, under(YE + 0.1) - 0.06), (x, YR + 0.03, ZR - 0.06), 0.18, depth=0.2, cells=3)
    s.beam((x, YB + 0.5, under(YB + 0.5) - 0.06), (x, YR - 0.03, ZR - 0.06), 0.18, depth=0.2, cells=3)
s.beam((XL - 0.4, YR, ZR - 0.13), (-0.2, YR, ZR - 0.13), 0.24)
s.beam((-0.24, YR, ZR - 0.13), (XR + 0.42, YR, ZR - 0.13), 0.24)
right, left = hk.Wall(s, (XR, -4), (XR, 4), 0, HW), hk.Wall(s, (XL, 4), (XL, -4), 0, HW)
for w in (right, left):
    f = (lambda y: y + 4) if w is right else (lambda y: 4 - y)
    for a, b, bat in ((-1.86, -0.68, 2), (-0.7, YR, 2), (YR, YB - 0.06, 2)):
        pts = [(f(a), HW + 0.2), (f(b), HW + 0.2), (f(b), under(b) - 0.05), (f(a), under(a) - 0.05)]
        ys = [a + (b - a) * (k + 0.5) / bat for k in range(bat)]
        bk.poly_panel(s, w, pts, "boards", tint=PALE, cells=4, o=s.r.uniform(-0.02, 0.02), battens=[(f(y), HW + 0.24, under(y) - 0.16) for y in ys])

# ---- roof: long and low in front, short and steep behind
RX0, RX1, TH = XL - 0.52, XR + 0.52, 0.3
YBE = YB + 0.62
front = s.roof(RX0, RX1, (YE, ZE), (YR, ZR), "shingle", 4, 2, TH, tint=TILE)
rear = s.roof(RX0, RX1, (YBE, under(YBE)), (YR, ZR), "shingle", 4, 1, TH, tint=TILE)
for sl, y, slope, sg in ((front[:4], YE, SF, 1), (rear[:4], YBE, SB, -1)):  # loose bottom course of tiles
    ang = math.degrees(math.atan(slope))
    for k, el in enumerate(sl):
        w = (RX1 - RX0) / 4
        for i in range(5):
            x = RX0 + w * (k + (i + 0.5) / 5)
            y0 = y - sg * (0.12 + s.r.uniform(-0.03, 0.03))
            z0 = under(y0) if sg > 0 else under(y0)
            s.detail(el, bk.bx((w / 5 - 0.03, 0.3, 0.07), (1, 0.8)), "shingle", tint=("#e6dccc", "#c8c0b8", "#f0e8dc")[(i + k) % 3],
                     m=xform((x, y0, z0 + TH + 0.03), (sg * ang + s.r.uniform(-4, 4), s.r.uniform(-3, 3), 0)))
top = ZR + TH / math.cos(math.atan(SF)) + 0.02
for i in range(5):
    a, b = RX0 - 0.05 + (RX1 - RX0 + 0.1) * i / 5, RX0 - 0.05 + (RX1 - RX0 + 0.1) * (i + 1) / 5
    prof = [(-0.34, -0.2), (-0.14, 0.12), (0.1, 0.12), (0.28, -0.24)]
    lift = s.r.uniform(-0.02, 0.025)
    s.hull([Vector((x, YR + 0.03 + y, top + z + lift)) for x in (a, b + 0.03) for y, z in prof], "shingle", tint="#d8ccc0", bev=0.04, cells=2, uv="kit")

# ---- the forge
FX0, FX1, FY0, FY1 = XL + T - 0.02, -0.98, 0.42, YB - T + 0.02
cx, cy = (FX0 + FX1) / 2, (FY0 + FY1) / 2
fb = bk.masonry(s, FX0, FX1, FY0, FY1, 0, 0.9, anchor=True, cells=6)
bk.masonry(s, FX0, FX0 + 0.34, FY0 + 0.1, FY1, 0.88, 1.92, cells=3, border=0)
bk.masonry(s, FX1 - 0.34, FX1, FY0 + 0.5, FY1, 0.88, 1.92, cells=3, border=0)
s.beam((FX0 - 0.02, FY0 + 0.05, 1.95), (FX1 + 0.12, FY0 + 0.05, 1.95), 0.26, depth=0.24, tint=WOOD)
cw, cd = 0.98, 0.9
hood = [Vector((x, y, z)) for z in (1.88, 2.12) for x in (FX0, FX1 + 0.02) for y in (FY0 + 0.02, FY1)]
hood += [Vector((cx + x * cw / 2, cy + 0.08 + y * cd / 2, 2.95)) for x in (-1, 1) for y in (-1, 1)]
s.hull(hood, "stone", bev=0.05, cells=5, tint="#fff0e4")
z = 2.93
for i, (h, k) in enumerate(((0.95, 1.0), (0.95, 0.95), (0.95, 0.9))):
    s.box((cw * k, cd * k, h + 0.03), (cx + s.r.uniform(-0.03, 0.03), cy + 0.08, z + h / 2), "stone", taper=(0.96, 0.96), wobble=0.03, bev=0.06,
          rot=(0, 0, s.r.uniform(-3, 3)), hp=1.2, border=0)
    z += h
s.box((cw * 1.14, cd * 1.16, 0.2), (cx, cy + 0.08, z + 0.08), "stone", bev=0.05, cells=4, border=0, tint="#fff0e4", rot=(0, 0, 2))
for d in (-0.22, 0.2):
    s.hull([Vector((r * math.cos(a), r * math.sin(a), zz)) for r, zz in ((0.17, 0), (0.13, 0.34)) for a in [math.tau * k / 8 for k in range(8)]], "shingle",
           at=(cx + d, cy + 0.08, z + 0.15), rot=(0, 4 * d, 0), cells=2, bev=0.02, tint="#ffd8c8")
# coal bed heaped above a low rim, and an ash door with embers in it
bx0, by0 = cx + 0.04, FY0 + 0.5
oval = lambda k, n=9: [(k * math.cos(math.tau * j / n), 0.7 * k * math.sin(math.tau * j / n)) for j in range(n)]
bed = s.detail(fb, hull_bm([Vector((x, y, zz)) for k, zz in ((0.54, 0), (0.42, 0.13), (0.18, 0.23)) for x, y in oval(k)]), "glow", at=(bx0, by0, 0.9), tint="#ff9a3a")
bed.shade = 1.7  # the kit bakes occlusion into glow too; the fire must not dim in its own nook
for i in range(16):
    a = i * 2.4
    k = 0.12 + 0.4 * math.sqrt((i + 0.5) / 16)
    s.detail(fb, blob_bm(s.r.uniform(0.07, 0.105), 1, (1, 1, 0.75), 0.2, i), "iron", tint="#54423e",
             at=(bx0 + k * math.cos(a), by0 + 0.7 * k * math.sin(a), 0.93 + 0.23 * (1 - (k / 0.6) ** 2)))
for x, y, sx, sy in ((bx0, by0 - 0.42, 1.16, 0.15), (bx0 + 0.6, by0, 0.15, 0.78), (bx0 - 0.6, by0, 0.15, 0.78)):
    s.detail(fb, bk.bx((sx, sy, 0.13), (0.96, 0.9), 0.02), "stone", at=(x, y, 0.95), tint="#fff4e4")
s.detail(fb, hull_bm([Vector((x, y, zz)) for y in (0, 0.06) for x, zz in ((-0.32, 0.1), (0.32, 0.1), (0.32, 0.42), (0.18, 0.6), (-0.18, 0.6), (-0.32, 0.42))]), "paint",
         at=(cx, FY0 - 0.045, 0), tint="#2c1c18")
ash = s.detail(fb, hull_bm([Vector((x, y, zz)) for x, y, zz in ((-0.27, 0, 0), (0.27, 0, 0), (-0.27, -0.09, 0), (0.27, -0.09, 0), (-0.14, 0, 0.12), (0.1, 0, 0.15))]), "glow",
         at=(cx, FY0 - 0.045, 0.1), tint="#ff9a3a")
ash.shade = 1.7
for x, zz in ((-0.2, 0.13), (0.02, 0.12), (0.2, 0.14)):
    s.detail(fb, blob_bm(0.07, 1, (1, 1, 0.8), 0.2, 3), "iron", at=(cx + x, FY0 - 0.12, zz), tint="#54423e")
for a in (-90, -58, -29, 0, 29, 58, 90):
    r = math.radians(a)
    s.detail(fb, bk.bx((0.19, 0.16, 0.17), (1.15, 0.9)), "stone", at=(cx + 0.4 * math.sin(r), FY0 - 0.05, 0.31 + 0.38 * math.cos(r)), rot=(0, a, 0), tint="#fff4e4")

# ---- tools of the trade
bs = s.box((0.62, 0.5, 0.62), (-0.42, 1.18, 0.33), "timber", taper=(0.8, 0.8), anchor=True, grain="x", bev=0.03)
BM = xform((-0.42, 1.18, 0.86), (0, 5, 0))  # bellows: a pleated leather wedge between two boards, nozzle to the fire
bl = [Vector((x, y, z)) for x, w, h in ((-0.46, 0.06, 0.05), (0.12, 0.26, 0.19), (0.42, 0.2, 0.25)) for y in (-w, w) for z in (-h, h)]
bel = s.hull(bl, "cloth", m=BM, tint="#b87448", bev=0.03, cells=3)
for h, a in ((0.0, 0), (0.1, -6), (-0.1, 6)):  # pleats
    s.detail(bel, hull_bm([Vector((x, y * k, z)) for x, w in ((-0.4, 0.09), (0.12, 0.3), (0.46, 0.24)) for y in (-w, w) for z, k in ((-0.03, 0.94), (0.0, 1), (0.03, 0.94))]), "cloth",
             m=BM @ xform((0, 0, h), (0, a, 0)), tint="#8a5434")
for d in (-1, 1):
    s.detail(bel, hull_bm([Vector((x, y, z)) for x, w in ((-0.5, 0.09), (0.12, 0.33), (0.36, 0.33), (0.5, 0.2)) for y in (-w, w) for z in (-0.035, 0.035)]), "boards",
             m=BM @ xform((0, 0, d * 0.19), (0, -13 * d, 0)), grain="x", tint=RED)
s.detail(bel, tube_bm([(-0.84, 1.18, 0.9), (-1.06, 1.18, 0.94)], [0.075, 0.05], 6), "iron")
s.detail(bel, tube_bm([(-0.1, 1.18, 1.12), (0.42, 1.18, 1.25)], 0.036, 5), "timber", grain="x")

AX, AY = -0.75, -0.45
ring = lambda r, z, n=9: [Vector((r * math.cos(math.tau * k / n), r * math.sin(math.tau * k / n), z)) for k in range(n)]
st = s.hull(ring(0.35, 0) + ring(0.29, 0.54), "timber", at=(AX, AY, 0.05), grain="z", anchor=True, bev=0.03, cells=4, tint=WOOD)
s.detail(st, tube_bm([p + Vector((AX, AY, 0)) for p in ring(0.335, 0.42) + ring(0.335, 0.42)[:1]], 0.03, 4, cap=False), "iron")
s.hull(box_points((0.42, 0.27, 0.24), (0.5, 0.6)), "iron", at=(AX, AY, 0.69), bev=0.02, cells=1, rot=(0, 0, 12))
an = [Vector((x, y, z)) for x in (-0.32, 0.2) for y in (-0.115, 0.115) for z in (0.0, 0.19)] + [Vector((0.52, 0, 0.17)), Vector((0.4, 0.05, 0.17)), Vector((0.4, -0.05, 0.17))]
av = s.hull(an, "iron", at=(AX, AY, 0.79), bev=0.025, cells=1, rot=(0, 0, 12))
bk.hammer(s, av, xform((AX - 0.14, AY - 0.02, 1.03), (90, 0, 60)), 0.42, (0.2, 0.09, 0.09))
s.detail(av, bk.bx((0.5, 0.06, 0.035)), "glow", at=(AX + 0.12, AY + 0.02, 1.0), rot=(0, 0, 40), tint="#ff9a3a")

TX, TY = -2.27, -0.75
tr = s.box((0.52, 1.25, 0.5), (TX, TY, 0.3), "planks", taper=(1.08, 1.04), anchor=True, tint=PALE, cells=5)
for x in (-1, 1):
    s.detail(tr, bk.bx((0.08, 1.36, 0.17), bev=0.015), "timber", at=(TX + x * 0.27, TY, 0.6), grain="y", tint=WOOD)
for y in (-1, 1):
    s.detail(tr, bk.bx((0.56, 0.08, 0.17), bev=0.015), "timber", at=(TX, TY + y * 0.63, 0.6), grain="x", tint=WOOD)
    s.detail(tr, bk.bx((0.59, 0.07, 0.5)), "iron", at=(TX, TY + y * 0.36, 0.31))
s.detail(tr, bk.bx((0.5, 1.22, 0.03)), "paint", at=(TX, TY, 0.6), tint="#5f8f92")

BX, BY = 1.2, 1.4
for d in (-0.62, 0.62):
    s.box((0.16, 0.54, 0.84), (BX + d, BY, 0.46), "timber", taper=(1, 0.85), anchor=True, bev=0.03)
bt = s.box((1.62, 0.66, 0.13), (BX, BY, 0.93), "planks", grain="x", tint=PALE, bev=0.03, cells=4)
s.detail(bt, bk.bx((0.2, 0.24, 0.2), (0.7, 1), 0.02), "iron", at=(BX + 0.55, BY - 0.12, 1.09))
s.detail(bt, tube_bm([(BX + 0.55, BY - 0.24, 1.1), (BX + 0.55, BY - 0.44, 1.1)], 0.028, 5), "iron")
bk.hammer(s, bt, xform((BX - 0.1, BY - 0.05, 1.05), (90, 0, 25)), 0.4, (0.18, 0.09, 0.09))
for k in range(3):
    bk.horseshoe(s, bt, xform((BX - 0.52 + 0.07 * k, BY + 0.02 * k, 1.01 + 0.035 * k), (90, 0, 30 * k)), 0.11)
rk = s.beam((-0.72, YB - T - 0.05, 1.84), (0.55, YB - T - 0.05, 1.84), 0.12, depth=0.14, cells=2, tint=WOOD)
ty = YB - T - 0.16
bk.hammer(s, rk, xform((-0.58, ty, 1.86)), 0.6, (0.28, 0.12, 0.12))
bk.tongs(s, rk, xform((-0.26, ty, 1.84)), 0.72)
bk.hammer(s, rk, xform((0.04, ty, 1.86)), 0.45, (0.2, 0.09, 0.09))
s.detail(rk, bk.bx((0.09, 0.03, 0.78), (0.6, 1)), "iron", at=(0.26, ty, 1.46), rot=(180, 0, 0))
s.detail(rk, bk.bx((0.24, 0.06, 0.05)), "timber", at=(0.26, ty, 1.84))
bk.horseshoe(s, rk, xform((0.44, ty + 0.02, 1.74)), 0.11)

for x, y, w, h, yaw in ((BX - 0.26, BY + 0.02, 0.42, 0.56, 8), (BX + 0.2, BY - 0.05, 0.4, 0.5, -14)):
    pts = [Vector((k * w / 2 * math.cos(math.tau * j / 8), k * w * 0.42 * math.sin(math.tau * j / 8), zz)) for k, zz in ((0.86, 0), (1.05, h * 0.3), (0.8, h * 0.8), (0.3, h)) for j in range(8)]
    sk = s.hull(pts, "cloth", at=(x, y, 0.06), rot=(4, 0, yaw), tint="#d8bc8c", anchor=True, cells=3, bev=0.02)
    s.detail(sk, tube_bm([(x - 0.03, y, h + 0.04), (x + 0.02, y - 0.01, h + 0.15)], [0.05, 0.1], 6), "cloth", tint="#e4cca0")
bk.hay_heap(s, (-2.28, 0.15, 0.05), 0.3, 0.26, 0.3, cells=3)

IX, IY = 1.62, -0.72
for y in (-0.55, 0.55):
    s.box((0.62, 0.17, 0.15), (IX, IY + y, 0.13), "timber", anchor=True, bev=0.025, cells=2)
bars = s.hull([Vector((x, y, z)) for y in (-0.78, 0.78) for x, z in ((-0.23, 0), (0.23, 0), (0.12, 0.22), (-0.12, 0.22))], "iron", at=(IX, IY, 0.2), bev=0, cells=1)
for row, n in enumerate((5, 4, 3)):
    for k in range(n):
        s.detail(bars, bk.bx((0.1, 1.8 + s.r.uniform(-0.15, 0.12), 0.1)), "iron", at=(IX + (k - (n - 1) / 2) * 0.112, IY + s.r.uniform(-0.07, 0.07), 0.25 + row * 0.1),
                 rot=(0, 0, s.r.uniform(-1.2, 1.2)), tint=("#ffffff", "#e8d0c0", "#d8dce8")[(k + row) % 3])

# ---- outside: coal bin and crates that lead up to the eave
cb = bk.crate(s, (0.98, 1.02, 1.0), (3.36, -1.64, 0.0), 2, True)
for i in range(6):
    s.detail(cb, blob_bm(0.11, 1, (1, 1, 0.7), 0.2, i), "iron", at=(3.36 + s.r.uniform(-0.32, 0.32), -1.64 + s.r.uniform(-0.32, 0.32), 1.0), tint="#6a5c60")
bk.crate(s, (1.0, 1.02, 1.02), (3.36, -2.7, 0.0), -2, True)
bk.crate(s, (0.94, 0.98, 1.0), (3.33, -2.72, 1.01), 8)

# ---- sign and lantern
arm = s.beam((PX[0], YF - 0.1, 2.2), (PX[0], YF - 1.45, 2.24), 0.13, cells=2, tint=WOOD)
s.detail(arm, tube_bm([(PX[0], YF - 0.16, 1.9), (PX[0], YF - 0.6, 2.2)], 0.035, 5), "iron")
sg = s.box((0.1, 0.78, 0.44), (PX[0], YF - 0.98, 2.01), "boards", tint=RED, grain="y", cells=2, bev=0.025)
for x in (-1, 1):
    s.detail(sg, bk.bx((0.04, 0.84, 0.08)), "timber", at=(PX[0] + x * 0.05, YF - 0.98, 2.15), grain="y", tint=WOOD)
    bk.horseshoe(s, sg, xform((PX[0] + x * 0.075, YF - 0.98, 1.97), (0, 0, 90)), 0.135)
bk.lantern(s, tie, (PX[1], -0.9, 2.44), 0.12)

s.deform = hk.wonk(5.6, 4.4, flare=0.03, sag=0.14, lean=0.016)
s.export(label="Smithy")
