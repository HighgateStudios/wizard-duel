"""The village well: a round stone ring, a crank with a rope and bucket, and a small crooked tile roof."""
import math

from fortkit import CREAM, OCHRE, PLUM, TINTS, UVS, Fort, stone_uv
from mathutils import Matrix, Vector
import bmesh
from wdkit import Piece, blob_bm, box_points, hull_bm, lathe_bm, tube_bm

s = Fort(seed=9)
rad = math.radians


RUV = 0.8  # smaller stones than the town wall
PICK = [(4, 2), (2, 1), (1, 3), (0, 1), (2, 2), (1, 2), (4, 1), (0, 4)]


def stone(r0, r1, z0, z1, a0, a1, m, k, bev=0.045):
    """One beveled ring stone between two angles. Its inner face stays plain."""
    j = lambda q=0.012: s.r.uniform(-q, q)
    push = j(0.02)
    pts = [Vector((r * math.sin(t), -r * math.cos(t), z + (j() if z == z1 else 0))) for z in (z0, z1) for r in (r0, r1 + push) for t in (rad(a0), rad(a1))]
    bm = hull_bm(pts)
    layer = bm.faces.layers.int.new("edge")
    keep = [e for e in bm.edges if any(v.co.length_squared - v.co.z ** 2 > (r0 + 0.02) ** 2 for v in e.verts)]
    for f in bmesh.ops.bevel(bm, geom=keep, offset=bev, segments=1, affect="EDGES", profile=0.6, clamp_overlap=True)["faces"]:
        f[layer] = 1
    pc = Piece(bm, "stone", s.r.choice(TINTS), uv="local", uv_scale=RUV, uv_off=stone_uv(*PICK[k % 8], (r1 * math.sin(rad((a0 + a1) / 2))), z0 - 0.02, RUV))
    pc.shade = s.r.uniform(0.94, 1.08)
    return pc.place(m)


def wedge(a, r0, r1, z0, z1, parts, k, **kw):
    """45 degree ring element around angle a. parts: (z0, z1, [cut angles]) rows of visible stones."""
    m = Matrix.Rotation(rad(a), 4, "Z")
    pts = [Vector((r * math.sin(rad(t)), -r * math.cos(rad(t)), z)) for z in (z0, z1) for r in (r0, r1) for t in (-22.9, 22.9)]
    el = s.hull(pts, "stone", m=m, uv="local", uvs=RUV, bev=0, tint=TINTS[1], uv_off=stone_uv(*PICK[k % 8], 0, z0, RUV), **kw)
    el["pieces"] = [stone(r0, r1, p, q, u, v, m, k * 3 + n) for n, (p, q, cuts) in enumerate(parts) for u, v in zip(cuts, cuts[1:])]
    return el


# ---- ring: two rows of stones with broken joints, then eight coping stones across them
E = 22.7
ring = [wedge(i * 45 + 22.5, 0.62, 0.92, 0.0, 0.73, [(0.0, 0.38, [-E, E]), (0.36, 0.73, [-E, 3, E])] if i % 2 else [(0.0, 0.36, [-E, -4, E] if i % 4 else [-E, E]), (0.34, 0.73, [-E, E])],
              i, anchor=True, cells=3, hp=0.9) for i in range(8)]
cope = [wedge(i * 45, 0.57, 1.0, 0.71, 0.95, [(0.71, 0.95 + s.r.uniform(-0.012, 0.02), [-E, E])], i + 3, cells=3, hp=0.8) for i in range(8)]
# ---- shaft: a stone plug with dark water on it
n = 8
plug = s.hull([Vector((0.62 * math.cos(i / n * math.tau), 0.62 * math.sin(i / n * math.tau), z)) for z in (0.0, 0.42) for i in range(n)], "stone",
              anchor=True, hp=6, cells=1, bev=0, tint="#8a8a92")
s.detail(plug, lathe_bm([(0.62, 0.40), (0.62, 0.445)], 8), "paint", tint="#14343c")
s.detail(plug, lathe_bm([(0.34, 0.44), (0.34, 0.450)], 7), "paint", tint="#1f5056")
# ---- frame
PX, ZT = 0.80, 2.34
for sg in (-1, 1):
    s.box((0.27, 0.28, ZT - 0.86), (sg * PX, 0, (ZT + 0.86) / 2), "timber", taper=(0.84, 0.86), bev=0.045, rot=(0, sg * -1.5, 0), cells=3)
    s.beam((sg * PX, -0.74, 1.88), (sg * PX, 0.74, 1.88), 0.17, depth=0.18, cells=2)
    for d in (-1, 1):
        s.detail(s.els[-1], hull_bm(box_points((0.11, 0.50, 0.12))), "timber", at=(sg * PX, d * 0.30, 1.66), rot=(d * 43, 0, 0), grain="y")
s.beam((-1.16, 0, ZT + 0.05), (1.16, 0, ZT + 0.05), 0.20, cells=3)
# ---- roof
K, YE, ZR, TH = 0.88, 0.86, ZT + 0.16, 0.24
s.tile = 1.5
for sg in (-1, 1):
    for el in s.roof(-1.22, 1.22, (sg * YE, ZR - YE * K), (0, ZR), "shingle", 2, 1, TH, cells=4, hp=0.8):
        el["pieces"][0].shade = 1.05
