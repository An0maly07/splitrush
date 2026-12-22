import * as THREE from 'three';
import { clamp } from '../sim/math';
import { Clay } from './clay';
import { Plumage } from './plumage';
import { C, SHELLS, Sculpt, furry, varnished, type Surface } from './surfaces';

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

const LEATHER = '#3A2A24', STEEL = '#9AA0A8', DARK = '#2A2C31', TYRE = '#1E1F22', CHROME = '#E8ECF2', SKIN = '#EFC09A', BRASS = '#D9A441';
const gloss = varnished();
/** Coats of fur, by length in metres. */
const coats = new Map<number, THREE.Material>(), UP = new THREE.Vector3(0, 1, 0);
const coat = (length: number) => coats.get(length) ?? coats.set(length, furry(length)).get(length)!;

type V3 = [number, number, number];

/** One moving part: solid shapes and, if it has any, fur. */
function part(solid: Sculpt | null, fur?: { shape: THREE.BufferGeometry; length: number }) {
  const g = new THREE.Group();
  if (solid) {
    const m = new THREE.Mesh(solid.build(), gloss);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  if (fur) {
    const m = new THREE.InstancedMesh(fur.shape, coat(fur.length), SHELLS), one = new THREE.Matrix4();
    for (let i = 0; i < SHELLS; i++) m.setMatrixAt(i, one);
    m.name = 'fur';
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.length = fur.length;
    g.add(m);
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
  /** Everything with fur, which is drawn in fewer layers further away. */
  furs: THREE.InstancedMesh[];
}

export function buildRacer(st: RacerStyle): RacerModel {
  const root = new THREE.Group(), body = new THREE.Group(), driver = new THREE.Group();
  root.add(body);
  body.add(buildKart(st));
  driver.position.set(0, 0.62, -0.28);
  body.add(driver);
  const model: RacerModel = { root, body, driver, heads: [], arms: [], hat: null, neck: null, furs: [], wheels: buildWheels(st, root) };
  ({ pip: pip, grumbleboot: bird, twigtuck: squirrels, nana: nana })[st.character](st, model);
  root.traverse((o) => {
    if (!(o instanceof THREE.InstancedMesh)) return;
    model.furs.push(o);
    // The skin alone is enough for a shadow.
    let coats = 0;
    o.onBeforeShadow = () => { coats = o.count; o.count = 1; };
    o.onAfterShadow = () => { o.count = coats; };
  });
  return model;
}

const shade = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
const mix = (a: string, b: string, t: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

// ---- Karts ----

/** The shell of the kart, and where its lamps, stripes and number go. */
function shell(st: RacerStyle) {
  const c = new Clay().use('paint').soft(0.14), { kart, kartDark } = st;
  c.box(kart, [0.6, 0.17, 1.2], 0.16, [0, 0.4, 0.02]);
  for (const k of [-1, 1]) c.box(kart, [0.24, 0.17, 0.42], 0.15, [k * 0.66, 0.5, -0.02], [0, 0, k * 0.12]);
  if (st.character === 'pip') {
    // A friendly bubble.
    c.ball(kart, 0.62, [0, 0.62, 0.92], [1.05, 0.68, 1.05]);
    c.ball(kart, 0.55, [0, 0.72, -0.92], [1.25, 0.72, 0.62]);
  } else if (st.character === 'grumbleboot') {
    // A long old racing car with a proud nose.
    c.box(kart, [0.34, 0.27, 0.72], 0.22, [0, 0.66, 0.92], [0.06, 0, 0]);
    c.ball(kart, 0.5, [0, 0.66, -0.95], [0.95, 0.72, 1.05]);
    for (const k of [-1, 1]) c.soft(0.08).limb(kart, [k * 0.52, 0.62, 1.12], [k * 0.72, 0.62, 0.36], 0.09, 0.12);
  } else if (st.character === 'twigtuck') {
    // Wide and sturdy, with room for two.
    c.box(kart, [0.5, 0.2, 0.46], 0.18, [0, 0.6, 0.98], [0.16, 0, 0]);
    c.box(kart, [0.66, 0.22, 0.3], 0.16, [0, 0.7, -0.98], [-0.14, 0, 0]);
  } else {
    // Low and sharp: much too fast for a grandmother.
    c.ball(kart, 0.6, [0, 0.52, 1.0], [0.92, 0.5, 1.25]);
    for (const k of [-1, 1]) {
      c.soft(0.1).ball(kart, 0.3, [k * 0.44, 0.62, 0.86], [0.8, 0.62, 1.5]);
      c.ball(kart, 0.34, [k * 0.5, 0.78, -1.12], [0.75, 0.75, 1.3], [0.2, 0, 0]);
    }
  }
  // The seat well.
  c.use('leather').soft(0.07).box(LEATHER, [0.5, 0.5, 0.5], 0.2, [0, 1.02, -0.14], [0, 0, 0], true);
  // Lines pressed into the sides.
  c.use('paint').soft(0.03);
  for (const k of [-1, 1]) c.limb(kartDark, [k * 0.93, 0.5, -0.34], [k * 0.93, 0.5, 0.3], 0.035, 0.035, true);
  return c;
}

/** A disc or stripe laid onto the bodywork. */
const roundel = (c: Clay, p: V3, r: number, way: V3) => {
  const w = new THREE.Vector3(...way).normalize(), a = new THREE.Vector3(Math.abs(w.y) > 0.8 ? 1 : 0, Math.abs(w.y) > 0.8 ? 0 : 1, 0), u = a.clone().cross(w).normalize(), v = w.clone().cross(u);
  return (lift: number, k = 1) => c.decal((i, j) => {
    const t = i * Math.PI * 2, q = j * r * k;
    return [p[0] + (u.x * Math.cos(t) + v.x * Math.sin(t)) * q - w.x, p[1] + (u.y * Math.cos(t) + v.y * Math.sin(t)) * q - w.y, p[2] + (u.z * Math.cos(t) + v.z * Math.sin(t)) * q - w.z];
  }, way, 28, 4, lift);
};

function buildKart(st: RacerStyle) {
  const s = new Sculpt(), body = shell(st);
  s.add(body.build(0.05), null);
  const stripe = (x: number, half: number, z0: number, z1: number, colour: string, lift = 0.005) =>
    s.use('paint').add(body.decal((u, v) => [x + (u - 0.5) * 2 * half, 2, z0 + (z1 - z0) * v], [0, -1, -0.12], 4, 26, lift), colour);
  const ballSide = st.character === 'pip' || st.character === 'nana';
  stripe(0, ballSide ? 0.17 : 0.14, 0.5, 1.5, C.cream);
  stripe(0, ballSide ? 0.11 : 0.09, 0.5, 1.5, st.accent === st.kart ? st.kartDark : st.accent, 0.008);
  for (const k of [-1, 1]) {
    const disc = roundel(body, [k * 0.9, 0.52, -0.02], 0.125, [-k, 0, 0]);
    s.add(disc(0.006), C.cream).add(disc(0.01, 0.62), st.kartDark);
  }

  // Gaps between the panels.
  const seam = (from: [number, number], to: [number, number]) => {
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]), nx = (to[1] - from[1]) / l, nz = (from[0] - to[0]) / l;
    s.use('rubber').add(body.decal((u, v) => [from[0] + (to[0] - from[0]) * v + nx * (u - 0.5) * 0.011, 2, from[1] + (to[1] - from[1]) * v + nz * (u - 0.5) * 0.011], [0, -1, 0], 1, 26, 0.003), shade(st.kart, 0.18));
  };
  seam([-0.46, 0.52], [0.46, 0.52]);
  both((k) => { seam([k * 0.3, 0.52], [k * 0.25, 1.4]); seam([k * 0.48, -0.36], [k * 0.8, -0.36]); seam([k * 0.48, 0.32], [k * 0.8, 0.32]); });
  seam([-0.44, -1.3], [0.44, -1.3]);

  // Chassis: floor, bumpers and side rails.
  s.use('metal').add(new THREE.BoxGeometry(1.15, 0.07, 2.35), DARK, { p: [0, 0.2, 0] });
  for (const z of [0.88, -0.96]) s.pill(DARK, 0.055, 1.5, [0, 0.44, z], [0, 0, Math.PI / 2], 12);
  s.use('chrome');
  s.tube(CHROME, [[-0.62, 0.34, 1.32], [-0.52, 0.34, 1.66], [0, 0.35, 1.76], [0.52, 0.34, 1.66], [0.62, 0.34, 1.32]], 0.05, 40, 12);
  s.tube(CHROME, [[-0.4, 0.5, 1.36], [-0.34, 0.52, 1.64], [0, 0.53, 1.71], [0.34, 0.52, 1.64], [0.4, 0.5, 1.36]], 0.036, 36, 10);
  for (const x of [-0.3, 0.3]) s.pill(CHROME, 0.03, 0.17, [x, 0.43, 1.68], [0, 0, 0], 8);
  s.tube(CHROME, [[-0.6, 0.36, -1.15], [-0.5, 0.36, -1.42], [0, 0.36, -1.48], [0.5, 0.36, -1.42], [0.6, 0.36, -1.15]], 0.045, 34, 10);
  for (const k of [-1, 1]) s.tube(CHROME, [[k * 0.6, 0.26, 0.42], [k * 0.94, 0.25, 0.3], [k * 0.98, 0.25, 0], [k * 0.94, 0.25, -0.3], [k * 0.6, 0.26, -0.44]], 0.04, 30, 10);

  // Lamps.
  const wide = st.character === 'twigtuck' ? 0.36 : st.character === 'nana' ? 0.44 : st.character === 'grumbleboot' ? 0.5 : 0.4;
  const lamp: V3 = st.character === 'pip' ? [wide, 0.84, 1.3] : st.character === 'grumbleboot' ? [wide, 0.76, 1.22] : st.character === 'twigtuck' ? [wide, 0.74, 1.36] : [wide, 0.66, 1.26];
  const big = st.character === 'nana' ? 0.13 : 0.17;
  for (const k of [-1, 1]) {
    const p: V3 = [k * lamp[0], lamp[1], lamp[2]];
    s.use('paint').lathe(st.kartDark, [[0.02, -1.5], [0.55, -1.25], [0.95, -0.6], [1.06, 0]], { p, r: [Math.PI / 2, 0, 0], s: big }, 24);
    s.use('chrome').ring(CHROME, big, big * 0.13, p, [0, 0, 0], 1, 28);
    s.ball(CHROME, big * 0.9, [p[0], p[1], p[2] - big * 0.25], [1, 1, 0.3], 18);
    // Fluted glass with the bulb glowing through.
    s.use('glass').add(new THREE.SphereGeometry(big * 0.93, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.45), (x, y) => {
      const r = Math.hypot(x, y) / big;
      return r < 0.3 ? '#FFFBEA' : r > 0.84 ? '#7E878E' : Math.floor(((Math.atan2(y, x) + Math.PI) / Math.PI) * 24 + 0.5) % 2 ? '#E9EDF0' : '#A9B2B9';
    }, { p });
    s.use('glass').ball('#D8202A', 0.075, [k * 0.46, 0.62, -1.37], [1.3, 0.8, 0.5], 14);
    s.use('chrome').ring(CHROME, 0.082, 0.014, [k * 0.46, 0.62, -1.365], [0, 0, 0], [1.3, 0.8, 1], 20);
  }

  // Seat, wheel and dashboard.
  const seat = new Clay().use('leather').soft(0.08);
  const roomy = st.character === 'twigtuck' ? 1.5 : 1;
  seat.box(LEATHER, [0.36 * roomy, 0.09, 0.34], 0.08, [0, 0.62, -0.28]);
  seat.box(LEATHER, [0.36 * roomy, 0.36, 0.09], 0.08, [0, 0.98, -0.72], [-0.2, 0, 0]);
  for (const k of [-1, 1]) seat.limb(LEATHER, [k * 0.36 * roomy, 0.76, -0.1], [k * 0.36 * roomy, 1.02, -0.66], 0.075, 0.08);
  s.add(seat.build(0.055), null);
  s.use('leather').tube(st.accent, [[-0.35 * roomy, 0.7, -0.66], [-0.36 * roomy, 1.22, -0.76], [-0.24 * roomy, 1.35, -0.8], [0.24 * roomy, 1.35, -0.8], [0.36 * roomy, 1.22, -0.76], [0.35 * roomy, 0.7, -0.66]], 0.024, 50, 8);
  s.use('metal').pill(STEEL, 0.035, 0.42, [0, 0.98, 0.74], [-0.95, 0, 0], 12);
  const at: V3 = [0, 1.12, 0.56], tip: V3 = [WHEEL.tilt, 0, 0];
  s.use('leather').ring('#26211F', 0.23, 0.034, at, tip, 1, 36);
  s.use('metal');
  for (const a of [0.5, 2.64, 4.71]) s.add(new THREE.BoxGeometry(0.2, 0.035, 0.014).translate(0.11, 0, 0).rotateZ(a), STEEL, { p: at, r: tip });
  s.use('paint').ball(st.accent, 0.055, at, [1, 1, 0.6], 14);
  s.use('metal').add(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 20).rotateX(Math.PI / 2 - 0.5), DARK, { p: [0, 0.98, 0.62] });

  engine(s, st);

  if (st.character === 'pip') {
    for (const k of [-1, 1]) for (const [x, z, r] of [[0.36, 1.05, 0.12], [0.3, -1.0, 0.13]] as const) s.use('paint').add(roundel(body, [k * x, 1.4, z], r, [0, -1, 0])(0.006), C.cream);
  } else if (st.character === 'grumbleboot') {
    // A grille with upright bars, a mascot and a strap over the bonnet.
    s.use('chrome').add(new THREE.TorusGeometry(0.2, 0.03, 10, 30), CHROME, { p: [0, 0.68, 1.63], s: [1.05, 1.15, 1] });
    s.use('metal').add(new THREE.CircleGeometry(0.2, 24), DARK, { p: [0, 0.68, 1.625], s: [1.05, 1.15, 1] });
    s.use('chrome');
    for (let i = -3; i <= 3; i++) s.pill(CHROME, 0.011, 0.44 * Math.sqrt(1 - (i / 4.2) ** 2) - 0.02, [i * 0.052, 0.68, 1.645], [0, 0, 0], 6);
    s.lathe(BRASS, [[0.02, 0], [0.05, 0.01], [0.035, 0.06], [0.05, 0.12], [0.02, 0.19]], { p: [0, 0.96, 1.38] }, 16);
    s.use('leather').add(body.decal((u, v) => [(u - 0.5) * 1.0, 2, 0.98 + (v - 0.5) * 0.08], [0, -1, 0], 22, 1, 0.014), LEATHER);
  } else if (st.character === 'twigtuck') {
    // An acorn cap for a bonnet, and planks along the sides.
    const cap = new Clay().use('bark').soft(0.05).ball(C.nut, 0.42, [0, 0.82, 1.0], [1.05, 0.52, 1.05], [0.16, 0, 0]);
    cap.box(C.nut, [1, 0.3, 1], 0.05, [0, 0.52, 0.98], [0.16, 0, 0], true).limb(C.nut, [0, 1.0, 1.04], [0.03, 1.16, 1.12], 0.045, 0.035);
    s.add(cap.build(0.045), null);
    s.use('plank');
    for (const k of [-1, 1]) for (const y of [0.4, 0.57]) s.add(new THREE.BoxGeometry(0.05, 0.15, 0.92), y > 0.5 ? '#B98250' : '#A06C3E', { p: [k * (0.93 + (y - 0.5) * 0.1), y, -0.02], r: [0, 0, k * 0.12] });
  } else {
    // A wing at the back, and a basket for the knitting.
    s.use('paint').add(new THREE.CapsuleGeometry(0.04, 1.35, 6, 14).rotateZ(Math.PI / 2).scale(1, 1, 3.6), st.kartDark, { p: [0, 1.18, -1.36], r: [0.14, 0, 0] });
    s.use('metal');
    for (const k of [-1, 1]) {
      s.add(new THREE.BoxGeometry(0.035, 0.42, 0.14), DARK, { p: [k * 0.46, 0.97, -1.3], r: [0.2, 0, 0] });
      s.use('paint').add(new THREE.CylinderGeometry(0.15, 0.15, 0.03, 24).rotateZ(Math.PI / 2).scale(1, 0.8, 1.2), C.cream, { p: [k * 0.72, 1.18, -1.36] }).use('metal');
    }
  }
  return part(s);
}

