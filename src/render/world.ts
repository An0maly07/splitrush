import * as THREE from 'three';
import { CLOUD_SEA, VERGE, type Solid, type SolidKind } from '../sim/land';
import { Rng, clamp, mod, smooth } from '../sim/math';
import { BOING_RADIUS, PAD_HALF, PAD_LEN, type Track } from '../sim/track';
import { Meadow } from './meadow';
import * as shape from './props';
import { C, Sculpt, canvasTexture, ground, landMaterial, maps, toon, uniforms, waterMaterial, wobbly } from './toon';

export interface World {
  group: THREE.Group;
  /** Squash the trampoline nearest to a point. */
  boing(x: number, z: number): void;
  /** `detail` scales how far away small props are drawn. */
  update(time: number, dt: number, eye: THREE.Vector3, detail: number): void;
}

const CENTRE = { x: 540, z: 170 };
/** Trees further than this are drawn from simpler shapes. */
const NEAR = 125;
type V3 = [number, number, number];

export function buildWorld(track: Track): World {
  const group = new THREE.Group();
  const rng = new Rng(20);
  const turf = landMaterial();
  const pads = roadMeshes(track, group, turf);
  terrain(track, group, turf);
  bridges(track, group);
  tunnel(track, group);
  water(track, group);
  const mills = plants(track, group);
  roadside(track, group, rng);
  const meadow = new Meadow(track, group);
  const boings = trampolines(track, group);
  const balloons = arch(track, group);
  sky(group, rng, track);
  const culled = group.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && !!o.userData.reach);
  const lift = balloons.map((b) => b.position.y);
  return {
    group,
    boing(x, z) {
      const near = [...boings].sort((a, b) => Math.hypot(a.mesh.position.x - x, a.mesh.position.z - z) - Math.hypot(b.mesh.position.x - x, b.mesh.position.z - z))[0];
      if (near) near.v = -7;
    },
    update(time, dt, eye, detail) {
      uniforms.uEye.value.copy(eye);
      uniforms.uDetail.value = detail;
      pads.offset.y = -time * 1.6;
      balloons.forEach((b, i) => { b.position.y = lift[i] + Math.sin(time * 1.7 + i) * 0.12; b.rotation.z = Math.sin(time * 1.2 + i * 2) * 0.05; });
      mills.forEach((m, i) => { m.rotation.z = time * (0.5 + (i % 3) * 0.12); });
      for (const b of boings) {
        b.v += (-b.q * 260 - b.v * 7) * dt;
        b.q = clamp(b.q + b.v * dt, -0.5, 0.5);
        const q = b.q + Math.sin(time * 3 + b.mesh.position.x) * 0.03;
        b.mesh.scale.set(b.size * (1 - q * 0.4), b.size * (1 + q), b.size * (1 - q * 0.4));
      }
      meadow.follow(eye, detail);
      // Small props far away are not worth drawing.
      for (const m of culled) {
        const s = m.boundingSphere!;
        m.visible = eye.distanceTo(s.center) - s.radius < m.userData.reach * detail;
      }
    },
  };
}

// ---- Road ----

interface P { x: number; y: number; z: number; u: number; v: number }

/** Strip of quads across the road. Each row lists points from left to right. */
function strip(rows: P[][]) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const w = rows[0].length;
  for (const r of rows) for (const p of r) { pos.push(p.x, p.y, p.z); uv.push(p.u, p.v); }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Points across the road at one spot on the lap. */
function across(track: Track, s: number, ls: number[], lift: number, tile: number, height?: (x: number, z: number, y: number) => number): P[] {
  const p = track.main.at(mod(s, track.length));
  return ls.map((l, i) => {
    const x = p.x + p.rx * l, z = p.z + p.rz * l;
    const y = p.y + track.rampHeight(mod(s, track.length), l);
    return { x, y: (height ? height(x, z, y) : y) + lift, z, u: i / (ls.length - 1), v: s / tile };
  });
}

/** Distances along a stretch, closer together where the road has bumps. */
function stops(track: Track, from: number, to: number) {
  const out = new Set<number>([from, to]);
  for (let s = Math.ceil(from / 2) * 2; s < to; s += 2) out.add(s);
  for (const r of track.def.ramps) {
    if (r.s < from || r.s > to) continue;
    for (let d = 0; d < r.len; d += 1) out.add(r.s + d);
    out.add(r.s + r.len - 0.01);
    out.add(r.s + r.len + 0.01);
  }
  const c = track.def.canyon;
  if (c.s >= from && c.s < to) for (let d = 0; d < c.len; d += 1) out.add(c.s + d);
  return [...out].sort((a, b) => a - b);
}

