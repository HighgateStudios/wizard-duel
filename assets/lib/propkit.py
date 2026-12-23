"""Small-prop parts shared by the market: crates, battens, cloth stripes, produce, pots, lanterns.

Everything here works on a wdkit.Structure. Decoration is cheap on purpose (open backs, no hidden faces),
because the market props are seen up close and still have to fit a 2,600 triangle budget.
"""
import functools
import math
from contextlib import contextmanager

import bmesh
from mathutils import Matrix, Vector

import wdkit
from wdkit import Piece, box_points, hull_bm, lathe_bm, tube_bm, xform

CREAM, MOSS, PLUM, OCHRE, TEAL, BRICK, LAMP = "#f2e4c4", "#7a9a4a", "#7a5a8c", "#d9a441", "#4fa39a", "#b8503c", "#ffb648"


@contextmanager
def tile(k):
    """Texture scale for everything built inside: 2 = boards half as wide. Small props need finer planks."""
    old = wdkit.TILE
    wdkit.TILE = old / k
    try:
        yield
    finally:
        wdkit.TILE = old


def finish(s, label, smooth=72):
    """Export with a wider smoothing angle, so fruit, pots and sacks with few sides still shade round."""
    plain = wdkit._object
    wdkit._object = functools.partial(plain, smooth_angle=smooth)
    try:
        s.export(label=label)
    finally:
        wdkit._object = plain


def lit(el, k=1.25):
    """Brighten an element's own surface. Tints cannot go above white, and market wood is paler than house beams."""
    el["pieces"][0].shade = k
    return el


def post(s, x, y, z0, z1, w=0.2, k=1.25, anchor=True, dx=0.0, dy=0.0, taper=0.88, **kw):
    """Upright from z0 to z1 whose top is shifted by dx, dy."""
    kw.setdefault("cells", 3)
    kw.setdefault("bev", 0.035)
    h = z1 - z0
    pts = [p + Vector((dx, dy, 0)) * (1 if p.z > 0 else 0) for p in box_points((w, w, h), (taper, taper), s.r, 0.01)]
    return lit(s.hull(pts, "timber", at=(x, y, (z0 + z1) / 2), grain="z", anchor=anchor, **kw), k)


def attach(el, bm, mat, at=(0, 0, 0), rot=(0, 0, 0), m=None, shade_fn=None, **kw):
    """Structure.detail with a local shading function."""
    pc = Piece(bm, mat, **kw)
    pc.shade_fn = shade_fn
    el["pieces"].append(pc.place(m or xform(at, rot)))
    return pc


def outward(bm, inside=(0, 0, 0)):
    """Make every face look away from a point. For shapes with an open back."""
    bm.normal_update()
    flip = [f for f in bm.faces if f.normal.dot(f.calc_center_median() - Vector(inside)) < 0]
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.normal_update()
    return bm


def edge_layer(bm):
    return bm.faces.layers.int.get("edge") or bm.faces.layers.int.new("edge")


def batten(length, w, t, c=0.018, r=None):
    """Board nailed to a surface: along X, back at z=0 (left open), front at z=t with bright chamfers. 18 triangles."""
    bm = bmesh.new()
    lay = edge_layer(bm)
    j = (lambda a: r.uniform(-a, a)) if r else (lambda a: 0.0)
    prof = [(-w / 2, 0), (-w / 2, t - c), (-w / 2 + c, t), (w / 2 - c, t), (w / 2, t - c), (w / 2, 0)]
    ends = []
    for s in (-1, 1):
        k, d = 1 + j(0.06), j(0.008)
        ends.append([bm.verts.new((s * length / 2 + (c * 0.4 * -s if z == t else 0), y * k + d, z)) for y, z in prof])
    a, b = ends
    for i in range(5):
        f = bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
        f[lay] = 1 if i in (1, 3) else 0
    bm.faces.new(a)
    bm.faces.new(b)
    return outward(bm, (0, 0, -0.02))


