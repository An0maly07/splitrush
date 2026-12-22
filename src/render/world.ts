import * as THREE from 'three';
import { Rng, mod, smooth } from '../sim/math';
import { PAD_HALF, PAD_LEN, type Track } from '../sim/track';
import { C, Sculpt, canvasTexture, toon, wobbly } from './toon';

export interface World {
  group: THREE.Group;
  update(time: number): void;
}

const CLOUD_SEA = -26;

export function buildWorld(track: Track): World {
  const group = new THREE.Group();
  const rng = new Rng(20);
  const inside = insideTest(track);
  const pads = roadMeshes(track, group);
  const land = terrain(track, group, inside);
  scenery(track, group, rng, land, inside);
  const balloons = arch(track, group);
  sky(group, rng);
  return {
    group,
    update(time) {
      pads.offset.y = -time * 1.6;
      balloons.forEach((b, i) => { b.position.y += Math.sin(time * 1.7 + i) * 0.0016; b.rotation.z = Math.sin(time * 1.2 + i * 2) * 0.05; });
    },
  };
}

// ---- Road ----

/** Strip of quads across the road. Each row lists points from left to right. */
function strip(rows: { x: number; y: number; z: number; u: number; v: number }[][]) {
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

function roadMeshes(track: Track, group: THREE.Group) {
  const L = track.length;
  const main = track.main;
  const stops = new Set<number>();
  for (let s = 0; s < L; s += 2) stops.add(s);
  for (const r of track.def.ramps) {
    for (let d = 0; d < r.len; d += 1) stops.add(r.s + d);
    stops.add(r.s + r.len - 0.01);
    stops.add(r.s + r.len + 0.01);
  }
  const S = [...stops].sort((a, b) => a - b);
  S.push(L);

  const row = (s: number, ls: number[], lift: number, tile: number, height?: (x: number, z: number, y: number, l: number) => number) => {
    const p = main.at(mod(s, L));
    return ls.map((l, i) => {
      const x = p.x + p.rx * l, z = p.z + p.rz * l;
      const y = p.y + track.rampHeight(mod(s, L), l);
      return { x, y: (height ? height(x, z, y, l) : y) + lift, z, u: i / (ls.length - 1), v: s / tile };
    });
  };

  const roadTex = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#B9ABDC'; c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#C6BAE4'; c.fillRect(0, 0, 256, 128);
    c.fillStyle = 'rgba(255,248,231,.35)';
    for (const x of [82, 166]) for (let y = 14; y < 256; y += 64) { c.beginPath(); c.roundRect(x, y, 7, 34, 4); c.fill(); }
  });
  const road = new THREE.Mesh(
    strip(S.map((s) => { const h = main.at(mod(s, L)).hw; return row(s, [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((k) => k * h), 0, 16); })),
    toon({ map: roadTex }),
  );

  const kerbTex = canvasTexture(8, 64, (c) => {
    c.fillStyle = C.coral; c.fillRect(0, 0, 8, 32);
    c.fillStyle = C.cream; c.fillRect(0, 32, 8, 32);
  });
  kerbTex.magFilter = THREE.NearestFilter;
  const kerb = toon({ map: kerbTex });
  const grassTex = canvasTexture(64, 256, (c) => {
    c.fillStyle = '#7DD486'; c.fillRect(0, 0, 64, 256);
    c.fillStyle = '#90DF8C'; c.fillRect(0, 0, 64, 128);
  });
  const grass = toon({ map: grassTex });

  const a = track.def.shortcut.from - 25, b = track.def.shortcut.to + 25;
  const parts: THREE.Mesh[] = [road];
  for (const side of [-1, 1]) {
    const kerbRows = S.map((s) => {
      const h = main.at(mod(s, L)).hw;
      const ls = [h - 0.15, h + 0.1, h + 0.75, h + 0.95].map((v) => v * side);
      const r = row(s, side > 0 ? ls : ls.reverse(), 0.02, 4);
      r[1].y += 0.12; r[2].y += 0.12;
      return r;
    });
    const grassRows = S.map((s) => {
      const p = main.at(mod(s, L));
      const w = side > 0 ? p.gr : p.gl;
      const ls = [0.5, w * 0.35, w * 0.7, w + 0.2, w + 2.6].map((v) => (p.hw + v) * side);
      const hint = Math.round(mod(s, L) / main.step);
      const r = row(s, side > 0 ? ls : ls.reverse(), -0.02, 14, (x, z, y) => (s > a && s < b ? track.locate(x, z, hint).y : y));
      r[side > 0 ? 4 : 0].y -= 2.2;
      return r;
    });
    parts.push(new THREE.Mesh(strip(kerbRows), kerb), new THREE.Mesh(strip(grassRows), grass));
  }

  // Shortcut path through the hill.
  const cutTex = canvasTexture(64, 128, (c) => {
    c.fillStyle = '#F2C46B'; c.fillRect(0, 0, 64, 128);
    c.fillStyle = '#F7D58C'; c.fillRect(0, 0, 64, 64);
  });
  const cutRows = [];
  let hint = -1;
  for (let s = 8; s <= track.cut.length - 8; s += 1.5) {
    const p = track.cut.at(s);
    const spot = track.locate(p.x, p.z, hint);
    hint = spot.hint;
    if (spot.surface === 'road') continue;
    const w = p.hw + p.gl;
    cutRows.push([-w - 2.4, -w, -w * 0.5, 0, w * 0.5, w, w + 2.4].map((l, i) => {
      const x = p.x + p.rx * l, z = p.z + p.rz * l;
      const edge = i === 0 || i === 6;
      const y = (edge ? p.y - 1.6 : track.locate(x, z, hint).y) + 0.04;
      return { x, y, z, u: i / 6, v: s / 8 };
    }));
  }
  parts.push(new THREE.Mesh(strip(cutRows), toon({ map: cutTex })));

  // Boost pads scroll forward. Ramps get chunky arrows.
  const padTex = canvasTexture(128, 128, (c) => {
    c.fillStyle = C.green; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = C.cream; c.lineWidth = 24; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(22, 88); c.lineTo(64, 42); c.lineTo(106, 88); c.stroke();
  });
  const padMat = toon({ map: padTex, emissive: C.green, emissiveIntensity: 0.25 });
  const decal = (s0: number, len: number, l: number, half: number, tile: number, lift: number) => {
    const rows = [];
    for (let d = 0; d <= len + 0.001; d += len / 8) {
      const s = s0 + Math.min(d, len - 0.02);
      const r = row(s, [-half, 0, half].map((k) => l + k), lift, 1);
      r.forEach((p) => (p.v = d / tile));
      rows.push(r);
    }
    return strip(rows);
  };
  for (const p of track.def.pads) {
    const rim = new THREE.Mesh(decal(p.s - 0.25, PAD_LEN + 0.5, p.l, PAD_HALF + 0.25, 4, 0.04), toon({ color: C.ink }));
    parts.push(rim, new THREE.Mesh(decal(p.s, PAD_LEN, p.l, PAD_HALF, 3.5, 0.07), padMat));
  }
  const rampTex = canvasTexture(256, 128, (c) => {
    c.fillStyle = C.tangerine; c.fillRect(0, 0, 256, 128);
    c.fillStyle = C.lemon;
    for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(i * 64 + 8, 110); c.lineTo(i * 64 + 32, 30); c.lineTo(i * 64 + 56, 110); c.fill(); }
  });
  for (const r of track.def.ramps) {
    const hw = main.at(r.s).hw;
    parts.push(new THREE.Mesh(decal(r.s, r.len, 0, hw - 0.2, 4.5, 0.05), toon({ map: rampTex })));
    const lip = main.at(r.s + r.len);
    const pole = new Sculpt().pill(C.coral, 0.22, hw * 2 - 0.4, [0, 0, 0], [0, 0, Math.PI / 2]).build();
    const m = new THREE.Mesh(pole, toon());
    m.position.set(lip.x, lip.y + r.h, lip.z);
    m.rotation.y = Math.atan2(lip.tx, lip.tz);
    parts.push(m);
  }

  // Chequered line.
  const check = canvasTexture(256, 64, (c) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? C.ink : C.cream; c.fillRect(i * 16, j * 16, 16, 16); }
  });
  parts.push(new THREE.Mesh(decal(0.01, 3.4, 0, main.at(0).hw - 0.15, 3.4, 0.03), toon({ map: check })));

  for (const m of parts) { m.receiveShadow = true; group.add(m); }
  return padTex;
}