/** A small engine on show behind the seat, with its exhausts. */
function engine(s: Sculpt, st: RacerStyle) {
  s.use('metal').add(new THREE.BoxGeometry(0.5, 0.24, 0.32), DARK, { p: [0, 0.78, -1.1] });
  for (const k of [-1, 1]) {
    // Cooling fins.
    for (let i = 0; i < 6; i++) s.add(new THREE.CylinderGeometry(0.115 - i * 0.004, 0.115 - i * 0.004, 0.016, 18), STEEL, { p: [k * 0.15, 0.92 + i * 0.032, -1.1] });
    s.add(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 16), DARK, { p: [k * 0.15, 0.98, -1.1] });
    s.use('chrome').ball(CHROME, 0.075, [k * 0.15, 1.11, -1.1], [1, 0.5, 1], 14);
    const out = st.character === 'grumbleboot';
    const metal = out ? BRASS : CHROME;
    s.tube(metal, [[k * 0.15, 0.9, -1.2], [k * 0.24, 0.84, -1.3], [k * 0.3, 0.74, -1.38], [k * 0.3, 0.74, -1.56]], 0.05, 24, 14);
    s.lathe(metal, out ? [[0.05, 0], [0.06, 0.1], [0.12, 0.2], [0.14, 0.21], [0.12, 0.19], [0.045, 0.08]] : [[0.066, 0], [0.076, 0.03], [0.076, 0.17], [0.062, 0.18], [0.055, 0.1]], { p: [k * 0.3, 0.74, -1.5], r: [-Math.PI / 2, 0, 0] }, 20);
    s.use('metal').add(new THREE.CircleGeometry(0.056, 16).rotateY(Math.PI), '#111214', { p: [k * 0.3, 0.74, -1.62] });
  }
}

