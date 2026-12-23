"""Robed wizard built from rigid parts. No skinning: the game rotates each part around its pivot.

Part tree (pivots in Blender space, front is -Y, left is +X):
  root > hips > skirt1 > skirt2 > skirt3
                leg_L, leg_R
                chest > head > beard1 > beard2
                               hat1 > hat2 > hat3
                        arm_L > fore_L > hand_L
                        arm_R > fore_R > hand_R > staff > staff_tip
The rest pose has the arms hanging straight down and the staff pointing forward from the right hand, so
bending the elbow 90 degrees stands the staff upright.
"""
import math

from mathutils import Matrix, Vector

from wdkit import Model, blob_bm, hull_bm, box_points, lathe_bm, tube_bm, xform

SKIN = "#eab48a"
STAFF_LEN, GRIP = 1.95, 1.0


def skeleton(m):
    P = m.part
    P("root")
    P("hips", "root", (0, 0, 0.98))
    P("skirt1", "hips", (0, 0, 0.98))
    P("skirt2", "skirt1", (0, 0, 0.68))
    P("skirt3", "skirt2", (0, 0, 0.38))
    for side, sx in (("L", 1), ("R", -1)):
        P(f"leg_{side}", "hips", (sx * 0.12, 0, 0.86))
    P("chest", "hips", (0, 0, 1.0))
    P("head", "chest", (0, -0.01, 1.52))
    P("beard1", "head", (0, -0.13, 1.55))
    P("beard2", "beard1", (0, -0.29, 1.33))
    P("hat1", "head", (0, 0.0, 1.74))
    P("hat2", "hat1", (0, 0.03, 1.98))
    P("hat3", "hat2", (0, 0.08, 2.19))
    for side, sx in (("L", 1), ("R", -1)):
        P(f"arm_{side}", "chest", (sx * 0.25, 0, 1.42))
        P(f"fore_{side}", f"arm_{side}", (sx * 0.27, 0, 1.14))
        P(f"hand_{side}", f"fore_{side}", (sx * 0.27, 0, 0.86))
    P("staff", "hand_R", (-0.27, 0, 0.80))
    tip = STAFF_LEN - GRIP - 0.10
    P("staff_tip", "staff", (-0.27, -tip, 0.80))


def ring(m, part, r, z, h, t, color, segs=14, squash=(1, 1), mat="paint", at=(0, 0, 0), rot=(0, 0, 0), flare=0.0):
    """Trim band hugging a lathe."""
    m.add(part, lathe_bm([(r - 0.01, z), (r + t, z), (r + t - flare, z + h), (r - 0.01 - flare, z + h)], segs, cap=False, squash=squash),
          mat, color, at=at, rot=rot, uv="cyl")


