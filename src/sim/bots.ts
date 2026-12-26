import { angDiff, clamp, damp, lerp, mod, type Rng } from './math';
import { TUNE, type Input, type Kart, type Power } from './kart';
import { COUNTDOWN, type Race } from './race';

/** How well the bots drive: share of full speed from last to first, how often they drift, and how much they wait for you. */
const SKILL: Record<Power, { top: [number, number]; drift: number; band: number }> = {
  50: { top: [0.82, 0.9], drift: 0.35, band: 0.05 },
  100: { top: [0.87, 0.95], drift: 0.5, band: 0.05 },
  150: { top: [0.92, 1], drift: 0.7, band: 0.05 },
  200: { top: [0.92, 1], drift: 1, band: 0.05 },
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
  /** The second route being driven, how far along it, and the last one thought about. */
  private route = -1;
  private routeS = 0;
  private passed = -1;
  private readonly base: number;
  private readonly driftSkill: number;
  private readonly band: number;

  constructor(private rng: Rng, power: Power, rank: number) {
    const k = SKILL[power];
    this.base = lerp(k.top[1], k.top[0], rank);
    this.driftSkill = k.drift;
    this.band = k.band;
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
      this.lane = this.rng.range(-6, 6);
    }
    const ahead = 7 + Math.max(0, me.speed) * 0.42;
    const s = me.spot.s + ahead;
    const i = track.main.idx(Math.round(s / track.main.step));
    const p = track.main.at(mod(s, track.length));
    let off = track.line[i] + this.lane;

    // Go for a box when empty-handed, and steer around goo.
    if (!me.item && me.roulette <= 0) {
      const box = race.boxes
        .filter((b) => b.wait <= 0 && Math.abs(b.l) < p.hw && inFront(b.s, me.spot.s, track.length, 60))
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
    for (const t of race.things) {
      if (t.s < 0 || t.wait > 0 || t.kind === 'hoop' || t.kind === 'geyser' || !inFront(t.s, me.spot.s, track.length, 34)) continue;
      const l = t.side(race.time + COUNTDOWN + mod(t.s - me.spot.s, track.length) / Math.max(20, me.speed)), room = t.reach + 2;
      if (Math.abs(l - off) < room) off = l + (l > 0 ? -room : room);
    }
    for (const k of race.karts) {
      if (k !== me && inFront(k.spot.s, me.spot.s, track.length, 9) && Math.abs(k.spot.l - me.spot.l) < 2.4 && k.speed < me.speed) {
        off += k.spot.l > me.spot.l ? -3 : 3;
      }
    }
    off = clamp(off, -(p.hw - 1.8), p.hw - 1.8);
    this.want = lerp(this.want, off, damp(5, dt));
    let tx = p.x + p.rx * this.want, tz = p.z + p.rz * this.want;
    const lane = this.pickRoute(me, race);
    if (lane) {
      const q = lane.at(this.routeS + ahead * 0.8);
      tx = q.x + q.rx * this.lane * 0.3;
      tz = q.z + q.rz * this.lane * 0.3;
    }

    const err = angDiff(Math.atan2(tx - me.x, tz - me.z), me.dir);
    // Negative yaw error means the target is to the right.
    const turn = -err * 3.1;

    let steer = clamp(turn / TUNE.turnFast, -1, 1);
    const bend = lane ? 0 : this.bend(me, race);
    this.driftWait -= dt;
    if (!this.drifting) {
      if (Math.abs(bend) > 1 / 125 && me.speed > 32 && me.grounded && this.driftWait <= 0 && Math.sign(bend) === Math.sign(turn) && Math.abs(turn) > 0.24) {
        this.driftWait = 1.2;
        if (this.rng.next() < this.driftSkill) this.drifting = true;
      }
    } else {
      const d = me.drift || Math.sign(turn);
      steer = me.drift === 0 ? d : clamp((d * turn - me.driftTurn) / TUNE.driftRange, -1, 1) * d;
      if (d * turn < 0.02 || (me.tier >= 1 && Math.abs(bend) < 1 / 220) || me.speed < 22) {
        this.drifting = false;
        this.driftWait = 0.7;
      }
    }
    this.aim = lerp(this.aim, steer, damp(14, dt));

    // Tap drift in the air for a trick.
    const trick = !me.grounded && me.air > 0.18 && !this.drifting && !me.hopping && this.driftSkill > 0.5 && mod(me.id + me.lap, 3) !== 0;

    return {
      steer: this.aim, throttle: 1, brake: Math.abs(err) > 1.4 && me.speed > 18 ? 1 : 0,
      drift: this.drifting || trick, item: this.wantsItem(me, race), flip: me.item === 'jelly' && me.place > 3, look: false,
    };
  }

  /** Some of the time, takes the second route when the way in comes up. */
  private pickRoute(me: Kart, race: Race) {
    const { lanes, laneStarts } = race.track;
    if (this.route < 0) {
      const n = laneStarts.findIndex((s) => inFront(s, me.spot.s, race.track.length, 22));
      if (n < 0) this.passed = -1;
      if (n >= 0 && n !== this.passed) {
        this.passed = n;
        this.routeS = 0;
        if (this.rng.next() < 0.4) this.route = n;
      }
      return null;
    }
    const lane = lanes[this.route];
    const at = lane.project(me.x, me.z);
    this.routeS = at.s;
    // Done, or thrown off it.
    if (at.s > lane.length - 6 || Math.abs(at.l) > 26) this.route = -1;
    return this.route < 0 ? null : lane;
  }

  private bend(me: Kart, race: Race) {
    let k = 0;
    for (let d = 5; d <= 47; d += 7) k += race.track.main.at(mod(me.spot.s + d * Math.max(1, me.pace), race.track.length)).k / 7;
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