// ---- Wheels ----

function buildWheels(st: RacerStyle, root: THREE.Group) {
  const geo = () => {
    const s = new Sculpt(), side = -Math.PI / 2;
    // Tyre: flat tread, round shoulders, then in to the rim on both sides.
    const tyre: [number, number][] = [[0.27, -0.2], [0.31, -0.235], [0.39, -0.245], [0.435, -0.22], [0.455, -0.17], [0.458, -0.06], [0.44, -0.05], [0.44, 0.05], [0.458, 0.06], [0.455, 0.17], [0.435, 0.22], [0.39, 0.245], [0.31, 0.235], [0.27, 0.2]];
    s.use('rubber').lathe(TYRE, tyre, { r: [0, 0, side] }, 40);
    // Blocks of tread in two rows, set a little askew.
    const block = new THREE.BoxGeometry(0.115, 0.03, 0.07);
    for (let i = 0; i < 26; i++) for (const k of [-1, 1]) {
      const a = ((i + (k > 0 ? 0.5 : 0)) / 26) * Math.PI * 2;
      s.add(block.clone().rotateY(k * 0.45).translate(k * 0.125, 0.462, 0).rotateX(a), TYRE);
    }
    // Rim: a painted dish, five spokes and a chrome nut, the same from both sides.
    for (const k of [-1, 1]) {
      const dish: [number, number][] = [[0.29, 0.215], [0.275, 0.225], [0.255, 0.2], [0.24, 0.1], [0.05, 0.08]];
      s.use('chrome').lathe(CHROME, dish.map(([r, y]) => [r, y] as [number, number]), { r: [0, 0, k * side] }, 36);
      s.use('paint').ring(st.accent, 0.262, 0.018, [k * 0.212, 0, 0], [0, Math.PI / 2, 0], 1, 36);
      for (let i = 0; i < 5; i++) s.add(new THREE.BoxGeometry(0.05, 0.2, 0.085).translate(0, 0.155, 0).rotateX((i / 5) * Math.PI * 2).translate(k * 0.165, 0, 0), st.accent);
      s.ball(st.accent, 0.085, [k * 0.165, 0, 0], [0.7, 1, 1], 18);
      s.use('chrome').add(new THREE.CylinderGeometry(0.034, 0.04, 0.05, 6).rotateZ(Math.PI / 2), CHROME, { p: [k * 0.235, 0, 0] });
      s.use('metal').add(new THREE.CylinderGeometry(0.17, 0.17, 0.012, 24).rotateZ(Math.PI / 2), STEEL, { p: [k * 0.1, 0, 0] });
    }
    return part(s);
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

// ---- Drivers ----

/** An eye with a coloured iris behind clear glass, looking down the road, under a soft lid. */
function eye(s: Sculpt, p: V3, r: number, iris: string, lid: string, skin: Surface, open = 0.62, turn = 0, tilt = 0) {
  const look = new THREE.Euler(-0.06, turn, 0, 'YXZ'), q = new THREE.Quaternion().setFromEuler(look);
  const put = (g: THREE.BufferGeometry) => g.applyQuaternion(q).translate(...p);
  s.use('glass').add(put(new THREE.SphereGeometry(r, 26, 18)), '#F7F5EF');
  const deep = shade(iris, 0.35), light = mix(iris, '#FFFFFF', 0.25);
  s.add(put(new THREE.SphereGeometry(r * 1.012, 30, 16, 0, Math.PI * 2, 0, 0.86).rotateX(Math.PI / 2)), (x, y, z) => {
    const v = new THREE.Vector3(x - p[0], y - p[1], z - p[2]).applyQuaternion(q.clone().invert()), a = Math.atan2(Math.hypot(v.x, v.y), v.z);
    return a < 0.42 ? '#0B0B0F' : a > 0.78 ? deep : a > 0.6 ? iris : light;
  });
  // The glint that makes it look alive.
  s.add(put(new THREE.SphereGeometry(r * 1.03, 12, 5, 0, Math.PI * 2, 0, 0.13).rotateX(Math.PI / 2 - 0.36).rotateY(-0.3)), '#FFFFFF');
  s.use(skin).add(new THREE.SphereGeometry(r * 1.09, 26, 12, 0, Math.PI * 2, 0, Math.PI * open * 0.62).rotateX(-0.32).rotateZ(tilt).applyQuaternion(q).translate(...p), lid);
}

/** The steering wheel, which sits at the same place in every kart. Measured from the driver's seat. */
const WHEEL = { at: [0, 0.5, 0.84] as V3, tilt: 0.65, r: 0.23 };

interface Arm {
  /** The shoulder, and which side of the wheel it reaches for: 1 or -1. */
  from: V3; side: number;
  colour: string; skin: Surface; fuzz?: number; radii?: [number, number, number];
  glove: string; cuff: string; bare?: Surface;
  /** Rounds off the modelling: colours and feathers. */
  finish?: (limb: Clay) => void;
  dress?: (s: Sculpt, limb: Clay, skin: THREE.BufferGeometry) => void;
}

/** An arm that bends at the elbow, with a gloved hand closed around the rim of the steering wheel. Its middle is the shoulder. */
function arm(o: Arm) {
  const { from, side } = o, a = 0.3, tilt = WHEEL.tilt;
  // Three ways to go from where the hand holds the rim: outwards, along the rim, and towards the driver.
  const turned = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
  const out = turned(Math.cos(a) * side, Math.sin(a), 0), along = turned(-Math.sin(a) * side, Math.cos(a), 0), near = turned(0, 0, -1);
  const rim = new THREE.Vector3(...WHEEL.at).addScaledVector(out, WHEEL.r).sub(new THREE.Vector3(...from));
  const at = (x: number, y: number, z: number): V3 => { const p = rim.clone().addScaledVector(out, x).addScaledVector(along, y).addScaledVector(near, z); return [p.x, p.y, p.z]; };

  const hand = new Clay().use(o.bare ?? 'leather').soft(0.035);
  hand.limb(o.glove, at(0.065, -0.05, 0.05), at(0.065, 0.055, 0.05), 0.07).ball(o.glove, 0.085, at(0.08, 0, 0.075));
  hand.soft(0.012);
  for (let i = 0; i < 4; i++) {
    // Each finger goes over the far side of the rim and comes back towards the palm.
    const y = (i - 1.5) * 0.054, r = i === 3 ? 0.03 : 0.034, k = 1 - Math.abs(i - 1.3) * 0.06;
    hand.rope(o.glove, [at(0.085, y, 0.02), at(0.082 * k, y, -0.05), at(0.015, y * 0.96, -0.082 * k), at(-0.05, y * 0.92, -0.05)], [r, r * 0.88]);
  }
  hand.rope(o.glove, [at(0.05, 0.03, 0.085), at(-0.005, 0.075, 0.082), at(-0.045, 0.12, 0.05)], [0.04, 0.03]);

  const wrist = at(0.1, -0.015, 0.16), elbow: V3 = [wrist[0] * 0.42 + side * 0.13, wrist[1] * 0.45 - 0.07, wrist[2] * 0.48];
  const limb = new Clay().use(o.skin, o.fuzz ?? 1).soft(0.06).rope(o.colour, [[0, 0, 0], elbow, wrist], o.radii ?? [0.135, 0.11, 0.088]);
  o.finish?.(limb);
  // No fur over the cuff.
  limb.wash((p) => clamp((Math.hypot(p.x - wrist[0], p.y - wrist[1], p.z - wrist[2]) - 0.1) / 0.08, 0, 1));
  const s = new Sculpt().add(hand.build(0.021), null);
  // The cuff of the glove, with a strap.
  const down = new THREE.Vector3(...wrist).sub(new THREE.Vector3(...at(0.07, 0, 0.07))).normalize(), q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, down)), place = at(0.075, -0.004, 0.09);
  s.use(o.bare === 'skin' ? 'cloth' : 'leather').lathe(o.cuff, [[0.05, 0], [0.078, 0.005], [0.088, 0.03], [0.105, 0.115], [0.114, 0.12], [0.112, 0.132], [0.09, 0.13]], { p: place, r: [q.x, q.y, q.z] }, 24);
  const shape = limb.build(0.05);
  if (o.skin === 'fur') return part(s, { shape, length: 0.1 });
  o.dress?.(s, limb, shape);
  return part(s.add(shape, null));
}