def robe(m, c):
    """Skirt in three overlapping tiers, torso, belt, and shoulder mantle."""
    S, sq = 14, (1, 0.86)
    tiers = [("skirt1", [(0.20, 1.03), (0.265, 0.92), (0.325, 0.62)]),
             ("skirt2", [(0.265, 0.74), (0.33, 0.60), (0.395, 0.33)]),
             ("skirt3", [(0.33, 0.45), (0.40, 0.28), (0.485, 0.03)])]
    for i, (part, prof) in enumerate(tiers):
        m.add(part, lathe_bm(prof, S, cap=False, squash=sq), "robe", c["robe"], uv="cyl", smooth=True, shade=1.0 - 0.06 * i,
              shade_fn=lambda p, a=prof[-1][1], b=prof[0][1]: 0.78 + 0.3 * (p.z - a) / (b - a))
        r, z = prof[-1]
        # inner lining, so the open hem never shows a hole
        m.add(part, lathe_bm([(r * 0.97, z + 0.01), (r * 0.6, z + 0.12)], S, cap=True, squash=sq), "robe", c["under"], uv="cyl", shade=0.45)
        ring(m, part, r, z - 0.012, 0.075, 0.016, c["trim"], S, sq, flare=0.018)
        # front stole panel
        a, b = prof[0], prof[-1]
        pts = [Vector((x * w, -(rr * sq[1]) - o, zz)) for (rr, zz), w in ((a, 0.075), (b, 0.115)) for x in (-1, 1) for o in (0.0, 0.028)]
        m.add(part, hull_bm(pts), "paint", c["stole"], bev=0.008)
        m.add(part, hull_bm(box_points((0.1, 0.02, 0.1), (0.5, 0.5))), "paint", c["trim"], rot=(0, 45, 0), scale=(0.75, 1, 0.75),
              at=(0, -b[0] * sq[1] - 0.034, b[1] + 0.15))
    m.add("chest", lathe_bm([(0.215, 0.98), (0.245, 1.10), (0.275, 1.27), (0.25, 1.41), (0.13, 1.53), (0.09, 1.56)], S, squash=(1, 0.82)),
          "robe", c["robe"], uv="cyl", smooth=True)
    m.add("chest", hull_bm([Vector((x * w, y, z)) for w, y, z in ((0.07, -0.19, 1.0), (0.10, -0.245, 1.26), (0.07, -0.20, 1.44)) for x in (-1, 1)]
                           + [Vector((0, -0.05, 1.2))]), "paint", c["stole"])
    # belt, buckle, pouch, vial
    ring(m, "chest", 0.226, 0.985, 0.09, 0.03, c["leather"], S, (1, 0.86))
    m.box("chest", (0.13, 0.05, 0.12), (0, -0.225, 1.03), "paint", c["trim"], bev=0.014)
    m.box("chest", (0.07, 0.06, 0.06), (0, -0.235, 1.03), "paint", c["leather"], bev=0.01)
    m.box("chest", (0.13, 0.09, 0.15), (0.2, -0.14, 0.95), "paint", c["leather"], rot=(0, 0, 40), taper=(0.8, 0.9), bev=0.025)
    m.add("chest", lathe_bm([(0.0, 0.86), (0.045, 0.875), (0.045, 0.94), (0.018, 0.97), (0.018, 1.0), (0, 1.0)], 7), "glow", c["glow"], at=(-0.17, -0.16, 0))
    # mantle
    m.add("chest", lathe_bm([(0.12, 1.57), (0.22, 1.52), (0.335, 1.43), (0.385, 1.30)], S, cap=False, squash=(1, 0.80)), "robe", c["mantle"],
          uv="cyl", smooth=True)
    m.add("chest", lathe_bm([(0.37, 1.31), (0.2, 1.38)], S, squash=(1, 0.8)), "robe", c["under"], uv="cyl", shade=0.5)
    ring(m, "chest", 0.385, 1.285, 0.06, 0.016, c["trim"], S, (1, 0.80), flare=0.02)


def legs(m, c):
    for side, sx in (("L", 1), ("R", -1)):
        p = f"leg_{side}"
        m.add(p, tube_bm([(sx * 0.12, 0, 0.84), (sx * 0.12, 0, 0.2)], [0.085, 0.07], 6), "robe", c["under"], uv="cyl")
        m.add(p, lathe_bm([(0.085, 0.10), (0.105, 0.33), (0.09, 0.34)], 8), "paint", c["leather"], at=(sx * 0.12, 0, 0))
        pts = [Vector((sx * 0.12 + x, y, z)) for x, y, z in ((-0.08, 0.10, 0), (0.08, 0.10, 0), (-0.085, -0.17, 0), (0.085, -0.17, 0),
               (-0.075, 0.09, 0.17), (0.075, 0.09, 0.17), (-0.05, -0.25, 0.04), (0.05, -0.25, 0.04), (0, -0.30, 0.11), (-0.06, -0.08, 0.18), (0.06, -0.08, 0.18))]
        m.add(p, hull_bm(pts), "paint", c["leather"], bev=0.015)


