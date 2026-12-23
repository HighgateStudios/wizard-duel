"""Parametric timber-frame building parts, shared by every house."""
import math

from mathutils import Vector

from wdkit import blob_bm, hull_bm, box_points, tube_bm

POST, SILL, PANEL = 0.30, 0.26, 0.17  # chunky on purpose

DARK, MID, WARM = "#e8d4c4", "#ffffff", "#fff0dc"  # timber tints


class Wall:
    """One straight run of bays. Works in (u, z) along the wall and maps to kit space."""

    def __init__(self, s, a, b, z0, h):
        self.s, self.z0, self.h = s, z0, h
        self.a, self.b = Vector((*a, 0)), Vector((*b, 0))
        self.dir = (self.b - self.a).normalized()
        self.out = Vector((self.dir.y, -self.dir.x, 0))  # outward when walking counter-clockwise
        self.yaw = math.degrees(math.atan2(self.dir.y, self.dir.x))

    def p(self, u, z, o=0.0):
        v = self.a + self.dir * u + self.out * o
        return (v.x, v.y, self.z0 + z)

    def panel(self, u0, u1, z0, z1, mat="plaster", t=PANEL, o=0.0, **kw):
        return self.s.box((u1 - u0, t, z1 - z0), self.p((u0 + u1) / 2, (z0 + z1) / 2, o), mat, rot=(0, 0, self.yaw), **kw)

    def rail(self, u0, u1, z, w=0.2, d=0.24, o=0.02, **kw):
        return self.s.beam(self.p(u0, z, o), self.p(u1, z, o), d, depth=w, **kw)

    def stud(self, u, z0, z1, w=0.2, d=0.24, o=0.02, **kw):
        return self.s.beam(self.p(u, z0, o), self.p(u, z1, o), w, depth=d, roll=0, **kw)

    def brace(self, u0, z0, u1, z1, w=0.17, **kw):
        return self.s.beam(self.p(u0, z0, PANEL / 2 + 0.03), self.p(u1, z1, PANEL / 2 + 0.03), 0.11, depth=w, cells=2, **kw)

    def bay(self, u0, u1, kind="solid", tint="#ffffff", inset=POST / 2 - 0.03, brace=0, shutter="#4f9a94"):
        """Fill between two posts, from the sill to the top plate."""
        u0, u1 = u0 + inset, u1 - inset
        lo, hi = 0.0, self.h
        mid, w = (u0 + u1) / 2, u1 - u0
        if kind == "solid":
            if w > 1.9:
                self.panel(u0, mid, lo, hi, tint=tint)
                self.panel(mid, u1, lo, hi, tint=tint)
            else:
                self.panel(u0, u1, lo, hi * 0.52, tint=tint)
                self.panel(u0, u1, hi * 0.52, hi, tint=tint)
            if brace:
                self.brace(u0 if brace > 0 else u1, lo + 0.08, u1 if brace > 0 else u0, hi - 0.08)
        elif kind == "window":
            ww, zs, zt = min(1.0, w - 0.5), 0.95, min(1.95, hi - 0.3)
            a, b = mid - ww / 2, mid + ww / 2
            self.panel(u0, u1, lo, zs, tint=tint)
            self.panel(u0, u1, zt, hi, tint=tint)
            self.panel(u0, a, zs, zt, tint=tint, cells=3)
            self.panel(b, u1, zs, zt, tint=tint, cells=3)
            sill = self.rail(a - 0.16, b + 0.16, zs, 0.15, 0.42, 0.08, cells=2)
            self.rail(a - 0.12, b + 0.12, zt, 0.16, 0.34, 0.05, cells=2)
            for u in (a, b):
                self.stud(u, zs, zt, 0.12, 0.28, cells=2)
            self.s.detail(sill, tube_bm([self.p(mid, zs, 0), self.p(mid, zt, 0)], 0.035, 5), "timber", grain="z")
            self.s.detail(sill, tube_bm([self.p(a, (zs + zt) / 2, 0), self.p(b, (zs + zt) / 2, 0)], 0.035, 5), "timber", grain="x")
            for u, sg in ((a, -1), (b, 1)):  # chunky open shutters, slightly askew
                sw = ww * 0.52
                sh = self.panel(u + sg * 0.05 if sg > 0 else u - 0.05 - sw, u + 0.05 + sw if sg > 0 else u - 0.05, zs - 0.02, zt + 0.02,
                                mat="boards", t=0.07, o=PANEL / 2 + 0.16, grain="z", tint=shutter, cells=2, border=0)
                for z in (zs + 0.22, zt - 0.22):
                    c = Vector(self.p(u + sg * (0.05 + sw / 2), z, PANEL / 2 + 0.21))
                    self.s.detail(sh, hull_bm(box_points((sw * 0.92, 0.03, 0.07))), "iron", at=c, rot=(0, 0, self.yaw))
        elif kind in ("door", "open"):
            dw, dh = min(1.3, w - 0.2), min(2.2, hi - 0.12)
            a, b = mid - dw / 2, mid + dw / 2
            if a - u0 > 0.08:
                self.panel(u0, a, lo, hi, tint=tint, cells=4)
                self.panel(b, u1, lo, hi, tint=tint, cells=4)
            if hi - dh > 0.1:
                self.panel(a, b, dh, hi, tint=tint, cells=3)
            for u in (a, b):
                self.stud(u, -SILL * 0.4, dh, 0.2, 0.34, 0.04)
            self.rail(a - 0.2, b + 0.2, dh + 0.02, 0.26, 0.4, 0.06)
            if kind == "door":  # standing open, hinged at a
                yaw = self.yaw - 112
                r = math.radians(yaw)
                h = Vector(self.p(a + 0.12, 0, 0.2))
                c = h + Vector((math.cos(r), math.sin(r), 0)) * (dw * 0.46)
                d = self.s.box((dw * 0.9, 0.10, dh - 0.12), (c.x, c.y, self.z0 + dh / 2), "boards", rot=(0, 0, yaw), grain="z", cells=5,
                               tint=shutter)
                for z in (0.4, dh - 0.45):
                    self.s.detail(d, hull_bm(box_points((dw * 0.8, 0.14, 0.09))), "iron", at=(c.x, c.y, self.z0 + z), rot=(0, 0, yaw))
                self.s.detail(d, blob_bm(0.06, 1), "iron", at=(c.x + math.cos(r) * dw * 0.32, c.y + math.sin(r) * dw * 0.32 - 0.08, self.z0 + 1.05))


