"""The inn: two storeys under a tile roof, the upper one jettied over the front, with an outside stair to a gallery."""
import functools
import math

import housekit2 as k2
from housekit import Wall
from wdkit import Structure, blob_bm, box_points, hull_bm, lathe_bm, tube_bm

s = Structure(seed=23)
PLUM, OCHRE = "#7a5a8c", "#d9a441"
X0, X1 = -3.7, 2.7               # wall lines. The stair fills x 2.9 to 4.25, so the whole thing is centered.
CX = (X0 + X1) / 2
YF, YU, YB = -2.15, -2.6, 2.6    # ground front, upper front (jettied), back
D0, D1 = CX - 0.86, CX + 0.86    # door posts
YM = 0.05                        # middle posts of the side walls
STONE, GP, FL = 0.95, 2.80, 3.20 # top of the stone, top of the ground plates, upper floor
PL = 5.62                        # top of the upper plates
P = 0.17                         # half a post

# ---------------------------------------------------------------- ground floor
def stone(x0, y0, x1, y1, top=STONE, t=0.52, **kw):
    L = math.hypot(x1 - x0, y1 - y0)
    return s.box((L, t, top + 0.06), ((x0 + x1) / 2, (y0 + y1) / 2, top / 2 - 0.03), "stone", rot=(0, 0, math.degrees(math.atan2(y1 - y0, x1 - x0))),
                 anchor=True, hp=1.6, wobble=0.03, bev=0.06, grain="x", cells=4, **{"border": 0, **kw})

e = 0.24
b_fl, b_fr = stone(X0 - e, YF, D0 - 0.14, YF, border=0.2), stone(D1 + 0.14, YF, X1 + e, YF, border=0.2)
b_r = [stone(X1, YF + 0.2, X1, YM), stone(X1, YM, X1, YB - 0.2)]
b_b = [stone(X1 + e, YB, CX, YB), stone(CX, YB, X0 - e, YB)]
b_l = [stone(X0, YB - 0.2, X0, YM), stone(X0, YM, X0, YF + 0.2)]
s.box((X1 - X0 - 0.3, YB - YF - 0.3, 0.12), (CX, (YF + YB) / 2, 0.06), "planks", anchor=True, hp=6, cells=5, grain="x")

post = functools.partial(k2.post, s)
for x in (X0, X1):
    post(x, YF, STONE - 0.04, GP - 0.24)
    post(x, YB, STONE - 0.04, 3.06)
    post(x, YM, STONE - 0.04, GP + 0.02, 0.28)
post(CX, YB, STONE - 0.04, GP + 0.02, 0.28)
for x in (D0, D1):
    post(x, YF, -0.02, GP - 0.24, 0.32, anchor=True)

front, back = Wall(s, (X0, YF), (X1, YF), 0, GP), Wall(s, (X1, YB), (X0, YB), 0, GP)
right, left = Wall(s, (X1, YF), (X1, YB), 0, GP), Wall(s, (X0, YB), (X0, YF), 0, GP)
W, d0, d1, L = X1 - X0, D0 - X0, D1 - X0, YB - YF
um = YM - YF                     # middle post along the right wall, and L - um along the left one
zt = GP - 0.24                   # underside of the front plate
k2.window(front, P - 0.03, d0 - P + 0.03, STONE - 0.03, STONE + 0.06, zt, host=b_fl, shutters=PLUM)
k2.window(front, d1 + P - 0.03, W - P + 0.03, STONE - 0.03, STONE + 0.06, zt, host=b_fr, shutters=PLUM)
el = k2.panel(right, P - 0.03, um - 0.12, STONE - 0.03, GP + 0.02, cells=5)
k2.brace(right, el, 0.2, STONE + 0.1, um - 0.2, GP - 0.05)
el = k2.panel(right, um + 0.12, L - P + 0.03, STONE - 0.03, GP + 0.02, cells=5)
k2.brace(right, el, L - 0.2, STONE + 0.1, um + 0.2, GP - 0.05)
el = k2.panel(back, P - 0.03, W / 2 - 0.12, STONE - 0.03, GP + 0.02, cells=6)
k2.brace(back, el, 0.2, STONE + 0.1, 1.5, GP - 0.05)
k2.window(back, W / 2 + 0.12, W - P + 0.03, STONE - 0.03, STONE + 0.06, 2.45, wide=1.1, host=b_b[1], shutters=PLUM, loose=False, top=GP + 0.02)
el = k2.panel(left, P - 0.03, L - um - 0.12, STONE - 0.03, GP + 0.02, cells=5)
k2.brace(left, el, 0.2, STONE + 0.1, L - um - 0.2, GP - 0.05)
k2.window(left, L - um + 0.12, L - P + 0.03, STONE - 0.03, STONE + 0.06, 2.45, wide=0.95, host=b_l[1], shutters=PLUM, loose=False, top=GP + 0.02)

