import { describe, expect, it } from 'vitest';
import { Kart, NO_INPUT, PACE, POWERS, type Input } from '../src/sim/kart';
import { DT, Race } from '../src/sim/race';
import { SPRING_HOLLOW, Track } from '../src/sim/track';
import { Rng } from '../src/sim/math';
import { rollItem } from '../src/sim/items';

const track = new Track(SPRING_HOLLOW);

function run(race: Race, seconds: number, inputs = new Map<number, Input>()) {
  const log = [];
  for (let i = 0; i < seconds / DT; i++) {
    race.step(inputs);
    log.push(...race.events.splice(0));
  }
  return log;
}

describe('track', () => {
  it('stays inside safe bends and gentle hills', () => {
    for (const s of track.main.samples) expect(Math.abs(s.k)).toBeLessThan(1 / 15);
    expect(track.length).toBeGreaterThan(1000);
  });

  it('has solid ground, and nothing solid on the road', () => {
    for (let s = 0; s < track.length; s += 4) {
      const p = track.main.at(s);
      for (const l of [-p.hw, 0, p.hw]) {
        const x = p.x + p.rx * l, z = p.z + p.rz * l;
        if (!track.isGap(s) && !track.onBridge(s)) expect(track.land.read(track.land.h, x, z)).toBeLessThan(p.y + 0.3);
        expect(track.land.touching(x, z, p.y, 1.2)).toBe(null);
      }
    }
  });

  it('runs smoothly from the road out into the fields', () => {
    for (let s = 0; s < track.length; s += 40) {
      const byBridge = track.def.bridges.some((b) => s > b.from - 60 && s < b.to + 60) || (s > 3900 && s < 4060);
      if (byBridge || track.walled(s) || track.isGap(s)) continue;
      const p = track.main.at(s), hint = Math.round(s / track.main.step);
      let last = p.y;
      for (let l = p.hw; l < p.hw + 14; l += 0.5) {
        const y = track.locate(p.x + p.rx * l, p.z + p.rz * l, hint).y;
        if (l > p.hw) expect(Math.abs(y - last)).toBeLessThan(0.8);
        last = y;
      }
    }
  });
});

describe('race', () => {
  it.each(POWERS)('bots finish the race at %i horsepower', (power) => {
    const race = new Race(track, { seed: 7, bots: 8, power, players: 0 });
    const log = run(race, 315);
    const times = race.karts.map((k) => k.finished);
    const count = (t: string) => log.filter((e) => e.type === t).length;
    // Two laps, a little over ten kilometres. The clock follows the horsepower.
    expect(times.every((t) => t * PACE[power] > 140 && t * PACE[power] < 210)).toBe(true);
    expect(count('respawn')).toBeLessThan(4);
  });

  it('gives the same result from the same seed', () => {
    const a = new Race(track, { seed: 3, bots: 7, power: 150 });
    const b = new Race(track, { seed: 3, bots: 7, power: 150 });
    run(a, 30);
    run(b, 30);
    expect(a.karts.map((k) => [k.x, k.z])).toEqual(b.karts.map((k) => [k.x, k.z]));
  });

  it('rewards a well-timed start and punishes flooding', () => {
    const start = (from: number) => {
      const race = new Race(track, { seed: 1, bots: 0, power: 50 });
      const gas = new Map([[0, { ...NO_INPUT, throttle: 1 }]]);
      const log = [];
      while (race.time < 2) {
        race.step(race.time > from ? gas : new Map());
        log.push(...race.events.splice(0).map((e) => e.type));
      }
      return { d: race.karts[0].dist, log };
    };
    const good = start(-0.6), late = start(0), flood = start(-3.5);
    expect(good.log).toContain('startBoost');
    expect(good.d).toBeGreaterThan(late.d);
    expect(flood.d).toBeLessThan(late.d);
  });
});

