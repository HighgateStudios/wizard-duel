"""Helpers shared by the yard props, the trees, and the backdrop. Builds on wdkit."""
import math

import bmesh
from mathutils import Matrix, Vector

from wdkit import CELLS, GRAINED, Piece, bevel, hull_bm, lathe_bm, lin, xform

# Middles of the larger blocks painted in the stone texture, in UV units. A single modelled stone that is
# centered on one of these shows one painted block, with no mortar lines running across it.
BLOCKS = [(x / 256, y / 256) for x, y in ((73, 231), (153, 231), (138, 140), (71, 140), (200, 85), (136, 85), (178, 187), (110, 187))]


def join(bms):
    """Merge several bmeshes into one."""
    out = bmesh.new()
    edge = out.faces.layers.int.new("edge")
    for bm in bms:
        src = bm.faces.layers.int.get("edge")
        vmap = {v: out.verts.new(v.co) for v in bm.verts}
        for f in bm.faces:
            nf = out.faces.new([vmap[v] for v in f.verts])
            nf[edge] = f[src] if src else 0
    return out


def moved(bm, at=(0, 0, 0), rot=(0, 0, 0), m=None):
    bm.transform(m or xform(at, rot))
    return bm


def solid(s, points, mat, tint="#ffffff", at=(0, 0, 0), rot=(0, 0, 0), m=None, grain="x", bev=0.03, cells=None, anchor=False, hp=1.0,
          vary=0.07, uv="auto", uv_off=None, uv_scale=1.0, smooth=False, shade_fn=None, show=None, frags=None):
    """Structure.hull with three extras: `show` is a bmesh drawn instead of the hull (which still collides),
    `frags` is a list of bmeshes used as the broken pieces, and `uv_scale` stretches the texture."""
    m = m or xform(at, rot)
    base = hull_bm(points)
    if show is None:
        show = base.copy()
        bevel(show, bev)
    v = 1 - s.r.uniform(0, vary)
    warm = s.r.uniform(-vary, vary) * 0.35
    if uv_off is None:
        uv_off = (s.r.random(), s.r.random()) if mat in GRAINED | {"thatch"} else (0, 0)
    pc = Piece(show, mat, grain=grain, uv=uv, uv_off=uv_off, smooth=smooth, uv_scale=uv_scale)
    pc.tint = tuple(max(0, min(1, c * v * k)) for c, k in zip(lin(tint), (1 + warm, 1, 1 - warm)))
    pc.shade_fn = shade_fn
    pc.place(m)
    base_pc = Piece(base, mat, grain=grain, uv=uv, uv_off=uv_off)
    base_pc.tint = pc.tint
    if frags:
        parts = []
        for f in frags:
            f.faces.layers.int.get("cut") or f.faces.layers.int.new("cut")
            c = Piece(f, mat, grain=grain, uv=uv, uv_off=uv_off)
            c.tint = pc.tint
            parts.append(c)
    else:
        parts = s._fracture(base_pc, CELLS.get(mat, 3) if cells is None else cells)
    for c in parts:
        c.uv_scale = uv_scale
        c.place(m)
    base_pc.place(m)
    el = {"mat": mat, "pieces": [pc], "base": base_pc, "cells": parts, "anchor": anchor, "hp": hp}
    s.els.append(el)
    return el


def extra(el, bm, mat, tint="#ffffff", at=(0, 0, 0), rot=(0, 0, 0), m=None, shade=1.0, shade_fn=None, bev=0.0, **kw):
    """Structure.detail with bevel and shading."""
    bevel(bm, bev)
    pc = Piece(bm, mat, tint, **kw)
    pc.shade, pc.shade_fn = shade, shade_fn
    el["pieces"].append(pc.place(m or xform(at, rot)))
    return pc


# ---------------------------------------------------------------- shapes