def plate(outline, t, back=False, c=0.0):
    """Extruded flat outline in XY, front at z=t. c chamfers the front rim."""
    bm = bmesh.new()
    lay = edge_layer(bm)
    n = len(outline)
    cen = sum((Vector((*p, 0)) for p in outline), Vector()) / n
    lo = [bm.verts.new((*p, 0)) for p in outline]
    hi = [bm.verts.new((*p, t - c)) for p in outline] if t else lo
    top = hi
    if c:
        top = [bm.verts.new((*(Vector((*p, t)) + (cen - Vector((*p, 0))).normalized() * c * 1.3).xy, t)) for p in outline]
    for i in range(n):
        k = (i + 1) % n
        if t:
            bm.faces.new((lo[i], lo[k], hi[k], hi[i]))
        if c:
            bm.faces.new((hi[i], hi[k], top[k], top[i]))[lay] = 1
    bm.faces.new(top)
    if back:
        bm.faces.new(list(reversed(lo)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    big = max(bm.faces, key=lambda f: f.calc_center_median().z)
    if big.normal.z < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return bm


def face_m(size, side, off=0.0):
    """Matrix that maps a flat detail (X right, Y up, Z out) onto a side of a box centered on the origin."""
    x, y, z = [d / 2 + off for d in size]
    return {
        "front": Matrix.Translation((0, -y, 0)) @ Matrix.Rotation(math.radians(90), 4, "X"),
        "back": Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Translation((0, -y, 0)) @ Matrix.Rotation(math.radians(90), 4, "X"),
        "right": Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Translation((0, -x, 0)) @ Matrix.Rotation(math.radians(90), 4, "X"),
        "left": Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Translation((0, -x, 0)) @ Matrix.Rotation(math.radians(90), 4, "X"),
        "top": Matrix.Translation((0, 0, z)),
    }[side]


def crate(s, size, at, yaw=0.0, tint="#ffffff", frame="#f0d2b0", sides=("front", "right", "back", "left"), braces=1, top=True, cells=6, anchor=True,
          hp=1.0, w=0.13, t=0.045, tiles=1.7, tilt=(0, 0), nails=()):
    """Chunky framed crate standing on `at`. The hull is the outer box, so its lid is a clean standing surface."""
    X, Y, Z = size
    m = xform((at[0], at[1], at[2] + Z / 2), (tilt[0], tilt[1], yaw))
    core = (X - 2 * t, Y - 2 * t, Z)
    with tile(tiles):
        el = s.hull(box_points(core, rnd=s.r, wobble=0.006), "planks", m=m, bev=0.02, tint=tint, cells=cells, anchor=anchor, hp=hp, grain="x", size=core)
    r = s.r

    def strip(side, L, x, y, a, ww=w, tt=t, k=1.0):
        c = [min(1.0, v * k * r.uniform(0.9, 1.04)) for v in wdkit.lin(frame)]
        pc = attach(el, batten(L, ww, tt, r=r), "timber", m=m @ face_m(core, side, -0.004) @ Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, "Z"),
                    tint="#ffffff", uv_off=(r.random(), r.random()))
        pc.tint = tuple(c)
        pc.shade = 1.38 * k
    for i, side in enumerate(sides):
        W = core[0] if side in ("front", "back") else core[1]
        for sg in (-1, 1):  # rails between the corner posts, posts cover the corner
            strip(side, W - 2 * w + 0.03, 0, sg * (Z / 2 - w / 2 - 0.004), 0)
            strip(side, Z - 0.004, sg * (W / 2 + t - w / 2), 0, math.pi / 2, tt=t + 0.006)
        if braces:
            iw, ih = W - 2 * w + 0.05, Z - 2 * w + 0.03
            a = math.atan2(ih, iw) * (1 if (i + braces) % 2 else -1)
            strip(side, math.hypot(iw, ih) - w * 0.45, 0, 0, a, ww=w * 0.9, tt=t * 0.8, k=0.94)
    if top:
        for sg in (-1, 1):
            strip("top", core[0] + 2 * t, 0, sg * (core[1] / 2 + t - w / 2), 0, tt=0.022)
    for side in nails:
        W = core[0] if side in ("front", "back") else core[1]
        for sx in (-1, 1):
            for sy in (-1, 1):
                attach(el, dome(0.022, 5, 1), "iron", m=m @ face_m(core, side) @ Matrix.Translation((sx * (W / 2 + t - w / 2), sy * (Z / 2 - w / 2), t + 0.002)))
    el["m"], el["core"] = m, core
    el["pieces"][0].shade = 1.32
    return el


def rope_loop(el, m, x, y, z=0.0, axis="z", r=0.034, tint="#f0d8a0", slack=0.02):
    """Rope once around a box of outer half sizes x, y (in the plane across `axis`), at height z along it."""
    c = 0.05
    ring = [(-x + c, -y), (0, -y - slack), (x - c, -y), (x, -y + c), (x, y - c), (x - c, y), (-x + c, y), (-x, y - c), (-x, -y + c)]
    ring.append(ring[0])
    to = {"z": lambda a, b: (a, b, z), "y": lambda a, b: (a, z, b), "x": lambda a, b: (z, a, b)}[axis]
    attach(el, tube_bm([to(a, b) for a, b in ring], r, 5, cap=False), "cloth", m=m, tint=tint, smooth=True)


# ---------------------------------------------------------------- cloth

def flap(w, drops, fold=0.045, t=0.018, start=None):
    """Hanging cloth edge with folds: X across, Y down from 0, front +Z. drops: length per column.
    start (a length above the hem) makes only a trim band that follows the same folds."""
    n = len(drops) - 1
    bm = bmesh.new()
    xs = [-w / 2 + w * i / n for i in range(n + 1)]
    if start:
        g = lambda i, d: (1 - start / d) * (fold if i % 2 else 0.004)
        top = [bm.verts.new((x * 1.02, -d + start, t + g(i, d) + 0.007)) for i, (x, d) in enumerate(zip(xs, drops))]
        low = [bm.verts.new((x * 1.02, -d, t + (fold if i % 2 else 0.004) + 0.007)) for i, (x, d) in enumerate(zip(xs, drops))]
        for i in range(n):
            bm.faces.new((low[i], low[i + 1], top[i + 1], top[i]))
        bm.normal_update()
        return bm
    top = [bm.verts.new((x, 0, t)) for x in xs]
    low = [bm.verts.new((x * 1.02, -d, t + (fold if i % 2 else 0.004))) for i, (x, d) in enumerate(zip(xs, drops))]
    hem = [bm.verts.new((x, -d + 0.004, 0)) for x, d in zip(xs, drops)]
    for i in range(n):
        bm.faces.new((low[i], low[i + 1], top[i + 1], top[i]))
        bm.faces.new((hem[i], hem[i + 1], low[i + 1], low[i]))
    lay = edge_layer(bm)
    for i in (0, n):
        v = [bm.verts.new((xs[i], 0, 0)), hem[i], low[i], top[i]]
        bm.faces.new(v if i == 0 else v[::-1])
    bm.normal_update()
    for f in bm.faces:
        if len(f.verts) == 4 and f.calc_center_median().z > t * 0.9 and f.normal.x < 0:
            f[lay] = 1  # the folds that face the light are painted brighter
    return bm


def throw(s, el, m, size, flaps, tint, t=0.022):
    """Cloth thrown over a box: a sheet on top plus one flap per side. flaps: {side: (center, width, drops)}."""
    X, Y, Z = size
    top = plate([(-X / 2, -Y / 2), (X / 2, -Y / 2), (X / 2, Y / 2), (-X / 2, Y / 2)], t, c=0.012)
    attach(el, top, "cloth", m=m @ Matrix.Translation((0, 0, Z / 2)), tint=tint)
    for side, (u, w, drops) in flaps.items():
        k = m @ face_m(size, side) @ Matrix.Translation((u, Z / 2 + t * 0.9, 0))
        attach(el, flap(w, drops), "cloth", m=k, tint=tint)


def cloth_strip(s, a, b, u0, u1, axis="x", tint=CREAM, t=0.07, puff=0.03, bev=0.012, cells=4, **kw):
    """Convex slab of awning from edge a to edge b, both (v, z) of the top surface. It spans u0..u1 along `axis`
    and swells a little in the middle."""
    pts = []
    um = (u0 + u1) / 2
    for v, z in (a, b):
        for u, dz in ((u0, 0), (um, puff), (u1, 0)):
            pts.append((u, v, z + dz))
        for u in (u0, u1):
            pts.append((u, v, z - t))
    pts = [Vector(p) if axis == "x" else Vector((p[1], p[0], p[2])) for p in pts]
    kw.setdefault("vary", 0.05)
    kw.setdefault("hp", 2.2)  # a fireball tears the near stripes and only sets the far ones alight
    return s.hull(pts, "cloth", tint=tint, bev=bev, cells=cells, **kw)


def tongue(w, drop, n=5, t=0.04, square=0.35):
    """Hanging scallop: X across, Y down from 0, front +Z."""
    pts = [(-w / 2, 0.0), (-w / 2, -drop * square)]
    for i in range(1, n):
        a = math.pi * i / n
        pts.append((-w / 2 * math.cos(a), -drop * (square + (1 - square) * math.sin(a))))
    pts += [(w / 2, -drop * square), (w / 2, 0.0)]
    bm = plate(pts, t, back=True)
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y > 0.9], context="FACES_ONLY")
    return bm