/** Puts an arm on a driver. */
function addArm(m: RacerModel, o: Arm) {
  const a = arm(o);
  a.position.set(...o.from);
  m.driver.add(a);
  m.arms.push(a);
}

const both = (f: (side: number) => void) => [1, -1].forEach(f);
/** Regions for clothes: below zero inside. */
const within = (low: number, high: number) => (y: number) => Math.max(low - y, y - high);
const near = (x: number, y: number, z: number, p: V3, r: number, s: V3 = [1, 1, 1]) => Math.hypot((x - p[0]) / s[0], (y - p[1]) / s[1], (z - p[2]) / s[2]) - r;
const paint = (c: THREE.Color, to: string, t: number) => { c.lerp(INK.set(to), clamp(t, 0, 1)); };
const INK = new THREE.Color();

/** A brass button sewn onto something. */
function button(s: Sculpt, on: Clay, x: number, y: number, r = 0.026) {
  const p = on.hit(new THREE.Vector3(x, y, 1.4), new THREE.Vector3(0, 0, -1));
  if (p) s.use('chrome').lathe(BRASS, [[0.002, 0.012], [r * 0.6, 0.008], [r * 0.8, 0.014], [r, 0.008], [r, -0.01]], { p: [p.x, p.y, p.z], r: [Math.PI / 2, 0, 0] }, 16);
}

/** A small round button nose with a wet shine. */
const nose = (s: Sculpt, p: V3, r: number, colour = '#2A1B22') => s.use('glass').ball(colour, r, p, [1.25, 0.85, 0.8], 18);

/** A smiling mouth: a curved hollow in the face, dark inside, with a tongue and a row of teeth. */
function grin(face: Clay, s: Sculpt, p: V3, w: number, drop: number, r: number, teeth: number, bend = 0.28) {
  const line = (k: number): V3 => [p[0] + k * w, p[1] + k * k * drop, p[2] - k * k * w * bend], pts = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map(line);
  const radii = [0.35, 0.75, 0.95, 1, 0.95, 0.75, 0.35].map((k) => k * r);
  const size = (i: number) => { const t = (i / 8) * 6, a = Math.min(5, Math.floor(t)); return radii[a] + (radii[a + 1] - radii[a]) * (t - a); };
  for (let i = 0; i < 8; i++) face.limb('#4A0F1A', pts[i], pts[i + 1], size(i), size(i + 1), true);
  const inside = new Clay().use('skin').soft(0.03).rope('#6B1524', pts.map(([x, y, z]) => [x, y, z - r * 0.62] as V3), radii.map((k) => k * 1.04));
  inside.ball('#E0667A', r * 0.8, [p[0], p[1] - r * 0.5, p[2] - r * 0.3], [1.25, 0.6, 0.9]);
  s.add(inside.build(r / 4.5), null).use('glass');
  for (let i = 0; i < teeth; i++) {
    const k = ((i + 0.5) / teeth - 0.5) * 1.25, q = line(k), t = (w * 1.25) / teeth / 2;
    s.pill('#F7F2E6', t * 0.96, r * 0.32, [q[0], q[1] + r * (0.78 - k * k * 0.5), q[2] - r * 0.16], [0.12, k * 0.7, k * 0.35], 14);
  }
}

