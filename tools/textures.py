"""Paints every surface texture in Split Rush. Nothing is downloaded or traced.

    pip install numpy opencv-python-headless
    python3 tools/textures.py            # writes src/textures/*.webp

paint.webp holds one 512 px tile per surface, stacked top to bottom. Its colours
multiply the colour of whatever they are put on: mid grey leaves it alone.
bumps.webp holds the matching heights. The order must match LAYERS in toon.ts.
"""
import os
import cv2
import numpy as np

N = 512
S = 2 * N  # paint at double size, then shrink for clean edges
rng = np.random.default_rng(7)
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "textures")


def noise(size, cells, octaves=4, seed=0):
    """Smooth tiling noise from 0 to 1."""
    r = np.random.default_rng(seed)
    cells = 2 ** round(np.log2(cells))  # so it tiles exactly
    out, amp, total = np.zeros((size, size), np.float32), 1.0, 0.0
    for o in range(octaves):
        c = cells * 2**o
        g = r.random((c, c), dtype=np.float32)
        g = np.pad(g, 2, mode="wrap")
        k = size // c
        big = cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
        out += amp * big[2 * k:2 * k + size, 2 * k:2 * k + size]
        total += amp
        amp *= 0.5
    out /= total
    return np.clip((out - out.min()) / (np.ptp(out) + 1e-6), 0, 1)


def tone(t):
    """Darker is cooler, lighter is warmer, like mixing paint."""
    t = np.asarray(t, np.float32)
    return np.stack([128 * (1 + 0.52 * t), 128 * (1 + 0.46 * t), 128 * (1 + 0.34 * t)], -1)


class Tile:
    def __init__(self, base=0.0, height=0.3):
        self.rgb = np.broadcast_to(tone(np.full((S, S), base)), (S, S, 3)).astype(np.float32).copy()
        self.h = np.full((S, S), height, np.float32)

    def wash(self, field, amount):
        self.rgb *= 1 + (field[..., None] - 0.5) * 2 * amount * np.array([1.0, 0.95, 0.85], np.float32)

    def poly(self, pts, col, height=None):
        pts = np.asarray(pts, np.float32)
        lo, hi = pts.min(0), pts.max(0)
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                if hi[0] + ox < 0 or lo[0] + ox > S or hi[1] + oy < 0 or lo[1] + oy > S:
                    continue
                q = np.round((pts + (ox, oy)) * 16).astype(np.int32)
                cv2.fillPoly(self.rgb, [q], [float(v) for v in col], cv2.LINE_8, 4)
                if height is not None:
                    cv2.fillPoly(self.h, [q], float(height), cv2.LINE_8, 4)

    def stroke(self, x, y, ang, length, width, bend, col, height=None, tip=0.0):
        """One tapered brush stroke that starts wide and ends in a point."""
        t = np.linspace(0, 1, 7)
        a = ang + bend * t
        px = x + np.cumsum(np.cos(a)) * length / 7
        py = y + np.cumsum(np.sin(a)) * length / 7
        w = width * 0.5 * ((1 - t) ** 0.6 * (1 - tip) + tip) * np.minimum(1, t * 6 + 0.35)
        nx, ny = -np.sin(a) * w, np.cos(a) * w
        self.poly(np.concatenate([np.stack([px + nx, py + ny], 1), np.stack([px - nx, py - ny], 1)[::-1]]), col, height)

    def done(self, soften=0.0):
        rgb = cv2.resize(self.rgb, (N, N), interpolation=cv2.INTER_AREA)
        h = cv2.resize(self.h, (N, N), interpolation=cv2.INTER_AREA)
        if soften:
            pad = np.pad(h, 16, mode="wrap")
            h = cv2.GaussianBlur(pad, (0, 0), soften)[16:-16, 16:-16]
        rgb *= 128 / rgb.mean((0, 1), keepdims=True) * 0.5 + 0.5  # keep the average near neutral
        return np.clip(rgb, 0, 255), np.clip(h, 0, 1)


