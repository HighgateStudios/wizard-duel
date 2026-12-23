"""More building parts for the two-storey houses. Same look as housekit, but cheaper per wall, so a tall house
still fits the budget: window trim and braces are details, and sills merge into tall stone bases."""
import math

import bmesh
from mathutils import Matrix, Vector

from housekit import PANEL, Wall
from wdkit import TILE, bevel, blob_bm, box_points, hull_bm, tube_bm


def _bevel_long(bm, amount):
    """Bevel only the edges that run along the longest direction. Ends that hide in a joint need none."""
    layer = bm.faces.layers.int.get("edge") or bm.faces.layers.int.new("edge")
    vec = lambda e: (e.verts[1].co - e.verts[0].co)
    axis = max((vec(e) for e in bm.edges), key=lambda v: v.length).normalized()
    edges = [e for e in bm.edges if len(e.link_faces) == 2 and abs(vec(e).normalized().dot(axis)) > 0.96 and e.calc_face_angle(0) > 0.45]
    for f in bmesh.ops.bevel(bm, geom=edges, offset=amount, segments=1, affect="EDGES", profile=0.6, clamp_overlap=True)["faces"]:
        f[layer] = 1


def bx(size, bev=0.018, taper=(1, 1), ends=True):
    """A small beveled box for details. ends=False saves triangles when both ends are hidden."""
    bm = hull_bm(box_points(size, taper))
    if bev:
        (bevel if ends else _bevel_long)(bm, bev)
    return bm


def soft(el, amount=0.04):
    """Bevel the long edges of an element that was made with bev=0."""
    _bevel_long(el["pieces"][0].bm, amount)
    return el


def post(s, x, y, z0, z1, w=0.34, **kw):
    kw.setdefault("rot", (s.r.uniform(-0.5, 0.5), s.r.uniform(-0.5, 0.5), s.r.uniform(-3, 3)))
    return soft(s.box((w, w, z1 - z0), (x, y, (z0 + z1) / 2), "timber", taper=(0.9, 0.9), bev=0, hp=1.3, **kw), w * 0.13)


def dbeam(s, el, a, b, width, depth, mat="timber", bev=0.018, ends=False, **kw):
    """A beam between two points, attached to an element as a detail."""
    a, b = Vector(a), Vector(b)
    m = Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat("X", "Z").to_matrix().to_4x4()
    kw.setdefault("uv_off", (s.r.random(), s.r.random()))
    return s.detail(el, bx(((b - a).length, width, depth), bev, ends=ends), mat, m=m, grain="x", **kw)


def panel(w, u0, u1, z0, z1, **kw):
    """Plaster infill. Its edges hide behind timber, so it needs no bevel."""
    kw.setdefault("bev", 0.0)
    return w.panel(u0, u1, z0, z1, **kw)


def brace(w, el, u0, z0, u1, z1, width=0.17, o=PANEL / 2 + 0.02, **kw):
    return dbeam(w.s, el, w.p(u0, z0, o), w.p(u1, z1, o), 0.13, width, **kw)


def shutter(w, host, u, z0, z1, wide, side, tint, loose=True):
    """A thick open shutter beside a window edge at u. side: -1 opens toward smaller u, 1 toward larger."""
    a, b = (u + 0.05, u + 0.05 + wide) if side > 0 else (u - 0.05 - wide, u - 0.05)
    c, tilt = w.p((a + b) / 2, (z0 + z1) / 2, PANEL / 2 + 0.085), side * w.s.r.uniform(3, 9)
    rot = (0, side * w.s.r.uniform(-1.5, 1.5), w.yaw + tilt)
    size = (wide, 0.075, z1 - z0)
    if loose:
        el = w.s.box(size, c, "boards", rot=rot, grain="z", tint=tint, cells=2, border=0, bev=0.022)
    else:
        el = host
        w.s.detail(el, bx(size, 0.022, ends=False), "boards", at=c, rot=rot, grain="z", tint=tint, uv_off=(w.s.r.random(), w.s.r.random()))
    for z in (z0 + 0.2, z1 - 0.2):
        w.s.detail(el, hull_bm(box_points((wide * 0.92, 0.11, 0.075))), "iron", at=(c[0], c[1], w.z0 + z), rot=rot)
    return el


