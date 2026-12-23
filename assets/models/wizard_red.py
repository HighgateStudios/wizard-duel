"""The fire mage: the water mage's rival. Flame-pointed crimson and charcoal robe, three-tongued hat that kinks forward,
forked black beard with ember tips, clawed brazier staff."""
import math

import wizardkit as wk
from fpkit import brazier, face_to, sweep_bm
from mathutils import Matrix, Vector
from wdkit import Model, blob_bm, bmesh, box_points, hull_bm, lathe_bm, tube_bm

m = Model(seed=22)
c = dict(robe="#c8321e", dark="#4a2a2c", under="#3a1416", stole="#3a2628", trim="#ffc24a", leather="#4a302a", skin="#dc9c70", glow="#ff8a2a", flame="#ffc24a",
         hair="#2c2224", ember="#ff6a1e")
wk.skeleton(m)
wk.legs(m, dict(c, leather="#7a4a30"))


def rag(prof, segs, teeth, squash=(1, 1), out=0.15, cap=False):
    """Lathe whose rings can be cut into points. prof = [(radius, z, tooth length), ...]."""
    bm = lathe_bm([(r, z) for r, z, _ in prof], segs, cap=False, squash=squash)
    bm.verts.ensure_lookup_table()
    for j, (r, _, amp) in enumerate(prof):
        for i in range(segs):
            v, k = bm.verts[j * segs + i], amp * teeth[i % len(teeth)]
            v.co.z -= k
            v.co.x *= 1 + k * out / r
            v.co.y *= 1 + k * out / r
    return bm


def band(part, r, z, h, t, segs, squash=(1, 1), color=None, **kw):
    """Trim band with one ridge, cheaper than wizardkit.ring."""
    m.add(part, lathe_bm([(r - 0.010, z), (r + t, z + h * 0.35), (r - 0.002, z + h)], segs, cap=False, squash=squash), "paint", color or c["trim"], uv="cyl", **kw)


def rag_trim(part, r, z, amp, h, t, segs, teeth, squash=(1, 1), flare=0.0, **kw):
    m.add(part, rag([(r - 0.010, z, amp), (r + t, z + 0.006, amp), (r - 0.004 - flare, z + h, amp)], segs, teeth, squash), "paint", c["trim"], uv="cyl", **kw)


def lid(part, r, z, depth, segs, squash=(1, 1), at=(0, 0, 0)):
    """Dark inside of an open hem, seen from below."""
    bm = lathe_bm([(r, z), (0, z + depth)], segs, cap=False, squash=squash)
    m.add(part, face_to(bm, lambda p: (0, 0, -1)), "robe", c["under"], at=at, uv="cyl", shade=0.5)


def tongue(part, path, w, h, color, side=(0, 1, 0), mat="robe", segs=5, **kw):
    """A pointed flame shape swept along a path."""
    m.add(part, sweep_bm(path, w, h, side, segs, 1.0), mat, color, **kw)


def flame_badge(part, at, s, rot=(0, 0, 0)):
    """Three-tongued gold flame, sewn on."""
    for x, h, w in ((0, 0.10, 0.024), (-0.030, 0.064, 0.017), (0.030, 0.070, 0.017)):
        m.add(part, sweep_bm([(x * 0.55, 0, -0.012), (x * 1.05, 0, 0.016), (x * 1.25 + 0.006, 0, 0.016 + (h - 0.016) * 0.5), (x * 1.1 - 0.004, 0, h)], [w * 0.6, w, w * 0.62, 0], [0.012, 0.014, 0.012, 0], (1, 0, 0), 4, 1.0),
              "paint", c["trim"], at=at, rot=rot, scale=(s, s, s))


# ---------------------------------------------------------------- robe: three tiers cut into flame points
S, sq = 16, (1, 0.86)
TEETH = [1.0, 0.0, 0.62, 0.08, 0.88, 0.0, 0.70, 0.05, 1.0, 0.0, 0.66, 0.0, 0.92, 0.1, 0.60, 0.0, 0.84, 0.05]
tiers = [("skirt1", [(0.19, 1.03), (0.245, 0.92), (0.310, 0.635)], c["robe"], 0.10), ("skirt2", [(0.21, 0.76), (0.275, 0.56), (0.385, 0.355)], c["robe"], 0.10),
         ("skirt3", [(0.26, 0.47), (0.325, 0.275), (0.470, 0.115)], c["dark"], 0.095)]
