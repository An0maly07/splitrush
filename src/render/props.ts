import * as THREE from 'three';
import { Rng } from '../sim/math';
import { Clay } from './clay';
import { Sculpt } from './surfaces';

/** Shapes for everything that grows, stands or sits on the island. */

type V3 = [number, number, number];

/** The same dice every time, so a tree looks the same in every build. */
function dice(seed: number) {
  const r = new Rng(seed);
  return { from: (a: number, b: number) => r.range(a, b), pick: <T>(list: readonly T[]) => list[Math.floor(r.next() * list.length)] };
}
const tone = (c: string, k: number, warm = 0) => { const q = new THREE.Color(c).multiplyScalar(k); q.r *= 1 + warm; q.b *= 1 - warm; return '#' + q.getHexString(); };

/** A tapering trunk along a line of points, flared where it meets the ground. */
function trunk(s: Sculpt, colour: string, pts: V3[], r0: number, r1: number, sides: number, rings: number, flare = 0.6) {
  const line = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(line, rings, 1, sides), P = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    const t = Math.floor(i / (sides + 1)) / rings, a = i % (sides + 1);
    line.getPointAt(t, c);
    v.fromBufferAttribute(P, i).sub(c);
    const roots = flare * Math.exp(-t * 14) * (1 + 0.45 * Math.cos((a / sides) * Math.PI * 2 * 5));
    v.multiplyScalar(r0 + (r1 - r0) * t + r0 * roots).add(c);
    P.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return s.use('bark').add(g, colour);
}

export function mushroom(cap: string, rim: string, detail = 1) {
  const s = new Sculpt().use('cap'), seg = detail ? 32 : 14;
  // Stem with a skirt and a swollen foot, then the cap: domed on top, hollow and pale underneath.
  s.lathe('#F1E8D6', [[0.02, -0.1], [0.4, -0.05], [0.42, 0.1], [0.32, 0.32], [0.25, 0.7], [0.24, 1.0], [0.27, 1.3]], { r: [0, 0, 0.05] }, seg);
  s.lathe('#E6D9BF', [[0.25, 1.02], [0.36, 0.86], [0.42, 0.78], [0.38, 0.8], [0.25, 0.96]], { r: [0, 0, 0.05] }, seg);
  const at = { p: [-0.07, 0, 0] as V3, r: [0.05, 0, 0.09] as V3 };
  s.lathe((_x, y) => tone(cap, 0.72 + 0.42 * Math.min(1, Math.max(0, (y - 1.2) / 0.85))), [[1.12, 1.1], [1.19, 1.13], [1.22, 1.22], [1.16, 1.45], [1.02, 1.7], [0.8, 1.9], [0.5, 2.05], [0.25, 2.11], [0.02, 2.13]], at, seg);
  const under = new THREE.LatheGeometry([[1.12, 1.1], [0.95, 1.22], [0.6, 1.29], [0.2, 1.3]].map(([x, y]) => new THREE.Vector2(x, y)), detail ? 96 : seg);
  // Gills: every other rib sits a little higher.
  const P = under.attributes.position;
  if (detail) for (let i = 0; i < P.count; i++) if (Math.floor(i / 4) % 2) P.setY(i, P.getY(i) + 0.05);
  under.computeVertexNormals();
  s.add(under, '#EBDDC2', at);
  const { from } = dice(5);
  for (let i = 0; i < (detail ? 15 : 0); i++) {
    // Raised flecks, lying on the dome.
    const a = i * 2.4, t = Math.sqrt((i + 0.6) / 15) * 1.15, y = 1.12 + 1.0 * Math.cos(t) ** 0.8, r = 1.2 * Math.sin(t);
    s.ball(rim, from(0.07, 0.15), [-0.07 + Math.cos(a) * r - (y - 1) * 0.09, y + Math.cos(a) * r * 0.09, Math.sin(a) * r], [1, 0.45, 1], 10, [Math.sin(a) * t * 0.9, 0, -Math.cos(a) * t * 0.9]);
  }
  return s.build();
}

const UP = new THREE.Vector3(0, 1, 0);

