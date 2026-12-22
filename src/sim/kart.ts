import { angDiff, clamp, damp, lerp, mod, smooth } from './math';
import type { ItemId } from './items';
import type { Spot, Track } from './track';

/** Every number that shapes how driving feels lives here. */
export const TUNE = {
  topSpeed: 30,
  accel: 17,
  brake: 38,
  coast: 9,
  reverse: 9,
  turnSlow: 2.1,
  turnFast: 1.12,
  turnScrub: 0.1,
  driftMinSpeed: 13,
  driftBase: 0.88,
  driftRange: 0.66,
  driftAngle: 0.5,
  driftHop: 3.2,
  /** Seconds of charge for each tier, and the boost each one pays out. */
  driftTiers: [0.75, 1.65, 2.8],
  driftBoosts: [0.65, 1.2, 2.0],
  boostTop: 1.36,
  boostAccel: 62,
  padBoost: 1.0,
  trickBoost: 0.85,
  startBoost: 1.3,
  slipBoost: 0.9,
  gravity: 27,
  grassTop: 0.52,
  cutTop: 0.74,
  radius: 1.15,
} as const;

export interface Input {
  /** -1 left to 1 right. */
  steer: number;
  throttle: number;
  brake: number;
  drift: boolean;
  item: boolean;
  look: boolean;
}
export const NO_INPUT: Input = { steer: 0, throttle: 0, brake: 0, drift: false, item: false, look: false };

