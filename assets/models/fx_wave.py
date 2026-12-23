"""The water wizard's wave: a curling wall of water. U runs across, V runs from the back slope over the lip to the front."""
import math

import bmesh
from wdkit import Model

m = Model()
m.part("root")
# (forward, height) from the back foot, over the crest, around the lip, down the face
PROF = [(-2.3, 0.0), (-1.6, 0.42), (-0.95, 1.05), (-0.35, 1.70), (0.15, 2.08), (0.62, 2.12), (0.95, 1.88), (1.02, 1.55),
        (0.80, 1.38), (0.52, 1.42), (0.34, 1.20), (0.30, 0.78), (0.46, 0.34), (0.85, 0.0)]
W, NU = 5.2, 22
bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")
grid = []
for i in range(NU + 1):
    u = i / NU
    s = math.sin(math.pi * u)
    h = 0.28 + 0.72 * s ** 0.6
    row = []
    for k, (f, z) in enumerate(PROF):
        bow = -0.9 * (abs(u - 0.5) * 2) ** 2.2
        row.append((bm.verts.new(((u - 0.5) * W, -(f * (0.55 + 0.45 * h) + bow), z * h)), (u, k / (len(PROF) - 1))))
    grid.append(row)
for a, b in zip(grid, grid[1:]):
    for k in range(len(PROF) - 1):
        q = [a[k], b[k], b[k + 1], a[k + 1]]
        f = bm.faces.new([v for v, _ in q])
        f.smooth = True
        for lp, (_, t) in zip(f.loops, q):
            lp[uv].uv = t
pc = m.add("root", bm, "glow", uv="keep", smooth=True)
m.export(ao=False, label="Wave")