for i, (part, prof, col, amp) in enumerate(tiers):
    teeth = TEETH[i * 5:] + TEETH[:i * 5]
    a, b = prof[0], prof[-1]
    m.add(part, rag([(*prof[0], 0), (*prof[1], 0), (*b, amp)], S, teeth, sq), "robe", col, uv="cyl", smooth=True, shade_fn=lambda p, lo=b[1], hi=a[1]: 0.80 + 0.28 * max(0, p.z - lo) / (hi - lo))
    lid(part, b[0] * 0.965, b[1] + 0.012, 0.10, S, sq)
    back = face_to(rag([(b[0] * 0.955, b[1] + 0.02, 0), (b[0] - 0.012, b[1] - 0.007, amp)], S, teeth, sq), lambda p: (-p.x, -p.y, 0))  # inside of the points
    m.add(part, back, "robe", c["under"], uv="cyl", shade=0.6)
    rag_trim(part, b[0], b[1] - 0.006, amp, 0.042, 0.016, S, teeth, sq, flare=0.010)
    pts = [Vector((x * w, -(r * sq[1]) - o, z)) for (r, z), w in ((a, 0.078), (prof[1], 0.095), ((b[0] * 0.985, b[1] + 0.045), 0.112)) for x in (-1, 1) for o in (0.0, 0.032)] + [Vector((0, -b[0] * sq[1] - o, b[1] - 0.09)) for o in (0.018, 0.044)]
    m.add(part, hull_bm(pts), "paint", c["stole"])
    if i:
        flame_badge(part, (0, -(b[0] * sq[1]) - 0.030, b[1] + 0.055), 1.15, (-14, 0, 0))

# ---------------------------------------------------------------- chest, belt
C = "chest"
m.add(C, lathe_bm([(0.205, 0.98), (0.225, 1.10), (0.268, 1.28), (0.25, 1.41), (0.13, 1.53), (0.09, 1.56)], 14, cap=False, squash=(1, 0.82)), "robe", c["robe"], uv="cyl", smooth=True)
m.add(C, hull_bm([Vector((x * w, y, z)) for w, y, z in ((0.075, -0.18, 1.0), (0.115, -0.243, 1.27), (0.07, -0.20, 1.44)) for x in (-1, 1)] + [Vector((0, -0.05, 1.2))]), "paint", c["stole"])
flame_badge(C, (0, -0.232, 1.165), 1.35, (8, 0, 0))
wk.ring(m, C, 0.216, 0.975, 0.115, 0.032, c["leather"], 14, sq)
for z in (0.972, 1.074):
    band(C, 0.246, z, 0.024, 0.012, 14, sq)
m.add(C, lathe_bm([(0.0, 0.034), (0.050, 0.030), (0.078, 0.012), (0.078, -0.03), (0, -0.03)], 8), "paint", c["trim"], at=(0, -0.222, 1.032), rot=(90, 0, 22.5))
m.add(C, blob_bm(0.036, 1, (1, 0.7, 1)), "glow", c["glow"], at=(0, -0.254, 1.032))
m.box(C, (0.12, 0.09, 0.14), (0.20, -0.125, 0.94), "paint", c["leather"], rot=(0, 0, 40), taper=(0.85, 0.9), bev=0.022)
m.box(C, (0.13, 0.10, 0.05), (0.201, -0.127, 0.99), "paint", "#6e4634", rot=(0, 0, 40), taper=(0.75, 0.75), bev=0)
for x, y, h in ((-0.170, -0.150, 0.0),):  # bottled fire
    m.add(C, lathe_bm([(0.0, 0.855), (0.036, 0.87), (0.040, 0.925), (0.016, 0.955), (0.016, 0.985), (0, 0.985)], 7), "glow", c["glow"], at=(x, y, h))
    m.add(C, lathe_bm([(0.0, 0.975), (0.022, 0.975), (0.022, 1.00), (0, 1.00)], 6), "paint", c["leather"], at=(x, y, h))

