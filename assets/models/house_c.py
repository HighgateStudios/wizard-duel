"""The barn: plank walls between heavy posts, a deep thatch roof, a run-through threshing floor, and a hay loft."""
import math

from mathutils import Vector

import barnkit as bk
import housekit as hk
from wdkit import Structure, tube_bm, xform

s = Structure(seed=31)
X, Y, H, RISE = 4.1, 2.55, 3.45, 2.3  # wall lines, top of plates, plates to ridge
DP, ST, JB = 1.46, 2.8, 0.8           # door posts, side studs, gable posts
FOOT, RAIL, ERAIL, LOFT = 0.4, 1.8, 2.18, 2.6
SL, ZR = RISE / Y, H + RISE
under = lambda y: ZR + 0.06 - abs(y) * SL  # underside of the thatch
WOOD, PALE = "#fff0e0", bk.STRAW

front, back = hk.Wall(s, (-X, -Y), (X, -Y), 0, H), hk.Wall(s, (X, Y), (-X, Y), 0, H)
right, left = hk.Wall(s, (X, -Y), (X, Y), 0, H), hk.Wall(s, (-X, Y), (-X, -Y), 0, H)

# ---- floors: boards through the middle, flags at the sides
mid = s.box((2 * DP + 0.1, 2 * Y + 0.5, 0.1), (0, 0, 0.04), "planks", anchor=True, hp=6, cells=6, grain="y")
flL = s.box((X - DP - 0.1, 2 * Y - 0.3, 0.1), (-(X + DP) / 2, 0, 0.02), "stone", anchor=True, hp=6, cells=4, border=0, tint="#f0dcc0")
flR = s.box((X - DP - 0.1, 2 * Y - 0.3, 0.1), ((X + DP) / 2, 0, 0.02), "stone", anchor=True, hp=6, cells=4, border=0, tint="#f0dcc0")
for y in (-1, 1):
    s.box((2 * DP - 0.2, 0.5, 0.14), (0, y * (Y + 0.36), 0.03), "stone", anchor=True, hp=3, border=0, cells=3, bev=0.04)


def footing(w, u0, u1):
    el = s.box((u1 - u0, 0.52, FOOT + 0.04), w.p((u0 + u1) / 2, FOOT / 2 - 0.02), "stone", rot=(0, 0, w.yaw), anchor=True, hp=1.6, wobble=0.03, bev=0.06)
    s.detail(el, bk.bx((u1 - u0 - 0.1, 0.3, 0.16), (1, 0.9)), "timber", at=w.p((u0 + u1) / 2, FOOT + 0.05), rot=(0, 0, w.yaw), grain="x")


# ---- long sides
for w in (front, back):
    for sg in (-1, 1):
        at = lambda d: X + sg * d  # distance from the middle of the wall
        lo, hi = sorted((at(DP + 0.1), at(X + 0.2)))
        footing(w, lo, hi)
        w.stud(at(ST), 0.34, H - 0.24, 0.24, 0.28, 0.02)
        w.rail(*sorted((at(DP + 0.1), at(X - 0.1))), RAIL, 0.2, 0.22, 0.03, tint=WOOD)
        for a, b in ((DP + 0.14, ST - 0.09), (ST + 0.09, X - 0.13)):
            u0, u1 = sorted((at(a), at(b)))
            bk.plank_run(s, w, u0, u1, FOOT, RAIL, 1)
            bk.plank_run(s, w, u0, u1, RAIL, H - 0.24, 1, tint=PALE)
    w.rail(-0.12, X + 0.02, H - 0.15, 0.3, 0.32)
    w.rail(X - 0.02, 2 * X + 0.12, H - 0.15, 0.3, 0.32)
    w.rail(X - DP - 0.3, X + DP + 0.3, 2.94, 0.3, 0.42, 0.06, tint=WOOD)
