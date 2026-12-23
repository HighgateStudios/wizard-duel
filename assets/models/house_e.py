"""The tall house: a narrow ochre townhouse with its thatched gable to the street, a hoist, and a crooked back."""
import functools
import math

import homekit as home
import housekit2 as k2
from housekit import Wall
from mathutils import Vector
from wdkit import Structure, blob_bm, box_points, hull_bm, tube_bm, xform

# Built lying the other way: the ridge runs along X and the street front faces -X. The deform at the end turns it,
# so here "street" is -X, and the finished model's right side is this file's -Y.
s = Structure(seed=41)
MOSS, WALL = "#7a9a4a", "#f0cf8a"
XS, XU, XB = -2.12, -2.42, 2.4   # street wall downstairs, upstairs (jettied), back wall
Y0, Y1 = -2.1, 2.1
STONE, FL, PL = 0.62, 2.82, 5.05 # stone top, upper floor, top of the plates
G2 = FL - 0.14                   # top of the ground storey beams
P = 0.16
post = functools.partial(k2.post, s)

def stone(x0, y0, x1, y1, **kw):
    L = math.hypot(x1 - x0, y1 - y0)
    return s.box((L, 0.5, STONE + 0.06), ((x0 + x1) / 2, (y0 + y1) / 2, STONE / 2 - 0.03), "stone", rot=(0, 0, math.degrees(math.atan2(y1 - y0, x1 - x0))),
                 anchor=True, hp=1.6, wobble=0.035, bev=0.06, grain="x", cells=4, **{"border": 0, **kw})

XM = 0.1                         # middle posts of the long walls
e = 0.23
DY0, DY1 = 0.1, 1.42             # the street door
b_s = stone(XS, DY0 - 0.12, XS, Y0 - e, border=0.2)
stone(XS, Y1 + e, XS, DY1 + 0.12)
s.box((0.56, DY1 - DY0 + 0.3, 0.26), (XS, (DY0 + DY1) / 2, 0.08), "stone", anchor=True, hp=3, bev=0.05, cells=2, border=0)
b_0 = [stone(XS + 0.2, Y0, XM, Y0), stone(XM, Y0, XB - 0.2, Y0)]
b_1 = [stone(XB - 0.2, Y1, XM, Y1), stone(XM, Y1, XS + 0.2, Y1)]
stone(XB, Y0 - e, XB, 0), stone(XB, 0, XB, Y1 + e)
s.box((XB - XS - 0.3, Y1 - Y0 - 0.3, 0.12), ((XS + XB) / 2, 0, 0.06), "planks", anchor=True, hp=6, cells=5, grain="x")

for x in (XS, XB):
    for y in (Y0, Y1):
        post(x, y, STONE - 0.04, G2 - 0.1)
for y in (Y0, Y1):
    post(XM, y, STONE - 0.04, G2 - 0.1, 0.28)
post(XB, 0, STONE - 0.04, G2 - 0.1, 0.28)
for y in (DY0 - 0.12, DY1 + 0.12):
    post(XS, y, 0.1, G2 - 0.1, 0.28, anchor=True)

# walls as (u, z): street runs toward -Y, "a" is the finished right side (-Y here), "b" the left (+Y)
street, rear = Wall(s, (XS, Y1), (XS, Y0), 0, G2), Wall(s, (XB, Y0), (XB, Y1), 0, G2)
a, b = Wall(s, (XS, Y0), (XB, Y0), 0, G2), Wall(s, (XB, Y1), (XS, Y1), 0, G2)
T, D, um = Y1 - Y0, XB - XS, XM - XS
Zb, Zt = STONE - 0.03, G2 - 0.24
k2.window(street, Y1 - DY0 + 0.24, T - P + 0.03, Zb, 1.0, Zt, wide=0.95, tint=WALL, shutters=MOSS)
el = k2.panel(street, P - 0.03, Y1 - DY1 - 0.24, Zb, Zt, tint=WALL, cells=3)
dw, dh = DY1 - DY0 + 0.06, 2.08
door = s.box((0.13, dw, dh), (XS + 0.02, (DY0 + DY1) / 2, 0.2 + dh / 2), "boards", grain="z", tint=MOSS, cells=5, hp=1.2, bev=0.025, border=0)
for z in (0.5, 1.95):
    s.detail(door, k2.bx((0.19, dw * 0.86, 0.1), 0.012), "iron", at=(XS + 0.02, (DY0 + DY1) / 2 + 0.05, z))