def blob(cx, cy, rx, ry, rot=0.0, wob=0.0, n=22, k=2.0):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    r = 1 + wob * np.interp(a, np.linspace(0, 2 * np.pi, 8), np.r_[(q := rng.uniform(-1, 1, 7)), q[0]])
    c, s = np.cos(a), np.sin(a)
    x = np.sign(c) * np.abs(c) ** (2 / k) * rx * r
    y = np.sign(s) * np.abs(s) ** (2 / k) * ry * r
    return np.stack([cx + x * np.cos(rot) - y * np.sin(rot), cy + x * np.sin(rot) + y * np.cos(rot)], 1)


def paint():
    t = Tile()
    t.wash(noise(S, 4, 5, 1), 0.07)
    for _ in range(500):
        v = rng.uniform(-0.12, 0.14)
        t.stroke(*rng.uniform(0, S, 2), rng.normal(0.4, 0.25), rng.uniform(80, 260), rng.uniform(5, 16), rng.normal(0, 0.3), tone(v), 0.3 + v * 0.3)
    t.rgb = cv2.addWeighted(t.rgb, 0.55, np.full_like(t.rgb, 128), 0.45, 0)
    return t.done(1.2)


def grass():
    clump = noise(S, 5, 4, 2)
    t = Tile(-0.42, 0.05)
    t.wash(clump, 0.15)
    for i in range(5200):
        f = i / 5200
        x, y = rng.uniform(0, S, 2)
        c = clump[int(y) % S, int(x) % S]
        v = -0.42 + 0.72 * f + (c - 0.5) * 0.45 + rng.normal(0, 0.07)
        t.stroke(x, y, -np.pi / 2 + rng.normal(0, 0.5), rng.uniform(45, 105), rng.uniform(9, 17), rng.normal(0, 0.7), tone(v), 0.1 + 0.85 * f)
    return t.done(0.8)


def leaves():
    t = Tile(-0.5, 0.0)
    for i in range(1500):
        f = i / 1500
        x, y = rng.uniform(0, S, 2)
        a, L = rng.uniform(0, 2 * np.pi), rng.uniform(44, 78)
        W = L * rng.uniform(0.44, 0.6)
        u = np.linspace(0, 1, 9)
        w = np.sin(np.pi * u ** 0.8) * W / 2
        ax, n = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)])
        spine = np.array([x, y]) + np.outer(u * L, ax)
        up, dn = spine + w[:, None] * n, spine - w[:, None] * n
        v = -0.38 + 0.62 * f + rng.normal(0, 0.09)
        t.poly(np.concatenate([up, dn[::-1]]) + (3, 7), tone(v - 0.42))
        t.poly(np.concatenate([up, spine[::-1]]), tone(v + 0.1), 0.2 + 0.7 * f)
        t.poly(np.concatenate([dn, spine[::-1]]), tone(v - 0.07), 0.12 + 0.7 * f)
        t.stroke(*spine[0], a, L * 0.86, 4.5, 0, tone(v + 0.32))
    return t.done(0.7)


def bark():
    t = Tile(-0.45, 0.0)
    t.wash(noise(S, 4, 4, 3), 0.12)
    for i in range(760):
        f = i / 760
        v = -0.35 + 0.6 * f + rng.normal(0, 0.09)
        x, y, L = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(150, 420)
        w, b = rng.uniform(14, 36), rng.normal(0, 0.3)
        t.stroke(x + 5, y, np.pi / 2, L, w, b, tone(v - 0.3), 0.1, 0.3)
        t.stroke(x, y, np.pi / 2, L, w * 0.8, b, tone(v), 0.25 + 0.6 * f, 0.3)
        t.stroke(x - w * 0.2, y + 12, np.pi / 2, L * 0.7, w * 0.22, b, tone(v + 0.22))
    for _ in range(5):
        x, y = rng.uniform(0, S, 2)
        for r in range(4):
            t.poly(blob(x, y, 62 - r * 15, 82 - r * 20, 0, 0.12), tone(0.14 - 0.17 * (r % 2) - r * 0.05), 0.75 - r * 0.15)
    return t.done(1.0)


