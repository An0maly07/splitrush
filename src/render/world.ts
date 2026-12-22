import * as THREE from 'three';
import { Rng, clamp, lerp, mod, smooth } from '../sim/math';
import { BOING_RADIUS, PAD_HALF, PAD_LEN, type Track } from '../sim/track';
import { C, Sculpt, canvasTexture, ground, landMaterial, maps, toon, uniforms, wobbly } from './toon';

export interface World {
  group: THREE.Group;
  /** Squash the trampoline nearest to a point. */
  boing(x: number, z: number): void;
  /** `detail` scales how far away small props are drawn. */
  update(time: number, dt: number, eye: THREE.Vector3, detail: number): void;
}

const CLOUD_SEA = -34;
const CENTRE = { x: 260, z: 55 };
type V3 = [number, number, number];

export function buildWorld(track: Track): World {
  const group = new THREE.Group();
  const rng = new Rng(20);
  const pads = roadMeshes(track, group);
  const land = terrain(track, group);
  bridges(track, group, land);
  tunnel(track, group);
  river(track, group);
  scenery(track, group, rng, land);
  const boings = trampolines(track, group);
  const balloons = arch(track, group);
  sky(group, rng, land);
  const culled = group.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && !!o.userData.reach);
  const lift = balloons.map((b) => b.position.y);
  return {
    group,
    boing(x, z) {
      const near = [...boings].sort((a, b) => Math.hypot(a.mesh.position.x - x, a.mesh.position.z - z) - Math.hypot(b.mesh.position.x - x, b.mesh.position.z - z))[0];
      if (near) near.v = -7;
    },
    update(time, dt, eye, detail) {
      pads.offset.y = -time * 1.6;
      balloons.forEach((b, i) => { b.position.y = lift[i] + Math.sin(time * 1.7 + i) * 0.12; b.rotation.z = Math.sin(time * 1.2 + i * 2) * 0.05; });
      for (const b of boings) {
        b.v += (-b.q * 260 - b.v * 7) * dt;
        b.q = clamp(b.q + b.v * dt, -0.5, 0.5);
        const q = b.q + Math.sin(time * 3 + b.mesh.position.x) * 0.03;
        b.mesh.scale.set(1 - q * 0.4, 1 + q, 1 - q * 0.4);
      }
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

function roadMeshes(track: Track, group: THREE.Group) {
  const { main, def } = track;
  const L = track.length, lip = def.canyon.s + def.canyon.len - 0.02;
  const parts: THREE.Mesh[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => parts.push(new THREE.Mesh(g, m));

  const road = ground({ map: maps.road, bumpMap: maps.roadBumps, bumpScale: 2.2 }, 'asphalt', 0.5);
  const planks = ground({ color: '#E3A66B' }, 'plank', 1);
  const kerb = ground({ map: maps.kerb }, 'paint', 0.8);
  const grass = ground({ map: canvasTexture(8, 128, (c) => {
    c.fillStyle = '#6CCB79'; c.fillRect(0, 0, 8, 128);
    c.fillStyle = '#84D983'; c.fillRect(0, 0, 8, 64);
  }) }, 'grass', 1);
  const cliff = ground({ color: '#C98F6C' }, 'rock', 1);

  // The road in stretches: broken by the canyon, and wooden on the bridges.
  const cuts: { from: number; to: number; wood: boolean }[] = [];
  let at = 0;
  for (const b of def.bridges) { cuts.push({ from: at, to: b.from, wood: false }, { ...b, wood: true }); at = b.to; }
  cuts.push({ from: at, to: L, wood: false });
  const runs = cuts.flatMap((c) => (c.from < lip && c.to > def.canyon.land ? [{ ...c, to: lip }, { ...c, from: def.canyon.land }] : [c]));

  const a = def.shortcut.from - 25, b = def.shortcut.to + 25;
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
        add(strip(part.map((s) => {
          const p = main.at(mod(s, L));
          const w = side > 0 ? p.gr : p.gl;
          const ls = [0.5, w * 0.35, w * 0.7, w + 0.2, w + 3].map((v) => (p.hw + v) * side);
          const hint = Math.round(mod(s, L) / main.step);
          const r = across(track, s, side > 0 ? ls : ls.reverse(), -0.02, 18, (x, z, y) => (s > a && s < b ? track.locate(x, z, hint).y : y));
          r[side > 0 ? 4 : 0].y -= 2.6;
          return r;
        })), grass);
      }
    }
  }
  // Rock faces where the road breaks off.
  for (const [s, way] of [[lip, 1], [def.canyon.land, -1]] as const) {
    const p = main.at(s), w = p.hw + 11;
    const line = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((k) => k * w * way);
    add(strip([0, -3, -9, -18, -30].map((drop, i) => across(track, s + (i ? 0.2 * way : 0) - i * way * 0.5, line, drop - (i ? 0 : 0.03), 10).map((q) => (i ? { ...q, y: p.y + drop } : q)))), cliff);
  }

  const sand = ground({ color: '#F6C878' }, 'sand', 1);
  const cutRows: P[][] = [];
  let hint = -1;
  for (let s = 8; s <= track.cut.length - 8; s += 1.5) {
    const p = track.cut.at(s);
    const spot = track.locate(p.x, p.z, hint);
    hint = spot.hint;
    if (spot.surface === 'road') continue;
    const w = p.hw + p.gl;
    cutRows.push([-w - 2.6, -w, -w * 0.5, 0, w * 0.5, w, w + 2.6].map((l, i) => {
      const x = p.x + p.rx * l, z = p.z + p.rz * l;
      const y = (i === 0 || i === 6 ? p.y - 1.8 : track.locate(x, z, hint).y) + 0.05;
      return { x, y, z, u: i / 6, v: s / 8 };
    }));
  }
  add(strip(cutRows), sand);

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

  const check = canvasTexture(256, 64, (c) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? C.ink : C.cream; c.fillRect(i * 16, j * 16, 16, 16); }
  });
  add(decal(0.01, 4.4, 0, main.at(0).hw - 0.15, 4.4, 0.04), ground({ map: check }, 'asphalt', 0.8));

  for (const m of parts) { m.receiveShadow = true; group.add(m); }
  return padTex;
}