def frame(s, x0, x1, y0, y1, z0, h, xs, ys, base=True, bays=None, tint="#ffffff", shutter="#4f9a94", floor="planks"):
    """A complete storey. xs, ys: bay counts. bays: {(side, index): kind}; sides are front, right, back, left."""
    bays = bays or {}
    corners = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    walls = {}
    if base:
        for i, name in enumerate(("front", "right", "back", "left")):
            a, b = Vector(corners[i]), Vector(corners[(i + 1) % 4])
            n = xs if i % 2 == 0 else ys
            for k in range(n):
                p, q = a.lerp(b, k / n), a.lerp(b, (k + 1) / n)
                d = (q - p).normalized()
                L = (q - p).length + (0.34 if n == 1 else 0.18 if k in (0, n - 1) else 0.0)
                if bays.get((name, k)) in ("door", "open"):
                    s.box((L, 0.62, 0.16), ((p.x + q.x) / 2, (p.y + q.y) / 2, z0 - 0.24), "stone", rot=(0, 0, math.degrees(math.atan2(d.y, d.x))),
                          anchor=True, hp=3, grain="x", border=0)
                else:
                    s.box((L, 0.52, 0.46), ((p.x + q.x) / 2, (p.y + q.y) / 2, z0 - 0.19), "stone", rot=(0, 0, math.degrees(math.atan2(d.y, d.x))),
                          anchor=True, hp=1.6, wobble=0.03, bev=0.06)
        if floor:
            s.box((x1 - x0 - 0.3, y1 - y0 - 0.3, 0.12), ((x0 + x1) / 2, (y0 + y1) / 2, 0.06), floor, anchor=True, hp=6, cells=5, grain="x")
    for i, name in enumerate(("front", "right", "back", "left")):
        a, b = Vector(corners[i]), Vector(corners[(i + 1) % 4])
        n = xs if i % 2 == 0 else ys
        w = Wall(s, a, b, z0 + SILL / 2, h - SILL)
        L = (b - a).length
        walls[name] = w
        for k in range(n):
            u0, u1 = L * k / n, L * (k + 1) / n
            kind = bays.get((name, k), "solid")
            if kind not in ("door", "open"):
                w.rail(u0 + 0.08, u1 - 0.08, 0, SILL, SILL, anchor=base)
            w.rail(u0 + (0.05 if k else -0.1), u1 - (0.05 if k < n - 1 else -0.1), h - SILL, SILL, SILL + 0.04)
            br = kind[5:] if kind.startswith("brace") else None
            w.bay(u0, u1, "solid" if br is not None else kind, tint, brace={"": 1, "+": 1, "-": -1}.get(br, 0), shutter=shutter)
            if k:
                w.stud(u0, -SILL / 2, h - SILL * 1.5, 0.24, 0.28, 0.03, anchor=base)
    for x, y in corners:
        s.box((POST + 0.04, POST + 0.04, h), (x, y, z0 + h / 2), "timber", taper=(0.88, 0.88), anchor=base, bev=0.045, hp=1.3)
    return walls