def fur():
    t = Tile(-0.36, 0.05)
    flow = noise(S, 3, 3, 4)
    for i in range(6200):
        f = i / 6200
        x, y = rng.uniform(0, S, 2)
        a = np.pi / 2 + (flow[int(y), int(x)] - 0.5) * 2.4 + rng.normal(0, 0.2)
        v = -0.32 + 0.56 * f + rng.normal(0, 0.07)
        t.stroke(x, y, a, rng.uniform(42, 95), rng.uniform(7, 13), rng.normal(0, 0.55), tone(v), 0.1 + 0.8 * f)
    return t.done(0.7)


def knit():
    t = Tile(-0.55, 0.0)
    cols, rows = 12, 16
    w, h = S / cols, S / rows
    for j in range(rows + 1):
        for i in range(cols):
            v = 0.08 + rng.normal(0, 0.05) + (0.07 if j % 4 == 0 else 0)
            for k in (-1, 1):
                cx, cy = (i + 0.5 + k * 0.235) * w, (j + 0.5) * h
                t.poly(blob(cx + 2, cy + 5, w * 0.24, h * 0.74, -k * 0.42), tone(v - 0.42), 0.2)
                t.poly(blob(cx, cy, w * 0.215, h * 0.69, -k * 0.42), tone(v), 0.72)
                t.poly(blob(cx - 4, cy - 6, w * 0.08, h * 0.42, -k * 0.42), tone(v + 0.24), 0.95)
    return t.done(1.6)


def feathers():
    t = Tile(-0.4, 0.0)
    cols, rows = 7, 9
    w, h = S / cols, S / rows
    for j in range(rows, -2, -1):
        for i in range(cols):
            cx, cy = (i + 0.5 * (j % 2)) * w + rng.normal(0, 4), j * h + rng.normal(0, 4)
            v = rng.normal(0.02, 0.06)
            t.poly(blob(cx, cy + 9, w * 0.62, h * 1.06, 0, 0.03), tone(v - 0.45), 0.15)
            t.poly(blob(cx, cy, w * 0.6, h * 1.0, 0, 0.03), tone(v + 0.12), 0.8)
            t.poly(blob(cx, cy - 12, w * 0.5, h * 0.88, 0, 0.03), tone(v - 0.04), 0.6)
            for q in range(-5, 6):
                t.stroke(cx, cy - h * 0.35 + abs(q) * 5, np.pi / 2 - q * 0.17, h * 1.1, 4, 0, tone(v - 0.17 if q % 2 else v + 0.06))
            t.stroke(cx, cy - h * 0.8, np.pi / 2, h * 1.6, 8, 0, tone(v + 0.3), 0.9)
    return t.done(1.0)


def bricks():
    t = Tile(-0.3, 0.15)
    rows, cols = 8, 4
    h, w = S / rows, S / cols
    for j in range(rows):
        for i in range(cols):
            cx, cy = (i + 0.5 + 0.5 * (j % 2)) * w + rng.normal(0, 4), (j + 0.5) * h + rng.normal(0, 3)
            v = rng.normal(0.04, 0.07)
            rx, ry = w * 0.45 + rng.normal(0, 4), h * 0.41
            t.poly(blob(cx, cy + 5, rx + 2, ry + 3, 0, 0.02, 30, 5), tone(v - 0.34), 0.3)
            t.poly(blob(cx, cy, rx, ry, 0, 0.02, 30, 5), tone(v), 0.8)
            t.poly(blob(cx - 3, cy - ry * 0.62, rx * 0.88, ry * 0.2, 0, 0.05, 24, 4), tone(v + 0.15), 0.9)
            for _ in range(7):
                q = rng.uniform(-1, 1, 2) * (rx * 0.7, ry * 0.6)
                t.stroke(cx + q[0], cy + q[1], rng.normal(0, 0.2), rng.uniform(30, 90), rng.uniform(4, 9), 0, tone(v + rng.normal(0, 0.08)))
    t.wash(noise(S, 4, 5, 5), 0.07)
    return t.done(1.6)


