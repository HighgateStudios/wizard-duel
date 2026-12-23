"""First-person hands, sleeves, and staff heads. Shared by fp_blue, fp_red, and (for the brazier) wizard_red.

Space: the eye is at the origin looking along +Y, X right, Z up, 58 degrees vertical field of view, 16:9.
`screen(x, y, depth)` turns a screen position (-1..1 both ways) into a point in that space.

Hands are built in a canonical frame: X across the palm (the thumb is at -X on a right hand, +X on a left one),
Y along the fingers, Z out of the back of the hand. A gripping hand has the staff running along X through the origin.
"""
import math

import wdkit
from mathutils import Matrix, Vector
from wdkit import Model, blob_bm, bmesh, hull_bm, lathe_bm, tube_bm

HALF_H = math.tan(math.radians(29))
HALF_W = HALF_H * 16 / 9


def screen(x, y, depth):
    return Vector((x * HALF_W * depth, depth, y * HALF_H * depth))


def basis(x, y, z, at=(0, 0, 0)):
    """Matrix whose columns are the given axes."""
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(at)
    return m


def _hand_scale_ao(bms, ground=True, dist=0.12, rays=20, strength=0.6, dirt=0.0):
    """make_ao with a ray start and reach that suit fingers instead of houses."""
    verts, polys = [], []
    for bm in bms:
        n = len(verts)
        bm.verts.index_update()
        verts += [v.co.copy() for v in bm.verts]
        polys += [[n + v.index for v in f.verts] for f in bm.faces]
    tree = wdkit.BVHTree.FromPolygons(verts, polys)
    ga = math.pi * (3 - math.sqrt(5))
    dirs = [Vector((math.sqrt(1 - z * z) * math.cos(ga * i), math.sqrt(1 - z * z) * math.sin(ga * i), z))
            for i in range(rays) for z in [0.15 + 0.83 * (i + 0.5) / rays]]
    cache = {}

    def ao(p, n):
        key = (*[round(v, 4) for v in p], *[round(v, 1) for v in n])
        if key not in cache:
            q, o, occ = n.to_track_quat("Z", "Y"), p + n * 0.004, 0.0
            for d in dirs:
                hit = tree.ray_cast(o, q @ d, dist)
                if hit[0] is not None:
                    occ += 1 - (hit[3] / dist) * 0.8
            cache[key] = 1 - strength * min(1.0, occ / rays * 1.3)
        return cache[key]
    return ao


def fp_model(pivot_r, wrist_r, grip, tip, pivot_l, wrist_l, seed=1):
    wdkit.make_ao = _hand_scale_ao
    m = Model(seed=seed)
    m.part("root")
    m.part("arm_R", "root", pivot_r)
    m.part("hand_R", "arm_R", wrist_r)
    m.part("staff", "hand_R", grip)
    m.part("staff_tip", "staff", tip)
    m.part("arm_L", "root", pivot_l)
    m.part("hand_L", "arm_L", wrist_l)
    return m


# ---------------------------------------------------------------- shapes

def sweep_bm(path, w, h, side, segs=10, e=0.8, cap=True):
    """Soft-cornered section swept along a path. w and h are half sizes along `side` and across it.
    A zero half size closes that end in a point. e below 1 makes the section boxier."""
    path, bm, rings = [Vector(p) for p in path], bmesh.new(), []
    side = Vector(side)
    f = lambda v: math.copysign(abs(v) ** e, v)
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        u = (side - t * side.dot(t)).normalized()
        v = t.cross(u)
        if w[i] < 1e-5:
            rings.append([bm.verts.new(p)])
        else:
            rings.append([bm.verts.new(p + u * w[i] * f(math.cos(k / segs * math.tau)) + v * h[i] * f(math.sin(k / segs * math.tau))) for k in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            q = [x for k, x in enumerate(q) if x not in q[:k]]
            if len(q) > 2:
                bm.faces.new(q)
    if cap:
        for r in (rings[0], rings[-1]):
            if len(r) > 2:
                bm.faces.new(r)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def face_to(bm, want):
    """Turn every face of an open surface toward want(face center). Open shapes have no inside for Blender to guess."""
    bm.normal_update()
    bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.dot(Vector(want(f.calc_center_median()))) < 0])
    bm.normal_update()
    return bm


