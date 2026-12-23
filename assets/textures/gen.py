#!/usr/bin/env python3
"""Generate every texture in the game. Usage: gen.py [name ...]   (no names: all of them)

Surface textures are 512 px, tile, and cover 2 x 2 m. Each writes <name>.webp (color) and
<name>_n.webp (normal). cloth, robe, and paint are near-white because models tint them with
vertex colors.
"""
import sys
from multiprocessing import Pool, cpu_count
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from paint import (N, blur, fbm, hexc, light_from_height, mix, noise, normal_map, rng, smooth,  # noqa: E402
                   strokes, worley)

OUT = Path(__file__).resolve().parents[2] / "public" / "textures"
YY, XX = np.mgrid[0:N, 0:N].astype(np.float32)


def ramp(t, *stops):
    """Color ramp through hex stops, t in 0..1."""
    cols = np.stack([hexc(s) for s in stops])
    p = np.clip(t, 0, 1) * (len(stops) - 1)
    i = np.minimum(p.astype(int), len(stops) - 2)
    f = (p - i)[..., None]
    return (cols[i] * (1 - f) + cols[i + 1] * f).astype(np.float32)


def timber():
    """Beam wood: chunky grain running along U."""
    r = rng(11)
    warp = fbm(r, (3, 5), 3) * 60
    rows = ((YY + warp) / N * 26) % 26
    band = rows - np.floor(rows)
    ridx = np.floor(rows).astype(int)
    tone = r.random(27)[ridx]
    h = 0.55 + 0.25 * np.sin(band * np.pi) + 0.2 * tone
    img = ramp(0.15 + 0.6 * tone + 0.25 * fbm(r, (2, 9), 4), "#4a2a18", "#74452a", "#94602f", "#b98346")
    crack = smooth(0.13, 0.0, band) * smooth(0.45, 0.75, noise(r, (6, 26)))
    img = mix(img, hexc("#2a1610"), crack * 0.85)
    h -= crack * 0.5
    for _ in range(5):  # knots
        cx, cy, s = r.uniform(0, N), r.uniform(0, N), r.uniform(9, 17)
        dx, dy = (XX - cx + N / 2) % N - N / 2, (YY - cy + N / 2) % N - N / 2
        d = np.hypot(dx / 1.9, dy) / s
        img = mix(img, hexc("#3a2014"), smooth(1.25, 0.2, d) * 0.8)
        img = mix(img, hexc("#8a5830"), smooth(0.25, 0.0, np.abs(d - 1.15)) * 0.5)
        h -= smooth(1.0, 0.0, d) * 0.4
    strokes(r, img, 5200, 58, 6, 0.0, 0.10, 0.05, 0.6, h)
    return light_from_height(img, h, 0.5), h, 2.6


def planks():
    """Boards along U, five per tile, with gaps and nails."""
    r = rng(12)
    k = 5
    wob = fbm(r, (4, 5), 2) * 7
    p = ((YY + wob) / N * k) % k
    i = np.floor(p).astype(int)
    f = p - i
    tone = np.array([0.35, 0.75, 0.5, 0.95, 0.6])[i]
    shift = np.array([40, 260, 130, 380, 200])[i]
    grain = np.take_along_axis(fbm(r, (3, 34), 4), ((XX + shift) % N).astype(int), 1)
    img = ramp(0.2 + tone * 0.35 + (grain - 0.5) * 1.1, "#5a3520", "#8a5a34", "#b17d48", "#d0a064")
    edge = np.minimum(f, 1 - f)
    h = 0.35 + 0.5 * smooth(0.0, 0.13, edge) + 0.25 * (grain - 0.5) + tone * 0.1
    seam = np.abs((XX - shift + N / 2) % N - N / 2)
    gap = np.maximum(smooth(0.055, 0.02, edge), smooth(3.2, 1.2, seam))
    strokes(r, img, 4200, 66, 7, 0.0, 0.08, 0.04, 0.6, h)
    img = mix(img, hexc("#22120c"), gap * 0.92)
    img = mix(img, hexc("#e9c184"), smooth(0.035, 0.0, np.abs(f - 0.085)) * 0.45 * (1 - gap))
    h -= gap * 0.6
    for b in range(k):
        for sx in (-16, 16):
            nx = (np.array([40, 260, 130, 380, 200])[b] + sx) % N
            for ny in (0.3, 0.7):
                cy = (b + ny) * N / k - wob[int((b + ny) * N / k) % N, int(nx)]
                d = np.hypot((XX - nx + N / 2) % N - N / 2, (YY - cy + N / 2) % N - N / 2)
                img = mix(img, hexc("#2b2629"), smooth(5.5, 4, d))
                img = mix(img, hexc("#8f8a8c"), smooth(2.6, 0.5, np.hypot((XX - nx + 1.5 + N / 2) % N - N / 2, (YY - cy + 1.5 + N / 2) % N - N / 2)) * 0.9)
                h += smooth(5.5, 3, d) * 0.3
    return light_from_height(img, h, 0.45), h, 3.0


