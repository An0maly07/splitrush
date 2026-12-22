import * as THREE from 'three';
import { type Surface, C, Sculpt, outlineMaterial, toon } from './toon';

export type CharacterId = 'pip' | 'grumbleboot' | 'twigtuck' | 'nana';

export interface RacerStyle {
  id: string;
  character: CharacterId;
  name: string;
  tag: string;
  /** Main colour, its darker shade, and the accent on the kart. */
  main: string;
  dark: string;
  accent: string;
  kart: string;
  kartDark: string;
}

export const RACERS: RacerStyle[] = [
  { id: 'pip', character: 'pip', name: 'Pip', tag: 'Endlessly happy, a little clumsy', main: C.teal, dark: C.tealDark, accent: C.lemon, kart: C.lemon, kartDark: C.lemonDark },
  { id: 'grumbleboot', character: 'grumbleboot', name: 'Grumbleboot', tag: 'Grumpy, secretly kind', main: C.coral, dark: C.coralDark, accent: C.lemon, kart: C.lilac, kartDark: C.lilacDark },
  { id: 'twigtuck', character: 'twigtuck', name: 'Twig & Tuck', tag: 'Chaotic, always arguing', main: C.tangerine, dark: C.nut, accent: C.green, kart: C.green, kartDark: C.greenDark },
  { id: 'nana', character: 'nana', name: 'Nana Noodle', tag: 'Fearless and far too fast', main: C.lilac, dark: C.lilacDark, accent: C.coral, kart: C.coral, kartDark: C.coralDark },
  { id: 'pop', character: 'pip', name: 'Pop', tag: '', main: C.lilac, dark: C.lilacDark, accent: C.teal, kart: C.teal, kartDark: C.tealDark },
  { id: 'fussfeather', character: 'grumbleboot', name: 'Fussfeather', tag: '', main: '#5AA9E6', dark: '#3E86C2', accent: C.tangerine, kart: C.tangerine, kartDark: '#E5832B' },
  { id: 'niptuft', character: 'twigtuck', name: 'Nip & Tuft', tag: '', main: '#A9743F', dark: '#7F5430', accent: C.lemon, kart: '#5AA9E6', kartDark: '#3E86C2' },
  { id: 'udon', character: 'nana', name: 'Auntie Udon', tag: '', main: C.greenLight, dark: C.green, accent: C.lilac, kart: C.cream, kartDark: '#EBDDBB' },
];

const paint = toon();
const line = outlineMaterial(0.035);
const thin = outlineMaterial(0.022);

function part(sc: Sculpt, outline: THREE.Material | null = line) {
  const g = new THREE.Group();
  const geo = sc.build();
  const m = new THREE.Mesh(geo, paint);
  m.castShadow = true;
  g.add(m);
  if (outline) {
    const o = new THREE.Mesh(geo, outline);
    o.name = 'outline';
    g.add(o);
  }
  return g;
}

export interface RacerModel {
  root: THREE.Group;
  /** Kart body and driver: squashes and leans over the wheels. */
  body: THREE.Group;
  driver: THREE.Group;
  heads: THREE.Group[];
  arms: THREE.Group[];
  hat: THREE.Group | null;
  neck: THREE.Group | null;
  wheels: { pivot: THREE.Group; spin: THREE.Group; front: boolean }[];
  outlines: THREE.Object3D[];
}

export function buildRacer(st: RacerStyle): RacerModel {
  const root = new THREE.Group(), body = new THREE.Group(), driver = new THREE.Group();
  root.add(body);
  body.add(buildKart(st));
  driver.position.set(0, 0.62, -0.28);
  body.add(driver);
  const model: RacerModel = { root, body, driver, heads: [], arms: [], hat: null, neck: null, outlines: [], wheels: buildWheels(st, root) };
  ({ pip: pip, grumbleboot: bird, twigtuck: squirrels, nana: nana })[st.character](st, model);
  root.traverse((o) => o.name === 'outline' && model.outlines.push(o));
  return model;
}