def along(a, b, t):
    return Vector(a).lerp(Vector(b), t)


def finger(m, part, M, joints, side, r, c, nail=None, segs=10, root=None):
    """One finger through four joints (knuckle, two joints, tip). Bulges at the joints, narrows between them.
    root = [(point, half width, half height), ...] continues it into the palm (the ball of the thumb)."""
    j = [Vector(p) for p in joints]
    back = (j[0] - j[1]).normalized() * r
    path = [j[0] + back, along(j[0], j[1], 0.42), along(j[0], j[1], 0.80), along(j[1], j[2], 0.08), along(j[1], j[2], 0.55),
            along(j[1], j[2], 0.97), along(j[2], j[3], 0.55), along(j[2], j[3], 0.88), j[3]]
    k = [1.02, 0.98, 1.03, 1.08, 0.92, 0.99, 0.95, 0.74, 0.34]
    w, h = [r * v for v in k], [r * v * 0.98 for v in k]
    if root:
        path, w, h = [Vector(p) for p, _, _ in root] + path[1:], [a for _, a, _ in root] + w[1:], [b for _, _, b in root] + h[1:]
    m.add(part, sweep_bm(path, w, h, side, segs), "paint", c["skin"], m=M, smooth=True)
    if nail:
        t = (j[3] - j[2]).normalized()
        u = (Vector(side) - t * Vector(side).dot(t)).normalized()
        up = u.cross(t)
        if up.dot(Vector(nail)) < 0:
            up = -up
        o = along(j[2], j[3], 0.66) + up * r * 0.62
        pts = [o + t * y * r + u * x * r + up * z * r for x, y, z in
               ((-0.40, -0.45, 0.42), (0.40, -0.45, 0.42), (-0.62, -0.30, 0.24), (0.62, -0.30, 0.24), (-0.62, 0.45, 0.20), (0.62, 0.45, 0.20), (-0.36, 0.55, 0.32), (0.36, 0.55, 0.32),
                (0, 1.05, 0.02), (-0.36, 0.92, 0.0), (0.36, 0.92, 0.0), (-0.45, -0.3, -0.3), (0.45, -0.3, -0.3), (-0.45, 0.6, -0.3), (0.45, 0.6, -0.3))]
        m.add(part, hull_bm(pts), "paint", c["nail"], m=M)


def finger_ring(m, part, M, a, b, r, c, gem=(0, 0, 1), stone=True):
    """Fat band around the bone from a to b, with a glowing stone on the `gem` side."""
    a, b, g = Vector(a), Vector(b), Vector(gem)
    t = (b - a).normalized()
    u = (g - t * g.dot(t)).normalized()
    R = basis(u.cross(t), u, t, along(a, b, 0.50)) if (u.cross(t)).cross(u).dot(t) > 0 else basis(t.cross(u), u, t, along(a, b, 0.50))
    m.add(part, lathe_bm([(r * 0.8, -0.0065), (r * 1.22, -0.005), (r * 1.22, 0.005), (r * 0.8, 0.0065)], 8, cap=False), "paint", c["trim"], m=M @ R, smooth=True)
    if not stone:
        return
    m.add(part, blob_bm(0.0118, 1, (0.9, 0.75, 1.0)), "paint", c["trim"], m=M @ R @ Matrix.Translation((0, r * 1.18, 0)))
    m.add(part, blob_bm(0.0090, 1, (0.95, 0.8, 1.05)), "glow", c["glow"], m=M @ R @ Matrix.Translation((0, r * 1.18 + 0.0062, 0)))


def knuckle(m, part, M, p, r, c):
    m.add(part, blob_bm(r, 1, (1.05, 1.35, 0.62)), "paint", c["flush"], m=M @ Matrix.Translation(p), smooth=True)