// ---- Land ----

function insideTest(track: Track) {
  const P = track.main.samples.filter((_, i) => i % 3 === 0);
  return (x: number, z: number) => {
    let hit = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      if (P[i].z > z !== P[j].z > z && x < ((P[j].x - P[i].x) * (z - P[i].z)) / (P[j].z - P[i].z) + P[i].x) hit = !hit;
    }
    return hit;
  };
}

interface Ground { y: number; gap: number }
type Land = (x: number, z: number) => Ground;

function makeLand(track: Track, inside: (x: number, z: number) => boolean): Land {
  return (x, z) => {
    const m = track.main.project(x, z);
    const p = track.main.at(m.s);
    const dMain = Math.hypot(x - p.x, z - p.z) - (p.hw + (m.l > 0 ? p.gr : p.gl));
    const c = track.cut.project(x, z);
    const q = track.cut.at(c.s);
    const dCut = Math.hypot(x - q.x, z - q.z) - (q.hw + q.gl);
    const gap = Math.min(dMain, dCut);
    const wm = 1 / Math.max(0.5, dMain) ** 2, wc = 1 / Math.max(0.5, dCut) ** 2;
    const base = (p.y * wm + q.y * wc) / (wm + wc);
    const roll = Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.052) + 0.6 * Math.sin((x + z) * 0.03);
    if (inside(x, z)) {
      const up = smooth(2, 30, gap);
      return { y: base - 1.1 + up * (5 + 6.5 * (roll + 0.9)), gap };
    }
    const up = smooth(2, 16, gap) * (1 - smooth(20, 40, gap));
    const drop = smooth(24, 58, gap + roll * 6);
    return { y: base - 1.1 + up * (3 + 3 * roll) - drop * drop * 60, gap };
  };
}

