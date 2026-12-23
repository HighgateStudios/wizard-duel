"""Reference wizard: the water mage. Broad drooping hat, long white beard, wave-crook staff."""
import math

import wizardkit as wk
from mathutils import Euler, Vector
from wdkit import Model, blob_bm, box_points, hull_bm, lathe_bm, tube_bm

m = Model(seed=21)
c = dict(robe="#2f63d6", mantle="#1f3f9e", under="#1c2c66", stole="#bfe6f2", trim="#f0e2a8", leather="#7a4a2c", skin=wk.SKIN,
         glow="#48d6ff", hair="#f3f1ea")
wk.skeleton(m)
wk.robe(m, c)
wk.legs(m, c)
wk.arms(m, c)

# head: big nose, heavy brows, twinkling eyes
H = "head"
m.add(H, blob_bm(0.150, 2, (0.92, 0.95, 1.08)), "paint", c["skin"], at=(0, 0, 1.63), smooth=True)
m.add(H, blob_bm(0.046, 1, (0.9, 1.35, 1.0)), "paint", "#e89a78", at=(0, -0.165, 1.605), smooth=True)
for s in (-1, 1):
    m.add(H, blob_bm(0.026, 1), "paint", "#ffffff", at=(s * 0.055, -0.128, 1.655))
    m.add(H, blob_bm(0.015, 1), "paint", "#17324a", at=(s * 0.053, -0.150, 1.653))
    m.box(H, (0.088, 0.04, 0.034), (s * 0.06, -0.150, 1.698), "paint", c["hair"], rot=(0, s * 14, s * -10), bev=0.01)
    m.add(H, blob_bm(0.04, 1, (0.5, 1, 1.2)), "paint", c["skin"], at=(s * 0.142, 0.0, 1.62))
    m.add(H, tube_bm([(s * 0.12, -0.09, 1.70), (s * 0.15, -0.06, 1.58), (s * 0.13, -0.07, 1.46)], [0.03, 0.05, 0.03], 5), "paint", c["hair"])
    m.add(H, tube_bm([(0, -0.165, 1.57), (s * 0.07, -0.175, 1.555), (s * 0.135, -0.13, 1.50), (s * 0.16, -0.12, 1.43)], [0.028, 0.036, 0.026, 0.008], 5),
          "paint", c["hair"])  # mustache
# hair at the back, and a crown so no sky shows under the brim
m.add(H, blob_bm(0.150, 1, (1, 1, 0.8)), "paint", c["hair"], at=(0, 0.015, 1.735))
m.add(H, lathe_bm([(0.15, 1.72), (0.165, 1.60), (0.17, 1.46), (0.09, 1.36)], 9, squash=(1, 0.8)), "paint", c["hair"], at=(0, 0.045, 0), smooth=False)
# beard in two swinging parts, with chunky locks
def lock(part, pts, r):
    m.add(part, tube_bm(pts, r, 5), "paint", c["hair"], shade=m.r.uniform(0.88, 1.06))


m.add("beard1", hull_bm([Vector(p) for p in ((-0.13, -0.08, 1.58), (0.13, -0.08, 1.58), (-0.13, -0.17, 1.51), (0.13, -0.17, 1.51), (-0.12, -0.27, 1.42),
      (0.12, -0.27, 1.42), (-0.10, -0.24, 1.33), (0.10, -0.24, 1.33), (0, -0.335, 1.37), (0, -0.335, 1.31))]), "paint", c["hair"], bev=0.015)
for i, x in enumerate((-0.105, -0.038, 0.04, 0.105)):
    lock("beard1", [(x, -0.175, 1.51), (x * 1.05, -0.298, 1.41), (x * 0.9, -0.318, 1.29)], [0.024, 0.036, 0.014])