def cap():
    t = Tile(0, 0.4)
    t.wash(noise(S, 4, 5, 6), 0.14)
    for _ in range(420):
        r = rng.uniform(6, 22)
        v = rng.uniform(-0.2, 0.22)
        t.poly(blob(*rng.uniform(0, S, 2), r * 1.3, r, rng.uniform(0, 3), 0.15), tone(v), 0.4 + v)
    for _ in range(900):
        t.stroke(*rng.uniform(0, S, 2), rng.normal(np.pi / 2, 0.12), rng.uniform(50, 150), rng.uniform(3, 7), rng.normal(0, 0.15), tone(rng.uniform(-0.17, 0.14)))
    return t.done(2.0)


def voronoi(n, seed, squash=1.0, grid=0):
    """Distances to the two nearest of n points. With a grid, points sit in loose rows."""
    r = np.random.default_rng(seed)
    p = r.random((n, 2)) * S
    if grid:
        gx, gy = np.meshgrid(np.arange(grid), np.arange(grid))
        gx = gx + 0.5 * (gy % 2)
        p = (np.stack([gx, gy], -1).reshape(-1, 2) + 0.5 + r.uniform(-0.24, 0.24, (n, 2))) * S / grid
        p %= S
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    d1 = np.full((S, S), 1e9, np.float32)
    d2 = d1.copy()
    who = np.zeros((S, S), np.int32)
    for i, (x, y) in enumerate(p):
        dx = np.abs(xx - x)
        dy = np.abs(yy - y)
        d = np.hypot(np.minimum(dx, S - dx), np.minimum(dy, S - dy) * squash)
        near = d < d1
        d2 = np.where(near, d1, np.minimum(d2, d))
        d1 = np.where(near, d, d1)
        who[near] = i
    return d1, d2, who, p


def rock():
    d1, d2, who, p = voronoi(46, 8, 1.7)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    r = np.random.default_rng(9)
    tilt = r.normal(0, 1, (46, 2))
    dx = (xx - p[who, 0] + S / 2) % S - S / 2
    dy = (yy - p[who, 1] + S / 2) % S - S / 2
    face = (dx * tilt[who, 0] + dy * tilt[who, 1]) / 420
    edge = np.clip((d2 - d1) / 26, 0, 1)
    v = -0.02 + r.normal(0, 0.09, 46)[who] + face * 0.55 - (1 - edge) * 0.36 + ((edge > 0.55) & (edge < 0.95) & (dy < 0)) * 0.13
    v += (noise(S, 8, 5, 10) - 0.5) * 0.3
    t = Tile()
    t.rgb = tone(np.clip(v, -0.75, 0.6))
    t.h = np.clip(edge * 0.6 + face * 0.7 + 0.2, 0, 1).astype(np.float32)
    for _ in range(420):
        t.stroke(*rng.uniform(0, S, 2), rng.normal(0.2, 0.3), rng.uniform(30, 90), rng.uniform(3, 7), 0, tone(rng.uniform(-0.1, 0.08)))
    return t.done(1.3)


def planks():
    t = Tile(-0.6, 0.0)
    n = 5
    h = S / n
    for j in range(n):
        v = rng.normal(0.02, 0.1)
        y0, y1 = j * h + 7, (j + 1) * h - 7
        t.poly([(-40, y0), (S + 40, y0), (S + 40, y1), (-40, y1)], tone(v), 0.7)
        for _ in range(80):
            y = rng.uniform(y0 + 5, y1 - 5)
            t.stroke(rng.uniform(0, S), y, rng.normal(0, 0.012), rng.uniform(160, 620), rng.uniform(3, 10), rng.normal(0, 0.02), tone(v + rng.choice([-0.22, -0.12, 0.12, 0.2])), 0.7 + rng.uniform(-0.18, 0.05))
        t.poly([(-40, y0), (S + 40, y0), (S + 40, y0 + 8), (-40, y0 + 8)], tone(v + 0.28), 0.8)
        kx, ky = rng.uniform(100, S - 100), (y0 + y1) / 2
        for q in range(4):
            t.poly(blob(kx, ky, 56 - q * 13, 32 - q * 8, 0, 0.1), tone(v - 0.05 - 0.13 * (q % 2) - q * 0.05), 0.6 - q * 0.08)
        for x in (S * 0.06, S * 0.94):
            t.poly(blob(x, ky + 3, 13, 13), tone(-0.6), 0.5)
            t.poly(blob(x, ky, 12, 12), tone(-0.12), 0.9)
            t.poly(blob(x - 3, ky - 4, 5, 4), tone(0.4))
    return t.done(1.0)