for w, u0, z0, u1, z1 in ((front, 1.2, RAIL + 0.1, 0.2, H - 0.34), (front, 7.0, RAIL + 0.1, 8.0, H - 0.34), (back, 1.2, RAIL + 0.1, 0.2, H - 0.34), (back, 7.0, RAIL + 0.1, 8.0, H - 0.34)):
    w.brace(u0, z0, u1, z1, 0.18, tint=WOOD)
for x in (-1, 1):
    for y in (-1, 1):
        s.box((0.38, 0.38, H), (x * X, y * Y, H / 2), "timber", taper=(0.88, 0.88), anchor=True, bev=0.045, hp=1.4)
        s.box((0.36, 0.38, H - 0.28), (x * DP, y * Y, (H - 0.28) / 2), "timber", taper=(0.92, 0.92), anchor=True, bev=0.045, hp=1.4)

# ---- gable ends. The left one has the loft opening, the right one a window and a closed hay hatch.
for w in (left, right):
    for sg in (-1, 1):
        at = lambda d: Y + sg * d
        s.beam(w.p(at(JB), 0, 0.02), w.p(at(JB), ERAIL + 0.1, 0.02), 0.3, depth=0.32, anchor=True, hp=1.2, bev=0.04)
        s.beam(w.p(at(JB), ERAIL + 0.08, 0.02), w.p(at(JB), under(JB) - 0.1, 0.02), 0.28, depth=0.3, bev=0.04)
        footing(w, *sorted((at(-0.02), at(Y + 0.2))))
        w.rail(*sorted((at(JB + 0.08), at(Y - 0.1))), ERAIL, 0.24, 0.26, 0.03, tint=WOOD)
        w.rail(*sorted((at(JB + 0.08 if w is left else -0.02), at(Y + 0.1))), H - 0.15, 0.3, 0.32)
        u0, u1 = sorted((at(JB + 0.13), at(Y - 0.14)))
        bk.plank_run(s, w, u0, u1, FOOT, ERAIL, 2, bat=1)
        bk.plank_run(s, w, u0, u1, ERAIL, H - 0.24, 1, tint=PALE)
        a, b = JB + 0.12, Y - 0.12
        bk.poly_panel(s, w, [(at(a), H - 0.04), (at(b), H - 0.04), (at(b), under(b) - 0.06), (at(a), under(a) - 0.06)], "boards", tint=PALE, cells=5,
                      battens=[(at(d), H + 0.02, under(d) - 0.2) for d in (1.2, 1.75)], o=s.r.uniform(-0.02, 0.02))
u0, u1 = Y - JB + 0.13, Y + JB - 0.13
bk.plank_run(s, left, u0, u1, FOOT, 2.14, 1, bat=3, cells=5)
left.rail(u0 - 0.03, u1 + 0.03, 2.36, 0.5, 0.36, 0.04, tint=WOOD)
left.rail(u0 - 0.25, u1 + 0.25, 4.86, 0.22, 0.38, 0.06, tint=WOOD)
bk.poly_panel(s, left, [(u0, 4.94), (u1, 4.94), (u1, under(JB - 0.13) - 0.06), (Y, ZR - 0.1), (u0, under(JB - 0.13) - 0.06)], "boards", cells=3, tint=PALE)
bk.plank_run(s, right, u0, u1, FOOT, 1.12, 1, bat=3)
right.rail(u0 - 0.15, u1 + 0.15, 1.14, 0.16, 0.44, 0.08, tint=WOOD, cells=2)
right.rail(u0 - 0.05, u1 + 0.05, ERAIL, 0.24, 0.3, 0.04, tint=WOOD)
bk.plank_run(s, right, u0, u1, ERAIL, H - 0.24, 1, bat=3, tint=PALE)
hatch = bk.poly_panel(s, right, [(u0, H - 0.04), (u1, H - 0.04), (u1, 4.72), (u0, 4.72)], "boards", tint="#8bae52", cells=5)
for z in (H + 0.2, 4.5):
    s.detail(hatch, bk.bx((1.2, 0.07, 0.16), bev=0.015), "timber", at=right.p(Y, z, 0.09), rot=(0, 0, right.yaw), grain="x", tint=WOOD)