def boards():
    """Painted boards, near-white: the plank layout with brushwork, for shutters, doors, stalls, and carts."""
    img, h, st = planks()
    g = img.mean(-1)
    v = 0.62 + 0.62 * (g - 0.25)
    worn = smooth(0.60, 0.72, fbm(rng(41), (5, 9), 4))
    out = np.stack([v, v, v], -1)
    return mix(out, img * 1.25, worn * 0.55), h, st


def thatch():
    """Straw in four overlapping courses, strands running down V."""
    r = rng(13)
    img = np.tile(hexc("#5a3a14"), (N, N, 1)).astype(np.float32)
    h = np.full((N, N), 0.1, np.float32)
    rows, rh = 4, N // 4
    pal = [hexc(c) for c in ("#a8752a", "#c8933a", "#dcab4c", "#eec468", "#b9842f", "#8f6324")]
    for row in range(rows - 1, -2, -1):  # bottom course first so upper courses overlap it
        for layer in range(3):
            for _ in range(330):
                x0 = r.uniform(0, N)
                ln = int(rh * r.uniform(0.95, 1.22) + layer * -8)
                w = r.uniform(2.2, 4.6)
                y0 = row * rh + r.integers(-10, 8)
                lean = r.normal(0, 0.07)
                col = pal[r.integers(len(pal))] * r.uniform(0.88, 1.12)
                ys = np.arange(ln)
                t = ys / ln
                if row < 0:
                    keep = y0 + ys >= 0
                    ys, t = ys[keep], t[keep]
                    if not len(ys):
                        continue
                hw = int(np.ceil(w)) + 3
                xs = np.arange(-hw, hw + 1)
                cx = x0 + lean * ys + 2.0 * np.sin(t * 3 + x0)
                px = (np.floor(cx)[:, None] + xs[None]).astype(int) % N
                py = np.broadcast_to(((y0 + ys) % N)[:, None], px.shape)
                d = np.abs(xs[None] - (cx - np.floor(cx))[:, None]) / (w * (1 - 0.55 * t[:, None] ** 4) / 2 + 0.3)
                m = np.clip((1.25 - d) * 2.2, 0, 1)
                shade = (0.52 + 0.62 * t[:, None] ** 0.8) * (1.12 - 0.35 * np.clip(d, 0, 1))
                c = col[None, None] * shade[..., None]
                out = np.clip((1.9 - d) * 1.4, 0, 1) * (t[:, None] > 0.55) * 0.35  # dark outline near tips
                cur = img[py, px]
                cur = cur * (1 - out[..., None]) + cur * 0.35 * out[..., None]
                img[py, px] = cur * (1 - m[..., None]) + c * m[..., None]
                h[py, px] = h[py, px] * (1 - m) + (0.25 + 0.6 * t[:, None] - 0.2 * np.clip(d, 0, 1)) * m
    course = (YY % rh) / rh
    img *= (1 - 0.42 * smooth(0.26, 0.02, course))[..., None]  # shadow under each course
    patch = fbm(r, 3, 3)
    img = mix(img, img * np.array([0.86, 0.95, 0.72]), smooth(0.55, 0.75, patch) * 0.5)
    return img, h, 2.4


def plaster():
    """Warm limewash with trowel marks, stains, and a few chips."""
    r = rng(14)
    f = fbm(r, 3, 5)
    img = ramp(0.25 + f * 0.75, "#c9a877", "#e2c794", "#f0dcb0", "#f7e8c6")
    h = 0.5 + (fbm(r, 6, 4) - 0.5) * 0.35
    ang = noise(r, 4) * np.pi * 2
    strokes(r, img, 2600, 62, 20, ang, 0.035, 0.5, 0.5, h, 0.05)
    strokes(r, img, 1500, 26, 8, ang, 0.05, 0.8, 0.45, h, 0.04)
    stain = smooth(0.5, 0.75, fbm(r, 4, 4))
    img = mix(img, img * np.array([0.93, 0.86, 0.72]), stain * 0.55)
    return light_from_height(img, h, 0.4), h, 2.2