function buildKart(st: RacerStyle) {
  const s = new Sculpt();
  s.use('paint');
  const stripe = (x: number, _y: number, z: number) => (Math.floor((Math.atan2(x, z) / Math.PI) * 8 + 16) % 2 ? st.kart : st.kartDark);
  const long: [number, number, number] = [1, 1, 1.5];
  // Tub: outside wall, rolled rim, then down the inside.
  const tub: [number, number][] = [[0.02, 0.12], [0.55, 0.13], [0.78, 0.26], [0.88, 0.5], [0.93, 0.78], [1.0, 0.84], [0.97, 0.93], [0.86, 0.92], [0.78, 0.8], [0.7, 0.5], [0.02, 0.46]];
  s.lathe(st.character === 'pip' || st.character === 'nana' ? st.kart : stripe, tub, { s: long }, 28);
  s.ring(C.cream, 0.92, 0.15, [0, 0.36, 0], [Math.PI / 2, 0, 0], [1, 1.5, 1], 30);
  // Bonnet, lamps, bumper and seat back.
  s.ball(st.kart, 0.62, [0, 0.72, 0.92], [1.12, 0.62, 0.95], 18);
  s.pill(st.accent, 0.17, 1.0, [0, 0.38, 1.52], [0, 0, Math.PI / 2]);
  for (const x of [-0.45, 0.45]) {
    s.ball(st.kartDark, 0.23, [x, 0.92, 1.22]);
    s.ball(C.cream, 0.18, [x, 0.95, 1.33]);
  }
  s.ball(st.accent, 0.52, [0, 0.95, -0.98], [1.15, 1, 0.42], 16);
  s.ring(C.ink, 0.23, 0.05, [0, 1.12, 0.56], [-0.7, 0, 0]);

  if (st.character === 'pip') {
    for (const [x, y, z] of [[0.9, 0.62, 0.45], [0.92, 0.64, -0.35], [-0.9, 0.62, 0.45], [-0.92, 0.64, -0.35]]) s.ball(C.cream, 0.15, [x, y, z], [0.4, 1, 1], 10);
    for (const x of [-0.3, 0.3]) s.pill(C.cream, 0.13, 0.25, [x, 0.72, -1.5], [1.25, 0, 0]);
  } else if (st.character === 'grumbleboot') {
    for (const x of [-0.36, 0.36]) s.lathe(C.lemon, [[0.02, 0], [0.12, 0.02], [0.11, 0.5], [0.22, 0.72], [0.17, 0.72], [0.05, 0.5]], { p: [x, 0.7, -1.3], r: [-0.35, 0, 0] }, 12);
  } else if (st.character === 'twigtuck') {
    s.use('bark').lathe(C.nut, [[0.02, 0.42], [0.3, 0.4], [0.55, 0.22], [0.6, 0], [0.5, -0.03], [0.02, -0.02]], { p: [0, 0.72, 0.98], r: [0.5, 0, 0], s: [1.1, 1, 1] }, 18);
    s.pill(C.nut, 0.07, 0.22, [0, 1.16, 1.24], [0.7, 0, 0.2]);
  } else {
    s.tube(st.kartDark, [[0.85, 0.75, -0.7], [1.3, 1.0, -0.9], [1.35, 0.6, -1.2], [0.8, 0.45, -1.1]], 0.1);
    s.tube(st.kartDark, [[-0.85, 0.75, -0.7], [-1.3, 1.0, -0.9], [-1.35, 0.6, -1.2], [-0.8, 0.45, -1.1]], 0.1);
    s.ball(C.lemon, 0.2, [0, 1.2, 0.95]);
  }
  return part(s);
}

function buildWheels(st: RacerStyle, root: THREE.Group) {
  const geo = () => {
    const s = new Sculpt();
    s.use('rubber').ring('#3C3E86', 0.27, 0.2, [0, 0, 0], [0, Math.PI / 2, 0], [1, 1, 1.35], 18);
    s.use('paint').ball(st.accent, 0.22, [0, 0, 0], [0.9, 1, 1], 12);
    s.pill(C.cream, 0.06, 0.26, [0, 0, 0], [0, 0, 0]);
    s.pill(C.cream, 0.06, 0.26, [0, 0, 0], [Math.PI / 2, 0, 0]);
    return part(s, thin);
  };
  return ([[1, 1], [-1, 1], [1, -1], [-1, -1]] as const).map(([side, end]) => {
    const pivot = new THREE.Group(), spin = geo();
    pivot.position.set(side * 0.98, 0.44, end * 0.92 - 0.04);
    pivot.scale.setScalar(end > 0 ? 0.92 : 1.05);
    pivot.add(spin);
    root.add(pivot);
    return { pivot, spin, front: end > 0 };
  });
}

