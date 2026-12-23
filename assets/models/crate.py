"""One market crate, 0.95 m. A step up to anything at 1.9 m."""
from propkit import crate, finish
from wdkit import Structure

s = Structure(seed=5)
crate(s, (0.98, 0.98, 0.95), (0, 0, 0), yaw=2, cells=8, hp=1.1, w=0.15, t=0.055, nails=("front", "right", "back", "left"))
finish(s, "Crate")
