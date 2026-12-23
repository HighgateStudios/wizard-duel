"""Town gate, 8.0 m: an arched passage with heavy doors, the wall walk across the top, and a tall gabled gatehouse over it."""
import math

from fortkit import BACK, BAND, EDGE, FACE, FOOT, OCHRE, PLUM, SEAM, UVS, WALK, Z, Fort, arc, stone_uv
from mathutils import Matrix, Vector
from wdkit import box_points, hull_bm, lathe_bm, tube_bm

s = Fort(seed=5)
s.phase = 2.0
H, A, B, SP = 4.0, 1.5, 1.16, 1.74  # half length, half width of the passage, rise of the arch, springing height
AO, BO = 1.95, 1.50                 # outer edge of the arch ring
# ---- piers: solid foot, then two leaves, cut by the arch above the springing
s.course(0, [-H, -2.66, -A], -FACE, FACE, H, foot=(0.05, 0.05), cells=5, hp=FOOT)
s.course(0, [A, 2.37, H], -FACE, FACE, H, foot=(0.05, 0.05), cells=5, hp=FOOT)
for xs in ([-H, -2.41, -A], [A, 3.08, H]):
    s.course(1, xs, -FACE, 0.05, H, hp=BACK)
    s.course(1, [xs[0], xs[-1]], 0.03, FACE, H, hp=BACK, cells=5)
for sg, x2, x3 in ((-1, -3.27, -2.60), (1, 2.61, 3.23)):
    for i, xm, inner in ((2, x2, [(1.92, Z[2]), (1.60, Z[3])]), (3, x3, [(1.60, Z[3]), (0.30, Z[4] + 0.02)])):
        s.course(i, sorted((sg * H, xm)), -FACE, FACE, H, hp=BACK, cells=5)
        poly = [(sg * x, z) for x, z in inner] + [(xm, Z[i + 1] + 0.012), (xm, Z[i])]
        s.prism(poly, -FACE - 0.03, FACE + 0.02, wob=0.01, bev=0.05, hp=1.7, cells=5, tint="#f6ede4", vary=0.04)
# ---- arch ring: seven fat voussoirs, the keystone longer
N = 7
for i in range(N):
    t0, t1 = -92 + 184 * i / N, -92 + 184 * (i + 1) / N
    key = i == N // 2
    mid = [arc(A, B, SP, (t0 + t1) / 2)]
    poly = [arc(A, B, SP, t0 - 0.6), *mid, arc(A, B, SP, t1 + 0.6), arc(AO, BO, SP, t1 + 0.6), arc(AO, BO, SP, t0 - 0.6)]
    if key:
        poly[1] = (0, SP + B - 0.10)
        poly += [(-0.36, 3.24), (0.36, 3.24)]
    cx, cz = sum(p[0] for p in poly) / len(poly), min(p[1] for p in poly)
    s.prism(poly, -FACE - (0.24 if key else 0.13), FACE + 0.06, bev=0.05, hp=1.6, cells=4, uv_off=stone_uv(*((3, 1) if i % 2 else (3, 3)), cx, cz - 0.05),
            tint="#fff4e0" if i % 2 else "#efe2d2", vary=0.03)
# ---- walk and battlements
for a, b in ((-H, -1.5), (-1.5, 1.11), (1.11, 2.5), (2.5, H)):
    s.slab(a, b, half=H, cells=5 if b - a > 2 else 4)
s.parapet([-H, -1.5, 1.11, H], half=H)
for i, x in enumerate((-3.02, -0.98, 0.98, 3.02)):
    s.merlon(x, stone=((0, 4), (1, 3), (0, 2), (1, 1))[i])
