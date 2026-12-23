"""Stone stairs up to the wall walk, 6.0 x 1.6 m. Ground at -X, landing at 3.6 m at +X. Either long side can go against the wall."""
from fortkit import WALK, Z, Fort, UVS, TINTS, SEAM, _bevel
from mathutils import Vector
from wdkit import Piece, box_points, hull_bm

s = Fort(seed=31)
W, N, RISE, RUN, X0 = 0.8, 11, 0.3, 0.43, -3.0
XL = X0 + N * RUN  # where the landing starts
start = lambda i: X0 + (i - 1) * RUN
OUT = 0.05  # the masonry under the treads stands out a little, and closes the gap to the wall face
# ---- masonry under the flight, in the same courses as the wall
for i, first, cuts in ((0, 4, [-0.66, 1.23]), (1, 7, [1.08]), (2, 10, [1.60]), (3, 12, [])):
    xs = [start(first) - 0.02 if first < 12 else XL - 0.02, *cuts, 3.0]
    for a, b in zip(xs, xs[1:]):
        s.stones(a, b, -W - OUT, W + OUT, Z[i], Z[i + 1], row=i, foot=(0.03, 0.03) if i == 0 else (0, 0), push=0.02, cells=5, hp=1.7,
                 anchor=i == 0)


def step(x0, x1, top, bottom, cells=3, **kw):
    """One solid tread: a worn slab with a nosing on a riser block. Its walking surface is level."""
    r = s.r
    pts = [Vector((x, y, z)) for x in (x0 - 0.03, x1 + 0.01) for y in (-W, W) for z in (bottom - 0.01, top)]
    el = s.hull(pts, "stone", bev=0, uvs=UVS, tint=SEAM, vary=0.0, cells=cells, hp=1.2, **kw)
    el["pieces"] = []
    off = (r.random(), r.random())
    split = r.uniform(-0.35, 0.35)
    riser = [Vector((x, y * (W + OUT * 0.6), z)) for x in (x0 + 0.02, x1) for y in (-1, 1) for z in (bottom - 0.01, top - 0.12)]
    for ys in ((-W - 0.03, split), (split, W + 0.03)):
        q = [Vector((x + (r.uniform(-0.02, 0.015) if x < x0 else 0), y + (0.004 if y == split else 0), z)) for x in (x0 - 0.045, x1 + 0.01) for y in ys for z in (top - 0.15, top)]
        bm = hull_bm(q)
        _bevel(bm, 0.03, ())
        pc = Piece(bm, "stone", r.choice(TINTS), uv="kit", uv_off=off, uv_scale=UVS)
        pc.shade = r.uniform(1.02, 1.12)
        el["pieces"].append(pc.place(s.base))
    bm = hull_bm(riser)
    _bevel(bm, 0.03, ())
    pc = Piece(bm, "stone", r.choice(TINTS), uv="kit", uv_off=(0, 0), uv_scale=UVS)
    el["pieces"].append(pc.place(s.base))
    return el


for i in range(1, N + 1):
    top = RISE * i
    bottom = max(z for z in Z if z <= max(0.0, top - 0.22))
    step(start(i), start(i) + RUN, top, bottom, anchor=bottom == 0)
step(XL, 3.0, WALK, Z[4], cells=4)
# ---- a low store door under the landing, on both sides, so it shows whichever side faces the village
for sg in (-1, 1):
    y = sg * (W + OUT)
    s.box((0.86, 0.12, 1.42), (2.2, y, 0.72), "boards", grain="z", anchor=True, tint="#4fa39a", cells=4, bev=0.02)
    d = s.els[-1]
    for z in (0.36, 1.08):
        s.detail(d, hull_bm(box_points((0.74, 0.05, 0.09))), "iron", at=(2.2, y + sg * 0.07, z))
    s.detail(d, hull_bm(box_points((0.08, 0.07, 0.16))), "iron", at=(2.48, y + sg * 0.08, 0.76))
    for x in (1.70, 2.70):
        s.box((0.20, 0.20, 1.52), (x, y + sg * 0.01, 0.76), "timber", anchor=True, cells=2, bev=0.03)
    s.box((1.40, 0.22, 0.24), (2.2, y + sg * 0.02, 1.60), "timber", cells=2, bev=0.035, rot=(0, sg * 1.2, 0))
for el, path, sd in ((s.els[1], [(0.2, 0.15), (0.6, 0.5)], 7),):
    s.ivy(el, path, -W - OUT - 0.02, 0.3, 5, 0.24, sd)
s.export(label="Wall stairs")
