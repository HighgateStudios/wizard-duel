"""Town wall, plain segment, 4.0 m. Timber-laced masonry with a planked repair in the walk. Tiles along X."""
from fortkit import BACK, EDGE, FACE, FOOT, PAR, UPPER, WALK, Fort

s = Fort(seed=11)
H = 2.0
# Village face, and behind it a tougher second leaf, so a breach takes more than one hit. The foot is solid.
s.course(0, [-H, -0.66, 0.37, H], -FACE, FACE, H, foot=(0.05, 0.05), cells=5, hp=FOOT)
s.course(1, [-H, -1.41, -0.41, 1.08, H], -FACE, 0.05, H)
s.course(1, [-H, 0.37, H], 0.03, FACE, H, hp=BACK)
s.course(2, [-H, -0.37, 0.61, H], -FACE, -0.10, H)
s.course(2, [-H, -0.37, H], -0.12, FACE, H, hp=BACK)
s.course(3, [-H, -0.60, 0.25, 1.23, H], -FACE, 0.05, H, hp=UPPER)
s.course(3, [-H, 0.25, H], 0.03, FACE, H, hp=BACK)
s.slab(-H, -0.89, half=H)
s.slab(0.50, H, half=H)
s.parapet([-H, 0.50, H], half=H)
s.merlon(-1.02)
s.merlon(0.98, w=1.12, stone=(1, 3))
# The missing paving stone was replaced with planks on joists
s.flush(s.box((1.46, EDGE + PAR + 0.02, 0.13), (-0.195, (PAR - EDGE) / 2, WALK - 0.065), "planks", grain="y", wobble=0.0, bev=0.025, cells=4))
for x in (-0.62, 0.22):
    s.flush(s.box((0.26, EDGE + PAR + 0.10, 0.30), (x, (PAR - EDGE) / 2 - 0.05, 3.335), "timber", wobble=0.008, bev=0.035, cells=2))
# Timber lacing on the village face. It looks proud of the stones, but its collision is flush with them
y = -EDGE + 0.08
for x in (-1.41, 1.08):
    s.flush(s.box((0.36, 0.28, 3.24), (x, y, 1.61), "timber", taper=(0.88, 1), anchor=True, bev=0.045, wobble=0.012))
s.flush(s.beam((-1.36, y - 0.01, 0.5), (1.04, y - 0.01, 2.9), 0.17, depth=0.28, cells=3))
s.export(label="Town wall")