def fist(m, part, M, side, r_staff, c, forearm):
    """Hand closed around a staff that runs along X through the origin. `forearm` is the direction from the
    wrist to the elbow, in the hand's own frame. Returns the wrist position in that frame."""
    sx = -1 if side == "R" else 1  # thumb side
    polar = lambda deg, r: (math.sin(math.radians(deg)) * r, math.cos(math.radians(deg)) * r)  # 0 = back of the hand, 90 = ahead
    zc = r_staff + 0.021
    # palm, thick at the heel
    m.add(part, sweep_bm([(0, -0.082, zc), (0, -0.055, zc), (0, -0.015, zc + 0.002), (0, 0.020, zc + 0.001), (0, 0.040, zc - 0.006)],
                         [0.036, 0.046, 0.056, 0.060, 0.050], [0.023, 0.025, 0.023, 0.020, 0.010], (1, 0, 0), 12, 0.72), "paint", c["skin"], m=M, smooth=True)
    m.add(part, blob_bm(0.026, 1, (0.9, 1.25, 0.75)), "paint", c["skin"], m=M @ Matrix.Translation((-sx * 0.034, -0.042, zc - 0.012)), smooth=True)
    for i, (x, r, k) in enumerate(((0.0445, 0.0155, 1.0), (0.0145, 0.0162, 1.04), (-0.0155, 0.0152, 1.0), (-0.0435, 0.0132, 0.93))):
        rr = r_staff + r
        a = [(38, rr + 0.014), (92, rr * 1.13 * k), (148, rr * 1.10), (203 - i * 4, rr * 0.99)]
        js = [Vector((sx * (x + 0.002 * n), *polar(d, q))) for n, (d, q) in enumerate(a)]
        finger(m, part, M, js, (1, 0, 0), r, c, nail=(0, -0.3, -1))
        knuckle(m, part, M, js[0] + Vector((0, 0, r * 0.55)), r * 0.85, c)
        if i == 1:
            finger_ring(m, part, M, js[1], js[2], r, c, gem=(0, 0.75, -0.65), stone=False)
    # thumb comes around the other way and locks over the first finger
    r = 0.0168
    js = [Vector((sx * 0.036, -0.050, zc - 0.010)), Vector((sx * 0.061, *polar(-88, r_staff + r * 1.45))), Vector((sx * 0.072, *polar(-142, r_staff + r * 1.30))),
          Vector((sx * 0.070, *polar(-206, r_staff + r * 1.02)))]
    finger(m, part, M, js, (1, 0, 0), r, c, nail=(0, -0.2, -1), root=[((sx * 0.008, -0.078, zc - 0.003), 0.015, 0.013), ((sx * 0.020, -0.067, zc - 0.008), 0.024, 0.021),
           ((sx * 0.034, -0.057, zc - 0.015), 0.0225, 0.0225)])
    # wrist
    w = Vector((0, -0.074, zc))
    f = Vector(forearm).normalized()
    m.add(part, sweep_bm([w + Vector((0, 0.03, 0)), w, w + f * 0.05, w + f * 0.12, w + f * 0.20], [0.040, 0.036, 0.034, 0.038, 0.042], [0.024, 0.026, 0.027, 0.031, 0.036], (1, 0, 0), 12), "paint", c["skin"],
          m=M, smooth=True)
    return w


