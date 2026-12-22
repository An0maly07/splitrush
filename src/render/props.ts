import * as THREE from 'three';
import { C, Sculpt } from './toon';

/** Shapes for everything that grows, stands or sits on the island. */

type V3 = [number, number, number];
const fine = new THREE.IcosahedronGeometry(1, 3), rough = new THREE.IcosahedronGeometry(1, 1), chunk = new THREE.IcosahedronGeometry(1, 0);
const smoothBlob = (s: Sculpt, col: string, p: V3, sc: V3, geo: THREE.BufferGeometry = fine) => s.add(geo, col, { p, s: sc });

export function mushroom(cap: string, rim: string) {
  const s = new Sculpt().use('cap');
  s.lathe(C.cream, [[0.42, 0], [0.3, 0.3], [0.24, 0.8], [0.28, 1.25], [0.02, 1.3]], { r: [0, 0, 0.06] }, 12);
  s.lathe(cap, [[0.02, 2.1], [0.5, 2.02], [0.95, 1.72], [1.2, 1.28], [1.16, 1.12], [0.9, 1.1], [0.02, 1.2]], { p: [-0.08, 0, 0], r: [0.05, 0, 0.1] }, 18);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, r = i % 2 ? 0.85 : 0.5;
    s.ball(rim, i % 2 ? 0.17 : 0.2, [-0.12 + Math.cos(a) * r, i % 2 ? 1.78 : 2.0, Math.sin(a) * r], [1, 0.6, 1], 8);
  }
  return s.build();
}

export function spiralTree(a: string, b: string) {
  const s = new Sculpt().use('bark');
  s.tube(C.nut, [[0, 0, 0], [0.15, 0.9, 0], [-0.05, 1.8, 0.05], [0, 2.6, 0]], 0.24, 10, 8);
  s.use('leaf');
  const turns = 5.2, H = 5.2;
  // Leaves in the middle, so the sky does not show between the turns.
  s.tube(a, [[0, 2.1, 0], [0.18, 3.2, 0], [0.2, 4.3, 0]], 0.75, 6, 8);
  let prev: [number, number, number][] = [];
  for (let i = 0; i <= 78; i++) {
    const t = i / 78, a2 = t * turns * 6.283, r = 1.75 * Math.pow(1 - t, 0.85);
    prev.push([Math.cos(a2) * r * 0.62 + Math.sin(t * 5) * 0.3, 1.9 + t * H, Math.sin(a2) * r * 0.62]);
  }
  for (let k = 0; k < 6; k++) {
    const seg = prev.slice(k * 13, k * 13 + 14);
    s.tube(k % 2 ? a : b, seg, 0.72 - k * 0.1, 18, 9);
    // Round off both ends, so no one can look into the coil.
    for (const end of [seg[0], seg[seg.length - 1]]) s.ball(k % 2 ? a : b, 0.72 - k * 0.1, end, 1, 9);
  }
  s.ball(C.lemon, 0.34, [prev[78][0], prev[78][1] + 0.1, 0], 1, 10);
  return s.build();
}

export function puffTree(a: string, b: string) {
  const s = new Sculpt().use('bark');
  s.tube(C.nut, [[0, 0, 0], [-0.25, 1.3, 0], [0.2, 2.5, 0]], 0.2, 8, 8);
  s.use('leaf');
  smoothBlob(s, a, [0.2, 3.5, 0], [1.6, 1.4, 1.6]);
  smoothBlob(s, b, [-0.8, 2.9, 0.4], [0.85, 0.75, 0.85]);
  smoothBlob(s, b, [1.1, 4.3, -0.2], [0.75, 0.7, 0.75]);
  return s.build();
}

export function tower(a: string, b: string, roof: string) {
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
}

export function beanstalk() {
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
}

export function flower(c: string) {
  const s = new Sculpt(), petal = new THREE.SphereGeometry(0.17, 6, 4);
  s.add(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 5, 1, true), C.greenDark, { p: [0, 0.35, 0], r: [0, 0, 0.08] });
  for (let i = 0; i < 5; i++) s.add(petal, c, { p: [Math.cos(i * 1.257) * 0.2, 0.72, Math.sin(i * 1.257) * 0.2], s: [1, 0.55, 1] });
  return s.add(petal, C.lemon, { p: [0, 0.78, 0], s: 0.78 }).build();
}

export function critter(c: string, d: string) {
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
}

export function boulder() {
  return new Sculpt().use('rock').add(rough, '#C98F6C', { s: [1.3, 0.9, 1.1] }).add(rough, '#D9A47C', { p: [0.9, -0.2, 0.5], s: [0.7, 0.55, 0.7] }).build();
}

export function tuft() {
  const s = new Sculpt().use('grass');
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, r = 0.16;
    s.add(new THREE.ConeGeometry(0.085, 0.75 + (i % 3) * 0.2, 4), i % 2 ? '#7FD98A' : '#5CC072', { p: [Math.cos(a) * r, 0.33, Math.sin(a) * r], r: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4] });
  }
  return s.build();
}