# front plate, joists that carry the jetty, and the joist ends between them
plates = [k2.rail(front, a, b, zt + 0.12, 0.26, 0.32) for a, b in ((-0.16, d0 + 0.02), (d0 - 0.02, d1 + 0.02), (d1 - 0.02, W + 0.16))]
JY = YU - 0.2
for x in (X0, X1):
    s.beam((x, JY, 2.93), (x, YM + 0.02, 2.93), 0.32, depth=0.28)
    s.beam((x, YM - 0.02, 2.93), (x, YB + 0.16, 2.93), 0.32, depth=0.28)
for x in (D0, D1):
    s.beam((x, JY, 2.93), (x, YB - 0.1, 2.93), 0.28, depth=0.28, cells=4)
for i, (a, b) in enumerate(((X0, D0), (D0, D1), (D1, X1))):
    n = 1 if i == 1 else 2
    for j in range(n):
        x = a + (b - a) * (j + 1) / (n + 1)
        k2.dbeam(s, plates[i], (x, JY + s.r.uniform(-0.03, 0.03), 2.94), (x, YF + 0.1, 2.94), 0.21, 0.22, bev=0.03, ends=True)
    s.detail(plates[i], hull_bm(box_points((b - a - 0.2, 0.1, 0.28))), "plaster", at=((a + b) / 2, YF + 0.02, 2.93), uv="kit")
for a, b in ((X1 + 0.1, CX - 0.02), (CX + 0.02, X0 - 0.1)):
    k2.soft(s.beam((a, YB, 2.93), (b, YB, 2.93), 0.34, depth=0.28, bev=0))
for x in (X0, D0, D1, X1):       # chunky brackets under the jetty
    w = 0.13
    s.hull([(x + o, y, z) for o in (-w, w) for y, z in ((YF - 0.1, 1.95), (YF - 0.1, 2.82), (YU - 0.1, 2.82), (YU - 0.1, 2.62), (YF - 0.24, 1.98))],
           "timber", grain="z", bev=0.035, cells=2, hp=1.3)

# ---------------------------------------------------------------- upper floor
for i in range(3):
    for j in range(2):
        a, b = X0 - 0.02 + (W + 0.2) * i / 3, X0 - 0.02 + (W + 0.2) * (i + 1) / 3
        y0, y1 = (YU + 0.08, YM) if j == 0 else (YM, YB - 0.02)
        k2.soft(s.box((b - a + 0.01, y1 - y0 + 0.01, 0.15), ((a + b) / 2, (y0 + y1) / 2, FL - 0.075), "planks", grain="x", cells=4, bev=0, wobble=0.004, uv_off=(0, 0)), 0.02)
ufront, uback = Wall(s, (X0, YU), (X1, YU), 0, PL), Wall(s, (X1, YB), (X0, YB), 0, PL)
uright, uleft = Wall(s, (X1, YU), (X1, YB), 0, PL), Wall(s, (X0, YB), (X0, YU), 0, PL)
Z1, Z2 = 3.05, PL - 0.26         # wall between the sill and the top plate
LU = YB - YU
vm = YM - YU
for a, b in ((-0.18, d0 + 0.02), (d0 - 0.02, d1 + 0.02), (d1 - 0.02, W + 0.18)):
    ufront.rail(a, b, Z1 + 0.14, 0.3, 0.34)
for x in (X0, X1):
    post(x, YU, Z1 + 0.27, Z2 + 0.02)
    post(x, YB, Z1, Z2 + 0.02)
    post(x, YM, Z1, Z2 + 0.02, 0.28)
post(CX, YB, Z1, Z2 + 0.02, 0.28)
for x in (D0, D1):
    post(x, YU, Z1 + 0.27, Z2 + 0.02, 0.26)