def asphalt():
    t = Tile(0, 0.4)
    t.wash(noise(S, 8, 5, 11), 0.08)
    for i in range(3600):
        r = rng.uniform(3, 11)
        v = rng.normal(0, 0.12)
        x, y = rng.uniform(0, S, 2)
        if r > 7:
            t.poly(blob(x + 1, y + 3, r, r * 0.8, 0, 0.2, 9), tone(v - 0.22))
        t.poly(blob(x, y, r, r * 0.8, rng.uniform(0, 3), 0.2, 9), tone(v), 0.4 + v + r * 0.02)
    return t.done(0.8)


def sand():
    t = Tile(0, 0.4)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S * 2 * np.pi
    wave = np.sin(yy * 6 + np.sin(xx * 2) * 1.1 + np.sin(xx * 3 + 1) * 0.5)
    t.rgb = tone(wave * 0.12 + (noise(S, 6, 5, 12) - 0.5) * 0.25)
    t.h = (0.5 + wave * 0.35).astype(np.float32)
    for _ in range(1500):
        r = rng.uniform(2, 6)
        t.poly(blob(*rng.uniform(0, S, 2), r, r, 0, 0.2, 7), tone(rng.normal(0, 0.2)))
    for _ in range(46):
        x, y = rng.uniform(0, S, 2)
        r = rng.uniform(10, 24)
        t.poly(blob(x + 2, y + 7, r * 1.25, r, 0, 0.15), tone(-0.38))
        t.poly(blob(x, y, r * 1.25, r, 0, 0.15), tone(0.05), 0.9)
        t.poly(blob(x - r * 0.3, y - r * 0.3, r * 0.6, r * 0.4, 0, 0.1), tone(0.3))
    return t.done(1.2)


def rubber():
    t = Tile(-0.12, 0.2)
    n = 8
    w = S / n
    for i in range(n):
        for j in range(n):
            for k in (0, 1):
                x, y = (i + k * 0.5) * w, (j + k * 0.5) * w
                t.poly(blob(x, y + 5, w * 0.36, w * 0.2, 0.5 if k else -0.5, 0, 24, 5), tone(-0.4), 0.2)
                t.poly(blob(x, y, w * 0.35, w * 0.19, 0.5 if k else -0.5, 0, 24, 5), tone(0.12), 0.9)
                t.poly(blob(x, y - 6, w * 0.28, w * 0.06, 0.5 if k else -0.5, 0, 20, 4), tone(0.4))
    t.wash(noise(S, 8, 4, 13), 0.12)
    return t.done(1.2)


