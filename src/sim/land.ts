import { Rng, clamp, lerp, smooth } from './math';
import { LANE_HALF } from './fun';
import { Path, type Point3 } from './path';

export type SolidKind = 'spiral' | 'teal' | 'pink' | 'gold' | 'cap' | 'rock' | 'house' | 'hay' | 'mill' | 'beacon';

/** Something you cannot drive through. */
export interface Solid {
  kind: SolidKind;
  x: number; y: number; z: number;
  /** Radius that karts bump into, drawn size, and turn. */
  r: number; size: number; turn: number;
  /** Which of the colours to use. */
  tint: number;
}

/** A wedge in a field to jump off. */
export interface Kicker { x: number; z: number; yaw: number; len: number; hw: number; h: number }

export interface LandDef {
  /** How far the land reaches past the road before it drops into the clouds. */
  coast: number;
  peaks: { x: number; z: number; r: number; h: number }[];
  lakes: { x: number; z: number; rx: number; rz: number; level: number }[];
  /** Sandy tracks across the fields: faster than grass, slower than road. */
  trails: [x: number, z: number][][];
  /** Boarded second routes, as quick as the road but narrower. */
  lanes?: [x: number, z: number][][];
  /** Stretches of road lined with houses. */
  streets?: { from: number; to: number }[];
  villages: { x: number; z: number; n: number; r: number }[];
  mills: [x: number, z: number][];
  beacon: [x: number, z: number];
  kickers: Kicker[];
  /** Springy mushrooms out in the fields. */
  boings: [x: number, z: number][];
}

export interface Chasm { x: number; z: number; tx: number; tz: number; rx: number; rz: number; half: number; west: number; east: number; floor: number }

export const CLOUD_SEA = -34;
const CELL = 5;
/** Flat shoulder beside the road, and how far the hills take to rise after it. */
const SHOULDER = 14, RISE = 82;
export const VERGE = 10;
const NONE = 1e9;

/**
 * The whole island as a grid of heights. Karts drive on the same triangles
 * that are drawn, so what you see is what you feel.
 */
export class Land {
  readonly cell = CELL;
  readonly x0: number; readonly z0: number;
  readonly nx: number; readonly nz: number;
  readonly h: Float32Array;
  /** Height before cliffs were cut away. */
  readonly rim: Float32Array;
  /** Metres to the edge of the nearest road, and which road sample that is (-1 when far). */
  readonly gap: Float32Array;
  readonly nearest: Int32Array;
  /** Metres to the edge of the nearest sandy track. Below zero is on it. */
  readonly trail: Float32Array;
  /** The same for the boarded routes. */
  readonly lane: Float32Array;
  readonly solids: Solid[] = [];
  /** Road samples that hang in the air. */
  private readonly decks: Path['samples'];
  private readonly solidCells = new Map<number, Solid[]>();

