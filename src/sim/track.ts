import { clamp, lerp, mod, smooth } from './math';
import { Land, VERGE, type LandDef } from './land';
import { Path, type Point3 } from './path';

export type Surface = 'road' | 'grass' | 'trail' | 'water' | 'void';

type Span = { from: number; to: number };

export interface TrackDef {
  id: string;
  name: string;
  laps: number;
  points: Point3[];
  halfWidth: number;
  /** Distances along the lap, and lateral offsets where they matter. */
  ramps: { s: number; len: number; h: number }[];
  /** Rolling bumps in the road. */
  ripples: (Span & { height: number; wave: number })[];
  /** A big ramp, then a gap to glide over. */
  canyon: { s: number; len: number; h: number; land: number };
  bridges: Span[];
  tunnel: Span;
  /** Stretches with a soft hedge on both sides. Everywhere else is open. */
  hedges: Span[];
  /** Springy mushrooms set into the road. */
  boings: { s: number; l: number }[];
  pads: { s: number; l: number }[];
  boxRows: number[];
  /** Lines of fizz drops, running from offset l to offset m. */
  coins: { s: number; l: number; m: number; n: number }[];
  land: LandDef;
}

export const PAD_LEN = 8;
export const PAD_HALF = 2.8;
export const BOING_RADIUS = 2.7;
/** Gaining this many metres more than you drove counts as skipping part of the lap. */
export const MAX_CUT = 160;

/** Where something is relative to the track. */
export interface Spot {
  s: number;
  l: number;
  y: number;
  /** Height the road or cliff top has here, even over a gap. */
  deck: number;
  surface: Surface;
  /** Metres from the road edge. Zero or less is on the road. */
  off: number;
  /** How far into a wall, and the direction out of it and along it. */
  out: number;
  nx: number;
  nz: number;
  tx: number;
  tz: number;
  hint: number;
}

export class Track {
  readonly main: Path;
  readonly land: Land;
  readonly length: number;
  /** Lateral offset of the ideal racing line at each main sample. */
  readonly line: number[];
  readonly boings: { x: number; y: number; z: number }[];

  constructor(readonly def: TrackDef) {
    this.main = new Path(def.points, true, 2, def.halfWidth, 7);
    this.length = this.main.length;
    for (const s of def.boxRows) {
      const c = Math.round(s / this.main.step);
      for (let i = -16; i <= 16; i++) {
        const m = this.main.samples[this.main.idx(c + i)];
        m.hw = Math.max(m.hw, def.halfWidth + 1.8 * (1 - smooth(6, 16, Math.abs(i))));
      }
    }
    const verge = (spans: Span[], width: number) => {
      for (const b of spans) this.main.samples.forEach((m, i) => {
        const s = i * this.main.step;
        const on = smooth(b.from - 12, b.from, s) * (1 - smooth(b.to, b.to + 12, s));
        m.gl = lerp(m.gl, width, on);
        m.gr = lerp(m.gr, width, on);
      });
    };
    verge(def.bridges, 1.4);
    verge([def.tunnel], 4);
    const c = def.canyon, lip = c.s + c.len, mid = this.main.at((lip + c.land) / 2);
    this.land = new Land(this.main, (i) => this.onBridge(i * this.main.step), def.land, {
      x: mid.x, z: mid.z, tx: mid.tx, tz: mid.tz, rx: -mid.tz, rz: mid.tx, half: (c.land - lip) / 2, west: 230, east: 700, floor: this.main.at(c.land).y - 46,
    });
    this.line = this.racingLine();
    this.boings = [
      ...def.boings.map((b) => this.place(b.s, b.l)),
      ...def.land.boings.map(([x, z]) => ({ x, y: this.land.height(x, z), z })),
    ];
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

  /** What stands along the edge of the road here, if anything. */
  walled(s: number): 'rail' | 'log' | 'hedge' | null {
    if (this.onBridge(s)) return 'rail';
    if (s > this.def.tunnel.from && s < this.def.tunnel.to) return 'log';
    return this.def.hedges.some((h) => s > h.from && s < h.to) ? 'hedge' : null;
  }

  boingAt(x: number, z: number) {
    return this.boings.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < BOING_RADIUS ** 2);
  }