ZF = Z1 + 0.28
fb = k2.window(ufront, P - 0.03, d0 - 0.1, ZF, 4.12, Z2, shutters=PLUM, loose=False)
k2.window(ufront, d1 + 0.1, W - P + 0.03, ZF, 4.12, Z2, shutters=PLUM, loose=False)
el = k2.panel(ufront, d0 + 0.1, d1 - 0.1, ZF, Z2, cells=6)
k2.brace(ufront, el, d0 + 0.12, ZF + 0.05, d1 - 0.12, Z2 - 0.05)
k2.brace(ufront, el, d1 - 0.12, ZF + 0.05, d0 + 0.12, Z2 - 0.05, o=0.09)
k2.window(uright, P - 0.03, vm - 0.12, Z1, 4.15, Z2, shutters=PLUM, loose=False)
k2.window(uback, P - 0.03, W / 2 - 0.12, Z1, 4.2, Z2, wide=1.1, shutters=PLUM, loose=False)
el = k2.panel(uback, W / 2 + 0.12, W - P + 0.03, Z1, Z2, cells=6)
k2.brace(uback, el, W - 0.2, Z1 + 0.1, W - 1.6, Z2 - 0.05)
el = k2.panel(uleft, P - 0.03, LU - vm - 0.12, Z1, Z2, cells=5)
k2.brace(uleft, el, 0.2, Z1 + 0.1, LU - vm - 0.2, Z2 - 0.05)
k2.window(uleft, LU - vm + 0.12, LU - P + 0.03, Z1, 4.15, Z2, shutters=PLUM, loose=False)
# door to the gallery, 1.36 m clear
g0, g1 = vm + 0.52, vm + 1.96
for a, b, u in ((vm + 0.1, g0 - 0.02, g0), (g1 + 0.02, LU - P + 0.03, g1)):
    el = k2.panel(uright, a, b, Z1, Z2, cells=3)
    s.detail(el, k2.bx((0.145, 0.4, Z2 - FL + 0.02), 0.025), "timber", at=uright.p(u + (-0.03 if u == g0 else 0.03), (Z2 + FL) / 2, 0.03), rot=(0, 0, 90), grain="z")
# leaf, swung into the room
leaf = s.box((1.3, 0.1, 2.02), uright.p(g1 + 0.03, FL + 1.02, -0.7), "boards", rot=(0, 0, 4), grain="z", cells=4, tint=PLUM, border=0, bev=0.025)
for z in (0.35, 1.65):
    s.detail(leaf, hull_bm(box_points((1.15, 0.15, 0.1))), "iron", at=uright.p(g1 + 0.03, FL + z, -0.7), rot=(0, 0, 4))
for w, n in ((ufront, 2), (uback, 2), (uright, 1), (uleft, 1)):
    T = (w.b - w.a).length
    for i in range(n):
        a, b = T * i / n - (0.17 if i == 0 else 0.02), T * (i + 1) / n + (0.17 if i == n - 1 else 0.02)
        k2.rail(w, a, b, PL - 0.13, 0.27, 0.32)

RISE = 2.3
zr, slope = k2.roof(s, X0, X1, YU, YB, PL, RISE, over=0.6, gable=0.45, mat="shingle", thick=0.32)

# ---------------------------------------------------------------- chimney, from the hearth up through the back slope
hx, hy = -2.35, 1.86
z = 0.0
for i, (w, d, h) in enumerate(((1.5, 1.05, 1.5), (1.15, 0.9, 2.2), (0.94, 0.84, 2.4), (0.86, 0.8, 3.0))):
    el = s.box((w, d, h + 0.02), (hx + s.r.uniform(-0.03, 0.03), hy, z + h / 2), "stone", taper=(0.92, 0.94), wobble=0.025, bev=0.06,
               anchor=i == 0, hp=1.3, border=0, rot=(0, 0, s.r.uniform(-2, 2)))
    if i == 0:                   # fire opening and mantel
        s.detail(el, hull_bm(box_points((0.8, 0.1, 0.8), (0.8, 1))), "iron", at=(hx, hy - 0.51, 0.52), tint="#40383c")
        s.detail(el, k2.bx((1.6, 0.34, 0.14), 0.03, ends=False), "timber", at=(hx, hy - 0.5, 1.22))
    z += h