def hand(m, side, c, grip=False):
    """Chunky four-block hand. A gripping hand curls around the staff axis (Y)."""
    sx = 1 if side == "L" else -1
    p, x = f"hand_{side}", sx * 0.27
    m.box(p, (0.075, 0.12, 0.12), (x, 0, 0.805), "paint", c["skin"], bev=0.02)
    for i in range(4):
        y = -0.045 + i * 0.031
        ln = (0.085, 0.10, 0.095, 0.075)[i]
        if grip:
            m.box(p, (0.10, 0.030, 0.045), (x + sx * -0.035, y, 0.755), "paint", c["skin"], bev=0.01)
            m.box(p, (0.04, 0.030, 0.075), (x + sx * -0.078, y, 0.785), "paint", c["skin"], bev=0.01)
        else:
            m.box(p, (0.042, 0.029, ln), (x + sx * -0.008, y, 0.75 - ln / 2), "paint", c["skin"], rot=(0, sx * 14, 0), bev=0.01)
    m.box(p, (0.045, 0.04, 0.09), (x - sx * 0.035, -0.075, 0.785), "paint", c["skin"], rot=(28, sx * 18, 0), bev=0.012)
    ring(m, p, 0.052, 0.853, 0.035, 0.018, c["trim"], 8, at=(x, 0, 0))


def arms(m, c):
    for side, sx in (("L", 1), ("R", -1)):
        x = sx * 0.27
        m.add(f"arm_{side}", lathe_bm([(0.0, 0.06), (0.085, 0.03), (0.115, -0.04), (0.10, -0.18), (0.108, -0.31)], 9), "robe", c["robe"],
              at=(sx * 0.255, 0, 1.42), rot=(0, sx * -3, 0), uv="cyl", smooth=True)
        m.add(f"fore_{side}", lathe_bm([(0.0, 0.05), (0.095, 0.02), (0.10, -0.08), (0.165, -0.29)], 10, cap=False, squash=(0.85, 1.1)), "robe", c["robe"],
              at=(x, 0, 1.14), uv="cyl", smooth=True)
        m.add(f"fore_{side}", lathe_bm([(0.155, -0.28), (0.06, -0.18)], 10, squash=(0.85, 1.1)), "robe", c["under"], at=(x, 0, 1.14), uv="cyl", shade=0.4)
        ring(m, f"fore_{side}", 0.165, -0.30, 0.055, 0.014, c["trim"], 10, (0.85, 1.1), at=(x, 0, 1.14), flare=0.03)
        m.add(f"fore_{side}", tube_bm([(x, 0, 1.0), (x, 0, 0.84)], [0.045, 0.038], 7), "paint", c["skin"])
        hand(m, side, c, grip=side == "R")


def staff_space():
    """Local staff coordinates (Z up the shaft, 0 at the grip) to model space."""
    return xform((-0.27, 0, 0.80)) @ Matrix.Rotation(math.radians(90), 4, "X")


def shaft(m, c, tint="#c9a27c", head=0.0):
    w = staff_space()
    pts, rad = [], []
    for i in range(9):
        z = -GRIP + (STAFF_LEN - 0.34 + head) * i / 8
        pts.append((0.014 * math.sin(i * 2.1), 0.014 * math.cos(i * 1.7), z))
        rad.append(0.034 + 0.010 * (i % 2) * (0.4 if 3 <= i <= 5 else 1) + 0.006 * (i > 6))
    m.add("staff", tube_bm(pts, rad, 7), "timber", tint, m=w, grain="z")
    for z in (-GRIP + 0.03, 0.30, 0.42):
        m.add("staff", lathe_bm([(0.03, z), (0.052, z), (0.052, z + 0.05), (0.03, z + 0.05)], 8, cap=False), "paint", c["trim"], m=w)
    m.add("staff", lathe_bm([(0.0, -GRIP - 0.05), (0.035, -GRIP), (0.03, -GRIP + 0.05)], 7), "iron", m=w)
    for i in range(4):  # leather grip wrap
        m.add("staff", lathe_bm([(0.03, -0.09 + i * 0.045), (0.047, -0.085 + i * 0.045), (0.047, -0.055 + i * 0.045), (0.03, -0.05 + i * 0.045)], 8, cap=False),
              "paint", c["leather"], m=w)
    return w
