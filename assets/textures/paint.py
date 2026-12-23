"""Hand-painted texture toolkit: tileable noise, brush strokes, and normal maps (numpy only)."""
import numpy as np

N = 512  # every surface texture is N x N and tiles


def rng(seed):
    return np.random.default_rng(seed)


def hexc(h):
    """'#rrggbb' -> float rgb 0..1 (sRGB)."""
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def noise(r, cells, n=N):
    """Tileable smooth value noise in 0..1. cells: int or (cx, cy)."""
    cx, cy = (cells, cells) if np.isscalar(cells) else cells
    g = r.random((cy, cx)).astype(np.float32)
    x, y = np.arange(n) * cx / n, np.arange(n) * cy / n
    xi, yi = x.astype(int), y.astype(int)
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a = g[np.ix_(yi, xi)]
    b = g[np.ix_(yi, (xi + 1) % cx)]
    c = g[np.ix_((yi + 1) % cy, xi)]
    d = g[np.ix_((yi + 1) % cy, (xi + 1) % cx)]
    return (a * (1 - fx) + b * fx) * (1 - fy[:, None]) + (c * (1 - fx) + d * fx) * fy[:, None]


def fbm(r, cells, octaves=4, n=N):
    cx, cy = (cells, cells) if np.isscalar(cells) else cells
    out, amp, tot = np.zeros((n, n), np.float32), 1.0, 0.0
    for _ in range(octaves):
        out += amp * noise(r, (min(cx, n), min(cy, n)), n)
        tot += amp
        amp *= 0.5
        cx, cy = cx * 2, cy * 2
    return out / tot


def worley(r, count, n=N, jitter_rows=None):
    """Tileable Voronoi. Returns (nearest id, d1, d2) in pixels."""
    if jitter_rows:
        k = jitter_rows
        gy, gx = np.mgrid[0:k, 0:k]
        pts = np.stack([(gx + 0.5 * (gy % 2) + r.uniform(0.18, 0.82, (k, k))) / k,
                        (gy + r.uniform(0.18, 0.82, (k, k))) / k], -1).reshape(-1, 2) % 1 * n
    else:
        pts = r.random((count, 2)) * n
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    d1 = np.full((n, n), 1e9, np.float32)
    d2 = d1.copy()
    ids = np.zeros((n, n), int)
    for i, (px, py) in enumerate(pts):
        dx = np.abs(xx - px)
        dy = np.abs(yy - py)
        d = np.hypot(np.minimum(dx, n - dx), np.minimum(dy, n - dy))
        closer = d < d1
        d2 = np.where(closer, d1, np.minimum(d2, d))
        ids = np.where(closer, i, ids)
        d1 = np.where(closer, d, d1)
    return ids, d1, d2


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)
    return a * (1 - t[..., None]) + b * t[..., None] if t.ndim == 2 else a * (1 - t) + b * t


def blur(a, radius):
    """Tileable gaussian blur through the FFT. Works on HxW and HxWxC."""
    n = a.shape[0]
    f = np.fft.fftfreq(n)
    g = np.exp(-2 * (np.pi * radius) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    if a.ndim == 3:
        return np.stack([blur(a[..., c], radius) for c in range(a.shape[2])], -1)
    return np.fft.ifft2(np.fft.fft2(a) * g).real.astype(np.float32)


def strokes(r, img, count, length, width, angle, jitter=0.05, spread=0.25, alpha=0.7,
            height=None, hjit=0.06, source=None):
    """Repaint img with brush strokes that pick up its own colors. This is what makes a surface read
    as painted instead of computed. angle: radians, or an HxW field. Paints into height as well."""
    n = img.shape[0]
    src = img.copy() if source is None else source
    for _ in range(count):
        cx, cy = r.integers(0, n, 2)
        a = (angle[cy, cx] if isinstance(angle, np.ndarray) else angle) + r.normal(0, spread)
        L, W = length * r.uniform(0.6, 1.4) / 2, width * r.uniform(0.6, 1.4) / 2
        R = int(np.ceil(np.hypot(L, W))) + 1
        yy, xx = np.mgrid[-R:R + 1, -R:R + 1].astype(np.float32)
        u = (xx * np.cos(a) + yy * np.sin(a)) / L
        v = (-xx * np.sin(a) + yy * np.cos(a)) / W
        d = np.abs(u) ** 3 + np.abs(v) ** 2.4
        bristle = 0.78 + 0.22 * np.sin(v * 7 + r.uniform(0, 6))
        m = np.clip((1 - d) * 3, 0, 1) * bristle * alpha
        ix = np.ix_((cy + np.arange(-R, R + 1)) % n, (cx + np.arange(-R, R + 1)) % n)
        col = src[cy, cx] * (1 + r.normal(0, jitter)) + r.normal(0, jitter * 0.25, 3)
        img[ix] = img[ix] * (1 - m[..., None]) + col * m[..., None]
        if height is not None:
            hv = height[cy, cx] + r.normal(0, hjit)
            height[ix] = height[ix] * (1 - m) + hv * m
    return img


def normal_map(h, strength):
    """Tangent-space normal map (OpenGL convention, +Y up) from a height field."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    v = np.stack([-dx, dy, np.ones_like(h)], -1)
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5


def light_from_height(img, h, amount=0.35, radius=1.2):
    """Paint a soft top-left highlight and bottom-right shadow into the color, like a hand painter."""
    hb = blur(h, radius)
    d = (np.roll(hb, -2, 0) - np.roll(hb, 2, 0)) + 0.6 * (np.roll(hb, -2, 1) - np.roll(hb, 2, 1))
    d = np.clip(d * 3, -1, 1)[..., None]
    warm, cool = np.array([1.0, 0.95, 0.8]), np.array([0.55, 0.5, 0.75])
    return np.where(d > 0, img + (warm - img) * d * amount * 0.6, img * (1 + d * amount * (1.25 - cool)))