def blocks(r, rows, lo, hi, seed_tones):
    """Irregular masonry: returns (stone id, distance to stone edge in px)."""
    ids = np.zeros((N, N), int)
    edge = np.zeros((N, N), np.float32)
    wx, wy = (fbm(r, 5, 3) - 0.5) * 20, (fbm(r, 5, 3) - 0.5) * 20
    hs = r.uniform(0.8, 1.25, rows)
    ys = np.concatenate([[0], np.cumsum(hs / hs.sum() * N)])
    y, x = (YY + wy) % N, XX + wx
    k = 0
    for j in range(rows):
        inrow = (y >= ys[j]) & (y < ys[j + 1])
        cnt = r.integers(lo, hi + 1)
        ws = r.uniform(0.7, 1.4, cnt)
        xs = np.concatenate([[0], np.cumsum(ws / ws.sum() * N)])
        xr = (x + r.uniform(0, N)) % N
        for i in range(cnt):
            m = inrow & (xr >= xs[i]) & (xr < xs[i + 1])
            dx = np.minimum(xr - xs[i], xs[i + 1] - xr)
            dy = np.minimum(y - ys[j], ys[j + 1] - y)
            c = 13.0  # rounded corners
            q = np.where((dx < c) & (dy < c), c - np.hypot(c - dx, c - dy), np.minimum(dx, dy))
            ids[m] = k
            edge[m] = q[m]
            k += 1
    return ids, edge, k


def stone():
    r = rng(15)
    ids, edge, k = blocks(r, 5, 3, 5, None)
    tone = r.random(k)[ids]
    hue = r.random(k)[ids]
    f = fbm(r, 10, 4)
    img = ramp(0.1 + tone * 0.5 + f * 0.4, "#6c6873", "#8b8791", "#a8a4a6", "#c6c0b6")
    img = mix(img, img * np.array([1.08, 0.98, 0.84]), smooth(0.55, 0.9, hue))
    img = mix(img, img * np.array([0.88, 0.96, 1.1]), smooth(0.35, 0.05, hue))
    h = smooth(2, 17, edge) * 0.65 + tone * 0.16 + (f - 0.5) * 0.3
    strokes(r, img, 4200, 24, 10, noise(r, 5) * 6.3, 0.07, 0.6, 0.6, h, 0.05)
    mortar = smooth(6.0, 2.5, edge)
    img = mix(img, ramp(f, "#3a3540", "#5a5358"), mortar)
    h -= mortar * 0.3
    img = mix(img, hexc("#e9e4d6"), smooth(3.5, 0, np.abs(edge - 9)) * 0.28 * smooth(0.45, 0.6, fbm(r, 9, 2)))
    moss = smooth(0.6, 0.72, fbm(r, 5, 4)) * smooth(26, 4, edge)
    img = mix(img, hexc("#6f8a3e"), moss * 0.55)
    return light_from_height(img, h, 0.55), h, 3.6


def cobble():
    r = rng(16)
    ids, d1, d2 = worley(r, 0, jitter_rows=8)
    k = ids.max() + 1
    edge = d2 - d1 + (fbm(r, 20, 2) - 0.5) * 5
    tone, hue = r.random(k)[ids], r.random(k)[ids]
    f = fbm(r, 14, 4)
    img = ramp(0.08 + tone * 0.6 + f * 0.32, "#6a6570", "#8c8791", "#aaa39f", "#cbbfa9")
    img = mix(img, img * np.array([1.12, 0.96, 0.8]), smooth(0.6, 0.9, hue))
    dome = smooth(2, 34, edge)
    h = dome * 0.8 + tone * 0.1 + (f - 0.5) * 0.14
    strokes(r, img, 4600, 20, 9, noise(r, 6) * 6.3, 0.07, 0.7, 0.6, h, 0.04)
    gap = smooth(10, 3.5, edge)
    img = mix(img, ramp(f, "#4a3a2c", "#6e573c"), gap)
    img *= (0.72 + 0.28 * smooth(0, 30, edge))[..., None]
    grass = smooth(0.58, 0.7, fbm(r, 5, 3)) * smooth(14, 5, edge)
    img = mix(img, hexc("#5f8a35"), grass * 0.7)
    return light_from_height(img, h, 0.5), h, 4.2


