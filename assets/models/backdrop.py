"""The country around the village, seen through haze: woods, farms and fields, a windmill, and a castle on the hill to the north.
One part, no collision. Everything sits on the hills of ground.py and stays outside 48 m. Coordinates here: x east, y north (game z = -y)."""
import math
import random

import bmesh
from mathutils import Matrix, Vector, noise

import wdkit
from wdkit import Model, box_points, hull_bm, lathe_bm, tube_bm, xform
from yardkit import rough_ball

R = random.Random(77)
INNER = 48.5  # nothing may stand closer than this (measured along x or y)

# ---------------------------------------------------------------- terrain: keep in step with ground.py
HALF = 36.0
_f = [i for i in range(-42, 43)]
_c = [44, 47, 51, 56, 62, 70, 80, 95, 115, 145]
AXIS = [-c for c in reversed(_c)] + _f + _c


def sm(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def fbm(x, y, f):
    return noise.fractal(Vector((x * f, y * f, 3.7)), 0.8, 2.0, 4)


def raw_height(x, z):
    r = max(abs(x), abs(z)) * 0.72 + math.hypot(x, z) * 0.28
    return sm(HALF + 3, HALF + 42, r) * (9 + 7 * fbm(x, z, 0.018) + 5 * sm(70, 150, r)) - 0.012


_cache = {}


def _node(i, j):
    if (i, j) not in _cache:
        _cache[(i, j)] = raw_height(AXIS[i], AXIS[j])
    return _cache[(i, j)]


def ground(x, y):
    """Height of the terrain MESH (its cells are up to 30 m wide out here, so the formula alone would leave things floating)."""
    x, z = max(-144.9, min(144.9, x)), max(-144.9, min(144.9, -y))
    i = next(k for k in range(len(AXIS) - 1) if AXIS[k + 1] >= x)
    j = next(k for k in range(len(AXIS) - 1) if AXIS[k + 1] >= z)
    u, v = (x - AXIS[i]) / (AXIS[i + 1] - AXIS[i]), (AXIS[j + 1] - z) / (AXIS[j + 1] - AXIS[j])
    h0, h1, h2, h3 = _node(i, j + 1), _node(i + 1, j + 1), _node(i + 1, j), _node(i, j)
    return h0 + u * (h1 - h0) + v * (h2 - h1) if u >= v else h0 + v * (h3 - h0) + u * (h2 - h3)


def low(x, y, r):
    """Lowest ground under a footprint, so its downhill side does not float."""
    return min(ground(x + r * math.cos(a), y + r * math.sin(a)) for a in [k * math.tau / 8 for k in range(8)])


# ---------------------------------------------------------------- output helpers
m = Model(seed=4)
m.part("backdrop")
SHADE = {}  # brightness per vertex position; smooth across faces, so vertices stay shared and the file small
key = lambda p: (round(p.x, 2), round(p.y, 2), round(p.z, 2))


def add(bm, mat, tint="#ffffff", mt=None, fn=None, **kw):
    """fn(point before placing) -> brightness."""
    mt = mt or Matrix.Identity(4)
    if fn:
        for v in bm.verts:
            SHADE[key(mt @ v.co)] = fn(v.co)
    return m.add("backdrop", bm, mat, tint, m=mt, **kw)


def leafy(bm, mt, tint, fn, scale=0.30):
    """Foliage: smooth, with one seamless slanted projection for the texture."""
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    ox, oy = R.random(), R.random()
    for f in bm.faces:
        for lp in f.loops:
            p = lp.vert.co
            lp[uv].uv = ((p.x + p.y * 0.45) * scale / 2 + ox, (p.z + p.y * 0.62) * scale / 2 + oy)
    add(bm, "leaf", tint, mt, fn, uv="keep", smooth=True)


def quad(pts, mat, tint, mt=None, **kw):
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in pts])
    add(bm, mat, tint, mt, **kw)


GREENS = ["#ffffff", "#ffffc0", "#fff0a0", "#e6ffc8", "#fff8b0"]
taken = []  # (x, y, radius) kept clear of trees