describe('open country', () => {
  const L = track.length;
  /** Drives straight for a point, whatever is in the way. */
  const head = (race: Race, x: number, z: number, seconds: number, stop = 6) => {
    const k = race.karts[0], log = [];
    for (let t = 0; t < seconds && Math.hypot(k.x - x, k.z - z) > stop; t += DT) {
      const want = Math.atan2(x - k.x, z - k.z) - k.dir, err = Math.atan2(Math.sin(want), Math.cos(want));
      race.step(new Map([[0, { ...NO_INPUT, throttle: 1, steer: Math.max(-1, Math.min(1, -err * 3)) }]]));
      log.push(...race.events.splice(0).map((e) => e.type));
    }
    return log;
  };
  const begin = (s: number, roam = false) => {
    const race = new Race(track, { seed: 1, bots: 0, power: 50, roam });
    while (race.time < 0) race.step(new Map());
    const k = race.karts[0];
    k.put(track, s, 0);
    k.dist = s;
    return race;
  };

  it('lets you cross the fields but not skip half a lap', () => {
    // Across to the far side of the loop, and straight through the middle of the round one.
    for (const [from, to] of [[2486, 4126], [3176, 3766]]) {
      const race = begin(from), k = race.karts[0], goal = track.main.at(to);
      let log: string[] = [];
      for (let t = 0; t < 60 && !log.includes('rescue'); t++) log.push(...head(race, goal.x + goal.tx * 9, goal.z + goal.tz * 9, 1, 0));
      expect(log).toContain('skipped');
      expect(Math.abs(k.dist - from)).toBeLessThan(80);
      expect(k.spot.off).toBeLessThan(0);
    }
  });

  it('counts a small cut past the hairpin', () => {
    const race = begin(L - 367);
    const log = [...head(race, 60, -104, 20), ...head(race, 0, -70, 20)];
    expect(log).not.toContain('skipped');
    expect(race.karts[0].dist).toBeGreaterThan(L - 117);
    expect(race.karts[0].dist).toBeLessThan(L - 17);
  });

  it('floats on lakes and lifts you back from the clouds', () => {
    const race = begin(666);
    const k = race.karts[0], lake = track.def.land.lakes[0];
    head(race, lake.x, lake.z, 20);
    expect(k.spot.surface).toBe('water');
    let log: string[] = [];
    for (let t = 0; t < 60 && !log.includes('rescue'); t++) log = head(race, lake.x, 1400, 1);
    expect(log).toContain('rescue');
    expect(k.spot.off).toBeLessThan(45);
  });

  it('roams without laps', () => {
    const race = begin(300, true);
    const far = track.main.at(4350);
    expect(head(race, far.x, far.z, 60)).not.toContain('skipped');
    expect(race.karts[0].finished).toBe(0);
  });
});

describe('driving', () => {
  it('pays out bigger boosts for longer drifts', () => {
    const boostAfter = (hold: number) => {
      const k = new Kart(0, false);
      const flat = { ...track, locate: (x: number, z: number) => ({ s: 0, l: 0, y: 0, surface: 'road', off: -5, deck: 0, out: 0, nx: 0, nz: 0, tx: 0, tz: 1, hint: 0, x, z }), padAt: () => false, boingAt: () => false, land: { touching: () => null }, def: { canyon: { s: 1e6, len: 1 } }, length: 1000 } as unknown as Track;
      k.spot = flat.locate(0, 0);
      const go = { ...NO_INPUT, throttle: 1 };
      for (let t = 0; t < 4; t += DT) k.step(DT, go, flat, () => {});
      for (let t = 0; t < hold; t += DT) k.step(DT, { ...go, steer: 1, drift: true }, flat, () => {});
      const tier = k.tier;
      k.step(DT, go, flat, () => {});
      return { tier, boost: k.boost };
    };
    const [a, b, c, d] = [0.5, 1, 2, 3].map(boostAfter);
    expect([a.tier, b.tier, c.tier, d.tier]).toEqual([0, 1, 2, 3]);
    expect(a.boost).toBe(0);
    expect(c.boost).toBeGreaterThan(b.boost);
    expect(d.boost).toBeGreaterThan(c.boost);
  });
});

describe('items', () => {
  it('never hands the leader a Swirlwind and helps the back', () => {
    const rng = new Rng(5);
    const count = (place: number) => {
      const c: Record<string, number> = {};
      for (let i = 0; i < 3000; i++) { const r = rollItem(rng, place, 8); c[r] = (c[r] ?? 0) + 1; }
      return c;
    };
    const first = count(1), last = count(8);
    expect(first.swirl ?? 0).toBe(0);
    expect(last.swirl).toBeGreaterThan(600);
    expect(last.spring).toBeGreaterThan(first.spring);
  });

  it('lets a shield block a hit, and a hop clear the goo', () => {
    const race = new Race(track, { seed: 1, bots: 1, power: 50 });
    run(race, 4);
    const me = race.karts[0];
    const goo = () => race.jellies.push({ id: 99, x: me.x, y: me.y, z: me.z, s: me.spot.s, l: me.spot.l, owner: 1, age: 2, fly: 0, from: [0, 0, 0] as [number, number, number] });
    me.shield = 5;
    goo();
    expect(run(race, DT).some((e) => e.type === 'blocked')).toBe(true);
    me.safe = 0;
    goo();
    me.y += 2; me.grounded = false;
    expect(run(race, DT * 2).some((e) => e.type === 'hit')).toBe(false);
    me.y -= 2; me.vy = 0;
    expect(run(race, 1).some((e) => e.type === 'hit')).toBe(true);
  });
});