function bridges(track: Track, group: THREE.Group, land: Land) {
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
        const x = p.x + p.rx * 9 * side, z = p.z + p.rz * 9 * side;
        const blocked = main.samples.some((q, i) => !track.onBridge(i * main.step) && Math.hypot(q.x - x, q.z - z) < q.hw + 3.5);
        const foot = land(x, z).y - 2;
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

/** Water in the canyon, tumbling off the edge of the island. */
function river(track: Track, group: THREE.Group) {
  const c = track.def.canyon;
  const mid = (c.s + c.len + c.land) / 2, p = track.main.at(mid);
  const out = -Math.sign((CENTRE.x - p.x) * p.rx + (CENTRE.z - p.z) * p.rz);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime },
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 q; void main(){ q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 q; uniform float uTime;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float cell(vec2 p){ vec2 i = floor(p), f = fract(p); float d = 1.0; for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 o = vec2(x,y); float r = h(i+o); vec2 c = o + 0.5 + 0.4*sin(uTime*1.3 + 6.28*vec2(r, h(i+o+7.0))) - f; d = min(d, dot(c,c)); } return sqrt(d); }
      void main(){ float a = cell(q + vec2(0.0, -uTime * 0.9)), b = cell(q * 0.45 + vec2(3.0, -uTime * 0.5));
        vec3 col = mix(vec3(0.06,0.42,0.55), vec3(0.16,0.66,0.70), smoothstep(0.2, 0.7, b));
        col = mix(col, vec3(0.93,0.98,0.95), smoothstep(0.62, 0.68, a) * 0.85);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const y = p.y - 19, rows: P[][] = [];
  const half = (c.land - c.s - c.len) / 2 + 4;
  // Along the canyon, then over the edge in a curve.
  const course: [number, number][] = [[-62, 0], [-30, 0], [0, 0], [30, 0], [44, 0], [48, -1], [50.5, -4], [52, -12], [53, -30], [53.5, -52]];
  let v = 0;
  course.forEach(([l, dy], i) => {
    if (i) v += Math.hypot(l - course[i - 1][0], dy - course[i - 1][1]) / 5;
    rows.push([-1, 0, 1].map((k) => ({
      x: p.x + p.rx * l * out + p.tx * half * k, y: y + dy, z: p.z + p.rz * l * out + p.tz * half * k, u: k * half / 5, v,
    })));
  });
  group.add(new THREE.Mesh(strip(rows), mat));
}

/** Bouncy mushrooms sunk into the road. */
function trampolines(track: Track, group: THREE.Group) {
  const cap = new Sculpt().use('cap').lathe(C.lemon, [[BOING_RADIUS, 0], [BOING_RADIUS + 0.1, 0.2], [2.1, 0.66], [1.1, 0.92], [0.02, 1.0]], {}, 30);
  cap.ring(C.coral, BOING_RADIUS, 0.24, [0, 0.14, 0], [Math.PI / 2, 0, 0], 1, 34);
  for (let i = 0; i < 7; i++) cap.ball(C.coral, i ? 0.4 : 0.6, i ? [Math.cos(i * 1.047) * 1.6, 0.8, Math.sin(i * 1.047) * 1.6] : [0, 1, 0], [1, 0.3, 1], 12);
  const geo = cap.build(), mat = toon();
  return track.def.boings.map((b) => {
    const p = track.place(b.s, b.l);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(p.x, p.y, p.z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return { mesh, q: 0, v: 0 };
  });
}

// ---- Land ----

interface Ground { y: number; gap: number }
type Land = (x: number, z: number) => Ground;

function insideTest(track: Track) {
  const P = track.main.samples.filter((_, i) => i % 3 === 0);
  return (x: number, z: number) => {
    let wind = 0;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const a = P[j], b = P[i];
      if (a.z > z === b.z > z) continue;
      if (x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) wind += b.z > a.z ? 1 : -1;
    }
    return wind !== 0;
  };
}

function groundAt(track: Track, inside: (x: number, z: number) => boolean): Land {
  const pts: { x: number; y: number; z: number; r: number; deck: boolean }[] = [];
  track.main.samples.forEach((m, i) => {
    if (i % 2) return;
    const s = i * track.main.step;
    const deck = track.onBridge(s);
    pts.push({ x: m.x, y: m.y, z: m.z, r: m.hw + (deck ? 2 : 6 + Math.min(m.gl, m.gr) * 0.25), deck });
  });
  track.cut.samples.forEach((m) => pts.push({ x: m.x, y: m.y, z: m.z, r: m.hw + 1.2, deck: false }));
  const c = track.def.canyon, lip = c.s + c.len;
  const mid = track.main.at((lip + c.land) / 2);
  return (x, z) => {
    let gap = 1e9, solid = 1e9, sum = 0, w = 0;
    for (const p of pts) {
      const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
      const d = Math.sqrt(d2) - p.r;
      if (d < gap) gap = d;
      if (p.deck) continue;
      if (d < solid) solid = d;
      const k = 1 / (d2 + 1) ** 2.5;
      sum += p.y * k;
      w += k;
    }
    const base = sum / w;
    const roll = Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.036) + 0.6 * Math.sin((x + z) * 0.021);
    let y: number;
    if (inside(x, z)) {
      y = base - 1.2 + smooth(3, 38, solid) * (6 + 8 * (roll + 0.9)) * smooth(0, 14, gap + 4);
    } else {
      const hills = smooth(3, 20, solid) * (1 - smooth(24, 46, solid));
      const drop = smooth(28, 66, solid + roll * 7);
      y = base - 1.2 + hills * (4 + 4 * roll) * smooth(0, 14, gap + 4) - drop * drop * 80;
    }
    // Carve the canyon straight across the road.
    const f = (x - mid.x) * mid.tx + (z - mid.z) * mid.tz, l = Math.abs((x - mid.x) * mid.rx + (z - mid.z) * mid.rz);
    const half = (c.land - lip) / 2;
    const carve = (1 - smooth(half - 9, half - 1, Math.abs(f) + Math.sin(l * 0.2) * 1.5)) * (1 - smooth(62, 88, l));
    if (carve > 0) y = lerp(y, Math.min(y, mid.y - 27), carve);
    return { y, gap };
  };
}

