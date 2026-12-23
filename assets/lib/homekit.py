"""Things inside and on houses: lamp glass with a painted flame, and simple cottage furniture.

Furniture stands on the floor (`z` is the floor's top), is made of real elements so it breaks and burns, and leaves
the middle of the room free for a duel."""
import math

import bmesh
from mathutils import Matrix, Vector
from wdkit import blob_bm, box_points, hull_bm, lathe_bm, xform

LAMP, FLAME = "#ffa63a", "#ffe6a6"
FLAME_SHAPE = ((0.0, -0.36), (0.21, -0.12), (0.03, 0.38), (-0.09, 0.13), (-0.20, -0.14))


def lamp_glass(s, el, at, w=0.21, h=0.27, k=1.0):
    """Glowing pane block that narrows to 80% at the top, with a flame painted on all four sides. `at` is its middle."""
    w, h = w * k, h * k
    # The kit bakes occlusion into glow as well, so lift it: a lamp must not dim under its own cap
    s.detail(el, hull_bm(box_points((w, w, h), (0.8, 0.8))), "glow", at=at, tint=LAMP).shade = 1.35
    tilt = math.degrees(math.atan2(w * 0.1, h))
    for i in range(4):
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((x * w * 1.25, y * h, 0)) for x, y in FLAME_SHAPE])
        m = xform(at) @ Matrix.Rotation(i * math.pi / 2, 4, "Z") @ xform((0, -w * 0.45 - 0.006, 0), (90 - tilt, 0, 0))
        s.detail(el, bm, "glow", m=m, tint=FLAME).shade = 1.6


def _at(x, y, yaw):
    base = xform((x, y, 0), (0, 0, yaw))
    return lambda u, v, w: tuple(base @ Vector((u, v, w)))


def bed(s, x, y, z, yaw=0.0, blanket="#7a5a8c"):
    """2.0 x 1.0 m, headboard toward local -X."""
    p, r = _at(x, y, yaw), (0, 0, yaw)
    s.box((1.95, 0.98, 0.30), p(0, 0, z + 0.14), "timber", rot=r, bev=0.03, cells=3)
    m = s.box((1.84, 0.88, 0.17), p(0.02, 0, z + 0.36), "cloth", rot=r, tint="#f2e4c4", bev=0.05, cells=2)
    s.detail(m, hull_bm(box_points((1.22, 0.96, 0.17), (0.94, 0.94))), "cloth", at=p(0.36, 0, z + 0.40), rot=r, tint=blanket)
    s.detail(m, hull_bm(box_points((0.36, 0.62, 0.14), (0.75, 0.8))), "cloth", at=p(-0.66, 0, z + 0.49), rot=(0, 0, yaw + 4), tint="#fff6e0")
    s.box((0.13, 1.08, 0.92), p(-1.0, 0, z + 0.45), "timber", rot=r, taper=(1, 0.82), bev=0.035, cells=2)


def table(s, x, y, z, yaw=0.0):
    """1.15 x 0.75 m on a trestle, laid for supper, with a stool."""
    p, r = _at(x, y, yaw), (0, 0, yaw)
    s.box((0.72, 0.44, 0.66), p(0, 0, z + 0.32), "timber", rot=r, taper=(0.6, 0.9), bev=0.03, cells=2)
    top = s.box((1.15, 0.75, 0.10), p(0, 0, z + 0.69), "planks", rot=r, bev=0.025, cells=3)
    s.detail(top, lathe_bm([(0.0, 0), (0.09, 0.01), (0.15, 0.05), (0.13, 0.05), (0, 0.03)], 7, cap=False), "paint", at=p(-0.28, 0.12, z + 0.74), tint="#d9a441")
    s.detail(top, blob_bm(0.085, 1, (1.3, 0.9, 0.7)), "thatch", at=p(-0.28, 0.12, z + 0.82), tint="#e8b070")
    s.detail(top, lathe_bm([(0.085, 0), (0.075, 0.03), (0.045, 0.045), (0.04, 0.16), (0.0, 0.17)], 6, cap=False), "paint", at=p(0.3, -0.05, z + 0.74), tint="#f2e4c4")
    s.detail(top, hull_bm([Vector(v) for v in ((0.028, 0, 0), (-0.02, 0.022, 0), (-0.02, -0.022, 0), (0, 0, 0.10), (0, 0, -0.03))]), "glow", at=p(0.3, -0.05, z + 0.94), tint="#ffd070").shade = 1.6
    s.box((0.36, 0.36, 0.42), p(0.05, -0.72, z + 0.20), "timber", rot=(0, 0, yaw + 20), taper=(1.12, 1.12), bev=0.03, cells=1)