# ---- buttresses on the village side, which carry the gatehouse
X, YF, YB, ZP = 2.32, -1.42, 0.84, 5.86
for sg in (-1, 1):
    for k, (z0, z1, d, w) in enumerate(((0, 1.24, 0.72, 0.98), (1.22, 2.42, 0.66, 0.92), (2.40, 3.46, 0.60, 0.86))):
        pts = box_points((w, d, z1 - z0), (0.95, 0.96), s.r, 0.015)
        s.hull(pts, "stone", at=(sg * X, -FACE + 0.02 - d / 2, (z0 + z1) / 2), anchor=k == 0, hp=(2.4, 1.9, 1.6)[k], bev=0.06, uvs=UVS, cells=4,
               uv_off=stone_uv(*((0, 4), (1, 3), (2, 1))[(k + (sg > 0)) % 3], sg * X, z0 - 0.1), tint=("#f2e8dc", "#e6e2e6", "#fff2e2")[k])
    s.hull(box_points((1.12, 0.76, 0.24), (0.96, 0.94), s.r, 0.01), "stone", at=(sg * X, -FACE - 0.36, 3.55), bev=0.05, uvs=UVS, cells=3,
           uv_off=stone_uv(3, 1, sg * X, 3.3), tint="#fff4e4")
# ---- doors, closed, on the outer side
for sg in (-1, 1):
    top = [arc(A + 0.04, B + 0.04, SP, sg * t) for t in (0.1, 25, 50, 72, 92)]
    lo = s.prism([(sg * 0.002, 0.03), (sg * 1.54, 0.03), (sg * 1.54, 1.42), (sg * 0.002, 1.42)], 0.56, 0.76, "planks", grain="z", anchor=True, hp=5,
                 cells=5, tint="#dcb890", bev=0.03, vary=0.03)
    up = s.prism([(sg * 0.002, 1.41), (sg * 1.54, 1.41), *top], 0.56, 0.76, "planks", grain="z", hp=5, cells=5, tint="#dcb890", bev=0.03, vary=0.03)
    for el, z in ((lo, 0.45), (lo, 1.15), (up, 1.95)):
        w = 1.42 if z < 1.6 else 1.24
        s.detail(el, hull_bm(box_points((w, 0.08, 0.17))), "iron", at=(sg * (0.06 + w / 2), 0.54, z))
        for x in (0.25, 0.65, 1.05):
            s.detail(el, hull_bm(box_points((0.10, 0.08, 0.10), (0.6, 0.6))), "iron", at=(sg * x, 0.48, z), rot=(90, 0, 0), tint="#d0d0d8")
s.box((2.5, 0.2, 0.26), (0, 0.46, 1.52), "timber", bev=0.04, cells=3, hp=2)
# ---- gatehouse frame
for sg in (-1, 1):
    s.box((0.38, 0.38, ZP - 3.64), (sg * X, YF, (ZP + 3.64) / 2), "timber", taper=(0.88, 0.88), bev=0.05, hp=1.4)
    s.box((0.36, 0.34, ZP - BAND + 0.02), (sg * X, YB, (ZP + BAND) / 2 - 0.01), "timber", taper=(0.88, 0.88), bev=0.05, hp=1.4)
    s.beam((sg * X, -2.02, ZP + 0.13), (sg * X, 1.36, ZP + 0.13), 0.30, depth=0.28, cells=4)
    for y in (YF, YB):
        s.beam((sg * (X - 0.10), y, ZP - 0.86), (sg * (X - 0.92), y, ZP + 0.04), 0.20, depth=0.24, cells=2)
for y in (YF, YB):
    s.beam((-X - 0.34, y, ZP + 0.14), (X + 0.34, y, ZP + 0.14), 0.30, depth=0.32, cells=4)
# ---- gable ends: plaster toward the village, boards outside
K, ZR = 0.86, ZP + 0.27 + X * 0.86
zb = ZP + 0.29
for y, mat, t in ((YF + 0.02, "plaster", 0.09), (YB, "planks", 0.08)):
    for sg in (-1, 1):
        s.prism([(sg * 0.08, zb), (sg * (X - 0.02), zb), (sg * 0.08, ZR - 0.14)], y - t, y + t, mat, bev=0.0, cells=5, **({"grain": "z", "tint": "#e8cca8"} if mat == "planks" else {}))