function terrain(track: Track, group: THREE.Group): Land {
  const raw = groundAt(track, insideTest(track));
  const xs = track.main.samples.map((s) => s.x), zs = track.main.samples.map((s) => s.z);
  const x0 = Math.min(...xs) - 100, x1 = Math.max(...xs) + 100, z0 = Math.min(...zs) - 100, z1 = Math.max(...zs) + 100;
  const cell = 4;
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const pos: number[] = [], hill: number[] = [], gaps: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      const g = raw(x, z);
      pos.push(x, Math.max(g.y, CLOUD_SEA - 14), z);
      gaps.push(g.gap);
      hill.push(smooth(5, 16, g.gap));
    }
  }
  // Tiles of land, so the parts behind the camera are skipped.
  const mat = landMaterial();
  const tile = 32;
  const normals = new THREE.BufferGeometry();
  normals.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const all: number[] = [];
  const quad = (i: number, j: number) => {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    return Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) < CLOUD_SEA - 8 ? [] : [a, c, b, b, c, d];
  };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) all.push(...quad(i, j));
  normals.setIndex(all);
  normals.computeVertexNormals();
  const N = normals.attributes.normal;
  for (let tj = 0; tj < nz; tj += tile) {
    for (let ti = 0; ti < nx; ti += tile) {
      const map = new Map<number, number>(), p: number[] = [], n: number[] = [], h: number[] = [], idx: number[] = [];
      for (let j = tj; j < Math.min(nz, tj + tile); j++) for (let i = ti; i < Math.min(nx, ti + tile); i++) for (const v of quad(i, j)) {
        let at = map.get(v);
        if (at === undefined) {
          at = map.size;
          map.set(v, at);
          p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
          n.push(N.getX(v), N.getY(v), N.getZ(v));
          h.push(hill[v]);
        }
        idx.push(at);
      }
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      g.setAttribute('hill', new THREE.Float32BufferAttribute(h, 1));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      group.add(m);
    }
  }
  return (x, z) => {
    const fx = clamp((x - x0) / cell, 0, nx - 0.001), fz = clamp((z - z0) / cell, 0, nz - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz), a = j * (nx + 1) + i, b = a + nx + 1;
    const mix = (f: (k: number) => number) => lerp(lerp(f(a), f(a + 1), fx - i), lerp(f(b), f(b + 1), fx - i), fz - j);
    return { y: mix((k) => pos[k * 3 + 1]), gap: mix((k) => gaps[k]) };
  };
}