def free(x, y, r):
    return max(abs(x), abs(y)) > INNER + r and max(abs(x), abs(y)) < 141 and all((x - a) ** 2 + (y - b) ** 2 > (r + c) ** 2 for a, b, c in taken)


# ---------------------------------------------------------------- trees
def broadleaf(x, y, h, lod):
    z = low(x, y, 0.8) - 0.3
    mt = Matrix.Translation((x, y, z)) @ xform(rot=(R.uniform(-3, 3), R.uniform(-3, 3), R.uniform(0, 360)))
    tint = R.choice(GREENS)
    w = h * R.uniform(0.32, 0.42)
    fn = lambda p: 0.52 + 0.62 * max(0.0, min(1.0, (p.z / h - 0.22) / 0.75))
    add(lathe_bm([(h * 0.058, 0), (h * 0.035, h * 0.42)], 4, cap=False), "timber", "#b09a8c", mt, uv="local")
    a = R.uniform(0, 6.28)
    blobs = [((0.03, 0, 0.68), 0.92), ((math.cos(a) * 0.17, math.sin(a) * 0.17, 0.42), 0.74)]
    if lod < 2:
        blobs = [((0.05, 0, 0.76), 0.76), ((math.cos(a) * 0.16, math.sin(a) * 0.16, 0.48), 0.76), ((-math.cos(a) * 0.17, -math.sin(a) * 0.15, 0.53), 0.74)]
        if lod == 0:
            blobs += [((math.cos(a + 1.6) * 0.20, math.sin(a + 1.6) * 0.19, 0.42), 0.62), ((math.cos(a - 1.4) * 0.17, math.sin(a - 1.4) * 0.17, 0.60), 0.62)]
    for (bx, by, bz), k in blobs:
        q = w * k
        leafy(rough_ball(R, (q, q, q * 0.82), 1, 0.14, at=(bx * h, by * h, bz * h), flat=0.2), mt, tint, fn)


def conifer(x, y, h, lod):
    z = low(x, y, 0.6) - 0.3
    mt = Matrix.Translation((x, y, z)) @ xform(rot=(R.uniform(-2, 2), R.uniform(-2, 2), R.uniform(0, 360)))
    tint = R.choice(("#c4e0c8", "#d4eac0", "#b8d8c4"))
    w = h * R.uniform(0.17, 0.22)
    add(lathe_bm([(h * 0.03, 0), (h * 0.025, h * 0.25)], 4, cap=False), "timber", "#a08c80", mt, uv="local")
    tiers = [(0.14, 0.62, 1.0), (0.42, 1.0, 0.70)] if lod == 2 else [(0.13, 0.50, 1.0), (0.34, 0.74, 0.80), (0.58, 1.0, 0.56)]
    n = 6 if lod else 8
    for z0, z1, k in tiers:
        bm = bmesh.new()
        tip = bm.verts.new((0, 0, z1 * h))
        ring = []
        for i in range(n):  # every other point droops outward: a ragged skirt
            q = w * k * (R.uniform(1.0, 1.18) if i % 2 else R.uniform(0.70, 0.86))
            ring.append(bm.verts.new((math.cos(i / n * math.tau) * q, math.sin(i / n * math.tau) * q, (z0 + (0.0 if i % 2 else 0.05)) * h)))
        for i in range(n):
            bm.faces.new((ring[i], ring[(i + 1) % n], tip))
        hub = bm.verts.new((0, 0, (z0 + 0.06) * h))
        for i in range(n):
            bm.faces.new((ring[(i + 1) % n], ring[i], hub))
        leafy(bm, mt, tint, lambda p: 0.62 + 0.5 * min(1.0, math.hypot(p.x, p.y) / (w * k)))


