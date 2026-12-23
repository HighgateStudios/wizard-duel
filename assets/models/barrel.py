"""Reference prop: a fat oak barrel. One element with iron hoops as detail."""
import math

from mathutils import Vector
from wdkit import Structure, lathe_bm, tube_bm

s = Structure(seed=3)
prof = [(0.31, 0.0), (0.385, 0.26), (0.41, 0.49), (0.385, 0.72), (0.31, 0.98)]
SEG = 12
pts = [Vector((r * math.cos(i / SEG * math.tau), r * math.sin(i / SEG * math.tau), z)) for r, z in prof for i in range(SEG)]
stave = [s.r.uniform(0.72, 1.12) for _ in range(SEG)]
b = s.hull(pts, "timber", bev=0.012, grain="z", cells=7, anchor=True, hp=0.6, vary=0.0, tint="#ffe2b8",
           shade_fn=lambda c: stave[int(math.atan2(c.y, c.x) / math.tau * SEG) % SEG] if abs(c.z - 0.49) < 0.47 else 0.9)
for r, z in ((0.335, 0.08), (0.404, 0.36), (0.404, 0.62), (0.335, 0.90)):
    s.detail(b, lathe_bm([(r - 0.03, z - 0.045), (r + 0.022, z - 0.04), (r + 0.022, z + 0.04), (r - 0.03, z + 0.045)], SEG, cap=False), "iron")
s.detail(b, lathe_bm([(0.31, 0.98), (0.31, 1.02), (0.265, 1.02), (0.265, 0.985)], SEG, cap=False), "timber", grain="z", tint="#e0c0a0")
s.detail(b, tube_bm([(0.12, 0.05, 0.98), (0.12, 0.05, 1.01)], 0.045, 6), "timber", tint="#c08a5a")
s.export(label="Barrel")