/** A fir: rings of drooping branches, shorter towards the top. */
export function fir(colour: string, seed: number) {
  const s = new Sculpt(), { from } = dice(seed), H = 7.2, sway = from(-0.15, 0.15);
  trunk(s, '#7A5A42', [[0, -0.3, 0], [sway, H * 0.5, 0], [0, H, 0]], 0.2, 0.03, 9, 8);
  const rings = 13;
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1), y = 0.95 + t * (H - 1.15), reach = 2.05 * (1 - t) ** 0.85 + 0.28, n = Math.round(9 - t * 3);
    for (let k = 0; k < n; k++) {
      const a = ((k + from(-0.25, 0.25)) / n) * Math.PI * 2 + i * 1.7, droop = 0.42 - t * 0.75 + from(-0.12, 0.12), out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const grow = out.clone().multiplyScalar(Math.cos(droop)).addScaledVector(UP, -Math.sin(droop)), side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      side.applyAxisAngle(grow, from(-0.3, 0.3));
      const L = reach * from(0.88, 1.1);
      s.leaves('bough', tone(colour, (0.62 + 0.42 * t) * from(0.88, 1.12), from(-0.05, 0.08)), [0, y, 0], grow, side, L * 0.92, L, [0, y - 1.3 - reach * 0.4, 0], 0.02, L * 0.13);
      // A second, steeper one fills the gaps seen from the side.
      if (k % 3) s.leaves('bough', tone(colour, (0.5 + 0.4 * t) * from(0.85, 1.05)), [0, y + 0.12, 0], grow.clone().addScaledVector(UP, 0.35).normalize(), side.clone().applyAxisAngle(grow, 1.2), L * 0.75, L * 0.85, [0, y - 1.3 - reach * 0.4, 0], 0.02, L * 0.1);
    }
  }
  s.leaves('bough', tone(colour, 1.1), [0, H - 0.75, 0], UP.clone(), new THREE.Vector3(1, 0, 0), 0.6, 1.1, [0, H - 2, 0], 0.02);
  s.leaves('bough', tone(colour, 1.05), [0, H - 0.75, 0], UP.clone(), new THREE.Vector3(0, 0, 1), 0.6, 1.1, [0, H - 2, 0], 0.02);
  return s.build();
}

/** A broad tree: a forking trunk under a crown of leafy twigs, or of blossom. */
export function broadleaf(colour: string, card: 'spray' | 'blossom', seed: number, detail = 1) {
  const s = new Sculpt(), { from } = dice(seed), bend = from(-0.3, 0.3), fork: V3 = [bend * 0.6, 1.75, 0];
  trunk(s, card === 'blossom' ? '#6B5048' : '#86684E', [[0, -0.3, 0], [bend, 0.9, 0], fork], 0.24, 0.16, detail ? 10 : 4, detail ? 8 : 1);
  const crowns: [V3, number][] = [[[0.1, 3.75, 0], 1.45], [[-1.0, 3.05, 0.45], 1.0], [[1.1, 3.2, -0.35], 1.05], [[0.2, 3.1, -1.05], 0.95], [[-0.1, 3.0, 1.1], 0.92]];
  if (detail) for (const [c] of crowns) trunk(s, '#7C5F48', [fork, [(fork[0] + c[0]) / 2 + 0.05, (fork[1] + c[1]) / 2 - 0.1, c[2] / 2], c], 0.11, 0.03, 6, 4, 0);
  const a = new THREE.Vector3(), g = new THREE.Vector3(), q = new THREE.Vector3();
  const middle: V3 = [0.05, 2.75, 0], golden = Math.PI * (3 - Math.sqrt(5));
  crowns.forEach(([c, r], j) => {
    const n = detail ? Math.round(30 * r * r) : j ? 4 : 7;
    for (let i = 0; i < n; i++) {
      // Spread evenly over the ball, with a few further in.
      const y = 1 - ((i + 0.5) / n) * 1.75, w = Math.sqrt(Math.max(0, 1 - y * y)), inner = i % 5 === 4 ? 0.45 : from(0.78, 0.98);
      a.set(Math.cos(i * golden + j) * w, y, Math.sin(i * golden + j) * w);
      const p: V3 = [c[0] + a.x * r * inner, c[1] + a.y * r * inner * 0.85, c[2] + a.z * r * inner];
      // Turned to face outwards, more or less.
      q.copy(a).add(g.set(from(-0.7, 0.7), from(-0.5, 0.7), from(-0.7, 0.7))).normalize();
      const side = new THREE.Vector3().crossVectors(UP, q).normalize(), grow = new THREE.Vector3().crossVectors(q, side).normalize(), turn = from(-3, 3);
      side.applyAxisAngle(q, turn); grow.applyAxisAngle(q, turn);
      const high = (p[1] - 2.1) / 3.1, size = (detail ? 1.25 : 2.3) * from(0.85, 1.15) * (0.6 + r * 0.4);
      s.leaves(card, tone(colour, (0.5 + 0.62 * high) * (inner < 0.5 ? 0.6 : 1) * from(0.88, 1.12), from(-0.05, 0.08)), p, grow, side, size, size, middle);
    }
  });
  return s.build();
}