/** Two round eyes looking down the road. */
function eyes(s: Sculpt, x: number, y: number, z: number, r: number, look = 0.55) {
  s.use('paint');
  for (const k of [-1, 1]) {
    s.ball(C.cream, r, [k * x, y, z], [0.9, 1.1, 0.6]);
    s.ball(C.ink, r * look, [k * x * 0.92, y - r * 0.05, z + r * 0.42], [0.9, 1.1, 0.5], 12);
    s.ball(C.cream, r * 0.17, [k * x * 0.92 - r * 0.2, y + r * 0.25, z + r * 0.68], 1, 8);
  }
}

type V3 = [number, number, number];

/** Arm that bends from the shoulder (the origin) out and down to the hand. */
function arm(color: string, hand: string, to: V3, side: number, skin: Surface) {
  const s = new Sculpt().use(skin);
  s.tube(color, [[0, 0, 0], [to[0] * 0.4 + side * 0.17, to[1] * 0.5 - 0.06, to[2] * 0.5], to], 0.12, 10, 8);
  s.ball(hand, 0.2, to, 1, 12);
  return part(s);
}

/** Both hands on the steering wheel, which sits at the same place in every kart. */
function addArms(st: RacerStyle, m: RacerModel, y: number, x: number, hand: string, skin: Surface) {
  for (const side of [1, -1]) {
    const a = arm(st.main, hand, [side * (0.24 - x), 0.56 - y, 0.76], side, skin);
    a.position.set(side * x, y, 0.05);
    m.driver.add(a);
    m.arms.push(a);
  }
}

function pip(st: RacerStyle, m: RacerModel) {
  const b = new Sculpt().use('fur');
  b.ball(st.main, 0.5, [0, 0.25, 0], [1.05, 1, 0.95]);
  b.ball(C.cream, 0.36, [0, 0.24, 0.2], [0.95, 1, 0.8]);
  m.driver.add(part(b));
  addArms(st, m, 0.4, 0.5, st.dark, 'fur');

  const h = new Sculpt().use('fur');
  h.ball(st.main, 0.74, [0, 0.62, 0], [1.08, 0.98, 1], 24);
  // Fuzz: soft little cones all over, leaning back like windblown fur.
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 70; i++) {
    const y = 1 - (i / 69) * 1.55;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const nx = Math.cos(i * golden) * r, nz = Math.sin(i * golden) * r;
    if (nz > 0.35 && y < 0.72) continue;
    const dir = new THREE.Vector3(nx, y + 0.25, nz - 0.45).normalize();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    h.add(new THREE.ConeGeometry(0.13, 0.3, 6), i % 3 ? st.main : st.dark, { p: [nx * 0.78, 0.62 + y * 0.7, nz * 0.72], r: [e.x, e.y, e.z] });
  }
  h.pill(st.dark, 0.08, 0.22, [0, 1.42, -0.05], [-0.4, 0, 0.25]);
  h.pill(st.main, 0.07, 0.2, [0.14, 1.38, -0.05], [-0.4, 0, -0.5]);
  for (const k of [-1, 1]) {
    h.ball(st.main, 0.22, [k * 0.68, 1.12, -0.08], [1, 1.1, 0.6]);
    h.ball(C.coral, 0.13, [k * 0.69, 1.12, 0.03], [1, 1.1, 0.5]);
    h.ball(C.coral, 0.12, [k * 0.5, 0.46, 0.58], [1, 0.7, 0.4]);
  }
  eyes(h, 0.27, 0.8, 0.62, 0.23);
  // The grin.
  h.ball(C.ink, 0.34, [0, 0.42, 0.62], [1.05, 0.62, 0.42], 18);
  h.ball(C.coral, 0.2, [0, 0.31, 0.7], [1, 0.45, 0.4], 12);
  h.pill(C.cream, 0.055, 0.38, [0, 0.53, 0.755], [0, 0, Math.PI / 2]);
  const head = part(h);
  head.position.y = 0.56;
  m.driver.add(head);
  m.heads.push(head);
}

