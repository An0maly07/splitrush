import { clamp, lerp, mod, smooth } from './math';
import { Path, type Point3 } from './path';

export type Surface = 'road' | 'grass' | 'cut' | 'void';

type Span = { from: number; to: number };

export interface TrackDef {
  id: string;
  name: string;
  laps: number;
  points: Point3[];
  halfWidth: number;
  grass: number;
  shortcut: { from: number; to: number; via: Point3[]; halfWidth: number };
  /** Distances along the lap, and lateral offsets where they matter. */
  ramps: { s: number; len: number; h: number }[];
  /** Rolling bumps in the road. */
  ripples: (Span & { height: number; wave: number })[];
  /** A big ramp, then a gap to glide over. */
  canyon: { s: number; len: number; h: number; land: number };
  bridges: Span[];
  tunnel: Span;
  /** Springy mushrooms set into the road. */
  boings: { s: number; l: number }[];
  pads: { s: number; l: number }[];
  boxRows: number[];
  /** Lines of fizz drops, running from offset l to offset m. */
  coins: { s: number; l: number; m: number; n: number }[];
}

export const PAD_LEN = 8;
export const PAD_HALF = 2.5;
export const BOING_RADIUS = 2.7;

/** Where something is relative to the track. */
export interface Spot {
  s: number;
  l: number;
  y: number;
  /** Height the road has here, even over a gap. */
  deck: number;
  surface: Surface;
  /** How far past the edge, and the direction back to the track. */
  out: number;
  nx: number;
  nz: number;
  tx: number;
  tz: number;
  hint: number;
}

export class Track {
  readonly main: Path;
  readonly cut: Path;
  readonly length: number;
  /** Lateral offset of the ideal racing line at each main sample. */
  readonly line: number[];
  private cutA = 0;
  private cutB = 0;
  private mainA = 0;
  private mainB = 0;

  constructor(readonly def: TrackDef) {
    this.main = new Path(def.points, true, 2, def.halfWidth, def.grass);
    this.length = this.main.length;
    for (const s of def.boxRows) {
      const c = Math.round(s / this.main.step);
      for (let i = -16; i <= 16; i++) {
        const m = this.main.samples[this.main.idx(c + i)];
        m.hw = Math.max(m.hw, def.halfWidth + 1.8 * (1 - smooth(6, 16, Math.abs(i))));
      }
    }
    for (const b of def.bridges) {
      this.main.samples.forEach((m, i) => {
        const s = i * this.main.step;
        const on = smooth(b.from - 12, b.from, s) * (1 - smooth(b.to, b.to + 12, s));
        m.gl = lerp(m.gl, 1.4, on);
        m.gr = lerp(m.gr, 1.4, on);
      });
    }
    const a = this.main.at(def.shortcut.from), b = this.main.at(def.shortcut.to);
    const lead = 14;
    this.cut = new Path(
      [
        [a.x, a.y, a.z],
        [a.x + a.tx * lead, this.main.at(def.shortcut.from + lead).y, a.z + a.tz * lead],
        ...def.shortcut.via,
        [b.x - b.tx * lead, this.main.at(def.shortcut.to - lead).y, b.z - b.tz * lead],
        [b.x, b.y, b.z],
      ],
      false, 2, def.shortcut.halfWidth, 1.2,
    );
    // The stretch of the shortcut that lies outside the main corridor maps
    // evenly onto the main road it skips, so race progress never jumps.
    let first = -1, last = 0;
    this.cut.samples.forEach((c, i) => {
      const p = this.main.project(c.x, c.z);
      if (Math.abs(p.l) > this.corridor(p.s, p.l)) {
        if (first < 0) { first = i; this.mainA = p.s; }
        last = i;
        this.mainB = p.s;
      }
    });
    this.cutA = first * this.cut.step;
    this.cutB = last * this.cut.step;
    this.line = this.racingLine();
  }

  corridor(s: number, l: number) {
    const m = this.main.at(s);
    return m.hw + (l > 0 ? m.gr : m.gl);
  }