def shade_down(lo, hi, k0=0.72, k1=1.1, axis=2):
    """Painted gradient along one local axis."""
    return lambda c: k0 + (k1 - k0) * max(0.0, min(1.0, (c[axis] - lo) / (hi - lo)))


# ---------------------------------------------------------------- goods

def dome(r, segs=6, rings=2, squash=1.0, dip=0.0):
    """Upper part of a ball. Cheap fruit, nails, loaves. rings=1 is a flat stud."""
    prof = [(r, 0.0), (r * 0.62, r * 0.62 * squash)] if rings == 1 else [(r * 0.97, -r * 0.2 * squash), (r * 0.74, r * 0.62 * squash)]
    prof.append((0.0, r * (0.92 if rings == 1 else 1.0) * squash - dip))
    return outward(lathe_bm(prof, segs, cap=False), (0, 0, -r * 0.3))


def apples(s, el, spots, m=None, r=0.075, tints=(BRICK, "#c4664a", "#a8b44e")):
    m = m or Matrix()
    for i, (x, y, z) in enumerate(spots):
        k = s.r.uniform(0.9, 1.12)
        attach(el, dome(r * k, 6, 2, 0.95, 0.015), "paint", m=m @ xform((x, y, z), (s.r.uniform(-14, 14), s.r.uniform(-14, 14), s.r.uniform(0, 60))),
               tint=tints[i % len(tints)], smooth=True, shade_fn=shade_down(-r * 0.4, r * 0.7, 0.68, 1.16))


