"""Low dry-stone wall: every stone is modelled and flies on its own. 4.0 m along X, repeats at 4.0 m. About 1.3 m high, 0.6 m thick."""
from wdkit import Structure, box_points, hull_bm, xform
from yardkit import BLOCKS, bounds_points, extra, grass_tuft, moved, rough_ball, solid, stone_bm

s = Structure(seed=31)
r = s.r
# four courses: heights, thickness, and the joints between stones (each course starts and ends at the module edge)
COURSES = [(0.0, 0.33, 0.62, [-2, -1.52, -1.0, -0.42, 0.08, 0.62, 1.05, 1.55, 2]), (0.33, 0.28, 0.57, [-2, -1.74, -1.16, -0.72, -0.12, 0.38, 0.98, 1.42, 2]),
           (0.61, 0.27, 0.53, [-2, -1.42, -0.90, -0.46, 0.14, 0.50, 1.06, 1.62, 2]), (0.88, 0.22, 0.49, [-2, -1.66, -1.20, -0.60, -0.16, 0.44, 0.86, 1.48, 2])]
WARM = ["#ffffff", "#fff0dc", "#f0f4ff", "#fffae8", "#e8ecf0", "#ffeedd"]


def stone(size, at, rot):
    bm = stone_bm(r, size, 0.06, 0.032, 0.055)
    return bm, xform(at, rot)


def group(stones, **kw):
    """Several stones that break apart as single stones but stand as one element."""
    bms = [moved(b.copy(), m=m) for b, m in stones]
    pts = bounds_points(bms, -0.012)
    b0, m0 = stones[0]
    el = solid(s, pts, "stone", show=moved(b0.copy(), m=m0), frags=[hull_bm([v.co for v in b.verts]) for b in bms], vary=0.02, uv="local", uv_scale=0.9, **kw)
    el["pieces"].clear()
    for b, m in stones:
        extra(el, b, "stone", r.choice(WARM), m=m, uv="local", uv_scale=0.85, uv_off=r.choice(BLOCKS), shade=r.uniform(0.86, 1.12))
    return el


els = []
for lo in (0, 2):
    for i in range(4):
        st = []
        for z, h, d, xs in COURSES[lo:lo + 2]:
            for k in (i * 2, i * 2 + 1):
                a, b = xs[k], xs[k + 1]
                st.append(stone((b - a - 0.012, d + r.uniform(-0.05, 0.05), h - 0.008), ((a + b) / 2, r.uniform(-0.02, 0.02), z + h / 2), (0, r.uniform(-1.5, 1.5), 0)))
        els.append(group(st, anchor=lo == 0, hp=0.8))
# rough coping stones, laid loosely on top
x = -1.99
for w, h in ((0.72, 0.17), (0.60, 0.24), (0.78, 0.15), (0.56, 0.22), (0.66, 0.18), (0.60, 0.20)):
    size = (w - 0.02, 0.56 + r.uniform(-0.05, 0.05), h)
    b, m = stone(size, (0, 0, 0), (r.uniform(-3, 3), r.uniform(-3, 3), r.uniform(-4, 4)))
    # drawn crooked, but collides as a level block, so nobody slides off while standing on the wall
    el = solid(s, box_points((size[0], size[1] - 0.03, h - 0.01)), "stone", r.choice(WARM), at=(x + w / 2, r.uniform(-0.03, 0.03), 1.09 + h / 2), show=moved(b, m=m), cells=2,
               uv="local", uv_scale=0.8, uv_off=r.choice(BLOCKS), hp=0.5)
    els.append(el)
    x += w + 0.013
# moss cushions on the caps and in the joints, and grass at the foot
for i, at, q in ((8, (-1.62, -0.10, 1.225), (0.26, 0.20, 0.075)), (10, (-0.32, 0.06, 1.215), (0.30, 0.22, 0.07)), (12, (0.98, -0.08, 1.245), (0.24, 0.21, 0.08)), (4, (-1.2, -0.25, 0.89), (0.20, 0.09, 0.10)),
                 (6, (0.62, -0.25, 0.63), (0.24, 0.09, 0.09)), (5, (-0.3, 0.26, 0.9), (0.22, 0.09, 0.1))):
    extra(els[i], rough_ball(r, q, 1, 0.16, turn=False), "grass", "#d8d890", at=at, shade=0.95)
for i, x, y, q in ((0, -1.55, -0.36, 0.24), (1, -0.35, -0.35, 0.2), (3, 1.35, -0.36, 0.26), (2, 0.5, 0.36, 0.24), (0, -1.3, 0.35, 0.2)):
    grass_tuft(els[i], r, (x, y, 0), q, 7)
s.export(label="Field wall")
