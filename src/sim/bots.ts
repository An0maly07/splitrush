import { angDiff, clamp, damp, lerp, mod, type Rng } from './math';
import { TUNE, type Input, type Kart } from './kart';
import type { Race } from './race';

export type Difficulty = 'easy' | 'normal' | 'hard';

const SKILL: Record<Difficulty, { top: [number, number]; drift: number; band: number }> = {
  easy: { top: [0.8, 0.88], drift: 0.35, band: 0.05 },
  normal: { top: [0.87, 0.96], drift: 0.6, band: 0.05 },
  hard: { top: [0.93, 0.995], drift: 1, band: 0.04 },
};

/** Drives one kart with the same controls a player has. */
export class Bot {
  private lane = 0;
  private laneT = 0;
  private want = 0;
  private drifting = false;
  private driftWait = 0;
  private aim = 0;
  private useAt = 0;
  private readonly base: number;
  private readonly driftSkill: number;
  private readonly band: number;
  private readonly cuts: boolean;

  constructor(private rng: Rng, difficulty: Difficulty, rank: number) {
    const k = SKILL[difficulty];
    this.base = lerp(k.top[1], k.top[0], rank);
    this.driftSkill = k.drift;
    this.band = k.band;
    this.cuts = difficulty === 'hard' && rank < 0.4;
    this.lane = rng.range(-3, 3);
  }

  drive(dt: number, me: Kart, race: Race): Input {
    const track = race.track;
    const lead = race.karts.find((k) => !k.bot);
    // Offline bots ease off or push a touch to stay in the player's race.
    const gap = lead ? clamp((lead.dist - me.dist) / 170, -1, 1) : 0;
    me.topScale = this.base + gap * this.band;

    this.laneT -= dt;
    if (this.laneT <= 0) {
      this.laneT = this.rng.range(1.5, 4);
      this.lane = this.rng.range(-4, 4);
    }
    const ahead = 7 + Math.max(0, me.speed) * 0.42;
    const s = me.spot.s + ahead;
    const i = track.main.idx(Math.round(s / track.main.step));
    const p = track.main.at(mod(s, track.length));
    let off = track.line[i] + this.lane;

    // Go for a box when empty-handed, and steer around goo.
    if (!me.item && me.roulette <= 0) {
      const box = race.boxes
        .filter((b) => b.wait <= 0 && inFront(b.s, me.spot.s, track.length, 60))
        .sort((a, b) => Math.abs(a.l - me.spot.l) - Math.abs(b.l - me.spot.l))[0];
      if (box) off = lerp(off, box.l, 0.85);
    }
    for (const b of track.def.boings) {
      // Some like the trampolines, some steer around them.
      if (inFront(b.s, me.spot.s, track.length, 24) && Math.abs(b.l - off) < 3.6) off = me.id % 2 ? b.l : b.l + (off >= b.l ? 4.4 : -4.4);
    }
    for (const j of race.jellies) {
      if (inFront(j.s, me.spot.s, track.length, 26) && Math.abs(j.l - off) < 3.2 && this.driftSkill > 0.5) {
        off = j.l + (off >= j.l ? 3.6 : -3.6);
      }
    }
    for (const k of race.karts) {
      if (k !== me && inFront(k.spot.s, me.spot.s, track.length, 9) && Math.abs(k.spot.l - me.spot.l) < 2.4 && k.speed < me.speed) {
        off += k.spot.l > me.spot.l ? -3 : 3;
      }
    }
    off = clamp(off, -(p.hw - 1.8), p.hw - 1.8);
    this.want = lerp(this.want, off, damp(5, dt));
    let tx = p.x + p.rx * this.want, tz = p.z + p.rz * this.want;

    const cut = track.def.shortcut;
    if (this.cuts && (me.item === 'spring' || me.boost > 0.6) && me.spot.s > cut.from - 6 && me.spot.s < cut.to - 60) {
      const c = track.cut.project(me.x, me.z);
      const q = track.cut.at(Math.min(track.cut.length, c.s + 13));
      tx = q.x; tz = q.z;
    }

    const err = angDiff(Math.atan2(tx - me.x, tz - me.z), me.dir);
    // Negative yaw error means the target is to the right.
    const turn = -err * 3.1;

    let steer = clamp(turn / TUNE.turnFast, -1, 1);
    const bend = this.bend(me, race);
    this.driftWait -= dt;
    if (!this.drifting) {
      if (Math.abs(bend) > 1 / 80 && me.speed > 24 && me.grounded && this.driftWait <= 0 && Math.sign(bend) === Math.sign(turn) && Math.abs(turn) > 0.35) {
        this.driftWait = 1.2;
        if (this.rng.next() < this.driftSkill) this.drifting = true;
      }
    } else {
      const d = me.drift || Math.sign(turn);
      steer = me.drift === 0 ? d : clamp((d * turn - TUNE.driftBase) / TUNE.driftRange, -1, 1) * d;
      if (d * turn < 0.1 || (me.tier >= 1 && Math.abs(bend) < 1 / 135) || me.tier === 3 || me.speed < 16) {
        this.drifting = false;
        this.driftWait = 0.7;
      }
    }
    this.aim = lerp(this.aim, steer, damp(14, dt));

    // Tap drift in the air for a trick.
    const trick = !me.grounded && me.air > 0.18 && !this.drifting && me.bounced === 0 && this.driftSkill > 0.5 && mod(me.id + me.lap, 3) !== 0;

    return {
      steer: this.aim, throttle: 1, brake: Math.abs(err) > 1.4 && me.speed > 12 ? 1 : 0,
      drift: this.drifting || trick, item: this.wantsItem(me, race), flip: me.item === 'jelly' && me.place > 3, look: false,
    };
  }

  private bend(me: Kart, race: Race) {
    let k = 0;
    for (let d = 5; d <= 35; d += 5) k += race.track.main.at(mod(me.spot.s + d, race.track.length)).k / 7;
    return k;
  }

  private wantsItem(me: Kart, race: Race) {
    if (!me.item || me.roulette > 0) {
      this.useAt = race.time + this.rng.range(1.2, 4.5);
      return false;
    }
    if (race.time < this.useAt) return false;
    const L = race.track.length;
    const behind = race.karts.some((k) => k !== me && inFront(me.spot.s, k.spot.s, L, 22));
    const near = race.karts.some((k) => k !== me && Math.hypot(k.x - me.x, k.z - me.z) < 11);
    switch (me.item) {
      case 'jelly': return behind || race.time > this.useAt + 8;
      case 'kazoo': return near || race.time > this.useAt + 10;
      case 'bubble': return race.swirls.some((w) => w.target === me.id) || race.time > this.useAt + 5;
      case 'swirl': return me.place > 1;
      case 'spring': return Math.abs(this.bend(me, race)) < 1 / 110 && !me.glide;
      default: return true;
    }
  }
}

/** True when a is up to `range` metres ahead of b on the loop. */
export function inFront(a: number, b: number, length: number, range: number) {
  const d = mod(a - b, length);
  return d > 0 && d < range;
}