def pumpkin(s, el, r, m, tint="#d98a3a", ribs=7, h=0.86):
    """Fat ribs with narrow dark grooves."""
    bm = bmesh.new()
    rings = []
    for k, z in ((0.60, 0.0), (1.0, 0.60 * h), (0.80, 1.30 * h), (0.22, 1.42 * h)):
        ring = []
        for i in range(ribs):
            for a, q in ((-0.39, 1.0), (0.39, 1.0)):
                t = (i + a) / ribs * math.tau
                ring.append(bm.verts.new((r * k * q * math.cos(t), r * k * q * math.sin(t), r * z)))
        rings.append(ring)
    n = ribs * 2
    for lo, hi in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    outward(bm, (0, 0, r * 0.7 * h))
    groove = lambda c: abs(((math.atan2(c.y, c.x) / math.tau * ribs + 0.5) % 1.0) - 0.5) > 0.39
    attach(el, bm, "paint", m=m, tint=tint, smooth=True, shade_fn=lambda c: (0.55 if groove(c) else 1.12) * (0.78 + 0.3 * min(1.0, c.z / r)))
    attach(el, tube_bm([(0, 0, r * 1.12), (0.02, 0.01, r * 1.4), (r * 0.32, 0.02, r * 1.58)], [r * 0.24, r * 0.13, r * 0.11], 4), "paint", m=m, tint="#7d8a3c")


def cabbage(s, el, r, m, tint="#c8e08a"):
    """Tight head in a ruff of open leaves."""
    n = 6
    bm = lathe_bm([(r * 0.75, -r * 0.5), (r * 1.42, r * 0.22)], n * 2, cap=False)
    for v in bm.verts:
        i = round(math.atan2(v.co.y, v.co.x) / math.tau * n * 2)
        if v.co.z > 0 and i % 2:
            v.co.z -= r * 0.24
            v.co.x *= 0.80
            v.co.y *= 0.80
    lay = edge_layer(bm)
    rim = sorted((v for v in bm.verts if v.co.z > -r * 0.3), key=lambda v: math.atan2(v.co.y, v.co.x))
    outward(bm, (0, 0, r * 0.6))
    core = [bm.verts.new((r * 0.72 * math.cos(i / 6 * math.tau), r * 0.72 * math.sin(i / 6 * math.tau), 0.0)) for i in range(6)]
    core.sort(key=lambda v: math.atan2(v.co.y, v.co.x))
    for i in range(6):  # upper side of the leaves, painted brighter
        a, b, c = rim[2 * i], rim[2 * i + 1], rim[(2 * i + 2) % 12]
        for tri in ((a, b, core[i]), (b, c, core[(i + 1) % 6]), (b, core[(i + 1) % 6], core[i])):
            f = bm.faces.new(tri)
            f[lay] = 1
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
    attach(el, bm, "paint", m=m, tint="#6f9a48", shade_fn=lambda c: 0.8 if c.z < -r * 0.1 else 1.05)
    attach(el, dome(r * 0.88, 7, 2, 1.0), "paint", m=m @ xform((0, 0, r * 0.12)), tint=tint, smooth=True)