s.detail(hatch, bk.bx((1.42, 0.06, 0.15), bev=0.015), "timber", at=right.p(Y, 4.06, 0.085), rot=(0, -36, right.yaw), grain="x", tint=WOOD)
bk.poly_panel(s, right, [(u0, 4.68), (u1, 4.68), (u1, under(JB - 0.13) - 0.06), (Y, ZR - 0.1), (u0, under(JB - 0.13) - 0.06)], "boards", cells=4, tint=PALE)
for u, sg in ((u0 - 0.12, -1), (u1 + 0.12, 1)):  # window shutters
    a, b = sorted((u + sg * 0.05, u + sg * 0.72))
    sh = right.panel(a, b, 1.2, 2.04, mat="boards", t=0.08, o=0.26, grain="z", tint="#8bae52", cells=2)
    for z in (1.38, 1.86):
        s.detail(sh, bk.bx((0.6, 0.05, 0.09)), "timber", at=right.p((a + b) / 2, z, 0.31), rot=(0, 0, right.yaw), grain="x", tint=WOOD)

# ---- roof
OV, GB, TH = 0.66, 0.62, 0.44
for x in (-X, -DP, DP, X):
    for sg in (-1, 1):
        s.beam((x, sg * (Y + OV * 0.85), H - OV * 0.85 * SL - 0.02), (x, sg * 0.05, ZR - 0.05), 0.2, depth=0.22, cells=3)
s.beam((-X - 1.35, 0, ZR - 0.1), (0.02, 0, ZR - 0.1), 0.26, bev=0)
s.beam((-0.02, 0, ZR - 0.1), (X + GB * 0.7, 0, ZR - 0.1), 0.26, bev=0)
for sg in (-1, 1):
    s.roof(-X - GB, X + GB, (sg * (Y + OV), H - OV * SL + 0.06), (0, ZR + 0.06), "thatch", 4, 2, TH)
bk.hay_hood(s, -X - GB + 0.02, -X - 1.6, 1.3, ZR + 0.06, SL, (Y + OV) / math.cos(math.atan(SL)), 0.4)
bk.ridge_caps(s, -X - 1.66, X + GB + 0.07, 0, ZR + 0.04 + TH / math.cos(math.atan(SL)), SL, 4)
hoist = s.beam((-2.9, 0, 5.1), (-X - 1.25, 0, 5.16), 0.22, depth=0.26, cells=2, tint=WOOD)
px = -X - 1.08
s.detail(hoist, bk.ring_bm(0.13, 0.05, 9, 3), "iron", at=(px, 0, 4.9))
s.detail(hoist, bk.bx((0.08, 0.2, 0.3)), "iron", at=(px, 0, 5.0))
s.detail(hoist, tube_bm([(px - 0.13, 0, 4.9), (px - 0.13, 0.01, 4.0), (px - 0.12, 0, 3.25)], 0.028, 5), "cloth", tint="#d8b880")
s.detail(hoist, bk.ring_bm(0.1, 0.028, 7, 3, 0.75, 2.0), "iron", at=(px - 0.12, 0, 3.14))

# ---- open truss on the right side of the threshing floor
tie = s.beam((DP, -Y + 0.1, H - 0.15), (DP, Y - 0.1, H - 0.15), 0.26, depth=0.28, tint=WOOD)
s.beam((DP, 0, H - 0.05), (DP, 0, ZR - 0.18), 0.22, depth=0.22, tint=WOOD, bev=0)
bk.lantern(s, tie, (DP, -0.7, H - 0.26), 0.45, 1.2)