def grass():
    r = rng(17)
    f = fbm(r, 4, 4)
    base = ramp(f, "#48702a", "#5f8c33", "#7ca33f", "#9db850")
    img, h = base.copy(), 0.3 + f * 0.3
    pal = [hexc(c) for c in ("#456a28", "#58852f", "#729b39", "#8fb046", "#aebf5c", "#64893d")]
    for i in range(9000):
        cx, cy = r.integers(0, N, 2)
        L, w = r.uniform(9, 22), r.uniform(1.4, 2.8)
        a = -np.pi / 2 + r.normal(0, 0.55)
        t = np.linspace(0, 1, int(L))
        x = cx + np.cos(a) * t * L + 3 * t * t * r.normal(0, 1)
        y = cy + np.sin(a) * t * L
        tone = np.clip(f[cy, cx] * 5.4 + r.normal(0, 0.9), 0, 5)
        col = pal[int(tone)]
        for o in range(-2, 3):
            m = np.clip(w * (1 - t * 0.8) - np.abs(o) + 0.4, 0, 1)
            px, py = (x + o).astype(int) % N, y.astype(int) % N
            c = col[None] * (0.72 + 0.5 * t)[:, None]
            img[py, px] = img[py, px] * (1 - m[:, None]) + c * m[:, None]
            h[py, px] = h[py, px] * (1 - m) + (0.35 + 0.5 * t) * m
    clover = smooth(0.66, 0.74, fbm(r, 7, 3))
    img = mix(img, img * np.array([0.8, 1.02, 0.85]), clover * 0.6)
    return img, h, 1.7


def dirt():
    r = rng(18)
    f = fbm(r, 4, 5)
    img = ramp(0.1 + f * 0.9, "#7a5333", "#9a6d42", "#b58a57", "#caa371")
    h = 0.4 + (fbm(r, 8, 4) - 0.5) * 0.7
    strokes(r, img, 3400, 40, 13, noise(r, 3) * 1.2 - 0.6, 0.05, 0.4, 0.55, h, 0.07)
    ids, d1, _ = worley(r, 46)
    size = (r.random(46) ** 2.2 * 8 + 1.5)[ids]
    peb = smooth(size, size - 3, d1)
    img = mix(img * (1 - 0.35 * smooth(size + 6, size, np.hypot(d1, 0)))[..., None],
              ramp(r.random(46)[ids], "#8a7260", "#a68c70", "#bfa684"), peb * 0.85)
    h += peb * 0.4
    return light_from_height(img, h, 0.45), h, 2.4


def shingle():
    """Rounded clay tiles, six staggered courses."""
    r = rng(19)
    rows, cols = 6, 6
    rh, cw = N / rows, N / cols
    img = np.zeros((N, N, 3), np.float32)
    h = np.zeros((N, N), np.float32)
    f = fbm(r, 12, 4)
    tones, tilts, ofs = r.random((rows, cols)), r.normal(0, 0.05, (rows, cols)), r.uniform(-4, 4, (rows, cols))
    for row in range(rows - 1, -2, -1):  # bottom course first; the last pass is only the wrapped overhang
        off = (row % 2) * cw / 2
        window = (YY < rh * 0.6) if row < 0 else 1.0
        for c in range(cols):
            tone, tilt = tones[row, c], tilts[row, c]
            cx, y0 = c * cw + off + cw / 2, row * rh + ofs[row, c]
            dx = (XX - cx + N / 2) % N - N / 2
            dy = (YY - y0 + N / 2) % N - N / 2 + dx * tilt
            ln = rh * 1.38
            hw = cw / 2 - 1.6
            rad = hw * 0.75
            corner = np.hypot(np.maximum(np.abs(dx) - (hw - rad), 0), np.maximum(dy - (ln - rad), 0)) - rad
            d = np.maximum(np.maximum(np.abs(dx) - hw, corner), -dy)
            m = smooth(1.0, -1.0, d) * window
            t = np.clip(dy / ln, 0, 1)
            col = ramp(np.clip(0.1 + tone * 0.6 + (f - 0.5) * 0.6, 0, 1), "#8a3520", "#b04c2a", "#c96536", "#df8448")
            col = col * (0.6 + 0.5 * t)[..., None]
            col = mix(col, hexc("#ffb878"), smooth(5, 1, np.abs(d + 5)) * 0.35 * (t > 0.6))
            sh = smooth(9, 0, d) * (1 - m) * (dy > 0) * window
            img = img * (1 - 0.6 * sh)[..., None]
            img = mix(img, col, m)
            h = h * (1 - m) + (0.2 + 0.65 * t - 0.25 * smooth(-7, 0, d)) * m
    strokes(r, img, 2600, 24, 8, np.pi / 2, 0.06, 0.25, 0.4, h, 0.03)
    return light_from_height(img, h, 0.3), h, 3.2