def hedge(pts, width=1.6, height=1.7):
    """Bumpy hedgerow draped along a line."""
    path = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, round(math.dist(a, b) / 5.8))
        path += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
    path.append(pts[-1])
    bm, rows, fnz = bmesh.new(), [], {}
    for i, (x, y) in enumerate(path):
        p, q = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        t = Vector((q[0] - p[0], q[1] - p[1])).normalized()
        h, w = height * R.uniform(0.75, 1.35), width * R.uniform(0.8, 1.2) / 2
        row = []
        for o, zz in ((-w, -0.6), (-w * 0.85, h * 0.7), (0, h), (w * 0.85, h * 0.7), (w, -0.6)):
            px, py = x - t.y * o, y + t.x * o
            v = bm.verts.new((px, py, ground(px, py) + zz))
            fnz[key(v.co)] = 0.62 if zz < 0 else 0.85 if zz < h else 1.1
            row.append(v)
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(4):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    for row in (rows[0], rows[-1]):
        bm.faces.new(row)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    leafy(bm, Matrix.Identity(4), R.choice(GREENS), lambda p: fnz[key(p)], 0.4)


def canopy(a0, a1, q, height=8.0, width=13.0, tint="#e6ffc8"):
    """A solid belt of treetops along an arc around the village: the dense woods on the far crests."""
    n = max(3, round(math.radians(a1 - a0) * q / 4.6))
    bm, rows, fnz = bmesh.new(), [], {}
    for i in range(n + 1):
        a = math.radians(a0 + (a1 - a0) * i / n)
        end = i in (0, n)
        h = height * (0.35 if end else R.uniform(0.72, 1.28))
        d = q + R.uniform(-1.5, 1.5)
        row = []
        for o, k in ((-0.5, -0.12), (-0.46, 0.55), (-0.16, 0.95), (0.2, 0.88), (0.5, -0.12)):
            rr = min(d + o * width * (0.5 if end else 1) + R.uniform(-0.9, 0.9), 143)
            x, y = math.cos(a) * rr, math.sin(a) * rr
            v = bm.verts.new((x, y, ground(x, y) + h * k * (1 if k < 0 else R.uniform(0.86, 1.14))))
            fnz[key(v.co)] = 0.50 if k < 0 else 0.76 if k < 0.6 else 1.06
            row.append(v)
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for k in range(4):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    leafy(bm, Matrix.Identity(4), tint, lambda p: fnz[key(p)], 0.22)


