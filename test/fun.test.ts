import { describe, expect, it } from 'vitest';
import { NO_INPUT } from '../src/sim/kart';
import { MAPS } from '../src/sim/maps';
import { DT, Race } from '../src/sim/race';
import { Track } from '../src/sim/track';

const tracks = MAPS.slice(1).map((m) => new Track(m));
const begin = (track: Track, bots = 0) => {
  const race = new Race(track, { seed: 2, bots, power: 150 });
  while (race.time < 0) race.step(new Map());
  race.events.splice(0);
  return race;
};
const types = (race: Race) => race.events.splice(0).filter((e) => 'kart' in e && e.kart === 0).map((e) => e.type);
/** Holds the kart on top of something until it reacts. */
const meet = (race: Race, i: number, boost: number, until: string) => {
  const k = race.karts[0], t = race.things[i];
  for (let n = 0; n < 12 / DT; n++) {
    k.put(race.track, t.s, t.l);
    if (t.kind === 'hoop') k.y = t.y;
    k.boost = boost;
    race.step(new Map([[0, NO_INPUT]]));
    if (types(race).includes(until as never)) return true;
  }
  return false;
};

describe('things on the road', () => {
  it('knock you over, or fly away if you are boosting', () => {
    for (const track of tracks) {
      const race = begin(track), i = race.things.findIndex((t) => t.kind === 'cross' || t.kind === 'roll');
      expect(meet(race, i, 0, 'hit')).toBe(true);
      race.karts[0].safe = 0;
      race.karts[0].spin = 0;
      expect(meet(race, i, 1, 'smash')).toBe(true);
      expect(race.things[i].hurts).toBe(false);
    }
  });

  it('stompers never give way, geysers throw you up, and rings push you on', () => {
    for (const track of tracks) {
      const race = begin(track);
      const stomp = race.things.findIndex((t) => t.kind === 'stomp'), geyser = race.things.findIndex((t) => t.kind === 'geyser'), hoop = race.things.findIndex((t) => t.kind === 'hoop' && t.s >= 0);
      if (stomp >= 0) expect(meet(race, stomp, 1, 'hit')).toBe(true);
      race.karts[0].safe = 0;
      if (geyser >= 0) { expect(meet(race, geyser, 0, 'boing')).toBe(true); expect(race.karts[0].vy).toBeGreaterThan(10); }
      expect(meet(race, hoop, 0, 'pad')).toBe(true);
    }
  });

  it('are in the same place for everyone', () => {
    const [a, b] = [begin(tracks[0]), begin(tracks[0])];
    for (let i = 0; i < 500; i++) { a.step(new Map()); b.step(new Map()); }
    expect(a.things.map((t) => [t.x, t.y, t.z])).toEqual(b.things.map((t) => [t.x, t.y, t.z]));
  });

  it('have second routes that some bots take', () => {
    for (const track of tracks) {
      const race = begin(track, 7), took = new Set<number>();
      while (race.time < 110) {
        race.step(new Map());
        for (const k of race.karts) if (k.spot.surface === 'lane' && k.spot.off > 15) took.add(k.id);
      }
      if (process.env.SHOW) console.log(track.def.id, [...took].join());
      expect(took.size).toBeGreaterThan(1);
      expect(took.size).toBeLessThan(8);
    }
  });
});