function pip(st: RacerStyle, m: RacerModel) {
  const deep = shade(st.main, 0.5), pale = mix(st.main, C.cream, 0.78), light = mix(st.main, '#FFFFFF', 0.28);
  const body = new Clay().use('fur').soft(0.12).ball(st.main, 0.46, [0, 0.24, 0], [1.05, 1.05, 0.95]);
  both((k) => body.ball(st.main, 0.17, [k * 0.36, 0.42, 0.02]));
  // A racing vest with a band across it, and short trousers.
  const covered = (x: number, y: number, z: number) => Math.max(within(-0.02, 0.62)(y), -near(x, y, z, [0, 0.72, 0.3], 0.2, [1.1, 1, 1.4]), -near(x, y, z, [Math.sign(x) * 0.52, 0.44, 0.02], 0.2));
  const vest = new Clay().use('cloth').soft(0.02).wear('#F1EADB', body, 0.055, covered, [0, 0.3, 0], 0.7);
  vest.wash((p, _n, c) => { if (Math.abs(p.y - 0.3) < 0.062) paint(c, C.coral, 1); else if (Math.abs(p.y - 0.3) < 0.085) paint(c, st.dark, 1); });
  const fur = new Clay().use('fur').soft(0.12).ball(st.main, 0.46, [0, 0.24, 0], [1.05, 1.05, 0.95]).ball(pale, 0.3, [0, 0.5, 0.2], [0.9, 0.6, 0.8]);
  both((k) => fur.ball(st.main, 0.17, [k * 0.36, 0.42, 0.02]).limb(st.main, [k * 0.24, 0.02, 0.2], [k * 0.3, 0.06, 0.62], 0.16, 0.14));
  fur.wash((p, n, c) => { paint(c, deep, -n.z * 0.5 - n.y * 0.2); return covered(p.x, p.y, p.z) < 0.01 ? 0 : 1; });
  const s = new Sculpt().add(vest.build(0.032), null).use('leather');
  s.tube(st.dark, Array.from({ length: 9 }, (_, i) => { const a = -0.42 + (i / 8) * Math.PI * 1.0 + 0.42 - Math.PI / 2, x = Math.sin(a) * 0.21, y = 0.72 - Math.cos(a) * 0.2, p = vest.hit(new THREE.Vector3(x, y - 0.012, 1.4), new THREE.Vector3(0, 0, -1)); return [x, y - 0.006, (p?.z ?? 0.3) + 0.002] as V3; }), 0.013, 36, 6);
  const shorts = new Clay().use('cloth').soft(0.1).ball('#34506E', 0.44, [0, -0.02, 0.02], [1.04, 0.62, 1]);
  both((k) => shorts.limb('#34506E', [k * 0.24, 0.02, 0.2], [k * 0.29, 0.05, 0.46], 0.2, 0.185));
  s.add(shorts.build(0.045), null);
  // Trainers.
  both((k) => {
    const shoe = new Clay().use('cloth').soft(0.05).ball(C.lemon, 0.17, [k * 0.31, 0.12, 0.72], [0.9, 1.25, 0.78]).ball('#F4F0E6', 0.12, [k * 0.31, 0.24, 0.78], [1.15, 0.75, 0.8]);
    s.add(shoe.build(0.032), null).use('rubber').add(new THREE.CapsuleGeometry(0.115, 0.2, 6, 18).scale(1.22, 1, 0.42), '#B9763A', { p: [k * 0.31, 0.12, 0.86] });
    for (let i = -2; i <= 2; i++) s.add(new THREE.BoxGeometry(0.2 - Math.abs(i) * 0.02, 0.022, 0.02), '#6E431F', { p: [k * 0.31, 0.12 + i * 0.062, 0.908] });
    for (let i = 0; i < 3; i++) s.use('cloth').pill('#FFFFFF', 0.012, 0.12, [k * 0.31, 0.1 + i * 0.055, 0.6 - i * 0.006], [0, 0, Math.PI / 2], 6);
  });
  // A knitted scarf with its ends blowing behind.
  const scarf = new Clay().use('knit').soft(0.05), stripes = [C.lemon, C.coral];
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; scarf.ball(C.lemon, 0.1, [Math.sin(a) * 0.4, 0.6 - Math.cos(a) * 0.06, Math.cos(a) * 0.37 + 0.03], [1.2, 1.12, 1.2]); }
  scarf.rope(C.lemon, [[-0.22, 0.62, -0.3], [-0.38, 0.6, -0.55], [-0.36, 0.7, -0.8], [-0.46, 0.68, -1.04]], [0.085, 0.075]).rope(C.lemon, [[-0.16, 0.6, -0.32], [-0.22, 0.46, -0.56], [-0.18, 0.5, -0.82]], [0.08, 0.07]);
  scarf.wash((p, _n, c) => { const t = p.z < -0.42 ? p.z / 0.09 : (Math.atan2(p.x, p.z) + 7) * 2.2; if (Math.abs(Math.floor(t)) % 2) paint(c, stripes[1], 1); });
  s.add(scarf.build(0.04), null);
  m.driver.add(part(s, { shape: fur.build(0.065), length: 0.13 }));
  both((k) => addArm(m, { from: [k * 0.43, 0.42, 0.05], side: k, colour: st.main, skin: 'fur', glove: '#8A5A38', cuff: C.lemon, finish: (l) => { l.wash((p, n, c) => paint(c, deep, 0.15 - n.y * 0.5 - p.z * 0.2)); } }));

  // Head: broad cheeks, a pale muzzle with a big grin, round ears and a tuft.
  const h = new Clay().use('fur').soft(0.14);
  h.ball(st.main, 0.7, [0, 0.64, -0.02], [1.06, 1, 0.98]);
  for (const k of [-1, 1]) h.ball(st.main, 0.34, [k * 0.42, 0.42, 0.2], [1, 0.9, 1]);
  h.use('fur', 0.4).soft(0.07).ball(mix(st.main, C.cream, 0.72), 0.4, [0, 0.42, 0.42], [1.15, 0.78, 0.8]);
  h.use('fur', 1).soft(0.06);
  for (const k of [-1, 1]) h.ball(st.main, 0.23, [k * 0.6, 1.17, -0.08], [1, 1.05, 0.55], [0, 0, -k * 0.25]);
  h.wash((p, n, c) => { paint(c, deep, -n.z * 0.55 - 0.05); paint(c, light, (p.y - 0.95) * 0.8 * (0.6 + n.z)); return near(Math.abs(p.x), p.y, p.z, [0.62, 1.18, 0.06], 0.16, [1, 1.05, 1]) < 0 ? 0 : 1 - clamp(-n.y - 0.45, 0, 0.6); });
  h.use('fur', 1.7).limb(st.main, [0, 1.3, 0.02], [0.05, 1.5, -0.12], 0.09, 0.03).limb(st.dark, [0.06, 1.28, -0.02], [0.2, 1.42, -0.12], 0.07, 0.03);
  // Room for the eyes and the mouth.
  h.use('fur', 0.15).soft(0.05);
  for (const k of [-1, 1]) h.ball(st.dark, 0.235, [k * 0.25, 0.82, 0.62], 1, [0, 0, 0], true);
  const f = new Sculpt();
  grin(h, f, [0, 0.31, 0.76], 0.27, 0.13, 0.105, 4);
  for (const k of [-1, 1]) {
    eye(f, [k * 0.245, 0.82, 0.52], 0.21, '#3E8E5A', mix(st.main, st.dark, 0.5), 'skin', 0.36, k * -0.05, -k * 0.2);
    f.use('skin').ball('#F2989C', 0.15, [k * 0.62, 1.18, 0.02], [1, 1.05, 0.4], 18, [0, 0, -k * 0.25]);
  }
  nose(f, [0, 0.62, 0.77], 0.085);
  const head = part(f, { shape: h.build(0.055), length: 0.17 });
  head.position.y = 0.64;
  m.driver.add(head);
  m.heads.push(head);
}

/** A boot two sizes too big: toe cap, welt, heel, folded cuff and laces. It stands on y = 0 with its toe forwards. */
function boot(s: Sculpt, side: number, p: V3, r: V3) {
  const hide = '#6E4328', dark = '#4A2A18', one = new Sculpt();
  const b = new Clay().use('leather').soft(0.07).limb(hide, [0, 0.16, -0.02], [0, 0.42, -0.04], 0.125, 0.135).ball(hide, 0.16, [0, 0.13, 0.15], [0.98, 0.78, 1.35]);
  b.soft(0.02).ball(dark, 0.158, [0, 0.13, 0.28], [1.03, 0.82, 0.92]).ball(dark, 0.13, [0, 0.12, -0.06], [1.08, 0.9, 1]);
  b.box(hide, [0.5, 0.2, 0.8], 0.01, [0, -0.17, 0], [0, 0, 0], true);
  b.wash((q, _n, c) => paint(c, '#2A170D', 0.55 - q.y * 5));
  one.add(b.build(0.026), null);
  const sole = new Clay().use('rubber').soft(0.02).wear('#1F1916', b, 0.026, (_x, y) => Math.max(0.018 - y, y - 0.058), [0, 0.05, 0.12], 0.4);
  sole.box('#1F1916', [0.12, 0.035, 0.09], 0.02, [0, 0.01, -0.07]);
  one.add(sole.build(0.024), null);
  one.use('leather').lathe('#A06C42', [[0.12, 0.36], [0.15, 0.37], [0.168, 0.4], [0.165, 0.45], [0.148, 0.468], [0.12, 0.46], [0.11, 0.4]], { p: [0, 0, -0.038] }, 28);
  one.ring('#A06C42', 0.035, 0.012, [0, 0.48, -0.19], [0, 0, 0], 1, 14);
  // Eyelets, and laces crossing between them.
  const row = (y: number, x: number) => b.hit(new THREE.Vector3(x, y + 0.12, 0.7), new THREE.Vector3(0, -0.2, -1).normalize());
  const holes = [0.21, 0.25, 0.295, 0.345].map((y) => [-1, 1].map((k) => row(y, k * 0.05)!));
  one.use('chrome');
  for (const h of holes.flat()) one.ball(BRASS, 0.013, [h.x, h.y, h.z], 1, 8);
  one.use('cloth');
  holes.forEach((h, i) => {
    const lace = (a: THREE.Vector3, z: THREE.Vector3) => one.tube(C.cream, [[a.x, a.y, a.z + 0.008], [(a.x + z.x) / 2, (a.y + z.y) / 2, (a.z + z.z) / 2 + 0.024], [z.x, z.y, z.z + 0.008]], 0.0085, 8, 6);
    lace(h[0], h[1]);
    if (holes[i + 1]) { lace(h[0], holes[i + 1][1]); lace(h[1], holes[i + 1][0]); }
  });
  const t = holes[3][0], knot: V3 = [0, t.y + 0.012, t.z + 0.03];
  for (const k of [-1, 1]) one.ring(C.cream, 0.036, 0.0085, [k * 0.04, knot[1] - 0.012, knot[2]], [0, 0, 0], [1.2, 0.75, 1], 14).pill(C.cream, 0.0085, 0.07, [k * 0.035, knot[1] - 0.05, knot[2] - 0.004], [0.2, 0, k * 0.4], 6);
  s.add(one.build(), null, { p, r: [r[0], r[1] * side, r[2] * side] });
}