cap = s.box((1.0, 0.94, 0.2), (hx, hy, z + 0.08), "stone", bev=0.05, cells=3, border=0)
for dx in (-0.2, 0.2):
    s.detail(cap, lathe_bm([(0.15, 0), (0.12, 0.4), (0.165, 0.48)], 6), "shingle", at=(hx + dx, hy, z + 0.16))

# ---------------------------------------------------------------- stairs and gallery on the right
N, RUN = 9, 0.37
R = FL / N
SX0, SX1 = X1 + 0.16, 4.2
SM, SW = (SX0 + SX1) / 2, SX1 - SX0
ys, yb = -3.05, -3.05 + (N - 1) * RUN
YE = 2.72
s.box((SW + 0.1, 0.62, R + 0.03), (SM + 0.02, ys + 0.2, R / 2 - 0.015), "stone", anchor=True, hp=3, bev=0.05, cells=3, border=0)
for k in range(2, N):
    y = ys + (k - 1) * RUN
    s.box((SW, RUN + 0.1, 0.14), (SM + s.r.uniform(-0.015, 0.015), y + RUN / 2 - 0.01, k * R - 0.07), "planks", grain="x", cells=2, bev=0.03, wobble=0.008,
          tint="#ffe8d0")
q = R / RUN
for x in (SX0 + 0.14, SX1 - 0.13):
    k2.soft(s.beam((x, ys + 0.42, 0.42 * q - 0.17), (x, yb + 0.12, (yb + 0.12 - ys) * q - 0.19), 0.17, depth=0.27, cells=4, anchor=True, bev=0), 0.03)
s.beam((SX0, yb + 0.1, FL - 0.25), (SX1 + 0.08, yb + 0.1, FL - 0.25), 0.22, depth=0.24, cells=2)
OUT = SX1 - 0.02
s.beam((OUT, yb - 0.08, FL - 0.25), (OUT, YE + 0.06, FL - 0.25), 0.22, depth=0.24, cells=4)
ym = (yb + YE) / 2
for a, b in ((yb - 0.02, ym), (ym, YE)):
    s.box((SX1 - X1 + 0.02, b - a + 0.01, 0.15), ((X1 + 0.1 + SX1 + 0.1) / 2, (a + b) / 2, FL - 0.075), "planks", grain="x", cells=4, bev=0.025, wobble=0.004)
for y in (yb + 0.1, YE - 0.14):
    el = post(OUT, y, 0, FL - 0.35, 0.3, anchor=True)
    s.detail(el, hull_bm(box_points((0.46, 0.46, 0.24), (0.8, 0.8))), "stone", at=(OUT, y, 0.09), uv="kit")
    sg = 1 if y < 1 else -1
    k2.dbeam(s, el, (OUT, y + sg * 0.05, FL - 1.05), (OUT, y + sg * 0.75, FL - 0.36), 0.14, 0.16)
RH = 0.86                        # low enough to hop over, with a gap opposite the door
def rpost(y, x=OUT, z0=FL - 0.02, h=RH + 0.08, **kw):
    return s.box((0.17, 0.17, h), (x, y, z0 + h / 2), "timber", bev=0.03, cells=2, taper=(0.9, 0.9), **kw)
r0, r1, r2, r3 = yb + 0.12, YM + g0 - vm - 0.02, YM + g1 - vm + 0.02, YE - 0.1
for y in (r0, r1, r2, r3):
    rpost(y)
def rail(a, b):
    el = s.beam((a[0], a[1], a[2] + RH), (b[0], b[1], b[2] + RH), 0.15, depth=0.13, cells=2, bev=0.03)
    k2.dbeam(s, el, (a[0], a[1], a[2] + RH * 0.5), (b[0], b[1], b[2] + RH * 0.5), 0.07, 0.11)
rail((OUT, r0 - 0.1, FL), (OUT, r1 + 0.08, FL))
rail((OUT, r2 - 0.08, FL), (OUT, r3 + 0.1, FL))
rail((OUT, r3, FL), (X1 + 0.12, r3, FL))
rpost(ys + 0.2, z0=0.0, h=R + RH + 0.1, anchor=True)
rail((OUT, ys + 0.2, R), (OUT, r0, FL - 0.02))