function bird(st: RacerStyle, m: RacerModel) {
  const b = new Sculpt().use('feather');
  b.ball(st.main, 0.4, [0, 0.22, 0], [1, 1.25, 0.95]);
  b.ball(C.cream, 0.28, [0, 0.2, 0.17], [0.95, 1.2, 0.8]);
  b.pill(st.main, 0.17, 0.55, [0, 0.82, 0.02]);
  // Feather ruff, tail and the oversized boots.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    b.ball(st.dark, 0.13, [Math.cos(a) * 0.25, 0.62, Math.sin(a) * 0.25], [1, 0.8, 1], 8);
  }
  for (const k of [-0.5, 0, 0.5]) b.pill(st.dark, 0.09, 0.45, [k * 0.35, 0.5, -0.55], [-0.9, 0, k]);
  for (const k of [-1, 1]) {
    b.use('paint').pill(C.nut, 0.17, 0.2, [k * 0.55, 0.42, 0.75], [0.2, 0, 0]);
    b.ball(C.nut, 0.23, [k * 0.55, 0.32, 0.95], [1, 0.85, 1.4]);
    b.ring(C.lemon, 0.18, 0.05, [k * 0.55, 0.62, 0.73], [Math.PI / 2, 0, 0]);
  }
  m.driver.add(part(b));
  addArms(st, m, 0.45, 0.38, st.dark, 'feather');

  const h = new Sculpt().use('feather');
  h.ball(st.main, 0.44, [0, 0.25, 0], [1, 1.02, 1], 20);
  h.use('paint').lathe(C.tangerine, [[0.02, 0.62], [0.06, 0.58], [0.15, 0.3], [0.21, 0], [0.02, -0.02]], { p: [0, 0.14, 0.33], r: [1.75, 0, 0], s: [1.15, 1, 0.8] }, 14);
  h.pill(C.ink, 0.02, 0.2, [0, 0.13, 0.55], [0, 0, Math.PI / 2]);
  eyes(h, 0.17, 0.36, 0.34, 0.15, 0.5);
  for (const k of [-1, 1]) h.pill(C.ink, 0.055, 0.2, [k * 0.17, 0.53, 0.42], [0, 0, Math.PI / 2 + k * 0.42]);
  for (const k of [-1, 1]) for (let i = 0; i < 3; i++) h.use('feather').pill(st.dark, 0.05, 0.16, [k * 0.44, 0.3 - i * 0.12, -0.08], [-0.8, 0, k * -1.2]);
  const head = part(h);
  head.position.y = 1.12;

  const t = new Sculpt().use('knit');
  t.lathe(C.ink, [[0.02, 0.0], [0.62, 0.02], [0.66, 0.07], [0.6, 0.1], [0.36, 0.1], [0.4, 0.5], [0.5, 0.86], [0.46, 0.92], [0.02, 0.93]], {}, 22);
  t.lathe(C.lemon, [[0.375, 0.12], [0.395, 0.13], [0.41, 0.3], [0.38, 0.31]], {}, 22);
  const hat = part(t);
  hat.position.set(0, 0.56, -0.04);
  hat.rotation.set(-0.12, 0, 0.16);
  head.add(hat);
  m.hat = hat;
  m.driver.add(head);
  m.heads.push(head);
}

function squirrels(st: RacerStyle, m: RacerModel) {
  const colors = [st.main, st.dark];
  [0.42, -0.42].forEach((x, i) => {
    const col = colors[i];
    const b = new Sculpt().use('fur');
    const back = i ? -0.18 : 0.12;
    b.ball(col, 0.33, [x, 0.22, back], [1, 1.15, 0.95]);
    b.ball(C.nutLight, 0.23, [x, 0.2, back + 0.15], [0.95, 1.1, 0.8]);
    // Big curled tail.
    const T: [number, number, number][] = [[x, 0.1, back - 0.35], [x * 1.35, 0.5, back - 0.75], [x * 1.5, 1.05, back - 0.72], [x * 1.4, 1.3, back - 0.45], [x * 1.3, 1.12, back - 0.35]];
    b.tube(col, T, 0.23, 16, 10);
    b.ball(C.nutLight, 0.25, T[4], 1, 12);
    b.ball(col, 0.23, T[0], 1, 10);
    m.driver.add(part(b));

    const h = new Sculpt().use('fur');
    h.ball(col, 0.43, [0, 0.25, 0], [1.08, 0.95, 1], 18);
    for (const k of [-1, 1]) {
      h.lathe(col, [[0.02, 0.32], [0.08, 0.24], [0.13, 0.08], [0.1, 0], [0.02, -0.02]], { p: [k * 0.28, 0.58, -0.02], r: [-0.1, 0, k * -0.25] }, 10);
      h.ball(C.nutLight, 0.2, [k * 0.13, 0.12, 0.33], [0.95, 0.8, 0.7]);
    }
    h.ball(C.ink, 0.075, [0, 0.22, 0.5], [1.2, 0.8, 0.8], 10);
    h.pill(C.cream, 0.05, 0.07, [0, 0.0, 0.42]);
    eyes(h, 0.19, 0.36, 0.34, 0.14, 0.6);
    h.use('knit');
    if (i) h.ring(st.accent, 0.4, 0.07, [0, 0.42, -0.02], [Math.PI / 2 - 0.25, 0, 0], [1.08, 1, 1]);
    else h.ball(st.accent, 0.3, [0, 0.52, -0.05], [1.15, 0.6, 1.1], 14);
    const head = part(h);
    head.position.set(x, 0.6, back);
    m.driver.add(head);
    m.heads.push(head);

    const side = i ? -1 : 1;
    const from = x + side * 0.2;
    const a = arm(col, C.nutLight, i ? [-0.12, 0.1, 0.5] : [0.12 - from, 0.12, 0.7], side, 'fur');
    a.position.set(from, 0.42, back + 0.05);
    m.driver.add(a);
    m.arms.push(a);
  });
}