function bird(st: RacerStyle, m: RacerModel) {
  const deep = shade(st.main, 0.52), warm = mix(st.main, '#FFB27A', 0.5), tint = new THREE.Color();
  // Darker down the back and paler at the front.
  const plume = (p: THREE.Vector3, n: THREE.Vector3) => { tint.set(st.main); paint(tint, deep, 0.35 - n.z * 0.75); paint(tint, warm, n.z * 0.9 - 0.45 + p.z * 0.3); return tint; };
  const s = new Sculpt();
  const b = new Clay().use('feather').soft(0.1);
  b.ball(st.main, 0.37, [0, 0.24, -0.02], [1, 1.25, 0.95]).limb(st.main, [0, 0.6, 0], [0, 1.14, 0.03], 0.2, 0.17);
  both((k) => b.ball(st.main, 0.16, [k * 0.27, 0.47, 0.01]));
  const skin = b.build(0.06), feathers = new Plumage();
  s.add(skin, null);
  feathers.cover(skin, { flow: () => new THREE.Vector3(0, -1, -0.1), size: (p) => (p.y > 0.72 || Math.abs(p.x) > 0.29 ? 0.15 : 0), colour: plume }, 11);
  // Tail.
  for (let i = -3; i <= 3; i++) for (const row of [0, 1]) feathers.feather(new THREE.Vector3(i * 0.04, 0.24 + row * 0.07, -0.32), new THREE.Vector3(i * 0.17, 0.62 - Math.abs(i) * 0.06, -0.75).normalize(), new THREE.Vector3(0, 0.75, 0.62), 0.62 - row * 0.2, 0.17, new THREE.Color(row ? st.main : deep), 0.08);

  // Shirt, waistcoat with lapels, pocket watch and trousers.
  const body = new Clay().soft(0.1).ball(st.main, 0.37, [0, 0.24, -0.02], [1, 1.25, 0.95]).ball(st.main, 0.2, [0, 0.62, 0]);
  both((k) => body.ball(st.main, 0.16, [k * 0.27, 0.47, 0.01]));
  const suit = '#3B3660', lining = '#574F86';
  const shirt = new Clay().use('cloth').soft(0.02).wear('#F2EBDD', body, 0.022, (x, y, z) => near(x, y, z, [0, 0.46, 0.3], 0.3), [0, 0.46, 0.2], 0.4);
  const vest = new Clay().use('cloth').soft(0.02).wear(suit, body, 0.045, (x, y, z) => Math.max(within(-0.08, 0.7)(y), -near(x, y, z, [0, 0.62, 0.36], 0.2, [0.85, 1.75, 1.4]), -near(x, y, z, [Math.sign(x) * 0.42, 0.5, 0.01], 0.185)), [0, 0.3, 0], 0.62);
  s.add(shirt.build(0.05), null).add(vest.build(0.032), null);
  both((k) => {
    const V = (t: number): [number, number] => { const a = -1.32 + t * 1.62; return [k * Math.cos(a) * 0.168, 0.62 + Math.sin(a) * 0.35]; };
    s.use('cloth').add(vest.decal((u, v) => { const [x, y] = V(v), w = (0.03 + 0.075 * Math.sin(Math.min(1, v * 1.25) * Math.PI) ** 0.7) * u; return [x + k * w, y - w * 0.4, 1.4]; }, [0, 0, -1], 4, 16, 0.012), lining);
  });
  for (const y of [0.22, 0.11, 0]) both((k) => button(s, vest, k * 0.055, y));
  s.use('chrome').tube(BRASS, [[0.06, 0.12, 0], [0.11, 0.055, 0], [0.18, 0.045, 0], [0.24, 0.1, 0]].map(([x, y]) => { const p = vest.hit(new THREE.Vector3(x, y, 1.4), new THREE.Vector3(0, 0, -1)); return [x, y, (p?.z ?? 0.3) + 0.008] as V3; }), 0.007, 24, 6);
  s.use('cloth').add(vest.decal((u, v) => [0.17 + u * 0.12, 0.1 + v * 0.022 + u * 0.02, 1.4], [0, 0, -1], 5, 1, 0.01), lining);
  // Wing collar and bow tie.
  s.lathe('#F2EBDD', [[0.205, 0.66], [0.225, 0.67], [0.222, 0.76], [0.245, 0.775], [0.262, 0.735], [0.268, 0.73], [0.25, 0.79], [0.215, 0.8], [0.2, 0.78]], {}, 32);
  s.use('cloth').ball(st.accent, 0.048, [0, 0.735, 0.285], [0.9, 1.05, 0.8], 14);
  both((k) => {
    const bow = new Clay().use('cloth').soft(0.05).ball(st.accent, 0.085, [k * 0.13, 0.74, 0.275], [0.55, 1, 0.42]).limb(st.accent, [k * 0.03, 0.735, 0.28], [k * 0.12, 0.74, 0.28], 0.025, 0.05);
    s.add(bow.build(0.024), null);
  });
  const trousers = new Clay().use('cloth').soft(0.08).ball('#54504C', 0.35, [0, 0.0, 0.04], [1.02, 0.7, 1.05]);
  both((k) => trousers.rope('#54504C', [[k * 0.18, 0.04, 0.16], [k * 0.47, 0.34, 0.46], [k * 0.55, 0.33, 0.6]], [0.17, 0.135, 0.12]));
  s.add(trousers.build(0.045), null);
  both((k) => {
    s.use('knit').lathe(st.accent, [[0.1, 0], [0.118, 0.01], [0.112, 0.16], [0.09, 0.17]], { p: [k * 0.575, 0.36, 0.72], r: [-0.9, 0, 0] }, 20);
    boot(s, k, [k * 0.6, 0.1, 0.78], [0.02, 0.16, 0]);
  });
  m.driver.add(part(s.add(feathers.build(), null)));

  both((k) => addArm(m, {
    from: [k * 0.35, 0.47, 0.03], side: k, colour: st.main, skin: 'feather', glove: '#5A3A28', cuff: '#7A5236',
    dress: (q, _limb, bare) => {
      const wing = new Plumage().cover(bare, { flow: () => new THREE.Vector3(k * 0.1, -0.35, 0.9), size: (p) => (p.z > 0.6 ? 0 : 0.15), colour: plume }, 21 + k);
      // Long flight feathers under the forearm.
      for (let i = 0; i < 7; i++) wing.feather(new THREE.Vector3(k * (0.13 - i * 0.004), -0.03 + i * 0.008, 0.06 + i * 0.06), new THREE.Vector3(k * 0.55, -0.62, -0.42 + i * 0.03).normalize(), new THREE.Vector3(k, 0.5, 0.2), 0.36 - i * 0.026, 0.13, new THREE.Color(i % 2 ? deep : st.dark), 0.06);
      q.add(wing.build(), null);
    },
  }));

  // Head: feathers swept back from the face, bad-tempered brows and a crest.
  const h = new Clay().use('feather').soft(0.1);
  h.ball(st.main, 0.4, [0, 0.25, 0], [1, 1.02, 1]);
  both((k) => h.ball(st.main, 0.18, [k * 0.24, 0.1, 0.13]));
  h.soft(0.04);
  both((k) => h.ball(deep, 0.165, [k * 0.17, 0.32, 0.4], 1, [0, 0, 0], true));
  const bare = h.build(0.05), f = new Sculpt().add(bare, null);
  const face = (p: THREE.Vector3) => Math.min(Math.hypot(Math.abs(p.x) - 0.165, p.y - 0.32, p.z - 0.33) - 0.17, Math.hypot(p.x, (p.y - 0.12) * 1.1, p.z - 0.4) - 0.16);
  const crown = new Plumage().cover(bare, {
    flow: (p) => new THREE.Vector3(p.x * 1.6, (p.y - 0.22) * 0.9 - 0.3, -1), size: (p) => { const d = face(p); return d < 0 || p.y > 0.58 ? 0 : Math.min(0.17, 0.085 + d * 0.3); }, colour: plume,
  }, 5);
  both((k) => {
    for (let i = 0; i < 6; i++) crown.feather(new THREE.Vector3(k * (0.045 + i * 0.05), 0.415 + i * 0.026, 0.47 - i * 0.032), new THREE.Vector3(k * 0.85, 0.42 + i * 0.05, 0.12 - i * 0.05).normalize(), new THREE.Vector3(k * 0.12, 0.35, 1), 0.2 - Math.abs(i - 2) * 0.015, 0.1, new THREE.Color(shade(st.main, 0.3)), 0.1);
    for (let i = 0; i < 5; i++) crown.feather(new THREE.Vector3(k * 0.37, 0.17 - i * 0.045, 0.06 - i * 0.02), new THREE.Vector3(k * 0.45, -0.25 - i * 0.12, -0.8).normalize(), new THREE.Vector3(k, 0.3, 0.3), 0.3 - i * 0.025, 0.12, new THREE.Color(i % 2 ? st.main : deep), 0.12);
  });
  for (let i = -2; i <= 2; i++) crown.feather(new THREE.Vector3(i * 0.05, 0.46, -0.34), new THREE.Vector3(i * 0.2, 0.25 - Math.abs(i) * 0.1, -1).normalize(), new THREE.Vector3(0, 1, 0.2), 0.36 - Math.abs(i) * 0.04, 0.13, new THREE.Color(i % 2 ? st.main : deep), 0.12);
  f.add(crown.build(), null);
  both((k) => eye(f, [k * 0.165, 0.32, 0.32], 0.15, '#B5762A', shade(st.main, 0.62), 'skin', 0.74, k * -0.04, k * 0.3));
  // Beak: a heavy, hooked upper half over a smaller lower one.
  const beak = new Clay().use('cap').soft(0.05);
  beak.limb('#EFA02F', [0, 0.17, 0.34], [0, 0.135, 0.62], 0.155, 0.1).limb('#EFA02F', [0, 0.12, 0.64], [0, -0.04, 0.785], 0.095, 0.022);
  beak.soft(0.012).limb('#C97318', [0, 0.015, 0.38], [0, -0.01, 0.6], 0.105, 0.055);
  beak.wash((p, n, c) => { paint(c, '#5A2F12', (p.z - 0.66) * 4.5); paint(c, '#D96F16', (0.42 - p.z) * 5); paint(c, '#FFC766', n.y * 0.5 - 0.15); });
  f.add(beak.build(0.028), null);
  both((k) => f.use('leather').ball('#3A1D0C', 0.021, [k * 0.075, 0.245, 0.5], [0.7, 0.6, 1.5], 10));
  // A monocle on a chain.
  f.use('chrome').ring(BRASS, 0.158, 0.014, [0.172, 0.315, 0.452], [0, 0.08, 0], 1, 36);
  f.tube(BRASS, [[0.32, 0.28, 0.45], [0.36, 0.1, 0.4], [0.33, -0.15, 0.3], [0.24, -0.36, 0.3]], 0.006, 30, 6);
  const head = part(f);
  head.position.y = 1.12;

  // Top hat in felt, with a silk band and a buckle.
  const t = new Sculpt().use('knit');
  const felt = '#23253F';
  t.lathe(felt, [[0.02, 0.0], [0.56, 0.005], [0.64, 0.035], [0.67, 0.075], [0.645, 0.1], [0.58, 0.07], [0.4, 0.075], [0.375, 0.11], [0.385, 0.3], [0.42, 0.6], [0.465, 0.86], [0.45, 0.9], [0.4, 0.92], [0.02, 0.9]], {}, 44);
  t.use('leather').lathe(st.accent, [[0.383, 0.1], [0.398, 0.11], [0.412, 0.27], [0.395, 0.28]], {}, 44);
  t.use('chrome');
  for (const [w, x, y] of [[0.2, 0, 0.085], [0.2, 0, -0.085], [0.03, 0.09, 0], [0.03, -0.09, 0]] as const) t.add(new THREE.BoxGeometry(w, w > 0.1 ? 0.026 : 0.19, 0.03), BRASS, { p: [x, 0.19 + y, 0.41] });
  const hat = part(t);
  hat.position.set(0, 0.54, -0.04);
  hat.rotation.set(-0.12, 0, 0.16);
  head.add(hat);
  m.hat = hat;
  m.driver.add(head);
  m.heads.push(head);
}

