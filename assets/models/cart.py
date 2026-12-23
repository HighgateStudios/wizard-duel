"""Two-wheeled hay cart, tipped forward onto its shafts. Bed at about 0.95 m. Shafts point to +X. 3.2 x 1.7 m."""
import math

from mathutils import Matrix, Vector

from wdkit import Structure, box_points, hull_bm, tube_bm, xform
from yardkit import extra, join, rough_ball, solid, spikes, wheel

s = Structure(seed=21)
r = s.r
AX, R = -0.52, 0.64
M = Matrix.Translation((AX, 0, R)) @ Matrix.Rotation(math.radians(8.5), 4, "Y")  # cart space: origin on the axle, front end dips
P = lambda x, y, z: M @ Vector((x, y, z))
OAK, PALE = "#ffe6c8", "#fff0d8"


def bar(a, b, w, d=None, mat="timber", **kw):
    return s.beam(P(*a), P(*b), w, mat, d, **kw)


# running gear
for sg in (-1, 1):
    wheel(s, Matrix.Translation((AX, sg * 0.68, R)) @ xform(rot=(-sg * 90 + sg * 3, 0, 0)) @ Matrix.Rotation(r.uniform(0, 1), 4, "Z"), R=R - 0.022, tint=OAK)
bar((0, -0.62, 0), (0, 0.62, 0), 0.15, 0.17, bev=0.03, cells=3, tint=OAK)
for sg in (-1, 1):  # side beams rest on the axle, then bend down into the shafts
    bar((-1.06, sg * 0.40, 0.15), (1.30, sg * 0.40, 0.15), 0.12, 0.17, bev=0.03, cells=4, tint=OAK)
    a = P(1.14, sg * 0.40, 0.14)
    tip = Vector((1.60, sg * 0.35, 0.06))
    s.beam(a, tip, 0.12, "timber", 0.13, bev=0.035, cells=3, anchor=True, tint=OAK, hp=1.3)
x = 1.12
z = P(1.14, 0, 0.14).z + (x - P(1.14, 0, 0.14).x) / (1.6 - P(1.14, 0, 0.14).x) * (0.06 - P(1.14, 0, 0.14).z)
s.beam((x, -0.47, z), (x, 0.47, z), 0.10, "timber", bev=0.025, cells=2, tint=OAK)

# bed: four thick, uneven planks
y = -0.52
for i, w in enumerate((0.27, 0.24, 0.28, 0.25)):
    a, b = r.uniform(-1.12, -1.04), r.uniform(1.16, 1.26)
    s.hull(box_points((b - a, w - 0.012, 0.09), rnd=r, wobble=0.012), "planks", m=M @ xform(((a + b) / 2, y + w / 2, 0.27), (r.uniform(-1, 1), 0, 0)), bev=0.02, cells=4, tint=PALE,
           vary=0.14)
    y += w

# sides: a board, three raked stakes, and a top rail. The front corner of the near rail has lost its stake.
for sg in (-1, 1):
    s.hull(box_points((2.02, 0.08, 0.25), rnd=r, wobble=0.015), "planks", m=M @ xform((-0.02, sg * 0.51, 0.43), (-sg * 5, r.uniform(-1, 1), 0)), bev=0.022, cells=3, tint=PALE)
    for k, x in enumerate((-0.92, 0.0, 0.90)):
        bar((x, sg * 0.555, 0.20), (x + 0.02, sg * 0.605, 0.84 + r.uniform(0, 0.05)), 0.10, 0.10, bev=0.022, cells=2, tint=OAK)
    bar((-1.08, sg * 0.585, 0.76), (1.05 + 0.05 * sg, sg * 0.575, 0.74), 0.08, 0.13, bev=0.022, cells=3, tint=OAK)
tail = s.hull(box_points((0.08, 0.98, 0.34), rnd=r, wobble=0.012), "planks", grain="y", m=M @ xform((-1.05, 0, 0.47), (0, -4, 0)), bev=0.022, cells=3, tint=PALE)
for sg in (-1, 1):
    extra(tail, hull_bm(box_points((0.03, 0.09, 0.30))), "iron", m=M @ xform((-1.10, sg * 0.30, 0.47), (0, -4, 0)))

# hay: two heaps, combed toward the ground at the sides
HAY = "#fff2c4"


def heap(at, radii, n):
    # collides as a flat-topped mound, so a wizard can stand on it instead of sliding off
    pts = [Vector((math.cos(i / 8 * math.tau) * radii[0] * k, math.sin(i / 8 * math.tau) * radii[1] * k, z * radii[2])) for k, z in ((0.88, -0.2), (0.96, 0.15), (0.84, 0.62), (0.56, 0.92)) for i in range(8)]
    sh = lambda k: lambda c: k * (0.76 + 0.42 * max(0, c.z) / radii[2])
    e = solid(s, pts, "thatch", HAY, m=M @ xform(at), show=rough_ball(r, radii, 2, 0.07, flat=0.75, turn=False), cells=6, uv_scale=0.42, uv_off=(0.1, 0.10), shade_fn=sh(1), hp=0.8)
    for i in range(9):  # tousled lumps, each combed its own way
        a = i * 2.4 + r.uniform(-0.3, 0.3)
        q, h = r.uniform(0.17, 0.29), r.uniform(0.08, 0.85)
        k = math.sqrt(1 - h * h) * 0.84
        extra(e, rough_ball(r, (q * 1.25, q, q * 0.7), 1, 0.15, turn=False), "thatch", HAY, uv_scale=0.42, uv_off=(r.random(), 0.12), shade_fn=sh(r.uniform(0.9, 1.1)),
              m=M @ xform((at[0] + math.cos(a) * radii[0] * k, at[1] + math.sin(a) * radii[1] * k, at[2] + radii[2] * h * 0.88), (r.uniform(-20, 20), r.uniform(-20, 20), math.degrees(a) + 90)))
    it = []
    for i in range(n):
        a, h = r.uniform(0, 6.28), r.uniform(0.0, 0.9)
        d = Vector((math.cos(a), math.sin(a), 0))
        k = math.sqrt(1 - h * h) * 0.92
        it.append(((d.x * radii[0] * k, d.y * radii[1] * k, radii[2] * h), d + Vector((r.uniform(-0.6, 0.6), r.uniform(-0.6, 0.6), r.uniform(-0.8, 0.6))), r.uniform(0.16, 0.30), r.uniform(0.035, 0.055)))
    extra(e, spikes(it), "thatch", "#fffbe0", m=M @ xform(at), shade=1.2, uv_scale=0.42)
    return e


heap((-0.52, 0.02, 0.40), (0.62, 0.55, 0.80), 22)
heap((0.18, -0.03, 0.36), (0.55, 0.50, 0.48), 16)
s.export(label="Hay cart")