def road():
    """Lilac flagstones with a worn driving line and painted dashes. Full colour."""
    d1, d2, who, _ = voronoi(324, 21, 1.0, 18)
    r = np.random.default_rng(22)
    base = np.array([184, 170, 220], np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    warp = (noise(S, 16, 4, 23) - 0.5) * 8
    # Rounded corners: stones shrink where three meet.
    edge = np.clip((d2 - d1 - np.clip(d1 - 31, 0, 32) * 0.35 + warp) / 12, 0, 1)
    v = r.normal(0, 0.032, 324)[who] - (1 - edge) * 0.13 + ((edge > 0.6) & (edge < 1)) * 0.045
    v += (noise(S, 8, 6, 24) - 0.5) * 0.12
    lane = np.exp(-(((xx - 0.31) / 0.1) ** 2)) + np.exp(-(((xx - 0.69) / 0.1) ** 2))
    v -= lane * 0.055 * (0.7 + 0.6 * noise(S, 4, 4, 25))
    v += np.where(np.sin(yy * 2 * np.pi) > 0, 0.055, -0.02)
    v -= np.clip(np.abs(xx - 0.5) * 2 - 0.86, 0, 1) * 1.1
    rgb = base * (1 + v[..., None] * np.array([1.05, 1.1, 0.8], np.float32))
    t = Tile()
    t.rgb = rgb.astype(np.float32)
    t.h = (0.35 + edge * 0.4).astype(np.float32)
    for _ in range(900):
        x, y = rng.uniform(0, S, 2)
        c = t.rgb[int(y), int(x)] * (1 + rng.normal(0, 0.018))
        t.poly(blob(x, y, rng.uniform(4, 12), rng.uniform(10, 34), rng.normal(0, 0.2), 0.1), c)
    wear = noise(S, 32, 4, 26)
    for x in (S * 0.5,):
        for k in range(2):
            y = S * (0.16 + k * 0.5)
            m = Tile(0, 0)
            m.h[:] = 0
            m.poly(blob(x, y, 15, 105, 0, 0.03, 40, 6), tone(0), 1)
            mask = (m.h > 0.5) & (wear > 0.3)
            t.rgb[mask] = t.rgb[mask] * 0.22 + np.array([255, 246, 226], np.float32) * 0.78
    pad = np.pad(t.h, 16, mode="wrap")
    h = cv2.GaussianBlur(pad, (0, 0), 1.5)[16:-16, 16:-16]
    return np.clip(t.rgb, 0, 255), h


def kerb():
    """Rounded painted stones, coral then cream."""
    t = Tile(-0.5, 0.0)
    t.rgb[:] = (120, 92, 140)
    cols = [np.array([255, 107, 107], np.float32), np.array([255, 243, 220], np.float32)]
    for j in range(4):
        c = cols[(j // 2) % 2]
        y = (j + 0.5) * S / 4
        t.poly(blob(S / 2, y + 10, S * 0.485, S * 0.122, 0, 0.0, 40, 7), c * (0.68, 0.62, 0.72), 0.4)
        t.poly(blob(S / 2, y - 4, S * 0.48, S * 0.108, 0, 0.0, 40, 7), c * rng.uniform(0.95, 1.0), 0.85)
        t.poly(blob(S / 2, y - S * 0.075, S * 0.44, S * 0.014, 0, 0.0, 30, 4), np.minimum(255, c * 1.12 + 12), 0.95)
        for _ in range(46):
            t.stroke(rng.uniform(S * 0.06, S * 0.8), y + rng.uniform(-0.08, 0.08) * S, rng.normal(0, 0.1), rng.uniform(60, 190), rng.uniform(5, 13), 0, c * rng.uniform(0.88, 1.03))
    return np.clip(cv2.resize(t.rgb, (N // 2, N // 2), interpolation=cv2.INTER_AREA), 0, 255)


def main():
    os.makedirs(OUT, exist_ok=True)
    layers = [paint, grass, leaves, bark, fur, knit, feathers, bricks, cap, rock, planks, asphalt, sand, rubber]
    tiles = [f() for f in layers]
    save = lambda name, img, q: cv2.imwrite(os.path.join(OUT, name), img, [cv2.IMWRITE_WEBP_QUALITY, q])
    bgr = lambda a: a[..., ::-1].astype(np.uint8)
    save("paint.webp", bgr(np.concatenate([c for c, _ in tiles])), 82)
    save("bumps.webp", (np.concatenate([h for _, h in tiles]) * 255).astype(np.uint8), 70)
    c, h = road()
    save("road.webp", bgr(c), 84)
    save("road-bumps.webp", (cv2.resize(h, (N, N), interpolation=cv2.INTER_AREA) * 255).astype(np.uint8), 70)
    save("kerb.webp", bgr(kerb()), 86)
    print({f: os.path.getsize(os.path.join(OUT, f)) // 1024 for f in sorted(os.listdir(OUT))}, "kB")


if __name__ == "__main__":
    main()