// ---- Props ----

interface Spot { x: number; y: number; z: number; s: number; r: number; lean?: number }

/** Instanced copies, grouped by area. Areas further than `reach` are not drawn. Use -1 for far-off things in big groups. */
function scatter(group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], reach = 0, shadow = true) {
  const size = reach < 0 ? 420 : reach && reach < 150 ? 60 : 120;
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

function scenery(track: Track, group: THREE.Group, rng: Rng, land: Land) {
  const fine = new THREE.IcosahedronGeometry(1, 2), rough = new THREE.IcosahedronGeometry(1, 1);
  const smoothBlob = (s: Sculpt, col: string, p: V3, sc: V3, geo: THREE.BufferGeometry = fine) => s.add(geo, col, { p, s: sc });
  const { def, main } = track;
  const L = track.length;
  const noProps = (s: number, room: number) => track.onBridge(s) || (s > def.tunnel.from - room && s < def.tunnel.to + room) || (s > def.canyon.s - 4 && s < def.canyon.land + 4);

  // Hedge of puffballs that doubles as the bouncy edge of the track.
  const puff = (a: string, b: string) => {
    const s = new Sculpt().use('leaf');
    smoothBlob(s, a, [0, 0.55, 0], [1.2, 1.05, 1.2], rough);
    smoothBlob(s, b, [0.6, 1.05, 0.15], [0.58, 0.52, 0.58], rough);
    return s.build();
  };
  const hedge: Spot[][] = [[], [], []];
  let n = 0;
  const wallRow = (path: typeof main, from: number, to: number, isCut: boolean) => {
    for (const side of [-1, 1]) {
      let s = from;
      while (s < to) {
        const p = path.at(s);
        const w = p.hw + (side > 0 ? p.gr : p.gl) + 1.3;
        // Tighter spacing on the outside of a bend keeps the row even.
        s += 2.5 / Math.max(0.35, 1 - p.k * side * w);
        if (!isCut && noProps(s, 0)) continue;
        const x = p.x + p.rx * w * side, z = p.z + p.rz * w * side;
        const hintAt = isCut ? -1 : Math.round(mod(s, L) / main.step);
        if (track.locate(x, z, hintAt).out < 0.75) continue;
        const spot = { x, y: p.y - 0.2, z, s: rng.range(0.85, 1.3), r: rng.range(0, 6.28) };
        hedge[n++ % 9 === 0 ? 2 : n % 2].push(spot);
      }
    }
  };
  wallRow(main, 0, L, false);
  wallRow(track.cut, 8, track.cut.length - 8, true);
  scatter(group, puff(C.greenDark, C.green), wobbly(0.03, 0.22), hedge[0], 260);
  scatter(group, puff(C.green, C.greenLight), wobbly(0.03, 0.22), hedge[1], 260);

  const mushroom = (cap: string, rim: string) => {
    const s = new Sculpt().use('cap');
    s.lathe(C.cream, [[0.42, 0], [0.3, 0.3], [0.24, 0.8], [0.28, 1.25], [0.02, 1.3]], { r: [0, 0, 0.06] }, 12);
    s.lathe(cap, [[0.02, 2.1], [0.5, 2.02], [0.95, 1.72], [1.2, 1.28], [1.16, 1.12], [0.9, 1.1], [0.02, 1.2]], { p: [-0.08, 0, 0], r: [0.05, 0, 0.1] }, 18);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05, r = i % 2 ? 0.85 : 0.5;
      s.ball(rim, i % 2 ? 0.17 : 0.2, [-0.12 + Math.cos(a) * r, i % 2 ? 1.78 : 2.0, Math.sin(a) * r], [1, 0.6, 1], 8);
    }
    return s.build();
  };
  const spiralTree = (a: string, b: string) => {
    const s = new Sculpt().use('bark');
    s.tube(C.nut, [[0, 0, 0], [0.15, 0.9, 0], [-0.05, 1.8, 0.05], [0, 2.6, 0]], 0.24, 10, 8);
    s.use('leaf');
    const turns = 5.2, H = 5.2;
    let prev: [number, number, number][] = [];
    for (let i = 0; i <= 78; i++) {
      const t = i / 78, a2 = t * turns * 6.283, r = 1.75 * Math.pow(1 - t, 0.85);
      prev.push([Math.cos(a2) * r * 0.62 + Math.sin(t * 5) * 0.3, 1.9 + t * H, Math.sin(a2) * r * 0.62]);
    }
    for (let k = 0; k < 6; k++) {
      const seg = prev.slice(k * 13, k * 13 + 14);
      s.tube(k % 2 ? a : b, seg, 0.72 - k * 0.1, 13, 6);
    }
    s.ball(C.lemon, 0.34, [prev[78][0], prev[78][1] + 0.1, 0], 1, 10);
    return s.build();
  };
  const puffTree = (a: string, b: string) => {
    const s = new Sculpt().use('bark');
    s.tube(C.nut, [[0, 0, 0], [-0.25, 1.3, 0], [0.2, 2.5, 0]], 0.2, 8, 8);
    s.use('leaf');
    smoothBlob(s, a, [0.2, 3.5, 0], [1.6, 1.4, 1.6]);
    smoothBlob(s, b, [-0.8, 2.9, 0.4], [0.85, 0.75, 0.85]);
    smoothBlob(s, b, [1.1, 4.3, -0.2], [0.75, 0.7, 0.75]);
    return s.build();
  };
  const tower = (a: string, b: string, roof: string) => {
    const s = new Sculpt().use('brick');
    const rings: [number, number][] = [];
    for (let i = 0; i <= 14; i++) rings.push([2.0 + Math.sin(i * 1.4) * 0.12 + (i / 14) * 0.95, i * 0.95]);
    for (let i = 0; i < 14; i++) s.lathe(i % 2 ? a : b, [rings[i], rings[i + 1]], {}, 20);
    s.lathe(C.cream, [[2.9, 13.2], [3.35, 13.3], [3.4, 13.8], [2.9, 13.9]], {}, 20);
    s.use('feather').lathe(roof, [[0.02, 19.6], [0.25, 19.1], [0.9, 16.8], [2.2, 14.8], [3.7, 13.7], [3.5, 13.5], [0.02, 13.6]], {}, 20);
    s.use('paint').ball(C.lemon, 0.5, [0, 19.8, 0]);
    for (const [y, t] of [[4, 0.2], [8, 1.1], [11, -0.5], [6.4, 3.0], [10, 3.7]] as const) {
      const r = 2.15 + (y / 14) * 0.9;
      s.ring(C.cream, 0.62, 0.16, [Math.sin(t) * r, y, Math.cos(t) * r], [0, t, 0]);
      s.ball(C.ink, 0.58, [Math.sin(t) * r * 0.97, y, Math.cos(t) * r * 0.97], [1, 1, 0.3], 14, [0, t, 0]);
    }
    s.use('plank').lathe(C.nut, [[0.95, 0], [0.95, 1.6], [0.5, 2.4], [0.02, 2.6]], { p: [0, 0, 1.35] }, 14);
    return s.build();
  };
  const beanstalk = () => {
    const s = new Sculpt().use('bark');
    const P: [number, number, number][] = [];
    for (let i = 0; i <= 26; i++) { const t = i / 26; P.push([Math.cos(t * 11) * 2.2 * (1 - t * 0.4), t * 48 - 2, Math.sin(t * 11) * 2.2 * (1 - t * 0.4)]); }
    s.tube(C.green, P, 0.95, 110, 10);
    s.tube(C.greenDark, P.map(([x, y, z]) => [-x * 0.8, y, -z * 0.8]), 0.6, 110, 8);
    s.use('leaf');
    for (let i = 2; i < 25; i += 2) {
      const [x, y, z] = P[i], a = i * 2.1;
      s.ball(i % 4 ? C.greenLight : C.green, 1.9, [x + Math.cos(a) * 2, y, z + Math.sin(a) * 2], [1, 0.18, 0.62], 12, [0, -a, 0.35]);
    }
    return s.build();
  };
  const flower = (c: string) => {
    const s = new Sculpt();
    s.pill(C.greenDark, 0.05, 0.6, [0, 0.3, 0], [0, 0, 0.08], 5);
    for (let i = 0; i < 5; i++) s.ball(c, 0.17, [Math.cos(i * 1.257) * 0.2, 0.72, Math.sin(i * 1.257) * 0.2], [1, 0.55, 1], 6);
    s.ball(C.lemon, 0.13, [0, 0.78, 0], 1, 6);
    return s.build();
  };
  const critter = (c: string, d: string) => {
    const s = new Sculpt().use('fur');
    s.ball(c, 0.5, [0, 0.55, 0], [1, 1.1, 0.95], 12);
    for (const k of [-1, 1]) {
      s.ball(d, 0.14, [k * 0.28, 1.1, 0], 1, 8);
      s.ball(C.cream, 0.14, [k * 0.17, 0.75, 0.42], [1, 1.1, 0.5], 8);
      s.ball(C.ink, 0.07, [k * 0.17, 0.75, 0.5], 1, 6);
      s.pill(d, 0.09, 0.35, [k * 0.56, 0.95, 0], [0, 0, k * -0.6], 6);
    }
    s.ball(C.ink, 0.13, [0, 0.47, 0.45], [1.2, 0.7, 0.4], 8);
    return s.build();
  };

  // Place things near the road, keeping them off it.
  const taken = new Map<string, { x: number; z: number; r: number }[]>();
  const cellKey = (x: number, z: number) => `${Math.floor(x / 12)},${Math.floor(z / 12)}`;
  const free = (x: number, z: number, room: number) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const q of taken.get(cellKey(x + i * 12, z + j * 12)) ?? []) if (Math.hypot(q.x - x, q.z - z) < q.r + room) return false;
    }
    return true;
  };
  const take = (x: number, z: number, r: number) => {
    const k = cellKey(x, z);
    taken.set(k, [...(taken.get(k) ?? []), { x, z, r }]);
  };
  const near = (count: number, lo: number, hi: number, size: [number, number], room: number, sink = 0.2) => {
    const out: Spot[] = [];
    for (let t = 0; t < count * 14 && out.length < count; t++) {
      const s = rng.range(0, L), side = rng.next() < 0.5 ? -1 : 1;
      if (noProps(s, 6)) continue;
      const p = main.at(s);
      const d = p.hw + (side > 0 ? p.gr : p.gl) + rng.range(lo, hi);
      const x = p.x + p.rx * d * side, z = p.z + p.rz * d * side;
      const g = land(x, z);
      const steep = Math.abs(land(x + 2, z).y - g.y) + Math.abs(land(x, z + 2).y - g.y);
      if (g.gap < lo * 0.8 + 4 || g.y < p.y - 14 || steep > 2.6 || !free(x, z, room)) continue;
      take(x, z, room);
      out.push({ x, y: g.y - sink, z, s: rng.range(...size), r: rng.range(0, 6.28), lean: rng.range(-0.1, 0.1) });
    }
    return out;
  };

  const stalks: Spot[] = [];
  for (const [x, z] of [[105, 175], [48, 40], [300, 130], [450, 150], [445, 20], [150, 20]]) {
    const g = land(x, z);
    if (g.gap < 8) continue;
    stalks.push({ x, y: g.y, z, s: rng.range(1.1, 1.5), r: rng.range(0, 6) });
    take(x, z, 10);
  }
  scatter(group, beanstalk(), wobbly(0.00025, 0), stalks);
  const towers = near(22, 13, 34, [1, 1.7], 9, 1.4);
  towers.forEach((t) => (t.lean = rng.range(0.1, 0.22)));
  scatter(group, tower(C.cream, C.coral, C.teal), wobbly(0.0004, 0), towers.slice(0, 8));
  scatter(group, tower(C.cream, C.lilac, C.coral), wobbly(0.0004, 0), towers.slice(8, 16));
  scatter(group, tower(C.lemon, C.tangerine, C.lilacDark), wobbly(0.0004, 0), towers.slice(16));
  const small = 280, mid = 420;
  const giants = (k: number) => near(k, 9, 26, [4, 7.5], 7);
  scatter(group, mushroom(C.coral, C.cream), wobbly(0.004, 0.22), [...near(50, 3.4, 9, [1.1, 2.2], 2.4), ...hedge[2]], small);
  scatter(group, mushroom(C.lemon, C.coral), wobbly(0.004, 0.22), near(40, 3.4, 10, [1, 2], 2.4), small);
  scatter(group, mushroom(C.lilac, C.cream), wobbly(0.004, 0.22), near(40, 3.4, 10, [1, 2], 2.4), small);
  scatter(group, mushroom(C.coral, C.cream), wobbly(0.001, 0.06), giants(12));
  scatter(group, mushroom(C.lemon, C.coral), wobbly(0.001, 0.06), giants(9));
  scatter(group, mushroom(C.lilac, C.cream), wobbly(0.001, 0.06), giants(9));
  scatter(group, spiralTree(C.green, C.greenLight), wobbly(0.004, 0.05), near(90, 5, 34, [1.1, 2.1], 3.6), mid);
  scatter(group, spiralTree(C.teal, '#7FE3D8'), wobbly(0.004, 0.05), near(46, 5, 32, [1.1, 2], 3.6), mid);
  scatter(group, puffTree('#FF9FB0', '#FFC2CB'), wobbly(0.004, 0.07), near(60, 5, 34, [1.1, 2.2], 3.2), mid);
  scatter(group, puffTree(C.lemon, '#FFE98A'), wobbly(0.004, 0.07), near(50, 5, 34, [1.1, 2], 3.2), mid);
  for (const c of [C.coral, C.cream, C.lilac]) scatter(group, flower(c), wobbly(0.05, 0.1), near(150, 2.6, 10, [1, 1.7], 0.3, 0.05), 110, false);

  // Boulders for the canyon and the hills.
  const boulder = new Sculpt().use('rock');
  boulder.add(new THREE.IcosahedronGeometry(1, 1), '#C98F6C', { s: [1.3, 0.9, 1.1] }).add(new THREE.IcosahedronGeometry(1, 1), '#D9A47C', { p: [0.9, -0.2, 0.5], s: [0.7, 0.55, 0.7] });
  scatter(group, boulder.build(), toon(), near(60, 3.4, 26, [0.7, 2.6], 1.6, 0.3), small);

  // Tufts of long grass along the verge.
  const tuft = new Sculpt().use('grass');
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, r = 0.16;
    tuft.add(new THREE.ConeGeometry(0.085, 0.75 + (i % 3) * 0.2, 4), i % 2 ? '#7FD98A' : '#5CC072', { p: [Math.cos(a) * r, 0.33, Math.sin(a) * r], r: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] });
  }
  const tufts: Spot[] = [];
  for (let i = 0; i < 5200; i++) {
    const s = rng.range(0, L), side = rng.next() < 0.5 ? -1 : 1;
    if (noProps(s, 0) || (s > def.shortcut.from - 10 && s < def.shortcut.to + 10)) continue;
    const p = main.at(s), w = side > 0 ? p.gr : p.gl;
    const l = (p.hw + 1.9 + Math.pow(rng.next(), 0.7) * (w - 2.2)) * side;
    if (w < 3) continue;
    tufts.push({ x: p.x + p.rx * l, y: p.y + track.rampHeight(s, l) - 0.06, z: p.z + p.rz * l, s: rng.range(0.7, 1.35), r: rng.range(0, 6.28) });
  }
  scatter(group, tuft.build(), wobbly(0.12, 0), tufts, 95, false);

  // A cheering crowd by the start, the ramps and the canyon.
  const crowd: Spot[][] = [[], [], []];
  for (const c of [2, ...def.ramps.map((r) => r.s + 14), def.canyon.s - 22, def.canyon.land + 26, 2240]) {
    for (let i = 0; i < 34; i++) {
      const s = c + rng.range(-18, 18), side = i % 2 ? 1 : -1;
      const p = main.at(mod(s, L));
      const w = p.hw + (side > 0 ? p.gr : p.gl) + rng.range(2.8, 5.4);
      const x = p.x + p.rx * w * side, z = p.z + p.rz * w * side;
      crowd[i % 3].push({ x, y: Math.max(land(x, z).y, p.y - 1), z, s: rng.range(1, 1.5), r: Math.atan2(-p.rx * side, -p.rz * side) });
    }
  }
  scatter(group, critter(C.lemon, C.tangerine), wobbly(0, 0.45), crowd[0], 200);
  scatter(group, critter(C.lilac, C.lilacDark), wobbly(0, 0.45), crowd[1], 200);
  scatter(group, critter(C.coral, C.coralDark), wobbly(0, 0.45), crowd[2], 200);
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

