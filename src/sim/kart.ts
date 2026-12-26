import { angDiff, clamp, damp, lerp, mod, smooth } from './math';
import type { ItemId } from './items';
import type { Spot, Track } from './track';

/** Every number that shapes how driving feels lives here. */
export const TUNE = {
  /** Metres a second at 150 horsepower. */
  topSpeed: 60,
  accel: 34,
  brake: 80,
  coast: 14,
  reverse: 15,
  /** How fast the wheels answer the stick, and how fast they straighten. */
  steerIn: 8,
  steerOut: 11,
  turnSlow: 2.3,
  turnFast: 0.98,
  turnBrake: 1.35,
  turnScrub: 0.07,
  driftMinSpeed: 19,
  /** A drift follows the bend by itself, between these turning rates. Steering tightens or widens it by the range. */
  driftLeast: 0.05,
  driftMost: 1.8,
  /** How many seconds ahead it looks for the bend. */
  driftSight: 0.4,
  /** Closer to the edge of the road than this, a drift leans back in. */
  driftRoom: 7,
  driftRange: 0.45,
  /** Turning rate of a drift away from the road, where there is no bend to follow. */
  driftFree: 0.5,
  /** How far the back end hangs out, and a small sideways push as it lets go. */
  driftAngle: 0.27,
  driftKick: 2,
  /** A little extra angle as a drift begins, and for how many seconds. */
  driftSwing: 0.14,
  driftSwingTime: 0.7,
  /** Seconds of charge for each tier, and the boost each one pays out. Short bends give one, long bends all three. */
  driftTiers: [0.7, 1.5, 2.5],
  driftBoosts: [0.5, 1, 1.7],
  driftPower: 0.78,
  boostTop: 1.32,
  boostAccel: 125,
  padBoost: 1.0,
  trickBoost: 0.9,
  startBoost: 1.4,
  slipBoost: 1.0,
  // A hop is a quick snap. Jumps off ramps hang for about a second.
  hop: 6,
  gravityHop: 40,
  gravityUp: 22,
  gravityTop: 18,
  gravityDown: 25,
  gravityGlide: 17,
  boing: 14.5,
  launch: 11,
  airTurn: 0.5,
  grassTop: 0.56,
  trailTop: 0.72,
  waterTop: 0.66,
  /** Hills steeper than this are walls, and gentler ones slow or speed you off the road. */
  steep: 0.95,
  slope: 17,
  radius: 1.15,
} as const;

/** Horsepower, and how fast each one is next to 150. */
export type Power = 50 | 100 | 150 | 200;
export const POWERS: readonly Power[] = [50, 100, 150, 200];
export const PACE: Record<Power, number> = { 50: 0.8, 100: 0.9, 150: 1, 200: 1.5 };

export interface Input {
  /** -1 left to 1 right. */
  steer: number;
  throttle: number;
  brake: number;
  drift: boolean;
  item: boolean;
  /** Send the item the other way: lob goo ahead, or a Swirlwind behind. */
  flip: boolean;
  look: boolean;
}
export const NO_INPUT: Input = { steer: 0, throttle: 0, brake: 0, drift: false, item: false, flip: false, look: false };

export type GameEvent =
  | { type: 'smash' | 'boing' | 'launch' | 'guard' | 'rescue' | 'skipped' | 'splash'; kart: number; power?: number }
  | { type: 'hop' | 'land' | 'trick' | 'pad' | 'slip' | 'wall' | 'respawn' | 'startBoost' | 'startStall'; kart: number; power?: number }
  | { type: 'driftTier' | 'driftBoost'; kart: number; tier: number }
  | { type: 'bump'; kart: number; other: number }
  | { type: 'hit'; kart: number; by: number; item: ItemId }
  | { type: 'blocked'; kart: number }
  | { type: 'box'; kart: number }
  | { type: 'gotItem'; kart: number; item: ItemId }
  | { type: 'useItem'; kart: number; item: ItemId }
  | { type: 'steal'; kart: number; other: number; item: ItemId | null }
  | { type: 'lap'; kart: number; lap: number }
  | { type: 'finish'; kart: number; place: number }
  | { type: 'count'; n: number }
  | { type: 'overtake'; kart: number; place: number };

export class Kart {
  x = 0; y = 0; z = 0;
  px = 0; py = 0; pz = 0;
  /** Direction of travel, and the smoothed direction the body faces. */
  dir = 0;
  yaw = 0; pyaw = 0;
  speed = 0;
  vy = 0;
  /** Knockback velocity that fades out. */
  kx = 0; kz = 0;
  grounded = true;
  air = 0;
  trick = false;
  /** Hanging from a balloon after the canyon ramp. */
  glide = false;
  /** In the air from a hop, not a jump. */
  hopping = false;
  /** Fell into the canyon and is waiting to be lifted out. */
  lost = false;
  /** Holding goo behind the kart. */
  guard = false;
  /** Lean of the body while sliding, in radians. */
  slide = 0;
  steer = 0;