# ---------------------------------------------------------------- doorstep, lamp, sign, flowers
s.box((1.42, 0.62, 0.24), (CX, YF, 0.07), "stone", anchor=True, hp=3, bev=0.04, cells=2, border=0)
s.box((2.0, 0.66, 0.17), (CX + 0.05, YF - 0.6, 0.06), "stone", anchor=True, hp=3, bev=0.05, cells=3, border=0, rot=(0, 0, 2))
arm = s.beam((D1 + 0.02, YF - 0.1, 2.36), (D1 + 0.02, YF - 0.72, 2.44), 0.1, cells=1)
k2.lantern(s, arm, (D1 + 0.02, YF - 0.62, 2.42))
k2.flower_box(s, ufront, (P + d0) / 2, 3.93, 0.32, 1.15, 1, host=fb)

sx, sz = X1 - 0.02, 4.62
arm = s.beam((sx, YU - 0.12, sz), (sx, YU - 1.38, sz + 0.05), 0.15, depth=0.17, cells=2)
k2.dbeam(s, arm, (sx, YU - 0.14, sz - 0.62), (sx, YU - 0.62, sz - 0.02), 0.1, 0.12)
board = s.box((0.13, 0.98, 0.86), (sx, YU - 0.84, sz - 0.555), "boards", rot=(1.5, 0, 3), tint=PLUM, grain="z", cells=3, bev=0.03, border=0)
M = dict(uv="local")
by, bz = YU - 0.84, sz - 0.555
for dz in (-0.41, 0.41):
    s.detail(board, k2.bx((0.19, 1.06, 0.1), 0.02, ends=False), "timber", at=(sx, by, bz + dz), rot=(1.5, 0, 3), grain="y")
for dy in (-0.48, 0.48):
    s.detail(board, k2.bx((0.19, 0.1, 0.86), 0.02, ends=False), "timber", at=(sx, by + dy, bz), rot=(1.5, 0, 3), grain="z")
    s.detail(board, tube_bm([(sx, by + dy * 0.7, bz + 0.42), (sx, by + dy * 0.7, sz)], 0.028, 4), "iron")
s.detail(board, lathe_bm([(0.24, -0.3), (0.25, -0.1), (0.22, 0.12)], 10, squash=(0.52, 1)), "boards", at=(sx, by + 0.04, bz), tint=OCHRE, grain="z")
for dz in (-0.22, 0.03):
    s.detail(board, lathe_bm([(0.262, dz - 0.03), (0.262, dz + 0.03)], 10, squash=(0.55, 1)), "iron", at=(sx, by + 0.04, bz))
s.detail(board, tube_bm([(sx, by - 0.16, bz - 0.2), (sx, by - 0.34, bz - 0.15), (sx, by - 0.34, bz + 0.02), (sx, by - 0.16, bz + 0.07)], 0.045, 5), "boards", tint=OCHRE)
for dy, dz, rr in ((-0.12, 0.16, 0.13), (0.06, 0.2, 0.15), (0.21, 0.14, 0.12)):
    s.detail(board, blob_bm(rr, 1), "paint", at=(sx, by + dy, bz + dz), tint="#f2e4c4")

# ---------------------------------------------------------------- a counter with a keg, for whoever blows the wall in
bar = s.box((0.62, 2.0, 1.02), (1.55, 1.0, 0.62), "planks", grain="y", cells=4, bev=0.03, tint="#ffe0c0")
s.detail(bar, k2.bx((0.82, 2.2, 0.11), 0.03, ends=False), "timber", at=(1.55, 1.0, 1.16), grain="y")
s.detail(bar, lathe_bm([(0.24, -0.34), (0.3, -0.15), (0.3, 0.15), (0.24, 0.34)], 8), "boards", at=(1.55, 1.55, 1.5), rot=(90, 0, 0), tint=OCHRE, grain="z")
for d in (-0.2, 0.2):
    s.detail(bar, lathe_bm([(0.31, d - 0.03), (0.31, d + 0.03)], 8), "iron", at=(1.55, 1.55, 1.5), rot=(90, 0, 0))

s.deform = k2.wonk(CX, X1 - X0, zr, flare=0.035, sag=0.15, lean=(0.008, 0.0), twist=0.8)
s.export(label="The inn")