def window(w, u0, u1, z0, zs, zt, wide=1.0, host=None, tint="#ffffff", shutters="#7a5a8c", loose=True, top=None, bars=True):
    """Fill u0..u1 with a shootable window. z0..zs is wall below it (or give the stone
    that already fills it as `host`, with its top at z0 and zs up to 7 cm higher), zs..zt is the hole, and zt is the underside of a beam unless `top` gives the height the wall continues to."""
    s, mid = w.s, (u0 + u1) / 2
    a, b = mid - wide / 2, mid + wide / 2
    low = host or panel(w, u0, u1, z0, zs, tint=tint, cells=4)
    hi, lo = top or zt, z0 if host else zs - 0.01
    left = panel(w, u0, a, lo, hi, tint=tint, cells=3)
    right = panel(w, b, u1, lo, hi, tint=tint, cells=3)
    if top:
        head = panel(w, a - 0.02, b + 0.02, zt, top, tint=tint, cells=2)
        s.detail(head, bx((wide + 0.4, 0.34, 0.17), 0.03, ends=False), "timber", at=w.p(mid, zt + 0.05, 0.05), rot=(0, 0, w.yaw), grain="x")
    s.detail(low, bx((wide + 0.42, 0.44, 0.145), 0.03, ends=False), "timber", at=w.p(mid, zs, 0.08), rot=(0, 0, w.yaw), grain="x", uv_off=(s.r.random(), 0))
    for el, u in ((left, a), (right, b)):
        s.detail(el, bx((0.145, 0.3, zt - zs), 0.02, ends=False), "timber", at=w.p(u, (zs + zt) / 2, 0.02), rot=(0, 0, w.yaw), grain="z", uv_off=(s.r.random(), 0))
    if bars:  # on a side panel, so no cross is left standing on the stone
        s.detail(left, tube_bm([w.p(mid, zs, 0), w.p(mid, zt, 0)], 0.035, 4, cap=False), "timber", grain="z")
        s.detail(left, tube_bm([w.p(a, (zs + zt) / 2, 0), w.p(b, (zs + zt) / 2, 0)], 0.035, 4, cap=False), "timber", grain="x")
    if shutters:
        sw = min(0.56, (u1 - u0 - wide) / 2 + 0.06)
        for el, u, sg in ((left, a, -1), (right, b, 1)):
            shutter(w, el, u, zs - 0.03, zt - 0.04, sw, sg, shutters, loose)
    return low


def strap_door(w, el, u, z0, wide, high, o, tint):
    """Closed plank door with iron straps, a frame, and a ring, on element `el`."""
    s = w.s
    s.detail(el, bx((wide, 0.12, high), 0.025), "boards", at=w.p(u, z0 + high / 2, o), rot=(0, 0, w.yaw), grain="z", tint=tint)
    for z in (0.35, high - 0.4):
        s.detail(el, bx((wide * 0.86, 0.17, 0.1), 0.012), "iron", at=w.p(u - wide * 0.05, z0 + z, o), rot=(0, 0, w.yaw))
    s.detail(el, blob_bm(0.065, 1), "iron", at=w.p(u + wide * 0.34, z0 + high * 0.47, o + 0.1))


def lantern(s, el, at):
    """Warm lamp hanging under `at`."""
    x, y, z = at
    s.detail(el, tube_bm([(x, y, z), (x, y, z - 0.24)], 0.02, 4), "iron")
    s.detail(el, hull_bm(box_points((0.21, 0.21, 0.27), (0.8, 0.8))), "glow", at=(x, y, z - 0.4), tint="#ffb648")
    s.detail(el, hull_bm(box_points((0.29, 0.29, 0.05))), "iron", at=(x, y, z - 0.55))
    s.detail(el, hull_bm(box_points((0.31, 0.31, 0.09), (0.5, 0.5))), "iron", at=(x, y, z - 0.24))


def rail(w, a, b, z, high, deep, o=0.02, **kw):
    """Plate or sill whose ends hide in posts."""
    return soft(w.rail(a, b, z, high, deep, o, bev=0, **kw), 0.035)


def flower_box(s, w, u, z, o, wide=1.1, seed=0, host=None):
    if host:
        fb = host
        s.detail(fb, bx((wide, 0.27, 0.25), 0.02), "planks", at=w.p(u, z, o), rot=(0, 0, w.yaw), grain="x", tint="#c89a70")
    else:
        fb = s.box((wide, 0.27, 0.25), w.p(u, z, o), "planks", rot=(0, 0, w.yaw), cells=2, bev=0.02, tint="#c89a70")
    n = 5
    for i in range(n):
        d = (i + 0.5) / n * wide - wide / 2
        s.detail(fb, blob_bm(0.13, 1, noise=0.15, seed=seed + i), "leaf", at=w.p(u + d, z + 0.16, o))
        s.detail(fb, blob_bm(0.065, 1, seed=i), "paint", at=w.p(u + d + 0.04, z + 0.27 + 0.03 * (i % 3), o + 0.07),
                 tint=("#ffd24a", "#f06a9a", "#f2e4c4")[(i + seed) % 3])
    return fb


