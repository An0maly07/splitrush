import { Bot, inFront } from './bots';
import { BLAST, ITEM_IDS, JELLY, SWIRL, rollItem, type Blast, type ItemBox, type ItemId, type Jelly, type Swirl } from './items';
import { Kart, NO_INPUT, PACE, TUNE, type GameEvent, type Input, type Power } from './kart';
import { Rng, clamp, damp, lerp, mod } from './math';
import { gust, makeThings, type Thing } from './fun';
import { MAX_CUT, type Track } from './track';

export const DT = 1 / 60;
export const COUNTDOWN = 3.6;

export interface RaceOptions {
  seed: number;
  bots: number;
  /** Sets the speed of every kart, and how well the bots drive. */
  power: Power;
  /** Which kart ids are people. The rest are bots. */
  players?: number;
  /** No countdown, laps or finish: just drive wherever you like. */
  roam?: boolean;
}

/**
 * One whole race. It knows nothing about drawing, sound or the browser, and it
 * only uses its own seeded randomness. The online race rooms can run this same
 * file later.
 */
export class Race {
  readonly karts: Kart[] = [];
  readonly boxes: ItemBox[] = [];
  jellies: Jelly[] = [];
  swirls: Swirl[] = [];
  blasts: Blast[] = [];
  readonly things: Thing[];
  /** Below zero during the countdown. */
  time = -COUNTDOWN;
  events: GameEvent[] = [];
  private readonly rng: Rng;
  private readonly pace: number;
  private readonly bots = new Map<number, Bot>();
  private readonly revs = new Map<number, number>();
  private nextId = 1;
  private lastCount = 4;
  private finishers = 0;

  constructor(readonly track: Track, readonly options: RaceOptions) {
    this.rng = new Rng(options.seed);
    this.pace = PACE[options.power];
    if (options.roam) this.time = this.lastCount = 0;
    const people = options.players ?? 1;
    const total = people + options.bots;
    for (let i = 0; i < total; i++) {
      const kart = new Kart(i, i >= people, this.pace);
      // People start towards the back, so there is a race to win.
      const slot = kart.bot ? (i - people < total - people - 2 ? i - people : i) : total - 3 + i;
      const grid = total === 1 ? 0 : clamp(slot, 0, total - 1);
      kart.put(track, track.length - 7 - grid * 4, grid % 2 ? 4 : -4);
      kart.dist = -7 - grid * 4;
      this.karts.push(kart);
      if (kart.bot) this.bots.set(i, new Bot(this.rng, options.power, options.bots > 1 ? (i - people) / (options.bots - 1) : 0));
    }
    this.things = makeThings(track);
    for (const s of track.def.boxRows) {
      const hw = track.main.at(s).hw;
      for (const f of [-0.78, -0.52, -0.26, 0, 0.26, 0.52, 0.78]) {
        const p = track.place(s, hw * f);
        this.boxes.push({ id: this.nextId++, x: p.x, y: p.y, z: p.z, s, l: hw * f, wait: 0 });
      }
    }
    // Item boxes halfway along the second routes.
    for (const lane of track.lanes) for (const f of [-3.4, 0, 3.4]) {
      const p = lane.at(lane.length * 0.48), x = p.x + p.rx * f, z = p.z + p.rz * f, at = track.locate(x, z, track.land.roadNear(x, z));
      this.boxes.push({ id: this.nextId++, x, y: at.y, z, s: at.s, l: at.l, wait: 0 });
    }
    this.rank();
  }

  private emit = (e: GameEvent) => void this.events.push(e);

  get laps() {
    return this.track.def.laps;
  }

  step(inputs: Map<number, Input>) {
    const before = this.time;
    this.time += DT;
    for (const t of this.things) t.step(this.time + COUNTDOWN, DT);
    if (this.time < 0) {
      const n = Math.ceil(this.time);
      if (-n < this.lastCount - 1 && this.time > -3) {
        this.lastCount = -n + 1;
        this.emit({ type: 'count', n: this.lastCount });
      }
      this.waitOnGrid(inputs);
      return;
    }
    if (before < 0 && !this.options.roam) this.go();

    for (const k of this.karts) {
      const bot = this.bots.get(k.id);
      const input = bot ? bot.drive(DT, k, this) : inputs.get(k.id) ?? NO_INPUT;
      if (k.grounded && k.spot.off < 5) {
        const wind = gust(this.track, k.spot.s, this.time) * DT, p = this.track.main.at(k.spot.s);
        k.x += p.rx * wind;
        k.z += p.rz * wind;
      }
      k.step(DT, input, this.track, this.emit);
      this.holdItem(k, input);
      this.slipstream(k);
      this.unstick(k, input);
      this.rejoin(k);
      if (k.lost) this.rescue(k);
    }
    this.collide();
    this.stepItems();
    this.touchThings();
    this.progress();
  }

