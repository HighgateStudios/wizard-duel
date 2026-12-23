"""Parts shared by the barn and the smithy: plank walls, roof frames, hay, lanterns, small tools."""
import math

import bmesh
from mathutils import Matrix, Vector

from wdkit import bevel, box_points, hull_bm, lathe_bm, tube_bm, xform

MOSS, BRICK, LAMP = "#7a9a4a", "#b8503c", "#ffb648"
HONEY, STRAW = "#f0c48a", "#ffe0ae"  # bare boards, lower and upper walls


def bx(size, taper=(1, 1), bev=0.0):
    """Box mesh for details, with its bevel already marked for the painted edge."""
    bm = hull_bm(box_points(size, taper))
    bevel(bm, bev)
    return bm


def ring_bm(radius, tube=0.05, segs=14, sides=5, arc=1.0, phase=0.0):
    """Hoop in the XZ plane, facing Y. arc < 1 leaves it open (horseshoes)."""
    n = segs if arc >= 1 else segs - 1
    pts = [(radius * math.cos(phase + math.tau * arc * i / n), 0, radius * math.sin(phase + math.tau * arc * i / n)) for i in range(n + 1)]
    return tube_bm(pts, tube, sides, cap=arc < 1)


def poly_panel(s, w, pts, mat="planks", t=0.13, o=0.0, tilt=0.0, battens=(), batten_tint="#fff0dc", jit=0.012, **kw):
    """Upright panel on a housekit.Wall from a convex outline of (u, z) points. battens: (u, z0, z1)."""
    cu, cz = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    m = Matrix.Translation(w.p(cu, cz, o)) @ xform(rot=(0, tilt, w.yaw))
    r = s.r
    local = [Vector((u - cu + r.uniform(-jit, jit), y + r.uniform(-jit, jit), z - cz + r.uniform(-jit, jit))) for u, z in pts for y in (-t / 2, t / 2)]
    kw.setdefault("grain", "z")
    kw.setdefault("bev", 0.025)
    el = s.hull(local, mat, m=m, **kw)
    for u, z0, z1 in battens:
        pc = s.detail(el, bx((0.12, 0.07, z1 - z0), (0.94, 0.7)), "timber", m=m @ xform((u - cu, -t / 2 - 0.02, (z0 + z1) / 2 - cz), (0, r.uniform(-0.8, 0.8), 0)),
                      grain="z", tint=batten_tint, uv_off=(r.random(), r.random()))
        pc.shade = 1.14
    return el


def plank_run(s, w, u0, u1, z0, z1, n=1, tint=HONEY, bat=2, cells=4, mat="boards", **kw):
    """Row of vertical board panels, each a little proud or shy of the next, with battens over the seams."""
    out = []
    for k in range(n):
        a, b = u0 + (u1 - u0) * k / n, u0 + (u1 - u0) * (k + 1) / n
        lo, hi = z0 - s.r.uniform(0, 0.03), z1
        bats = [(a + (b - a) * (i + 0.5) / bat, lo + s.r.uniform(0.02, 0.07), hi - s.r.uniform(0.02, 0.06)) for i in range(bat)]
        out.append(poly_panel(s, w, [(a - 0.012, lo), (b + 0.012, lo), (b + 0.012, hi), (a - 0.012, hi)], o=s.r.uniform(-0.025, 0.025),
                              tilt=s.r.uniform(-0.5, 0.5), battens=bats, tint=tint, cells=cells, mat=mat, **kw))
    return out


def ridge_caps(s, x0, x1, y, top, slope, n=4, spars=(0.25, 0.75), tint="#e6cfa8", back=None):
    """Fat thatch cap saddling the ridge, pinned with crossed spars. back: other slope if the roof is uneven."""
    b2 = back or slope
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        drop = 0.34
        h1, h2 = drop / slope + 0.2, drop / b2 + 0.2
        prof = [(-h1, -drop - 0.1), (-h1 * 0.82, -drop + 0.13), (-0.12, 0.15), (0.12, 0.15), (h2 * 0.82, -drop + 0.13), (h2, -drop - 0.1)]
        lift = s.r.uniform(-0.015, 0.02)
        el = s.hull([Vector((x, y + yy, top + zz + lift)) for x in (a - 0.01, b + 0.01) for yy, zz in prof], "thatch", tint=tint, bev=0.05, cells=3, uv="kit")
        for t in spars:
            x = a + (b - a) * t
            for d in (-1, 1):
                s.detail(el, tube_bm([(x - d * 0.24, y - h1 * 0.95, top - drop + 0.08), (x, y, top + 0.19), (x + d * 0.24, y + h2 * 0.95, top - drop + 0.08)],
                                     0.038, 4), "timber", grain="y")


def hay_hood(s, x0, x1, y1, zr, slope, total, thick=0.4, tint="#ffffff"):
    """Prow of thatch over a hoist: the roof runs on past the gable (x0) to a point (x1). zr is the underside at the ridge."""
    ang = math.atan(slope)
    for yaw in (0, 180):
        sx = -1 if yaw else 1
        m = Matrix.Translation((0, 0, zr)) @ xform(rot=(0, 0, yaw)) @ Matrix.Rotation(ang, 4, "X")
        pts = [Vector((sx * x, -d / math.cos(ang), z)) for x, d in ((x0, 0), (x0, y1), (x1, 0), (x1, 0.22)) for z in (0, thick)]
        s.hull(pts, "thatch", m=m, bev=0.045, tint=tint, cells=4, vary=0.06, uv_off=(0, total / 2))