/** Something built facing outwards from a round wall: `turn` is the way it looks, and z = 0 is the face of the wall. */
function onWall(s: Sculpt, r: number, y: number, turn: number, lean: [number, number], make: (put: (g: THREE.BufferGeometry, colour: string) => void) => void) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(lean[0] + Math.sin(turn) * r, y, lean[1] + Math.cos(turn) * r), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(1, 1, 1));
  make((g, colour) => s.add(g.applyMatrix4(m), colour));
}

/** A window with a rounded top, a stone surround, glass and glazing bars. */
function pane(s: Sculpt, r: number, y: number, turn: number, w: number, h: number, frame: string, lean: [number, number] = [0, 0]) {
  const arch = (k: number) => new THREE.Shape().moveTo(-w * k, -h * k).lineTo(w * k, -h * k).lineTo(w * k, h * 0.35).absarc(0, h * 0.35, w * k, 0, Math.PI, false).lineTo(-w * k, -h * k);
  onWall(s, r, y, turn, lean, (put) => {
    const ring = arch(1.28);
    ring.holes.push(arch(1));
    s.use('plaster');
    put(new THREE.ExtrudeGeometry(ring, { depth: 0.3, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 8 }).translate(0, 0, -0.16), '#CFC6B4');
    put(new THREE.BoxGeometry(w * 3, 0.16, 0.5).translate(0, -h * 1.25, 0.05), '#BDB39F');
    s.use('glass');
    put(new THREE.ShapeGeometry(arch(1.02), 8), '#31465A');
    s.use('plank');
    put(new THREE.BoxGeometry(0.08, h * 1.9 + w * 0.5, 0.08).translate(0, h * 0.1, 0.03), frame);
    put(new THREE.BoxGeometry(w * 2, 0.08, 0.08).translate(0, h * 0.1, 0.03), frame);
  });
}