  /** Hand a person's kart to a bot, for the victory lap. */
  autopilot(id: number) {
    if (!this.bots.has(id)) this.bots.set(id, new Bot(this.rng, 150, 0.3));
  }

  private waitOnGrid(inputs: Map<number, Input>) {
    for (const k of this.karts) {
      k.px = k.x; k.py = k.y; k.pz = k.z; k.pyaw = k.yaw;
      if (k.bot) continue;
      const gas = (inputs.get(k.id)?.throttle ?? 0) > 0.5;
      this.revs.set(k.id, gas ? (this.revs.get(k.id) ?? 0) + DT : 0);
    }
  }

  private go() {
    this.emit({ type: 'count', n: 0 });
    for (const k of this.karts) {
      if (k.bot) {
        if (this.rng.next() < 0.3) k.giveBoost(0.6);
        continue;
      }
      const held = this.revs.get(k.id) ?? 0;
      if (held > 0.05 && held <= 0.95) {
        k.giveBoost(TUNE.startBoost);
        this.emit({ type: 'startBoost', kart: k.id });
      } else if (held > 2.2) {
        k.sticky = 0.7;
        this.emit({ type: 'startStall', kart: k.id });
      }
    }
  }

  private slipstream(k: Kart) {
    let tucked = false;
    if (k.speed > 36 && k.boost <= 0) {
      const fx = Math.sin(k.dir), fz = Math.cos(k.dir);
      for (const o of this.karts) {
        if (o === k || o.speed < 32 || Math.abs(o.y - k.y) > 4) continue;
        const dx = o.x - k.x, dz = o.z - k.z;
        const f = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (f > 3 && f < 27 && side < 2.1) { tucked = true; break; }
      }
    }
    k.slip = tucked ? k.slip + DT : Math.max(0, k.slip - DT * 2);
    if (k.slip > 1.1) {
      k.slip = 0;
      k.giveBoost(TUNE.slipBoost, 0.8);
      this.emit({ type: 'slip', kart: k.id });
    }
  }

  private unstick(k: Kart, input: Input) {
    const trying = input.throttle > 0.5 && k.spin <= 0 && k.sticky <= 0;
    k.stuck = trying && Math.abs(k.speed) < 3 ? k.stuck + DT : 0;
    if (k.stuck > 2.2) this.respawn(k);
  }

  /**
   * Karts may leave the road and join it again anywhere. A short cut across a
   * field is fair, and so is dropping back. Skipping a big part of the lap is
   * not, so a balloon carries the kart back to where it left.
   */
  private rejoin(k: Kart) {
    const { track } = this, L = track.length;
    if (k.spot.off > 5 && !k.away) k.away = { s: k.spot.s, dist: k.dist, driven: 0 };
    if (!k.away) return;
    k.away.driven += Math.abs(k.speed) * DT;
    if (!k.grounded) return;
    let gain = k.dist - k.away.dist, joined = k.spot.off < 0;
    if (!joined) {
      // Is this a different stretch of road from the one being followed?
      const near = track.land.roadNear(k.x, k.z);
      if (near < 0 || Math.abs(near - k.spot.hint) < 20) return;
      const p = track.main.project(k.x, k.z, near), m = track.main.at(p.s);
      if (Math.abs(p.l) > m.hw || Math.abs(m.y - k.y) > 3) return;
      const ahead = mod(p.s - k.spot.s, L), jump = ahead < L - 1900 ? ahead : ahead - L;
      gain += jump;
      if (gain - k.away.driven < MAX_CUT || this.options.roam) {
        k.dist += jump;
        k.spot = track.locate(k.x, k.z, p.i, k.y);
        joined = true;
      }
    }
    if (joined && (gain - k.away.driven < MAX_CUT || this.options.roam)) {
      k.away = null;
      k.skipped = 0;
    } else if ((k.skipped += DT) > 0.6) {
      this.emit({ type: 'skipped', kart: k.id });
      k.dist = k.away.dist;
      this.rescue(k, k.away.s);
    }
  }