def bale(s, size, at, yaw=0.0, anchor=False, tint="#fff2d0", straps=2, cells=5, **kw):
    """Tied block of hay. `at` is the middle of its underside."""
    sx, sy, sz = size
    m = xform((at[0], at[1], at[2] + sz / 2), (0, 0, yaw))
    pts = box_points((sx, sy, sz), rnd=s.r, wobble=0.025)
    pts += [Vector((x * sx * 0.3, y * sy * 0.3, sz / 2 + 0.02)) for x in (-1, 1) for y in (-1, 1)]  # a slight crown
    el = s.hull(pts, "thatch", m=m, bev=0.06, tint=tint, anchor=anchor, cells=cells, **kw)
    along = 0 if sx >= sy else 1
    for k in range(straps):
        d = (-0.27 + 0.54 * k / max(1, straps - 1)) * size[along]
        a, b, c = size[1 - along] / 2 + 0.012, sz / 2 + 0.028, 0.075
        loop = [(-a, -b), (-a, b - c), (-a + c, b), (a - c, b), (a, b - c), (a, -b)]
        path = [(d, p, q) if along == 0 else (p, d, q) for p, q in loop]
        s.detail(el, tube_bm(path, 0.026, 4), "timber", m=m, grain="y" if along == 0 else "x", tint="#d8b890")
    return el


def hay_heap(s, at, rx, ry, h, yaw=0.0, anchor=True, tint="#fff2d0", cells=6, **kw):
    """Rounded mound, steep enough to read and shallow enough to climb."""
    r, pts = s.r, []
    for k, (f, z, n) in enumerate(((1.0, 0.0, 10), (0.94, 0.22, 10), (0.66, 0.68, 8), (0.26, 1.0, 6))):
        ph = r.random()
        for i in range(n):
            a, j = math.tau * (i + ph) / n, r.uniform(0.93, 1.07)
            pts.append(Vector((rx * f * j * math.cos(a), ry * f * j * math.sin(a), h * z * (r.uniform(0.95, 1.04) if k else 1))))
    return s.hull(pts, "thatch", at=at, rot=(0, 0, yaw), bev=0.05, tint=tint, anchor=anchor, cells=cells, **kw)


def straw(s, el, at, r, yaw=0.0, tint="#ffeec0"):
    """Flat scatter of loose straw on a floor."""
    pts = []
    for i in range(9):
        a, k = math.tau * i / 9, s.r.uniform(0.62, 1.12)
        pts.append(Vector((r * k * math.cos(a), r * 0.75 * k * math.sin(a), 0)))
        pts.append(Vector((r * k * 0.7 * math.cos(a), r * 0.52 * k * math.sin(a), 0.045)))
    s.detail(el, hull_bm(pts), "thatch", at=at, rot=(0, 0, yaw), tint=tint)


def lantern(s, el, at, drop=0.24, k=1.0):
    """Hanging lamp below `at`."""
    x, y, z = at
    s.detail(el, tube_bm([(x, y, z), (x, y, z - drop)], 0.016, 4), "iron")
    s.detail(el, bx((0.19 * k, 0.19 * k, 0.25 * k), (0.8, 0.8)), "glow", at=(x, y, z - drop - 0.14 * k), tint=LAMP)
    for zz, w in ((z - drop, 0.27), (z - drop - 0.28 * k, 0.25)):
        s.detail(el, bx((w * k, w * k, 0.05)), "iron", at=(x, y, zz))
    for sx in (-1, 1):
        for sy in (-1, 1):
            s.detail(el, bx((0.03, 0.03, 0.27 * k)), "iron", at=(x + sx * 0.095 * k, y + sy * 0.095 * k, z - drop - 0.14 * k))