def hearth(s, x, y, z, yaw=0.0):
    """Stone fireplace against a wall; its opening looks toward local -Y."""
    p, r = _at(x, y, yaw), (0, 0, yaw)
    for u in (-0.52, 0.52):
        s.box((0.34, 0.56, 0.82), p(u, 0, z + 0.40), "stone", rot=r, bev=0.05, cells=2, border=0, wobble=0.02)
    s.box((1.44, 0.62, 0.30), p(0, 0, z + 0.94), "stone", rot=r, bev=0.05, cells=3, border=0, wobble=0.02)
    back = s.box((0.74, 0.16, 0.82), p(0, 0.18, z + 0.40), "stone", rot=r, bev=0, cells=1, border=0, tint="#5a5252")
    mantel = s.box((1.60, 0.70, 0.11), p(0, -0.03, z + 1.14), "timber", rot=r, bev=0.03, cells=2)
    for i, u in enumerate((-0.12, 0.10)):
        s.detail(back, hull_bm(box_points((0.40, 0.11, 0.11))), "timber", at=p(u, -0.12, z + 0.08 + 0.02 * i), rot=(0, 0, yaw + (-24, 28)[i]), tint="#5a4038")
    for u, h, w in ((0.0, 0.40, 0.11), (-0.14, 0.27, 0.08), (0.13, 0.30, 0.09)):
        f = [Vector(v) for v in ((-w, 0, 0.05), (w, 0, 0.05), (0, -w, 0.05), (0, w * 0.6, 0.05), (-w * 1.15, 0, 0.13), (w * 1.15, 0, 0.13), (0, -w * 1.1, 0.13), (w * 0.2, 0, h))]
        s.detail(back, hull_bm(f), "glow", at=p(u, -0.13, z + 0.09), rot=r, tint="#ffa63a" if u else FLAME).shade = 1.5
    for u, h, w, c in ((-0.5, 0.24, 0.09, "#4fa39a"), (-0.26, 0.16, 0.07, "#b8503c"), (0.46, 0.20, 0.10, "#d9a441")):
        s.detail(mantel, lathe_bm([(w * 0.7, 0), (w, h * 0.45), (w * 0.55, h * 0.85), (w * 0.7, h)], 6, cap=False), "paint", at=p(u, -0.04, z + 1.19), tint=c)


def shelf(s, wall_el, x, y, z, yaw=0.0):
    """Board with jars on a wall. Goes with the wall panel it hangs on. The wall is toward local +Y."""
    p, r = _at(x, y, yaw), (0, 0, yaw)
    s.detail(wall_el, hull_bm(box_points((1.0, 0.14, 0.06))), "timber", at=p(0, 0, z), rot=r)
    for u, h, w, c in ((-0.36, 0.22, 0.07, "#f2e4c4"), (-0.14, 0.15, 0.065, "#7a9a4a"), (0.10, 0.24, 0.06, "#b8503c"), (0.34, 0.17, 0.075, "#d9a441")):
        s.detail(wall_el, lathe_bm([(w, 0), (w, h * 0.7), (w * 0.5, h)], 6), "paint", at=p(u, 0, z + 0.03), tint=c)