  constructor(road: Path, bridged: (i: number) => boolean, readonly def: LandDef, readonly chasm: Chasm | null) {
    const S = road.samples;
    this.decks = S.filter((_, i) => bridged(i) && i % 3 === 0);
    const reach = def.coast + 130;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const s of S) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); }
    this.x0 = Math.floor((x0 - reach) / CELL) * CELL;
    this.z0 = Math.floor((z0 - reach) / CELL) * CELL;
    this.nx = Math.ceil((x1 + reach - this.x0) / CELL);
    this.nz = Math.ceil((z1 + reach - this.z0) / CELL);
    const w = this.nx + 1, size = w * (this.nz + 1);
    this.h = new Float32Array(size);
    this.rim = new Float32Array(size);
    this.gap = new Float32Array(size).fill(NONE);
    this.nearest = new Int32Array(size).fill(-1);
    this.trail = new Float32Array(size).fill(99);
    this.lane = new Float32Array(size).fill(99);

    // Close to the road the land takes the height of the road.
    const sum = new Float32Array(size), sumW = new Float32Array(size);
    const near = 130;
    for (let i = 0; i < S.length; i += 2) {
      if (bridged(i)) continue;
      const s = S[i];
      this.around(s.x, s.z, near, (c, d2) => {
        const d = Math.sqrt(d2) - s.hw;
        if (d < this.gap[c]) { this.gap[c] = d; this.nearest[c] = i; }
        const k = 1 / (d2 + 6) ** 3;
        sum[c] += s.y * k;
        sumW[c] += k;
      });
    }
    const wide = this.broad(S.filter((_, i) => i % 6 === 0 && !bridged(i)), S.filter((_, i) => i % 6 === 0));
    for (const t of def.trails) {
      const p = new Path(t.map(([x, z]): Point3 => [x, 0, z]), false, 3, 4.2, 0);
      for (const s of p.samples) this.around(s.x, s.z, 16, (c, d2) => { this.trail[c] = Math.min(this.trail[c], Math.sqrt(d2) - 4.6); });
    }

    for (const t of def.lanes ?? []) {
      const p = new Path(t.map(([x, z]): Point3 => [x, 0, z]), false, 2, LANE_HALF, 0);
      for (const s of p.samples) this.around(s.x, s.z, 20, (c, d2) => {
        this.lane[c] = Math.min(this.lane[c], Math.sqrt(d2) - LANE_HALF);
        this.trail[c] = Math.min(this.trail[c], this.lane[c]);
      });
    }

    for (let j = 0; j <= this.nz; j++) {
      for (let i = 0; i <= this.nx; i++) {
        const c = j * w + i, x = this.x0 + i * CELL, z = this.z0 + j * CELL;
        const [base, away] = wide(x, z);
        const roll = Math.sin(x * 0.0121 + 1.3) * Math.cos(z * 0.0137) + 0.6 * Math.sin((x + z) * 0.0087) + 0.3 * Math.sin(x * 0.031 - z * 0.023);
        let y = base + 5 + 9 * roll;
        for (const p of def.peaks) y += p.h * (1 - smooth(0, 1, Math.hypot(x - p.x, z - p.z) / p.r));
        const own = sumW[c] > 0 ? sum[c] / sumW[c] - 0.5 : y;
        y = lerp(own, y, smooth(SHOULDER, SHOULDER + RISE, this.gap[c]));
        for (const l of def.lakes) {
          const q = Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz) + 0.05 * Math.sin(x * 0.05) * Math.cos(z * 0.06);
          y = lerp(Math.max(y, l.level + 1.6), y, smooth(1.05, 1.5, q));
          y = lerp(l.level - 5, y, smooth(0.78, 1.08, q));
        }
        this.rim[c] = y;
        const shore = def.coast * (1 + 0.2 * Math.sin(x * 0.009 + 0.7) * Math.cos(z * 0.011) + 0.07 * Math.sin(x * 0.03 + z * 0.026));
        const drop = smooth(shore - 26, shore + 42, away);
        y -= drop * drop * 190;
        if (chasm) y -= Math.max(0, y - this.chasmFloor(chasm, x)) * this.carve(chasm, x, z);
        this.h[c] = Math.max(y, CLOUD_SEA - 16);
      }
    }
    this.plant(road);
  }

  /** Depth of the canyon here, from 0 at the rim to 1 on the river bed. */
  private carve(c: Chasm, x: number, z: number) {
    const f = (x - c.x) * c.tx + (z - c.z) * c.tz, l = (x - c.x) * c.rx + (z - c.z) * c.rz;
    const wob = Math.sin(l * 0.05) * 5 * smooth(20, 60, Math.abs(l)) + Math.sin(l * 0.13) * 2 * smooth(20, 40, Math.abs(l));
    const taper = 1 - smooth(c.west * 0.55, c.west, -l);
    return (1 - smooth(c.half * taper - 13, c.half * taper - 1, Math.abs(f + wob))) * (l > -c.west && l < c.east ? 1 : 0);
  }

  private chasmFloor(c: Chasm, x: number) {
    return c.floor - smooth(c.x, c.x + 300, x) * 6;
  }

  /** Wide, soft view of the road heights and distances, worked out on a coarse grid. */
  private broad(ground: Path['samples'], all: Path['samples']) {
    const step = 40;
    const nx = Math.ceil((this.nx * CELL) / step) + 4, nz = Math.ceil((this.nz * CELL) / step) + 4;
    const ys = new Float32Array(nx * nz), ds = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = this.x0 + (i - 1) * step, z = this.z0 + (j - 1) * step;
      let sum = 0, w = 0, best = Infinity;
      for (const s of ground) {
        const d2 = (s.x - x) ** 2 + (s.z - z) ** 2, k = 1 / (d2 + 900) ** 1.6;
        sum += s.y * k;
        w += k;
      }
      for (const s of all) best = Math.min(best, (s.x - x) ** 2 + (s.z - z) ** 2);
      ys[j * nx + i] = sum / w;
      ds[j * nx + i] = Math.sqrt(best);
    }
    const spline = (t: number) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    return (x: number, z: number): [number, number] => {
      const fx = (x - this.x0) / step + 1, fz = (z - this.z0) / step + 1;
      const i = Math.floor(fx), j = Math.floor(fz), a = spline(fx - i), b = spline(fz - j);
      let y = 0, d = 0;
      for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) {
        const c = clamp(j - 1 + q, 0, nz - 1) * nx + clamp(i - 1 + p, 0, nx - 1), k = a[p] * b[q];
        y += ys[c] * k;
        d += ds[c] * k;
      }
      return [y, d];
    };
  }

  private around(x: number, z: number, r: number, f: (c: number, d2: number) => void) {
    const i0 = Math.max(0, Math.ceil((x - r - this.x0) / CELL)), i1 = Math.min(this.nx, Math.floor((x + r - this.x0) / CELL));
    const j0 = Math.max(0, Math.ceil((z - r - this.z0) / CELL)), j1 = Math.min(this.nz, Math.floor((z + r - this.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d2 = (this.x0 + i * CELL - x) ** 2 + (this.z0 + j * CELL - z) ** 2;
      if (d2 < r * r) f(j * (this.nx + 1) + i, d2);
    }
  }

  /** Reads any of the grids on the same triangles the ground is drawn with. */
  read(grid: Float32Array, x: number, z: number) {
    const fx = clamp((x - this.x0) / CELL, 0, this.nx - 0.001), fz = clamp((z - this.z0) / CELL, 0, this.nz - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = j * (this.nx + 1) + i, c = a + this.nx + 1;
    return u + v < 1
      ? grid[a] + (grid[a + 1] - grid[a]) * u + (grid[c] - grid[a]) * v
      : grid[c + 1] + (grid[c] - grid[c + 1]) * (1 - u) + (grid[a + 1] - grid[c + 1]) * (1 - v);
  }

  /** Bare ground, kickers included, water ignored. */
  height(x: number, z: number) {
    return this.read(this.h, x, z) + this.kick(x, z);
  }

  private kick(x: number, z: number) {
    for (const k of this.def.kickers) {
      const dx = x - k.x, dz = z - k.z;
      if (Math.abs(dx) > 24 || Math.abs(dz) > 24) continue;
      const f = dx * Math.sin(k.yaw) + dz * Math.cos(k.yaw), l = dx * Math.cos(k.yaw) - dz * Math.sin(k.yaw);
      if (f > 0 && f < k.len && Math.abs(l) < k.hw) return k.h * Math.pow(f / k.len, 1.25);
    }
    return 0;
  }

  /** Surface height of a lake here, or null on dry land. */
  water(x: number, z: number, ground: number) {
    for (const l of this.def.lakes) {
      if (ground < l.level && ((x - l.x) / l.rx) ** 2 + ((z - l.z) / l.rz) ** 2 < 1.5) return l.level;
    }
    return null;
  }

  /** Road sample closest to a point, or -1 when the road is far off. */
  roadNear(x: number, z: number) {
    const i = clamp(Math.round((x - this.x0) / CELL), 0, this.nx), j = clamp(Math.round((z - this.z0) / CELL), 0, this.nz);
    return this.nearest[j * (this.nx + 1) + i];
  }

  /** The solid thing a kart at this point is touching. */
  touching(x: number, z: number, y: number, radius: number) {
    const i = Math.floor(x / 24), j = Math.floor(z / 24);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const s of this.solidCells.get((i + a) * 4096 + j + b) ?? []) {
        if ((s.x - x) ** 2 + (s.z - z) ** 2 < (s.r + radius) ** 2 && y < s.y + s.size * 3 + 2) return s;
      }
    }
    return null;
  }

  private add(kind: SolidKind, x: number, z: number, r: number, size: number, rng: Rng, tint = Math.floor(rng.next() * 3), turn = rng.range(0, 6.28)) {
    const s: Solid = { kind, x, y: this.read(this.h, x, z), z, r, size, turn, tint };
    this.solids.push(s);
    const k = Math.floor(x / 24) * 4096 + Math.floor(z / 24);
    this.solidCells.set(k, [...(this.solidCells.get(k) ?? []), s]);
  }

  /** True under, or right beside, a bridge. */
  bridged(x: number, z: number, room: number) {
    return this.decks.some((d) => (d.x - x) ** 2 + (d.z - z) ** 2 < (d.hw + room) ** 2);
  }

  /** Room for something solid: dry, level, and clear of roads, tracks and other things. */
  private free(x: number, z: number, room: number, steep = 0.7) {
    const h = this.read(this.h, x, z);
    if (this.read(this.gap, x, z) < room + 7 || this.read(this.trail, x, z) < room + 1.5 || this.read(this.rim, x, z) - h > 1.5) return false;
    if (this.water(x, z, h - 1) !== null || this.bridged(x, z, room + 5)) return false;
    if (Math.hypot(this.read(this.h, x + 4, z) - h, this.read(this.h, x, z + 4) - h) / 4 > steep) return false;
    for (const [bx, bz] of this.def.boings) if (Math.hypot(bx - x, bz - z) < room + 9) return false;
    for (const k of this.def.kickers) if (Math.hypot(k.x - x, k.z - z) < room + 26) return false;
    const i = Math.floor(x / 24), j = Math.floor(z / 24);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      for (const s of this.solidCells.get((i + a) * 4096 + j + b) ?? []) if (Math.hypot(s.x - x, s.z - z) < s.r + room) return false;
    }
    return true;
  }

  private plant(road: Path) {
    const rng = new Rng(41), { def } = this;
    this.add('beacon', ...def.beacon, 13, 30, rng, 0, 0);
    for (const [x, z] of def.mills) this.add('mill', x, z, 5.6, 2.4, rng);
    for (const v of def.villages) {
      for (let t = 0, n = 0; t < v.n * 30 && n < v.n; t++) {
        const a = rng.range(0, 6.28), d = Math.sqrt(rng.next()) * v.r, size = rng.range(1, 1.7);
        const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
        if (!this.free(x, z, size * 3 + 3, 0.35)) continue;
        this.add('house', x, z, size * 2.1, size, rng, undefined, Math.atan2(v.x - x, v.z - z));
        n++;
      }
    }
    for (const v of def.streets ?? []) for (const side of [-1, 1]) {
      for (let s = v.from + (side > 0 ? 7 : 0); s < v.to; s += 15) {
        const p = road.at(s), size = rng.range(1.2, 1.9), l = (p.hw + 9 + size * 3) * side;
        const x = p.x + p.rx * l, z = p.z + p.rz * l;
        if (this.free(x, z, size * 2.1, 0.5)) this.add('house', x, z, size * 2.1, size, rng, undefined, Math.atan2(p.x - x, p.z - z));
      }
    }
    // Woods and open meadows take turns across the island.
    const step = 13;
    for (let z = this.z0 + 20; z < this.z0 + this.nz * CELL - 20; z += step) {
      for (let x = this.x0 + 20; x < this.x0 + this.nx * CELL - 20; x += step) {
        const px = x + rng.range(-6, 6), pz = z + rng.range(-6, 6), pick = rng.next();
        const wood = 0.5 + 0.5 * Math.sin(px * 0.0165 + 2) * Math.cos(pz * 0.019 + 0.6) + 0.25 * Math.sin(px * 0.041 - pz * 0.037);
        const kindOf = Math.sin(px * 0.007 + 4) + Math.cos(pz * 0.008 + 1);
        if (rng.next() > smooth(0.35, 0.95, wood) * 0.72 + 0.045) continue;
        if (pick < 0.05) {
          const s = rng.range(1.2, 3.4);
          if (this.free(px, pz, s * 1.4)) this.add('rock', px, pz, s * 1.25, s, rng);
        } else if (pick < 0.2) {
          const s = rng.range(3, 8);
          if (this.free(px, pz, s * 0.9)) this.add('cap', px, pz, s * 0.36, s, rng);
        } else if (pick < 0.23 && wood < 0.7) {
          if (this.free(px, pz, 3, 0.25)) this.add('hay', px, pz, 1.7, 1.5, rng);
        } else if (this.free(px, pz, 3)) {
          const main = kindOf > 0.35 ? (pick < 0.85 ? 'spiral' : 'gold') : kindOf < -0.5 ? (pick < 0.75 ? 'pink' : 'teal') : pick < 0.6 ? 'teal' : pick < 0.8 ? 'spiral' : 'gold';
          this.add(main, px, pz, 0.75, rng.range(1.5, 3), rng);
        }
      }
    }
  }
}
