import { clamp, lerp, mod, smooth } from './math';
import { Path, type Point3 } from './path';

export type Surface = 'road' | 'grass' | 'cut';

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
  pads: { s: number; l: number }[];
  boxRows: number[];
}

export const PAD_LEN = 7;
export const PAD_HALF = 2.1;

/** Where something is relative to the track. */
export interface Spot {
  s: number;
  l: number;
  y: number;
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
    const a = this.main.at(def.shortcut.from), b = this.main.at(def.shortcut.to);
    const lead = 10;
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

  rampHeight(s: number, l: number) {
    for (const r of this.def.ramps) {
      const d = mod(s - r.s, this.length);
      if (d < r.len) {
        const hw = this.main.at(s).hw;
        return r.h * Math.pow(d / r.len, 1.25) * (1 - smooth(hw, hw + 3, Math.abs(l)));
      }
    }
    return 0;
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
          s, l: m.l, y: inMain ? lerp(mp.y + this.rampHeight(m.s, m.l), cp.y, w) : cp.y,
          surface: 'cut', out, nx: -cp.rx * sign, nz: -cp.rz * sign, tx: cp.tx, tz: cp.tz,
          hint: inMain ? m.i : Math.round(s / this.main.step),
        };
      }
    }
    const sign = Math.sign(m.l) || 1;
    return {
      s: m.s, l: m.l, y: mp.y + this.rampHeight(m.s, m.l), surface: onRoad ? 'road' : 'grass',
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
  halfWidth: 8,
  grass: 6,
  points: [
    [0, 0, 0], [0, 0, 55], [0, 1, 110], [18, 4, 160], [66, 9, 180], [112, 11, 158], [130, 9, 112],
    [162, 5, 80], [205, 4, 90], [232, 7, 130], [272, 12, 150], [312, 15, 124], [318, 16, 72], [290, 14, 30],
    [246, 13, 6], [230, 11, -40], [250, 9, -84], [236, 8, -128], [190, 7, -146], [142, 6, -132],
    [106, 5, -104], [74, 4, -96], [42, 2, -116], [8, 1, -124], [-16, 0, -98], [-10, 0, -60], [-2, 0, -25],
  ],
  shortcut: { from: 652, to: 850, via: [[277, 16, -14], [272, 16, -48]], halfWidth: 3.4 },
  ramps: [{ s: 96, len: 9, h: 1.9 }, { s: 588, len: 9, h: 2 }, { s: 938, len: 9, h: 2.1 }],
  pads: [
    { s: 236, l: -3 }, { s: 392, l: 4 }, { s: 470, l: -4 }, { s: 716, l: -3.5 }, { s: 716, l: 3.5 },
    { s: 868, l: 3 }, { s: 1062, l: -3 }, { s: 1214, l: 0 },
  ],
  boxRows: [205, 505, 800, 1010],
};