def open_hand(m, part, M, side, c, forearm, curl=1.0, spread=1.0, claw=0.0):
    """Open casting hand. The wrist is at the origin. curl bends the fingers, claw bends only their ends."""
    sx = -1 if side == "R" else 1
    m.add(part, sweep_bm([(0, -0.018, 0), (0, 0.010, 0), (0, 0.045, 0.002), (0, 0.080, 0.003), (0, 0.098, 0.0)],
                         [0.032, 0.037, 0.050, 0.058, 0.048], [0.022, 0.0225, 0.021, 0.018, 0.010], (1, 0, 0), 12, 0.72), "paint", c["skin"], m=M, smooth=True)
    m.add(part, blob_bm(0.022, 1, (0.9, 1.4, 0.75)), "paint", c["skin"], m=M @ Matrix.Translation((-sx * 0.030, 0.034, -0.011)), smooth=True)
    rows = [  # x, y, radius, bone lengths, spread, curls
        (0.0435, 0.088, 0.0152, (0.050, 0.034, 0.028), 13, (4, 16, 14)),
        (0.0145, 0.094, 0.0160, (0.056, 0.038, 0.030), 3, (9, 20, 16)),
        (-0.0150, 0.090, 0.0150, (0.052, 0.035, 0.028), -8, (18, 27, 20)),
        (-0.0425, 0.080, 0.0132, (0.042, 0.028, 0.025), -20, (24, 32, 24))]
    for i, (x, y, r, ln, sp, cu) in enumerate(rows):
        a, p = math.radians(sp * spread) * sx, Vector((sx * x, y, 0.004 if i in (1, 2) else 0.0))
        side_v = Vector((math.cos(a), -math.sin(a), 0))
        js, bend = [p], 0.0
        for n, (l, q) in enumerate(zip(ln, cu)):
            bend += math.radians(q * curl + (claw if n else -claw * 0.35))
            d = Vector((math.sin(a) * math.cos(bend), math.cos(a) * math.cos(bend), -math.sin(bend)))
            js.append(js[-1] + d * l)
        finger(m, part, M, js, side_v, r, c, nail=(0, 0, 1))
        knuckle(m, part, M, js[0] + Vector((0, -0.003, r * 0.62)), r * 0.86, c)
        m.add(part, tube_bm([js[0] + Vector((0, -0.004, r * 0.7)), (js[0].x * 0.72, y - 0.036, 0.0185), (js[0].x * 0.45, y - 0.066, 0.0165)], [0.0062, 0.0052, 0.002], 5), "paint", c["skin"],
              m=M, smooth=True)  # tendon
        if i == 1:
            finger_ring(m, part, M, js[0], js[1], r, c)
    r = 0.0166
    js = [Vector((sx * 0.026, 0.016, -0.008)), Vector((sx * 0.064, 0.044, -0.020)), Vector((sx * 0.088, 0.074, -0.027)), Vector((sx * 0.098, 0.106, -0.032 - claw * 0.02))]
    finger(m, part, M, js, (0.5, -sx * 0.45, 0.75), r, c, nail=(sx * 0.55, -0.3, 0.8), root=[((sx * 0.012, -0.012, -0.006), 0.014, 0.014), ((sx * 0.020, 0.004, -0.008), 0.022, 0.023),
           ((sx * 0.031, 0.018, -0.011), 0.0215, 0.0225)])
    f = Vector(forearm).normalized()
    m.add(part, sweep_bm([(0, 0.02, 0), (0, -0.006, 0), f * 0.05, f * 0.12, f * 0.20], [0.036, 0.034, 0.033, 0.038, 0.042], [0.022, 0.0235, 0.026, 0.031, 0.036], (1, 0, 0), 12), "paint",
          c["skin"], m=M, smooth=True)


# ---------------------------------------------------------------- sleeves