  drift = 0;
  /** Seconds since this drift began. */
  driftAge = 0;
  /** How hard this drift turns by itself, before any steering. */
  driftTurn = 0;
  charge = 0;
  tier = 0;
  private driftHeld = false;

  boost = 0;
  boostPower = 1;
  spin = 0;
  sticky = 0;
  safe = 0;
  shield = 0;
  spring = 0;
  slip = 0;
  stuck = 0;
  /** Where the road was left, and how far has been driven since. */
  away: { s: number; dist: number; driven: number } | null = null;
  /** Seconds spent on a part of the road that skips too much of the lap. */
  skipped = 0;
  /** Time since the hedge was touched, and the way back to the road. */
  private brushed = 0;
  private hedgeX = 0;
  private hedgeZ = 0;

  item: ItemId | null = null;
  roulette = 0;
  itemHeld = false;

  spot!: Spot;
  /** Total distance raced, across all laps. */
  dist = 0;
  lap = 0;
  place = 1;
  finished = 0;
  topScale = 1;
  look = false;

  /** Pace scales the engine and the brakes. */
  constructor(readonly id: number, readonly bot: boolean, readonly pace = 1) {}

  /** How fast the kart would go at 150 horsepower. Sounds and speed lines follow this. */
  get effort() {
    return this.speed / this.pace;
  }

  get slowed() {
    return this.spin > 0 || this.sticky > 0;
  }

  /** How far into the opening whip of a drift: 0 to 1 and back to 0. */
  get swing() {
    return this.drift !== 0 && this.driftAge < TUNE.driftSwingTime ? Math.sin((Math.PI * this.driftAge) / TUNE.driftSwingTime) ** 2 : 0;
  }

  put(track: Track, s: number, l: number) {
    const p = track.place(s, l);
    this.x = this.px = p.x;
    this.y = this.py = p.y;
    this.z = this.pz = p.z;
    this.dir = this.yaw = this.pyaw = p.yaw;
    this.speed = this.vy = this.kx = this.kz = 0;
    this.drift = this.charge = this.tier = 0;
    this.boost = this.spin = this.sticky = this.stuck = 0;
    this.glide = this.trick = this.guard = false;
    this.grounded = true;
    this.hopping = false;
    this.air = this.slide = this.steer = 0;
    this.spot = track.locate(this.x, this.z, track.main.idx(Math.round(s / track.main.step)));
  }

  giveBoost(t: number, power = 1) {
    this.boostPower = this.boost > 0 ? Math.max(this.boostPower, power) : power;
    this.boost = Math.max(this.boost, t);
  }

  cancelDrift() {
    this.drift = this.charge = this.tier = 0;
  }

  step(dt: number, input: Input, track: Track, emit: (e: GameEvent) => void) {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw;
    this.look = input.look;
    for (const k of ['boost', 'spin', 'sticky', 'safe', 'shield', 'spring'] as const) this[k] = Math.max(0, this[k] - dt);

    const control = this.spin > 0 ? 0 : 1;
    const steerIn = clamp(input.steer, -1, 1) * control;
    const easing = steerIn === 0 || Math.sign(steerIn) !== Math.sign(this.steer) ? TUNE.steerOut : TUNE.steerIn;
    this.steer = lerp(this.steer, steerIn, damp(easing, dt));

    this.driftTurn = this.follow(track);
    this.drifting(dt, input, steerIn, emit);
    this.accelerate(dt, input, control);
    this.turn(dt, input);

    // Move along the direction of travel, plus any knockback.
    const fx = Math.sin(this.dir), fz = Math.cos(this.dir);
    this.x += (fx * this.speed + this.kx) * dt;
    this.z += (fz * this.speed + this.kz) * dt;
    const fade = damp(4.5, dt);
    this.kx -= this.kx * fade;
    this.kz -= this.kz * fade;

    const before = this.spot;
    this.spot = track.locate(this.x, this.z, before.hint, this.y);
    this.obstacles(before, track);
    if (this.spot.out > 0) this.hitWall(dt, track, emit);
    if (this.spot.surface === 'water' && before.surface !== 'water') emit({ type: 'splash', kart: this.id });
    this.vertical(dt, before, track, emit);

    let ds = this.spot.s - before.s;
    ds = mod(ds + track.length / 2, track.length) - track.length / 2;
    this.dist += ds;

    if (this.grounded && this.spot.surface === 'road' && track.padAt(this.spot.s, this.spot.l) && this.spin <= 0) {
      if (this.boost < TUNE.padBoost - 0.35) emit({ type: 'pad', kart: this.id });
      this.giveBoost(TUNE.padBoost, 1);
    }
    if (this.y - this.spot.y < 0.9 && this.vy < 6 && track.boingAt(this.x, this.z)) {
      this.leap(TUNE.boing);
      emit({ type: 'boing', kart: this.id });
    }
  }