def field(cx, cy, w, d, yaw, mat, tint, h=0.55, edge=True):
    """A crop: a slab draped over the slope, with a hedge around it."""
    c, s = math.cos(yaw), math.sin(yaw)
    at = lambda u, v: (cx + u * w / 2 * c - v * d / 2 * s, cy + u * w / 2 * s + v * d / 2 * c)
    n = 5
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    g = [[None] * (n + 1) for _ in range(n + 1)]
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = at(i / n * 2 - 1, j / n * 2 - 1)
            rim = i in (0, n) or j in (0, n)
            g[j][i] = bm.verts.new((x, y, ground(x, y) + (-0.5 if rim else h)))
    # pull the second ring out so the slab has steep sides
    for j in range(1, n):
        for i in range(1, n):
            u, v = (-0.96 if i == 1 else 0.96 if i == n - 1 else i / n * 2 - 1), (-0.96 if j == 1 else 0.96 if j == n - 1 else j / n * 2 - 1)
            x, y = at(u, v)
            g[j][i].co = (x, y, ground(x, y) + h + R.uniform(-0.05, 0.05))
    for j in range(n):
        for i in range(n):
            f = bm.faces.new((g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]))
            for lp in f.loops:
                p = lp.vert.co
                lp[uv].uv = (((p.x - cx) * c + (p.y - cy) * s) * 0.14, ((p.y - cy) * c - (p.x - cx) * s) * 0.14)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(f.normal.z for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    add(bm, mat, tint, uv="keep", smooth=True)
    if edge:
        k = 1.10
        c4 = [at(-k, -k), at(k, -k), at(k, k), at(-k, k)]
        for a, b in list(zip(c4, c4[1:] + c4[:1]))[:edge if isinstance(edge, int) and edge > 1 else 4]:
            hedge([a, b], 1.5, 1.5)
    taken.append((cx, cy, max(w, d) * 0.62))


# ---------------------------------------------------------------- buildings
def gable(w, d, h, rise, mt, wall="plaster", walltint="#ffffff", roof="thatch", rooftint="#ffffff", over=0.7, uvs=0.5):
    """House body with a ridge along local X."""
    add(hull_bm([Vector((x, y, z)) for x in (-w / 2, w / 2) for y, z in ((-d / 2, -2.5), (d / 2, -2.5), (d / 2, h), (-d / 2, h), (0, h + rise))]), wall, walltint, mt, uv="local", uv_scale=uvs)
    for sg in (-1, 1):
        sl = rise / (d / 2)
        e = d / 2 + over
        pts = [Vector((x, sg * y, z)) for x in (-w / 2 - over, w / 2 + over) for y, z in ((e, h - over * sl), (e, h - over * sl + 0.55), (0, h + rise + 0.6), (0, h + rise - 0.05))]
        add(hull_bm(pts), roof, rooftint, mt, uv="local", uv_scale=0.7)


def farm(x, y, yaw, big=1.0, barn=True, tint="#ffffff"):
    mt = Matrix.Translation((x, y, low(x, y, 4) + 0.3)) @ xform(rot=(0, 0, yaw))
    w, d, h = 9.5 * big, 5.6 * big, 3.0 * big
    gable(w, d, h, 3.0 * big, mt, walltint=tint)
    seen = [sg for sg in (-1, 1) if (mt.to_3x3() @ Vector((0, sg, 0))).dot(Vector((-x, -y, 0)).normalized()) > -0.3]  # sides the village can see
    for u in (-0.5, -0.17, 0.17, 0.5):  # timber frame
        for sg in seen:
            add(hull_bm(box_points((0.35, 0.2, h + 1))), "timber", "#e0ccbc", mt @ xform((u * w * 0.97, sg * d / 2, h / 2 - 0.5)), uv="local")
    for sg in seen:
        add(hull_bm(box_points((w, 0.2, 0.35))), "timber", "#e0ccbc", mt @ xform((0, sg * d / 2, h * 0.52)), uv="local")
        for u in (-0.33, 0.33):
            add(hull_bm(box_points((1.0, 0.24, 1.0))), "paint", "#3a3430", mt @ xform((u * w * 0.97, sg * d / 2, h * 0.76)), uv="local")
    add(hull_bm(box_points((1.4, 0.26, 2.2))), "paint", "#4a7f78", mt @ xform((0, -d / 2, 1.0)), uv="local")
    add(hull_bm(box_points((1.3, 1.3, 5.5 * big), (0.8, 0.8))), "stone", "#ffffff", mt @ xform((w * 0.36, 0, h + 2.4 * big)), uv="local", uv_scale=0.6)
    if barn:
        a = math.radians(yaw)
        bx, by = x + 11 * math.cos(a) - 5 * math.sin(a), y + 11 * math.sin(a) + 5 * math.cos(a)
        mb = Matrix.Translation((bx, by, low(bx, by, 3.4) + 0.2)) @ xform(rot=(0, 0, yaw + 82))
        gable(7.5 * big, 5.0 * big, 2.6 * big, 2.8 * big, mb, wall="planks", rooftint="#f0dcc0")
        add(hull_bm(box_points((2.2, 0.2, 2.4))), "paint", "#2c2622", mb @ xform((0, 2.52 * big, 1.2)), uv="local")
        taken.append((bx, by, 6))
    taken.append((x, y, 8.5))


def windmill(x, y, yaw):
    mt = Matrix.Translation((x, y, low(x, y, 4) - 0.2)) @ xform(rot=(0, 0, yaw))
    add(lathe_bm([(4.3, -2), (4.0, 1.2), (3.75, 1.4)], 10, cap=False), "stone", "#ffffff", mt, uv="cyl", uv_scale=0.5)
    add(lathe_bm([(3.6, 1.3), (2.35, 9.6)], 10, cap=False), "plaster", "#fff8ea", mt, uv="cyl", uv_scale=0.4)
    add(lathe_bm([(3.75, 5.0), (4.0, 5.0), (3.9, 5.35), (3.0, 5.35)], 10, cap=False), "timber", "#ffffff", mt, uv="local")
    add(lathe_bm([(2.95, 9.3), (2.9, 9.9), (2.1, 11.6), (0, 13.0)], 10), "thatch", "#ffffff", mt, uv="cyl", uv_scale=0.6)
    add(hull_bm(box_points((1.5, 0.3, 2.5))), "paint", "#4a7f78", mt @ xform((0, -3.65, 2.3)), uv="local")
    for zz, a in ((7.2, -25), (4.0, 38), (4.0, -50)):
        q = 3.6 - (zz - 1.3) * 0.15
        add(hull_bm(box_points((0.9, 0.5, 1.2))), "paint", "#3a3430", mt @ xform((math.sin(math.radians(a)) * q, -math.cos(math.radians(a)) * q, zz), (0, 0, a)), uv="local")
    hub = mt @ xform((0, -3.3, 10.4), (-6, 14, 0))
    add(tube_bm([(0, 1.6, 0), (0, -0.7, 0)], 0.42, 6), "timber", "#ffffff", hub, uv="local")
    for k in range(4):
        arm = hub @ xform((0, -0.35, 0), (0, 90 * k, 0))
        add(hull_bm(box_points((0.34, 0.3, 8.6), (0.6, 0.7))), "timber", "#ffffff", arm @ xform((0, 0, 4.2)), uv="local", grain="z")
        add(hull_bm(box_points((1.9, 0.10, 6.0))), "cloth", "#f6e8cc", arm @ xform((0.85, -0.12, 5.0), (0, 0, 9)), uv="local", uv_scale=0.4)
        for zz in (2.4, 3.9, 5.4, 6.9):
            add(hull_bm(box_points((2.1, 0.2, 0.2))), "timber", "#e0ccbc", arm @ xform((0.8, -0.2, zz), (0, 0, 9)), uv="local")
    taken.append((x, y, 9))


# ---------------------------------------------------------------- the castle
STONE, ROOF, ROOF2 = "#fff2da", "#8a688f", "#96705f"


def castle(cx, cy, yaw):
    top = ground(cx, cy) + 7.0
    C = Matrix.Translation((cx, cy, top)) @ xform(rot=(0, 0, yaw))
    kw = dict(uv="local", uv_scale=0.34)
    dim = lambda z0, z1: lambda p: 0.80 + 0.32 * max(0.0, min(1.0, (p.z - z0) / (z1 - z0)))

    # the crag it stands on: grass above, bare rock breaking through
    for prof, mat, tint, n in (([(50, -17), (40, -7), (33, -1.2), (29, 0)], "grass", "#f0f4d0", 18),):
        bm = lathe_bm([(q, z) for q, z in prof], n, squash=(1.12, 0.86))
        for v in bm.verts:
            if v.co.z < -0.5:
                k = 1 + R.uniform(-0.07, 0.07)
                v.co.x *= k
                v.co.y *= k
                v.co.z += R.uniform(-1.2, 1.2)
        add(bm, mat, tint, C, lambda p: 0.86 + 0.012 * max(-12, p.z), uv="local", uv_scale=0.25, smooth=True)
    for i in range(11):  # crag: leaning pillars of rock in groups of three
        a = -math.pi / 2 + (i - 5) * 0.36 + R.uniform(-0.12, 0.12)
        if i == 5:
            continue  # the road up to the gate
        q, sz = R.uniform(33, 37), R.uniform(3.2, 4.6)
        for k in range(3):
            w = sz * (1, 0.72, 0.6)[k] * R.uniform(0.85, 1.15)
            h = sz * (2.5, 1.8, 1.3)[k] * R.uniform(0.85, 1.15)
            b = a + (0, 0.13, -0.12)[k] + R.uniform(-0.02, 0.02)
            pts = [p + Vector((0, 0, R.uniform(-0.18, 0.18) * h if p.z > 0 else 0)) for p in box_points((w * 1.5, w, h), (0.66, 0.5), R, w * 0.16)]
            add(hull_bm(pts), "paint", R.choice(("#97928e", "#8a8684", "#a59c90")), C @ xform((math.cos(b) * (q + k) * 1.12, math.sin(b) * (q + k) * 0.86, -(3.0 + (q + k - 33) * 0.95) + h * 0.12), (R.uniform(-8, 8), R.uniform(-8, 8), math.degrees(b) + 90 + R.uniform(-18, 18))),
                lambda p: 0.80 + 0.35 * p.z / h, uv="local", uv_scale=0.35)

    def merlons(points, z, size=(1.25, 0.9, 1.3)):
        for x, y, a in points:
            bm = hull_bm(box_points(size))
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z < -0.9], context="FACES")
            add(bm, "stone", STONE, C @ xform((x, y, z + size[2] / 2 - 0.1), (0, 0, a)), **kw)

    def slit(x, y, z, a, w=0.7, h=2.0):
        quad([(-w / 2, -0.18, -h / 2), (w / 2, -0.18, -h / 2), (w / 2, -0.18, h / 2), (-w / 2, -0.18, h / 2)], "paint", "#2e2a30", C @ xform((x, y, z), (0, 0, a)), uv="local")

    def tower(x, y, r, h, roof=None, rh=0.0, seg=10, z0=-6, flag=False, slits=3, tint=ROOF):
        add(lathe_bm([(r * 1.16, z0), (r * 1.02, 1.5), (r * 0.94, h - 2.6), (r * 1.20, h - 1.7), (r * 1.20, h)], seg), "stone", STONE, C @ xform((x, y, 0)), dim(0, h), uv="cyl", uv_scale=0.34)
        if roof:
            add(lathe_bm([(r * 1.38, h - 0.25), (r * 0.72, h + rh * 0.42), (0, h + rh)], seg), "paint", tint, C @ xform((x, y, 0)), dim(h - 4, h + rh * 0.8), uv="cyl", uv_scale=0.4)
        else:
            n = max(6, round(r * 1.7))
            merlons([(x + math.cos(k / n * math.tau) * r * 1.08, y + math.sin(k / n * math.tau) * r * 1.08, math.degrees(k / n * math.tau) + 90) for k in range(n)], h)
        for k in range(slits):
            a = -90 + (-34, 28, -4)[k % 3]
            q = r * 0.96
            slit(x + math.cos(math.radians(a)) * q, y + math.sin(math.radians(a)) * q, h * (0.42, 0.62, 0.80)[k % 3], a + 90)
        if flag:
            t = h + rh
            add(tube_bm([(x, y, t - 1), (x, y, t + 4.5)], 0.16, 4), "timber", "#ffffff", C, uv="local")
            sg = 1 if x < 0 else -1
            for mirror in (0, 1):
                p = [(x, y, t + 4.3), (x, y, t + 2.3), (x + 4.4, y - 0.8, t + 3.0)]
                quad(p[::-1] if mirror else p, "cloth", "#d9a441", C, uv="local")

    def curtain(a, b, h=8.5, th=2.2):
        A, B = Vector(a), Vector(b)
        d = B - A
        ang = math.degrees(math.atan2(d.y, d.x))
        mid = (A + B) / 2
        add(hull_bm(box_points((d.length, th, h + 7))), "stone", STONE, C @ xform((mid.x, mid.y, (h - 7) / 2), (0, 0, ang)), lambda p: 0.95 + p.z * 0.015, **kw)
        n = max(2, round(d.length / 2.5))
        o = Vector((d.y, -d.x)).normalized() * th * 0.38
        if o.y < 0.4:  # nobody sees the battlements on the far side
            merlons([(A.x + d.x * (k + 0.5) / n + o.x, A.y + d.y * (k + 0.5) / n + o.y, ang) for k in range(n)], h)

    ring = [(-6, -20.5), (6, -20.5), (21, -15), (28, -1), (19, 14), (-2, 18), (-21, 13), (-28, -3), (-20, -16)]
    for i, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
        if i:
            curtain(a, b)
    # gatehouse
    add(hull_bm(box_points((12, 6, 20))), "stone", STONE, C @ xform((0, -20, 3)), lambda p: 0.95 + p.z * 0.01, **kw)
    merlons([(-3.6 + k * 2.4, -22.7, 0) for k in range(4)], 13)
    add(hull_bm([Vector((x, y, z)) for y in (-23.15, -22) for x, z in ((-2.3, -2), (2.3, -2), (2.3, 4.2), (1.2, 5.9), (-1.2, 5.9), (-2.3, 4.2))]), "paint", "#2a2426", C, uv="local")
    for sg in (-1, 1):
        tower(sg * 6.4, -21.5, 3.5, 16.5, True, 8.5, flag=sg > 0)
    # curtain towers: different heights, some roofed and some open
    for x, y, r, h, rh in ((21, -15, 4.1, 14, 0), (28, -1, 4.3, 17.5, 10), (19, 14, 4.0, 15, 0), (-2, 18, 4.0, 16, 9), (-21, 13, 4.0, 18, 10), (-28, -3, 4.6, 15, 0), (-20, -16, 4.1, 17, 10)):
        tower(x, y, r, h, rh > 0, rh)
    # keep: a tall block with corner turrets and a steep roof
    kx, ky, kh = 5.0, 4.0, 25.0
    add(hull_bm(box_points((16, 13, kh + 4), (0.94, 0.94))), "stone", STONE, C @ xform((kx, ky, (kh - 4) / 2)), lambda p: 0.95 + p.z * 0.011, **kw)
    add(hull_bm(box_points((16.6, 13.6, 1.6))), "stone", STONE, C @ xform((kx, ky, kh - 0.4)), None, **kw)
    merlons([(kx - 6 + k * 2.4, ky - 6.5, 0) for k in range(6)] + [(kx + sg * 8.0, ky - 4 + k * 2.6, 90) for k in range(4) for sg in (-1, 1)], kh + 0.4)
    add(hull_bm([Vector((x, y, kh)) for x in (-6.6, 6.6) for y in (-5.2, 5.2)] + [Vector((x, 0, kh + 9)) for x in (-3.4, 3.4)]), "paint", ROOF, C @ xform((kx, ky, 0)), dim(kh - 4, kh + 8), uv="local", uv_scale=0.4)
    for sx, sy, h in ((-1, -1, 30), (1, -1, 33), (1, 1, 29), (-1, 1, 30)):
        tower(kx + sx * 7.6, ky + sy * 6.0, 2.3, h, True, 7.5, seg=8, z0=0, slits=2, flag=(sx, sy) == (1, -1))
    for k in range(3):
        for zz in (11, 17.5):
            slit(kx - 4 + k * 4, ky - 6.42, zz, 0, 1.1, 2.6)
    # the tall slender tower and the great hall
    tower(-11.5, 4.5, 3.6, 37, True, 14, seg=12, z0=-2, flag=True)
    add(lathe_bm([(3.5, 25.0), (4.7, 26.4), (4.7, 27.8), (3.4, 27.8)], 12, cap=False), "stone", STONE, C @ xform((-11.5, 4.5, 0)), uv="cyl", uv_scale=0.34)
    tower(-16.8, 7.5, 2.2, 21, True, 8, seg=8, z0=0, slits=2)
    hall = C @ xform((-9.5, -7.5, 0), (0, 0, 14))
    gable(15, 8, 10, 6.5, hall, "stone", STONE, "paint", ROOF2, 0.6, 0.34)
    for k in range(4):
        add(hull_bm(box_points((1.2, 0.4, 3.4))), "paint", "#2e2a30", hall @ xform((-5.2 + k * 3.4, -4.05, 6.6)), uv="local")
    taken.append((cx, cy, 40))
    # dark firs around the foot, thinner in front of the gate
    for i in range(26):
        a = R.uniform(-3.5, 0.36)
        q = R.uniform(37, 52)
        x, y = cx + math.cos(a) * q, cy + math.sin(a) * q * 0.8
        if abs(x) < 141 and INNER + 20 < y < 141 and not (abs(x - cx + 12) < 13 and y < cy):
            conifer(x, y, R.uniform(7, 11), 2)


