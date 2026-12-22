import { describe, expect, it } from 'vitest';
import { Kart, NO_INPUT, type Input } from '../src/sim/kart';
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

  it('keeps progress continuous along the shortcut', () => {
    let last = -1;
    let hint = -1;
    for (let s = 10; s < track.cut.length - 10; s += 0.5) {
      const p = track.cut.at(s);
      const spot = track.locate(p.x, p.z, hint);
      hint = spot.hint;
      expect(spot.out).toBe(0);
      if (last >= 0) expect(Math.abs(spot.s - last)).toBeLessThan(6);
      last = spot.s;
    }
    expect(last).toBeGreaterThan(SPRING_HOLLOW.shortcut.to - 30);
  });
});

describe('race', () => {
  it.each(['easy', 'normal', 'hard'] as const)('bots finish three laps on %s', (difficulty) => {
    const race = new Race(track, { seed: 7, bots: 8, difficulty, players: 0 });
    const log = run(race, 290);
    const times = race.karts.map((k) => k.finished);
    const count = (t: string) => log.filter((e) => e.type === t).length;
    expect(times.every((t) => t > 120 && t < 260)).toBe(true);
    expect(count('respawn')).toBeLessThan(4);
  });

  it('gives the same result from the same seed', () => {
    const a = new Race(track, { seed: 3, bots: 7, difficulty: 'normal' });
    const b = new Race(track, { seed: 3, bots: 7, difficulty: 'normal' });
    run(a, 30);
    run(b, 30);
    expect(a.karts.map((k) => [k.x, k.z])).toEqual(b.karts.map((k) => [k.x, k.z]));
  });

  it('rewards a well-timed start and punishes flooding', () => {
    const start = (from: number) => {
      const race = new Race(track, { seed: 1, bots: 0, difficulty: 'easy' });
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

describe('driving', () => {
  it('pays out bigger boosts for longer drifts', () => {
    const boostAfter = (hold: number) => {
      const k = new Kart(0, false);
      const flat = { ...track, locate: (x: number, z: number) => ({ s: 0, l: 0, y: 0, surface: 'road', deck: 0, out: 0, nx: 0, nz: 0, tx: 0, tz: 1, hint: 0, x, z }), padAt: () => false, boingAt: () => false, def: { canyon: { s: 1e6, len: 1 } }, length: 1000 } as unknown as Track;
      k.spot = flat.locate(0, 0);
      const go = { ...NO_INPUT, throttle: 1 };
      for (let t = 0; t < 4; t += DT) k.step(DT, go, flat, () => {});
      for (let t = 0; t < hold; t += DT) k.step(DT, { ...go, steer: 1, drift: true }, flat, () => {});
      const tier = k.tier;
      k.step(DT, go, flat, () => {});
      return { tier, boost: k.boost };
    };
    const [a, b, c, d] = [0.4, 1.1, 1.9, 3].map(boostAfter);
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
    const race = new Race(track, { seed: 1, bots: 1, difficulty: 'easy' });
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