# ---------------------------------------------------------------- mantle, flame pauldrons, high collar
MT = [0.55, 0.0, 0.9, 0.0, 0.6, 0.0, 1.0, 0.0, 0.6, 0.0, 0.8, 0.0, 0.55, 0.0, 1.0, 0.0, 0.9, 0.0]
flat = lambda bm: [setattr(v.co, "y", v.co.y * (0.76 if v.co.y < 0 else 1)) for v in bm.verts] and bm  # shallow in front, so the beard hangs over it
m.add(C, flat(rag([(0.12, 1.57, 0), (0.23, 1.525, 0), (0.345, 1.45, 0), (0.395, 1.345, 0.10)], S, MT, (1, 0.80))), "robe", c["dark"], uv="cyl", smooth=True)
under = flat(lathe_bm([(0.380, 1.355), (0, 1.43)], S, cap=False, squash=(1, 0.8)))
m.add(C, face_to(under, lambda p: (0, 0, -1)), "robe", c["under"], uv="cyl", shade=0.5)
m.add(C, flat(rag([(0.385, 1.34, 0.10), (0.409, 1.346, 0.10), (0.379, 1.376, 0.10)], S, MT, (1, 0.80))), "paint", c["trim"], uv="cyl")
for s in (-1, 1):
    for y, k, dz in ((-0.115, 0.80, -0.015), (0.005, 1.12, 0.0), (0.125, 0.86, -0.01)):  # tongues licking up off the shoulder
        path = [Vector((s * 0.20, y * 0.75, 1.49 + dz)), Vector((s * 0.315, y, 1.500 + dz)), Vector((s * (0.315 + 0.105 * k), y * 1.25, 1.530 + 0.035 * k + dz)), Vector((s * (0.315 + 0.135 * k), y * 1.35 + 0.012, 1.540 + 0.165 * k + dz))]
        tongue(C, path, [0.045, 0.066 * k, 0.046 * k, 0], [0.020, 0.040 * k, 0.030 * k, 0], c["robe"], smooth=False)
        tongue(C, [path[2].lerp(path[3], 0.42), path[2].lerp(path[3], 0.62), path[3] + Vector((s * 0.004, 0, 0.022))], [0.036 * k, 0.030 * k, 0], [0.025 * k, 0.021 * k, 0], c["trim"], mat="paint")
    m.add(C, blob_bm(0.040, 1, (1, 0.7, 1)), "paint", c["trim"], at=(s * 0.170, -0.160, 1.470))
    m.add(C, blob_bm(0.024, 1, (1, 0.7, 1)), "glow", c["glow"], at=(s * 0.170, -0.182, 1.472))


def collar(n=13, span=212):
    """Standing collar, open at the front, its rim cut into flames. Two skins and a gold edge."""
    peak = [0.25, 0.62, 0.30, 0.85, 0.42, 1.0, 0.50, 1.0, 0.42, 0.85, 0.30, 0.62, 0.25]
    lo, mid, hi = [], [], []
    for i in range(n):
        a = math.radians(90 - span / 2 + span * i / (n - 1))
        d = Vector((math.cos(a), math.sin(a) * 0.92, 0))
        lo.append(d * 0.135 + Vector((0, 0.01, 1.505)))
        mid.append(d * 0.205 + Vector((0, 0.012, 1.60)))
        hi.append(d * (0.225 + 0.052 * peak[i]) + Vector((0, 0.018, 1.625 + 0.135 * peak[i])))
    for flip, col, sh in ((1, c["dark"], 1.0), (0, c["robe"], 0.85)):
        bm = bmesh.new()
        rows = [[bm.verts.new(p - (Vector((p.x, p.y, 0)).normalized() * 0.012 if not flip else Vector())) for p in r] for r in (lo, mid, hi)]
        for a, b in zip(rows, rows[1:]):
            for i in range(n - 1):
                f = [a[i], a[i + 1], b[i + 1], b[i]]
                bm.faces.new(f if flip else f[::-1])
        m.add(C, face_to(bm, lambda p, k=1 if flip else -1: (p.x * k, p.y * k, 0)), "robe", col, uv="cyl", shade=sh)
    m.add(C, tube_bm([mid[0] * 0.5 + lo[0] * 0.5, mid[0], *hi, mid[-1], mid[-1] * 0.5 + lo[-1] * 0.5], 0.0125, 4), "paint", c["trim"])


collar()