s.detail(door, blob_bm(0.07, 1), "iron", at=(XS - 0.1, DY0 + 0.2, 1.15))
street.rail(Y1 - DY1 - 0.24, Y1 - DY0 + 0.24, 0.2 + dh + 0.1, 0.22, 0.42, 0.07)

k2.window(a, P - 0.03, um - 0.12, Zb, 1.05, Zt, wide=0.95, tint=WALL, shutters=MOSS)
el = k2.panel(a, um + 0.12, D - P + 0.03, Zb, Zt, tint=WALL, cells=5)
k2.brace(a, el, D - 0.2, Zb + 0.12, um + 0.2, Zt - 0.04)
el = k2.panel(b, P - 0.03, D - um - 0.12, Zb, Zt, tint=WALL, cells=5)
k2.brace(b, el, 0.2, Zb + 0.12, D - um - 0.2, Zt - 0.04)
el = k2.panel(b, D - um + 0.12, D - P + 0.03, Zb, Zt, tint=WALL, cells=5)
k2.brace(b, el, D - 0.2, Zb + 0.12, D - um + 0.2, Zt - 0.04)
for u0, u1, sg in ((P - 0.03, T / 2 - 0.12, 1), (T / 2 + 0.12, T - P + 0.03, -1)):
    el = k2.panel(rear, u0, u1, Zb, Zt, tint=WALL, cells=5)
    k2.brace(rear, el, *((u0 + 0.08, Zb + 0.1, u1 - 0.08, Zt - 0.04) if sg > 0 else (u1 - 0.08, Zb + 0.1, u0 + 0.08, Zt - 0.04)))

# beams between the storeys. The long ones run out over the street and carry the jetty.
JX = XU - 0.2
zb = G2 - 0.13
for y in (Y0, Y1):
    s.beam((JX, y, zb), (XM + 0.02, y, zb), 0.3, depth=0.27)
    s.beam((XM - 0.02, y, zb), (XB + 0.16, y, zb), 0.3, depth=0.27)
k2.soft(s.beam((XB, Y0 + 0.1, zb), (XB, Y1 - 0.1, zb), 0.3, depth=0.27, bev=0, cells=4))
plate = k2.soft(s.beam((XS, Y0 + 0.1, zb), (XS, Y1 - 0.1, zb), 0.28, depth=0.25, bev=0, cells=4))
for y in (-1.3, -0.45, 0.45, 1.3):
    k2.dbeam(s, plate, (JX + s.r.uniform(-0.02, 0.05), y, zb + 0.01), (XS + 0.1, y, zb + 0.01), 0.21, 0.2, bev=0.03, ends=True)
s.beam((XM, Y0 + 0.1, zb), (XM, Y1 - 0.1, zb), 0.26, depth=0.26, cells=4)
for y in (Y0, Y1):
    w = 0.13
    s.hull([(x, y + o, z) for o in (-w, w) for x, z in ((XS - 0.1, 1.78), (XS - 0.1, zb), (XU - 0.12, zb), (XU - 0.12, zb - 0.22), (XS - 0.22, 1.8))],
           "timber", grain="z", bev=0.035, cells=2, hp=1.3)
for x0, x1 in ((XU + 0.06, XM), (XM, XB - 0.02)):
    for y0, y1 in ((Y0 + 0.02, 0), (0, Y1 - 0.02)):
        k2.soft(s.box((x1 - x0 + 0.01, y1 - y0 + 0.01, 0.15), ((x0 + x1) / 2, (y0 + y1) / 2, FL - 0.075), "planks", grain="x", cells=5, bev=0, wobble=0.004), 0.02)

# ---------------------------------------------------------------- upper storey
ustreet, urear = Wall(s, (XU, Y1), (XU, Y0), 0, PL), Wall(s, (XB, Y0), (XB, Y1), 0, PL)
ua, ub = Wall(s, (XU, Y0), (XB, Y0), 0, PL), Wall(s, (XB, Y1), (XU, Y1), 0, PL)
Z1, Z2, D = G2 - 0.02, PL - 0.24, XB - XU
um = XM - XU
ustreet.rail(-0.18, T / 2 + 0.02, Z1 + 0.14, 0.3, 0.32)
ustreet.rail(T / 2 - 0.02, T + 0.18, Z1 + 0.14, 0.3, 0.32)
for x, z in ((XU, Z1 + 0.27), (XB, Z1)):
    for y in (Y0, Y1):
        post(x, y, z, Z2 + 0.02, 0.32)
for y in (Y0, Y1):
    post(XM, y, Z1, Z2 + 0.02, 0.26)