/** A plank door under a stone arch, with a step. */
function door(s: Sculpt, r: number, y: number, turn: number, w: number, h: number, colour: string) {
  onWall(s, r, y, turn, [0, 0], (put) => {
    const arch = (k: number) => new THREE.Shape().moveTo(-w * k, 0).lineTo(w * k, 0).lineTo(w * k, h).absarc(0, h, w * k, 0, Math.PI, false).lineTo(-w * k, 0);
    const ring = arch(1.25);
    ring.holes.push(arch(1));
    s.use('rock');
    put(new THREE.ExtrudeGeometry(ring, { depth: 0.5, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 10 }).translate(0, 0, -0.25), '#A69C8E');
    put(new THREE.BoxGeometry(w * 3, 0.3, 1.2).translate(0, -0.05, 0.6), '#9A9084');
    s.use('plank');
    put(new THREE.ExtrudeGeometry(arch(1.02), { depth: 0.1, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.02), colour);
    s.use('metal');
    for (const k of [0.25, 0.85]) put(new THREE.BoxGeometry(w * 1.7, 0.09, 0.06).translate(-w * 0.1, h * k, 0.1), '#3A3B40');
    put(new THREE.SphereGeometry(0.08, 10, 8).translate(w * 0.65, h * 0.55, 0.13), '#B08D3E');
  });
}

/** A tall, slightly crooked house: stone at the foot, plaster and timber above, and a steep tiled roof. */
export function tower(wall: string, timber: string, roof: string) {
  const s = new Sculpt(), R = (y: number) => 2.05 + (y / 13.5) * 0.75 + (y > 8.6 ? 0.42 : 0);
  s.use('rock').lathe('#A79C8D', [[2.62, -1], [2.5, 0.2], [2.34, 1.9], [2.2, 2.2], [2.05, 2.25]], {}, 28);
  s.use('plaster').lathe(wall, [[R(2), 2], [R(5), 5], [R(8.5), 8.5]], {}, 28).lathe(wall, [[R(8.7), 8.7], [R(11), 11], [R(13.6), 13.6]], {}, 28);
  s.use('plank');
  s.lathe(timber, [[2.4, 8.3], [3.12, 8.55], [3.12, 8.85], [2.6, 8.9]], {}, 28);
  s.lathe(timber, [[2.9, 13.2], [3.32, 13.3], [3.32, 13.6], [2.9, 13.7]], {}, 28);
  for (let i = 0; i < 10; i++) {
    // Beams, some of them slanting.
    const a = (i / 10) * Math.PI * 2 + 0.31;
    onWall(s, R(11), 11, a, [0, 0], (put) => put(new THREE.BoxGeometry(0.2, 4.6, 0.14).rotateX(0.055), timber));
    if (i % 2) onWall(s, R(11) - 0.05, 11, a + Math.PI / 10, [0, 0], (put) => put(new THREE.BoxGeometry(0.17, 4.4, 0.14).rotateZ(0.42), timber));
  }
  s.use('shingle').lathe(roof, [[4.0, 13.15], [3.85, 13.35], [3.1, 14.2], [2.2, 15.6], [1.3, 17.6], [0.55, 19.5], [0.12, 20.8], [0.02, 20.9]], {}, 28);
  s.use('plank').lathe(tone(timber, 0.7), [[2.7, 13.5], [3.9, 13.12], [4.0, 13.15]], {}, 28);
  s.use('metal').pill('#B08D3E', 0.05, 0.9, [0, 21.2, 0], [0, 0, 0], 8).ball('#B08D3E', 0.17, [0, 21.0, 0], 1, 12);
  s.use('brick').add(new THREE.BoxGeometry(0.8, 2.6, 0.8), '#A8604A', { p: [1.9, 16.4, -0.6] });
  s.use('rock').add(new THREE.BoxGeometry(1, 0.22, 1), '#8F8578', { p: [1.9, 17.7, -0.6] });
  for (const [y, t] of [[4.6, 0.25], [6.6, 1.6], [6.0, 3.3], [4.4, 4.7], [11.2, 0.63], [11.2, 2.5], [11.2, 4.4]] as const) pane(s, R(y), y, t, 0.42, 0.62, '#F0EADC');
  door(s, 2.4, 0.1, 0.05, 0.85, 1.6, tone(timber, 1.15));
  return s.build();
}

export function flower(c: string) {
  const s = new Sculpt().use('plastic'), { from } = dice(9);
  for (let f = 0; f < 3; f++) {
    const x = from(-0.22, 0.22), z = from(-0.22, 0.22), h = from(0.5, 0.8);
    s.add(new THREE.CylinderGeometry(0.012, 0.018, h, 5, 1, true), '#5C8A35', { p: [x, h / 2, z] });
    const petal = new THREE.PlaneGeometry(0.1, 0.17, 2, 3), P = petal.attributes.position;
    // Cupped, rounded petals.
    for (let i = 0; i < P.count; i++) { const t = P.getY(i) / 0.17 + 0.5, u = P.getX(i) / 0.05; P.setXYZ(i, P.getX(i) * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.7)), t * 0.17, 0.03 * t * t + 0.015 * u * u); }
    petal.rotateX(-1.15);
    petal.computeVertexNormals();
    for (let i = 0; i < 8; i++) s.add(petal, tone(c, i % 2 ? 1 : 0.88), { p: [x, h + (i % 2) * 0.008, z], r: [0, i * 0.785, 0] });
    s.ball('#E0A81E', 0.04, [x, h + 0.015, z], [1, 0.6, 1], 8);
  }
  return s.leaves('blades', '#6E9A3A', [0, 0.18, 0], UP.clone(), new THREE.Vector3(1, 0, 0), 0.5, 0.4, [0, -2, 0]).build();
}

