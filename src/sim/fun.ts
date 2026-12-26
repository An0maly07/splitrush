import { clamp, mod, smooth } from './math';
import type { Track } from './track';

/** Metres either side of the middle of a second route. */
export const LANE_HALF = 6;

/**
 * Things on the road that move. All of them follow the race clock and nothing
 * else, so every player in an online race would see them in the same place.
 */
export type ThingDef =
  /** Wanders from one side of the road to the other. */
  | { kind: 'cross'; s: number; wide: number; every: number }
  /** Rolls or drives along the road, a few of them spread out. Towards you if `to` is behind `from`. */
  | { kind: 'roll'; from: number; to: number; l: number; speed: number; count: number }
  /** Comes down hard, rests, and lifts again. */
  | { kind: 'stomp'; s: number; l: number; every: number }
  /** Bursts every few seconds and throws up whoever is on top. */
  | { kind: 'geyser'; s: number; l: number; every: number }
  /** A ring to fly or drive through for a boost. */
  | { kind: 'hoop'; s: number; l: number; up: number };

export interface FunDef {
  things: ThingDef[];
  /** Stretches where the wind pushes sideways, first one way and then the other. */
  gusts: { from: number; to: number; push: number }[];
  /** Gates over the road. Only for show. */
  gates: number[];
}

export const REACH = { cross: 2.3, roll: 2.4, stomp: 3.4, geyser: 3.6, hoop: 5 } as const;
/** Seconds something stays away after being knocked off the road. */
const AWAY = 6;

export class Thing {
  x = 0; y = 0; z = 0;
  px = 0; py = 0; pz = 0;
  /** Distance along the lap and across it, or -1 when it is not on the main road. */
  s = -1; l = 0;
  /** Heading, distance rolled so far, and size from 0 to 1 while it comes and goes. */
  turn = 0; rolled = 0; size = 1;
  /** Stompers: 0 is down, 1 is up. Geysers: 0 is quiet, 1 is bursting. */
  up = 0;
  wait = 0;

  constructor(readonly def: ThingDef, readonly track: Track, private readonly nth = 0, private readonly spot: { x: number; z: number; turn: number } | null = null) {
    this.move(0);
    this.px = this.x; this.py = this.y; this.pz = this.z;
  }

  get kind() { return this.def.kind; }
  get reach() { return REACH[this.def.kind]; }
  /** Sends karts spinning, as long as it is there. */
  get hurts() {
    return this.wait <= 0 && this.size > 0.6 && (this.kind === 'cross' || this.kind === 'roll' || (this.kind === 'stomp' && this.up < 0.3));
  }

  step(time: number, dt: number) {
    this.px = this.x; this.py = this.y; this.pz = this.z;
    const jump = this.s;
    this.wait = Math.max(0, this.wait - dt);
    this.move(time);
    if (Math.abs(this.s - jump) > 20) { this.px = this.x; this.py = this.y; this.pz = this.z; }
  }

  /** Where it will be across the road at some time. Bots use this to steer clear. */
  side(time: number) {
    const d = this.def;
    return d.kind === 'cross' ? Math.sin((time / d.every + d.s * 0.013) * Math.PI * 2) * d.wide : d.l;
  }

  private move(time: number) {
    const d = this.def, { track } = this;
    if (this.spot) {
      const { x, z, turn } = this.spot;
      Object.assign(this, { x, z, turn, y: track.locate(x, z, track.land.roadNear(x, z)).y + (d.kind === 'hoop' ? d.up : 0) });
      return;
    }
    this.l = this.side(time);
    let hop = 0;
    if (d.kind === 'roll') {
      const span = Math.abs(d.to - d.from), way = Math.sign(d.to - d.from);
      const gone = mod(time * d.speed + (this.nth / d.count) * span, span);
      this.s = d.from + gone * way;
      this.rolled = gone;
      this.size = smooth(0, 18, gone) * (1 - smooth(span - 18, span, gone));
    } else {
      this.s = d.s;
      const t = 'every' in d ? mod(time / d.every + d.s * 0.013, 1) : 0;
      if (d.kind === 'cross') hop = Math.abs(Math.sin(time * 3.4 + d.s)) * 0.5;
      if (d.kind === 'stomp') this.up = t < 0.34 ? 0 : t < 0.62 ? smooth(0.34, 0.62, t) : t < 0.92 ? 1 : 1 - clamp((t - 0.92) / 0.08, 0, 1) ** 2;
      if (d.kind === 'geyser') this.up = smooth(0.6, 0.66, t) * (1 - smooth(0.92, 1, t));
      if (d.kind === 'hoop') hop = d.up;
    }
    const p = track.place(this.s, this.l);
    this.x = p.x; this.y = (d.kind === 'hoop' ? track.main.at(mod(this.s, track.length)).y : p.y) + hop; this.z = p.z;
    this.turn = p.yaw + (d.kind === 'roll' && d.to < d.from ? Math.PI : 0);
    if (d.kind === 'cross') this.turn += Math.cos((time / d.every + d.s * 0.013) * Math.PI * 2) > 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  knockAway() {
    this.wait = AWAY;
  }
}

export function makeThings(track: Track) {
  const out: Thing[] = [];
  for (const d of track.def.fun?.things ?? []) {
    for (let i = 0; i < (d.kind === 'roll' ? d.count : 1); i++) out.push(new Thing(d, track, i));
  }
  // Two rings on every second route, which also show the way in.
  for (const lane of track.lanes) for (const f of [0.24, 0.72]) {
    const p = lane.at(lane.length * f);
    out.push(new Thing({ kind: 'hoop', s: 0, l: 0, up: 2.2 }, track, 0, { x: p.x, z: p.z, turn: Math.atan2(p.tx, p.tz) }));
  }
  return out;
}

/** Sideways push of the wind at one place and time, to the right if above zero. */
export function gust(track: Track, s: number, time: number) {
  for (const g of track.def.fun?.gusts ?? []) {
    if (s > g.from && s < g.to) return g.push * Math.sin(time * 1.1) * smooth(g.from, g.from + 20, s) * (1 - smooth(g.to - 20, g.to, s));
  }
  return 0;
}