  /**
   * Where a point is on the lap and what is under it. The hint is the last
   * known road sample. The height tells a kart on a bridge from one below it.
   */
  locate(x: number, z: number, hint = -1, y = Infinity): Spot {
    let m = this.main.project(x, z, hint);
    let mp = this.main.at(m.s);
    // Out in the fields, look further along the road for the closest part.
    if (hint >= 0 && Math.abs(m.l) > mp.hw + 12) {
      m = this.main.project(x, z, hint, 65);
      mp = this.main.at(m.s);
    }
    const side = Math.sign(m.l) || 1, wide = Math.abs(m.l), wall = this.walled(m.s);
    const limit = mp.hw + (m.l > 0 ? mp.gr : mp.gl);
    const spot: Spot = {
      s: m.s, l: m.l, y: mp.y, deck: mp.y, surface: 'road', off: wide - mp.hw, out: 0,
      nx: -mp.rx * side, nz: -mp.rz * side, tx: mp.tx, tz: mp.tz, hint: m.i,
    };
    if (wall === 'rail') {
      if (y > mp.y - 3 && wide < limit + 1.5) {
        spot.y += this.rampHeight(m.s, m.l);
        spot.out = Math.max(0, wide - limit);
        spot.off = Math.min(0, spot.off);
        return spot;
      }
    } else if (wall) {
      const thick = wall === 'log' ? 5 : 3;
      if (wide > limit && wide < limit + 1.5) spot.out = wide - limit;
      else if (wide > limit && wide < limit + thick) {
        spot.out = limit + thick - wide;
        spot.nx *= -1;
        spot.nz *= -1;
      }
    }
    const gap = this.isGap(m.s);
    if (wide <= mp.hw && wall !== 'rail' && !gap) {
      spot.y += this.rampHeight(m.s, m.l);
      return spot;
    }
    const { land } = this;
    let ground = land.height(x, z);
    const rim = gap && wide < mp.hw + VERGE ? mp.y : land.read(land.rim, x, z);
    if (rim - ground > 8) return { ...spot, y: ground, deck: rim, surface: 'void' };
    spot.surface = land.read(land.trail, x, z) < 0 ? 'trail' : 'grass';
    if (wall !== 'rail' && wide < mp.hw + VERGE) ground = lerp(mp.y + this.rampHeight(m.s, m.l), ground, smooth(mp.hw, mp.hw + VERGE, wide));
    const water = land.water(x, z, ground);
    if (water !== null) {
      ground = water - 0.2;
      spot.surface = 'water';
    }
    spot.y = spot.deck = ground;
    return spot;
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
        const lim = s.hw - 3;
        off[i] = clamp(lerp(off[i], want, 0.5), -lim, lim);
      }
    }
    return off;
  }
}