function roadMeshes(track: Track, group: THREE.Group, grass: THREE.Material) {
  const { main, def } = track;
  const L = track.length, lip = def.canyon.s + def.canyon.len - 0.02;
  const parts: THREE.Mesh[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => parts.push(new THREE.Mesh(g, m));

  const road = ground({ map: maps.road, bumpMap: maps.roadBumps, bumpScale: 2.2 }, 'asphalt', 0.5);
  const planks = ground({ color: '#E3A66B' }, 'plank', 1);
  const kerb = ground({ map: maps.kerb }, 'paint', 0.8);
  const cliff = ground({ color: '#C98F6C' }, 'rock', 1);

  // The road in stretches: broken by the canyon, and wooden on the bridges.
  const cuts: { from: number; to: number; wood: boolean }[] = [];
  let at = 0;
  for (const b of def.bridges) { cuts.push({ from: at, to: b.from, wood: false }, { ...b, wood: true }); at = b.to; }
  cuts.push({ from: at, to: L, wood: false });
  const runs = cuts.flatMap((c) => (c.from < lip && c.to > def.canyon.land ? [{ ...c, to: lip }, { ...c, from: def.canyon.land }] : [c]));

  for (const run of runs) {
    const S = stops(track, run.from, run.to);
    // Chunks of the lap, so the ones out of sight can be skipped.
    for (let i = 0; i < S.length - 1; i += 60) {
      const part = S.slice(i, i + 61);
      const wide = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
      add(strip(part.map((s) => { const h = main.at(mod(s, L)).hw + (run.wood ? 1.4 : 0); return across(track, s, wide.map((k) => k * h), 0, 22); })), run.wood ? planks : road);
      if (run.wood) {
        for (const side of [-1, 1]) add(strip(part.map((s) => {
          const h = (main.at(mod(s, L)).hw + 1.4) * side;
          const r = across(track, s, [h, h], 0, 4);
          r[side > 0 ? 1 : 0].y -= 1.1;
          return r;
        })), planks);
        add(strip(part.map((s) => { const h = main.at(mod(s, L)).hw + 1.4; return across(track, s, [h, -h], -1.1, 8); })), planks);
        continue;
      }
      for (const side of [-1, 1]) {
        add(strip(part.map((s) => {
          const h = main.at(mod(s, L)).hw;
          const ls = [h - 0.15, h + 0.12, h + 1.05, h + 1.3].map((v) => v * side);
          const r = across(track, s, side > 0 ? ls : ls.reverse(), 0.02, 5.2);
          r[1].y += 0.16; r[2].y += 0.16;
          return r;
        })), kerb);
        // Grass verge, easing down onto the open land beyond.
        const rows = part.map((s) => {
          const p = main.at(mod(s, L)), hint = Math.round(mod(s, L) / main.step);
          const ls = [0.6, 3, 5.5, VERGE - 1.5, VERGE + 1.5].map((v) => (p.hw + v) * side);
          const r = across(track, s, side > 0 ? ls : ls.reverse(), 0, 18, (x, z) => {
            const q = track.locate(x, z, hint);
            return q.surface === 'void' ? q.deck : q.y;
          });
          r[side > 0 ? 4 : 0].y -= 0.4;
          return r;
        });
        const g = strip(rows);
        const lie = rows.flat().flatMap((q) => [0, track.land.read(track.land.trail, q.x, q.z), 9]);
        g.setAttribute('lie', new THREE.Float32BufferAttribute(lie, 3));
        add(g, grass);
      }
    }
  }
  // Rock faces where the road breaks off.
  for (const [s, way] of [[lip, 1], [def.canyon.land, -1]] as const) {
    const p = main.at(s), w = p.hw + 1.3;
    const line = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((k) => k * w * way);
    add(strip([0, -3, -9, -18].map((drop, i) => across(track, s + (i ? 0.2 * way : 0) - i * way * 0.5, line, drop - (i ? 0 : 0.03), 10).map((q) => (i ? { ...q, y: p.y + drop } : q)))), cliff);
  }

  // Boost pads scroll forward. Ramps get chunky arrows.
  const padTex = canvasTexture(256, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#58BE68'); g.addColorStop(1, '#7FE08A');
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
    c.lineJoin = c.lineCap = 'round';
    for (const [col, w, dy] of [['#3E9C50', 62, 8], [C.cream, 48, 0]] as const) {
      c.strokeStyle = col; c.lineWidth = w;
      c.beginPath(); c.moveTo(44, 176 + dy); c.lineTo(128, 84 + dy); c.lineTo(212, 176 + dy); c.stroke();
    }
  });
  const padMat = ground({ map: padTex, emissive: C.green, emissiveIntensity: 0.28 }, 'paint', 1);
  const rim = ground({ color: C.ink }, 'paint', 1);
  const decal = (s0: number, len: number, l: number, half: number, tile: number, lift: number) => {
    const rows: P[][] = [];
    for (let d = 0; d <= len + 0.001; d += len / 10) {
      const r = across(track, s0 + Math.min(d, len - 0.02), [-1, -0.5, 0, 0.5, 1].map((k) => l + k * half), lift, 1);
      r.forEach((p) => (p.v = d / tile));
      rows.push(r);
    }
    return strip(rows);
  };
  for (const p of def.pads) {
    add(decal(p.s - 0.3, PAD_LEN + 0.6, p.l, PAD_HALF + 0.3, 4, 0.05), rim);
    add(decal(p.s, PAD_LEN, p.l, PAD_HALF, 4, 0.09), padMat);
  }
  const arrows = (bg: string, fg: string, shade: string) => canvasTexture(512, 256, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, 512, 256);
    c.lineJoin = 'round';
    for (let i = 0; i < 4; i++) for (const [col, dy] of [[shade, 9], [fg, 0]] as const) {
      c.fillStyle = c.strokeStyle = col; c.lineWidth = 18;
      c.beginPath(); c.moveTo(i * 128 + 26, 214 + dy); c.lineTo(i * 128 + 64, 66 + dy); c.lineTo(i * 128 + 102, 214 + dy); c.closePath(); c.fill(); c.stroke();
    }
  });
  const ramp = ground({ map: arrows(C.tangerine, C.lemon, '#DE7F28') }, 'plank', 0.75);
  const big = ground({ map: arrows('#58BE68', C.cream, '#3E9C50'), emissive: C.green, emissiveIntensity: 0.15 }, 'plank', 0.75);
  for (const [r, mat] of [...def.ramps.map((r) => [r, ramp] as const), [def.canyon, big] as const]) {
    const hw = main.at(r.s).hw;
    add(decal(r.s, r.len, 0, hw - 0.2, 5.5, 0.06), mat);
    const tip = main.at(r.s + r.len);
    const pole = new Sculpt().pill(C.coral, 0.32, hw * 2 - 0.6, [0, 0, 0], [0, 0, Math.PI / 2]);
    for (let i = -4; i <= 4; i++) pole.ring(C.cream, 0.33, 0.07, [i * hw * 0.22, 0, 0], [0, Math.PI / 2, 0], 1, 12);
    const m = new THREE.Mesh(pole.build(), toon());
    m.position.set(tip.x, tip.y + r.h, tip.z);
    m.rotation.y = Math.atan2(tip.tx, tip.tz);
    m.castShadow = true;
    parts.push(m);
  }

  // Jumps out in the fields.
  for (const k of def.land.kickers) {
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    const at = (f: number, l: number, dy: number, v: number): P => {
      const x = k.x + fx * f + fz * l, z = k.z + fz * f - fx * l;
      return { x, y: track.land.height(x, z) + dy, z, u: 0.5 - l / k.hw / 2, v };
    };
    const rows: P[][] = [], n = 8, e = k.hw - 0.02;
    for (let i = 0; i <= n; i++) {
      const f = 0.02 + (i / n) * (k.len - 0.04);
      const top = [e, e / 2, 0, -e / 2, -e].map((l) => at(f, l, 0.06, f / 5.5));
      const down = k.h * Math.pow(f / k.len, 1.25) + 0.8;
      rows.push([{ ...at(f, e, 0.06 - down, f / 5.5) }, ...top, { ...at(f, -e, 0.06 - down, f / 5.5) }]);
    }
    rows.push(rows[n].map((q, i) => (i > 0 && i < 6 ? { ...q, y: q.y - k.h - 0.8 } : q)));
    const m = new THREE.Mesh(strip(rows), ramp);
    m.castShadow = true;
    parts.push(m);
  }

  const check = canvasTexture(256, 64, (c) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? C.ink : C.cream; c.fillRect(i * 16, j * 16, 16, 16); }
  });
  add(decal(0.01, 4.4, 0, main.at(0).hw - 0.15, 4.4, 0.04), ground({ map: check }, 'asphalt', 0.8));

  for (const m of parts) { m.receiveShadow = true; group.add(m); }
  return padTex;
}

