"""Climbable crate stack: steps at 0.95 m and 1.85 m, 2.2 x 2.2 m. The way up to a cottage roof."""
from propkit import OCHRE, attach, crate, finish, rope_loop, throw
from mathutils import Matrix
from wdkit import Structure, blob_bm, tube_bm

s = Structure(seed=12)
H = 0.95
# Back left is the tower. Front left and back right are the first step. Front right is a small one to start from.
crate(s, (1.12, 1.12, H), (-0.52, 0.52, 0), yaw=-3, sides=("left", "back"), top=False, cells=5, w=0.15, t=0.045)
b = crate(s, (1.12, 1.12, 0.90), (-0.5, 0.52, H), yaw=6, cells=6, anchor=False, w=0.14, t=0.045, tint="#fff0d8")
c = crate(s, (1.11, 1.10, H), (-0.54, -0.55, 0), yaw=4, sides=("front", "left", "right"), cells=5, braces=2, w=0.15, t=0.045, tint="#f0dcc4")
crate(s, (1.10, 1.11, H), (0.56, 0.52, 0), yaw=-5, sides=("front", "right", "back"), cells=5, w=0.15, t=0.045)
crate(s, (0.72, 0.66, 0.50), (0.45, -0.42, 0), yaw=17, sides=("front", "right", "left"), cells=4, w=0.11, t=0.04, tint="#ffe2b4")
rope_loop(b, b["m"], 0.592, 0.592, -0.08)
rope_loop(b, b["m"], 0.592, 0.475, 0.22, axis="y")
knot = b["m"] @ Matrix.Translation((0.22, -0.615, -0.08))
attach(b, blob_bm(0.06, 1), "cloth", m=knot, tint="#ead09a")
for dx, L in ((-0.05, 0.24), (0.06, 0.3)):
    attach(b, tube_bm([(0, 0, 0), (dx, -0.03, -L * 0.5), (dx * 1.5, -0.01, -L)], [0.024, 0.024, 0.032], 5), "cloth", m=knot, tint="#ead09a")
throw(s, c, c["m"], (1.135, 1.125, H), {"front": (0.0, 1.135, (0.1, 0.24, 0.3, 0.44, 0.5, 0.56, 0.4, 0.3, 0.16)),
                                      "left": (0.0, 1.125, (0.08, 0.2, 0.34, 0.36, 0.5, 0.4, 0.3, 0.12)),
                                      "right": (0.0, 1.125, (0.16, 0.22, 0.38, 0.3, 0.2, 0.08))}, OCHRE)
finish(s, "Crates")