castle(31, 113, 10)
windmill(66, 3, -78)
farm(-62, 54, 28, 1.0)
farm(-74, -14, 78, 1.0, tint="#fff0d8")
farm(8, -78, 176, 1.05)
farm(74, -58, 130, 1.0)
farm(-34, 88, 14, 0.95, barn=False)
farm(92, 44, -70, 1.0, tint="#ffeedd")

WHEAT, GREEN, PLOUGH = ("thatch", "#fff4c0"), ("leaf", "#ffffb0"), ("dirt", "#e0c8b0")
field(-84, 32, 26, 18, 0.5, *WHEAT)
field(-92, -36, 24, 20, 0.2, *GREEN, h=0.4)
field(-66, -40, 20, 16, 0.15, *WHEAT)
field(-26, -72, 24, 16, -0.1, *WHEAT)
field(36, -74, 22, 18, 0.2, *PLOUGH, h=0.25)
field(34, -100, 26, 18, 0.1, *GREEN, h=0.4)
field(62, -30, 15, 20, 0.1, *GREEN, h=0.4)
field(86, -26, 22, 18, 0.1, *WHEAT)
field(-60, 80, 22, 16, 0.4, *GREEN, h=0.4)
field(88, 22, 22, 14, 0.2, *PLOUGH, h=0.25)
# loose hedgerows that lead the eye over the hills
for line in ([(-52, 20), (-60, 12), (-72, 8), (-90, 6), (-104, 10)], [(-50, -56), (-48, -70), (-52, -88), (-50, -108)], [(16, -56), (18, -72), (16, -92), (20, -112)],
             [(52, 26), (62, 30), (76, 32)], [(-52, 34), (-50, 50), (-46, 64), (-48, 78)], [(56, -52), (52, -66), (54, -84)], [(-14, 56), (-20, 70), (-18, 84)]):
    hedge(line, 1.8, 1.9)