/** Puffball hedge. */
export function puff(a: string, b: string) {
  const s = new Sculpt().use('leaf');
  smoothBlob(s, a, [0, 0.55, 0], [1.2, 1.05, 1.2], rough);
  smoothBlob(s, b, [0.6, 1.05, 0.15], [0.58, 0.52, 0.58], rough);
  return s.build();
}

/** A rolled bale of straw. */
export function hay() {
  const s = new Sculpt().use('feather');
  s.add(new THREE.CylinderGeometry(1, 1, 1.7, 18), '#F5CB62', { p: [0, 0.95, 0], r: [0, 0, Math.PI / 2] });
  s.use('knit');
  for (const x of [-0.5, 0.5]) s.ring(C.coral, 1.01, 0.05, [x, 0.95, 0], [0, Math.PI / 2, 0], 1, 20);
  for (const x of [-0.87, 0.87]) for (const r of [0.35, 0.68]) s.ring('#DFA93F', r, 0.05, [x, 0.95, 0], [0, Math.PI / 2, 0], 1, 16);
  return s.build();
}

/** Arrow board for the outside of a bend. Points along +x. */
export function arrowBoard() {
  const s = new Sculpt().use('bark');
  s.pill(C.nut, 0.12, 1.6, [-1.1, 0.7, 0], [0, 0, 0.05], 6).pill(C.nut, 0.12, 1.6, [1.1, 0.7, 0], [0, 0, -0.05], 6);
  s.use('plank').add(new THREE.BoxGeometry(3.7, 1.7, 0.22), C.ink, { p: [0, 2.05, 0] }).add(new THREE.BoxGeometry(3.4, 1.4, 0.3), C.lemon, { p: [0, 2.05, 0] });
  s.use('paint');
  for (const x of [-0.95, 0.1, 1.15]) for (const k of [-1, 1]) for (const z of [-0.17, 0.17]) {
    s.add(new THREE.BoxGeometry(0.72, 0.26, 0.05), C.coral, { p: [x - 0.18, 2.05 + k * 0.22, z], r: [0, 0, -k * 0.8] });
  }
  return s.build();
}

/** Striped marker post for the edge of the road. */
export function post() {
  const s = new Sculpt().use('paint');
  for (let i = 0; i < 4; i++) s.add(new THREE.CylinderGeometry(0.2, 0.22, 0.3, 8, 1, true), i % 2 ? C.coral : C.cream, { p: [0, 0.15 + i * 0.3, 0] });
  return s.add(new THREE.SphereGeometry(0.3, 8, 5), C.lemon, { p: [0, 1.32, 0] }).build();
}

/** Windmill without its sails. They turn around (0, 15, 3.6). */
export function mill() {
  const s = new Sculpt().use('brick');
  const at = (t: number): [number, number] => [5 - t * 2.1 + Math.sin(t * 7) * 0.18, t * 14];
  for (let i = 0; i < 8; i++) s.lathe(i % 2 ? '#FFE3B5' : C.cream, [at(i / 8), at((i + 1) / 8)], {}, 24);
  s.use('feather').lathe(C.coral, [[3.6, 13.6], [3.4, 14.6], [2.4, 17], [0.9, 19.2], [0.02, 20]], {}, 24);
  s.use('paint').ball(C.lemon, 0.6, [0, 20.2, 0]).pill(C.nut, 0.42, 2, [0, 15, 2.6], [Math.PI / 2, 0, 0], 10);
  for (const [y, t] of [[5, 0.9], [9, -0.6], [7, 2.8]] as const) {
    const r = at(y / 14)[0];
    s.ring(C.nut, 0.85, 0.2, [Math.sin(t) * r, y, Math.cos(t) * r], [0, t, 0]);
    s.ball(C.ink, 0.8, [Math.sin(t) * r * 0.97, y, Math.cos(t) * r * 0.97], [1, 1, 0.3], 14, [0, t, 0]);
  }
  s.use('plank').lathe(C.teal, [[1.3, 0], [1.3, 2.4], [0.7, 3.4], [0.02, 3.7]], { p: [0, 0, 4.2] }, 14);
  return s.build();
}

export function sails() {
  const s = new Sculpt();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.3, c = Math.cos(a), n = Math.sin(a);
    s.use('bark').pill(C.nut, 0.2, 10, [c * 5, n * 5, 0], [0, 0, a - Math.PI / 2], 6);
    s.use('knit').add(new THREE.BoxGeometry(7.6, 2.3, 0.14), [C.coral, C.lemon, C.teal, C.lilac][i], { p: [c * 6.4 - n * 1.25, n * 6.4 + c * 1.25, 0], r: [0.12, 0, a] });
  }
  s.use('paint').ball(C.ink, 0.75, [0, 0, 0.1], 1, 12);
  return s.build();
}