post(XB, 0, Z1, Z2 + 0.02, 0.26)
q0, q1 = T / 2 - 0.92, T / 2 + 0.92      # studs beside the wide street window
for u in (q0, q1):
    k2.soft(ustreet.stud(u, Z1 + 0.27, Z2 + 0.02, 0.2, 0.26, 0.02, bev=0), 0.03)
ZF = Z1 + 0.28
fb = k2.window(ustreet, q0 + 0.08, q1 - 0.08, ZF, 3.62, Z2, wide=0.98, tint=WALL, shutters=MOSS)
for u0, u1, v0, v1 in ((P - 0.03, q0 - 0.08, P + 0.02, q0 - 0.12), (q1 + 0.08, T - P + 0.03, T - P - 0.02, q1 + 0.12)):
    el = k2.panel(ustreet, u0, u1, ZF, Z2, tint=WALL, cells=4)
    k2.brace(ustreet, el, v0, ZF + 0.08, v1, Z2 - 0.08, 0.15)
el = k2.panel(ua, P - 0.03, um - 0.12, Z1, Z2, tint=WALL, cells=5)
k2.brace(ua, el, 0.2, Z1 + 0.1, um - 0.2, Z2 - 0.04)
k2.window(ua, um + 0.12, D - P + 0.03, Z1, 3.7, Z2, wide=0.95, tint=WALL, shutters=MOSS)
k2.window(ub, P - 0.03, D - um - 0.12, Z1, 3.7, Z2, wide=0.95, tint=WALL, shutters=MOSS)
el = k2.panel(ub, D - um + 0.12, D - P + 0.03, Z1, Z2, tint=WALL, cells=5)
k2.brace(ub, el, D - 0.2, Z1 + 0.1, D - um + 0.2, Z2 - 0.04)
k2.window(urear, P - 0.03, T / 2 - 0.12, Z1, 3.7, Z2, wide=0.85, tint=WALL, shutters=MOSS)
el = k2.panel(urear, T / 2 + 0.12, T - P + 0.03, Z1, Z2, tint=WALL, cells=5)
k2.brace(urear, el, T - 0.2, Z1 + 0.1, T / 2 + 0.2, Z2 - 0.04)
for w, n in ((ua, 2), (ub, 2), (ustreet, 1), (urear, 1)):
    L = (w.b - w.a).length
    for i in range(n):
        w.rail(L * i / n - (0.16 if i == 0 else 0.02), L * (i + 1) / n + (0.16 if i == n - 1 else 0.02), PL - 0.12, 0.25, 0.3, cells=4 if n == 1 else 3)

# ---------------------------------------------------------------- roof. The street gable is built here, with a loft hatch.
RISE = 1.87
zr, slope = k2.roof(s, XU, XB, Y0, Y1, PL, RISE, over=0.62, gable=0.5, mat="thatch", thick=0.4, plaster=WALL, barge=None, gables=(False, True))
t = 0.085
hw, hz = 0.5, PL + 1.12                  # hatch half width and top
for d in (-1, 1):
    y_at = lambda z: (zr - 0.1 - z) / slope
    s.hull([(XU + o, d * y, z) for o in (-t, t) for y, z in ((hw - 0.02, PL - 0.03), (2.1, PL - 0.03), (y_at(hz), hz), (hw - 0.02, hz))], "plaster", tint=WALL, bev=0.0,
           cells=4, uv="kit")
    k2.soft(s.beam((XU - 0.02, d * hw, PL - 0.02), (XU - 0.02, d * hw, hz + 0.02), 0.2, depth=0.28, bev=0, cells=2), 0.03)
    k2.dbeam(s, s.els[-2], (XU - 0.11, d * 0.62, PL + 0.75), (XU - 0.11, d * 1.45, PL + 0.1), 0.13, 0.17)
s.hull([(XU + o, y, z) for o in (-t, t) for y, z in ((-y_at(hz), hz), (y_at(hz), hz), (0.06, zr - 0.12), (-0.06, zr - 0.12))], "plaster", tint=WALL, bev=0.0, cells=3, uv="kit")
s.beam((XU - 0.03, -0.72, hz + 0.02), (XU - 0.03, 0.72, hz + 0.02), 0.22, depth=0.3, cells=2)
hatch = s.box((0.11, 2 * hw - 0.14, hz - PL - 0.04), (XU, 0, (PL + hz) / 2), "boards", grain="z", tint=MOSS, cells=4, border=0, bev=0.02)
for z in (PL + 0.24, PL + 0.82):
    s.detail(hatch, hull_bm(box_points((0.16, 2 * hw - 0.2, 0.09))), "iron", at=(XU, 0, z))