function bridges(track: Track, group: THREE.Group) {
  const { main, def } = track;
  const rail = toon();
  const post = new Sculpt().use('bark').lathe(C.nut, [[0.32, -1.4], [0.27, 0.4], [0.3, 1.5], [0.02, 1.55]], {}, 10).use('paint').ball(C.coral, 0.34, [0, 1.75, 0], 1, 10).build();
  const balloon = (c: string) => new Sculpt().pill(C.cream, 0.04, 4.6, [0, 4.2, 0], [0, 0, 0.06], 5).ball(c, 1.25, [-0.2, 7.7, 0], [1, 1.16, 1], 16).ball(C.cream, 0.22, [-0.65, 8.3, 0.85], [1, 1.4, 0.5], 8).build();
  for (const b of def.bridges) {
    const posts: Spot[] = [], lifts: Spot[][] = [[], [], []];
    for (const side of [-1, 1]) {
      const ropes: V3[][] = [[], []];
      let i = 0;
      for (let s = b.from; s <= b.to; s += 5, i++) {
        const p = main.at(s), w = (p.hw + 1.25) * side;
        const x = p.x + p.rx * w, z = p.z + p.rz * w;
        posts.push({ x, y: p.y, z, s: 1, r: i });
        if (i % 4 === 1) lifts[(i >> 2) % 3].push({ x, y: p.y, z, s: 1, r: i });
        const q = main.at(s + 2.5), v = (q.hw + 1.25) * side;
        ropes[0].push([x, p.y + 1.35, z], [q.x + q.rx * v, q.y + 1.05, q.z + q.rz * v]);
        ropes[1].push([x, p.y + 0.7, z], [q.x + q.rx * v, q.y + 0.45, q.z + q.rz * v]);
      }
      const m = new THREE.Mesh(new Sculpt().use('knit').tube(C.lemon, ropes[0], 0.13, ropes[0].length * 2, 6).tube(C.lemon, ropes[1], 0.1, ropes[1].length * 2, 6).build(), rail);
      m.castShadow = true;
      group.add(m);
    }
    scatter(group, post, wobbly(0, 0), posts, 320);
    [C.coral, C.teal, C.lilac].forEach((c, i) => scatter(group, balloon(c), wobbly(0.004, 0), lifts[i], 420));

    // Twisted candy-stripe legs, kept clear of the road below.
    const legs = new Sculpt().use('bark');
    for (let s = b.from + 8; s < b.to; s += 26) {
      const p = main.at(s);
      for (const side of [-1, 1]) {
        const x = p.x + p.rx * 11 * side, z = p.z + p.rz * 11 * side;
        const blocked = main.samples.some((q, i) => !track.onBridge(i * main.step) && Math.hypot(q.x - x, q.z - z) < q.hw + 3.5);
        const foot = track.land.height(x, z) - 2;
        if (blocked || p.y - foot < 3) continue;
        const h = p.y - 1 - foot;
        legs.add(new THREE.CylinderGeometry(1.5, 1.15, h, 14, Math.ceil(h / 0.7)), (lx, ly, lz) => (Math.sin(Math.atan2(lz, lx) * 2 + ly * 1.1) > 0 ? C.cream : C.tangerine), { p: [x, foot + h / 2, z] });
      }
    }
    const m = new THREE.Mesh(legs.build(), toon());
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
}

/** A giant hollow log to drive through. */
function tunnel(track: Track, group: THREE.Group) {
  const { from, to } = track.def.tunnel;
  const s = new Sculpt();
  const n = 26;
  const shell = (extra: number, wob: number, flip: boolean) => {
    const rows: P[][] = [];
    for (let d = from; d <= to; d += 3) {
      const p = track.main.at(d);
      const row: P[] = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 1.16 - Math.PI * 0.08;
        const R = 21 + extra + Math.sin(a * 9 + d * 0.05) * wob + Math.sin(d * 0.35 + a * 3) * wob * 0.6;
        const l = Math.cos(a) * R, h = Math.sin(a) * R * 0.74;
        row.push({ x: p.x + p.rx * l, y: p.y + h - 0.6, z: p.z + p.rz * l, u: 0, v: 0 });
      }
      rows.push(flip ? row.reverse() : row);
    }
    return strip(rows);
  };
  const ends = (d: number, way: number) => {
    const p = track.main.at(d);
    return strip([0, 1.1, 2.2, 3.3].map((e) => Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 1.16 - Math.PI * 0.08, R = 21 + e;
      return { x: p.x + p.rx * Math.cos(a) * R, y: p.y + Math.sin(a) * R * 0.74 - 0.6, z: p.z + p.rz * Math.cos(a) * R, u: 0, v: 0 };
    })).map((r) => (way > 0 ? r : r.reverse())));
  };
  s.use('bark').add(shell(3.4, 0.55, false), '#A8683C').add(shell(0, 0.3, true), '#D79A63');
  s.use('cap').add(ends(from, 1), '#F3CD94').add(ends(from + Math.floor((to - from) / 3) * 3, -1), '#F3CD94');
  // Growth rings stick out as ribs, which also shows how fast you are going.
  for (let d = from + 5, i = 0; d < to - 3; d += 9, i++) {
    const p = track.main.at(d);
    const arc: V3[] = Array.from({ length: 17 }, (_, j) => {
      const a = (j / 16) * Math.PI * 1.16 - Math.PI * 0.08, R = 20.7;
      return [p.x + p.rx * Math.cos(a) * R, p.y + Math.sin(a) * R * 0.74 - 0.6, p.z + p.rz * Math.cos(a) * R];
    });
    s.use('knit').tube([C.lemon, C.coral, C.teal][i % 3], arc, 0.42, 40, 8);
  }
  const mat = toon({ side: THREE.DoubleSide, vertexColors: true, emissive: '#8A4A2A', emissiveIntensity: 0.3 });
  const m = new THREE.Mesh(s.build(), mat);
  m.castShadow = m.receiveShadow = true;
  group.add(m);

  // Glowing toadstools light the way.
  const glow = new Sculpt().use('cap');
  for (let d = from + 6, i = 0; d < to - 4; d += 8, i++) {
    const p = track.main.at(d);
    for (const side of [-1, 1]) {
      const l = (p.hw + (side > 0 ? p.gr : p.gl) + 0.4) * side, k = 1 + ((i * 7) % 3) * 0.35;
      const x = p.x + p.rx * l, z = p.z + p.rz * l;
      glow.lathe(C.cream, [[0.3, 0], [0.2, 0.9], [0.02, 1]], { p: [x, p.y - 0.2, z], s: k }, 10);
      glow.lathe([C.lemon, '#7FE3D8', '#FF9FB0'][(i + (side > 0 ? 1 : 0)) % 3], [[0.02, 0.95], [0.6, 0.9], [0.84, 0.98], [0.82, 1.18], [0.68, 1.42], [0.42, 1.61], [0.02, 1.7]], { p: [x, p.y - 0.2, z], s: k }, 14);
    }
  }
  group.add(new THREE.Mesh(glow.build(), toon({ vertexColors: true, emissive: '#FFE9A8', emissiveIntensity: 0.55 })));
}