def sleeve(m, part, wrist, elbow, c, start=0.066, cuff=0.090, mid=0.074, end=0.098, droop=0.030, folds=5, teeth=None, segs=20, extra=0.14, band=0.017, wrap=True, phase=0.6):
    """Wide robe sleeve from the wrist past the elbow. `teeth` (0..1 per segment) cuts the hem into points.
    Returns the sleeve matrix: Z runs from the wrist to the elbow, X is up."""
    wrist, elbow = Vector(wrist), Vector(elbow)
    z = (elbow - wrist).normalized()
    x = (Vector((0, 0, 1)) - z * z.z).normalized()
    M, L = basis(x, z.cross(x), z, wrist), (elbow - wrist).length
    amp = 0.018 if teeth else 0.0

    def warp(bm, hem=0.0):
        """Folds, sag toward the ground, and the cut hem. hem = 1 for pieces that follow the hem exactly."""
        for v in bm.verts:
            a, r, k = math.atan2(v.co.y, v.co.x), math.hypot(v.co.x, v.co.y), v.co.z
            open_ = max(0.0, 1 - (k - start) / 0.20)
            f = 1 + (0.030 + 0.045 * (1 - open_)) * math.cos(folds * a + phase + 5 * k) + 0.02 * math.cos(2 * a + 1 + 9 * k)
            v.co.x, v.co.y = v.co.x * f, v.co.y * f
            low = max(0.0, -math.cos(a)) * min(1.0, r / 0.08)
            v.co.x -= droop * open_ ** 1.5 * low
            if teeth:
                i = round((a / math.tau) * segs) % segs
                near = max(0.0, 1 - (k - start) / (0.10 if hem == 0 else 1e9)) if hem == 0 else 1.0
                v.co.z -= amp * teeth[i] * near * min(1.0, r / 0.06)
        return bm

    prof = [(cuff, start), (cuff * 0.95, start + 0.035), (cuff * 0.87, start + 0.09), (mid, start + 0.17), (mid * 1.12, L * 0.75), (end, L + 0.02), (end * 0.6, L + extra)]
    bm = face_to(warp(lathe_bm(prof, segs, cap=False)), lambda p: (p.x, p.y, 0))
    m.add(part, bm, "robe", c["robe"], m=M, uv="cyl", smooth=True, uv_scale=1.6)
    lining = warp(lathe_bm([(cuff * 0.915, start - 0.005), (cuff * 0.80, start + 0.06), (0.040, start + 0.15)], segs, cap=False))
    face_to(lining, lambda p: (-p.x, -p.y, 0))
    m.add(part, lining, "robe", c["under"], m=M, uv="cyl", smooth=True, shade=0.6)
    m.add(part, warp(lathe_bm([(cuff * 0.92, start - 0.004), (cuff + 0.008, start - 0.006), (cuff + 0.009, start + band), (cuff * 0.93, start + band + 0.003)], segs, cap=False), 1.0), "paint", c["trim"], m=M, uv="cyl", smooth=True)
    q = start + band + 0.016
    m.add(part, warp(lathe_bm([(cuff * 0.90, q), (cuff * 0.96 + 0.006, q + 0.004), (cuff * 0.90, q + 0.010)], segs, cap=False), 1.0), "paint", c["trim"], m=M, uv="cyl", shade=0.9)
    if wrap:  # leather wraps on the wrist, inside the sleeve
        for i in range(2):
            q = 0.036 + i * 0.026
            m.add(part, lathe_bm([(0.030, q - 0.014), (0.0430 + 0.002 * i, q - 0.012), (0.0440 + 0.002 * i, q + 0.010), (0.030, q + 0.014)], 10, cap=False, squash=(0.92, 1.06)), "paint", c["leather"],
                  m=M @ Matrix.Rotation(math.radians((-5, 6, -3)[i]), 4, "X"), smooth=True, shade=1.0 - 0.08 * (i % 2))
    return M


# ---------------------------------------------------------------- staff heads (Z runs up the shaft, 0 at the middle of the head)