def wheel(s, el, m, radius=0.55, spokes=8, tint="#f0d8c0"):
    """Cart wheel made of details, in the XZ plane of m, on a hub element."""
    s.detail(el, ring_bm(radius, 0.06, 16, 4), "timber", m=m, grain="x", tint=tint)
    for i in range(spokes // 2):
        a = 180 / (spokes // 2) * i + 11
        s.detail(el, bx((radius * 2 - 0.04, 0.06, 0.075)), "timber", m=m @ xform(rot=(0, a, 0)), grain="x", tint=tint)
    s.detail(el, lathe_bm([(0.13, -0.09), (0.13, 0.07), (0.08, 0.13)], 8), "iron", m=m @ xform(rot=(90, 0, 0)))


def fork(s, el, m, length=1.5):
    """Hay fork along local +Z, tines at the bottom."""
    s.detail(el, tube_bm([(0, 0, 0.28), (0.015, 0, length * 0.6), (0, 0, length)], 0.028, 5), "timber", m=m, grain="z", tint="#fff0dc")
    for d in (-1, 0, 1):
        s.detail(el, tube_bm([(0, 0, 0.32), (d * 0.12, 0, 0.24), (d * 0.13, 0.02, 0)], [0.02, 0.018, 0.008], 4), "iron", m=m)


def door_leaf(s, hinge, yaw, w, z0, h, side=1, tint="#8bae52", t=0.12, cells=6):
    """Big ledged-and-braced door leaf standing open. It runs from `hinge` along yaw (degrees)."""
    r = math.radians(yaw)
    c = (hinge[0] + math.cos(r) * w / 2, hinge[1] + math.sin(r) * w / 2, z0 + h / 2)
    m = xform(c, (0, s.r.uniform(-0.8, 0.8), yaw))
    el = s.hull(box_points((w, t, h), rnd=s.r, wobble=0.015), "boards", m=m, tint=tint, grain="z", cells=cells, bev=0.03)
    for f in (-1, 1):
        y = f * (t / 2 + 0.025)
        for z in (-h / 2 + 0.3, h / 2 - 0.3):
            s.detail(el, bx((w * 0.96, 0.07, 0.2), bev=0.015 if f == side else 0), "timber", m=m @ xform((0, y, z)), grain="x", tint="#fff0dc")
    dz = h - 0.8
    s.detail(el, bx((math.hypot(w * 0.8, dz), 0.06, 0.17), bev=0.015), "timber",
             m=m @ xform((0, side * (t / 2 + 0.03), 0), (0, -math.degrees(math.atan2(dz, w * 0.8)), 0)), grain="x", tint="#fff0dc")
    for z in (-h / 2 + 0.3, h / 2 - 0.3):  # strap hinges
        s.detail(el, bx((w * 0.55, t + 0.17, 0.08)), "iron", m=m @ xform((-w * 0.22, 0, z)))
    return el


def masonry(s, x0, x1, y0, y1, z0, z1, tint="#ffffff", **kw):
    """One rough block of wall, a little fatter or thinner than its neighbours."""
    r = s.r
    j = lambda k=0.03: r.uniform(-k, k)
    kw.setdefault("cells", 5)
    return s.box((x1 - x0 + 0.02 + j(0.02) * (x1 - x0 < 0.8), y1 - y0 + 0.02 + j(0.02) * (y1 - y0 < 0.8), z1 - z0 + 0.03),
                 ((x0 + x1) / 2 + j(0.02) * (x1 - x0 < 0.8), (y0 + y1) / 2 + j(0.02) * (y1 - y0 < 0.8), (z0 + z1) / 2), "stone",
                 wobble=0.03, bev=0.065, tint=tint, hp=1.15, **kw)


def quoin(s, el, at, size=(0.42, 0.3, 0.24), tint="#fff4e4"):
    """Proud corner stone."""
    s.detail(el, bx(size, (0.93, 0.93), 0.035), "stone", at=at, rot=(s.r.uniform(-2, 2), s.r.uniform(-2, 2), s.r.uniform(-4, 4)), tint=tint)


def crate(s, size, at, yaw=0.0, anchor=False, tint="#ffe6c8", trim="#fff0e0", cells=5):
    """Plank crate with a frame. `at` is the middle of its underside."""
    sx, sy, sz = size
    m = xform((at[0], at[1], at[2] + sz / 2), (0, 0, yaw))
    el = s.hull(box_points(size, rnd=s.r, wobble=0.012), "planks", m=m, bev=0.025, grain="x", tint=tint, anchor=anchor, cells=cells)
    for x in (-1, 1):
        for y in (-1, 1):
            s.detail(el, bx((0.13, 0.13, sz + 0.03), (0.95, 0.95)), "timber", m=m @ xform((x * (sx / 2 - 0.04), y * (sy / 2 - 0.04), 0)), grain="z", tint=trim)
    d = math.hypot(sx - 0.2, sz - 0.1)
    for f in (-1, 1):
        s.detail(el, bx((d, 0.06, 0.12)), "timber", m=m @ xform((0, f * sy / 2, 0), (0, f * math.degrees(math.atan2(sz - 0.1, sx - 0.2)), 0)), grain="x", tint=trim)
    return el


def hammer(s, el, m, length=0.55, head=(0.24, 0.1, 0.1)):
    """Head up at the origin, handle down -Z."""
    s.detail(el, tube_bm([(0, 0, 0.04), (0, 0, -length)], 0.022, 5), "timber", m=m, grain="z", tint="#fff0dc")
    s.detail(el, bx(head, (0.9, 0.9), 0.015), "iron", m=m)


def tongs(s, el, m, length=0.7):
    for d in (-1, 1):
        s.detail(el, tube_bm([(d * 0.035, 0, 0.12), (d * 0.06, 0, 0.05), (0, d * 0.01, -0.06), (-d * 0.05, 0, -0.3), (-d * 0.035, 0, -length)], 0.019, 3), "iron", m=m)


def horseshoe(s, el, m, r=0.1):
    s.detail(el, ring_bm(r, r * 0.26, 9, 4, 0.78, math.pi * (1.5 + 0.22)), "iron", m=m)
