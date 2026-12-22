import { clamp, lerp, mod } from './math';

export interface Sample {
  x: number; y: number; z: number;
  /** Unit tangent and unit right vector on the ground plane. */
  tx: number; tz: number; rx: number; rz: number;
  /** Signed curvature in 1/m. Positive bends right. */
  k: number;
  /** Half width of the road, and grass width on the left and right. */
  hw: number; gl: number; gr: number;
}

export type Point3 = [x: number, y: number, z: number];

/** A smooth path through control points, resampled at an even spacing. */
export class Path {
  readonly samples: Sample[] = [];
  readonly length: number;
  readonly step: number;

  constructor(points: Point3[], readonly closed: boolean, spacing: number, halfWidth: number, grass: number) {
    const first = resample(catmullRom(points, closed), closed, spacing);
    const { points: pts, length, step } = resample(closed ? relax(first.points, 70) : first.points, closed, spacing);
    this.length = length;
    this.step = step;
    const n = pts.length;
    for (const [x, y, z] of pts) {
      this.samples.push({ x, y, z, tx: 0, tz: 1, rx: -1, rz: 0, k: 0, hw: halfWidth, gl: grass, gr: grass });
    }
    const S = this.samples;
    const get = (i: number) => (closed ? S[mod(i, n)] : S[clamp(i, 0, n - 1)]);
    for (let i = 0; i < n; i++) {
      const a = get(i - 1), b = get(i + 1);
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      S[i].tx = (b.x - a.x) / len;
      S[i].tz = (b.z - a.z) / len;
      S[i].rx = -S[i].tz;
      S[i].rz = S[i].tx;
    }
    const w = 3;
    for (let i = 0; i < n; i++) {
      const a = get(i - w), b = get(i + w);
      S[i].k = (a.tz * -b.tx + a.tx * b.tz) / (2 * w * this.step);
    }
    // Keep the inside of tight bends from folding over itself.
    for (const s of S) {
      if (Math.abs(s.k) < 1e-4) continue;
      const room = Math.max(1.5, 1 / Math.abs(s.k) - s.hw - 3);
      if (s.k > 0) s.gr = Math.min(s.gr, room);
      else s.gl = Math.min(s.gl, room);
    }
  }

  idx(i: number) {
    const n = this.samples.length;
    return this.closed ? mod(i, n) : clamp(i, 0, n - 1);
  }

  /** Interpolated sample at distance s along the path. */
  at(s: number): Sample {
    const f = s / this.step;
    const i = Math.floor(f);
    const a = this.samples[this.idx(i)], b = this.samples[this.idx(i + 1)];
    const t = this.closed ? f - i : clamp(f - i, 0, 1);
    const tx = lerp(a.tx, b.tx, t), tz = lerp(a.tz, b.tz, t);
    const l = Math.hypot(tx, tz) || 1;
    return {
      x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t),
      tx: tx / l, tz: tz / l, rx: -tz / l, rz: tx / l,
      k: lerp(a.k, b.k, t), hw: lerp(a.hw, b.hw, t), gl: lerp(a.gl, b.gl, t), gr: lerp(a.gr, b.gr, t),
    };
  }

  /**
   * Distance along (s) and signed offset to the right (l) of a point. With a
   * hint, only samples near that index are searched.
   */
  project(x: number, z: number, hint = -1, window = 14): { s: number; l: number; i: number } {
    const n = this.samples.length;
    let best = Infinity, bi = 0;
    const from = hint < 0 ? 0 : hint - window;
    const to = hint < 0 ? n - 1 : hint + window;
    for (let q = from; q <= to; q++) {
      if (!this.closed && (q < 0 || q >= n)) continue;
      const i = this.idx(q);
      const s = this.samples[i];
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < best) { best = d; bi = i; }
    }
    const a = this.samples[bi];
    const ds = clamp((x - a.x) * a.tx + (z - a.z) * a.tz, -this.step, this.step);
    let s = bi * this.step + ds;
    if (this.closed) s = mod(s, this.length);
    const p = this.at(s);
    return { s, l: (x - p.x) * p.rx + (z - p.z) * p.rz, i: bi };
  }
}

function catmullRom(P: Point3[], closed: boolean): Point3[] {
  const n = P.length;
  const out: Point3[] = [];
  const get = (i: number): Point3 => {
    if (closed) return P[mod(i, n)];
    if (i < 0) return [2 * P[0][0] - P[1][0], P[0][1], 2 * P[0][2] - P[1][2]];
    if (i >= n) return [2 * P[n - 1][0] - P[n - 2][0], P[n - 1][1], 2 * P[n - 1][2] - P[n - 2][2]];
    return P[i];
  };
  const mix = (a: Point3, b: Point3, t: number, ta: number, tb: number): Point3 => {
    const u = (t - ta) / (tb - ta);
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)];
  };
  const steps = 40;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    const d = (a: Point3, b: Point3) => Math.max(1e-3, Math.sqrt(Math.hypot(a[0] - b[0], a[2] - b[2])));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    for (let j = 0; j < steps; j++) {
      const t = lerp(t1, t2, j / steps);
      const A1 = mix(p0, p1, t, t0, t1), A2 = mix(p1, p2, t, t1, t2), A3 = mix(p2, p3, t, t2, t3);
      const B1 = mix(A1, A2, t, t0, t2), B2 = mix(A2, A3, t, t1, t3);
      out.push(mix(B1, B2, t, t1, t2));
    }
  }
  if (!closed) out.push(P[n - 1]);
  return out;
}

/** Even spacing along a polyline. */
function resample(raw: Point3[], closed: boolean, spacing: number) {
  const P = closed ? [...raw, raw[0]] : raw;
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
  const length = cum[cum.length - 1];
  const count = Math.round(length / spacing);
  const step = length / count;
  const points: Point3[] = [];
  let j = 0;
  for (let i = 0; i < (closed ? count : count + 1); i++) {
    const d = Math.min(i * step, length);
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const t = (d - cum[j]) / (cum[j + 1] - cum[j] || 1);
    const a = P[j], b = P[j + 1];
    points.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
  }
  return { points, length, step };
}

/** Rounds off sharp spots so every bend has an even, readable curve. */
function relax(P: Point3[], passes: number): Point3[] {
  const n = P.length;
  let cur = P;
  for (let q = 0; q < passes; q++) {
    cur = cur.map((p, i) => {
      const a = cur[(i + n - 1) % n], b = cur[(i + 1) % n];
      return [p[0] / 2 + (a[0] + b[0]) / 4, p[1] / 2 + (a[1] + b[1]) / 4, p[2] / 2 + (a[2] + b[2]) / 4];
    });
  }
  return cur;
}