def ico(detail):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    pts, faces = [v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return pts, faces


def rough_ball(r, radii, detail=2, noise=0.12, at=(0, 0, 0), flat=0.0, turn=True):
    """Lumpy faceted ellipsoid. flat > 0 squashes the underside. Vertices are pushed in and out at random."""
    pts, faces = ico(detail)
    q = Matrix.Rotation(r.uniform(0, 6.28), 3, "Z") @ Matrix.Rotation(r.uniform(0, 6.28), 3, "X") if turn else Matrix.Identity(3)
    bm = bmesh.new()
    vs = []
    for p in pts:
        p = q @ p
        k = 1 + r.uniform(-noise, noise)
        z = p.z * (1 - flat if p.z < 0 else 1)
        vs.append(bm.verts.new((at[0] + p.x * radii[0] * k, at[1] + p.y * radii[1] * k, at[2] + z * radii[2] * k)))
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def spikes(items, bm=None):
    """Three-sided shards: [(base point, direction, length, width), ...]. Three triangles each, open at the base."""
    bm = bm or bmesh.new()
    for i, (p, d, ln, w) in enumerate(items):
        p, d = Vector(p), Vector(d).normalized()
        u = d.cross(Vector((0.31, 0.17, 0.93))).normalized()
        v = d.cross(u)
        a0 = i * 1.7
        ring = [bm.verts.new(p + (u * math.cos(a0 + k * math.tau / 3) + v * math.sin(a0 + k * math.tau / 3) * 0.55) * w) for k in range(3)]
        tip = bm.verts.new(p + d * ln)
        for k in range(3):
            f = bm.faces.new((ring[k], ring[(k + 1) % 3], tip))
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - (p + d * ln / 3)) < 0:
                f.normal_flip()
    return bm


def around(n, r, lo=-0.4, hi=1.0, jitter=0.25):
    """n directions spread evenly over a band of the sphere, a little shuffled."""
    out, phase = [], r.uniform(0, 6.28)
    for i in range(n):
        z = lo + (hi - lo) * (i + 0.5) / n + r.uniform(-jitter, jitter) * (hi - lo) / n
        a = phase + i * 2.39996 + r.uniform(-jitter, jitter)
        q = math.sqrt(max(0.0, 1 - z * z))
        out.append(Vector((q * math.cos(a), q * math.sin(a), max(-1, min(1, z)))))
    return out


def boughs(r, radii, n, flat=0.0, spread=0.56, size=0.44, detail=1):
    """Broken pieces of a leaf mass: flat, ragged sprays that overlap each other, instead of solid boulders."""
    R = Vector(radii)
    out = []
    for i, d in enumerate([Vector((0, 0, 0))] + around(n - 1, r, -0.75, 0.9)):
        c = Vector((d.x * R.x, d.y * R.y, d.z * R.z * (1 - flat if d.z < 0 else 1))) * spread
        q = [R[k] * size * r.uniform(0.95, 1.25) for k in range(3)]
        bm = rough_ball(r, (q[0], q[1], q[2] * 0.66), detail, 0.24, turn=False)
        items = [(Vector((e.x * q[0], e.y * q[1], e.z * q[2] * 0.5)) * 0.55, Vector((e.x, e.y, e.z * 0.4)), max(q) * r.uniform(0.62, 0.86), min(q) * 0.62) for e in around(7, r, -0.6, 0.6)]
        out.append(moved(join([bm, spikes(items)]), c, (r.uniform(-28, 28), r.uniform(-28, 28), 0)))
    return out


