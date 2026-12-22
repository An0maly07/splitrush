"""Makes every surface texture in the game.

    pip install numpy scipy opencv-python-headless
    python3 tools/textures.py            # writes src/textures/*.webp

surfaces.webp holds one 512 px tile per surface, stacked top to bottom. Its colours multiply the colour of whatever they
are put on: mid grey leaves it alone. heights.webp holds the matching heights, which the game turns into slopes, gloss
and shade when it loads. The order must match TILES in src/render/surfaces.ts.
"""
import json
import os
import tempfile
import urllib.request
import cv2
import numpy as np
from scipy.spatial import cKDTree

N = 512
S = 2 * N  # drawn at double size, then shrunk for clean edges
rng = np.random.default_rng(7)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "src", "textures")
YY, XX = np.mgrid[0:S, 0:S].astype(np.float32)


def noise(cells, octaves=5, seed=0, fall=0.5, size=S):
    """Smooth tiling noise, centred on nothing and roughly from -1 to 1."""
    r = np.random.default_rng(seed)
    out, amp = np.zeros((size, size), np.float32), 1.0
    for o in range(octaves):
        c = cells * 2**o
        if c > size // 2:
            break
        g = np.pad(r.standard_normal((c, c)).astype(np.float32), 2, mode="wrap")
        k = size // c
        out += amp * cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)[2 * k:2 * k + size, 2 * k:2 * k + size]
        amp *= fall
    return out / (np.abs(out).max() + 1e-6)


def blur(a, r):
    p = int(r * 4) + 2
    q = np.pad(a, [(p, p), (p, p)] + [(0, 0)] * (a.ndim - 2), mode="wrap")
    return cv2.GaussianBlur(q, (0, 0), r)[p:-p, p:-p]


def unit(a):
    return (a - a.min()) / (np.ptp(a) + 1e-6)


def cells(points):
    """For every pixel: distance to the two nearest points, and which is nearest. Wraps around."""
    tree = cKDTree(points % S, boxsize=S)
    d, who = tree.query(np.stack([XX, YY], -1).reshape(-1, 2) % S, k=2, workers=-1)
    return d[:, 0].reshape(S, S).astype(np.float32), d[:, 1].reshape(S, S).astype(np.float32), who[:, 0].reshape(S, S)


def finish(value, height, tint=None):
    """Brightness around 1 and height from 0 to 1, as a tile whose average colour is neutral."""
    rgb = np.repeat(value[..., None], 3, -1).astype(np.float32)
    if tint is not None:
        rgb = rgb * tint
    rgb = cv2.resize(rgb, (N, N), interpolation=cv2.INTER_AREA)
    rgb *= 1 / rgb.mean((0, 1), keepdims=True)
    return np.clip(rgb * 128, 0, 255), cv2.resize(np.clip(height, 0, 1).astype(np.float32), (N, N), interpolation=cv2.INTER_AREA)


def paint():
    # Sprayed metal: almost flat, with the faint ripple that real paint has.
    return finish(1 + noise(8, 5, 1) * 0.02, 0.5 + noise(32, 3, 2) * 0.05)


def fur():
    # Every strand is a dot. How high it stands says how far up the coat it still shows.
    p = rng.uniform(0, S, (5200, 2))
    d1, _, who = cells(p)
    length = rng.uniform(0.45, 1.0, len(p))[who]
    clump = 0.75 + 0.25 * noise(8, 3, 3)
    h = np.clip(1.2 - (d1 / 10) ** 1.8, 0, 1) * length * clump
    return finish(1 + rng.normal(0, 0.09, len(p))[who] + noise(6, 3, 4) * 0.08, h)


def knit():
    cols, rows = 16, 20
    w, h = S / cols, S / rows
    height, strand = np.zeros((S, S), np.float32), np.zeros((S, S), np.float32)
    for k in (-1, 1):
        for shift in (0, 1):
            u = (XX / w) % 1 - 0.5 - k * 0.235
            v = ((YY / h - shift) % 2) - 1
            a = -k * 0.42
            x = u * w * np.cos(a) + v * h * np.sin(a)
            y = -u * w * np.sin(a) + v * h * np.cos(a)
            q = (x / (w * 0.27)) ** 2 + (y / (h * 0.86)) ** 2
            bump = np.sqrt(np.clip(1 - q, 0, 1)) * (0.86 + 0.14 * np.cos(np.clip(y / h, -1, 1) * 2))
            twist = np.sin((x * 1.6 + y * 1.0) * 0.55)
            over = bump > height
            height = np.where(over, bump, height)
            strand = np.where(over, twist, strand)
    fluff = noise(128, 3, 6)
    height = np.clip(height + strand * 0.06 * (height > 0.1) + fluff * 0.05, 0, 1)
    return finish(0.42 + 0.62 * height + strand * 0.06 + fluff * 0.06, height)


