"""Split logs stacked between two posts under a small thatched lean-to. About 2.2 x 1.0 x 1.55 m. Log ends face front and back."""
import math

import bmesh
from mathutils import Matrix, Vector

from wdkit import Structure, hull_bm, xform
from yardkit import bounds_points, extra, solid, spikes, voronoi2

s = Structure(seed=13)
r = s.r
X0, X1, TOP = -0.90, 0.90, 1.02
# Logs are the cells of a jittered honeycomb, so they pack tightly like a real stack.
sites, rows = [], 4
for j in range(rows):
    n = 7 if j % 2 == 0 else 6
    for i in range(n):
        sites.append((X0 + (X1 - X0) * (i + 0.5) / n + r.uniform(-0.05, 0.05), TOP * (j + 0.5) / rows + r.uniform(-0.035, 0.035)))
polys = voronoi2(sites, X0, X1, 0.0, TOP)
logs = []
for (cx, cz), poly in zip(sites, polys):
    top = max(p[1] for p in poly) > TOP - 1e-6
    c = Vector((sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)))
    out = []
    for p in poly:  # shrink a little for the dark gaps; the top row gets a rounded, uneven outline
        q = c + (Vector(p) - c) * 0.95
        if top and p[1] > TOP - 1e-6:
            q.y -= abs(q.x - c.x) * r.uniform(0.15, 0.6)
        if p[0] < X0 + 1e-6 or p[0] > X1 - 1e-6:
            q.x += (abs(q.y - c.y) * r.uniform(0.1, 0.5)) * (1 if p[0] < 0 else -1)
        out.append(q)
    logs.append((c, out, r.uniform(-0.045, 0.045), r.uniform(0.84, 0.92)))


def log_bm(i, ends):
    c, poly, off, ln = logs[i]
    bm = bmesh.new()
    a = [bm.verts.new((p.x, off - ln / 2, p.y)) for p in poly]
    b = [bm.verts.new((p.x, off + ln / 2, p.y)) for p in poly]
    if ends:
        bm.faces.new(a)
        bm.faces.new(b)
    else:
        for k in range(len(poly)):
            bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if ends:  # two loose faces: point them outward by hand
        for f in bm.faces:
            if (f.normal.y > 0) != (f.calc_center_median().y > off):
                f.normal_flip()
    return bm


groups = {}
for i, (c, *_rest) in enumerate(logs):
    groups.setdefault((int((sites[i][1]) / TOP * 2), min(2, int((c.x - X0) / (X1 - X0) * 3))), []).append(i)
for (row, col), ids in sorted(groups.items()):
    solids = [hull_bm([Vector((p.x, logs[i][2] + sg * logs[i][3] / 2, p.y)) for p in logs[i][1] for sg in (-1, 1)]) for i in ids]
    el = solid(s, bounds_points(solids, -0.015), "timber", "#ffe8cc", grain="y", show=log_bm(ids[0], 0), frags=solids, anchor=row == 0, hp=0.6)
    el["pieces"].clear()
    for i in ids:
        bark = r.random() < 0.55
        extra(el, log_bm(i, 0), "timber", "#c8a890" if bark else "#ffe4bc", grain="y", uv_off=(r.random(), r.random()), shade=r.uniform(0.85, 1.05))
        extra(el, log_bm(i, 1), "paint", r.choice(("#e8b878", "#f0c88c", "#dca868", "#f4d29c")), shade=r.uniform(0.88, 1.1), uv_off=(r.random(), r.random()))
        # growth rings: two smaller polygons, slightly proud of the cut face
        c, poly, off, ln = logs[i]
        o = c + Vector((r.uniform(-0.02, 0.02), r.uniform(-0.02, 0.02)))
        for k, tint, lift in ((0.62, "#cf9a5c", 0.004), (0.26, "#a06a38", 0.008)):
            bm = bmesh.new()
            for sg in (-1, 1):
                f = bm.faces.new([bm.verts.new((q.x, off + sg * (ln / 2 + lift), q.y)) for q in (o + (p - c) * k for p in poly)])
                f.normal_update()
                if f.normal.y * sg < 0:
                    f.normal_flip()
            extra(el, bm, "paint", tint, uv_off=(r.random(), r.random()))

for sg in (-1, 1):  # posts, heavier than they need to be
    s.box((0.17, 0.19, 1.33), (sg * 1.0, 0.0, 0.655), "timber", rot=(0, sg * 1.5, 0), grain="z", bev=0.03, cells=3, anchor=True, tint="#f0dcc8")
s.beam((-1.10, 0, 1.36), (1.10, 0, 1.38), 0.17, depth=0.15, bev=0.03, cells=3, tint="#f0dcc8")
# lean-to: two thatch slabs on the ridge beam, tipped to the front
ang = 13
for i, sx in enumerate((-1, 1)):
    w = 1.16
    pts = [Vector((x, y, z)) for x in (-w / 2, w / 2) for y, z in ((-0.56, -0.05), (-0.56, 0.10), (-0.48, 0.17), (0.50, 0.16), (0.53, 0.0), (-0.45, 0.0))]
    el = solid(s, pts, "thatch", m=Matrix.Translation((sx * 0.565, 0, 1.435)) @ xform(rot=(ang, sx * -1.0, 0)), bev=0.035, cells=4, uv_off=(sx * 0.29, 0.02), uv_scale=0.8, vary=0.05)
    it = [((sx * 0.565 + r.uniform(-0.52, 0.52), -0.53, 1.32), (r.uniform(-0.3, 0.3), -0.6, -0.8), r.uniform(0.07, 0.15), 0.045) for _ in range(14)]
    extra(el, spikes(it), "thatch", "#fff0c0", shade=1.0, uv_scale=0.5)
s.export(label="Woodpile")