def cloth():
    """Coarse canvas, near-white: tinted by vertex color."""
    r = rng(20)
    weave = 0.5 + 0.25 * np.sin(XX / N * 2 * np.pi * 64) + 0.25 * np.sin(YY / N * 2 * np.pi * 64)
    folds = fbm(r, (7, 2), 3)
    v = 0.72 + 0.26 * folds + 0.05 * (weave - 0.5)
    img = np.stack([v, v * 0.985, v * 0.95], -1)
    h = folds * 0.6 + weave * 0.08
    strokes(r, img, 2200, 70, 13, np.pi / 2, 0.035, 0.15, 0.5, h, 0.03)
    return light_from_height(img, h, 0.3), h, 2.0


def robe():
    """Heavy wool with broad painted folds down V, near-white."""
    r = rng(21)
    warp = (fbm(r, (3, 2), 3) - 0.5) * 1.8
    ph = XX / N * 2 * np.pi * 6 + warp * 3
    fold = 0.5 + 0.5 * np.sin(ph) * (0.6 + 0.4 * noise(r, (6, 3)))
    v = 0.58 + 0.4 * smooth(0.05, 0.95, fold)
    img = np.stack([v, v * 0.98, v * (1.02 - 0.05 * fold)], -1)
    h = fold.copy()
    strokes(r, img, 2600, 84, 12, np.pi / 2, 0.05, 0.10, 0.55, h, 0.04)
    ridge = smooth(0.86, 0.97, fold)
    img = mix(img, np.ones(3, np.float32), ridge * 0.35)
    return img, blur(h, 1.5), 2.4


def iron():
    r = rng(22)
    ids, d1, d2 = worley(r, 70)
    facet = r.random(70)[ids]  # hammered facets
    f = fbm(r, 6, 4)
    edge = smooth(0, 9, d2 - d1)
    img = ramp(0.1 + 0.35 * facet + 0.45 * f, "#33343f", "#4b4d5b", "#686b7a", "#8b8e9c")
    h = 0.35 * edge + 0.25 * facet + f * 0.2
    strokes(r, img, 3000, 30, 9, noise(r, 4) * 6.3, 0.06, 0.6, 0.55, h, 0.03)
    img = mix(img, hexc("#b9bcc8"), smooth(4, 0, np.abs(d2 - d1 - 7)) * 0.22)
    rust = smooth(0.6, 0.74, fbm(r, 4, 4))
    img = mix(img, hexc("#7c4a30"), rust * 0.35)
    return light_from_height(img, h, 0.5), h, 1.8


def leaf():
    """Clumped foliage for trees and hedges."""
    r = rng(23)
    img = np.tile(hexc("#234a1c"), (N, N, 1)).astype(np.float32)
    h = np.zeros((N, N), np.float32)
    f = fbm(r, 5, 3)
    pal = [hexc(c) for c in ("#2f6124", "#437d2c", "#5b9836", "#7ab143", "#9cc957")]
    for i in range(3600):
        depth = i / 3600
        cx, cy = r.integers(0, N, 2)
        L, W, a = r.uniform(11, 20), r.uniform(5, 9), r.uniform(0, 6.3)
        R = 22
        yy, xx = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
        u, v = (xx * np.cos(a) + yy * np.sin(a)) / L, (-xx * np.sin(a) + yy * np.cos(a)) / W
        d = np.abs(v) - (1 - u * u)
        m = np.clip(-d * 3, 0, 1) * (np.abs(u) < 1)
        out = np.clip(-(d - 0.35) * 3, 0, 1) * (np.abs(u) < 1.1)
        ix = np.ix_((cy + np.arange(-R, R + 1)) % N, (cx + np.arange(-R, R + 1)) % N)
        c = pal[int(np.clip(depth * 3.2 + f[cy, cx] * 2.2 - 0.6 + r.normal(0, 0.4), 0, 4))]
        shade = (0.9 + 0.25 * (v < 0) - 0.18 * (np.abs(v) < 0.1))[..., None]
        img[ix] *= (1 - 0.45 * out)[..., None]
        img[ix] = img[ix] * (1 - m[..., None]) + c * shade * m[..., None]
        h[ix] = h[ix] * (1 - m) + (depth * 0.7 + 0.2 * (1 - np.abs(v))) * m
    return img, h, 2.0