  /** Trees, houses and steep hillsides count as walls. */
  private obstacles(before: Spot, track: Track) {
    const w = this.spot;
    if (w.off < 5) return;
    const hit = track.land.touching(this.x, this.z, this.y, TUNE.radius);
    if (hit) {
      const dx = this.x - hit.x, dz = this.z - hit.z, d = Math.hypot(dx, dz) || 1;
      Object.assign(w, { nx: dx / d, nz: dz / d, tx: -dz / d, tz: dx / d, out: hit.r + TUNE.radius - d });
      if (Math.sin(this.dir) * w.tx + Math.cos(this.dir) * w.tz < 0) { w.tx *= -1; w.tz *= -1; }
      return;
    }
    if (!this.grounded || w.surface === 'void') return;
    const mx = this.x - this.px, mz = this.z - this.pz, moved = Math.hypot(mx, mz);
    if (moved < 0.01) return;
    const rise = (w.y - before.y) / moved;
    if (rise > TUNE.steep) {
      const sx = track.locate(this.x + 1.5, this.z, w.hint, this.y).y - track.locate(this.x - 1.5, this.z, w.hint, this.y).y;
      const sz = track.locate(this.x, this.z + 1.5, w.hint, this.y).y - track.locate(this.x, this.z - 1.5, w.hint, this.y).y;
      const g = Math.hypot(sx, sz) || 1;
      const nx = g > 0.01 ? -sx / g : -mx / moved, nz = g > 0.01 ? -sz / g : -mz / moved;
      Object.assign(w, { nx, nz, tx: -nz, tz: nx, out: Math.max(0.05, -(mx * nx + mz * nz)) });
      if (Math.sin(this.dir) * w.tx + Math.cos(this.dir) * w.tz < 0) { w.tx *= -1; w.tz *= -1; }
    } else if (this.boost <= 0) this.speed -= clamp(rise, -0.6, 0.9) * TUNE.slope * Math.sign(this.speed) * (1 / 60);
  }

  /** Leave the ground with a spring. */
  leap(vy: number) {
    this.vy = vy;
    this.grounded = false;
    this.air = 0;
    this.trick = false;
    this.hopping = false;
  }

  /** The turning rate that carries a drift round the bend ahead in the lane it is in, but not onto the grass. */
  private follow(track: Track) {
    if (this.drift === 0) return 0;
    if (this.spot.off > 12) return TUNE.driftFree;
    const v = Math.min(this.speed, TUNE.topSpeed), at = this.spot.s + 4 + this.speed * TUNE.driftSight;
    const p = track.main.at(mod(at, track.length)), room = p.hw - TUNE.driftRoom, l = clamp(this.spot.l, -room, room);
    const x = p.x + p.rx * l - this.x, z = p.z + p.rz * l - this.z;
    const right = -angDiff(Math.atan2(x, z), this.dir);
    // Near the edge it leans back towards the road, even against the stick.
    const least = Math.abs(this.spot.l) > room ? -TUNE.driftRange : TUNE.driftLeast;
    return clamp(((2 * v * Math.sin(clamp(right, -1.5, 1.5))) / Math.max(4, Math.hypot(x, z))) * this.drift, least, TUNE.driftMost);
  }

