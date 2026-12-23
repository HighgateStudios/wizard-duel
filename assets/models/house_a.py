"""Reference house: a small thatched cottage. Three bays by two, about 5.4 x 4.4 m."""
import homekit as home
import housekit as hk
from wdkit import Structure, blob_bm, box_points, hull_bm, tube_bm

s = Structure(seed=7)
X, Y, Z0, H = 2.6, 2.1, 0.42, 2.55
hk.frame(s, -X, X, -Y, Y, Z0, H, 3, 2, shutter="#4fa39a", bays={
    ("front", 0): "window", ("front", 1): "door", ("front", 2): "brace-",
    ("right", 0): "brace", ("right", 1): "window",
    ("back", 0): "brace", ("back", 1): "window", ("back", 2): "brace-",
    ("left", 0): "solid", ("left", 1): "solid"})
hk.gable_roof(s, -X, X, -Y, Y, Z0 + H, 2.0, over=0.62, gable=0.5, nx=3, ny=2, thick=0.4)
hk.chimney(s, -X - 0.52, 0.5, 5.5)
# doorstep, hanging lantern, flower box
s.box((1.7, 0.7, 0.2), (0, -Y - 0.55, 0.1), "stone", anchor=True, hp=3, bev=0.05, cells=3, border=0)
arm = s.beam((0.95, -Y - 0.1, 2.5), (0.95, -Y - 0.75, 2.62), 0.09, cells=1)
s.detail(arm, tube_bm([(0.95, -Y - 0.68, 2.6), (0.95, -Y - 0.68, 2.36)], 0.015, 4), "iron")
home.lamp_glass(s, arm, (0.95, -Y - 0.68, 2.22), 0.20, 0.25)
for z in (2.08, 2.36):
    s.detail(arm, hull_bm(box_points((0.27, 0.27, 0.05))), "iron", at=(0.95, -Y - 0.68, z))
fb = s.box((1.15, 0.26, 0.24), (-1.73, -Y - 0.42, 1.33), "planks", cells=2, bev=0.02, tint="#c89a70")
for i in range(6):
    x = -2.2 + i * 0.19
    s.detail(fb, blob_bm(0.12, 1, noise=0.15, seed=i), "leaf", at=(x, -Y - 0.43, 1.5))
    s.detail(fb, blob_bm(0.06, 1, seed=i), "paint", at=(x + 0.05, -Y - 0.5, 1.6 + 0.03 * (i % 3)), tint=["#e8483a", "#ffd24a", "#f06a9a"][i % 3])
# inside: fire on the chimney wall, bed in the back corner, supper by the front window
home.hearth(s, -X + 0.42, 0.5, 0.12, 90)
home.bed(s, 1.55, 1.38, 0.12, 180, blanket="#4fa39a")
home.table(s, -1.45, -1.12, 0.12, 0)
s.deform = hk.wonk(2 * X, Z0 + H + 2.0, flare=0.045, sag=0.13, lean=0.012)
s.export(label="Cottage")