# ---------------------------------------------------------------- head: gaunt, hooked nose, fierce brows, ember eyes
H = "head"
m.add(H, blob_bm(0.146, 2, (0.90, 0.95, 1.08)), "paint", c["skin"], at=(0, 0, 1.635), smooth=True)
m.add(H, hull_bm([Vector(p) for p in ((-0.10, -0.09, 1.59), (0.10, -0.09, 1.59), (-0.045, -0.150, 1.53), (0.045, -0.150, 1.53), (-0.04, -0.13, 1.485), (0.04, -0.13, 1.485), (0, -0.02, 1.50), (-0.06, -0.148, 1.60), (0.06, -0.148, 1.60))]),
      "paint", c["skin"], bev=0.012)
m.add(H, sweep_bm([(0, -0.118, 1.700), (0, -0.158, 1.668), (0, -0.200, 1.632), (0, -0.206, 1.604), (0, -0.178, 1.584)], [0.017, 0.022, 0.029, 0.030, 0.016], [0.012, 0.018, 0.024, 0.022, 0.010], (1, 0, 0), 7, 0.9), "paint", "#d08058")
for s in (-1, 1):
    m.add(H, blob_bm(0.030, 1, (1.05, 0.8, 0.85)), "paint", "#fff2d8", at=(s * 0.057, -0.126, 1.660))
    m.add(H, blob_bm(0.0155, 1), "glow", "#ff9a2a", at=(s * 0.053, -0.149, 1.659))
    m.add(H, blob_bm(0.0075, 1), "paint", "#1a0c0a", at=(s * 0.052, -0.1625, 1.659))
    m.add(H, sweep_bm([(s * 0.014, -0.158, 1.676), (s * 0.060, -0.166, 1.704), (s * 0.112, -0.140, 1.735), (s * 0.158, -0.105, 1.778)], [0.016, 0.022, 0.017, 0], [0.018, 0.022, 0.016, 0], (0, 0.3, 1), 6, 0.9), "paint", c["hair"])
    m.add(H, blob_bm(0.04, 1, (0.5, 0.9, 1.35)), "paint", c["skin"], at=(s * 0.136, 0.005, 1.635), rot=(0, s * 12, 0))
    m.add(H, hull_bm([Vector((s * x, y, z)) for x, y, z in ((0.118, -0.075, 1.72), (0.142, -0.03, 1.72), (0.110, -0.10, 1.60), (0.142, -0.05, 1.58), (0.085, -0.115, 1.525), (0.105, -0.05, 1.52), (0.095, -0.128, 1.56))]), "paint", c["hair"])
    m.add(H, sweep_bm([(s * 0.004, -0.182, 1.572), (s * 0.052, -0.190, 1.560), (s * 0.108, -0.168, 1.568), (s * 0.155, -0.142, 1.612), (s * 0.168, -0.135, 1.655)], [0.017, 0.023, 0.017, 0.010, 0], [0.017, 0.022, 0.016, 0.010, 0],
                      (0, 0.2, 1), 6, 0.9), "paint", c["hair"])  # swept-up mustache
    m.add(H, blob_bm(0.013, 1), "paint", c["ember"], at=(s * 0.167, -0.136, 1.648))
m.add(H, lathe_bm([(0.142, 1.75), (0.160, 1.64), (0.150, 1.52), (0.08, 1.44)], 9, squash=(1, 0.8)), "paint", c["hair"], at=(0, 0.045, 0))
m.add(H, blob_bm(0.143, 1, (1, 1, 0.75)), "paint", c["hair"], at=(0, 0.015, 1.742))
# forked beard: chin tuft, then two swinging prongs with gold beads and ember tips
m.add("beard1", hull_bm([Vector(p) for p in ((-0.078, -0.10, 1.545), (0.078, -0.10, 1.545), (-0.066, -0.185, 1.535), (0.066, -0.185, 1.535), (-0.086, -0.235, 1.45), (0.086, -0.235, 1.45), (-0.060, -0.20, 1.37), (0.060, -0.20, 1.37),
      (0, -0.280, 1.46), (0, -0.275, 1.375))]), "paint", c["hair"])