# ---- loft
Z = LOFT - 0.1
s.beam((-ST, -Y + 0.05, 2.18), (-ST, Y - 0.05, 2.18), 0.22, depth=0.24, cells=4, bev=0)
s.beam((-DP, -Y + 0.1, 2.18), (-DP, 0.05, 2.18), 0.22, depth=0.24)
s.box((0.26, 0.26, 2.1), (-ST, 0, 1.05), "timber", anchor=True, bev=0.04)
s.box((0.26, 0.26, 2.1), (-DP, -0.06, 1.05), "timber", anchor=True, bev=0.04)
for y in (-2.25, -1.1, -0.1):
    s.beam((-X + 0.04, y, 2.39), (-0.95, y, 2.39), 0.16, depth=0.2, tint=WOOD, bev=0)
for y in (1.3,):
    s.beam((-X + 0.04, y, 2.39), (-2.38, y, 2.39), 0.16, depth=0.2, tint=WOOD, bev=0)
for x0, x1, y0, y1 in ((-X + 0.05, -2.35, -2.42, 0.05), (-X + 0.05, -2.35, 0.05, 2.42), (-2.37, -0.9, -2.42, -1.15), (-2.37, -0.9, -1.15, 0.0)):
    s.box((x1 - x0, y1 - y0 + 0.02, 0.12), ((x0 + x1) / 2, (y0 + y1) / 2, LOFT - 0.06), "planks", grain="x", tint=PALE, bev=0.02)

# ---- hay: steps up to the loft, a heap to dive into, spare bales
bk.bale(s, (1.16, 1.12, 0.88), (-1.74, 1.68, 0.06), 3, anchor=True)
crate = s.box((1.1, 1.06, 0.88), (-1.74, 0.56, 0.49), "planks", anchor=True, bev=0.03, grain="x", cells=5, tint=PALE, rot=(0, 0, -2))
for x in (-1, 1):
    for y in (-1, 1):
        s.detail(crate, bk.bx((0.14, 0.14, 0.9), (0.94, 0.94)), "timber", m=xform((-1.74, 0.56, 0.49), (0, 0, -2)) @ xform((x * 0.51, y * 0.49, 0)), grain="z", tint=WOOD)
bk.bale(s, (1.12, 1.1, 0.84), (-1.74, 0.55, 0.92), -4)
heap = bk.hay_heap(s, (3.0, 1.1, 0.05), 1.05, 1.35, 1.35)
bk.hay_heap(s, (2.5, -0.35, 0.05), 0.8, 0.75, 0.62, cells=4)
bk.fork(s, heap, xform((2.55, 0.35, 0.72), (-14, 16, 40)), 1.6)
bk.bale(s, (0.95, 0.62, 0.55), (-3.4, -1.7, 0.06), 8, anchor=True, cells=3)
bk.hay_heap(s, (-3.3, 1.55, LOFT - 0.01), 0.62, 0.8, 0.66, anchor=False, cells=5)
bk.bale(s, (0.62, 0.95, 0.52), (-3.55, -1.85, LOFT - 0.01), 5, cells=3, straps=1)
bk.straw(s, flR, (2.4, -1.5, 0.07), 0.6, 40)

# ---- doors, standing open at uneven angles
W = DP - 0.17
bk.door_leaf(s, (-W, -Y - 0.24), -112, W, 0.1, 2.6, 1)
bk.door_leaf(s, (W, -Y - 0.24), -40, W, 0.1, 2.6, -1)
bk.door_leaf(s, (-W, Y + 0.24), 138, W, 0.1, 2.6, -1)
bk.door_leaf(s, (W, Y + 0.24), 66, W, 0.1, 2.6, 1)

# ---- small things at eye level
hub = s.box((0.2, 0.2, 0.2), front.p(0.68, 0.72, 0.18), "timber", cells=1, rot=(-8, 0, 0))
bk.wheel(s, hub, xform(front.p(0.68, 0.72, 0.24), (-8, 0, 0)), 0.56)
arm = s.beam(front.p(X - ST, 2.52, 0.1), front.p(X - ST, 2.62, 0.62), 0.1, cells=1)
bk.lantern(s, arm, front.p(X - ST, 2.58, 0.55), 0.2)

s.deform = hk.wonk(2 * X, ZR, flare=0.03, sag=0.3, lean=0.012)
s.export(label="Barn")