/** Lakes, the river at the bottom of the canyon, and the fall where it leaves the island. */
function water(track: Track, group: THREE.Group) {
  for (const l of track.def.land.lakes) {
    const g = new THREE.CircleGeometry(1, 64);
    const P = g.attributes.position, uv: number[] = [];
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i) * l.rx * 1.2, z = P.getY(i) * l.rz * 1.2;
      P.setXYZ(i, x, 0, -z);
      uv.push(x / 7, z / 7);
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const m = new THREE.Mesh(g, waterMaterial(0.12));
    m.position.set(l.x, l.level, l.z);
    group.add(m);
  }

  const c = track.land.chasm, { land } = track;
  const point = (l: number, f: number, y: number) => ({ x: c.x + c.rx * l + c.tx * f, y, z: c.z + c.rz * l + c.tz * f });
  const bed = (l: number) => { const p = point(l, 0, 0); return land.read(land.h, p.x, p.z); };
  let end = 0;
  while (end < c.east && bed(end) > CLOUD_SEA) end += 5;
  const rows: P[][] = [];
  let v = 0;
  const row = (l: number, y: number, half: number, run: number) => {
    v += run / 6;
    rows.push([-1, -0.5, 0, 0.5, 1].map((k) => ({ ...point(l, half * k, y), u: (half * k) / 6, v })));
  };
  for (let l = -c.west * 0.9; l < end - 14; l += 12) row(l, bed(Math.min(l, end - 30)) + 1.6, 40, 12);
  const top = bed(end - 30) + 1.6;
  [[-4, -0.6], [6, -3], [14, -10], [20, -26], [24, -60], [26, -130]].forEach(([l, dy]) => row(end + l, top + dy, 40, 12 + Math.abs(dy) * 0.4));
  group.add(new THREE.Mesh(strip(rows), waterMaterial(0.8)));
}