def wood(cx, cy, r, n, fir, h=(7, 11)):
    """A clump of trees. fir: share of conifers."""
    for _ in range(n):
        for _try in range(12):
            a, q = R.uniform(0, 6.28), r * math.sqrt(R.random())
            x, y = cx + math.cos(a) * q, cy + math.sin(a) * q * 0.8
            if free(x, y, 2.4):
                break
        else:
            continue
        taken.append((x, y, 0.4))
        d = math.hypot(x, y)
        (conifer if R.random() < fir else broadleaf)(x, y, R.uniform(*h) * (0.85 if d < 60 else 1), 0 if d < 62 else 1 if d < 90 else 2)


# woods frame the views: big ones on the far crests, small groups close to the village
for a0, a1, q, h in ((-176, -150, 126, 8), (-158, -128, 134, 9), (-132, -112, 122, 7), (-104, -74, 132, 9), (-80, -60, 121, 7.5), (-52, -26, 131, 9), (-30, -14, 122, 7), (-6, 18, 130, 8.5), (14, 34, 123, 7.5),
                     (30, 50, 133, 9), (92, 112, 131, 9), (108, 128, 124, 7.5), (124, 150, 133, 9), (146, 176, 124, 8)):
    canopy(a0, a1, q, h, tint=R.choice(("#e6ffc8", "#ffffc0", "#d4eac0")))