/** One of the crowd: a round, furry little thing with short legs. */
export function critter(c: string, d: string) {
  const b = new Clay().use('fur').soft(0.09);
  b.ball(c, 0.46, [0, 0.55, 0], [1, 1.08, 0.95]).ball('#F6E7CC', 0.3, [0, 0.45, 0.2], [0.95, 1, 0.8]);
  for (const k of [-1, 1]) b.ball(d, 0.13, [k * 0.27, 1.05, -0.02]).limb(d, [k * 0.4, 0.62, 0.05], [k * 0.62, 0.92, 0.1], 0.085, 0.07).ball(d, 0.13, [k * 0.17, 0.08, 0.1], [1, 0.7, 1.3]);
  const s = new Sculpt().add(b.build(0.09), null).use('glass');
  for (const k of [-1, 1]) s.ball('#FAF7EF', 0.115, [k * 0.16, 0.76, 0.37], 1, 10).ball('#111118', 0.062, [k * 0.15, 0.76, 0.445], 1, 8);
  s.use('skin').ball('#7A1C2C', 0.1, [0, 0.55, 0.41], [1.3, 0.65, 0.5], 10);
  return s.build();
}

/** A weathered rock: a ball knocked about until no side is the same. */
export function boulder() {
  const s = new Sculpt().use('rock'), stone = (seed: number) => {
    const g = new THREE.IcosahedronGeometry(1, 5), P = g.attributes.position, { from } = dice(seed), v = new THREE.Vector3();
    const cuts = Array.from({ length: 13 }, () => ({ n: new THREE.Vector3(from(-1, 1), from(-0.7, 1), from(-1, 1)).normalize(), d: from(0.62, 0.9) }));
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      // Flat faces with softened edges.
      for (const c of cuts) { const over = v.dot(c.n) - c.d; if (over > 0) v.addScaledVector(c.n, -over * 0.9); }
      v.multiplyScalar(1 + 0.03 * Math.sin(v.x * 9 + v.y * 7) + 0.02 * Math.sin(v.z * 17 - v.y * 11));
      P.setXYZ(i, v.x, v.y, v.z);
    }
    return weld(g);
  };
  return s.add(stone(3), '#A3968A', { s: [1.45, 1.05, 1.25] }).add(stone(4), '#94877B', { p: [1.0, -0.15, 0.55], s: [0.75, 0.65, 0.75] }).build();
}

/** Joins points in the same place, so the light runs smoothly over them. */
function weld(g: THREE.BufferGeometry) {
  const P = g.attributes.position, seen = new Map<string, number>(), pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < P.count; i++) {
    const key = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => v.toFixed(4)).join();
    let at = seen.get(key);
    if (at === undefined) { seen.set(key, at = pos.length / 3); pos.push(P.getX(i), P.getY(i), P.getZ(i)); }
    idx.push(at);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}

/** A clump of grass: a few crossed pictures of blades, lit like the ground below. */
export function tuft(colour: string) {
  const s = new Sculpt(), { from } = dice(12);
  for (let i = 0; i < 4; i++) {
    const a = i * 0.785 + from(-0.2, 0.2);
    s.leaves('blades', tone(colour, from(0.8, 1.05)), [from(-0.25, 0.25), 0.26, from(-0.25, 0.25)], new THREE.Vector3(from(-0.15, 0.15), 1, from(-0.15, 0.15)), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 1.15, from(0.5, 0.65), [0, -4, 0]);
  }
  return s.build();
}