export type GameEvent =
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
  /** Lean of the body while sliding, in radians. */
  slide = 0;
  steer = 0;

  drift = 0;
  charge = 0;
  tier = 0;
  private driftHeld = false;
  /** Drift was pressed without a clear direction yet. */
  private armed = 0;

  boost = 0;
  boostPower = 1;
  spin = 0;
  sticky = 0;
  safe = 0;
  shield = 0;
  spring = 0;
  slip = 0;
  stuck = 0;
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

  constructor(readonly id: number, readonly bot: boolean) {}

  get slowed() {
    return this.spin > 0 || this.sticky > 0;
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
    this.spot = track.locate(this.x, this.z);
  }

  giveBoost(t: number, power = 1) {
    this.boost = Math.max(this.boost, t);
    this.boostPower = power;
  }

  cancelDrift() {
    this.drift = this.charge = this.tier = this.armed = 0;
  }

  step(dt: number, input: Input, track: Track, emit: (e: GameEvent) => void) {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw;
    this.look = input.look;
    for (const k of ['boost', 'spin', 'sticky', 'safe', 'shield', 'spring'] as const) this[k] = Math.max(0, this[k] - dt);

    const control = this.spin > 0 ? 0 : 1;
    const steerIn = clamp(input.steer, -1, 1) * control;
    this.steer = lerp(this.steer, steerIn, damp(11, dt));

    this.drifting(dt, input, steerIn, emit);
    this.accelerate(dt, input, control);
    this.turn(dt);

    // Move along the direction of travel, plus any knockback.
    const fx = Math.sin(this.dir), fz = Math.cos(this.dir);
    this.x += (fx * this.speed + this.kx) * dt;
    this.z += (fz * this.speed + this.kz) * dt;
    const fade = damp(4.5, dt);
    this.kx -= this.kx * fade;
    this.kz -= this.kz * fade;

    const before = this.spot;
    this.spot = track.locate(this.x, this.z, before.hint);
    if (this.spot.out > 0) this.hitWall(dt, track, emit);
    this.vertical(dt, before, emit);

    let ds = this.spot.s - before.s;
    ds = mod(ds + track.length / 2, track.length) - track.length / 2;
    this.dist += ds;

    if (this.grounded && this.spot.surface === 'road' && track.padAt(this.spot.s, this.spot.l) && this.spin <= 0) {
      if (this.boost < TUNE.padBoost - 0.35) emit({ type: 'pad', kart: this.id });
      this.giveBoost(TUNE.padBoost, 1);
    }
  }

  private drifting(dt: number, input: Input, steer: number, emit: (e: GameEvent) => void) {
    const pressed = input.drift && !this.driftHeld;
    this.driftHeld = input.drift;

    if (pressed && !this.grounded && this.air > 0.08 && !this.trick && this.spin <= 0 && this.drift === 0 && this.vy > -9) {
      this.trick = true;
      emit({ type: 'trick', kart: this.id });
    }
    if (pressed && this.grounded && this.spin <= 0 && this.speed > 5) {
      this.vy = TUNE.driftHop;
      this.grounded = false;
      this.air = 0;
      this.armed = 0.45;
      emit({ type: 'hop', kart: this.id });
    }
    if (this.armed > 0) {
      this.armed -= dt;
      if (!input.drift) this.armed = 0;
      else if (Math.abs(steer) > 0.25 && this.speed > TUNE.driftMinSpeed) {
        this.drift = Math.sign(steer);
        this.armed = 0;
        this.charge = this.tier = 0;
      }
    }
    if (this.drift === 0) return;
    if (this.spin > 0 || this.speed < TUNE.driftMinSpeed * 0.75 || this.sticky > 0) return this.cancelDrift();
    if (!input.drift) {
      if (this.tier > 0) {
        this.giveBoost(TUNE.driftBoosts[this.tier - 1], 1);
        emit({ type: 'driftBoost', kart: this.id, tier: this.tier });
      }
      return this.cancelDrift();
    }
    if (this.grounded) {
      const tight = steer * this.drift;
      const onGrass = this.spot.surface === 'grass' ? 0.4 : 1;
      this.charge += dt * onGrass * (tight > 0.2 ? 1.25 : tight < -0.2 ? 0.75 : 1);
      const tier = TUNE.driftTiers.filter((t) => this.charge >= t).length;
      if (tier > this.tier) {
        this.tier = tier;
        emit({ type: 'driftTier', kart: this.id, tier });
      }
    }
  }

  private accelerate(dt: number, input: Input, control: number) {
    let top: number = TUNE.topSpeed * this.topScale;
    const boosting = this.boost > 0 && this.spin <= 0;
    if (boosting) top *= 1 + (TUNE.boostTop - 1) * this.boostPower;
    else if (this.grounded) {
      if (this.spot.surface === 'grass') top *= TUNE.grassTop;
      if (this.spot.surface === 'cut') top *= TUNE.cutTop;
      if (this.drift === 0) top *= 1 - TUNE.turnScrub * Math.abs(this.steer);
    }
    if (this.sticky > 0) top *= 0.4;
    if (this.spin > 0) top *= 0.22;

    const gas = clamp(input.throttle, 0, 1) * control;
    const brake = clamp(input.brake, 0, 1) * control;
    if (!this.grounded && !boosting) {
      this.speed -= this.speed * 0.05 * dt;
      return;
    }
    if (this.speed > top) {
      // Bleed extra speed gently after a boost, quickly in grass or goo.
      const rate = this.slowed || this.spot.surface === 'grass' ? 34 : 13;
      this.speed = Math.max(top, this.speed - rate * dt);
    } else if (boosting) {
      this.speed = Math.min(top, this.speed + TUNE.boostAccel * dt);
    } else if (brake > 0 && gas < 0.1) {
      this.speed = this.speed > 0.5 ? Math.max(0, this.speed - TUNE.brake * brake * dt) : Math.max(-TUNE.reverse, this.speed - 14 * brake * dt);
    } else if (gas > 0) {
      const push = TUNE.accel * (1.15 - 0.85 * smooth(0.3, 1.02, this.speed / top));
      this.speed = Math.min(top * (brake > 0 ? 0.6 : 1), this.speed + push * gas * dt);
    } else {
      this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), TUNE.coast * dt);
    }
  }

  private turn(dt: number) {
    const v = Math.abs(this.speed);
    let rate: number;
    if (this.drift !== 0) {
      rate = this.drift * (TUNE.driftBase + TUNE.driftRange * this.steer * this.drift);
    } else {
      rate = this.steer * lerp(TUNE.turnSlow, TUNE.turnFast, smooth(6, 28, v)) * clamp(v / 5, 0, 1) * Math.sign(this.speed || 1);
    }
    // Boosting keeps the same turning circle, so a boost never throws you wide.
    rate *= Math.max(1, v / TUNE.topSpeed);
    if (!this.grounded) rate *= this.drift !== 0 ? 0.8 : 0.45;
    this.brushed = Math.max(0, this.brushed - dt);
    if (this.brushed > 0) {
      // Holding the stick into the hedge slides along it instead of digging in.
      const right = -Math.cos(this.dir) * this.hedgeX + Math.sin(this.dir) * this.hedgeZ;
      if (rate * right < 0) rate *= 0.12;
    }
    // Steering right is a clockwise turn seen from above, so yaw goes down.
    this.dir -= rate * dt;
    this.slide = lerp(this.slide, this.drift * TUNE.driftAngle * (1 + 0.25 * this.steer * this.drift), damp(7, dt));
    this.yaw += angDiff(this.dir, this.yaw) * damp(16, dt);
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
      const back = clamp(into * 0.4, 1, 7);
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
    this.spot = track.locate(this.x, this.z, w.hint);
  }

  private vertical(dt: number, before: Spot, emit: (e: GameEvent) => void) {
    const ground = this.spot.y;
    const climb = (ground - before.y) / dt;
    this.vy -= TUNE.gravity * dt;
    const next = this.y + this.vy * dt;
    if (this.grounded) {
      const drop = this.y - ground;
      // Small dips keep the wheels down. Ramp lips are big drops, so they launch.
      if (next <= ground || drop < 0.35) {
        this.y = ground;
        this.vy = clamp(climb, -14, 11);
        return;
      }
      this.grounded = false;
      this.air = 0;
      this.trick = false;
    }
    this.air += dt;
    if (next <= ground) {
      const fall = climb - this.vy;
      this.y = ground;
      this.vy = clamp(climb, -14, 11);
      this.grounded = true;
      if (this.air > 0.3) emit({ type: 'land', kart: this.id, power: fall });
      if (this.trick) {
        this.giveBoost(TUNE.trickBoost, 1);
        this.trick = false;
      }
      this.air = 0;
      return;
    }
    this.y = next;
  }
}
