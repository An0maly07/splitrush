// Records whole races with the browser rules, for SimCheck to replay in C#. Also writes the track data as C#.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';
import { useExactMaths } from './exact.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../..');
const out = process.argv[2] ?? '/tmp/trace.bin';
useExactMaths();

const entry = join(root, 'src/sim/race.ts');
const bundle = await rolldown({
  input: 'sim', transform: { target: 'es2015' },
  plugins: [{
    name: 'sim', resolveId: (id) => (id === 'sim' ? id : null),
    load: (id) => (id === 'sim' ? `export * from ${JSON.stringify(entry)}; export * from ${JSON.stringify(join(root, 'src/sim/track.ts'))}; export * from ${JSON.stringify(join(root, 'src/sim/bots.ts'))}; export * from ${JSON.stringify(join(root, 'src/sim/math.ts'))};` : null),
  }],
});
const built = out + '.mjs';
await bundle.write({ file: built, format: 'esm' });
const { SPRING_HOLLOW: def, Track, Race, Bot, Rng, DT } = await import(pathToFileURL(built).href);

// ---- Track data ----

const list = (type, rows, f) => `new[]\n        {\n${rows.map((r) => `            new ${type}(${f(r).join(', ')}),`).join('\n')}\n        }`;
const all = (o) => Object.values(o), land = def.land;
const pairs = (rows) => `new[] { ${rows.map(([x, z]) => `new Spot2(${x}, ${z})`).join(', ')} }`;
writeFileSync(join(root, 'unity/Assets/Scripts/Sim/SpringHollow.cs'), `// Written by tools/sim-check/trace.mjs from src/sim/track.ts.
namespace SplitRush.Sim
{
    /// <summary>Spring Hollow: a sunny island of bouncy mushrooms, wide open from coast to coast.</summary>
    public static class SpringHollow
    {
        public static readonly TrackDef Def = new TrackDef
        {
            Id = "${def.id}", Name = "${def.name}", Laps = ${def.laps}, HalfWidth = ${def.halfWidth},
            Points = ${list('Point3', def.points, (p) => p)},
            Ramps = ${list('Ramp', def.ramps, (r) => [r.s, r.len, r.h])},
            Ripples = ${list('Ripple', def.ripples, (r) => [r.from, r.to, r.height, r.wave])},
            Canyon = new Canyon(${[def.canyon.s, def.canyon.len, def.canyon.h, def.canyon.land].join(', ')}),
            Bridges = ${list('Span', def.bridges, all)},
            Tunnel = new Span(${all(def.tunnel).join(', ')}),
            Hedges = ${list('Span', def.hedges, all)},
            Boings = ${list('Mark', def.boings, (b) => [b.s, b.l])},
            Pads = ${list('Mark', def.pads, (b) => [b.s, b.l])},
            BoxRows = new double[] { ${def.boxRows.join(', ')} },
            Coins = ${list('CoinRow', def.coins, (c) => [c.s, c.l, c.m, c.n])},
            Land = new LandDef
            {
                Coast = ${land.coast},
                Peaks = ${list('Peak', land.peaks, (p) => [p.x, p.z, p.r, p.h])},
                Lakes = ${list('Lake', land.lakes, (l) => [l.x, l.z, l.rx, l.rz, l.level])},
                Trails = new[]
                {
${land.trails.map((t) => `                    ${pairs(t)},`).join('\n')}
                },
                Villages = ${list('Village', land.villages, (v) => [v.x, v.z, v.n, v.r])},
                Mills = ${pairs(land.mills)},
                Beacon = new Spot2(${land.beacon.join(', ')}),
                Kickers = ${list('Kicker', land.kickers, (k) => [k.x, k.z, k.yaw, k.len, k.hw, k.h])},
                Boings = ${pairs(land.boings)},
                Coins = ${list('CoinLine', land.coins, (c) => [c.x, c.z, c.yaw, c.n])},
            },
        };
    }
}
`);

// ---- Races ----

const nums = [];
const put = (...v) => { for (const x of v) nums.push(+x); };
const track = new Track(def), L = track.land;
put(track.length, track.main.samples.length, L.nx, L.nz, L.x0, L.z0, L.solids.length, track.boings.length);
for (const s of track.main.samples) put(s.x, s.y, s.z, s.tx, s.tz, s.rx, s.rz, s.k, s.hw, s.gl, s.gr);
put(...track.line);
for (const g of [L.h, L.rim, L.gap, L.nearest, L.trail]) for (const v of g) nums.push(v);
const KINDS = ['spiral', 'teal', 'pink', 'gold', 'cap', 'rock', 'house', 'hay', 'mill', 'beacon'];
for (const s of L.solids) put(KINDS.indexOf(s.kind), s.x, s.y, s.z, s.r, s.size, s.turn, s.tint);
for (const b of track.boings) put(b.x, b.y, b.z);