  /** A balloon sets fallen karts back down on the road, past the canyon if that is where they fell. */
  private rescue(k: Kart, s = k.spot.s) {
    this.drop(k, s);
    k.y = k.py = k.y + 7;
    k.leap(0);
    k.safe = 2;
    this.emit({ type: 'rescue', kart: k.id });
  }

  respawn(k: Kart) {
    this.drop(k);
    k.safe = 1.5;
    this.emit({ type: 'respawn', kart: k.id });
  }

  private drop(k: Kart, s = k.spot.s) {
    const c = this.track.def.canyon, dist = k.dist;
    const over = c && s > c.s && s < c.land + 8 ? c.land + 8 - s : 0;
    k.put(this.track, s + over, 0);
    k.dist = dist + over;
    k.lost = false;
    k.away = null;
    k.skipped = 0;
  }

  private collide() {
    const R = TUNE.radius * 2;
    for (let i = 0; i < this.karts.length; i++) {
      for (let j = i + 1; j < this.karts.length; j++) {
        const a = this.karts[i], b = this.karts[j];
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= R || Math.abs(a.y - b.y) > 1.6) continue;
        const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
        const push = (R - d) / 2;
        a.x -= nx * push; a.z -= nz * push;
        b.x += nx * push; b.z += nz * push;
        const av = (Math.sin(a.dir) * a.speed + a.kx) * nx + (Math.cos(a.dir) * a.speed + a.kz) * nz;
        const bv = (Math.sin(b.dir) * b.speed + b.kx) * nx + (Math.cos(b.dir) * b.speed + b.kz) * nz;
        const closing = av - bv;
        if (closing <= 0.5) continue;
        const kick = clamp(closing * 0.7, 1.5, 9);
        a.kx -= nx * kick; a.kz -= nz * kick;
        b.kx += nx * kick; b.kz += nz * kick;
        if (closing > 2.5) this.emit({ type: 'bump', kart: a.id, other: b.id });
      }
    }
  }

  // ---- Items ----

  private holdItem(k: Kart, input: Input) {
    if (k.roulette > 0) {
      k.roulette -= DT;
      if (k.roulette <= 0) {
        k.item = rollItem(this.rng, k.place, this.karts.length);
        this.emit({ type: 'gotItem', kart: k.id, item: k.item });
      }
    }
    const pressed = input.item && !k.itemHeld;
    k.itemHeld = input.item;
    if (k.spin > 0 || k.roulette > 0) { k.guard = false; return; }
    if (k.guard && !input.item) {
      k.guard = false;
      if (k.item === 'jelly') this.use(k, input.flip);
    } else if (pressed && k.item === 'jelly' && !input.flip) {
      k.guard = true;
      this.emit({ type: 'guard', kart: k.id });
    } else if (pressed && k.item) this.use(k, input.flip);
  }

  private use(k: Kart, flip: boolean) {
    const item = k.item!;
    k.item = null;
    this.emit({ type: 'useItem', kart: k.id, item });
    const bx = -Math.sin(k.dir), bz = -Math.cos(k.dir);
    if (item === 'spring') {
      k.leap(14);
      k.spring = 1.1;
      k.giveBoost(1.25, 1.05);
    } else if (item === 'jelly') {
      let p = { x: k.x + bx * 3.4, y: k.y, z: k.z + bz * 3.4, s: k.spot.s - 3.4, l: k.spot.l };
      if (flip) {
        const s = mod(k.spot.s + JELLY.lob + k.speed * JELLY.fly, this.track.length);
        const hw = this.track.main.at(s).hw - 1.5;
        const l = clamp(k.spot.l, -hw, hw);
        p = { ...this.track.place(s, l), s, l };
      } else p.y = this.track.locate(p.x, p.z, k.spot.hint, k.y).y;
      this.jellies.push({ id: this.nextId++, x: p.x, y: p.y, z: p.z, s: p.s, l: p.l, owner: k.id, age: 0, fly: flip ? JELLY.fly : 0, from: [k.x, k.y + 1.6, k.z] });
      if (this.jellies.length > 20) this.jellies.shift();
    } else if (item === 'kazoo') {
      this.blasts.push({ id: this.nextId++, owner: k.id, x: k.x, y: k.y, z: k.z, age: 0, hit: new Set([k.id]) });
    } else if (item === 'bubble') {
      k.shield = 8;
    } else if (item === 'swirl') {
      const target = flip ? undefined : this.karts.filter((o) => o.place < k.place && !o.finished).sort((a, b) => b.place - a.place)[0];
      const way = flip ? -1 : 1;
      this.swirls.push({
        id: this.nextId++, x: k.x - bx * 3 * way, y: k.y, z: k.z - bz * 3 * way, px: k.x, pz: k.z, s: k.spot.s, l: k.spot.l,
        owner: k.id, target: target ? target.id : -1, age: 0, way,
      });
    } else {
      const victim = this.karts
        .filter((o) => o !== k && o.item && o.item !== 'copycat' && !o.finished)
        .sort((a, b) => Math.abs(a.dist - k.dist) - Math.abs(b.dist - k.dist))[0];
      const got = victim ? victim.item! : ITEM_IDS[Math.floor(this.rng.next() * 5)];
      if (victim) victim.item = null;
      k.item = got;
      this.emit({ type: 'steal', kart: k.id, other: victim ? victim.id : -1, item: got });
    }
  }

  /** Moving obstacles, geysers and rings. */
  private touchThings() {
    for (const t of this.things) for (const k of this.karts) {
      if (t.wait > 0) break;
      const dx = k.x - t.x, dz = k.z - t.z, reach = t.reach;
      if (dx * dx + dz * dz > reach * reach) continue;
      if (t.kind === 'hoop') {
        if (Math.abs(k.y + 0.8 - t.y) > reach || Math.abs(dx * Math.sin(t.turn) + dz * Math.cos(t.turn)) > 1.6) continue;
        if (k.boost < TUNE.padBoost - 0.35) this.emit({ type: 'pad', kart: k.id });
        k.giveBoost(TUNE.padBoost, 1);
      } else if (t.kind === 'geyser') {
        if (t.up < 0.5 || k.y - t.y > 1.5 || k.vy > 6) continue;
        k.leap(17);
        k.giveBoost(0.9, 0.9);
        this.emit({ type: 'boing', kart: k.id });
      } else if (t.hurts && Math.abs(k.y - t.y) < 2.6) {
        // Small things go flying if you are boosting. Big ones never do.
        if (k.boost > 0 && t.kind !== 'stomp' && k.spin <= 0) {
          t.knockAway();
          this.emit({ type: 'smash', kart: k.id });
        } else this.hit(k, -1, 'swirl');
      }
    }
  }

  private hit(k: Kart, by: number, item: ItemId) {
    if (k.safe > 0 || k.finished) return;
    if (k.shield > 0) {
      k.shield = 0;
      k.safe = 0.8;
      this.emit({ type: 'blocked', kart: k.id });
      return;
    }
    if (item === 'jelly') {
      k.sticky = 1.5;
      k.safe = 2.6;
    } else {
      k.spin = 1.15;
      k.safe = 3;
      k.leap(9);
      k.glide = false;
    }
    k.boost = 0;
    k.guard = false;
    k.cancelDrift();
    this.emit({ type: 'hit', kart: k.id, by, item });
  }

  private stepItems() {
    const L = this.track.length;
    for (const b of this.boxes) {
      if (b.wait > 0) { b.wait -= DT; continue; }
      for (const k of this.karts) {
        if ((k.x - b.x) ** 2 + (k.z - b.z) ** 2 < 4.6 && Math.abs(k.y - b.y) < 3.4) {
          b.wait = 2.5;
          this.emit({ type: 'box', kart: k.id });
          if (!k.item && k.roulette <= 0 && !k.finished) k.roulette = 1.3;
          break;
        }
      }
    }

    this.jellies = this.jellies.filter((j) => {
      if (j.fly > 0) { j.fly -= DT; return true; }
      j.age += DT;
      if (j.age > JELLY.life) return false;
      for (const k of this.karts) {
        if (k.id === j.owner && j.age < 1) continue;
        // Hopping or springing over the goo is the counter.
        if ((k.x - j.x) ** 2 + (k.z - j.z) ** 2 < JELLY.radius ** 2 && Math.abs(k.y - j.y) < 0.8 && k.safe <= 0) {
          this.hit(k, j.owner, 'jelly');
          return false;
        }
      }
      return true;
    });

    for (const w of this.swirls) {
      w.age += DT;
      w.px = w.x; w.pz = w.z;
      const target = this.karts[w.target];
      w.s = mod(w.s + (w.way > 0 ? SWIRL.speed * this.pace : -30) * DT, L);
      const close = target && inFront(target.spot.s, w.s, L, 40);
      const aim = w.way < 0 ? w.l : close ? target.spot.l : this.track.line[this.track.main.idx(Math.round(w.s / this.track.main.step))];
      w.l = lerp(w.l, aim, damp(close ? 3.2 : 1.5, DT));
      const p = this.track.place(w.s, w.l);
      w.x = p.x; w.z = p.z;
      w.y = this.track.isGap(w.s) ? this.track.main.at(w.s).y : p.y;
      for (const k of this.karts) {
        if (k.id === w.owner && w.age < 1.5) continue;
        if ((k.x - w.x) ** 2 + (k.z - w.z) ** 2 < SWIRL.radius ** 2 && Math.abs(k.y - w.y) < 3.2) {
          if (k.guard && w.way > 0) {
            // Goo held behind the kart soaks it up.
            k.guard = false;
            k.item = null;
            this.emit({ type: 'blocked', kart: k.id });
          } else this.hit(k, w.owner, 'swirl');
          w.age = 99;
          break;
        }
      }
      const goo = this.jellies.findIndex((j) => j.fly <= 0 && (j.x - w.x) ** 2 + (j.z - w.z) ** 2 < 9 && j.owner !== w.owner);
      if (goo >= 0) {
        this.jellies.splice(goo, 1);
        w.age = 99;
      }
    }
    this.swirls = this.swirls.filter((w) => w.age < SWIRL.life);

    for (const b of this.blasts) {
      b.age += DT;
      const o = this.karts[b.owner];
      b.x = o.x; b.y = o.y; b.z = o.z;
      const r = BLAST.radius * clamp(b.age / BLAST.time, 0, 1);
      for (const k of this.karts) {
        if (b.hit.has(k.id) || Math.hypot(k.x - b.x, k.z - b.z) > r) continue;
        b.hit.add(k.id);
        if (Math.abs(k.y - b.y) < 2.6) this.hit(k, b.owner, 'kazoo');
      }
      this.jellies = this.jellies.filter((j) => Math.hypot(j.x - b.x, j.z - b.z) > r || Math.abs(j.y - b.y) > 5);
      this.swirls = this.swirls.filter((w) => w.owner === b.owner || Math.hypot(w.x - b.x, w.z - b.z) > r);
    }
    this.blasts = this.blasts.filter((b) => b.age < BLAST.time);
  }

  // ---- Laps and places ----

  private progress() {
    if (this.options.roam) return;
    for (const k of this.karts) {
      const lap = Math.floor(k.dist / this.track.length) + 1;
      if (lap > k.lap) {
        k.lap = lap;
        if (lap > this.laps && !k.finished) {
          k.finished = this.time;
          k.place = ++this.finishers;
          this.emit({ type: 'finish', kart: k.id, place: k.place });
        } else if (lap > 1 && !k.finished) {
          this.emit({ type: 'lap', kart: k.id, lap });
        }
      }
    }
    this.rank();
  }

  private rank() {
    const order = [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finished - b.finished;
      if (a.finished || b.finished) return a.finished ? -1 : 1;
      return b.dist - a.dist;
    });
    order.forEach((k, i) => {
      if (k.place > i + 1 && this.time > 2 && !k.finished) this.emit({ type: 'overtake', kart: k.id, place: i + 1 });
      k.place = i + 1;
    });
  }

  get standings() {
    return [...this.karts].sort((a, b) => a.place - b.place);
  }
}