  /** Ramps and ripples on top of the plain road. */
  rampHeight(s: number, l: number) {
    let y = 0;
    const c = this.def.canyon;
    for (const r of [...this.def.ramps, c]) {
      const d = mod(s - r.s, this.length);
      if (d < r.len) {
        const hw = this.main.at(s).hw;
        y += r.h * Math.pow(d / r.len, r === c ? 1.6 : 1.25) * (1 - smooth(hw, hw + 3, Math.abs(l)));
      }
    }
    for (const r of this.def.ripples) {
      if (s < r.from || s > r.to) continue;
      const fade = smooth(r.from, r.from + 10, s) * (1 - smooth(r.to - 10, r.to, s));
      y += r.height * fade * 0.5 * (1 - Math.cos(((s - r.from) / r.wave) * Math.PI * 2));
    }
    return y;
  }

  /** True over the gap in the road. */
  isGap(s: number) {
    const c = this.def.canyon;
    return s > c.s + c.len && s < c.land;
  }

  onBridge(s: number) {
    return this.def.bridges.some((b) => s > b.from && s < b.to);
  }

  boingAt(s: number, l: number) {
    return this.def.boings.some((b) => Math.hypot(mod(s - b.s + 20, this.length) - 20, l - b.l) < BOING_RADIUS);
  }

  /** Height of the main ribbon, ramps included. */
  height(s: number, l: number) {
    return this.main.at(s).y + this.rampHeight(s, l);
  }

  locate(x: number, z: number, hint = -1): Spot {
    const m = this.main.project(x, z, hint);
    const mp = this.main.at(m.s);
    const limit = mp.hw + (m.l > 0 ? mp.gr : mp.gl);
    const inMain = Math.abs(m.l) <= limit;
    const onRoad = Math.abs(m.l) <= mp.hw;
    const near = m.s > this.def.shortcut.from - 20 && m.s < this.def.shortcut.to + 20;
    if (near && !onRoad) {
      const c = this.cut.project(x, z);
      const cp = this.cut.at(c.s);
      const half = cp.hw + cp.gl;
      const inside = c.s > this.cut.step && c.s < this.cut.length - this.cut.step;
      if (inside && (Math.abs(c.l) <= half || (!inMain && Math.abs(c.l) - half < Math.abs(m.l) - limit))) {
        const w = smooth(mp.hw, limit, Math.abs(m.l));
        const s = inMain ? m.s : this.cutToMain(c.s);
        const out = inMain ? 0 : Math.max(0, Math.abs(c.l) - half);
        const sign = Math.sign(c.l) || 1;
        return {
          s, l: m.l, y: inMain ? lerp(mp.y + this.rampHeight(m.s, m.l), cp.y, w) : cp.y, deck: cp.y,
          surface: 'cut', out, nx: -cp.rx * sign, nz: -cp.rz * sign, tx: cp.tx, tz: cp.tz,
          hint: inMain ? m.i : Math.round(s / this.main.step),
        };
      }
    }
    const sign = Math.sign(m.l) || 1;
    const gap = this.isGap(m.s);
    return {
      s: m.s, l: m.l, y: gap ? mp.y - 60 : mp.y + this.rampHeight(m.s, m.l), deck: mp.y,
      surface: gap ? 'void' : onRoad || this.onBridge(m.s) ? 'road' : 'grass',
      out: Math.max(0, Math.abs(m.l) - limit), nx: -mp.rx * sign, nz: -mp.rz * sign, tx: mp.tx, tz: mp.tz, hint: m.i,
    };
  }

  private cutToMain(sc: number) {
    return lerp(this.mainA, this.mainB, clamp((sc - this.cutA) / (this.cutB - this.cutA), 0, 1));
  }

  padAt(s: number, l: number) {
    return this.def.pads.some((p) => {
      const d = mod(s - p.s, this.length);
      return d < PAD_LEN && Math.abs(l - p.l) < PAD_HALF;
    });
  }

