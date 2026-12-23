"""Rounded hedge clump with a few pale blossoms. About 1.4 m across, 1.0 m high."""
from mathutils import Vector

from wdkit import Structure, blob_bm
from yardkit import clump, extra

s = Structure(seed=23)
r = s.r
MID, SUN, DEEP = "#ffffb4", "#ffec84", "#ecffd0"
kw = dict(uv_scale=1.15, droop=0.0, tuft_len=0.17)
a = clump(s, (-0.30, 0.02, 0.31), (0.46, 0.56, 0.42), DEEP, MID, lumps=8, tufts=15, flat=0.25, anchor=True, lo=-0.6, cells=7, **kw)
b = clump(s, (0.34, -0.06, 0.28), (0.44, 0.52, 0.39), MID, SUN, lumps=8, tufts=15, flat=0.25, anchor=True, lo=-0.6, cells=7, **kw)
c = clump(s, (-0.01, 0.02, 0.64), (0.54, 0.50, 0.39), MID, SUN, lumps=9, tufts=18, flat=0.3, lo=-0.3, cells=7, **kw)
for el, n in ((a, 4), (b, 5), (c, 7)):
    for i, (at, d, q) in enumerate(el["seats"][-n:]):
        e = (d + Vector((r.uniform(-0.4, 0.4), r.uniform(-0.4, 0.4), 0.35))).normalized()
        extra(el, blob_bm(r.uniform(0.04, 0.058), 1, (1, 1, 0.75), 0.1, i), "paint", ("#fff4dc", "#ffe08a", "#f6b8c8")[i % 3], at=at + e * q * 0.86)
s.export(label="Bush")