for s in (-1, 1):
    m.add("beard1", sweep_bm([(s * 0.030, -0.182, 1.530), (s * 0.044, -0.254, 1.450), (s * 0.054, -0.288, 1.365), (s * 0.058, -0.300, 1.310)], [0.022, 0.040, 0.036, 0.027], [0.018, 0.032, 0.032, 0.025], (1, 0, 0), 6, 0.9), "paint",
          c["hair"], shade=1.15)
    m.add("beard2", sweep_bm([(s * 0.055, -0.294, 1.345), (s * 0.070, -0.312, 1.285), (s * 0.090, -0.330, 1.225), (s * 0.084, -0.346, 1.175)], [0.030, 0.038, 0.028, 0.018], [0.028, 0.034, 0.026, 0.017], (1, 0, 0), 6, 0.9), "paint", c["hair"])
    m.add("beard2", sweep_bm([(s * 0.088, -0.337, 1.203), (s * 0.082, -0.350, 1.160), (s * 0.058, -0.370, 1.098)], [0.023, 0.022, 0], [0.021, 0.020, 0], (1, 0, 0), 6, 0.9), "paint", c["ember"])
    m.add("beard2", lathe_bm([(0.026, -0.016), (0.046, -0.010), (0.046, 0.010), (0.026, 0.016)], 7, cap=False), "paint", c["trim"], at=(s * 0.058, -0.299, 1.325), rot=(12, s * 6, 0))

# ---------------------------------------------------------------- hat: ragged pointed brim, two side licks, a peak that kinks forward
B = 16
brim = lathe_bm([(0.15, 0.036), (0.215, 0.034), (0.305, 0.014), (0.215, 0.000), (0.13, -0.006)], B, cap=False)
for v in brim.verts:
    a, r = math.atan2(v.co.y, v.co.x), math.hypot(v.co.x, v.co.y)
    i, t = round(a / math.tau * B) % B, max(0, r - 0.215) / 0.09
    k = 1 + t * (0.17 if i % 2 == 0 else -0.13) + t * 0.10 * abs(math.sin(a)) ** 3
    v.co.x, v.co.y = v.co.x * k, v.co.y * k
    v.co.z += t * (0.075 * math.cos(a) ** 2 + (0.018 if i % 2 == 0 else 0) - 0.035 * max(0, math.sin(a)) + 0.012 * max(0, -math.sin(a)))
m.add("hat1", brim, "robe", c["dark"], at=(0, 0.008, 1.780), rot=(-7, 0, 0), uv="cyl", smooth=True)
m.add("hat1", lathe_bm([(0.164, 1.780), (0.158, 1.87), (0.136, 2.02)], 14, cap=False), "robe", c["robe"], uv="cyl", smooth=True)
band("hat1", 0.161, 1.795, 0.060, 0.020, 14)
m.add("hat1", hull_bm(box_points((0.085, 0.04, 0.085), (1, 1))), "paint", c["trim"], at=(0, -0.176, 1.836), rot=(0, 45, 0))
m.add("hat1", blob_bm(0.030, 1, (1, 0.7, 1)), "glow", c["glow"], at=(0, -0.200, 1.836))
for s in (-1, 1):
    k = 1.0 if s < 0 else 0.84
    pts = [Vector((s * 0.095, 0.01, 1.885)), Vector((s * 0.172, 0.012, 1.925)), Vector((s * 0.222, 0.02, 1.995)), Vector((s * 0.214, 0.03, 1.995 + 0.085 * k)), Vector((s * 0.250, 0.045, 1.995 + 0.185 * k))]
    tongue("hat1", pts, [0.066, 0.064, 0.050, 0.033, 0], [0.050, 0.046, 0.036, 0.024, 0], c["robe"], smooth=True)
    tongue("hat1", [pts[3].lerp(pts[4], 0.25), pts[3].lerp(pts[4], 0.5), pts[4] + Vector((s * 0.008, 0, 0.022))], [0.031, 0.027, 0], [0.024, 0.020, 0], c["trim"], mat="paint")