def paint():
    """Generic brushwork, near-white: skin, hair, trim, gems, anything tinted by vertex color."""
    r = rng(24)
    f = fbm(r, 4, 4)
    v = 0.8 + 0.2 * f
    img = np.stack([v, v, v], -1)
    h = 0.5 + (f - 0.5) * 0.3
    strokes(r, img, 2600, 40, 13, noise(r, 3) * 6.3, 0.07, 0.5, 0.55, h, 0.05)
    return img, h, 1.2


SURFACES = [timber, planks, boards, thatch, plaster, stone, cobble, grass, dirt, shingle, cloth, robe, iron, leaf, paint]


def save(img, name, quality=88):
    a = (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(a).save(OUT / f"{name}.webp", quality=quality, method=5)


def build_surface(fn):
    img, h, strength = fn()
    save(img, fn.__name__, 88)
    save(normal_map(blur(h, 0.7), strength * 2.2), fn.__name__ + "_n", 90)


def noise_rgba():
    """Shader helper, 256 px: R smooth fbm, G cell noise, B fine fbm, A ridged fbm."""
    r, n = rng(30), 256
    _, d1, _ = worley(r, 40, n)
    norm = lambda a: (a - a.min()) / (a.max() - a.min())  # noqa: E731
    ch = [norm(fbm(r, 4, 5, n)), norm(d1), norm(fbm(r, 16, 4, n)), 1 - np.abs(norm(fbm(r, 5, 5, n)) * 2 - 1)]
    Image.fromarray((np.stack(ch, -1) * 255).astype(np.uint8)).save(OUT / "noise.png", optimize=True)


def sprites():
    """Particle atlas, 4 x 4 cells of 256 px. RGB is brightness, A is coverage. Order matters to src/render/particles.ts."""
    r, S = rng(31), 256
    yy, xx = (np.mgrid[0:S, 0:S].astype(np.float32) + 0.5) / S * 2 - 1
    rad, th = np.hypot(xx, yy), np.arctan2(yy, xx)
    warp = [(fbm(r, 4, 4, S) - 0.5) for _ in range(8)]
    cells = []

    def add(lum, a):
        a = np.clip(a, 0, 1) * smooth(1.0, 0.9, np.maximum(np.abs(xx), np.abs(yy)))
        lum = np.clip(np.broadcast_to(lum, a.shape), 0, 1)
        cells.append(np.stack([lum, lum, lum, a], -1))

    for i in range(4):  # 0-3 flames: three licks out of one body. Brightness has three painted steps, rim to core
        up = np.clip((0.62 - yy) / 1.5, 0, 1.2)  # 0 at the base, 1 at the tallest tip
        d = np.hypot(xx * 1.05, (yy - 0.42) * 1.15) - 0.44
        for x0, h, wd in ((-0.27, (0.62, 0.86, 0.55, 0.74)[i], 0.25), (0.03, (1.0, 0.72, 0.96, 1.0)[i], 0.30), (0.29, (0.70, 0.98, 0.80, 0.52)[i], 0.24)):
            t = np.clip(up / h, 0, 1.3)
            c = x0 * (1 - 0.25 * t) + 0.17 * np.sin(t * 3.6 + i * 1.9 + x0 * 5) * t
            w = wd * np.clip(1 - t, 0, 1) ** 0.75 * (0.8 + 0.5 * np.sin(np.clip(t, 0, 1) * 2.6))
            d = np.minimum(d, np.where(t < 1, np.abs(xx - c) - w, 1.0))
        d = d + warp[i] * 0.16
        body = smooth(1.0, 0.1, up)
        lum = 0.30 + 0.33 * smooth(-0.05, -0.09, d) + 0.37 * smooth(-0.15, -0.24, d - 0.05 * body)
        add(lum, smooth(0.02, -0.035, d) * smooth(0.86, 0.62, yy))
    for i in range(3):  # 4-6 puffs: clustered lobes, lit from above
        lum, a = np.zeros((S, S), np.float32), np.zeros((S, S), np.float32)
        for j in range(15):
            ang, dist = r.uniform(0, 6.28), 0.48 * np.sqrt(r.random())
            cx, cy, s = np.cos(ang) * dist, np.sin(ang) * dist, r.uniform(0.24, 0.42)
            d = np.hypot(xx - cx + warp[i] * 0.14, yy - cy + warp[i + 1] * 0.14) / s
            m = smooth(1.0, 0.72, d)
            lit = np.clip(0.72 - 0.42 * (yy - cy) / s - 0.16 * (xx - cx) / s, 0.3, 1)
            lum = lum * (1 - m) + lit * m
            a = np.maximum(a, smooth(1.05, 0.55, d))
        add(lum, a * 0.95)
    d = np.hypot(xx, yy * 0.92)  # 7 droplet with a rim and a highlight
    add(0.45 + 0.4 * smooth(0.3, 0.62, d) + smooth(0.2, 0.05, np.hypot(xx + 0.2, yy + 0.24)), smooth(0.66, 0.58, d))
    add(1.0, np.exp(-(xx / 0.1) ** 2) * np.exp(-(yy / 0.42) ** 2) + 0.35 * np.exp(-(rad / 0.25) ** 2))  # 8 spark
    add(1.0, np.clip(1 - rad, 0, 1) ** 2.2)  # 9 glow
    ring = np.exp(-((rad - 0.76 + warp[2] * 0.05) / 0.055) ** 2) + 0.35 * np.exp(-((rad - 0.6) / 0.12) ** 2)
    add(0.8 + 0.2 * np.sin(th * 9), ring)  # 10 ring
    spikes = 0.42 + 0.40 * np.abs(np.sin(th * 4.5 + warp[3] * 4)) ** 2.5 + warp[4] * 0.25
    add(0.55 + 0.45 * smooth(0.0, 0.5, rad), smooth(spikes, spikes - 0.13, rad) * (0.35 + 0.65 * smooth(0.05, 0.5, rad)))  # 11 splash
    d = np.maximum(np.abs(xx + yy * 0.18) / 0.13, np.abs(yy + warp[5] * 0.2) / 0.78)
    add(0.55 + 0.45 * (xx < 0) + warp[6] * 0.4, smooth(1.0, 0.88, d))  # 12 splinter
    ang = np.abs(((th + 0.4) % (2 * np.pi / 5)) - np.pi / 5)
    d = rad * np.cos(ang) / (0.6 + warp[1] * 0.5)
    add(0.7 - 0.35 * yy, smooth(1.0, 0.94, d))  # 13 chip
    star = np.exp(-np.abs(xx) * 16 - np.abs(yy) * 2.8) + np.exp(-np.abs(yy) * 16 - np.abs(xx) * 2.8) + np.exp(-(rad / 0.13) ** 2)
    add(1.0, star)  # 14 star
    d = np.maximum(np.abs(xx * 0.8 + yy * 0.45), np.abs(yy * 0.8 - xx * 0.45)) + warp[0] * 0.35
    add(1.0, smooth(0.42, 0.26, d) + 0.25 * np.exp(-(rad / 0.45) ** 2))  # 15 ember
    sheet = np.concatenate([np.concatenate(cells[j * 4:j * 4 + 4], 1) for j in range(4)], 0)
    Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8)).save(OUT / "sprites.webp", lossless=True)


JOBS = {fn.__name__: (build_surface, fn) for fn in SURFACES} | {"noise": (noise_rgba,), "sprites": (sprites,)}


def run(name):
    fn, *args = JOBS[name]
    fn(*args)
    return name


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    names = sys.argv[1:] or list(JOBS)
    bad = [n for n in names if n not in JOBS]
    if bad:
        sys.exit(f"unknown texture(s): {', '.join(bad)}. Known: {', '.join(JOBS)}")
    with Pool(min(cpu_count(), len(names))) as pool:
        for n in pool.imap_unordered(run, names):
            print("texture", n)