m.add("beard2", hull_bm([Vector(p) for p in ((-0.10, -0.24, 1.37), (0.10, -0.24, 1.37), (-0.095, -0.325, 1.33), (0.095, -0.325, 1.33), (-0.06, -0.335, 1.15),
      (0.06, -0.335, 1.15), (0, -0.375, 1.20), (0.01, -0.345, 0.98))]), "paint", c["hair"], bev=0.012, shade=0.96)
for x in (-0.05, 0.055):
    lock("beard2", [(x, -0.33, 1.32), (x * 1.0, -0.366, 1.19), (x * 0.4, -0.345, 1.02)], [0.024, 0.030, 0.008])

# hat: wide drooping brim, crooked cone that folds back
S = 14
brim = lathe_bm([(0.13, 0.03), (0.24, 0.015), (0.37, -0.045), (0.375, -0.065), (0.24, -0.015), (0.13, -0.01)], S, cap=False)
for v in brim.verts:  # wavy brim
    a, r = math.atan2(v.co.y, v.co.x), math.hypot(v.co.x, v.co.y)
    v.co.z += 0.05 * max(0, r - 0.2) / 0.17 * math.sin(a * 2 + 0.7)
m.add("hat1", brim, "robe", c["robe"], at=(0, 0, 1.775), rot=(-5, 0, 0), uv="cyl", smooth=True)
m.add("hat1", lathe_bm([(0.165, 1.775), (0.155, 1.86), (0.125, 2.01)], S, cap=False), "robe", c["robe"], uv="cyl", smooth=True)
wk.ring(m, "hat1", 0.160, 1.785, 0.065, 0.018, c["trim"], S, flare=0.008)
m.add("hat1", blob_bm(0.042, 1, (1, 0.6, 1)), "glow", c["glow"], at=(0, -0.185, 1.825))
m.add("hat2", lathe_bm([(0.0, -0.03), (0.128, -0.01), (0.10, 0.12), (0.078, 0.23)], 10), "robe", c["robe"], at=(0, 0.03, 1.99), rot=(-16, 6, 0), uv="cyl", smooth=True)
m.add("hat3", lathe_bm([(0.0, -0.03), (0.080, -0.01), (0.055, 0.11), (0.026, 0.24), (0.0, 0.27)], 8), "robe", c["mantle"], at=(-0.015, 0.09, 2.20), rot=(-58, 12, 0), uv="cyl", smooth=True)
tassel = Vector((-0.015, 0.09, 2.20)) + Euler([math.radians(a) for a in (-58, 12, 0)]).to_matrix() @ Vector((0, 0, 0.262))
m.add("hat3", blob_bm(0.036, 1), "paint", c["trim"], at=tuple(tassel))

# staff: the shaft curls into a breaking wave around an orb
w = wk.shaft(m, c, tint="#b9d2dc", head=0.10)
tip = wk.STAFF_LEN - wk.GRIP - 0.10
pts, rad = [], []
for i in range(15):
    t = i / 14
    a = math.radians(-100 + 330 * t)
    r = 0.155 * (1 - 0.30 * t)
    pts.append((math.cos(a) * r + 0.01, 0, tip + math.sin(a) * r))
    rad.append(0.040 * (1 - 0.72 * t) + 0.007)
m.add("staff", tube_bm(pts, rad, 7), "timber", "#b9d2dc", m=w, grain="z")
for i in (3, 6, 9):
    x, _, z = pts[i]
    d = Vector((x, 0, z - tip)).normalized()
    m.add("staff", tube_bm([(x, 0, z), (x + d.x * 0.05, 0.0, z + d.z * 0.05), (x + d.x * 0.075 + 0.02, 0, z + d.z * 0.075 + 0.02)], [0.02, 0.013, 0.002], 5), "timber", "#d8ecf2", m=w)
m.add("staff_tip", blob_bm(0.074, 2), "glow", c["glow"], m=w @ __import__("mathutils").Matrix.Translation((0, 0, tip)), smooth=True)
m.export(label="Water wizard")