king = s.box((0.30, 0.30, ZR - zb), (0, YF, (ZR + zb) / 2), "timber", bev=0.04)
s.box((0.24, 0.24, ZR - zb), (0, YB, (ZR + zb) / 2), "timber", bev=0.04, cells=2)
s.box((X * 1.12, 0.24, 0.22), (0, YF - 0.05, zb + X * K * 0.45), "timber", bev=0.035, cells=3)
s.beam((0, YF - 0.5, ZR - 0.10), (0, YB + 0.5, ZR - 0.10), 0.26, cells=3)
# painted sun shield on the king post
m = Matrix.Translation((0, YF - 0.20, zb + X * K * 0.43)) @ Matrix.Rotation(math.radians(90), 4, "X")
s.detail(king, lathe_bm([(0.40, -0.05), (0.43, 0.0), (0.40, 0.05)], 12), "boards", m=m, tint=PLUM)
s.detail(king, lathe_bm([(0.33, 0.0), (0.33, 0.065)], 12), "boards", m=m, tint="#f2e4c4")
for a in (0, 45):
    s.detail(king, hull_bm(box_points((0.33, 0.33, 0.05))), "boards", m=m @ Matrix.Rotation(math.radians(a), 4, "Z") @ Matrix.Translation((0, 0, 0.075)), tint=OCHRE)
# ---- shingle roof, ridge along Y so the gable faces the village
s.base = Matrix.Rotation(math.radians(90), 4, "Z")  # local x = world y
Y0, Y1, OV, TH = -2.16, 1.46, 0.62, 0.34
slabs = {}
for sg in (-1, 1):
    out = s.roof(Y0, Y1, (sg * (X + OV), ZR - (X + OV) * K), (0, ZR), "shingle", 2, 2, TH, cells=4)
    slabs[sg] = out
    for j in (0, 1):  # barge boards along the front edge
        f = lambda q: (sg * (X + OV) * (1 - q), ZR - (X + OV) * K * (1 - q))
        (ya, za), (yb, zc) = f(j * 0.5 - (0.05 if j == 0 else 0)), f(j * 0.5 + 0.5)
        pts = [Vector((x, y, z + h)) for x in (Y0 - 0.10, Y0 + 0.03) for y, z in ((ya, za), (yb, zc)) for h in (-0.04, 0.40)]
        s.detail(out[j * 2], hull_bm(pts), "timber", grain="y", tint="#e8d4c4")
top = ZR + TH / math.cos(math.atan(K))
for a, b in ((Y0 - 0.10, -0.35), (-0.36, Y1 + 0.08)):
    s.hull([Vector((x, y, top + z)) for x in (a, b) for y, z in ((-0.30, -0.24), (-0.13, 0.10), (0.13, 0.10), (0.30, -0.24))], "shingle", bev=0.04, cells=3,
           uv="kit", tint="#f0d0c0")
s.base = Matrix.Identity(4)
# ---- lamps and banners
for sg in (-1, 1):
    arm = s.beam((sg * 1.63, -FACE - 0.05, 2.62), (sg * 1.63, -FACE - 0.62, 2.74), 0.13, cells=1)
    s.lantern(arm, (sg * 1.63, -FACE - 0.52, 2.32), 1.25)
    s.banner(sg * X, -FACE - 0.70, 3.30, 0.78, 2.35, lean=-1.0, field="#f2e4c4" if sg < 0 else PLUM, mark=PLUM if sg < 0 else "#f2e4c4")


def lean(p):
    """The gatehouse leans and its ridge sags a little. Nothing below the posts moves."""
    t = max(0.0, p.z - 4.4)
    p.x += 0.012 * t * t * 0.55
    if p.z > 6:
        p.z -= 0.07 * (1 - min(1.0, abs(p.y + 0.35) / 1.8) ** 2) * min(1.0, (p.z - 6) / 2)
    return p


s.deform = lean
s.export(label="Town gate")