def loaf_bm(L, w, h):
    pts = [Vector((x * L / 2 * k, y * w / 2 * k, z * h)) for z, k in ((0, 0.86), (0.45, 1.0), (1.0, 0.62)) for x in (-1, 1) for y in (-1, -0.45, 0.45, 1)
           if not (abs(y) == 1 and False)]
    pts = [Vector((p.x * (1 - 0.22 * abs(2 * p.y / w) ** 2), p.y, p.z)) for p in pts]
    return hull_bm(pts)


def fish(s, el, L, m, tint="#a9c0bb", back="#5f8580", belly=None):
    """Flat fish lying on its side: X is the nose, Z is up. 26 triangles."""
    bm = bmesh.new()
    rim = [(0.5, 0.0), (0.34, 0.13), (0.08, 0.18), (-0.2, 0.1), (-0.32, 0.035), (-0.32, -0.035), (-0.2, -0.1), (0.08, -0.17), (0.34, -0.12)]
    spine = [(0.3, 0.075), (0.05, 0.1), (-0.24, 0.045)]
    rv = [bm.verts.new((x * L, y * L, 0)) for x, y in rim]
    sv = [bm.verts.new((x * L, 0.01 * L, z * L)) for x, z in spine]
    near_ = lambda i: min(range(3), key=lambda k: abs(spine[k][0] - rim[i][0]))
    for i in range(len(rim)):
        j = (i + 1) % len(rim)
        a, b = near_(i), near_(j)
        bm.faces.new((rv[i], rv[j], sv[b]))
        if a != b:
            bm.faces.new((rv[i], sv[b], sv[a]))
    outward(bm, (0, 0, -L))
    attach(el, bm, "paint", m=m, tint=tint, shade_fn=lambda c: 0.5 if c.y > 0.045 * L else 1.25)
    tail = plate([(-0.28 * L, 0.0), (-0.52 * L, 0.17 * L), (-0.46 * L, 0.0), (-0.52 * L, -0.17 * L)], 0.03 * L + 0.008)
    attach(el, tail, "paint", m=m, tint=back)
    fin = plate([(0.14 * L, 0.16 * L), (-0.06 * L, 0.25 * L), (-0.12 * L, 0.13 * L)], 0.02 * L + 0.006)
    attach(el, fin, "paint", m=m, tint=back)
    attach(el, dome(0.03 * L, 5, 1), "paint", m=m @ xform((0.36 * L, 0.035 * L, 0.055 * L)), tint="#2c2a30")


def pot_points(prof, segs=10, squash=(1, 1)):
    return [Vector((r * squash[0] * math.cos(i / segs * math.tau), r * squash[1] * math.sin(i / segs * math.tau), z)) for r, z in prof for i in range(segs)]


def solid_lathe(s, prof, hull_prof, m, mat="paint", tint="#ffffff", segs=10, cells=4, hp=0.4, shade_fn=None, grain="z", squash=(1, 1), smooth=True, **kw):
    """Element whose visible mesh is a lathe (concave allowed) and whose collision is a simpler convex profile."""
    el = s.hull(pot_points(hull_prof, segs, squash), mat, m=m, tint=tint, bev=0, cells=cells, hp=hp, grain=grain, **kw)
    base = el["pieces"][0]
    pc = Piece(lathe_bm(prof, segs, cap=False, squash=squash), mat, grain=grain, smooth=smooth)
    pc.tint, pc.shade_fn = base.tint, shade_fn
    el["pieces"][0] = pc.place(m)
    return el