  private drifting(dt: number, input: Input, steer: number, emit: (e: GameEvent) => void) {
    const pressed = input.drift && !this.driftHeld;
    this.driftHeld = input.drift;

    if (pressed && !this.grounded && this.air > 0.08 && !this.trick && !this.lost && this.spin <= 0 && this.drift === 0 && this.vy > -9) {
      this.trick = true;
      emit({ type: 'trick', kart: this.id });
    }
    if (pressed && this.grounded && this.spin <= 0) {
      this.leap(TUNE.hop);
      this.hopping = true;
      emit({ type: 'hop', kart: this.id });
    }
    // Drift starts as soon as the button and a direction are both held.
    if (this.drift === 0 && input.drift && Math.abs(steer) > 0.3 && this.speed > TUNE.driftMinSpeed && this.spin <= 0 && this.sticky <= 0 && !this.glide && (this.grounded || this.air < 0.3)) {
      this.drift = Math.sign(steer);
      this.charge = this.tier = this.driftAge = 0;
      // The back end swings out before the tyres bite.
      this.kx += Math.cos(this.dir) * this.drift * TUNE.driftKick;
      this.kz -= Math.sin(this.dir) * this.drift * TUNE.driftKick;
    }
    if (this.drift === 0) return;
    this.driftAge += dt;
    if (this.spin > 0 || this.speed < TUNE.driftMinSpeed * 0.75 || this.sticky > 0) return this.cancelDrift();
    if (!input.drift) {
      if (this.tier > 0) {
        this.giveBoost(TUNE.driftBoosts[this.tier - 1], TUNE.driftPower);
        emit({ type: 'driftBoost', kart: this.id, tier: this.tier });
      }
      return this.cancelDrift();
    }
    if (this.grounded) {
      const tight = steer * this.drift;
      const onGrass = this.spot.surface === 'road' || this.spot.surface === 'lane' ? 1 : 0.5;
      // Faster karts are through a bend sooner, so they charge sooner too.
      this.charge += dt * this.pace * onGrass * (tight > -0.3 ? 1 : 0.6);
      const tier = TUNE.driftTiers.filter((t) => this.charge >= t).length;
      if (tier > this.tier) {
        this.tier = tier;
        emit({ type: 'driftTier', kart: this.id, tier });
      }
    }
  }