top = ZR + TH / math.cos(math.atan(K))
for a, b in ((-1.28, 0.02), (0.01, 1.28)):
    s.hull([Vector((x, y, top + z)) for x in (a, b) for y, z in ((-0.23, -0.17), (-0.10, 0.08), (0.10, 0.08), (0.23, -0.17))], "shingle", uv="kit", bev=0.035, cells=2, tint="#ffd8c0")
for sg in (-1, 1):  # painted gable boards with a star
    x = sg * 1.02
    g = s.hull([Vector((x + o, y, z)) for o in (-0.05, 0.05) for y, z in ((-0.62, ZR - 0.62 * K + 0.03), (0.62, ZR - 0.62 * K + 0.03), (0, ZR - 0.02))], "boards", grain="z",
               tint="#4fa39a", bev=0.015, cells=2)
    m = Matrix.Translation((x + sg * 0.06, 0, ZR - 0.36)) @ Matrix.Rotation(rad(90), 4, "Y")
    for a in (0, 45):
        s.detail(g, hull_bm(box_points((0.15, 0.15, 0.035))), "boards", m=m @ Matrix.Rotation(rad(a), 4, "Z"), tint=OCHRE)
# ---- crank, drum, rope, bucket
ZA = 1.52
axle = s.hull([Vector((x, 0.06 * math.cos(t * math.tau / 6), ZA + 0.06 * math.sin(t * math.tau / 6))) for x in (-0.98, 1.02) for t in range(6)], "timber", bev=0, cells=2, hp=0.8)
to_x = Matrix.Translation((0, 0, ZA)) @ Matrix.Rotation(rad(90), 4, "Y")
s.detail(axle, lathe_bm([(0.15, -0.48), (0.15, 0.48)], 8), "timber", m=to_x, grain="z", tint="#f0d8b8")
coil = [(0.15, -0.24)] + [(r, -0.20 + k * 0.10 + d) for k in range(4) for r, d in ((0.205, 0.0), (0.168, 0.05))] + [(0.15, 0.20)]
s.detail(axle, lathe_bm(coil, 6, cap=False), "cloth", m=to_x, tint="#d8b880", smooth=True)
bx, by = 0.05, -0.19
s.detail(axle, tube_bm([(bx, by, ZA), (bx, by, 1.33)], 0.03, 5), "cloth", tint="#d8b880")
s.detail(axle, tube_bm([(bx - 0.17, by, 1.10), (bx, by, 1.35), (bx + 0.17, by, 1.10)], 0.02, 4), "iron")
s.detail(axle, lathe_bm([(0.0, 0.84), (0.135, 0.84), (0.175, 1.14), (0.145, 1.14), (0.125, 0.98), (0.0, 0.98)], 8, cap=False), "timber", at=(bx, by, 0), grain="z", tint="#ffe2b8")
for r, z in ((0.148, 0.90), (0.170, 1.07)):
    s.detail(axle, lathe_bm([(r + 0.010, z - 0.025), (r + 0.018, z + 0.025)], 8, cap=False), "iron", at=(bx, by, 0))
s.detail(axle, tube_bm([(1.0, 0, ZA), (1.09, 0, ZA), (1.09, 0.20, ZA - 0.24), (1.30, 0.20, ZA - 0.24)], 0.032, 5), "iron")
s.detail(axle, tube_bm([(1.13, 0.20, ZA - 0.24), (1.31, 0.20, ZA - 0.24)], 0.05, 6), "timber", tint="#ffe2b8")
# a second bucket on the rim
b = s.hull([Vector((r * math.cos(i / 8 * math.tau), r * math.sin(i / 8 * math.tau), z)) for r, z in ((0.14, 0.0), (0.18, 0.30)) for i in range(8)], "timber", grain="z",
           at=(-0.42, -0.64, 0.95), rot=(0, 0, 20), bev=0.0, cells=3, hp=0.4, tint="#ffe2b8")
s.detail(b, lathe_bm([(0.145, 0.302), (0.0, 0.306)], 8, cap=False), "paint", at=(-0.42, -0.64, 0.95), rot=(0, 0, 20), tint="#1f5056")
s.detail(b, lathe_bm([(0.163, 0.07), (0.172, 0.125)], 8, cap=False), "iron", at=(-0.42, -0.64, 0.95), rot=(0, 0, 20))
# ---- moss and flowers at the foot
for i, (a, k) in enumerate(((200, 1.0), (222, 0.8), (318, 1.1), (338, 0.75), (20, 0.9), (150, 1.0))):
    el = ring[int(a // 45) % 8]
    x, y = 0.99 * math.sin(rad(a)), -0.99 * math.cos(rad(a))
    s.detail(el, blob_bm(0.17 * k, 1, squash=(1, 1, 0.8), noise=0.18, seed=i), "leaf", at=(x, y, 0.08))
    s.detail(el, blob_bm(0.055, 1, seed=i), "paint", at=(x * 1.07, y * 1.07, 0.20), tint=("#ffd24a", "#f06a9a", CREAM)[i % 3])
s.deform = lambda p: Vector((p.x + 0.04 * max(0, p.z - 0.95), p.y - 0.015 * max(0, p.z - 0.95), p.z - 0.05 * (1 - min(1, abs(p.x))) * max(0, p.z - 1.9)))
s.export(label="Village well")