m.add("hat2", lathe_bm([(0.0, -0.03), (0.139, -0.01), (0.116, 0.11), (0.098, 0.225), (0.0, 0.27)], 12), "robe", c["robe"], at=(0, 0.03, 1.995), rot=(-17, -7, 0), uv="cyl", smooth=True)
band("hat2", 0.106, 0.165, 0.032, 0.013, 12, at=(0, 0.03, 1.995), rot=(-17, -7, 0))
p = [Vector((-0.030, 0.095, 2.195)), Vector((-0.034, 0.075, 2.275)), Vector((-0.010, 0.000, 2.345)), Vector((0.050, -0.090, 2.375)), Vector((0.115, -0.155, 2.440)), Vector((0.135, -0.180, 2.540))]
m.add("hat3", sweep_bm(p, [0.092, 0.092, 0.074, 0.054, 0.034, 0], [0.092, 0.092, 0.074, 0.054, 0.034, 0], (1, 0.4, 0), 9, 1.0), "robe", c["robe"], smooth=True)
m.add("hat3", sweep_bm([p[4].lerp(p[5], -0.05), p[4].lerp(p[5], 0.35), p[5] + Vector((0.004, -0.004, 0.030))], [0.039, 0.032, 0], [0.039, 0.032, 0], (1, 0.4, 0), 7, 1.0), "glow", c["glow"])

# ---------------------------------------------------------------- arms: ragged sleeves
AT = [1.0, 0.0, 0.6, 0.05, 0.85, 0.0, 0.7, 0.0, 0.9, 0.05, 0.6, 0.0]
for side, s in (("L", 1), ("R", -1)):
    x = s * 0.27
    m.add(f"arm_{side}", lathe_bm([(0.0, 0.06), (0.085, 0.03), (0.112, -0.04), (0.094, -0.18), (0.102, -0.31)], 9), "robe", c["robe"], at=(s * 0.255, 0, 1.42), rot=(0, s * -3, 0), uv="cyl", smooth=True)
    band(f"arm_{side}", 0.099, -0.226, 0.034, 0.014, 9, at=(s * 0.255, 0, 1.42), rot=(0, s * -3, 0))
    F, fsq = f"fore_{side}", (0.85, 1.12)
    m.add(F, rag([(0.03, 0.05, 0), (0.092, 0.02, 0), (0.098, -0.08, 0), (0.165, -0.235, 0.085)], 12, AT, fsq), "robe", c["robe"], at=(x, 0, 1.14), uv="cyl", smooth=True)
    lid(F, 0.155, -0.225, 0.08, 12, fsq, at=(x, 0, 1.14))
    inner = rag([(0.156, -0.215, 0), (0.153, -0.241, 0.085)], 12, AT, fsq)
    m.add(F, face_to(inner, lambda p: (-p.x, -p.y, 0)), "robe", c["under"], at=(x, 0, 1.14), uv="cyl", shade=0.6)
    rag_trim(F, 0.165, -0.240, 0.085, 0.034, 0.013, 12, AT, fsq, flare=0.012, at=(x, 0, 1.14))
    m.add(F, tube_bm([(x, 0, 1.0), (x, 0, 0.84)], [0.045, 0.038], 6), "paint", c["skin"])
    m.add(F, lathe_bm([(0.038, 0.865), (0.056, 0.872), (0.060, 0.95)], 8, cap=False), "paint", c["leather"], at=(x, 0, 0))
    wk.hand(m, side, c, grip=side == "R")

# ---------------------------------------------------------------- staff
w, G = wk.staff_space(), wk.GRIP
pts = [(0.014 * math.sin(i * 2.1), 0.014 * math.cos(i * 1.7), -G + 1.63 * i / 8) for i in range(9)]
m.add("staff", tube_bm(pts, [0.034 + 0.010 * (i % 2) * (0.4 if 3 <= i <= 5 else 1) + 0.006 * (i > 6) for i in range(9)], 7), "timber", "#8a6a60", m=w, grain="z")
for z in (-G + 0.03, 0.30, 0.43):
    band("staff", 0.040, z, 0.05, 0.013, 8, m=w)
m.add("staff", lathe_bm([(0.0, -G - 0.09), (0.036, -G - 0.01), (0.03, -G + 0.05)], 7, cap=False), "iron", m=w)
for i in range(4):  # leather grip wrap
    m.add("staff", lathe_bm([(0.032, -0.095 + i * 0.045), (0.048, -0.075 + i * 0.045), (0.034, -0.048 + i * 0.045)], 8, cap=False), "paint", c["leather"], m=w)
brazier(m, "staff", "staff_tip", w @ Matrix.Translation((0, 0, wk.STAFF_LEN - G - 0.10)), c, 1.0)
m.export(label="Fire wizard")