const TYPES = ['boing', 'launch', 'coin', 'guard', 'rescue', 'skipped', 'splash', 'hop', 'land', 'trick', 'pad', 'slip', 'wall', 'respawn', 'startBoost', 'startStall',
  'driftTier', 'driftBoost', 'bump', 'hit', 'blocked', 'box', 'gotItem', 'useItem', 'steal', 'lap', 'finish', 'count', 'overtake'];
const ITEMS = ['spring', 'jelly', 'kazoo', 'bubble', 'swirl', 'copycat'];
const LEVELS = ['easy', 'normal', 'hard'];
const RACES = [
  { seed: 7, bots: 8, difficulty: 'easy', players: 0, seconds: 260, wild: 0 }, { seed: 11, bots: 7, difficulty: 'normal', players: 1, seconds: 250, wild: 0.05 },
  { seed: 23, bots: 7, difficulty: 'hard', players: 1, seconds: 250, wild: 0.3 }, { seed: 5, bots: 3, difficulty: 'normal', players: 1, roam: true, seconds: 300, wild: 1 }, { seed: 41, bots: 2, difficulty: 'hard', players: 1, seconds: 400, wild: 0.9 },
  { seed: 31, bots: 0, difficulty: 'easy', players: 1, roam: true, seconds: 300, wild: 0.8 },
];
const seen = {};
put(RACES.length);
for (const o of RACES) {
  const race = new Race(track, { seed: o.seed, bots: o.bots, difficulty: o.difficulty, players: o.players, roam: !!o.roam }), ticks = Math.round(o.seconds / DT);
  put(o.seed, o.bots, LEVELS.indexOf(o.difficulty), o.players, o.roam ? 1 : 0, ticks);
  // The person drives like a bot, with spells of steering, braking and hopping at random.
  const rng = new Rng(o.seed * 101), hand = new Bot(new Rng(o.seed * 7), 'hard', 0);
  let spell = 0, wild = false, r = {};
  for (let t = 0; t < ticks; t++) {
    let input = { steer: 0, throttle: 0, brake: 0, drift: false, item: false, flip: false, look: false };
    if (o.players) {
      if (--spell <= 0) {
        spell = Math.floor(rng.range(20, 160));
        wild = rng.next() < o.wild;
        r = { steer: rng.range(-1, 1) * (rng.next() < 0.5 ? 0.25 : 1), throttle: rng.next() < 0.93 ? 1 : 0, brake: rng.next() < 0.07 ? 1 : 0, drift: rng.next() < 0.35, item: rng.next() < 0.5, flip: rng.next() < 0.3, look: false };
      }
      if (race.time > 0) input = wild ? r : hand.drive(DT, race.karts[0], race);
      else input.throttle = race.time > (o.seed === 41 ? -3 : -0.6) ? 1 : 0;
    }
    if (o.players) race.karts[0].topScale = 1;
    put(input.steer, input.throttle, input.brake, (input.drift ? 1 : 0) + (input.item ? 2 : 0) + (input.flip ? 4 : 0));
    race.step(new Map([[0, input]]));
    const events = race.events.splice(0);
    put(events.length);
    for (const e of events) {
      seen[e.type] = (seen[e.type] ?? 0) + 1;
      put(TYPES.indexOf(e.type), e.kart ?? -1, e.tier ?? e.lap ?? e.place ?? e.n ?? 0, e.other ?? e.by ?? -1, e.power ?? 0, e.item ? ITEMS.indexOf(e.item) : -1);
    }
    for (const k of race.karts) {
      put(k.x, k.y, k.z, k.dir, k.yaw, k.speed, k.vy, k.kx, k.kz, k.slide, k.steer, k.drift, k.charge, k.boost, k.spin, k.sticky, k.dist, k.place, k.lap, k.finished, k.coins, k.item ? ITEMS.indexOf(k.item) : -1, k.spot.s, k.spot.l, k.spot.y);
    }
    put(race.jellies.length, race.swirls.length, race.blasts.length);
    for (const j of race.jellies) put(j.x, j.y, j.z, j.fly);
    for (const w of race.swirls) put(w.x, w.y, w.z, w.l);
  }
}
writeFileSync(out, Buffer.from(new Float64Array(nums).buffer));
console.log(`${nums.length} numbers from ${RACES.length} races. Events seen:`, JSON.stringify(seen), 'Never seen:', TYPES.filter((t) => !seen[t]).join(' ') || 'none');