def brazier(m, shaft, tip, w, c, s=1.0, claws=4, turn=0.3):
    """Clawed iron cage with a burning ember. w places it, s scales it."""
    w = w @ Matrix.Scale(s, 4)
    m.add(shaft, lathe_bm([(0.026, -0.235), (0.050, -0.225), (0.054, -0.200), (0.036, -0.180), (0.040, -0.140), (0.070, -0.105), (0.076, -0.078), (0.060, -0.066), (0.0, -0.070)], 8, cap=False), "iron",
          "#8a7a78", m=w)
    m.add(shaft, lathe_bm([(0.060, -0.104), (0.086, -0.100), (0.086, -0.080), (0.060, -0.076)], 8, cap=False), "paint", c["trim"], m=w)
    m.add(shaft, lathe_bm([(0.030, -0.214), (0.060, -0.212), (0.060, -0.192), (0.030, -0.188)], 8, cap=False), "paint", c["trim"], m=w)
    for i in range(claws):
        R = Matrix.Rotation(turn + i / claws * math.tau, 4, "Z")
        k = 1.0 + 0.10 * math.sin(i * 2.3)
        path = [(0.050, 0, -0.120), (0.118, 0, -0.072), (0.152, 0, 0.005), (0.146, 0, 0.070 * k), (0.112, 0, 0.128 * k), (0.066, 0, 0.165 * k), (0.030, 0, 0.176 * k)]
        m.add(shaft, sweep_bm(path, [0.024, 0.030, 0.027, 0.024, 0.020, 0.013, 0], [0.020, 0.024, 0.022, 0.020, 0.017, 0.011, 0], (0, 1, 0), 5, 1.0), "iron", "#8a7a78", m=w @ R)
        m.add(shaft, sweep_bm([(0.150, 0, 0.012), (0.182, 0, 0.034), (0.200, 0, 0.074)], [0.018, 0.013, 0], [0.018, 0.013, 0], (0, 1, 0), 4, 1.0), "iron", "#8a7a78", m=w @ R)  # barb
    m.add(tip, blob_bm(0.084, 1, (1, 1, 1.05), noise=0.06, seed=4), "glow", c["glow"], m=w)
    for i, (lon, lat, k) in enumerate(((20, -38, 1.0), (95, -22, 0.85), (165, -45, 1.05), (235, -15, 0.9), (300, -30, 1.0), (55, 28, 0.62), (200, 32, 0.66), (330, 22, 0.55))[:7]):  # crust
        a, b = math.radians(lon), math.radians(lat)
        d = Vector((math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)))
        q = d.to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Rotation(i * 1.3, 4, "Z")
        pts = [Vector((math.cos(t) * r_ * 0.036 * k * (1.0 + 0.32 * math.sin(i * 1.7 + n * 2.6)), math.sin(t) * r_ * 0.030 * k, z))
               for z, r_ in ((0.062, 1.0), (0.089, 0.62)) for n, t in enumerate([j / 5 * math.tau for j in range(5)])]
        m.add(tip, hull_bm(pts), "paint", "#3a2220", m=w @ q)
    for x, y, h, b, col in ((0.0, 0.0, 0.250, 0.040, c["flame"]), (0.036, 0.022, 0.170, 0.028, c["glow"]), (-0.036, 0.012, 0.185, 0.030, c["glow"]), (0.004, -0.038, 0.160, 0.028, c["flame"]))[:3]:  # tongues of flame
        m.add(tip, sweep_bm([(x, y, 0.040), (x * 1.25, y * 1.25, 0.075), (x * 1.1 + 0.012, y * 1.1, 0.075 + (h - 0.075) * 0.5), (x * 0.7 - 0.010, y * 0.7, h)],
                            [b * 0.8, b, b * 0.55, 0], [b * 0.8, b, b * 0.55, 0], (1, 0, 0), 6, 1.0), "glow", col, m=w)


def wave_crook(m, shaft, tip, w, c, s=1.0, tint="#b9d2dc"):
    """The water staff: driftwood that breaks like a wave around an orb."""
    w = w @ Matrix.Scale(s, 4)
    pts, rad = [(0, 0, -0.262), (-0.004, 0, -0.215), (0.018, 0, -0.176), (0.062, 0, -0.146)], [0.040, 0.045, 0.047, 0.045]
    for i in range(14):
        t = i / 13
        a, r = math.radians(-44 + 280 * t), 0.150 * (1 - 0.27 * t)
        pts.append((math.cos(a) * r + 0.004, 0, math.sin(a) * r))
        rad.append(0.043 * (1 - 0.80 * t) + 0.003)
    m.add(shaft, tube_bm(pts, rad, 8), "timber", tint, m=w, grain="z")
    for i, k in ((5, 0.85), (8, 1.1), (11, 1.0), (14, 0.7)):  # spray curling off the crest
        x, _, z = pts[i]
        d = Vector((x, 0, z)).normalized()
        q = Vector((-d.z, 0, d.x))
        o = Vector((x, 0, z))
        m.add(shaft, sweep_bm([o, o + d * 0.050 * k + q * 0.006, o + d * 0.078 * k + q * 0.030, o + d * 0.080 * k + q * 0.058], [0.026 * k, 0.019 * k, 0.012 * k, 0], [0.022 * k, 0.016 * k, 0.010 * k, 0],
                              (0, 1, 0), 6, 1.0), "paint", "#dff3f7", m=w)
    m.add(tip, blob_bm(0.074, 2), "glow", c["glow"], m=w, smooth=True)


