import * as THREE from 'three';
import { layerOf, type Surface } from './surfaces';

type V3 = [number, number, number];
type Measure = (x: number, y: number, z: number) => number;

interface Lump {
  far: Measure;
  colour: THREE.Color;
  surface: Surface;
  /** How long the fur is here, next to the longest. */
  fuzz: number;
  /** Metres over which it melts into its neighbours. */
  melt: number;
  cut: boolean;
  low: V3;
  high: V3;
  /** A ball around it all, to skip what is too far away to matter. */
  middle: V3;
  reach: number;
}

/**
 * Soft modelling: shapes that melt into each other like clay, with one smooth skin over all of them. Used for bodies,
 * faces and kart shells, where separate balls would show their seams.
 */
export class Clay {
  private readonly lumps: Lump[] = [];
  private surface: Surface = 'paint';
  private fuzz = 1;
  private melt = 0.06;
  private washes: ((p: THREE.Vector3, n: THREE.Vector3, colour: THREE.Color) => number | void)[] = [];

  use(surface: Surface, fuzz = 1) {
    this.surface = surface;
    this.fuzz = fuzz;
    return this;
  }

  soft(melt: number) {
    this.melt = melt;
    return this;
  }

  private put(colour: string, far: Measure, p: V3, reach: number, cut: boolean) {
    this.lumps.push({ far, colour: new THREE.Color(colour), surface: this.surface, fuzz: this.fuzz, melt: this.melt, cut, low: p.map((v) => v - reach) as V3, high: p.map((v) => v + reach) as V3, middle: p, reach });
    return this;
  }

  /** Changes colours after modelling, for every point on the skin. A number returned makes the fur there that much shorter. */
  wash(f: (p: THREE.Vector3, n: THREE.Vector3, colour: THREE.Color) => number | void) {
    this.washes.push(f);
    return this;
  }

  /** Clothes: the shape of a body, a little thicker, wherever `region` is below zero. */
  wear(colour: string, body: Clay, thick: number, region: Measure, middle: V3, reach: number) {
    return this.put(colour, (x, y, z) => Math.max(body.far(x, y, z) - thick, region(x, y, z)), middle, reach, false);
  }