function terrain(track: Track, group: THREE.Group, inside: (x: number, z: number) => boolean) {
  const land = makeLand(track, inside);
  const xs = track.main.samples.map((s) => s.x), zs = track.main.samples.map((s) => s.z);
  const x0 = Math.min(...xs) - 78, x1 = Math.max(...xs) + 78, z0 = Math.min(...zs) - 78, z1 = Math.max(...zs) + 78;
  const cell = 4;
  const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell);
  const pos: number[] = [], idx: number[] = [], hill: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      const g = land(x, z);
      pos.push(x, Math.max(g.y, CLOUD_SEA - 12), z);
      hill.push(smooth(3, 14, g.gap));
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      if (Math.max(pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1], pos[d * 3 + 1]) < CLOUD_SEA - 6) continue;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('hill', new THREE.Float32BufferAttribute(hill, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = toon({ color: '#ffffff' });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float hill;\nvarying float vHill;\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHill = hill; vW = position;');
    const col = (h: string) => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHill;\nvarying vec3 vW;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wave = vW.y * 1.15 + sin(vW.x * 0.11) * 0.9 + cos(vW.z * 0.13) * 0.9;
        float band = smoothstep(-0.06, 0.06, sin(wave * 1.35));
        vec3 meadow = ${col('#74CF80')};
        vec3 striped = mix(${col('#5FC274')}, ${col('#B4E67F')}, band);
        diffuseColor.rgb = mix(meadow, striped, step(0.35, vHill));
        diffuseColor.rgb = mix(${col('#C9895C')}, diffuseColor.rgb, smoothstep(-9.0, -5.0, vW.y + sin(vW.x * 0.3) * 1.2 + sin(vW.z * 0.24) * 1.2));`);
  };
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  group.add(m);
  return land;
}

// ---- Props ----

interface Spot { x: number; y: number; z: number; s: number; r: number; lean?: number }

/** Instanced copies, grouped by area so off-screen ones are skipped. */
function scatter(group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], shadow = true) {
  const cells = new Map<string, Spot[]>();
  for (const s of spots) {
    const k = `${Math.floor(s.x / 110)},${Math.floor(s.z / 110)}`;
    cells.set(k, [...(cells.get(k) ?? []), s]);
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
    m.receiveShadow = false;
    m.computeBoundingSphere();
    group.add(m);
  }
}

function scenery(track: Track, group: THREE.Group, rng: Rng, land: Land, inside: (x: number, z: number) => boolean) {
  const fine = new THREE.IcosahedronGeometry(1, 2), rough = new THREE.IcosahedronGeometry(1, 1);
  const smoothBlob = (s: Sculpt, col: string, p: [number, number, number], sc: [number, number, number], geo: THREE.BufferGeometry = fine) => s.add(geo, col, { p, s: sc });

  // Hedge of puffballs that doubles as the bouncy edge of the track.
  const puff = (a: string, b: string) => {
    const s = new Sculpt();
    smoothBlob(s, a, [0, 0.5, 0], [1.05, 0.95, 1.05], rough);
    smoothBlob(s, b, [0.55, 0.95, 0.15], [0.5, 0.45, 0.5], rough);
    return s.build();
  };
  const hedge: Spot[][] = [[], [], []];
  let n = 0;
  const wallRow = (path: typeof track.main, from: number, to: number, isCut: boolean) => {
    for (const side of [-1, 1]) {
      let s = from;
      while (s < to) {
        const p = path.at(s);
        const w = p.hw + (side > 0 ? p.gr : p.gl) + 1.1;
        // Tighter spacing on the outside of a bend keeps the row even.
        const stretch = Math.max(0.35, 1 - p.k * side * w);
        s += 2.15 / stretch;
        const x = p.x + p.rx * w * side, z = p.z + p.rz * w * side;
        const hintAt = isCut ? -1 : Math.round(mod(s, track.length) / track.main.step);
        if (track.locate(x, z, hintAt).out < 0.75) continue;
        const spot = { x, y: p.y - 0.15, z, s: rng.range(0.85, 1.25), r: rng.range(0, 6.28) };
        hedge[n++ % 7 === 0 ? 2 : n % 2].push(spot);
      }
    }
  };
  wallRow(track.main, 0, track.length, false);
  wallRow(track.cut, 8, track.cut.length - 8, true);
  scatter(group, puff(C.greenDark, C.green), wobbly(0, 0.2), hedge[0]);
  scatter(group, puff(C.green, C.greenLight), wobbly(0, 0.2), hedge[1]);

  const mushroom = (cap: string, rim: string) => {
    const s = new Sculpt();
    s.lathe(C.cream, [[0.42, 0], [0.3, 0.3], [0.24, 0.8], [0.28, 1.25], [0.02, 1.3]], { r: [0, 0, 0.06] }, 12);
    s.lathe(cap, [[0.02, 2.1], [0.5, 2.02], [0.95, 1.72], [1.2, 1.28], [1.16, 1.12], [0.9, 1.1], [0.02, 1.2]], { p: [-0.08, 0, 0], r: [0.05, 0, 0.1] }, 18);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05, r = i % 2 ? 0.85 : 0.5;
      s.ball(rim, i % 2 ? 0.17 : 0.2, [-0.12 + Math.cos(a) * r, i % 2 ? 1.78 : 2.0, Math.sin(a) * r], [1, 0.6, 1], 8);
    }
    return s.build();
  };
  const spiralTree = (a: string, b: string) => {
    const s = new Sculpt();
    s.tube(C.nut, [[0, 0, 0], [0.15, 0.9, 0], [-0.05, 1.8, 0.05], [0, 2.6, 0]], 0.24, 10, 8);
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
    const s = new Sculpt();
    s.tube(C.nut, [[0, 0, 0], [-0.25, 1.3, 0], [0.2, 2.5, 0]], 0.2, 8, 8);
    smoothBlob(s, a, [0.2, 3.5, 0], [1.6, 1.4, 1.6]);
    smoothBlob(s, b, [-0.8, 2.9, 0.4], [0.85, 0.75, 0.85]);
    smoothBlob(s, b, [1.1, 4.3, -0.2], [0.75, 0.7, 0.75]);
    return s.build();
  };
  const tower = (a: string, b: string, roof: string) => {
    const s = new Sculpt();
    const rings: [number, number][] = [];
    for (let i = 0; i <= 14; i++) rings.push([2.0 + Math.sin(i * 1.4) * 0.12 + (i / 14) * 0.95, i * 0.95]);
    for (let i = 0; i < 14; i++) s.lathe(i % 2 ? a : b, [rings[i], rings[i + 1]], {}, 20);
    s.lathe(C.cream, [[2.9, 13.2], [3.35, 13.3], [3.4, 13.8], [2.9, 13.9]], {}, 20);
    s.lathe(roof, [[0.02, 19.6], [0.25, 19.1], [0.9, 16.8], [2.2, 14.8], [3.7, 13.7], [3.5, 13.5], [0.02, 13.6]], {}, 20);
    s.ball(C.lemon, 0.5, [0, 19.8, 0]);
    for (const [y, t] of [[4, 0.2], [8, 1.1], [11, -0.5], [6.4, 3.0], [10, 3.7]] as const) {
      const r = 2.15 + (y / 14) * 0.9;
      s.ring(C.cream, 0.62, 0.16, [Math.sin(t) * r, y, Math.cos(t) * r], [0, t, 0]);
      s.ball(C.ink, 0.58, [Math.sin(t) * r * 0.97, y, Math.cos(t) * r * 0.97], [1, 1, 0.3], 14, [0, t, 0]);
    }
    s.lathe(C.nut, [[0.95, 0], [0.95, 1.6], [0.5, 2.4], [0.02, 2.6]], { p: [0, 0, 1.35] }, 14);
    return s.build();
  };
  const beanstalk = () => {
    const s = new Sculpt();
    const P: [number, number, number][] = [];
    for (let i = 0; i <= 26; i++) { const t = i / 26; P.push([Math.cos(t * 11) * 2.2 * (1 - t * 0.4), t * 48 - 2, Math.sin(t * 11) * 2.2 * (1 - t * 0.4)]); }
    s.tube(C.green, P, 0.95, 110, 10);
    s.tube(C.greenDark, P.map(([x, y, z]) => [-x * 0.8, y, -z * 0.8]), 0.6, 110, 8);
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
    const s = new Sculpt();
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
  const taken: { x: number; z: number; r: number }[] = [];
  const near = (count: number, lo: number, hi: number, size: [number, number], room: number, sink = 0.2) => {
    const out: Spot[] = [];
    for (let t = 0; t < count * 14 && out.length < count; t++) {
      const s = rng.range(0, track.length), side = rng.next() < 0.5 ? -1 : 1;
      const p = track.main.at(s);
      const d = p.hw + (side > 0 ? p.gr : p.gl) + rng.range(lo, hi);
      const x = p.x + p.rx * d * side, z = p.z + p.rz * d * side;
      const g = land(x, z);
      if (g.gap < lo * 0.8 || g.y < -4 || taken.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + room)) continue;
      taken.push({ x, z, r: room });
      out.push({ x, y: g.y - sink, z, s: rng.range(...size), r: rng.range(0, 6.28), lean: rng.range(-0.1, 0.1) });
    }
    return out;
  };

  const stalks: Spot[] = [];
  for (const [x, z] of [[62, 60], [205, 20], [120, -20]]) {
    const g = land(x, z);
    if (!inside(x, z)) continue;
    stalks.push({ x, y: g.y, z, s: 1, r: rng.range(0, 6) });
    taken.push({ x, z, r: 9 });
  }
  scatter(group, beanstalk(), wobbly(0.00025, 0), stalks);
  const towers = near(11, 9, 22, [0.8, 1.25], 7, 1);
  towers.forEach((t) => (t.lean = rng.range(0.1, 0.22)));
  scatter(group, tower(C.cream, C.coral, C.teal), wobbly(0.0004, 0), towers.slice(0, 4));
  scatter(group, tower(C.cream, C.lilac, C.coral), wobbly(0.0004, 0), towers.slice(4, 8));
  scatter(group, tower(C.lemon, C.tangerine, C.lilacDark), wobbly(0.0004, 0), towers.slice(8));
  scatter(group, mushroom(C.coral, C.cream), wobbly(0, 0.22), [...near(34, 2.6, 7, [1, 1.9], 2.2), ...near(10, 6, 16, [3, 5], 5), ...hedge[2]]);
  scatter(group, mushroom(C.lemon, C.coral), wobbly(0, 0.22), [...near(24, 2.6, 8, [0.9, 1.7], 2.2), ...near(7, 6, 16, [2.6, 4.2], 5)]);
  scatter(group, mushroom(C.lilac, C.cream), wobbly(0, 0.22), [...near(24, 2.6, 8, [0.9, 1.7], 2.2), ...near(7, 6, 16, [2.6, 4.6], 5)]);
  scatter(group, spiralTree(C.green, C.greenLight), wobbly(0.004, 0.05), near(44, 4, 26, [0.9, 1.5], 3.4));
  scatter(group, spiralTree(C.teal, '#7FE3D8'), wobbly(0.004, 0.05), near(22, 4, 24, [0.9, 1.4], 3.4));
  scatter(group, puffTree('#FF9FB0', '#FFC2CB'), wobbly(0.004, 0.07), near(30, 4, 26, [0.9, 1.6], 3));
  scatter(group, puffTree(C.lemon, '#FFE98A'), wobbly(0.004, 0.07), near(24, 4, 26, [0.9, 1.5], 3));
  for (const c of [C.coral, C.cream, C.lilac]) scatter(group, flower(c), wobbly(0.05, 0.1), near(80, 2.2, 9, [0.9, 1.5], 0.3, 0.05), false);

  // A cheering crowd by the start and at the ramps.
  const crowd: Spot[][] = [[], [], []];
  for (const c of [2, ...track.def.ramps.map((r) => r.s + 14)]) {
    for (let i = 0; i < 26; i++) {
      const s = c + rng.range(-16, 16), side = i % 2 ? 1 : -1;
      const p = track.main.at(mod(s, track.length));
      const w = p.hw + (side > 0 ? p.gr : p.gl) + rng.range(2.4, 4.6);
      const x = p.x + p.rx * w * side, z = p.z + p.rz * w * side;
      crowd[i % 3].push({ x, y: Math.max(land(x, z).y, p.y - 0.9), z, s: rng.range(0.9, 1.3), r: Math.atan2(-p.rx * side, -p.rz * side) });
    }
  }
  scatter(group, critter(C.lemon, C.tangerine), wobbly(0, 0.45), crowd[0]);
  scatter(group, critter(C.lilac, C.lilacDark), wobbly(0, 0.45), crowd[1]);
  scatter(group, critter(C.coral, C.coralDark), wobbly(0, 0.45), crowd[2]);
}

/** Start and finish arch made of balloons. */
function arch(track: Track, group: THREE.Group) {
  const p = track.main.at(1.7);
  const g = new THREE.Group();
  g.position.set(p.x, p.y, p.z);
  g.rotation.y = Math.atan2(p.tx, p.tz);
  const cols = [C.coral, C.lemon, C.teal, C.lilac, C.tangerine];
  const w = p.hw + 2.2, H = 8.6;
  const all: THREE.Mesh[] = [];
  const mat = toon();
  const make = (c: string) => new Sculpt().ball(c, 1, [0, 0, 0], [1, 1.12, 1], 16).ball(C.cream, 0.18, [-0.35, 0.5, -0.72], [1, 1.4, 0.5], 8).build();
  const geos = cols.map(make);
  for (let i = 0; i <= 22; i++) {
    const t = (i / 22) * Math.PI;
    const m = new THREE.Mesh(geos[i % 5], mat);
    m.position.set(Math.cos(t) * w, Math.pow(Math.sin(t), 0.62) * H + 0.3, (i % 2) * 0.5);
    m.scale.setScalar(0.95 + (i % 3) * 0.14);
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
    const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), new THREE.MeshBasicMaterial({ map: sign, transparent: true }));
    m.position.set(0, 6.4, back ? -0.35 : -0.33);
    m.rotation.y = back;
    if (!back) m.position.z = -0.3;
    g.add(m);
  }
  group.add(g);
  return all;
}

function sky(group: THREE.Group, rng: Rng) {
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(900, 24, 16),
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

  const puff = new Sculpt();
  for (const [x, y, r] of [[0, 0, 1], [1.1, -0.15, 0.75], [-1.15, -0.1, 0.8], [0.45, 0.5, 0.7], [-0.5, 0.45, 0.62], [2, -0.35, 0.45], [-2, -0.35, 0.45]] as const) {
    puff.add(new THREE.IcosahedronGeometry(1, 2), C.cream, { p: [x, y, 0], s: [r, r * 0.8, r * 0.9] });
  }
  const mat = toon({ vertexColors: true, emissive: '#CFE9F5', emissiveIntensity: 0.35, fog: false });
  const clouds: Spot[] = [];
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, 6.28), d = rng.range(330, 560);
    clouds.push({ x: 160 + Math.cos(a) * d, y: rng.range(45, 150), z: 20 + Math.sin(a) * d, s: rng.range(14, 30), r: -a + Math.PI / 2 });
  }
  // The soft sea of cloud the island floats on.
  for (let i = 0; i < 150; i++) {
    const a = rng.range(0, 6.28), d = rng.range(150, 520);
    clouds.push({ x: 160 + Math.cos(a) * d * 1.05, y: CLOUD_SEA + rng.range(-9, -1), z: 20 + Math.sin(a) * d, s: rng.range(16, 34), r: rng.range(0, 6.28) });
  }
  scatter(group, puff.build(), mat, clouds, false);

  // Far islands held up by balloons.
  const isle = new Sculpt();
  isle.lathe(C.greenLight, [[0.02, 2.2], [5, 1.8], [9, 0.6], [10, 0]], {}, 22);
  isle.lathe('#C9895C', [[10, 0], [8.6, -2.5], [5, -7], [2.4, -10], [0.02, -12]], {}, 22);
  isle.lathe(C.cream, [[1.4, 1.5], [1.7, 9], [2.0, 9.2]], { r: [0, 0, 0.1] }, 14);
  isle.lathe(C.coral, [[0.02, 14], [0.8, 11.5], [2.7, 8.8], [0.02, 8.9]], { r: [0, 0, 0.1] }, 14);
  for (const [x, z, c] of [[-6, 2, C.lemon], [6, -2, C.lilac], [4, 5, C.teal]] as const) {
    isle.pill(C.cream, 0.12, 14, [x, 8, z], [0, 0, 0], 5);
    isle.ball(c, 3.1, [x, 18, z], [1, 1.15, 1], 16);
  }
  const far: Spot[] = [];
  for (const [a, d, y, s] of [[0.3, 330, 18, 2.6], [1.5, 380, 48, 3.2], [2.5, 330, 10, 2.2], [3.6, 400, 40, 3.6], [4.7, 340, 24, 2.4], [5.6, 380, 55, 3]] as const) {
    far.push({ x: 160 + Math.cos(a) * d, y, z: 20 + Math.sin(a) * d, s, r: a });
  }
  scatter(group, isle.build(), toon(), far, false);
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