# hoist: a beam out over the street, a wheel, a rope, and a crate waiting to go up
bz, bx_ = PL + 1.28, XU - 1.3
hoist = s.beam((bx_, 0.04, bz + 0.06), (XU + 1.0, 0.0, bz - 0.02), 0.22, depth=0.24, cells=3)
k2.dbeam(s, hoist, (XU - 0.1, 0.02, bz - 0.62), (XU - 0.66, 0.02, bz - 0.06), 0.13, 0.15)
rx, cz = bx_ + 0.2, 2.78
s.detail(hoist, k2.bx((0.34, 0.1, 0.34), 0.05), "iron", at=(rx + 0.04, 0.04, bz - 0.12), rot=(0, 45, 0))
s.hull([(rx + dx, 0.04 + dy, z) for dx in (-0.032, 0.032) for dy in (-0.032, 0.032) for z in (cz + 0.36, bz - 0.05)], "cloth", tint="#c8a878", grain="z", bev=0, cells=2,
       hp=2.0)
crate = s.box((0.72, 0.72, 0.62), (rx, 0.04, cz), "planks", rot=(2, -3, 14), grain="y", cells=4, bev=0.03, tint="#ffe2b8")
C = xform((rx, 0.04, cz), (2, -3, 14))
for sx in (-1, 1):
    for sy in (-1, 1):
        s.detail(crate, k2.bx((0.12, 0.12, 0.68), 0.02, ends=False), "timber", m=C @ xform((sx * 0.34, sy * 0.34, 0)), grain="z")
for dy in (-0.2, 0.2):                   # sling
    top = Vector((rx, 0.04, cz + 0.62))
    for sx in (-1, 1):
        s.detail(crate, tube_bm([C @ Vector((sx * 0.38, dy, -0.34)), C @ Vector((sx * 0.38, dy, 0.32)), top], 0.026, 4), "cloth", tint="#c8a878")

# ---------------------------------------------------------------- chimney up the back, doorstep, lamp, flowers, ladder
z = 0.0
for i, (w, d, h) in enumerate(((0.8, 1.2, 1.7), (0.7, 0.95, 1.9), (0.62, 0.74, 1.9), (0.56, 0.66, 1.9))):
    s.box((w, d, h + 0.02), (XB + 0.46 + s.r.uniform(-0.03, 0.03), 0.95, z + h / 2), "stone", taper=(0.93, 0.9), wobble=0.03, bev=0.06, anchor=i == 0, hp=1.2, border=0,
          rot=(s.r.uniform(-1.5, 1.5), 0, s.r.uniform(-3, 3)))
    z += h
cap = s.box((0.78, 0.86, 0.18), (XB + 0.46, 0.95, z + 0.07), "stone", bev=0.05, cells=3, border=0)
s.detail(cap, hull_bm(box_points((0.32, 0.36, 0.34), (0.8, 0.8))), "shingle", at=(XB + 0.46, 0.95, z + 0.3))
s.box((0.66, 1.7, 0.18), (XS - 0.55, (DY0 + DY1) / 2, 0.07), "stone", anchor=True, hp=3, bev=0.05, cells=3, border=0, rot=(0, 0, -3))
arm = s.beam((XS - 0.08, DY0 - 0.14, 2.02), (XS - 0.6, DY0 - 0.14, 2.1), 0.1, cells=1)
k2.lantern(s, arm, (XS - 0.5, DY0 - 0.14, 2.08))
k2.flower_box(s, ustreet, T / 2, 3.42, 0.34, 1.1, 2, host=fb)
lad = s.box((0.12, 0.62, 2.75), (0.95, 1.35, 1.46), "timber", rot=(0, 14, 0), grain="z", cells=2, bev=0, border=0)   # a ladder: two rails and rungs
s.els[-1]["pieces"].clear()
for sy in (-0.27, 0.27):
    k2.dbeam(s, lad, (1.29, 1.35 + sy, 0.12), (0.62, 1.35 + sy, 2.79), 0.09, 0.12)
for i in range(7):
    f = (i + 0.7) / 7.6
    s.detail(lad, hull_bm(box_points((0.06, 0.56, 0.07))), "timber", at=(1.29 - 0.67 * f, 1.35, 0.12 + 2.67 * f), grain="y")

home.bed(s, 1.35, -1.38, 0.12, 180, blanket="#b8503c")
home.table(s, -1.05, -1.15, 0.12, 0)
lean = k2.wonk(0, XB - XU, zr, flare=0.045, sag=0.18, lean=(0.012, -0.045), twist=3.0)
def turn(p):
    q = lean(p)
    return Vector((-q.y - 0.12, q.x, q.z))
s.deform = turn
s.export(label="Tall house")