def handle(el, r, z0, z1, m, out=0.07, th=0.02, ang=0.0, mat="paint", tint="#ffffff", segs=4):
    c, s_ = math.cos(ang), math.sin(ang)
    path = [(r * c, r * s_, z1), ((r + out) * c, (r + out) * s_, z1 - (z1 - z0) * 0.15), ((r + out * 0.9) * c, (r + out * 0.9) * s_, z0 + (z1 - z0) * 0.3),
            (r * c, r * s_, z0)]
    attach(el, tube_bm(path, th, segs, cap=False), mat, m=m, tint=tint)


def mug(s, el, at, yaw=0.0, k=1.0, tint="#f0d0a0"):
    m = xform(at, (0, 0, yaw))
    attach(el, lathe_bm([(0.075 * k, 0), (0.068 * k, 0.17 * k), (0.052 * k, 0.17 * k), (0.052 * k, 0.13 * k), (0, 0.135 * k)], 8, cap=False), "timber", m=m, tint=tint, grain="z").shade = 1.5
    attach(el, dome(0.054 * k, 7, 1, 0.55), "paint", m=m @ xform((0, 0, 0.145 * k)), tint=CREAM)
    attach(el, lathe_bm([(0.078 * k, 0.045 * k), (0.078 * k, 0.075 * k)], 8, cap=False), "iron", m=m)
    handle(el, 0.068 * k, 0.03 * k, 0.14 * k, m, 0.055 * k, 0.014 * k, mat="timber", tint=tint, segs=4)


def lamp(el, at, w=0.24, h=0.32, yaw=0.0, cap=True, hang=0.0, bars=True):
    """Glowing lantern with an iron cage. `at` is the middle of the glass."""
    m = xform(at, (0, 0, yaw))
    attach(el, hull_bm(box_points((w * 0.8, w * 0.8, h), (0.82, 0.82))), "glow", m=m, tint="#ffa63a").shade = 1.15
    flame = [(0, -0.36), (0.17, -0.24), (0.21, -0.06), (0.11, 0.14), (0.02, 0.40), (-0.10, 0.12), (-0.21, -0.08), (-0.16, -0.25)]
    for i in range(4):  # a painted flame on every pane
        k = m @ Matrix.Rotation(i * math.pi / 2, 4, "Z") @ xform((0, -w * 0.365, 0), (90 - math.degrees(math.atan2(w * 0.072, h)), 0, 0))
        attach(el, plate([(x * w * 1.15, y * h) for x, y in flame], 0.004), "glow", m=k, tint="#ffdf98").shade = 1.15
    b = lambda sz, z, tp=(1, 1), bv=0.0: attach(el, _bev(hull_bm(box_points(sz, tp)), bv), "iron", m=m @ xform((0, 0, z)))
    b((w * 1.16, w * 1.16, h * 0.14), -h / 2 - h * 0.05, (0.92, 0.92), 0.012)
    if bars:
        for sx in (-1, 1):
            for sy in (-1, 1):
                q0, q1 = Vector((sx * w * 0.42, sy * w * 0.42, -h / 2)), Vector((sx * w * 0.35, sy * w * 0.35, h / 2))
                attach(el, tube_bm([q0, q1], w * 0.065, 4, cap=False), "iron", m=m)
    b((w * 1.25, w * 1.25, h * 0.12), h / 2 + h * 0.04, (0.9, 0.9), 0.012)
    b((w * 1.0, w * 1.0, h * 0.34), h / 2 + h * 0.25, (0.3, 0.3))
    if hang:
        attach(el, tube_bm([(0, 0, h * 0.85), (0, 0, h * 0.85 + hang)], 0.02, 5, cap=False), "iron", m=m)


def _bev(bm, a):
    if a:
        wdkit.bevel(bm, a)
    return bm


def lean(dx=0.0, dy=0.0, twist=0.0):
    """Whole-prop lean in meters per meter of height, with an optional twist in degrees per meter."""
    def f(p):
        a = math.radians(twist * max(0.0, p.z))
        x, y = p.x, p.y
        p.x = x * math.cos(a) - y * math.sin(a) + dx * max(0.0, p.z)
        p.y = x * math.sin(a) + y * math.cos(a) + dy * max(0.0, p.z)
        return p
    return f
