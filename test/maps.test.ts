import { describe, expect, it } from 'vitest';
import { NO_INPUT, PACE, POWERS } from '../src/sim/kart';
import { SPRING_HOLLOW, Track } from '../src/sim/track';
import { MAPS } from '../src/sim/maps';
import { angDiff } from '../src/sim/math';
import { DT, Race } from '../src/sim/race';

describe.each(MAPS.filter((m) => m !== SPRING_HOLLOW).map((m) => [m.name, m] as const))('%s', (_, def) => {
  const track = new Track(def);

  it('has safe bends, gentle hills and room between stretches of road', () => {
    const S = track.main.samples, n = S.length, step = track.main.step;
    S.forEach((s, i) => {
      expect(Math.abs(s.k)).toBeLessThan(1 / 35);
      expect(Math.abs(S[(i + 1) % n].y - s.y) / step).toBeLessThan(0.15);
      for (let j = i + Math.round(150 / step); j < n - Math.round(150 / step); j += 3) {
        if (n - (j - i) < 150 / step) break;
        const apart = Math.hypot(S[j].x - s.x, S[j].z - s.z);
        // Roads only cross where one is well above the other, on a bridge.
        if (apart < 40) {
          expect(Math.abs(S[j].y - s.y)).toBeGreaterThan(10);
          expect(track.onBridge((s.y > S[j].y ? i : j) * step)).toBe(true);
        }
      }
    });
  });

  it('has solid ground, and nothing solid on the road', () => {
    for (let s = 0; s < track.length; s += 4) {
      const p = track.main.at(s);
      for (const l of [-p.hw, 0, p.hw]) {
        const x = p.x + p.rx * l, z = p.z + p.rz * l;
        if (!track.isGap(s) && !track.onBridge(s)) expect(track.land.read(track.land.h, x, z), `at ${s}`).toBeLessThan(p.y + 0.3);
        expect(track.land.touching(x, z, p.y, 1.2), `at ${s}`).toBe(null);
      }
    }
  });

  it('has a short cut that counts', () => {
    const cut = def.land.lanes![0], [ax, az] = cut[0], [bx, bz] = cut[cut.length - 1];
    const from = track.main.project(ax, az).s, to = track.main.project(bx, bz).s;
    const race = new Race(track, { seed: 1, bots: 0, power: 150 }), k = race.karts[0], log: string[] = [];
    while (race.time < 0) race.step(new Map());
    k.put(track, from - 20, 0);
    k.dist = from - 20;
    k.speed = 40;
    for (const [x, z] of [...cut.slice(1), track.main.at(to + 40)].map((p) => (Array.isArray(p) ? p : [p.x, p.z]))) {
      for (let t = 0; t < 8 && Math.hypot(k.x - x, k.z - z) > 9; t += DT) {
        const err = angDiff(Math.atan2(x - k.x, z - k.z), k.dir);
        race.step(new Map([[0, { ...NO_INPUT, throttle: Math.abs(err) > 1 ? 0.4 : 1, steer: Math.max(-1, Math.min(1, -err * 3)) }]]));
        log.push(...race.events.splice(0).map((e) => e.type));
      }
    }
    expect(log).not.toContain('skipped');
    expect(log).not.toContain('rescue');
    expect(Math.abs(k.dist - to - 35)).toBeLessThan(40);
  });

  it('keeps lakes on dry land', () => {
    for (const l of def.land.lakes) for (let a = 0; a < 6.28; a += 0.4) {
      expect(track.land.read(track.land.h, l.x + Math.cos(a) * l.rx * 1.2, l.z + Math.sin(a) * l.rz * 1.2)).toBeGreaterThan(l.level - 1);
    }
  });

  it('gives the bots a race of about two minutes at every horsepower', () => {
    for (const power of POWERS) {
      const race = new Race(track, { seed: 7, bots: 8, power, players: 0 });
      let lost = 0;
      const seen: Record<string, number> = {};
      const where: string[] = [];
      while (race.time < 260 && race.karts.some((k) => !k.finished)) {
        race.step(new Map());
        for (const e of race.events.splice(0)) { seen[e.type] = (seen[e.type] ?? 0) + 1; if (e.type === 'respawn' || e.type === 'rescue') { lost++; where.push(race.karts[e.kart].spot.s.toFixed(0)); } }
      }
      const times = race.karts.map((k) => k.finished);
      if (process.env.SHOW) console.log(def.id, track.length.toFixed(0), power, Math.min(...times).toFixed(1), Math.max(...times).toFixed(1), 'lost', where.join(' '), 'hits', seen.hit, 'smash', seen.smash, 'boing', seen.boing, 'skip', seen.skipped);
      expect(times.every((t) => t > 0)).toBe(true);
      expect(lost).toBeLessThan(4);
      if (power === 150) {
        expect(Math.min(...times)).toBeGreaterThan(95);
        expect(Math.max(...times)).toBeLessThan(145);
      } else expect(Math.min(...times) * PACE[power]).toBeGreaterThan(80);
    }
  });
});