def gable_roof(s, x0, x1, y0, y1, z, rise, over=0.6, gable=0.45, nx=3, ny=2, mat="thatch", thick=0.36, tint="#ffffff", plaster="#ffffff",
               rafters=3, ridge=True):
    """Ridge along X. (y0, y1) are wall lines and z is the top of the plates."""
    ym = (y0 + y1) / 2
    half = (y1 - y0) / 2
    slope = rise / half
    zr = z + rise
    for i in range(rafters):
        x = x0 + (x1 - x0) * i / (rafters - 1)
        for sg in (-1, 1):
            s.beam((x, ym + sg * (half + over * 0.85), z - over * 0.85 * slope - 0.02), (x, ym + sg * 0.05, zr - 0.05), 0.18, depth=0.2, cells=3)
    for x in (x0, x1):  # gable ends
        sg = 1 if x == x1 else -1
        for d in (-1, 1):
            zb, t = z - 0.10, PANEL / 2  # down into the tie beam, so no slit of sky shows
            pts = [Vector((x + o, ym + d * y, zz)) for o in (-t, t) for y, zz in ((0.1, zb), (half - 0.15, zb), (0.1, zr - 0.22))]
            s.hull(pts, "plaster", tint=plaster, bev=0.0, cells=5, uv="kit")
        s.beam((x + sg * 0.03, ym, z), (x + sg * 0.03, ym, zr - 0.12), 0.26, depth=0.24)
        s.beam((x + sg * 0.05, ym - half * 0.52, z + rise * 0.42), (x + sg * 0.05, ym + half * 0.52, z + rise * 0.42), 0.18, depth=0.18, cells=2)
    s.beam((x0 - gable * 0.6, ym, zr - 0.08), (x1 + gable * 0.6, ym, zr - 0.08), 0.24)
    slabs = []
    for sg in (-1, 1):
        slabs += s.roof(x0 - gable, x1 + gable, (ym + sg * (half + over), z - over * slope + 0.06), (ym, zr + 0.06), mat, nx, ny, thick, tint=tint)
    if ridge:
        top = zr + 0.06 + thick / math.cos(math.atan(slope))
        n = nx
        for i in range(n):
            a = x0 - gable - 0.06 + (x1 - x0 + 2 * gable + 0.12) * i / n
            b = x0 - gable - 0.06 + (x1 - x0 + 2 * gable + 0.12) * (i + 1) / n
            drop, hw = 0.32, 0.32 / slope + 0.18
            prof = [(-hw, -drop - 0.1), (-hw * 0.82, -drop + 0.12), (-0.1, 0.14), (0.1, 0.14), (hw * 0.82, -drop + 0.12), (hw, -drop - 0.1)]
            if mat == "shingle":
                prof = [(-0.24, -0.16), (-0.1, 0.08), (0.1, 0.08), (0.24, -0.16)]
            pts = [Vector((x, ym + y, top + zz - 0.02)) for x in (a, b) for y, zz in prof]
            el = s.hull(pts, mat, tint="#e6cfa8" if mat == "thatch" else tint, bev=0.05, cells=3, uv="kit")
            if mat == "thatch":  # crossed ridge spars
                for t in (0.25, 0.75):
                    x = a + (b - a) * t
                    for d in (-1, 1):
                        s.detail(el, tube_bm([(x - d * 0.22, ym - hw * 0.95, top - drop + 0.06), (x, ym, top + 0.17), (x + d * 0.22, ym + hw * 0.95, top - drop + 0.06)],
                                             0.035, 5), "timber", grain="y")
    return zr


def chimney(s, x, y, z1, w=0.95, d=0.75, tint="#ffffff", n=4):
    """Free-standing stack, thick at the base, a little crooked."""
    z = 0.0
    for i in range(n):
        h = z1 / n
        k = 1 - 0.42 * min(1, i / (n - 1) * 1.3)
        s.box((w * k, d * k, h), (x + s.r.uniform(-0.03, 0.03), y, z + h / 2), "stone", taper=(0.95, 0.95) if i else (0.86, 0.86), wobble=0.03,
              bev=0.06, anchor=i == 0, rot=(0, 0, s.r.uniform(-2, 2)), tint=tint, hp=1.2)
        z += h
    s.box((w * 0.78, d * 0.85, 0.18), (x, y, z + 0.07), "stone", bev=0.05, tint=tint, cells=3, border=0)
    s.box((w * 0.34, d * 0.42, 0.3), (x, y, z + 0.28), "shingle", bev=0.04, cells=2)


def wonk(length, height, flare=0.035, sag=0.10, lean=0.02):
    """Deform that flares walls upward, sags the ridge, and leans the whole thing a little."""
    def f(p):
        t = max(0.0, p.z) / height
        k = 1 + flare * min(t, 1.2)
        s = max(-1.2, min(1.2, 2 * p.x / length))
        p.z -= sag * (1 - s * s) * max(0.0, t - 0.55) * 1.6
        p.x = p.x * k + lean * p.z
        p.y = p.y * k
        return p
    return f