  /** Turns a shape around its own middle. */
  private static turned(p: V3, r: V3, f: Measure): Measure {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...r)).transpose().elements;
    return (x, y, z) => {
      const a = x - p[0], b = y - p[1], c = z - p[2];
      return f(m[0] * a + m[4] * b + m[8] * c, m[1] * a + m[5] * b + m[9] * c, m[2] * a + m[6] * b + m[10] * c);
    };
  }

  ball(colour: string, r: number, p: V3, s: V3 | number = 1, rot: V3 = [0, 0, 0], cut = false) {
    const [a, b, c] = (typeof s === 'number' ? [s, s, s] : s).map((v) => v * r);
    return this.put(colour, Clay.turned(p, rot, (x, y, z) => {
      const k = Math.hypot(x / a, y / b, z / c), g = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
      return g < 1e-9 ? -Math.min(a, b, c) : (k * (k - 1)) / g;
    }), p, Math.max(a, b, c), cut);
  }

  /** A box with rounded edges. Sizes are from the middle to each side. */
  box(colour: string, size: V3, round: number, p: V3, rot: V3 = [0, 0, 0], cut = false) {
    const [a, b, c] = size.map((v) => v - round);
    return this.put(colour, Clay.turned(p, rot, (x, y, z) => {
      const i = Math.abs(x) - a, j = Math.abs(y) - b, k = Math.abs(z) - c;
      return Math.hypot(Math.max(i, 0), Math.max(j, 0), Math.max(k, 0)) + Math.min(Math.max(i, j, k), 0) - round;
    }), p, Math.hypot(...size), cut);
  }

  /** A limb from one point to another, thicker at one end if asked. */
  limb(colour: string, from: V3, to: V3, r0: number, r1 = r0, cut = false) {
    const d = to.map((v, i) => v - from[i]) as V3, l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, mid = from.map((v, i) => v + d[i] / 2) as V3;
    return this.put(colour, (x, y, z) => {
      const a = x - from[0], b = y - from[1], c = z - from[2], t = Math.min(1, Math.max(0, (a * d[0] + b * d[1] + c * d[2]) / l));
      return Math.hypot(a - d[0] * t, b - d[1] * t, c - d[2] * t) - r0 - (r1 - r0) * t;
    }, mid, Math.sqrt(l) / 2 + Math.max(r0, r1), cut);
  }

  /** Several limbs joined end to end. The radius runs from the first number to the last. */
  rope(colour: string, pts: V3[], radii: number[]) {
    const r = (i: number) => { const t = (i / (pts.length - 1)) * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(t)); return radii.length === 1 ? radii[0] : radii[k] + (radii[k + 1] - radii[k]) * (t - k); };
    for (let i = 0; i < pts.length - 1; i++) this.limb(colour, pts[i], pts[i + 1], r(i), r(i + 1));
    return this;
  }

  /** How far a point is from the skin: below zero is inside. */
  far(x: number, y: number, z: number) {
    let d = 1e3;
    for (const l of this.lumps) {
      const k = l.melt, m = l.middle, a = x - m[0], b = y - m[1], c = z - m[2], reach = l.reach + (l.cut ? k - d : d + k);
      // Nearer than this it cannot be.
      if (reach < 0 || a * a + b * b + c * c > reach * reach) continue;
      const e = l.far(x, y, z);
      if (l.cut) {
        const h = Math.max(0, k - Math.abs(-e - d)) / k;
        d = Math.max(d, -e) + (h * h * k) / 4;
      } else {
        const h = Math.max(0, k - Math.abs(e - d)) / k;
        d = Math.min(d, e) - (h * h * k) / 4;
      }
    }
    return d;
  }

  private normal(x: number, y: number, z: number, out: THREE.Vector3) {
    const e = 0.004;
    return out.set(this.far(x + e, y, z) - this.far(x - e, y, z), this.far(x, y + e, z) - this.far(x, y - e, z), this.far(x, y, z + e) - this.far(x, y, z - e)).normalize();
  }

  /** Drops a line onto the skin from outside. Returns null if it misses. */
  hit(from: THREE.Vector3, way: THREE.Vector3, reach = 4) {
    const p = from.clone();
    for (let i = 0, gone = 0; i < 90 && gone < reach; i++) {
      const d = this.far(p.x, p.y, p.z);
      if (d < 0.0008) return p;
      p.addScaledVector(way, d * 0.8);
      gone += d * 0.8;
    }
    return null;
  }

  /**
   * A crisp picture laid onto the skin: `at` gives a point above it for u and v from 0 to 1, and it is pushed along `way`
   * until it touches.
   */
  decal(at: (u: number, v: number) => V3, way: V3, nu: number, nv: number, lift = 0.006) {
    const pos: number[] = [], nor: number[] = [], idx: number[] = [], ok: boolean[] = [], w = new THREE.Vector3(...way).normalize(), n = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = this.hit(new THREE.Vector3(...at(i / nu, j / nv)), w);
      ok.push(!!p);
      if (!p) { pos.push(0, 0, 0); nor.push(0, 1, 0); continue; }
      this.normal(p.x, p.y, p.z, n);
      p.addScaledVector(n, lift);
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
    }
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), r = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) for (const t of [[j * r + i, j * r + i + 1, j * r + r + i], [j * r + i + 1, j * r + r + i + 1, j * r + r + i]]) {
      if (!t.every((k) => ok[k])) continue;
      [a, b, c].forEach((v, k) => v.fromArray(pos, t[k] * 3));
      n.fromArray(nor, t[0] * 3);
      idx.push(...(b.sub(a).cross(c.sub(a)).dot(n) > 0 ? t : [t[0], t[2], t[1]]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }

  /** The skin as a mesh, with points about `cell` metres apart. */
  build(cell: number) {
    const low = [0, 1, 2].map((i) => Math.min(...this.lumps.filter((l) => !l.cut).map((l) => l.low[i])) - cell * 2);
    const n = [0, 1, 2].map((i) => Math.ceil((Math.max(...this.lumps.filter((l) => !l.cut).map((l) => l.high[i])) + cell * 2 - low[i]) / cell) + 1);
    const [nx, ny, nz] = n, field = new Float32Array(nx * ny * nz).fill(1), at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
    // Measure every fourth point first, and look closely only where the skin can be.
    const step = 4, near = cell * step * 1.8;
    for (let k = 0; k < nz; k += step) for (let j = 0; j < ny; j += step) for (let i = 0; i < nx; i += step) {
      const d = this.far(low[0] + (i + step / 2) * cell, low[1] + (j + step / 2) * cell, low[2] + (k + step / 2) * cell), close = Math.abs(d) < near;
      for (let c = k; c < Math.min(nz, k + step); c++) for (let b = j; b < Math.min(ny, j + step); b++) for (let a = i; a < Math.min(nx, i + step); a++) {
        field[at(a, b, c)] = close ? this.far(low[0] + a * cell, low[1] + b * cell, low[2] + c * cell) : d;
      }
    }

    const pos: number[] = [], nor: number[] = [], col: number[] = [], lay: number[] = [], card: number[] = [], idx: number[] = [];
    const who = new Int32Array(nx * ny * nz).fill(-1), p = new THREE.Vector3(), q = new THREE.Vector3(), tint = new THREE.Color();
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const c0 = at(i, j, k), up = nx, over = nx * ny, inner = field[c0] < 0;
      if (field[c0 + 1] < 0 === inner && field[c0 + up] < 0 === inner && field[c0 + up + 1] < 0 === inner && field[c0 + over] < 0 === inner
        && field[c0 + over + 1] < 0 === inner && field[c0 + over + up] < 0 === inner && field[c0 + over + up + 1] < 0 === inner) continue;
      // One point per cell the skin passes through, in the middle of where it crosses the edges.
      let hits = 0;
      p.set(0, 0, 0);
      for (let e = 0; e < 12; e++) {
        const axis = e >> 2, u = e & 1, v = (e >> 1) & 1;
        const a = axis === 0 ? [0, u, v] : axis === 1 ? [u, 0, v] : [u, v, 0];
        const d0 = field[at(i + a[0], j + a[1], k + a[2])], d1 = field[at(i + a[0] + +(axis === 0), j + a[1] + +(axis === 1), k + a[2] + +(axis === 2))];
        if (d0 < 0 === d1 < 0) continue;
        a[axis] = d0 / (d0 - d1);
        p.x += a[0]; p.y += a[1]; p.z += a[2];
        hits++;
      }
      if (!hits) continue;
      p.multiplyScalar(cell / hits).add(q.set(low[0] + i * cell, low[1] + j * cell, low[2] + k * cell));
      for (let r = 0; r < 2; r++) p.addScaledVector(this.normal(p.x, p.y, p.z, q), -this.far(p.x, p.y, p.z));
      this.normal(p.x, p.y, p.z, q);
      who[at(i, j, k)] = pos.length / 3;
      pos.push(p.x, p.y, p.z);
      nor.push(q.x, q.y, q.z);
      // Colours melt too, but over a shorter way than the shapes.
      let d = 1e3, fuzz = 0, surface: Surface = 'paint';
      for (const l of this.lumps) {
        const m = l.melt * 0.45, gap = Math.hypot(p.x - l.middle[0], p.y - l.middle[1], p.z - l.middle[2]) - l.reach;
        if (l.cut ? -gap < d - m : gap > d + m) continue;
        const e = l.far(p.x, p.y, p.z), other = l.cut ? -e : e;
        const h = l.cut ? THREE.MathUtils.smoothstep(other - d, -m, m) : THREE.MathUtils.smoothstep(d - other, -m, m);
        tint.lerp(l.colour, h);
        fuzz += (l.fuzz - fuzz) * h;
        if (h > 0.5) surface = l.surface;
        d = l.cut ? Math.max(d, other) : Math.min(d, other);
      }
      for (const w of this.washes) fuzz *= w(p, q, tint) ?? 1;
      col.push(tint.r, tint.g, tint.b);
      lay.push(layerOf(surface));
      card.push(fuzz, 0);
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const inside = field[at(i, j, k)] < 0;
      for (let axis = 0; axis < 3; axis++) {
        if (inside === field[at(i + +(axis === 0), j + +(axis === 1), k + +(axis === 2))] < 0) continue;
        const [a, b, c, d] = axis === 0 ? [at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j - 1, k), at(i, j, k)]
          : axis === 1 ? [at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k - 1), at(i, j, k)]
            : [at(i - 1, j - 1, k), at(i, j - 1, k), at(i - 1, j, k), at(i, j, k)];
        const [A, B, D, E] = [who[a], who[b], who[c], who[d]];
        if (inside) idx.push(A, B, D, B, E, D);
        else idx.push(A, D, B, B, D, E);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('layer', new THREE.Float32BufferAttribute(lay, 1));
    g.setAttribute('card', new THREE.Float32BufferAttribute(card, 2));
    g.setIndex(idx);
    return g;
  }
}
