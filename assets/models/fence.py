"""Wattle fence: hazel rods woven around four stakes. A 3.0 m run along X that repeats at 3.0 m. About 1.05 m high."""
import math

from mathutils import Vector

from wdkit import Structure, bevel, hull_bm, tube_bm
from yardkit import bounds_points, grass_tuft, join, solid

s = Structure(seed=17)
r = s.r
STEP = 0.75  # four stakes per run, so the over-and-under weave carries on into the next run
XS = [-1.125 + i * STEP for i in range(4)]
ROWS, ROD = 8, 0.062
feet = []
for i, x in enumerate(XS):  # each stake is two pieces, so a hit can snap it at half height
    h = 1.02 + (0.07, -0.03, 0.03, -0.05)[i]
    lean = r.uniform(-0.025, 0.025)
    ring = lambda q, z, cz: [Vector((math.cos(a) * q + lean * z, math.sin(a) * q, z - cz)) for a in [k / 6 * math.tau + 0.4 for k in range(6)]]
    kw = dict(grain="z", tint="#f0d8c0", vary=0.0, uv_off=(0.13 * i, 0.2 * i))
    feet.append(solid(s, ring(0.080, -0.02, 0) + ring(0.074, 0.5, 0), "timber", at=(x, 0, 0), bev=0.0, cells=2, anchor=True, **kw))
    tip = hull_bm(ring(0.074, 0.5, 0) + ring(0.068, h - 0.13, 0) + ring(0.024, h, 0))
    bevel(tip, 0.010)
    # collides with a flat top just above the weave: a wizard who lands on pointed stakes would get wedged between them
    solid(s, ring(0.074, 0.5, 0) + ring(0.070, 0.955, 0), "timber", at=(x, 0, 0), show=tip, cells=2, **kw)


def rod(j, x0, x1, n):
    """Part of row j between x0 and x1, following the weave."""
    side = 1 if j % 2 else -1
    z = 0.13 + j * 0.105
    out = []
    for k in range(n + 1):
        x = x0 + (x1 - x0) * k / n
        sway = 0.012 * math.sin(x * math.tau / 3 * (1 + j % 3) + j * 1.9)  # same at both ends of the run
        out.append((x, side * 0.074 * math.cos((x - XS[0]) / STEP * math.pi), z + sway))
    return out


# three woven panels between the stakes, plus half a panel at each end that meets the neighbour's half
spans = [(-1.5, XS[0], 1), (XS[0], XS[1], 2), (XS[1], XS[2], 2), (XS[2], XS[3], 2), (XS[3], 1.5, 1)]
TONE = [0.80, 1.08, 0.92, 1.14, 0.86, 1.02, 0.94, 1.12]
for a, b, n in spans:
    g = 0.045  # neighbours overlap behind the stakes, so no gap shows at the bends
    rods = [tube_bm(rod(j, a if a == -1.5 else a - g, b if b == 1.5 else b + g, n), ROD * (0.9 + 0.2 * ((j * 7) % 5) / 4), 5, cap=False) for j in range(ROWS)]
    frags = [hull_bm([v.co for q in rods[j:j + 2] for v in q.verts]) for j in range(0, ROWS, 2)]
    solid(s, bounds_points(rods, -0.02), "timber", "#ffe4c0", show=join(rods), frags=frags, hp=0.5, uv_scale=1.3, uv_off=(0, 0),
          shade_fn=lambda c: TONE[max(0, min(7, round((c.z - 0.13) / 0.105)))])
for x, y, q in ((-0.95, -0.14, 0.20), (-0.30, 0.13, 0.24), (0.52, -0.15, 0.22), (1.05, -0.12, 0.17), (1.10, 0.14, 0.2)):
    grass_tuft(feet[min(range(4), key=lambda i: abs(XS[i] - x))], r, (x, y, 0), q, 7)
s.export(label="Wattle fence")