/** A clipped bush of leaves. */
export function puff(a: string, b: string) {
  const s = new Sculpt(), { from } = dice(8), q = new THREE.Vector3(), golden = Math.PI * (3 - Math.sqrt(5));
  s.use('leaf').add(new THREE.IcosahedronGeometry(1, 2), tone(a, 0.45), { p: [0, 0.5, 0], s: [1.0, 0.9, 1.0] });
  for (let i = 0; i < 34; i++) {
    const y = 1 - ((i + 0.5) / 34) * 1.5, w = Math.sqrt(Math.max(0, 1 - y * y));
    q.set(Math.cos(i * golden) * w, y, Math.sin(i * golden) * w);
    const p: V3 = [q.x * 1.08, 0.5 + q.y * 0.98, q.z * 1.08];
    q.x += from(-0.4, 0.4); q.y += from(-0.2, 0.5); q.z += from(-0.4, 0.4);
    q.normalize();
    const side = new THREE.Vector3().crossVectors(UP, q).normalize(), grow = new THREE.Vector3().crossVectors(q, side);
    s.leaves('spray', tone(i % 3 ? a : b, 0.65 + 0.4 * Math.max(0, y)), p, grow, side, 1.0, 1.0, [0, 0, 0]);
  }
  return s.build();
}

/** A rolled bale of straw. */
export function hay() {
  const s = new Sculpt().use('leaf'), spiral: [number, number][] = [[0.02, -0.86], [0.25, -0.9], [0.5, -0.86], [0.78, -0.91], [0.95, -0.84], [1.02, -0.7], [1.0, -0.3], [1.02, 0], [1.0, 0.3], [1.02, 0.7], [0.95, 0.84], [0.78, 0.91], [0.5, 0.86], [0.25, 0.9], [0.02, 0.86]];
  s.lathe('#D8B45E', spiral, { p: [0, 0.96, 0], r: [0, 0, Math.PI / 2] }, 34);
  s.use('knit');
  for (const x of [-0.5, 0, 0.5]) s.ring('#C9BFA6', 1.012, 0.018, [x, 0.96, 0], [0, Math.PI / 2, 0], 1, 36);
  const { from } = dice(6);
  for (let i = 0; i < 5; i++) s.leaves('blades', '#D6B565', [from(-1.1, 1.1), 0.12, from(-1.1, 1.1)], UP.clone(), new THREE.Vector3(Math.cos(i), 0, Math.sin(i)), 0.8, 0.4, [0, -3, 0]);
  return s.build();
}