function squirrels(st: RacerStyle, m: RacerModel) {
  const colours = [st.main, st.dark];
  [0.42, -0.42].forEach((x, i) => {
    const col = colours[i], pale = '#F6DDB8', back = i ? -0.04 : 0.1, inner = i ? 1 : -1, deep = shade(col, 0.5);
    const b = new Clay().use('fur').soft(0.09);
    b.ball(col, 0.3, [x, 0.24, back], [1, 1.2, 0.95]).ball(pale, 0.2, [x, 0.22, back + 0.14], [0.95, 1.2, 0.8]);
    for (const k of [-1, 1]) b.limb(col, [x + k * 0.14, 0.06, back + 0.12], [x + k * 0.16, 0.06, back + 0.42], 0.1, 0.085);
    // Big curled tail with a pale tip.
    const T: V3[] = [[x, 0.08, back - 0.24], [x * 1.25, 0.34, back - 0.56], [x * 1.42, 0.78, back - 0.7], [x * 1.46, 1.12, back - 0.62], [x * 1.38, 1.3, back - 0.4], [x * 1.3, 1.2, back - 0.26]];
    b.use('fur', 1.6).soft(0.12).rope(col, T, [0.12, 0.22, 0.25, 0.23, 0.17, 0.1]);
    b.ball(pale, 0.13, T[5]);
    // One wears a flying jacket, the other a striped jumper.
    const body = new Clay().soft(0.09).ball(col, 0.3, [x, 0.24, back], [1, 1.2, 0.95]);
    both((k) => body.ball(col, 0.12, [x + k * 0.23, 0.42, back + 0.02]));
    const covered = (a: number, y: number, z: number) => Math.max(within(i ? 0.0 : 0.02, 0.56)(y), i ? -near(a, y, z, [x, 0.24, back + 0.36], 0.12, [0.8, 2.6, 1.5]) : -1, -near(a, y, z, [x + Math.sign(a - x) * 0.35, 0.43, back + 0.02], 0.12));
    const top = new Clay().use(i ? 'leather' : 'knit').soft(0.02).wear(i ? '#5B3A26' : st.accent, body, 0.045, covered, [x, 0.26, back], 0.5);
    if (!i) top.wash((p, _n, c) => { if (Math.floor((p.y + 0.02) / 0.085) % 2) paint(c, '#F4EBD8', 1); });
    b.wash((p, n, c) => { paint(c, deep, -n.z * 0.45 - 0.05); return covered(p.x, p.y, p.z) < 0.01 ? 0 : 1; });
    const s0 = new Sculpt().add(top.build(0.032), null), collar = new Clay().soft(0.05);
    for (let q = 0; q < 11; q++) { const a = (q / 11) * Math.PI * 2; collar.use(i ? 'fur' : 'knit').ball(i ? '#F3E9D6' : C.coral, i ? 0.085 : 0.08, [x + Math.sin(a) * 0.235, 0.55 - Math.cos(a) * 0.04, back + Math.cos(a) * 0.22 + 0.01]); }
    if (!i) collar.rope(C.coral, [[x + 0.08, 0.52, back + 0.24], [x + 0.12, 0.34, back + 0.37], [x + 0.1, 0.16, back + 0.38]], [0.06, 0.055]);
    s0.add(collar.build(0.036), null);
    // The arm that is not steering rests on the side of the kart.
    const spare = new Clay().use('fur').soft(0.05).rope(col, [[x - inner * 0.24, 0.42, back + 0.02], [x - inner * 0.38, 0.22, back + 0.16], [x - inner * 0.34, 0.12, back + 0.36]], [0.11, 0.085, 0.075]);
    const paw = new Clay().use('leather').soft(0.02).ball('#4A3122', 0.08, [x - inner * 0.34, 0.11, back + 0.43], [1, 0.7, 1]);
    for (let q = -1; q <= 1; q++) paw.limb('#4A3122', [x - inner * 0.34 + q * 0.05, 0.12, back + 0.46], [x - inner * 0.34 + q * 0.06, 0.06, back + 0.55], 0.03, 0.026);
    s0.add(paw.build(0.024), null);
    m.driver.add(part(s0, { shape: b.build(0.06), length: 0.1 }));
    m.driver.add(part(null, { shape: spare.build(0.05), length: 0.075 }));

    const h = new Clay().use('fur').soft(0.09);
    h.ball(col, 0.39, [0, 0.27, -0.02], [1.08, 0.95, 1]);
    for (const k of [-1, 1]) h.ball(pale, 0.18, [k * 0.13, 0.13, 0.27], [1, 0.85, 0.85]);
    h.soft(0.05);
    for (const k of [-1, 1]) h.limb(col, [k * 0.25, 0.52, -0.04], [k * 0.34, 0.84, -0.06], 0.12, 0.035);
    h.wash((_p, n, c) => paint(c, deep, -n.z * 0.5 - 0.05));
    h.use('fur', 0.1).soft(0.04);
    for (const k of [-1, 1]) h.ball(shade(col, 0.7), 0.155, [k * 0.18, 0.36, 0.38], 1, [0, 0, 0], true);
    const s = new Sculpt();
    for (const k of [-1, 1]) {
      eye(s, [k * 0.175, 0.36, 0.31], 0.145, '#6A4326', shade(col, 0.85), 'skin', i ? 0.7 : 0.55, k * -0.05, k * (i ? 0.22 : -0.1));
      s.use('skin').ball('#EFA59A', 0.07, [k * 0.3, 0.66, 0.045], [0.8, 1.6, 0.35], 14, [0, 0, -k * 0.27]);
    }
    nose(s, [0, 0.235, 0.46], 0.055);
    s.use('skin').ball('#7A1C2C', 0.09, [0, 0.03, 0.36], [1.2, 0.6, 0.6], 16);
    s.use('glass');
    for (const k of [-1, 1]) s.pill('#FBF6E9', 0.03, 0.05, [k * 0.031, 0.035, 0.42], [0.1, 0, 0], 10);
    if (i) {
      // Goggles pushed up on the forehead.
      s.use('leather').ring(LEATHER, 0.405, 0.035, [0, 0.44, -0.03], [Math.PI / 2 - 0.35, 0, 0], [1.06, 1, 1.5], 36);
      for (const k of [-1, 1]) {
        s.use('chrome').ring(BRASS, 0.105, 0.024, [k * 0.13, 0.62, 0.33], [-0.55, k * 0.25, 0], 1, 24);
        s.use('glass').ball('#3D7FA8', 0.1, [k * 0.13, 0.62, 0.325], [1, 1, 0.35], 18, [-0.55, k * 0.25, 0]);
      }
    } else {
      // A knitted hat with a bobble.
      s.use('knit').lathe(st.accent, [[0.41, 0], [0.4, 0.1], [0.33, 0.21], [0.2, 0.28], [0.02, 0.3]], { p: [0, 0.48, -0.06], r: [-0.16, 0, 0], s: [1.04, 1, 1] }, 30);
      s.ring(C.cream, 0.41, 0.05, [0, 0.49, -0.06], [Math.PI / 2 - 0.16, 0, 0], [1.04, 1, 1.2], 36);
      s.ball(C.cream, 0.1, [0, 0.8, -0.11], 1, 14);
    }
    const head = part(s, { shape: h.build(0.045), length: 0.085 });
    head.position.set(x, 0.6, back);
    m.driver.add(head);
    m.heads.push(head);

    addArm(m, { from: [x + inner * 0.22, 0.42, back + 0.04], side: -inner, colour: col, skin: 'fur', fuzz: 0.75, radii: [0.115, 0.09, 0.075], glove: '#4A3122', cuff: i ? '#5B3A26' : C.coral, finish: (l) => { l.wash((_p, n, c) => paint(c, deep, 0.1 - n.y * 0.4)); } });
  });
}