def fp_shaft(m, w, length, below, r, c, tint, seed=0.0):
    """Shaft through the grip (Z = 0), from `below` under it to `length` above it, with bands and a leather wrap."""
    n, pts, rad = 9, [], []
    for i in range(n):
        t = i / (n - 1)
        z = -below + (length + below) * t
        k = 0.25 if abs(z) < 0.08 else 1.0
        pts.append((0.006 * k * math.sin(i * 2.1 + seed), 0.006 * k * math.cos(i * 1.7 + seed), z))
        rad.append(r * (0.96 + (0.20 * (i % 2)) * k))
    m.add("staff", tube_bm(pts, rad, 8), "timber", tint, m=w, grain="z")
    for i in range(5):  # leather grip, just proud of the wood
        z = -0.088 + i * 0.037
        m.add("staff", lathe_bm([(r * 0.90, z - 0.021), (r * 1.18, z - 0.004), (r * 1.12, z + 0.013), (r * 0.8, z + 0.016)], 8, cap=False), "paint", c["leather"], m=w @ Matrix.Rotation(0.07, 4, "X"), smooth=True,
              shade=1.0 - 0.10 * (i % 2))
    for z in (0.108, length - 0.040)[:2 if length > 0.21 else 1]:
        m.add("staff", lathe_bm([(r * 0.8, z), (r * 1.36, z + 0.002), (r * 1.36, z + 0.020), (r * 0.8, z + 0.022)], 8, cap=False), "paint", c["trim"], m=w)


# ---------------------------------------------------------------- composition

class Pose:
    """Where everything sits on screen. Tune the numbers here, not in the geometry."""
    grip, tip = screen(0.58, -0.56, 0.58), screen(0.42, 0.13, 0.82)
    elbow_r, turn_r = Vector((0.65, 0.23, -0.41)), 28       # turn: how far the fist rolls inward around the staff
    wrist_l, elbow_l = screen(-0.60, -0.64, 0.50), Vector((-0.59, 0.18, -0.43))
    pivot_r, pivot_l = Vector((0.56, 0.30, -0.62)), Vector((-0.52, 0.28, -0.62))  # arms swing around these: under the elbows, so a cast reaches forward instead of down
    fingers_l, back_l = Vector((0.20, 0.42, 0.88)), Vector((0.25, -0.80, 0.45))
    r_staff = 0.024
    neck, nod = 0.155, 24                                   # the staff head bends back toward the eye by nod degrees, neck below its center


def build(c, seed, teeth=None, open_kw=None, sleeve_kw=None, pose=Pose):
    """Both arms, posed. Returns the model, the shaft matrix (Z up from the grip), the shaft length up to the
    head, and the matrix of the head (origin at staff_tip)."""
    P = pose
    s = (P.tip - P.grip).normalized()
    for _ in range(8):
        side = (Vector((1, 0, 0)) - s * s.x).normalized()
        W = basis(side, s.cross(side), s, P.grip)
        H = W @ Matrix.Rotation(math.radians(P.nod), 4, "X")
        neck = P.tip - (H.to_3x3() @ Vector((0, 0, P.neck)))
        s = (neck - P.grip).normalized()
    H.translation = P.tip
    p0 = (Vector((0, 1, 0)) - s * s.y).normalized()
    a = math.radians(P.turn_r)
    p = p0 * math.cos(a) + p0.cross(s) * -math.sin(a)
    F = basis(-s, p, p.cross(s), P.grip)
    wrist_r = F @ Vector((0, -0.074, P.r_staff + 0.021))
    d = P.fingers_l.normalized()
    b = (P.back_l - d * P.back_l.dot(d)).normalized()
    O = basis(d.cross(b), d, b, P.wrist_l)
    m = fp_model(P.pivot_r, wrist_r, P.grip, P.tip, P.pivot_l, P.wrist_l, seed)
    fist(m, "hand_R", F, "R", P.r_staff, c, F.to_3x3().transposed() @ (P.elbow_r - wrist_r))
    open_hand(m, "hand_L", O, "L", c, O.to_3x3().transposed() @ (P.elbow_l - P.wrist_l), **(open_kw or {}))
    sleeve(m, "arm_R", wrist_r, P.elbow_r, c, teeth=teeth, **(sleeve_kw or {}))
    sleeve(m, "arm_L", P.wrist_l, P.elbow_l, c, teeth=teeth, phase=2.0, **(sleeve_kw or {}))
    return m, W, (neck - P.grip).length, H
