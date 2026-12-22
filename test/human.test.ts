import { expect, it } from 'vitest';
import type { Input, Power } from '../src/sim/kart';
import { Bot } from '../src/sim/bots';
import { Rng, angDiff, lerp, mod } from '../src/sim/math';
import { DT, Race } from '../src/sim/race';
import { SPRING_HOLLOW, Track } from '../src/sim/track';

const track = new Track(SPRING_HOLLOW);

/** A stand-in for someone on a keyboard: only full left, full right or nothing, seen a moment late. */
function drive(power: Power, drifts: boolean, seed: number) {
  const race = new Race(track, { seed, bots: 7, power });
  const me = race.karts[0];
  const where: string[] = [];
  let steer = 0, hold = 0, walls = 0;
  const seen: number[] = [];
  while (!me.finished && race.time < 330) {
    const p = track.place(me.spot.s + 9 + me.speed * 0.45, track.line[track.main.idx(Math.round((me.spot.s + 14) / track.main.step))] * 0.6);
    seen.push(-angDiff(Math.atan2(p.x - me.x, p.z - me.z), me.dir));
    // Sees the road a sixth of a second late, but can tell which way things are drifting.
    const then = seen[Math.max(0, seen.length - 10)];
    const err = then + angDiff(then, seen[Math.max(0, seen.length - 16)]) * 2;
    let want = Math.abs(err) > 0.07 ? Math.sign(err) : 0;
    let bend = 0;
    for (let d = 6; d < 40; d += 4) bend += track.main.at(mod(me.spot.s + d, track.length)).k / 9;
    if (drifts && hold <= 0 && Math.abs(bend) > 1 / 110 && Math.sign(bend) === Math.sign(err) && Math.abs(err) > 0.12) hold = 1;
    if (hold > 0 && (Math.abs(bend) < 1 / 200 || (me.drift !== 0 && (err * me.drift < -0.22 || me.tier === 3)))) hold = 0;
    if (Math.abs(then) > 1.6) { hold = 0; want = 1; }
    if (hold > 0 && me.drift === 0) want = Math.sign(bend);
    steer = lerp(steer, want, 1 - Math.exp(-(want === 0 ? 20 : 11) * DT));
    const input: Input = { steer, throttle: race.time > -0.5 ? 1 : 0, brake: 0, drift: hold > 0, item: !!me.item && Math.floor(race.time) % 3 === 0, flip: false, look: false };
    race.step(new Map([[0, input]]));
    for (const e of race.events.splice(0)) {
      if (e.type === 'wall' && e.kart === 0) { walls++; where.push(me.spot.s.toFixed(0)); }
    }
  }
  // SHOW=1 npx vitest run test/human.test.ts --silent=false
  if (process.env.SHOW) console.log(power, drifts, seed, me.finished.toFixed(1), '#' + me.place, 'walls', walls, where.join(' '));
  return { time: me.finished, place: me.place, walls };
}

const SEEDS = [1, 2, 3, 4, 5, 6];
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

it('is kind to beginners who never drift', () => {
  const easy = SEEDS.map((s) => drive(50, false, s)), normal = SEEDS.map((s) => drive(150, false, s));
  expect(mean(easy.map((r) => r.place))).toBeLessThan(3);
  expect(mean(normal.map((r) => r.place))).toBeGreaterThan(2);
  expect(mean(normal.map((r) => r.walls))).toBeLessThan(2);
});

it('stays drivable at 200 horsepower', () => {
  const fast = SEEDS.slice(0, 3).map((s) => drive(200, true, s));
  expect(Math.max(...fast.map((r) => r.time))).toBeLessThan(140);
  expect(mean(fast.map((r) => r.walls))).toBeLessThan(5);
});

/** The same steady driver alone on the track, with and without drifting. */
function solo(drifts: boolean) {
  const race = new Race(track, { seed: 4, bots: 0, power: 150 });
  const bot = new Bot(new Rng(9), 150, 0);
  Object.assign(bot, { driftSkill: drifts ? 1 : 0.51 });
  const me = race.karts[0];
  let boosts = 0;
  while (!me.finished && race.time < 330) {
    const input = bot.drive(DT, me, race);
    if (!drifts && me.grounded) input.drift = false;
    race.step(new Map([[0, input]]));
    me.item = null;
    boosts += race.events.splice(0).filter((e) => e.type === 'driftBoost').length;
  }
  return { time: me.finished, boosts };
}

it('pays off for a clean drifting run', () => {
  const plain = solo(false), drifting = solo(true);
  if (process.env.SHOW) console.log(plain, drifting);
  expect(plain.boosts).toBe(0);
  expect(drifting.time).toBeLessThan(plain.time - 2);
});