def cap():
    # Smooth, waxy skin with faint streaks and pores.
    streak = blur(rng.standard_normal((S, S)).astype(np.float32), 2)
    streak = cv2.resize(streak[:, ::8], (S, S), interpolation=cv2.INTER_CUBIC)
    v = 1 + noise(4, 5, 9) * 0.12 + unit(streak) * 0.05
    return finish(v, 0.5 + noise(16, 5, 10) * 0.28)


def rubber():
    v = 1 + noise(8, 6, 12) * 0.12 + noise(128, 2, 13) * 0.08
    return finish(v, 0.5 + noise(64, 3, 14) * 0.25)


SYNTHETIC = dict(paint=paint, fur=fur, knit=knit, cap=cap, rubber=rubber)

# ---- Leaves, needles, blossom and grass blades: pictures with see-through edges, for cards ----

class Card:
    """One 512 px picture, drawn at double size."""

    def __init__(self, seed):
        self.rgb = np.full((S, S, 3), 90, np.float32)
        self.a = np.zeros((S, S), np.float32)
        self.r = np.random.default_rng(seed)

    def poly(self, pts, colour):
        q = np.round(np.asarray(pts) * 16).astype(np.int32)
        cv2.fillPoly(self.rgb, [q], [float(c) for c in colour], cv2.LINE_AA, 4)
        cv2.fillPoly(self.a, [q], 1.0, cv2.LINE_AA, 4)

    def blade(self, spine, widths, light, warm=0.0):
        """A tapering shape along a curve: one side lit, one side in shade, with a pale rib."""
        spine = np.asarray(spine, np.float32)
        d = np.gradient(spine, axis=0)
        n = np.stack([-d[:, 1], d[:, 0]], 1) / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-6)
        w = np.asarray(widths, np.float32)[:, None]
        left, right = spine + n * w, spine - n * w
        c = np.array([1 + warm, 1.0, 1 - warm * 1.4]) * 128 * light
        self.poly(np.concatenate([left, spine[::-1]]), c * 1.08)
        self.poly(np.concatenate([right, spine[::-1]]), c * 0.88)
        return left, right, c

    def leaf(self, x, y, angle, length, fat, light, warm=0.0):
        t = np.linspace(0, 1, 12)
        bend = self.r.normal(0, 0.35)
        a = angle + bend * t
        spine = np.stack([x + np.cumsum(np.cos(a)) * length / 12, y + np.cumsum(np.sin(a)) * length / 12], 1)
        w = length * fat * np.sin(np.pi * t ** 0.75) ** 0.8 * 0.5
        left, right, c = self.blade(spine, w, light, warm)
        for i in range(2, 10, 2):
            for side in (left, right):
                cv2.line(self.rgb, *(tuple(int(v * 16) for v in p) for p in (spine[i], side[min(11, i + 2)])), [float(v) for v in c * 1.14], 1, cv2.LINE_AA, 4)
        cv2.polylines(self.rgb, [np.round(spine * 16).astype(np.int32)], False, [float(v) for v in c * 1.35], 2, cv2.LINE_AA, 4)

    def stem(self, pts, width, light=0.62):
        q = [np.round(np.asarray(pts) * 16).astype(np.int32)]
        cv2.polylines(self.rgb, q, False, [128 * light * 1.15, 128 * light, 128 * light * 0.8], width, cv2.LINE_AA, 4)
        cv2.polylines(self.a, q, False, 1.0, width, cv2.LINE_AA, 4)

    def done(self):
        # Spread the colours outwards, so no dark edge shows where the picture ends.
        solid = (self.a > 0.6).astype(np.uint8)
        _, near = cv2.distanceTransformWithLabels(1 - solid, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
        ys, xs = np.nonzero(solid)
        table = np.zeros((near.max() + 1, 2), np.int64)
        table[near[ys, xs]] = np.stack([ys, xs], 1)
        full = self.rgb[table[near][..., 0], table[near][..., 1]]
        small = lambda q: cv2.resize(q, (N, N), interpolation=cv2.INTER_AREA)
        return np.clip(small(full), 0, 255), np.clip(small(self.a), 0, 1)


def spray():
    """A ball of leafy twigs, filling the square."""
    c = Card(41)
    jobs = []
    for k in range(15):
        a = k * 0.4189 + c.r.normal(0, 0.1)
        L = S * (0.42 if k % 2 else 0.27) * c.r.uniform(0.92, 1.02)
        t = np.linspace(0, 1, 9)[:, None]
        bend = c.r.normal(0, 0.25)
        pts = np.array([[S / 2, S / 2]]) + np.concatenate([np.cos(a + bend * t), np.sin(a + bend * t)], 1) * t * L
        c.stem(pts, 7 if k % 2 else 9)
        for i in range(1, 9):
            for side in (-1, 1):
                jobs.append((pts[i], a + bend * i / 8 + side * c.r.uniform(0.5, 1.2)))
        jobs.append((pts[8], a))
    order = c.r.permutation(len(jobs))
    for n, i in enumerate(order):
        (x, y), a = jobs[i]
        f = n / len(jobs)
        c.leaf(x, y, a, c.r.uniform(74, 112), c.r.uniform(0.44, 0.58), 0.62 + 0.55 * f + c.r.normal(0, 0.07), c.r.normal(0.03, 0.05))
    return c.done()


def bough():
    """A spruce branch with its root at the bottom: uneven twigs with twigs of their own, dark inside and pale at the tips."""
    c = Card(42)
    twigs = [(np.array([[S / 2, S * 0.99], [S / 2 + 8, S * 0.5], [S / 2 - 4, S * 0.07]]), 12, 1.0)]
    for i in range(11):
        for side in (-1, 1):
            y = S * (0.88 - i * 0.071) + c.r.normal(0, S * 0.012)
            r = (S * 0.43 * (1 - (i / 11.5) ** 1.35) + 26) * c.r.uniform(0.66, 1.06)
            rise = c.r.uniform(0.5, 0.8)
            p = np.array([[S / 2, y], [S / 2 + side * r * 0.5, y - r * rise * 0.42], [S / 2 + side * r, y - r * rise]])
            twigs.append((p, 6, 0.9))
            # Smaller twigs along it, on both sides.
            for t in (0.4, 0.62, 0.82)[: 1 + int(r > S * 0.15) + int(r > S * 0.28)]:
                q = (1 - t) ** 2 * p[0] + 2 * t * (1 - t) * p[1] + t * t * p[2]
                way = np.arctan2(p[2][1] - p[0][1], p[2][0] - p[0][0]) + c.r.choice([-1, 1]) * c.r.uniform(0.5, 0.8)
                l = r * (1 - t * 0.6) * 0.42
                e = q + np.array([np.cos(way), np.sin(way)]) * l
                twigs.append((np.array([q, (q + e) / 2, e]), 4, 0.75))
    for layer in range(3):
        for pts, width, thick in twigs:
            p0, p1, p2 = pts
            L = np.linalg.norm(p2 - p0)
            for _ in range(int(L * 0.4)):
                t = c.r.uniform(0.02, 1)
                q = (1 - t) ** 2 * p0 + 2 * t * (1 - t) * p1 + t * t * p2
                d = 2 * (1 - t) * (p1 - p0) + 2 * t * (p2 - p1)
                a = np.arctan2(d[1], d[0]) + c.r.choice([-1, 1]) * c.r.uniform(0.3, 0.95)
                l = c.r.uniform(18, 34) * thick * (1 - 0.25 * t)
                e = q + np.array([np.cos(a), np.sin(a)]) * l
                # How far out on the branch this is, from 0 to 1.
                out = min(1.0, np.hypot(q[0] - S / 2, (S - q[1]) * 0.55) / (S * 0.5))
                light = (0.34 + 0.3 * layer) * (0.72 + 0.5 * out) + c.r.normal(0, 0.09)
                c.blade([q, (q + e) / 2 + c.r.normal(0, 1.5, 2), e], [1.7, 2.4, 0.5], max(0.15, light), c.r.normal(0.02, 0.05))
            if layer == 0:
                c.stem(pts, width, 0.45)
    return c.done()


def blossom():
    """Clusters of five-petalled flowers on thin twigs."""
    c = Card(43)
    spots = []
    for k in range(13):
        a = k * 0.4833
        t = np.linspace(0, 1, 7)[:, None]
        pts = np.array([[S / 2, S / 2]]) + np.concatenate([np.cos(a + 0.2 * t), np.sin(a + 0.2 * t)], 1) * t * S * (0.42 if k % 2 else 0.3)
        c.stem(pts, 7, 0.45)
        for i in range(1, 7):
            for _ in range(4):
                spots.append(pts[i] + c.r.normal(0, 34, 2))
    for n, (x, y) in enumerate(np.array(spots)[c.r.permutation(len(spots))]):
        f, R, turn = n / len(spots), c.r.uniform(24, 36), c.r.uniform(0, 7)
        light = 0.72 + 0.42 * f + c.r.normal(0, 0.05)
        for i in range(5):
            b = turn + i * 1.2566
            c.leaf(x, y, b, R, 0.85, light * c.r.uniform(0.93, 1.07))
        cv2.circle(c.rgb, (int(x), int(y)), 6, [150.0, 95.0, 60.0], -1, cv2.LINE_AA)
    return c.done()


def blades():
    """A clump of grass."""
    c = Card(44)
    n = 150
    for i in range(n):
        f = i / n
        x = S * (0.5 + np.clip(c.r.normal(0, 0.17), -0.42, 0.42))
        lean = (x / S - 0.5) * 0.7 + c.r.normal(0, 0.3)
        H = S * c.r.uniform(0.4, 0.95) * (1 - 0.4 * f)
        t = np.linspace(0, 1, 12)
        spine = np.stack([np.clip(x + lean * H * 0.75 * t ** 1.8, 8, S - 8), S * 1.0 - H * t * (1 - 0.12 * t * abs(lean))], 1)
        w = c.r.uniform(5, 10) * (1 - t) ** 0.7
        light = 0.62 + 0.5 * f + c.r.normal(0, 0.07)
        c.blade(spine, w, light, c.r.normal(0.05, 0.06))
    # Darker near the ground, where the light does not reach.
    c.rgb *= np.interp(YY / S, [0, 0.55, 1], [1.12, 1.0, 0.5])[..., None]
    return c.done()


CARDS = [spray, bough, blossom, blades]

# ---- The road and its kerbs, in full colour ----

def road():
    """Asphalt for the whole width of the road: worn lines, darker wheel tracks, patches and cracks."""
    u, v = XX / S, YY / S
    broad, fine = noise(4, 6, 21), noise(32, 5, 22)
    value = 1 + broad * 0.13 + fine * 0.07
    for x in (0.3, 0.42, 0.58, 0.7):
        value -= np.exp(-(((u - x + noise(4, 2, 23) * 0.006) / 0.032) ** 2)) * 0.13 * (0.75 + 0.4 * noise(8, 4, 24))
    # Dust gathers at the edges.
    dust = np.clip((np.abs(u - 0.5) * 2 - 0.86) / 0.14, 0, 1) * (0.6 + 0.6 * unit(noise(16, 5, 25)))
    rgb = np.array([114, 114, 116], np.float32) * value[..., None]
    rgb = rgb * (1 - dust[..., None] * 0.55) + np.array([150, 136, 112], np.float32) * dust[..., None] * 0.55
    height = 0.55 + fine * 0.05
    # Cracks follow the borders between big uneven cells, but only in places.
    d1, d2, _ = cells(rng.uniform(0, S, (34, 2)))
    crack = np.exp(-(((d2 - d1) + noise(32, 4, 26) * 26) / 2.2) ** 2) * np.clip(noise(4, 3, 27) * 3 - 0.5, 0, 1)
    rgb *= 1 - crack[..., None] * 0.3
    height -= crack * 0.2
    # Painted lines, worn away where the wheels run.
    wear = unit(noise(64, 4, 28)) * 0.7 + unit(noise(8, 4, 29)) * 0.3
    def line(d, half, strong):
        nonlocal rgb, height
        on = np.clip((half - d) / 0.0016 + 0.5, 0, 1) * np.clip((wear - strong) / 0.1, 0, 1) * 0.92
        rgb = rgb * (1 - on[..., None]) + np.array([232, 231, 224], np.float32) * (0.94 + 0.1 * fine[..., None]) * on[..., None]
        height += on * 0.03
    for x in (0.04, 0.96):
        line(np.abs(u - x), 0.0065, 0.3)
    dash = np.maximum(np.abs(u - 0.5) - 0.0065, np.abs((v * 2) % 1 - 0.5) / 2 * 1.0 - 0.09)
    line(dash, 0.0, 0.33)
    return np.clip(rgb, 0, 255), np.clip(height, 0, 1)


def kerb():
    """Painted concrete blocks, red then white, with chipped edges and tyre marks."""
    rgb, height = np.zeros((S, S, 3), np.float32), np.zeros((S, S), np.float32)
    block = np.floor(YY / S * 4).astype(int)
    along = YY / S * 4 % 1
    gap = np.clip((np.minimum(along, 1 - along) - 0.006 + noise(32, 4, 31) * 0.004) / 0.012, 0, 1)
    red, white, bare = (np.array(c, np.float32) for c in ([196, 40, 36], [226, 224, 216], [140, 136, 128]))
    rgb[:] = np.where(((block // 2) % 2 == 0)[..., None], red, white)
    chip = np.clip((unit(noise(32, 6, 32)) - 0.77 + (1 - gap) * 0.3) / 0.05, 0, 1)
    rgb = rgb * (1 - chip[..., None]) + bare * chip[..., None]
    marks = np.clip(noise(8, 2, 33) * 1.2, 0, 1) * np.clip(noise(4, 5, 34) + 0.3, 0, 1)
    rgb *= (1 + noise(16, 6, 35) * 0.1 - marks * 0.35)[..., None] * (0.35 + 0.65 * gap[..., None])
    return cv2.resize(np.clip(rgb, 0, 255), (N, N), interpolation=cv2.INTER_AREA)

# ---- Photographed surfaces, all CC0 from polyhaven.com ----

# The picture, how strong its light and dark is, how much of its own colour stays, and how much of the broad patches stay.
SCANS = dict(
    grass=("leafy_grass", 1.0, 0.25, 0.3), leaf=("forest_leaves_03", 0.7, 0.4, 0.3), bark=("bark_brown_02", 0.9, 0.35, 0.4),
    shingle=("grey_roof_tiles_02", 1.0, 0.5, 0.7), brick=("brick_wall_10", 0.8, 0.5, 0.7), rock=("rock_face_03", 1.1, 0.6, 0.8),
    plank=("wood_planks", 1.1, 0.7, 0.8), asphalt=("asphalt_04", 1.3, 0.3, 0.5), sand=("sand_01", 0.9, 0.5, 0.5), dirt=("brown_mud_dry", 0.9, 0.5, 0.5),
)


def photo(name, part):
    """One picture from Poly Haven, kept in the temporary folder for next time."""
    path = os.path.join(tempfile.gettempdir(), "ph", f"{name}_{ {'Diffuse': 'diff', 'Displacement': 'disp'}[part]}.jpg")
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        get = lambda url: urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "texture-tool/1.0"}), timeout=60).read()
        url = json.loads(get("https://api.polyhaven.com/files/" + name))[part]["1k"]["jpg"]["url"]
        with open(path, "wb") as f:
            f.write(get(url))
    return cv2.resize(cv2.imread(path, cv2.IMREAD_COLOR if part == "Diffuse" else cv2.IMREAD_GRAYSCALE), (S, S), interpolation=cv2.INTER_AREA).astype(np.float32) / 255


def scan(kind):
    name, force, own, broad = SCANS[kind]
    rgb = photo(name, "Diffuse")[..., ::-1] ** 2.2
    grey = rgb.mean(-1, keepdims=True)
    # Its own colour against the average one, softened: the colour comes from whatever wears the surface.
    tint = (rgb / (grey + 1e-3)) / (rgb.mean((0, 1)) / grey.mean())
    value = grey[..., 0] / (grey.mean() + 1e-6)
    patches = blur(value, 90)
    value = np.clip((value / patches) ** force * patches ** broad, 0.06, 3.2) ** (1 / 2.2)
    h = photo(name, "Displacement")
    h = h - blur(h, 90) * 0.6
    low, high = np.percentile(h, [1, 99])
    return finish(value, (h - low) / (high - low), np.clip(tint, 0.4, 2.2) ** (own / 2.2))


TILES = ["paint", "grass", "leaf", "bark", "fur", "knit", "shingle", "brick", "cap", "rock", "plank", "asphalt", "sand", "rubber", "dirt"]


def main():
    save = lambda name, img, q: cv2.imwrite(os.path.join(OUT, name), np.asarray(img)[..., ::-1].clip(0, 255).astype(np.uint8) if img.ndim == 3 and img.shape[2] == 3 else img.clip(0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])
    tiles = [SYNTHETIC[n]() if n in SYNTHETIC else scan(n) for n in TILES]
    save("surfaces.webp", np.concatenate([c for c, _ in tiles]), 86)
    save("heights.webp", np.concatenate([h for _, h in tiles]) * 255, 88)
    cards = [f() for f in CARDS]
    save("leaves.webp", np.concatenate([c for c, _ in cards]), 86)
    save("leaf-edges.webp", np.concatenate([a for _, a in cards]) * 255, 86)
    c, h = road()
    save("road.webp", c, 86)
    save("road-heights.webp", h * 255, 80)
    save("kerb.webp", kerb(), 88)
    print({f: os.path.getsize(os.path.join(OUT, f)) // 1024 for f in sorted(os.listdir(OUT))}, "kB")


if __name__ == "__main__":
    main()
