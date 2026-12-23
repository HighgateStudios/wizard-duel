"""Crooked signpost with three painted arrow boards. Icons instead of words: a mug, a castle, a fish."""
import math

from mathutils import Matrix, Vector
from propkit import BRICK, CREAM, attach, dome, finish, lit, plate
from wdkit import Structure, bevel, box_points, hull_bm, xform

s = Structure(seed=31)
# footing: a few stones wedged around the post
s.box((0.46, 0.40, 0.24), (0.02, 0.0, 0.11), "stone", rot=(0, 0, 24), taper=(0.72, 0.72), wobble=0.035, bev=0.05, anchor=True, cells=3, hp=1.5, border=0)
P = [(0.02, 0, 0.0), (-0.05, 0.0, 0.86), (0.03, 0.0, 2.24)]
W = [0.24, 0.205, 0.17]
for i in range(2):
    a, b = Vector(P[i]), Vector(P[i + 1])
    pts = [c + Vector((sx * w / 2, sy * w / 2, dz)) for c, w, dz in ((a, W[i], -0.02 * i), (b, W[i + 1], 0)) for sx in (-1, 1) for sy in (-1, 1)]
    e = lit(s.hull(pts, "timber", grain="z", bev=0.035, anchor=i == 0, cells=3, hp=1.2), 1.3)
    if i == 0:
        attach(e, hull_bm(box_points((0.25, 0.25, 0.09))), "iron", at=(b.x, b.y, 0.85))
top = hull_bm(box_points((0.27, 0.27, 0.15), (0.25, 0.25)))
bevel(top, 0.015)
attach(e, top, "timber", at=(0.03, 0, 2.30), rot=(3, 5, 8), tint="#fff0dc").shade = 1.3


def icon(kind):
    if kind == "mug":
        return [plate([(-0.07, -0.08), (0.05, -0.08), (0.06, 0.08), (-0.08, 0.08)], 0.012),
                plate([(0.055, 0.05), (0.12, 0.04), (0.115, -0.05), (0.05, -0.05), (0.05, -0.025), (0.09, -0.025), (0.09, 0.02), (0.055, 0.025)], 0.012)]
    if kind == "castle":
        return [plate([(-0.11, -0.085), (0.11, -0.085), (0.11, 0.09), (0.06, 0.09), (0.06, 0.05), (0.025, 0.05), (0.025, 0.09), (-0.025, 0.09), (-0.025, 0.05),
                       (-0.06, 0.05), (-0.06, 0.09), (-0.11, 0.09)], 0.012)]
    return [plate([(0.14, 0.0), (0.06, 0.06), (-0.03, 0.05), (-0.09, 0.0), (-0.15, 0.065), (-0.15, -0.065), (-0.09, 0.0), (-0.03, -0.05), (0.06, -0.06)], 0.012)]


def board(z, yaw, tilt, L, tint, kind, off):
    """Arrow that points along +X before `yaw`, nailed to the front or back face of the post."""
    H, T = 0.29, 0.075
    out = [(-L * 0.42, -H / 2), (L * 0.36, -H / 2 - 0.01), (L * 0.58, 0.0), (L * 0.36, H / 2 + 0.01), (-L * 0.42, H / 2 - 0.01), (-L * 0.36, 0.0)]
    m = xform((0, 0, z), (0, 0, yaw)) @ xform((0.06, off, 0), (90, 0, 0)) @ Matrix.Rotation(math.radians(tilt), 4, "Z")
    pts = [Vector((x, y, t)) for x, y in out[:5] for t in (-T / 2, T / 2)]
    e = s.hull(pts, "boards", m=m, tint=tint, bev=0, cells=3, grain="x", hp=0.8)
    e["pieces"].clear()
    bm = plate(out, T / 2, c=0.018)  # both faces, with a swallow-tail notch
    attach(e, bm, "boards", m=m, tint=tint, uv_off=(s.r.random(), s.r.random())).shade = 1.3
    attach(e, plate([(x, -y) for x, y in reversed(out)], T / 2, c=0.018), "boards", m=m @ Matrix.Rotation(math.pi, 4, "X"), tint=tint, uv_off=(s.r.random(), s.r.random())).shade = 1.3
    for flip in (0, 1):
        k = m @ (Matrix.Rotation(math.pi, 4, "X") if flip else Matrix())
        for ic in icon(kind):
            attach(e, ic, "paint", m=k @ Matrix.Translation((L * 0.27, 0, T / 2)) @ (Matrix.Scale(-1, 4, (0, 1, 0)) if flip else Matrix()), tint=BRICK if kind == "castle" else CREAM)
    for y in (-0.08, 0.08):
        attach(e, dome(0.024, 5, 1), "iron", m=m @ (Matrix.Rotation(math.pi, 4, "X") if off > 0 else Matrix()) @ Matrix.Translation((-0.06, y, T / 2)))
    return e


board(1.93, 8, 4, 1.02, "#5fb3a9", "fish", -0.115)
board(1.58, 172, -5, 0.98, "#e8b650", "castle", 0.125)
board(1.24, -38, 5, 0.86, "#cc6a54", "mug", -0.14)
finish(s, "Signpost")
