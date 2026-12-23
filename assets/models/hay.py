"""Straw bales to climb: one in front (0.85 m), two behind, one on top (1.7 m). About 2 x 1.8 m."""
import math

from mathutils import Vector

from wdkit import Structure, tube_bm, xform
from yardkit import extra, rough_ball, solid, spikes

s = Structure(seed=9)
r = s.r
H = 0.85


def bale(at, size, rot, tint, **kw):
    """Straw box, stalks along its length, with two ropes that bite into it and loose ends sticking out.
    Built standing on end (length along local Z) so the straw texture runs lengthwise, then laid down."""
    L, y, z = size
    pts = []
    for sl in (-1, 1):  # bulging middle, tighter ends and edges
        for sx in (-1, 1):
            for sy in (-1, 1):
                pts.append(Vector((sx * z / 2 * 0.985, sy * y / 2 * 0.93, sl * L / 2 * 0.95)) + Vector([0, r.uniform(-0.03, 0.03), r.uniform(-0.03, 0.03)]))
        pts += [Vector((0, sy * y / 2 * 0.95, sl * L / 2)) for sy in (-1, 1)]
    for sy in (-1, 1):
        pts += [Vector((sx * z / 2, sy * y / 2 * 0.95, 0)) for sx in (-1, 1)] + [Vector((r.uniform(-0.06, 0.06), sy * y / 2, 0))]
    m = xform(at, rot) @ xform(rot=(0, 90, 0))
    tone = lambda c: 0.96 + 0.22 * (0.5 - c.x / z)
    e = solid(s, pts, "thatch", tint, m=m, bev=0.085, cells=5, uv_scale=0.70, uv_off=(r.random(), 0.125), shade_fn=tone, **kw)
    for a in (-0.357, 0.357):  # right on the dark seams of the straw texture
        w, h = y / 2 + 0.004, z / 2 + 0.004
        c = 0.10
        loop = [(-h, -w + c, a), (-h + c, -w, a), (h - c, -w, a), (h, -w + c, a), (h, w - c, a), (h - c, w, a), (-h + c, w, a), (-h, w - c, a), (-h, -w + c, a)]
        extra(e, tube_bm([(x, yy, zz + r.uniform(-0.012, 0.012)) for x, yy, zz in loop], 0.034, 3, cap=False), "cloth", "#e0c088", m=m, uv_scale=2.0)
    it = []
    for _ in range(30):
        f, sg, u, v = r.choice((0, 0, 1, 1, 1, 1, 1, 2)), r.choice((-1, 1)), r.uniform(-0.44, 0.44), r.uniform(-0.40, 0.44)
        along = Vector((0, 0, r.choice((-1.2, 1.2))))  # stalks lie along the bale and only lift at the tip
        p, d = {0: ((-u * z, sg * y / 2 * 0.93, v * L), along + Vector((0, sg * 0.5, 0))), 1: ((-u * z, v * y, sg * L / 2 * 0.95), Vector((0, 0, sg * 1.4))),
                2: ((-z / 2 * 0.97, u * y, v * L), along + Vector((-0.4, 0, 0)))}[f]
        it.append((p, d + Vector([r.uniform(-0.45, 0.45) for _ in range(3)]), r.uniform(0.13, 0.26), r.uniform(0.026, 0.040)))
    extra(e, spikes(it), "thatch", "#fffbe0", m=m, shade=1.2, uv_scale=0.4)
    return e


A, B = "#fffbd8", "#fff2c0"
bale((-0.10, -0.46, H / 2), (1.22, 0.86, H), (0, 0, 5), A, anchor=True)
bale((-0.50, 0.44, H / 2 + 0.01), (0.98, 0.88, H + 0.02), (0, 0, -3), B, anchor=True)
bale((0.52, 0.42, H / 2), (1.00, 0.86, H - 0.01), (0, 0, 4), A, anchor=True)
top = bale((0.06, 0.45, H * 1.5 + 0.005), (1.24, 0.84, H), (1.0, -1.0, -9), A)
# a burst corner: loose straw at the foot of the stack
c = Vector((0.74, -0.52, 0))
p = solid(s, [v.co.copy() for v in rough_ball(r, (0.46, 0.38, 0.24), 1, 0.05, flat=0.95, turn=False).verts], "thatch", B, at=c, show=rough_ball(r, (0.48, 0.40, 0.25), 2, 0.12, flat=0.95, turn=False),
          cells=3, uv_scale=0.42, anchor=True, uv_off=(0.3, 0.12), hp=0.6, shade_fn=lambda c: 0.85 + c.z)
for x, y, q, a in ((0.22, -0.10, 0.20, 40), (-0.16, -0.16, 0.17, -30), (0.10, 0.16, 0.19, 100)):
    extra(p, rough_ball(r, (q * 1.3, q, q * 0.7), 1, 0.15, turn=False), "thatch", A, at=(c.x + x, c.y + y, 0.10), rot=(8, -8, a), uv_scale=0.42, uv_off=(r.random(), 0.12))
it = []
for i in range(20):
    a, q = r.uniform(0, 6.28), r.uniform(0.15, 0.46)
    it.append((Vector((c.x + math.cos(a) * q, c.y + math.sin(a) * q * 0.8, max(0.03, 0.24 - q * 0.45))), (math.cos(a), math.sin(a), r.uniform(-0.1, 0.5)), r.uniform(0.14, 0.26), 0.04))
extra(p, spikes(it), "thatch", "#fffbe0", shade=1.2, uv_scale=0.4)
s.export(label="Straw bales")