for a in range(-172, 180, 14):  # single trees break the edge of those belts
    t = math.radians(a + R.uniform(-5, 5))
    q = R.uniform(110, 122)
    wood(math.cos(t) * q, math.sin(t) * q, 9, 3, R.choice((0.2, 0.5, 0.9)), (8, 12))
for x, y, r, n, fir in ((-20, 62, 9, 6, 0.8), (-52, 100, 12, 7, 0.7), (-88, 78, 12, 7, 0.4), (-100, 0, 10, 5, 0.2), (-56, 2, 5, 3, 0.0), (-56, -26, 6, 4, 0.1), (-78, -72, 13, 9, 0.6), (-46, -92, 9, 5, 0.1),
                        (-6, -56, 6, 3, 0.0), (2, -98, 10, 5, 0.3), (52, -56, 7, 4, 0.0), (58, -96, 12, 7, 0.5), (100, -76, 13, 7, 0.7), (56, -10, 5, 3, 0.1), (84, 6, 7, 3, 0.0), (106, 2, 9, 5, 0.3),
                        (58, 44, 8, 5, 0.3), (72, 74, 13, 8, 0.8), (-6, 82, 9, 5, 0.9), (54, 62, 7, 4, 0.6)):
    wood(x, y, r, n, fir)

# ---------------------------------------------------------------- export with the painted shading, and soft normals on foliage
real_object = wdkit._object
wdkit.make_ao = lambda *a, **k: (lambda p, n: SHADE.get(key(p), 1.0))
wdkit._object = lambda *a, **k: real_object(*a, **{**k, "smooth_angle": 62})
m.export(label="Countryside")