/** Spring Hollow: a sunny island of bouncy mushrooms, wide open from coast to coast. */
export const SPRING_HOLLOW: TrackDef = {
  id: 'spring_hollow',
  name: 'Spring Hollow',
  laps: 2,
  halfWidth: 15,
  points: [
    [0, 4, 0], [0, 4, 136], [0, 4, 280], [2, 5, 410], [22, 6, 486], [92, 8, 512], [255, 9, 510],
    [400, 9, 510], [544, 9, 476], [654, 11, 416], [748, 16, 442], [774, 22, 552], [837, 30, 659], [944, 38, 693],
    [1037, 48, 629], [1050, 57, 518], [990, 65, 425], [999, 73, 332], [1075, 79, 255], [1084, 80, 162], [1075, 58, 26],
    [1054, 54, -68], [986, 48, -170], [892, 42, -225], [790, 37, -255], [688, 33, -221], [595, 30, -119], [476, 27, -51],
    [357, 23, -94], [319, 20, -204], [387, 16, -310], [510, 12, -344], [616, 10, -280], [650, 9, -174], [652, 8, -68],
    [654, 8, 40], [630, 7, 112], [562, 7, 136], [494, 6, 106], [446, 6, 56], [388, 5, 48], [340, 5, 92],
    [284, 5, 120], [224, 4, 88], [184, 4, 8], [164, 4, -70], [132, 4, -157], [60, 4, -225], [4, 4, -162],
    [0, 4, -68],
  ],
  ramps: [{ s: 196, len: 13, h: 2.8 }, { s: 1362, len: 13, h: 3 }, { s: 3132, len: 13, h: 3 }, { s: 4896, len: 13, h: 3 }],
  ripples: [{ from: 3966, to: 4079, height: 1.1, wave: 19 }],
  canyon: { s: 2234, len: 20, h: 4.4, land: 2374 },
  bridges: [{ from: 731, to: 1014 }, { from: 2922, to: 3054 }],
  tunnel: { from: 2700, to: 2810 },
  hedges: [{ from: 2136, to: 2252 }],
  boings: [{ s: 2490, l: -7 }, { s: 2516, l: 1 }, { s: 2542, l: 8 }],
  pads: [
    { s: 96, l: -6 }, { s: 392, l: -7 }, { s: 717, l: 0 }, { s: 866, l: -6 }, { s: 866, l: 6 }, { s: 1076, l: 7 }, { s: 1316, l: -6 }, { s: 1546, l: 7 },
    { s: 1826, l: -7 }, { s: 2116, l: 6 }, { s: 2212, l: -7 }, { s: 2212, l: 7 }, { s: 2626, l: 0 }, { s: 2756, l: 0 }, { s: 2908, l: 0 }, { s: 3096, l: 6 },
    { s: 3366, l: -7 }, { s: 3706, l: 7 }, { s: 3916, l: 0 }, { s: 4187, l: 6 }, { s: 4548, l: -6 }, { s: 4806, l: 0 }, { s: 5209, l: 6 },
  ],
  boxRows: [339, 956, 1466, 1966, 2596, 3256, 3826, 4391, 4979],
  coins: [
    { s: 70, l: -7, m: 7, n: 7 }, { s: 250, l: 0, m: 0, n: 5 }, { s: 546, l: 9, m: 9, n: 8 }, { s: 757, l: 0, m: 0, n: 10 }, { s: 1126, l: -5, m: -10, n: 7 },
    { s: 1246, l: 9, m: 9, n: 6 }, { s: 1566, l: -9, m: -9, n: 8 }, { s: 1726, l: -10, m: 0, n: 7 }, { s: 2026, l: 9, m: 9, n: 6 }, { s: 2416, l: -6, m: 6, n: 7 },
    { s: 2716, l: 5, m: 5, n: 8 }, { s: 2956, l: -6, m: -6, n: 9 }, { s: 3186, l: -8, m: 4, n: 7 }, { s: 3466, l: 9, m: 9, n: 7 }, { s: 3626, l: 10, m: 2, n: 7 },
    { s: 3996, l: 0, m: 0, n: 9 }, { s: 4290, l: 9, m: 9, n: 8 }, { s: 4708, l: -8, m: 8, n: 8 }, { s: 5059, l: -10, m: -10, n: 7 },
  ],
  land: {
    coast: 330,
    peaks: [
      { x: 905, z: 545, r: 105, h: 62 }, { x: 1270, z: 520, r: 190, h: 120 }, { x: 1330, z: 300, r: 150, h: 85 }, { x: 1180, z: 800, r: 170, h: 95 },
      { x: 620, z: 800, r: 170, h: 90 }, { x: 400, z: 300, r: 130, h: 34 }, { x: 760, z: 180, r: 150, h: 48 }, { x: -190, z: 420, r: 160, h: 70 },
      { x: 900, z: -20, r: 120, h: 40 }, { x: 1230, z: -190, r: 160, h: 80 }, { x: 220, z: -520, r: 170, h: 85 }, { x: 800, z: -500, r: 170, h: 95 },
    ],
    lakes: [{ x: 402, z: 584, rx: 190, rz: 134, level: 4.4 }, { x: 500, z: -190, rx: 78, rz: 62, level: 8 }, { x: -142, z: 52, rx: 80, rz: 112, level: 1 }],
    trails: [
      // The quick way past the hairpin.
      [[137, -146], [104, -122], [60, -104], [20, -92], [0, -78]],
      [[4, 262], [70, 268], [170, 300], [290, 270], [380, 232], [500, 250], [590, 330], [646, 420]],
      [[380, 232], [380, 170], [392, 62]],
      [[590, 330], [700, 300], [820, 330], [900, 400], [990, 436]],
      [[0, 40], [-60, 120], [-70, 220], [-60, 330], [0, 400]],
      [[128, 478], [150, 600], [230, 730], [400, 770], [570, 700], [640, 560], [600, 442]],
      [[1040, 640], [1130, 660], [1180, 560], [1150, 420], [1082, 262]],
      [[474, -343], [460, -450], [560, -520], [690, -440], [700, -330], [688, -221]],
      [[60, -224], [-40, -300], [40, -420], [190, -380], [330, -246]],
      [[652, -90], [740, -60], [800, 0], [890, 22], [980, -10], [1052, -72]],
    ],
    villages: [{ x: 716, z: 372, n: 13, r: 70 }, { x: 90, z: 330, n: 10, r: 62 }, { x: 250, z: -60, n: 9, r: 55 }, { x: 860, z: -330, n: 10, r: 60 }, { x: 530, z: 40, n: 9, r: 62 }],
    mills: [[-70, 20], [560, 190], [180, 190], [330, -390], [980, -300], [700, 640]],
    beacon: [400, 312],
    kickers: [
      { x: 180, z: 288, yaw: 1.7, len: 11, hw: 5, h: 3 }, { x: 540, z: 270, yaw: 0.9, len: 11, hw: 5, h: 3 }, { x: 760, z: 312, yaw: 1.3, len: 11, hw: 5, h: 3 },
      { x: -72, z: 150, yaw: -0.06, len: 11, hw: 5, h: 3 }, { x: 300, z: 752, yaw: 1.35, len: 11, hw: 5, h: 3 }, { x: 1160, z: 450, yaw: 3.3, len: 11, hw: 5, h: 3 },
      { x: 500, z: -487, yaw: 2.1, len: 11, hw: 5, h: 3 }, { x: 100, z: -408, yaw: 1.3, len: 11, hw: 5, h: 3 }, { x: 846, z: 14, yaw: 1.35, len: 11, hw: 5, h: 3 },
    ],
    boings: [[240, 330], [300, 200], [620, 260], [860, 280], [90, 200], [-110, 280], [560, -120], [730, 40], [880, 190], [760, -90], [330, -40], [120, 90], [1130, 540], [130, -330]],
    coins: [
      { x: 230, z: 296, yaw: 1.9, n: 8 }, { x: 420, z: 238, yaw: 1.45, n: 7 }, { x: 640, z: 312, yaw: 1.75, n: 7 }, { x: 860, z: 360, yaw: 0.9, n: 7 }, { x: -66, z: 176, yaw: 0, n: 8 },
      { x: 240, z: 734, yaw: 1.45, n: 8 }, { x: 402, z: 560, yaw: 0, n: 8 }, { x: 1178, z: 540, yaw: 3.1, n: 7 }, { x: 520, z: -505, yaw: 1.8, n: 8 }, { x: 130, z: -404, yaw: 1.4, n: 8 },
      { x: 760, z: -34, yaw: 0.55, n: 8 }, { x: -142, z: 34, yaw: 0, n: 9 }, { x: 104, z: -122, yaw: -1.2, n: 7 },
    ],
  },
};