function sky(group: THREE.Group, rng: Rng, land: Land) {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1200, 24, 16),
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
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, 6.28), d = rng.range(520, 820);
    clouds.push({ x: CENTRE.x + Math.cos(a) * d, y: rng.range(70, 230), z: CENTRE.z + Math.sin(a) * d, s: rng.range(20, 46), r: -a + Math.PI / 2 });
  }
  scatter(group, cloud(2), mat, clouds, -1, false);
  // The soft sea of cloud the island floats on, kept out from under the grass.
  const sea: Spot[] = [];
  for (let i = 0; i < 260; i++) {
    const a = rng.range(0, 6.28), d = rng.range(200, 760);
    const x = CENTRE.x + Math.cos(a) * d * 1.05, z = CENTRE.z + Math.sin(a) * d, s = rng.range(22, 50);
    if (Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => land(x + Math.cos(k * 0.785) * s * 2, z + Math.sin(k * 0.785) * s * 2).gap), land(x, z).gap) < 52) continue;
    sea.push({ x, y: CLOUD_SEA + rng.range(-9, -1), z, s, r: rng.range(0, 6.28) });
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
  for (const [a, d, y, s] of [[0.3, 520, 30, 4], [1.4, 500, 60, 4.6], [2.5, 520, 20, 3.6], [3.5, 560, 55, 5], [4.7, 460, 34, 3.8], [5.6, 540, 70, 4.4]] as const) {
    far.push({ x: CENTRE.x + Math.cos(a) * d, y, z: CENTRE.z + Math.sin(a) * d, s, r: a });
  }
  scatter(group, isle.build(), toon({ vertexColors: true, fog: true }), far, -1, false);
}

export function minimapPath(track: Track) {
  const S = track.main.samples;
  const xs = S.map((s) => -s.x), zs = S.map((s) => -s.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const k = 100 / Math.max(x1 - x0, z1 - z0);
  const ox = (100 - (x1 - x0) * k) / 2, oz = (100 - (z1 - z0) * k) / 2;
  const map = (x: number, z: number): [number, number] => [(-x - x0) * k + ox, (-z - z0) * k + oz];
  return { map, d: 'M' + S.filter((_, i) => i % 3 === 0).map((s) => map(s.x, s.z).map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z' };
}