/** Bouncy mushrooms sunk into the road and out in the fields. */
function trampolines(track: Track, group: THREE.Group) {
  const cap = new Sculpt().use('cap').lathe(C.lemon, [[BOING_RADIUS, 0], [BOING_RADIUS + 0.1, 0.2], [2.1, 0.66], [1.1, 0.92], [0.02, 1.0]], {}, 30);
  cap.ring(C.coral, BOING_RADIUS, 0.24, [0, 0.14, 0], [Math.PI / 2, 0, 0], 1, 34);
  for (let i = 0; i < 7; i++) cap.ball(C.coral, i ? 0.4 : 0.6, i ? [Math.cos(i * 1.047) * 1.6, 0.8, Math.sin(i * 1.047) * 1.6] : [0, 1, 0], [1, 0.3, 1], 12);
  const geo = cap.build(), mat = toon();
  return track.boings.map((p) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(p.x, p.y, p.z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return { mesh, q: 0, v: 0, size: 1 };
  });
}

// ---- Land ----

/** Draws the island from the same grid the karts drive on, in tiles so the parts out of sight are skipped. */
function terrain(track: Track, group: THREE.Group, mat: THREE.Material) {
  const { land } = track, { nx, nz, h, cell } = land, w = nx + 1;
  const normal = (i: number, j: number): V3 => {
    const x = (h[j * w + Math.min(nx, i + 1)] - h[j * w + Math.max(0, i - 1)]) / (2 * cell);
    const z = (h[Math.min(nz, j + 1) * w + i] - h[Math.max(0, j - 1) * w + i]) / (2 * cell);
    const l = Math.hypot(x, 1, z);
    return [-x / l, 1 / l, -z / l];
  };
  const above = (x: number, z: number, y: number) => {
    let best = 99;
    for (const l of track.def.land.lakes) if (Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz) < 1.35) best = Math.min(best, y - l.level);
    return best;
  };
  const tile = 40;
  for (let tj = 0; tj < nz; tj += tile) for (let ti = 0; ti < nx; ti += tile) {
    const ei = Math.min(nx, ti + tile), ej = Math.min(nz, tj + tile), row = ei - ti + 1;
    const pos: number[] = [], nor: number[] = [], lie: number[] = [], idx: number[] = [];
    for (let j = tj; j <= ej; j++) for (let i = ti; i <= ei; i++) {
      const c = j * w + i, x = land.x0 + i * cell, z = land.z0 + j * cell;
      pos.push(x, h[c], z);
      nor.push(...normal(i, j));
      lie.push(smooth(18, 110, land.gap[c]), land.trail[c], above(x, z, h[c]));
      if (i === ei || j === ej) continue;
      if (Math.max(h[c], h[c + 1], h[c + w], h[c + w + 1]) < CLOUD_SEA - 12) continue;
      const a = (j - tj) * row + i - ti;
      idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('lie', new THREE.Float32BufferAttribute(lie, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
  }
}

// ---- Props ----

interface Spot { x: number; y: number; z: number; s: number; r: number; lean?: number }

/** Instanced copies, grouped by area. Areas further than `reach` are not drawn. Use -1 for far-off things in big groups. */
function scatter(group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], reach = 0, shadow = true) {
  const size = reach < 0 ? 700 : reach && reach < 200 ? 90 : 160;
  const cells = new Map<string, Spot[]>();
  for (const s of spots) {
    const k = `${Math.floor(s.x / size)},${Math.floor(s.z / size)}`;
    const list = cells.get(k);
    if (list) list.push(s);
    else cells.set(k, [s]);
  }
  const o = new THREE.Object3D();
  for (const list of cells.values()) {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.rotation.set(s.lean ?? 0, s.r, 0, 'YXZ');
      o.scale.setScalar(s.s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    m.computeBoundingSphere();
    m.userData.reach = Math.max(0, reach);
    group.add(m);
  }
}

/** Trees, giant mushrooms, villages and landmarks. The same list the karts bump into. */
function plants(track: Track, group: THREE.Group) {
  const pick = (kind: SolidKind, tint = -1): Spot[] => track.land.solids
    .filter((s: Solid) => s.kind === kind && (tint < 0 || s.tint === tint))
    .map((s) => ({ x: s.x, y: s.y - 0.15 * s.size, z: s.z, s: s.size, r: s.turn, lean: kind === 'house' ? 0.05 : Math.sin(s.turn * 3) * 0.07 }));
  /** Full detail nearby, a simple stand-in further off. */
  const both = (spots: Spot[], close: THREE.BufferGeometry, simple: THREE.BufferGeometry, sway: number, bounce: number, near = NEAR) => {
    scatter(group, close, wobbly(sway, bounce, [0, near]), spots, near);
    scatter(group, simple, wobbly(0, 0, [near, 1e6]), spots, -1, false);
  };
  both(pick('spiral'), shape.spiralTree(C.green, C.greenLight), shape.farSpiral(C.green, C.greenLight), 0.004, 0.05);
  both(pick('teal'), shape.spiralTree(C.teal, '#7FE3D8'), shape.farSpiral(C.teal, '#7FE3D8'), 0.004, 0.05);
  both(pick('pink'), shape.puffTree('#FF9FB0', '#FFC2CB'), shape.farPuff('#FF9FB0', '#FFC2CB'), 0.004, 0.06);
  both(pick('gold'), shape.puffTree(C.lemon, '#FFE98A'), shape.farPuff(C.lemon, '#FFE98A'), 0.004, 0.06);
  ([[C.coral, C.cream], [C.lemon, C.coral], [C.lilac, C.cream]] as const).forEach(([a, b], i) => both(pick('cap', i), shape.mushroom(a, b), shape.farMushroom(a), 0.001, 0.05));
  ([[C.cream, C.coral, C.teal], [C.cream, C.lilac, C.coral], [C.lemon, C.tangerine, C.lilacDark]] as const).forEach(([a, b, c], i) => both(pick('house', i), shape.tower(a, b, c), shape.farTower(a, b, c), 0.0004, 0, 260));
  scatter(group, shape.boulder(), toon(), pick('rock'), 500);
  scatter(group, shape.hay(), wobbly(0, 0.05), pick('hay'), 400);

  const one = (geo: THREE.BufferGeometry, s: Spot, size: number) => {
    const m = new THREE.Mesh(geo, toon());
    m.position.set(s.x, s.y, s.z);
    m.rotation.y = s.r;
    m.scale.setScalar(size);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  for (const s of pick('beacon')) one(shape.beacon(), { ...s, y: s.y + 3 }, 1);
  const body = shape.mill(), blades = shape.sails(), paint = toon();
  return pick('mill').map((s) => {
    const m = one(body, s, 1.35), sail = new THREE.Mesh(blades, paint);
    sail.position.set(0, 15, 3.9);
    sail.castShadow = true;
    m.add(sail);
    return sail;
  });
}

/** Hedges, arrow boards on sharp bends, and the crowd. */
function roadside(track: Track, group: THREE.Group, rng: Rng) {
  const { def, main } = track, L = track.length;
  const hedge: Spot[][] = [[], []];
  let n = 0;
  for (const h of def.hedges) for (const side of [-1, 1]) {
    for (let s = h.from; s < h.to;) {
      const p = main.at(s), w = p.hw + (side > 0 ? p.gr : p.gl) + 1.3;
      s += 2.4 / Math.max(0.35, 1 - p.k * side * w);
      const x = p.x + p.rx * w * side, z = p.z + p.rz * w * side;
      hedge[n++ % 2].push({ x, y: track.locate(x, z, Math.round(s / main.step)).y - 0.2, z, s: rng.range(1, 1.6), r: rng.range(0, 6.28) });
    }
  }
  scatter(group, shape.puff(C.greenDark, C.green), wobbly(0.03, 0.22), hedge[0], 400);
  scatter(group, shape.puff(C.green, C.greenLight), wobbly(0.03, 0.22), hedge[1], 400);

  const boards: Spot[] = [];
  let last = -99;
  for (let s = 0; s < L; s += 3) {
    let k = 0;
    for (let d = -12; d <= 12; d += 6) k += main.at(mod(s + d, L)).k / 5;
    if (Math.abs(k) < 1 / 175 || s - last < 15 || track.walled(s) || track.isGap(s)) continue;
    last = s;
    // On the outside of the bend, with the arrows pointing the way it turns.
    const p = main.at(s), side = k > 0 ? -1 : 1, w = (p.hw + 4.6) * side;
    const x = p.x + p.rx * w, z = p.z + p.rz * w;
    boards.push({ x, y: track.locate(x, z, Math.round(s / main.step)).y - 0.1, z, s: 1.25, r: Math.atan2(-p.tx, -p.tz) + (k > 0 ? Math.PI : 0) + side * 0.35 + (k > 0 ? Math.PI : 0) });
    const b = boards[boards.length - 1];
    // Its +x axis should follow the road's turn: towards the inside.
    const want = Math.atan2(p.tx - p.rx * side * 1.2, p.tz - p.rz * side * 1.2);
    b.r = want - Math.PI / 2;
  }
  scatter(group, shape.arrowBoard(), wobbly(0.02, 0.05), boards, 420);

  // Posts at an even beat along both edges, which is how you feel your speed.
  const posts: Spot[] = [];
  for (let s = 0; s < L; s += 14) {
    if (track.walled(s) || track.isGap(s)) continue;
    const p = main.at(s), hint = Math.round(s / main.step);
    for (const side of [-1, 1]) {
      const w = (p.hw + 2.3) * side, x = p.x + p.rx * w, z = p.z + p.rz * w;
      posts.push({ x, y: track.locate(x, z, hint).y - 0.05, z, s: 1.15, r: 0 });
    }
  }
  scatter(group, shape.post(), wobbly(0.06, 0.05), posts, 340, false);

  // A cheering crowd by the start, the jumps and the bridges.
  const crowd: Spot[][] = [[], [], []];
  for (const c of [2, 30, ...def.ramps.map((r) => r.s + 16), 706, 1066, def.canyon.land + 40, 2666, 3566, 4500, 5060]) {
    for (let i = 0; i < 34; i++) {
      const s = mod(c + rng.range(-18, 18), L), side = i % 2 ? 1 : -1;
      const p = main.at(s), w = p.hw + rng.range(7.5, 11);
      const x = p.x + p.rx * w * side, z = p.z + p.rz * w * side;
      crowd[i % 3].push({ x, y: track.locate(x, z, Math.round(s / main.step)).y - 0.05, z, s: rng.range(1.1, 1.8), r: Math.atan2(-p.rx * side, -p.rz * side) });
    }
  }
  // Little herds out in the fields.
  for (let i = 0; i < 46; i++) {
    const x = rng.range(-250, 1350), z = rng.range(-560, 900), turn = rng.range(0, 6.28);
    for (let j = 0; j < 6; j++) {
      const a = x + rng.range(-11, 11), b = z + rng.range(-11, 11), { land } = track;
      const y = land.read(land.h, a, b);
      if (land.read(land.gap, a, b) < 14 || land.read(land.rim, a, b) - y > 1 || land.water(a, b, y) !== null) continue;
      crowd[i % 3].push({ x: a, y: y - 0.05, z: b, s: rng.range(1.2, 2.3), r: turn + rng.range(-0.7, 0.7) });
    }
  }
  scatter(group, shape.critter(C.lemon, C.tangerine), wobbly(0, 0.45), crowd[0], 190);
  scatter(group, shape.critter(C.lilac, C.lilacDark), wobbly(0, 0.45), crowd[1], 190);
  scatter(group, shape.critter(C.coral, C.coralDark), wobbly(0, 0.45), crowd[2], 190);
}

/** Start and finish arch made of balloons. */
function arch(track: Track, group: THREE.Group) {
  const p = track.main.at(1.7);
  const g = new THREE.Group();
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = Math.atan2(p.tx, p.tz);
  const cols = [C.coral, C.lemon, C.teal, C.lilac, C.tangerine];
  const w = p.hw + 2.2, H = 10.5;
  const all: THREE.Mesh[] = [];
  const mat = toon();
  const make = (c: string) => new Sculpt().ball(c, 1, [0, 0, 0], [1, 1.12, 1], 16).ball(C.cream, 0.18, [-0.35, 0.5, -0.72], [1, 1.4, 0.5], 8).build();
  const geos = cols.map(make);
  for (let i = 0; i <= 22; i++) {
    const t = (i / 22) * Math.PI;
    const m = new THREE.Mesh(geos[i % 5], mat);
    m.position.set(Math.cos(t) * w, Math.pow(Math.sin(t), 0.62) * H + 0.3, (i % 2) * 0.5);
    m.scale.setScalar(1.2 + (i % 3) * 0.14);
    m.castShadow = true;
    g.add(m);
    all.push(m);
  }
  const sign = canvasTexture(1024, 224, (c) => {
    c.fillStyle = C.ink; c.beginPath(); c.roundRect(4, 4, 1016, 216, 90); c.fill();
    c.fillStyle = C.lemon; c.beginPath(); c.roundRect(20, 20, 984, 184, 78); c.fill();
    c.fillStyle = C.ink; c.font = '132px "Lilita One", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('SPLIT RUSH', 512, 120);
  });
  for (const back of [0, Math.PI]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 2.85), new THREE.MeshBasicMaterial({ map: sign, transparent: true }));
    m.position.set(0, 7.9, back ? -0.35 : -0.33);
    m.rotation.y = back;
    if (!back) m.position.z = -0.3;
    g.add(m);
  }
  group.add(g);
  return all;
}

function sky(group: THREE.Group, rng: Rng, track: Track) {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(2500, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 p; void main(){
        vec3 low = vec3(1.0,0.93,0.78), mid = vec3(0.62,0.88,0.96), top = vec3(0.34,0.68,0.93);
        vec3 c = mix(low, mid, smoothstep(-0.06, 0.2, p.y)); c = mix(c, top, smoothstep(0.2, 0.75, p.y));
        gl_FragColor = vec4(c, 1.0); }`,
    }),
  );
  dome.name = 'sky';
  dome.renderOrder = -1;
  group.add(dome);

  const cloud = (detail: number) => {
    const puff = new Sculpt();
    for (const [x, y, r] of [[0, 0, 1], [1.1, -0.15, 0.75], [-1.15, -0.1, 0.8], [0.45, 0.5, 0.7], [-0.5, 0.45, 0.62], [2, -0.35, 0.45], [-2, -0.35, 0.45]] as const) {
      puff.add(new THREE.IcosahedronGeometry(1, detail), C.cream, { p: [x, y, 0], s: [r, r * 0.8, r * 0.9] });
    }
    return puff.build();
  };
  const mat = toon({ vertexColors: true, emissive: '#CFE9F5', emissiveIntensity: 0.35, fog: false });
  const clouds: Spot[] = [];
  for (let i = 0; i < 40; i++) {
    const a = rng.range(0, 6.28), d = rng.range(500, 2100);
    clouds.push({ x: CENTRE.x + Math.cos(a) * d, y: rng.range(230, 480), z: CENTRE.z + Math.sin(a) * d, s: rng.range(36, 90), r: -a + Math.PI / 2 });
  }
  scatter(group, cloud(2), mat, clouds, -1, false);
  // The soft sea of cloud the island floats on, kept out from under the land.
  const sea: Spot[] = [], { land } = track;
  const dry = (x: number, z: number) => x > land.x0 && z > land.z0 && x < land.x0 + land.nx * land.cell && z < land.z0 + land.nz * land.cell && land.read(land.h, x, z) > CLOUD_SEA - 6;
  for (let i = 0; i < 620; i++) {
    const a = rng.range(0, 6.28), d = rng.range(560, 2300);
    const x = CENTRE.x + Math.cos(a) * d, z = CENTRE.z + Math.sin(a) * d, s = rng.range(30, 56) * (1 + d / 1500);
    if (dry(x, z) || [0, 1, 2, 3, 4, 5, 6, 7].some((k) => dry(x + Math.cos(k * 0.785) * s * 1.7, z + Math.sin(k * 0.785) * s * 1.7))) continue;
    sea.push({ x, y: CLOUD_SEA + rng.range(-20, -8) - s * 0.2, z, s, r: rng.range(0, 6.28) });
  }
  scatter(group, cloud(1), mat, sea, -1, false);

  // Far islands held up by balloons.
  const isle = new Sculpt().use('grass');
  isle.lathe(C.greenLight, [[0.02, 2.2], [5, 1.8], [9, 0.6], [10, 0]], {}, 22);
  isle.use('rock').lathe('#C9895C', [[10, 0], [8.6, -2.5], [5, -7], [2.4, -10], [0.02, -12]], {}, 22);
  isle.use('brick').lathe(C.cream, [[1.4, 1.5], [1.7, 9], [2.0, 9.2]], { r: [0, 0, 0.1] }, 14);
  isle.lathe(C.coral, [[0.02, 14], [0.8, 11.5], [2.7, 8.8], [0.02, 8.9]], { r: [0, 0, 0.1] }, 14);
  for (const [x, z, c] of [[-6, 2, C.lemon], [6, -2, C.lilac], [4, 5, C.teal]] as const) {
    isle.pill(C.cream, 0.12, 14, [x, 8, z], [0, 0, 0], 5);
    isle.ball(c, 3.1, [x, 18, z], [1, 1.15, 1], 16);
  }
  const far: Spot[] = [];
  for (const [a, d, y, s] of [[0.3, 1500, 60, 12], [1.2, 1650, 130, 14], [2.2, 1450, 40, 10], [3.1, 1600, 110, 15], [4.0, 1500, 70, 11], [4.9, 1650, 30, 13], [5.7, 1550, 150, 12]] as const) {
    far.push({ x: CENTRE.x + Math.cos(a) * d, y, z: CENTRE.z + Math.sin(a) * d, s, r: a });
  }
  scatter(group, isle.build(), toon({ vertexColors: true, fog: true }), far, -1, false);

  // Balloon rides drifting high over the fields.
  const ride = (c: string) => {
    const s = new Sculpt().use('knit').ball(c, 7, [0, 16, 0], [1, 1.1, 1], 24);
    for (let i = 0; i < 6; i++) s.ring(C.cream, 7.06, 0.3, [0, 16, 0], [0, (i * Math.PI) / 6, 0], [1, 1.1, 1], 36);
    s.use('paint').lathe(C.ink, [[3.4, 9.2], [2, 7.2], [1.6, 7]], {}, 16);
    for (const [x, z] of [[1.3, 1.3], [-1.3, 1.3], [1.3, -1.3], [-1.3, -1.3]]) s.tube(C.ink, [[x, 2.6, z], [x * 1.2, 7.4, z * 1.2]], 0.1, 2, 5);
    return s.use('plank').lathe(C.nut, [[1.3, 0], [1.9, 0.4], [2.1, 2.6], [0.02, 2.5]], {}, 14).build();
  };
  const rides: Spot[][] = [[], [], []];
  for (let i = 0; i < 21; i++) rides[i % 3].push({ x: rng.range(-150, 1250), y: rng.range(115, 230), z: rng.range(-480, 820), s: rng.range(1, 1.9), r: rng.range(0, 6.28) });
  [C.coral, C.teal, C.lilac].forEach((c, i) => scatter(group, ride(c), wobbly(0.00012, 0), rides[i], -1, false));
}

/** The lap and the island behind it, drawn small. */
export function minimapPath(track: Track) {
  const S = track.main.samples, { land } = track, pad = 150;
  const xs = S.map((s) => -s.x), zs = S.map((s) => -s.z);
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad;
  const k = 100 / Math.max(x1 - x0, z1 - z0);
  const ox = (100 - (x1 - x0) * k) / 2, oz = (100 - (z1 - z0) * k) / 2;
  const map = (x: number, z: number): [number, number] => [(-x - x0) * k + ox, (-z - z0) * k + oz];
  // The island reaches a little past the frame of the lap.
  const N = 232, over = 16;
  const el = document.createElement('canvas');
  el.width = el.height = N;
  const c = el.getContext('2d')!, img = c.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const mx = (i / N) * (100 + over * 2) - over, mz = (j / N) * (100 + over * 2) - over;
    const x = -((mx - ox) / k + x0), z = -((mz - oz) / k + z0);
    if (x < land.x0 || z < land.z0 || x > land.x0 + land.nx * land.cell || z > land.z0 + land.nz * land.cell) continue;
    const y = land.read(land.h, x, z);
    if (y < CLOUD_SEA + 4) continue;
    const wet = land.water(x, z, y) !== null, cut = land.read(land.rim, x, z) - y > 14;
    const lit = clamp(1 + (land.read(land.h, x + 10, z + 10) - y) * 0.03, 0.8, 1.15);
    const [r, g, b] = wet || cut ? [70, 190, 205] : land.read(land.trail, x, z) < 1 ? [246, 205, 130] : [120 * lit, 208 * lit, 128 * lit];
    img.data.set([r, g, b, 235], (j * N + i) * 4);
  }
  c.putImageData(img, 0, 0);
  return { map, over, land: el.toDataURL(), d: 'M' + S.filter((_, i) => i % 4 === 0).map((s) => map(s.x, s.z).map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z' };
}