function nana(st: RacerStyle, m: RacerModel) {
  const b = new Sculpt().use('knit');
  // Chunky knitted jumper in rings.
  for (let i = 0; i < 5; i++) b.ring(i % 2 ? C.cream : st.main, 0.33 - Math.abs(i - 1.5) * 0.045, 0.13, [0, 0.02 + i * 0.16, 0], [Math.PI / 2, 0, 0]);
  b.ball(st.main, 0.36, [0, 0.3, 0], [1, 1.1, 1]);
  m.driver.add(part(b));
  addArms(st, m, 0.52, 0.36, '#F6CFA8', 'knit');

  const neck = new THREE.Group();
  neck.position.y = 0.68;
  const n = new Sculpt();
  const skin = '#F6CFA8';
  n.tube(skin, [[0, -0.1, 0], [0, 0.25, -0.08], [0, 0.6, -0.04], [0, 0.95, 0.08]], 0.13, 14, 10);
  n.use('knit');
  for (let i = 0; i < 3; i++) n.ring(st.dark, 0.17, 0.06, [0, 0.0 + i * 0.1, -0.02 - i * 0.02], [Math.PI / 2, 0, 0]);
  neck.add(part(n));
  const h = new Sculpt();
  h.ball(skin, 0.42, [0, 0.25, 0], [1, 0.95, 0.98], 20);
  h.ball(skin, 0.13, [0, 0.18, 0.42], 1, 10);
  for (const k of [-1, 1]) {
    h.ring(C.coral, 0.2, 0.045, [k * 0.2, 0.32, 0.4]);
    h.ball(C.coral, 0.09, [k * 0.3, 0.08, 0.32], [1, 0.7, 0.4], 8);
  }
  eyes(h, 0.19, 0.31, 0.34, 0.15, 0.5);
  h.ball(C.ink, 0.14, [0, 0.02, 0.36], [1.1, 0.5, 0.5], 12);
  h.pill(C.cream, 0.03, 0.12, [0, 0.055, 0.42], [0, 0, Math.PI / 2]);
  h.use('fur');
  // Cloud of hair with a bun and knitting needles.
  for (const [x, y, z, r] of [[0, 0.58, -0.08, 0.3], [0.28, 0.48, -0.1, 0.23], [-0.28, 0.48, -0.1, 0.23], [0.34, 0.25, -0.18, 0.2], [-0.34, 0.25, -0.18, 0.2], [0, 0.3, -0.3, 0.3], [0, 0.88, -0.12, 0.2]] as const) h.ball(C.cream, r, [x, y, z], 1, 12);
  h.use('paint').pill(C.tangerine, 0.03, 0.62, [0, 0.9, -0.12], [0, 0, 1.0]);
  h.pill(C.teal, 0.03, 0.62, [0, 0.9, -0.12], [0, 0, -1.0]);
  const head = part(h);
  head.position.set(0, 0.92, 0.08);
  neck.add(head);
  m.driver.add(neck);
  m.neck = neck;
  m.heads.push(head);
}