function nana(st: RacerStyle, m: RacerModel) {
  // A chunky jumper with a roll neck, and a skirt over her knees.
  const b = new Clay().use('knit').soft(0.09);
  b.ball(st.main, 0.36, [0, 0.3, 0], [1.02, 1.15, 0.92]).ball(st.dark, 0.36, [0, 0.02, 0.18], [1.1, 0.62, 1.15]);
  const s = new Sculpt().add(b.build(0.06), null).use('knit');
  s.ring(C.cream, 0.345, 0.05, [0, 0.3, 0], [Math.PI / 2, 0, 0], [1.03, 0.94, 1.2], 40).ring(st.dark, 0.35, 0.035, [0, 0.4, 0], [Math.PI / 2, 0, 0], [1.0, 0.92, 1.2], 40);
  for (let i = 0; i < 3; i++) s.ring(st.main, 0.19 - i * 0.012, 0.058, [0, 0.66 + i * 0.07, 0], [Math.PI / 2, 0, 0], 1, 30);
  s.use('latex');
  for (let i = 0; i < 13; i++) { const a = -1.15 + (i / 12) * 2.3; s.ball('#FBF3E4', 0.035, [Math.sin(a) * 0.29, 0.62 - Math.cos(a) * 0.1, 0.04 + Math.cos(a) * 0.29], 1, 12); }
  // A tartan rug over her knees.
  const rug = new Clay().use('cloth').soft(0.05).ball('#A3262B', 0.41, [0, -0.02, 0.24], [1.06, 0.6, 1.1]);
  rug.wash((p, _n, c) => { if (Math.abs((p.x * 4.5 + 20) % 1 - 0.5) < 0.16) paint(c, '#234236', 0.75); if (Math.abs((p.z * 4.5 + 20) % 1 - 0.5) < 0.16) paint(c, '#234236', 0.75); });
  s.add(rug.build(0.034), null);
  m.driver.add(part(s));
  both((k) => addArm(m, { from: [k * 0.34, 0.5, 0.05], side: k, colour: st.main, skin: 'knit', glove: '#A3262B', cuff: '#F3EFE8' }));

  const neck = new THREE.Group();
  neck.position.y = 0.68;
  const n = new Clay().use('skin').soft(0.05).rope(SKIN, [[0, -0.1, 0], [0, 0.25, -0.08], [0, 0.6, -0.04], [0, 0.98, 0.08]], [0.13, 0.115, 0.125]);
  neck.add(part(new Sculpt().add(n.build(0.045), null)));

  const h = new Clay().use('skin').soft(0.09);
  h.ball(SKIN, 0.4, [0, 0.27, 0], [0.98, 1, 0.98]).ball(SKIN, 0.2, [0, 0.04, 0.16], [1.05, 0.8, 1]);
  for (const k of [-1, 1]) h.ball('#F2A98F', 0.145, [k * 0.21, 0.13, 0.27]);
  h.soft(0.04).ball('#F0AE8E', 0.095, [0, 0.2, 0.43], [1, 0.95, 1.05]);
  for (const k of [-1, 1]) h.ball(SKIN, 0.085, [k * 0.4, 0.22, 0], [0.5, 1, 0.8]);
  h.soft(0.03);
  for (const k of [-1, 1]) h.ball(shade(SKIN, 0.85), 0.125, [k * 0.16, 0.34, 0.38], 1, [0, 0, 0], true);
  const f = new Sculpt();
  grin(h, f, [0, 0.0, 0.385], 0.15, 0.075, 0.05, 6, 0.5);
  f.add(h.build(0.03), null);
  for (const k of [-1, 1]) eye(f, [k * 0.16, 0.34, 0.31], 0.118, '#4A7FB5', '#B79BD8', 'skin', 0.62, k * -0.05, -k * 0.14);
  // Spectacles with wing-tipped frames and a chain.
  for (const k of [-1, 1]) {
    f.use('paint').ring(C.coralDark, 0.17, 0.021, [k * 0.185, 0.33, 0.44], [0, k * 0.16, 0], [1.05, 0.92, 1], 36);
    f.pill(C.coralDark, 0.021, 0.07, [k * 0.36, 0.43, 0.4], [0, 0, -k * 0.9], 8);
    f.pill(C.coralDark, 0.015, 0.36, [k * 0.385, 0.37, 0.19], [Math.PI / 2, 0, 0], 8);
  }
  f.pill(C.coralDark, 0.018, 0.03, [0, 0.35, 0.455], [0, 0, Math.PI / 2], 8);
  // Knitting needles through the bun.
  for (const [colour, a] of [[C.tangerine, 1], [C.teal, -1]] as const) {
    f.use('metal').pill('#C9CED6', 0.018, 0.62, [0, 0.93, -0.12], [0, 0, a], 10);
    f.use('paint').ball(colour, 0.05, [-Math.sin(a) * 0.35, 0.93 + Math.cos(a) * 0.35, -0.12], 1, 14);
  }
  // A cloud of white curls.
  const hair = new Clay().use('fur').soft(0.06), white = '#F3EFE8';
  for (const [x, y, z, r] of [[0, 0.58, -0.06, 0.27], [0.24, 0.53, -0.04, 0.19], [-0.24, 0.53, -0.04, 0.19], [0.35, 0.34, -0.1, 0.16], [-0.35, 0.34, -0.1, 0.16], [0.33, 0.16, -0.16, 0.14], [-0.33, 0.16, -0.16, 0.14], [0, 0.32, -0.22, 0.3], [0, 0.9, -0.12, 0.18], [0.12, 0.6, 0.18, 0.13], [-0.12, 0.6, 0.18, 0.13], [0.2, 0.12, -0.28, 0.17], [-0.2, 0.12, -0.28, 0.17]] as const) hair.ball(white, r, [x, y, z]);
  const head = part(f, { shape: hair.build(0.05), length: 0.07 });
  head.position.set(0, 0.92, 0.08);
  neck.add(head);
  m.driver.add(neck);
  m.neck = neck;
  m.heads.push(head);
}