def roof(s, x0, x1, y0, y1, z, rise, over=0.6, gable=0.45, nx=3, ny=2, mat="shingle", thick=0.34, tint="#ffffff", plaster="#ffffff",
         rafters=3, barge="#ffffff", gables=(True, True)):
    """Gable roof, ridge along X. Wall lines y0, y1; z is the top of the plates. Returns (ridge underside, slope).
    Like housekit.gable_roof with fewer elements, barge boards, and optional gable ends (left, right)."""
    ym, half = (y0 + y1) / 2, (y1 - y0) / 2
    slope, zr = rise / half, z + rise
    cs = math.cos(math.atan(slope))
    for i in range(rafters):
        x = x0 + (x1 - x0) * i / (rafters - 1)
        for sg in (-1, 1):
            soft(s.beam((x, ym + sg * (half + over * 0.86), z - over * 0.86 * slope - 0.03), (x, ym + sg * 0.04, zr - 0.06), 0.2, depth=0.22, cells=3, bev=0))
    for x, on in ((x0, gables[0]), (x1, gables[1])):
        if not on:
            continue
        sg, t = (1 if x == x1 else -1), PANEL / 2
        soft(s.beam((x + sg * 0.03, ym, z - 0.02), (x + sg * 0.03, ym, zr - 0.1), 0.26, depth=0.26, cells=2, bev=0))
        for d in (-1, 1):
            pts = [Vector((x + o, ym + d * y, zz)) for o in (-t, t) for y, zz in ((0.08, z - 0.03), (half + 0.02, z - 0.03), (0.08, zr - 0.12))]
            el = s.hull(pts, "plaster", tint=plaster, bev=0.0, cells=4, uv="kit")
            o = x + sg * (PANEL / 2 + 0.02)
            dbeam(s, el, (o, ym + d * 0.08, z + rise * 0.42), (o, ym + d * half * 0.56, z + rise * 0.42), 0.14, 0.18)
            dbeam(s, el, (o, ym + d * 0.1, z + rise * 0.08), (o, ym + d * half * 0.42, z + rise * 0.4), 0.13, 0.15, bev=0)
    s.beam((x0 - gable * 0.75, ym, zr - 0.08), (x1 + gable * 0.75, ym, zr - 0.08), 0.26, cells=4)
    slabs = []
    for sg in (-1, 1):
        row = s.roof(x0 - gable, x1 + gable, (ym + sg * (half + over), z - over * slope + 0.06), (ym, zr + 0.06), mat, nx, ny, thick, tint=tint)
        slabs.append(row)
        if barge:  # boards that close the ends of the roof
            ln = math.hypot(half + over, (half + over) * slope)
            for i, sx in ((0, -1), (nx - 1, 1)):
                for j in range(ny):
                    pts = []
                    for k in (j / ny - (0.03 if j == 0 else 0), (j + 1) / ny):
                        d = ln * k
                        c = Vector((0, sg * (half + over) - sg * d * cs, z - over * slope + 0.06 + d * cs * slope))
                        pts.append(c + Vector((0, sg * math.sin(math.atan(slope)), cs)) * (thick * 0.42) + Vector((0, ym, 0)))
                    x = (x0 - gable if sx < 0 else x1 + gable) + sx * 0.04
                    dbeam(s, row[j * nx + i], (x, *pts[0].yz), (x, *pts[1].yz), 0.12, thick * 1.12, tint=barge, bev=0.03, ends=j == 0)
    top = zr + 0.06 + thick / cs
    for i in range(nx):
        a, b = [x0 - gable - 0.09 + (x1 - x0 + 2 * gable + 0.18) * k / nx for k in (i, i + 1)]
        if mat == "thatch":
            drop, hw = 0.32, 0.32 / slope + 0.18
            prof = [(-hw, -drop - 0.1), (-hw * 0.82, -drop + 0.12), (-0.1, 0.14), (0.1, 0.14), (hw * 0.82, -drop + 0.12), (hw, -drop - 0.1)]
        else:
            prof = [(-0.4, -0.3), (-0.34, -0.1), (-0.13, 0.16), (0.13, 0.16), (0.34, -0.1), (0.4, -0.3)]
        lift = 0.02 if i % 2 else 0.0
        pts = [Vector((x, ym + y, top + zz - 0.02 + lift)) for x in (a - 0.01, b + 0.01) for y, zz in prof]
        el = s.hull(pts, mat, tint="#e6cfa8" if mat == "thatch" else "#e8c8c0", bev=0.05, cells=3, uv="kit")
        if mat == "thatch":  # crossed ridge spars
            for t in (0.25, 0.75):
                x = a + (b - a) * t
                for d in (-1, 1):
                    s.detail(el, tube_bm([(x - d * 0.22, ym - hw * 0.95, top - drop + 0.06), (x, ym, top + 0.17), (x + d * 0.22, ym + hw * 0.95, top - drop + 0.06)],
                                         0.035, 4), "timber", grain="y")
    return zr, slope


def wonk(cx, length, height, flare=0.035, sag=0.10, lean=(0.0, 0.0), twist=0.0):
    """housekit.wonk around any middle `cx`, with a lean in both directions and a slight twist (degrees at the top)."""
    def f(p):
        t = max(0.0, p.z) / height
        k = 1 + flare * min(t, 1.2)
        u = max(-1.2, min(1.2, 2 * (p.x - cx) / length))
        a = math.radians(twist) * t
        x, y = (p.x - cx) * k, p.y * k
        z = p.z - sag * (1 - u * u) * max(0.0, t - 0.55) * 1.6
        return Vector((cx + x * math.cos(a) - y * math.sin(a) + lean[0] * p.z, x * math.sin(a) + y * math.cos(a) + lean[1] * p.z, z))
    return f