/** Arrow board for the outside of a bend. Points along +x. */
export function arrowBoard() {
  const s = new Sculpt().use('metal');
  for (const x of [-1.1, 1.1]) s.add(new THREE.CylinderGeometry(0.07, 0.07, 2.9, 12), '#9298A0', { p: [x, 1.4, -0.12] });
  const panel = (w: number, h: number, r: number, deep: number) => {
    const p = new THREE.Shape().moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
    return new THREE.ExtrudeGeometry(p, { depth: deep, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, -deep / 2);
  };
  s.add(panel(1.85, 0.85, 0.16, 0.08), '#A7ACB3', { p: [0, 2.05, 0] });
  s.use('paint').add(panel(1.8, 0.8, 0.14, 0.1), '#F2B416', { p: [0, 2.05, 0] });
  const chevron = new THREE.Shape().moveTo(-0.32, -0.56).lineTo(0.02, -0.56).lineTo(0.36, 0).lineTo(0.02, 0.56).lineTo(-0.32, 0.56).lineTo(0.02, 0);
  const arrow = new THREE.ExtrudeGeometry(chevron, { depth: 0.15, bevelEnabled: false }).translate(0, 0, -0.075);
  for (const x of [-1.1, 0, 1.1]) s.add(arrow, '#1C1D22', { p: [x, 2.05, 0] });
  return s.build();
}

/** Striped marker post for the edge of the road. */
export function post() {
  const s = new Sculpt().use('plastic');
  s.lathe((_x, y) => (y > 0.62 && y < 0.86 ? '#F4F2EC' : y > 0.98 ? '#F4F2EC' : '#D8362E'), [[0.24, 0], [0.24, 0.05], [0.15, 0.09], [0.125, 0.14], [0.12, 0.61], [0.12, 0.63], [0.12, 0.85], [0.12, 0.87], [0.12, 0.97], [0.12, 0.99], [0.115, 1.12], [0.08, 1.18], [0.02, 1.2]], {}, 16);
  return s.build();
}

/** Windmill without its sails. They turn around (0, 15, 3.6). */
export function mill() {
  const s = new Sculpt(), R = (y: number) => 5 - (y / 14) * 1.75;
  s.use('rock').lathe('#A79C8D', [[5.7, -1.5], [5.45, 0.4], [5.1, 2.6], [4.9, 2.8], [4.6, 2.85]], {}, 36);
  s.use('plaster').lathe('#F1EADB', [[R(2.6), 2.6], [R(6), 6], [R(10), 10], [R(13.8), 13.8]], {}, 36);
  // A gallery to walk around on.
  s.use('plank').lathe('#7A5638', [[4.2, 6.3], [5.9, 6.45], [5.9, 6.65], [4.2, 6.7]], {}, 36);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; s.pill('#7A5638', 0.05, 0.95, [Math.cos(a) * 5.75, 7.15, Math.sin(a) * 5.75], [0, 0, 0], 6); }
  s.ring('#7A5638', 5.75, 0.06, [0, 7.65, 0], [Math.PI / 2, 0, 0], 1, 40);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; s.pill('#6B4A30', 0.08, 1.7, [Math.cos(a) * 5.0, 5.6, Math.sin(a) * 5.0], [Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75], 6); }
  s.lathe('#6B4A30', [[3.2, 13.5], [3.65, 13.65], [3.65, 13.95], [3.2, 14]], {}, 36);
  s.use('shingle').lathe('#7A3F33', [[3.95, 13.7], [3.7, 14.1], [3.35, 15.4], [2.5, 17.2], [1.3, 18.6], [0.02, 19.2]], {}, 36);
  s.use('metal').ball('#B08D3E', 0.35, [0, 19.4, 0]).add(new THREE.CylinderGeometry(0.34, 0.42, 3, 16).rotateX(Math.PI / 2), '#4A4C52', { p: [0, 15, 2.7] });
  for (const [y, t] of [[4.8, 0.9], [9.4, -0.6], [9.4, 0.7], [5, 2.8], [10, 3.4], [11.6, 2.2]] as const) pane(s, R(y), y, t, 0.6, 0.9, '#F0EADC');
  door(s, 5.05, 0.2, 0, 1.25, 2.3, '#3F6B63');
  return s.build();
}

export function sails() {
  const s = new Sculpt();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.3, along = (x: number, y: number, z = 0): V3 => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y, z];
    s.use('plank').add(new THREE.BoxGeometry(10.6, 0.3, 0.3), '#6B4A30', { p: along(5.3, 0), r: [0, 0, a] });
    // A lattice with canvas stretched over it.
    for (let k = 0; k < 10; k++) s.add(new THREE.BoxGeometry(0.1, 2.5, 0.1), '#7A5638', { p: along(2.4 + k * 0.88, 1.15, 0.05), r: [0.1, 0, a] });
    for (const y of [0.85, 1.65, 2.35]) s.add(new THREE.BoxGeometry(8.1, 0.09, 0.09), '#7A5638', { p: along(6.35, y, 0.05), r: [0, 0, a] });
    s.use('plaster').add(new THREE.BoxGeometry(7.7, 2.05, 0.05), i % 2 ? '#E9E1CE' : '#C6463C', { p: along(6.35, 1.2, 0.13), r: [0.06, 0, a] });
  }
  s.use('metal').add(new THREE.CylinderGeometry(0.62, 0.72, 0.8, 20).rotateX(Math.PI / 2), '#4A4C52').ball('#B08D3E', 0.4, [0, 0, 0.45], 1, 16);
  return s.build();
}