/** The great candy-stripe lighthouse in the middle of the island, 100 metres tall. */
export function beacon() {
  const s = new Sculpt().use('rock');
  s.lathe('#C98F6C', [[19, -4], [17, 1.5], [14, 3], [0.02, 3.2]], {}, 32);
  const H = 78, R = (t: number) => 10.5 - 5.2 * Math.pow(t, 0.8) + Math.sin(t * 16) * 0.35;
  const lean = (t: number) => Math.sin(t * 3.1) * 4.5;
  const body = new THREE.CylinderGeometry(1, 1, H, 40, 90, true);
  const P = body.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const t = P.getY(i) / H + 0.5, r = R(t);
    P.setXYZ(i, P.getX(i) * r + lean(t), t * H, P.getZ(i) * r);
  }
  body.computeVertexNormals();
  s.use('brick').add(body, (x, y, z) => {
    const t = y / H;
    return Math.sin(Math.atan2(z, x - lean(t)) * 2 + t * 24) > 0 ? C.cream : C.coral;
  }, { p: [0, 2, 0] });
  const top = lean(1);
  s.use('plank').lathe(C.teal, [[5, 79], [8.4, 80], [8.8, 81.4], [5, 81.6]], { p: [top, 0, 0] }, 30);
  s.use('paint').lathe('#FFF1A8', [[4.4, 81.5], [4.7, 85], [4.4, 88.5]], { p: [top, 0, 0] }, 20);
  for (let i = 0; i < 8; i++) s.pill(C.ink, 0.22, 6.6, [top + Math.cos(i * 0.785) * 4.8, 85, Math.sin(i * 0.785) * 4.8], [0, 0, 0], 6);
  for (let i = 0; i < 16; i++) s.ball(i % 2 ? C.lemon : C.coral, 0.65, [top + Math.cos(i * 0.3927) * 8.5, 82.4, Math.sin(i * 0.3927) * 8.5], 1, 8);
  s.use('feather').lathe(C.lilac, [[7.4, 88], [7.6, 88.8], [4.6, 92], [1.9, 98], [0.9, 103], [0.02, 105]], { p: [top, 0, 0] }, 30);
  s.use('paint').ball(C.lemon, 1.5, [top, 105.6, 0]);
  for (const [y, a] of [[14, 0.4], [30, 2.2], [46, 3.9], [60, 5.4], [22, 5], [52, 1.2]] as const) {
    const t = y / H, r = R(t), x = lean(t) + Math.sin(a) * r, z = Math.cos(a) * r;
    s.ring(C.cream, 1.5, 0.35, [x, y + 2, z], [0, a, 0], 1, 22);
    s.ball(C.ink, 1.4, [x - Math.sin(a) * 0.3, y + 2, z - Math.cos(a) * 0.3], [1, 1, 0.3], 14, [0, a, 0]);
  }
  s.use('plank').lathe(C.teal, [[3, 2], [3, 7], [1.6, 9.2], [0.02, 9.8]], { p: [0, 0, 8.6] }, 18);
  return s.build();
}

// ---- Simple versions, for the far side of the island ----

export function farSpiral(a: string, b: string) {
  const s = new Sculpt().use('leaf').lathe(C.nut, [[0.3, 0], [0.24, 2]], {}, 4);
  const w = [1.75, 1.45, 1.1, 0.75, 0.4];
  w.forEach((r, i) => s.add(chunk, i % 2 ? a : b, { p: [Math.sin(i * 1.3) * 0.2, 2.3 + i * 1.05, 0], s: [r, 0.85, r] }));
  return s.build();
}

export function farPuff(a: string, b: string) {
  return new Sculpt().use('leaf').lathe(C.nut, [[0.24, 0], [0.18, 2.4]], {}, 4)
    .add(rough, a, { p: [0.2, 3.5, 0], s: [1.6, 1.4, 1.6] }).add(chunk, b, { p: [-0.8, 2.9, 0.4], s: [0.95, 0.85, 0.95] }).add(chunk, b, { p: [1.1, 4.3, -0.2], s: [0.85, 0.8, 0.85] }).build();
}

export function farMushroom(cap: string) {
  return new Sculpt().use('cap').lathe(C.cream, [[0.42, 0], [0.26, 0.6], [0.28, 1.25]], {}, 6)
    .lathe(cap, [[0.02, 2.1], [0.75, 1.9], [1.2, 1.28], [1.16, 1.12], [0.02, 1.2]], { p: [-0.08, 0, 0] }, 9).build();
}

export function farTower(a: string, b: string, roof: string) {
  const s = new Sculpt().use('brick');
  for (let i = 0; i < 7; i++) s.lathe(i % 2 ? a : b, [[2 + i * 0.14, i * 1.92], [2.14 + i * 0.14, (i + 1) * 1.92]], {}, 8);
  return s.lathe(roof, [[0.02, 19.6], [0.9, 16.8], [2.2, 14.8], [3.7, 13.5], [0.02, 13.5]], {}, 8).build();
}