  private accelerate(dt: number, input: Input, control: number) {
    let top: number = TUNE.topSpeed * this.pace * this.topScale;
    const boosting = this.boost > 0 && this.spin <= 0;
    if (boosting) top *= 1 + (TUNE.boostTop - 1) * this.boostPower;
    else if (this.grounded) {
      if (this.spot.surface === 'grass') top *= TUNE.grassTop;
      if (this.spot.surface === 'trail') top *= TUNE.trailTop;
      if (this.spot.surface === 'water') top *= TUNE.waterTop;
      if (this.drift === 0) top *= 1 - TUNE.turnScrub * Math.abs(this.steer);
    }
    if (this.sticky > 0) top *= 0.4;
    if (this.spin > 0) top *= 0.22;

    const { pace } = this;
    const gas = clamp(input.throttle, 0, 1) * control;
    const brake = clamp(input.brake, 0, 1) * control;
    if (!this.grounded && !boosting) {
      this.speed -= this.speed * 0.05 * dt;
      return;
    }
    if (brake > 0.1 && this.speed > 0.5) {
      // The brake always wins, so tapping it tucks the nose in.
      this.speed = Math.max(0, this.speed - TUNE.brake * pace * (gas > 0.1 ? 0.55 : 1) * brake * dt);
    } else if (this.speed > top) {
      // Bleed extra speed gently after a boost, quickly in grass or goo.
      const rate = this.slowed ? 50 : this.spot.surface === 'grass' ? 34 : 19;
      this.speed = Math.max(top, this.speed - rate * pace * dt);
    } else if (boosting) {
      this.speed = Math.min(top, this.speed + TUNE.boostAccel * pace * dt);
    } else if (brake > 0.1) {
      this.speed = Math.max(-TUNE.reverse, this.speed - 18 * brake * dt);
    } else if (gas > 0) {
      const push = TUNE.accel * pace * (1.15 - 0.85 * smooth(0.3, 1.02, this.speed / top));
      this.speed = Math.min(top, this.speed + push * gas * dt * (this.speed < 0 ? 3 : 1));
    } else {
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), TUNE.coast * dt);
    }
  }

  private turn(dt: number, input: Input) {
    const v = Math.abs(this.speed);
    let rate: number;
    if (this.drift !== 0) {
      rate = this.drift * (this.driftTurn + TUNE.driftRange * this.steer * this.drift);
    } else {
      rate = this.steer * lerp(TUNE.turnSlow, TUNE.turnFast, smooth(9, 48, v)) * clamp(v / 4, 0, 1) * Math.sign(this.speed || 1);
      if (input.brake > 0.1 && this.speed > 5) rate *= TUNE.turnBrake;
    }
    // The turning circle stays the same at any speed, so neither a boost nor 200 horsepower throws you wide.
    rate *= Math.max(1, v / TUNE.topSpeed);
    if (!this.grounded && this.drift === 0) rate *= TUNE.airTurn;
    this.brushed = Math.max(0, this.brushed - dt);
    if (this.brushed > 0) {
      // Holding the stick into the hedge slides along it instead of digging in.
      const right = -Math.cos(this.dir) * this.hedgeX + Math.sin(this.dir) * this.hedgeZ;
      if (rate * right < 0) rate *= 0.12;
    }
    // Steering right is a clockwise turn seen from above, so yaw goes down.
    this.dir -= rate * dt;
    this.slide = lerp(this.slide, this.drift * (TUNE.driftAngle * (1 + 0.35 * this.steer * this.drift) + TUNE.driftSwing * this.swing), damp(this.drift ? 12 : 7, dt));
    // The nose leads into the turn, then the kart follows it.
    const nose = this.dir - (this.drift === 0 ? clamp(rate, -2, 2) * 0.13 : 0);
    this.yaw += angDiff(nose, this.yaw) * damp(18, dt);
  }

  private hitWall(dt: number, track: Track, emit: (e: GameEvent) => void) {
    const w = this.spot;
    this.brushed = 0.35;
    this.hedgeX = w.nx;
    this.hedgeZ = w.nz;
    this.x += w.nx * w.out;
    this.z += w.nz * w.out;
    const vx = Math.sin(this.dir) * this.speed, vz = Math.cos(this.dir) * this.speed;
    const into = -(vx * w.nx + vz * w.nz);
    // Knockback towards the hedge stops too.
    const kInto = -(this.kx * w.nx + this.kz * w.nz);
    if (kInto > 0) { this.kx += w.nx * kInto; this.kz += w.nz * kInto; }
    if (into > 0) {
      const frac = into / (Math.abs(this.speed) || 1);
      const back = clamp(into * 0.5, 1, 10);
      this.kx += w.nx * back;
      this.kz += w.nz * back;
      if (into > 5) {
        emit({ type: 'wall', kart: this.id, power: into });
        this.cancelDrift();
      }
      this.speed *= 1 - 0.6 * frac * frac;
    }
    // Ease the nose back along the track so nobody gets wedged.
    if (this.speed > 0) {
      const fwd = Math.sin(this.dir) * w.tx + Math.cos(this.dir) * w.tz >= -0.6 ? 1 : -1;
      const along = Math.atan2(w.tx * fwd + w.nx * 0.25, w.tz * fwd + w.nz * 0.25);
      this.dir += angDiff(along, this.dir) * damp(into > 5 ? 12 : 6, dt);
    }
    this.spot = track.locate(this.x, this.z, w.hint, this.y);
  }

  private vertical(dt: number, before: Spot, track: Track, emit: (e: GameEvent) => void) {
    const ground = this.spot.y;
    const climb = clamp((ground - before.y) / dt, -40, 40);
    const c = track.def.canyon, lip = c ? c.s + c.len : 0;
    if (c && before.s <= lip && this.spot.s > lip && this.spot.s < lip + 10 && this.spot.off < 3 && this.y - before.y < 1.5) {
      // The canyon ramp always throws far enough, however slowly you got here.
      this.leap(TUNE.launch);
      this.glide = true;
      this.speed = Math.max(this.speed, TUNE.topSpeed * 1.02);
      this.cancelDrift();
      emit({ type: 'launch', kart: this.id });
    }
    if (this.spot.surface === 'void' && this.y < this.spot.deck - 13) {
      this.y = this.py = this.spot.deck - 13;
      this.lost = true;
      return;
    }
    const g = this.glide ? TUNE.gravityGlide : this.hopping ? TUNE.gravityHop : this.air > 0.12 && Math.abs(this.vy) < 4 ? TUNE.gravityTop : this.vy > 0 ? TUNE.gravityUp : TUNE.gravityDown;
    this.vy -= g * dt;
    if (this.glide) this.vy = Math.max(this.vy, -13);
    const next = this.y + this.vy * dt;
    if (this.grounded) {
      const drop = this.y - ground;
      // Small dips keep the wheels down. Ramp lips are big drops, so they launch.
      if (next <= ground || drop < 0.32) {
        this.y = ground;
        this.vy = clamp(climb, -20, 15);
        return;
      }
      this.leap(this.vy);
    }
    this.air += dt;
    if (next <= ground) {
      const fall = Math.max(0, clamp(climb, -20, 15) - this.vy);
      this.y = ground;
      this.glide = false;
      if (this.trick) {
        this.giveBoost(TUNE.trickBoost, 1);
        this.trick = false;
      }
      if (this.air > 0.3) emit({ type: 'land', kart: this.id, power: fall });
      this.air = 0;
      this.vy = clamp(climb, -20, 15);
      this.grounded = true;
      return;
    }
    this.y = next;
  }
}