/** The great lighthouse in the middle of the island, 100 metres tall. */
export function beacon() {
  const s = new Sculpt(), H = 78, R = (y: number) => 10.2 - 5.0 * Math.pow(Math.max(0, y) / H, 0.8);
  s.use('rock').lathe('#978C7F', [[21, -6], [19, 0], [17.5, 1.4], [13.5, 2.4], [12.5, 4.4], [0.02, 4.6]], {}, 44);
  const bands = 9;
  for (let i = 0; i < bands; i++) {
    const y0 = 2 + (i / bands) * H, y1 = 2 + ((i + 1) / bands) * H, rows = [0, 0.25, 0.5, 0.75, 1].map((t) => [R(y0 - 2 + (y1 - y0) * t), y0 + (y1 - y0) * t] as [number, number]);
    s.use('plaster').lathe(i % 2 ? '#F2EEE4' : '#C93A30', rows, {}, 56);
  }
  s.use('metal').lathe('#5A5E66', [[5, 78.6], [6.4, 79.6], [8.6, 80.6], [8.7, 81.2], [5, 81.3]], {}, 48);
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; s.pill('#3A3D44', 0.09, 2.2, [Math.cos(a) * 8.4, 82.4, Math.sin(a) * 8.4], [0, 0, 0], 6); }
  for (const y of [82.4, 83.6]) s.ring('#3A3D44', 8.4, 0.1, [0, y, 0], [Math.PI / 2, 0, 0], 1, 56);
  s.use('chrome').lathe('#E9D9A0', [[1.6, 81.3], [2.4, 83], [2.6, 85], [2.4, 87], [1.6, 88.4]], {}, 24);
  s.use('glass').lathe('#FFF3C4', [[4.4, 81.3], [4.4, 88.4]], {}, 16);
  s.use('metal');
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; s.pill('#3A3D44', 0.13, 7, [Math.cos(a) * 4.45, 84.8, Math.sin(a) * 4.45], [0, 0, 0], 6); }
  for (const y of [83.6, 86]) s.ring('#3A3D44', 4.45, 0.1, [0, y, 0], [Math.PI / 2, 0, 0], 1, 40);
  s.lathe('#8E2F28', [[5.4, 88.2], [5.3, 88.7], [4.5, 90.6], [2.9, 92.6], [1.2, 93.8], [0.7, 94.6], [0.02, 95]], {}, 44).ball('#B08D3E', 0.9, [0, 95.6, 0], 1, 18).pill('#B08D3E', 0.12, 5, [0, 98.4, 0], [0, 0, 0], 8);
  for (const [y, a] of [[14, 0.4], [30, 2.2], [46, 3.9], [60, 5.4], [22, 5], [52, 1.2], [38, 0.2], [68, 2.9]] as const) pane(s, R(y - 2), y, a, 1.0, 1.5, '#F0EADC');
  door(s, 12.6, 2.4, 0, 2.4, 4.6, '#4A3424');
  return s.build();
}

// ---- A simple version, for the far side of the island ----

export function farTower(wall: string, timber: string, roof: string) {
  const s = new Sculpt().use('rock').lathe('#A79C8D', [[2.6, -1], [2.2, 2.2]], {}, 9);
  s.use('plaster').lathe(wall, [[2.1, 2], [2.5, 8.5]], {}, 9).lathe(wall, [[2.95, 8.7], [3.2, 13.6]], {}, 9);
  s.use('plank').lathe(timber, [[2.4, 8.3], [3.1, 8.55], [3.1, 8.9]], {}, 9);
  for (let i = 0; i < 6; i++) onWall(s, 3.0, 11, i * 1.047, [0, 0], (put) => put(new THREE.PlaneGeometry(0.8, 1.3).translate(0, 0, 0.12), '#3A4A5A'));
  return s.use('shingle').lathe(roof, [[4.0, 13.15], [3.1, 14.2], [1.3, 17.6], [0.02, 20.9]], {}, 9).build();
}

/** A fir so far away that its shape is all you see: tall pictures of branches, crossing each other. */
export function farFir(colour: string) {
  const s = new Sculpt();
  for (let i = 0; i < 3; i++) s.leaves('bough', tone(colour, 0.85), [0, 0.3, 0], UP.clone(), new THREE.Vector3(Math.cos(i * 1.047), 0, Math.sin(i * 1.047)), 4.0, 6.9, [0, 1.5, 0], 0.02);
  return s.build();
}