def clump(s, at, radii, tint="#ffffff", accent=None, lumps=10, tufts=18, lump=0.46, cells=9, anchor=False, hp=1.0, uv_scale=0.75, dark=0.66,
          light=1.18, flat=0.35, detail=2, tuft_len=0.30, droop=0.25, lo=-0.55, core=0.92):
    """A mass of foliage: one convex element, with smaller faceted lumps and leafy shards that break up the outline.
    About a third of the lumps take the `accent` tint."""
    r, R = s.r, Vector(radii)
    accent = accent or tint
    hull_pts = [v.co.copy() for v in rough_ball(r, R * 0.98, 1, 0.05, flat=flat).verts]
    z0, z1 = -R.z * (1 - flat), R.z * 1.05

    def on(d):
        return Vector((d.x * R.x, d.y * R.y, d.z * R.z * (1 - flat if d.z < 0 else 1)))

    def shade(k):
        def f(c):
            t = max(0.0, min(1.0, (c.z - z0) / (z1 - z0)))
            return k * (dark + (light - dark) * t ** 0.8 + math.sin(c.x * 12.9 + c.y * 78.2 + c.z * 37.7) * 0.06)
        return f
    el = solid(s, hull_pts, "leaf", tint, at=at, show=rough_ball(r, R * core, detail, 0.09, flat=flat), frags=boughs(r, R, cells, flat), anchor=anchor, hp=hp,
               uv_scale=uv_scale, shade_fn=shade(0.94), vary=0.06)
    big = min(R)
    seats = []
    for i, d in enumerate(around(lumps, r, lo, 0.95)):
        q = big * lump * r.uniform(0.7, 1.35)
        c = on(d) * 0.80
        k = r.uniform(0.85, 1.25)
        extra(el, rough_ball(r, (q * 1.15 * k, q * 1.15 / k, q * 0.92), 1, 0.2, at=c, flat=0.1), "leaf", accent if i % 3 == 1 else tint, m=Matrix.Translation(at),
              shade_fn=shade(r.uniform(0.92, 1.10)), uv_scale=uv_scale, uv_off=(r.random(), r.random()))
        seats.append((c, d, q))
    if tufts:  # sprays of three shards growing out of the lumps
        items = []
        for i in range(max(1, tufts // 3)):
            c, d, q = seats[(i * 3 + 1) % len(seats)]
            e = (d + Vector([r.uniform(-0.5, 0.5) for _ in range(3)])).normalized()
            for _ in range(3):
                j = (e + Vector([r.uniform(-0.45, 0.45) for _ in range(3)])).normalized()
                items.append((c + j * q * 0.78, j + Vector((0, 0, -droop)), tuft_len * r.uniform(0.9, 1.4), tuft_len * r.uniform(0.5, 0.7)))
        extra(el, spikes(items), "leaf", accent, m=Matrix.Translation(at), shade_fn=shade(1.06), uv_scale=uv_scale)
    el["seats"] = [(Vector(at) + c, d, q) for c, d, q in seats]  # world position, outward direction, and size of each lump
    return el


def bevel_long(bm, amount):
    """Bevel only edges that run along local Z, so stretches of trunk meet without a visible ring."""
    edge = bm.faces.layers.int.get("edge") or bm.faces.layers.int.new("edge")
    es = [e for e in bm.edges if e.calc_face_angle(0) > 0.3 and abs((e.verts[0].co - e.verts[1].co).normalized().z) > 0.8]
    for f in bmesh.ops.bevel(bm, geom=es, offset=amount, segments=1, affect="EDGES", profile=0.6, clamp_overlap=True)["faces"]:
        f[edge] = 1


def limb(s, path, radii, mat="timber", tint="#ffffff", sides=6, bev=0.035, anchor=False, cells=3, jitter=0.08, hp=1.0, shade=None):
    """A bent branch or trunk: one tapered convex element per stretch, sharing the rings where they meet."""
    r = s.r
    path = [Vector(p) for p in path]
    phase = r.uniform(0, 6.28)
    wob = [[1 + r.uniform(-jitter, jitter) for _ in range(sides)] for _ in path]
    rings = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        u = t.cross(Vector((0, 1, 0.02))).normalized()
        v = t.cross(u)
        rings.append([p + (u * math.cos(phase + k / sides * math.tau) + v * math.sin(phase + k / sides * math.tau)) * radii[i] * wob[i][k]
                      for k in range(sides)])
    out, off = [], (r.random(), r.random())
    for i in range(len(path) - 1):
        a, b = path[i], path[i + 1]
        d = (b - a).normalized()
        m = Matrix.Translation((a + b) / 2) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        inv = m.inverted()
        pts = [inv @ q for q in rings[i] + rings[i + 1]]
        show = hull_bm(pts)
        bevel_long(show, bev)
        out.append(solid(s, pts, mat, tint, m=m, grain="z", show=show, anchor=anchor and i == 0, cells=cells, hp=hp, shade_fn=shade, vary=0.0, uv_off=off))
    return out


def stone_bm(r, size, chamfer=0.05, wobble=0.02, inset=None):
    """A rough block, chamfered around its front and back faces (Y)."""
    x, y, z = (v / 2 for v in size)
    k = inset or chamfer
    pts = []
    for sy in (-1, 1):
        for full in (0, 1):
            for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                j = [r.uniform(-wobble, wobble) for _ in range(3)]
                if full:
                    pts.append(Vector((sx * x + j[0] * 0.4, sy * (y - chamfer), sz * z + j[2] * 0.4)))
                else:
                    pts.append(Vector((sx * (x - k) + j[0], sy * y + j[1], sz * (z - k) + j[2])))
    bm = bmesh.new()
    v = [bm.verts.new(p) for p in pts]
    edge = bm.faces.layers.int.new("edge")
    loops = [v[0:4], v[4:8], v[12:16], v[8:12]]
    bm.faces.new(loops[0])
    bm.faces.new(loops[3])
    for i, (a, b) in enumerate(zip(loops, loops[1:])):
        for n in range(4):
            bm.faces.new((a[n], a[(n + 1) % 4], b[(n + 1) % 4], b[n]))[edge] = 0 if i == 1 else 1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def voronoi2(sites, x0, x1, y0, y1):
    """2D Voronoi cells clipped to a rectangle, as counter-clockwise point lists."""
    out = []
    for i, (ax, ay) in enumerate(sites):
        poly = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        for j, (bx, by) in enumerate(sites):
            if i == j or not poly:
                continue
            nx, ny, c = bx - ax, by - ay, ((bx * bx + by * by) - (ax * ax + ay * ay)) / 2
            new = []
            for k, p in enumerate(poly):
                q = poly[(k + 1) % len(poly)]
                dp, dq = p[0] * nx + p[1] * ny - c, q[0] * nx + q[1] * ny - c
                if dp <= 0:
                    new.append(p)
                if dp * dq < 0:
                    t = dp / (dp - dq)
                    new.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
            poly = new
        out.append(poly)
    return out


def bounds_points(bms, grow=0.0):
    lo = [min(v.co[i] for b in bms for v in b.verts) - grow for i in range(3)]
    hi = [max(v.co[i] for b in bms for v in b.verts) + grow for i in range(3)]
    return [Vector((x, y, z)) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]


def grass_tuft(el, r, at, size=0.22, n=9, tint="#f4ffb0"):
    """A fan of fat grass blades growing out of the ground, for the foot of props."""
    it = []
    for i in range(n):
        a = i * 2.4 + r.uniform(-0.4, 0.4)
        k = r.uniform(0.2, 1.0)
        d = Vector((math.cos(a) * k * 0.75, math.sin(a) * k * 0.75, 1))
        it.append(((at[0] + math.cos(a) * k * size * 0.45, at[1] + math.sin(a) * k * size * 0.45, at[2] - 0.02), d, size * r.uniform(0.75, 1.35) * (1.15 - 0.4 * k), size * 0.17))
    top = max(p[2] for p, *_ in it) + size
    extra(el, spikes(it), "grass", tint, shade_fn=lambda c: 0.72 + 0.5 * max(0, c.z) / top, uv_off=(r.random(), r.random()))


def wheel(s, m, R=0.62, width=0.13, spokes=8, tint="#ffffff", anchor=True, hub_out=0.13):
    """Spoked wheel, axis along local Z. One element: the rim, hub, and iron tyre go together; it breaks into rim sectors with spokes."""
    r = s.r
    seg, ri = 14, R - 0.13

    def arc(a0, a1, n):
        prof = [(ri, -width / 2), (R, -width / 2), (R, width / 2), (ri, width / 2)]
        bm = bmesh.new()
        rings = [[bm.verts.new((q * math.cos(a0 + (a1 - a0) * i / n), q * math.sin(a0 + (a1 - a0) * i / n), z)) for q, z in prof] for i in range(n + (0 if a1 - a0 > 6.2 else 1))]
        for i in range(n):
            a, b = rings[i], rings[(i + 1) % len(rings)]
            for k in range(4):
                bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
        if a1 - a0 < 6.2:
            bm.faces.new(rings[0])
            bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return bm

    def spoke(a):
        bm = bmesh.new()
        c, sn = math.cos(a), math.sin(a)
        ends = [[bm.verts.new((q * c - k * w * sn, q * sn + k * w * c, z)) for k, z in ((-1, -h), (1, -h), (1, h), (-1, h))] for q, w, h in ((0.08, 0.045, 0.045), (ri + 0.02, 0.036, 0.034))]
        for k in range(4):
            bm.faces.new((ends[0][k], ends[0][(k + 1) % 4], ends[1][(k + 1) % 4], ends[1][k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return bm
    ang = [i / spokes * math.tau + r.uniform(-0.05, 0.05) for i in range(spokes)]
    disc = [Vector((R * math.cos(i / 12 * math.tau), R * math.sin(i / 12 * math.tau), z)) for i in range(12) for z in (-width / 2, width / 2)]
    k = spokes // 2
    frags = [join([arc(i / k * math.tau, (i + 1) / k * math.tau, 3)] + [hull_bm([v.co for v in spoke(a).verts]) for a in ang[i * 2:i * 2 + 2]]) for i in range(k)]
    el = solid(s, disc, "timber", tint, m=m, show=join([arc(0, math.tau, seg)]), frags=frags, anchor=anchor, hp=0.8)
    for a in ang:
        extra(el, spoke(a), "timber", tint, m=m, shade=r.uniform(0.9, 1.08), uv_off=(r.random(), r.random()))
    extra(el, lathe_bm([(R - 0.02, -width / 2 - 0.012), (R + 0.022, -width / 2 - 0.012), (R + 0.022, width / 2 + 0.012), (R - 0.02, width / 2 + 0.012)], seg, cap=False), "iron", m=m)
    extra(el, lathe_bm([(0.10, -width / 2 - 0.07), (0.145, -width / 2), (0.145, width / 2), (0.105, width / 2 + hub_out)], 8), "timber", tint, m=m, grain="z", shade=0.95)
    extra(el, lathe_bm([(0.13, width / 2 + 0.03), (0.15, width / 2 + 0.03), (0.135, width / 2 + 0.08), (0.10, width / 2 + 0.08)], 8, cap=False), "iron", m=m)
    return el