  /** World position at a distance and lateral offset on the main road. */
  place(s: number, l: number) {
    const p = this.main.at(mod(s, this.length));
    return { x: p.x + p.rx * l, y: p.y + this.rampHeight(mod(s, this.length), l), z: p.z + p.rz * l, yaw: Math.atan2(p.tx, p.tz) };
  }

  /** Pulls an elastic band tight inside the road to get a smooth fast line. */
  private racingLine() {
    const S = this.main.samples, n = S.length;
    const off = new Array<number>(n).fill(0);
    for (let it = 0; it < 900; it++) {
      for (let i = 0; i < n; i++) {
        const s = S[i];
        const reach = 5;
        const a = this.main.idx(i - reach), b = this.main.idx(i + reach);
        const mx = (S[a].x + S[a].rx * off[a] + S[b].x + S[b].rx * off[b]) / 2;
        const mz = (S[a].z + S[a].rz * off[a] + S[b].z + S[b].rz * off[b]) / 2;
        const want = (mx - s.x) * s.rx + (mz - s.z) * s.rz;
        const lim = s.hw - 2.6;
        off[i] = clamp(lerp(off[i], want, 0.5), -lim, lim);
      }
    }
    return off;
  }
}

/** Spring Hollow: a sunny island of bouncy mushrooms. */
export const SPRING_HOLLOW: TrackDef = {
  id: 'spring_hollow',
  name: 'Spring Hollow',
  laps: 3,
  halfWidth: 11,
  grass: 8,
  points: [
    [0, 0, 0], [0, 0, 90], [4, 2, 165], [40, 7, 232], [112, 12, 262], [185, 12, 236], [222, 9, 175],
    [224, 5, 105], [222, 3, 35], [262, 3, -12], [325, 5, -8], [372, 10, 40], [378, 16, 110], [372, 24, 180],
    [402, 31, 238], [462, 34, 250], [516, 33, 206], [530, 29, 130], [524, 22, 45], [522, 16, -35],
    [480, 12, -100], [410, 12, -122], [345, 13, -100], [306, 16, -45], [300, 17, 20], [284, 17, 72],
    [228, 16, 100], [160, 14, 98], [104, 12, 66], [86, 9, 0], [92, 5, -66], [72, 2, -128], [30, 0, -154],
    [-8, 0, -122], [-3, 0, -60],
  ],
  shortcut: { from: 932, to: 1212, via: [[398, 29, 206], [452, 34, 196], [500, 33, 178]], halfWidth: 4.6 },
  ramps: [{ s: 118, len: 11, h: 2.4 }, { s: 1572, len: 11, h: 2.6 }],
  ripples: [{ from: 372, to: 474, height: 1, wave: 17 }],
  canyon: { s: 1276, len: 16, h: 3.4, land: 1354 },
  bridges: [{ from: 1662, to: 1908 }],
  tunnel: { from: 822, to: 908 },
  boings: [{ s: 2062, l: -5 }, { s: 2086, l: 1 }, { s: 2110, l: 6 }],
  pads: [
    { s: 262, l: -5 }, { s: 500, l: 4 }, { s: 700, l: -5 }, { s: 812, l: 0 }, { s: 1244, l: -5 }, { s: 1244, l: 5 },
    { s: 1450, l: 5 }, { s: 1640, l: 0 }, { s: 1880, l: -4 }, { s: 2170, l: 6 }, { s: 2330, l: 0 },
  ],
  boxRows: [205, 640, 1068, 1500, 1950],
  coins: [
    { s: 60, l: -5, m: 5, n: 6 }, { s: 300, l: 7, m: 7, n: 5 }, { s: 560, l: -4, m: -8, n: 6 }, { s: 760, l: 4, m: 0, n: 6 },
    { s: 850, l: 0, m: 0, n: 8 }, { s: 1110, l: -7, m: -7, n: 6 }, { s: 1400, l: -4, m: 6, n: 7 }, { s: 1720, l: 0, m: 0, n: 8 },
    { s: 1800, l: 6, m: 6, n: 5 }, { s: 2010, l: -6, m: -4, n: 5 }, { s: 2230, l: 8, m: 8, n: 7 },
  ],
};
