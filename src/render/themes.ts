import * as THREE from 'three';
import { farTower, mushroom, tower } from './props';
import { C, Sculpt } from './surfaces';

type V3 = [number, number, number];
type Geo = THREE.BufferGeometry;

/** A house up close, and a simple one for far away. */
type House = [near: Geo, far: Geo];
const house = (wall: string, timber: string, roof: string): House => [tower(wall, timber, roof), farTower(wall, timber, roof)];

/** The shapes that belong to one map. Anything left out is what Spring Hollow uses. */
export interface Theme {
  /** Three things that stand where Spring Hollow has giant mushrooms, about two units tall. */
  caps?: [Geo, Geo, Geo];
  houses?: [House, House, House];
  /** The tall landmark, instead of the lighthouse. */
  landmark?: Geo;
  /** Bounce pads. */
  bounce?: Geo;
  /** Gate over the road: x runs across it. `half` is half the way between its feet. */
  gate?: (half: number) => Geo;
  cross: Geo; roll: Geo; stomp: Geo;
  /** Glow added to the caps and gates at night. */
  glow?: string;
}

const ROUND = Math.PI * 2;
/** A pair of friendly eyes and a smile on the side facing +z. */
function face(s: Sculpt, y: number, z: number, k = 1) {
  s.use('glass');
  for (const x of [-0.42, 0.42]) s.ball('#FAF7EF', 0.34 * k, [x * k, y, z], 1, 12).ball('#111118', 0.17 * k, [x * k, y, z + 0.25 * k], 1, 10);
  return s.use('skin').ball('#7A1C2C', 0.24 * k, [0, y - 0.55 * k, z + 0.08], [1.4, 0.6, 0.5], 10);
}
const balloons = (s: Sculpt, y: number) => {
  for (const [x, z, c] of [[-1.3, 0, C.coral], [1.3, 0.3, C.lemon], [0, -1.2, C.teal], [0.1, 1.2, C.lilac]] as const) {
    s.use('knit').tube('#D9D4C8', [[x * 0.3, y, z * 0.3], [x, y + 3, z]], 0.04, 4, 5);
    s.use('latex').ball(c, 1.15, [x, y + 4.1, z], [1, 1.15, 1], 16);
  }
};
/** A half-hoop over the road, standing on two feet. */
const bow = (half: number, high: number): V3[] => Array.from({ length: 25 }, (_, i) => { const t = (i / 24) * Math.PI; return [Math.cos(t) * half, Math.pow(Math.sin(t), 0.6) * high, 0]; });

function doughnut() {
  const s = new Sculpt().use('sand').ring('#D9A05C', 1.45, 0.82, [0, 0, 0], [0, 0, 0], 1, 34);
  s.use('latex').ring('#F28BA8', 1.45, 0.8, [0, 0, 0.12], [0, 0, 0], 1, 34).ring('#F28BA8', 1.45, 0.8, [0, 0, -0.12], [0, 0, 0], 1, 34);
  for (let i = 0; i < 44; i++) {
    const a = i * 2.4, r = 1.1 + (i % 5) * 0.18, side = i % 2 ? 1 : -1;
    s.pill([C.lemon, C.teal, C.cream, C.lilac][i % 4], 0.06, 0.2, [Math.cos(a) * r, Math.sin(a) * r, side * 0.9], [0, 0, a * 3], 5);
  }
  return s.build();
}

function puddingpeak(): Theme {
  const gum = new Sculpt().use('latex').lathe('#6BCB77', [[1.9, 0], [1.95, 0.4], [1.75, 1.6], [1.25, 2.7], [0.6, 3.2], [0.02, 3.3]], {}, 28);
  face(gum, 1.75, 1.55, 1.1);
  gum.use('sand');
  for (let i = 0; i < 40; i++) { const a = i * 2.4, y = 0.3 + (i / 40) * 2.7, r = 1.95 - (y / 3.3) ** 2 * 1.5; gum.ball('#F4FBEF', 0.09, [Math.cos(a) * r, y, Math.sin(a) * r], 1, 6); }

  const cupcake = new Sculpt().use('knit').lathe((x, _y, z) => (Math.sin(Math.atan2(z, x) * 12) > 0 ? '#F2F0E6' : C.teal), [[0.4, 0], [0.62, 0.85]], {}, 48);
  cupcake.use('latex').lathe('#FFF1E0', [[0.02, 0.8], [0.78, 0.82], [0.82, 1], [0.6, 1.2], [0.64, 1.32], [0.42, 1.5], [0.44, 1.6], [0.18, 1.82], [0.02, 1.95]], {}, 28).ball(C.coral, 0.17, [0, 2.02, 0], 1, 14);
  const lolly = new Sculpt().use('plastic').pill('#FAF7EF', 0.07, 1.5, [0, 0.7, 0]);
  lolly.use('glass').add(new THREE.CylinderGeometry(0.68, 0.68, 0.2, 40, 1).rotateX(Math.PI / 2), C.coral, { p: [0, 1.85, 0] });
  for (const z of [-0.12, 0.12]) lolly.tube('#FFF8E7', Array.from({ length: 34 }, (_, i): V3 => [Math.cos(i * 0.5) * i * 0.019, 1.85 + Math.sin(i * 0.5) * i * 0.019, z]), 0.05, 100, 6);
  const cane = new Sculpt().use('plastic').add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(([[0, -0.1, 0], [0, 0.8, 0], [0, 1.6, 0], [0.18, 2, 0], [0.5, 2.1, 0], [0.75, 1.85, 0], [0.76, 1.6, 0]] as V3[]).map((p) => new THREE.Vector3(...p))), 80, 0.13, 14), (x, y) => (Math.sin((y + x * 0.7) * 16) > 0 ? '#E8404C' : '#FFF8E7'));

  // A pudding as big as a hill, with sauce running down it and a cherry on top.
  const pud = new Sculpt().use('sand').lathe('#C98A4C', [[17, -5], [17, 0.6], [16, 1.6], [0.02, 1.7]], {}, 48);
  pud.use('latex').lathe('#F6D27A', [[13, 1.4], [12.6, 6], [11.4, 14], [10.2, 22], [9.6, 25], [8.6, 26.4], [0.02, 26.8]], {}, 56);
  pud.lathe('#8A3F22', [[10.4, 22.4], [10.5, 25], [9.2, 27], [0.02, 27.6]], {}, 56);
  for (let i = 0; i < 13; i++) { const a = (i / 13) * ROUND, l = 5 + ((i * 7) % 5) * 1.9; pud.tube('#8A3F22', [[Math.cos(a) * 9.9, 25.4, Math.sin(a) * 9.9], [Math.cos(a) * 10.7, 23, Math.sin(a) * 10.7], [Math.cos(a) * (10.8 + l * 0.12), 23 - l, Math.sin(a) * (10.8 + l * 0.12)]], 1.15, 16, 10).ball('#8A3F22', 1.4, [Math.cos(a) * (10.8 + l * 0.12), 23 - l, Math.sin(a) * (10.8 + l * 0.12)], 1, 12); }
  pud.lathe('#FFF8E7', [[7, 27], [7.6, 28.6], [5, 30.6], [5.6, 31.6], [2.6, 34], [0.02, 35]], {}, 36).ball('#E0283A', 3.6, [0, 37, 0], 1, 26).use('bark').tube('#5C7A2C', [[0, 40, 0], [0.6, 43, 0], [2.6, 45.6, 0]], 0.28, 14, 8);

  const jelly = new Sculpt().use('latex').lathe(C.coral, [[2.7, 0], [2.75, 0.25], [2.3, 0.85], [0.02, 1]], {}, 30);
  for (let i = 0; i < 8; i++) jelly.ball('#FFF8E7', 0.42, [Math.cos(i * 0.785) * 2.15, 0.85, Math.sin(i * 0.785) * 2.15], [1, 0.6, 1], 10);
  return {
    caps: [cupcake.build(), lolly.build(), cane.build()],
    houses: [house('#C98A4C', '#FFF8E7', '#E8606E'), house('#D9A05C', '#FFF1E0', '#8A3F22'), house('#F3D9B0', '#E8606E', '#6BCB77')],
    landmark: pud.build(), bounce: jelly.build(), cross: gum.build(), roll: doughnut(), stomp: gum.build(),
    gate: (half) => {
      const s = new Sculpt().use('plastic'), pts = bow(half, 12);
      s.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 160, 0.85, 14), (x, y) => (Math.sin((Math.atan2(y / 12, x / half) * 22)) > 0 ? '#E8404C' : '#FFF8E7'));
      for (const k of [-1, 1]) s.use('latex').ball('#F28BA8', 2, [k * half, 0.6, 0], [1, 0.8, 1], 18);
      return s.build();
    },
  };
}

function snorewood(): Theme {
  const snail = new Sculpt().use('skin').tube('#C9B6E8', [[0, 0.45, -2], [0, 0.5, -0.6], [0, 0.55, 1], [0, 1, 1.9], [0, 1.9, 2.2]], 0.55, 24, 12);
  snail.use('plastic').lathe((x, y, z) => (Math.sin(Math.atan2(y, x) + Math.hypot(x, y) * 6 + z) > 0 ? C.teal : '#7B62C8'), [[0.02, -0.9], [1, -0.8], [1.6, -0.35], [1.75, 0], [1.6, 0.35], [1, 0.8], [0.02, 0.9]], { p: [0, 1.95, -0.6], r: [0, 0, Math.PI / 2] }, 34);
  snail.use('knit').lathe('#4C6CC8', [[0.62, 2.3], [0.55, 2.7], [0.3, 3.3], [0.05, 3.9]], { p: [0, 0, 2.1] }, 18).ball(C.cream, 0.24, [0, 3.95, 2.1]).ring(C.cream, 0.58, 0.14, [0, 2.35, 2.1], [Math.PI / 2, 0, 0]);
  // Eyes shut: it is walking in its sleep.
  for (const x of [-0.26, 0.26]) snail.use('skin').ring('#2B2D6E', 0.14, 0.035, [x, 2, 2.72], [0, 0, 0], [1, 0.6, 1], 12);

  const acorn = new Sculpt().use('plank').lathe('#B07A44', [[0.02, -2], [0.5, -1.75], [1.4, -0.9], [1.75, 0.1], [1.7, 0.5]], { r: [0, 0, Math.PI / 2] }, 26);
  acorn.use('knit').lathe('#6B4A30', [[1.95, 0.35], [2, 0.7], [1.6, 1.4], [0.7, 1.85], [0.02, 1.95]], { r: [0, 0, Math.PI / 2] }, 26).pill('#6B4A30', 0.16, 0.6, [-2.2, 0, 0], [0, 0, Math.PI / 2]);
  const lantern = (c: string) => {
    const s = new Sculpt().use('bark').tube('#4C4A6E', [[0, -0.1, 0], [0.06, 0.9, 0], [0, 1.7, 0], [0.3, 2.15, 0], [0.62, 2.05, 0]], 0.08, 24, 8);
    return s.use('latex').ball(c, 0.34, [0.62, 1.6, 0], [1, 1.15, 1], 18).use('metal').ring('#3A3D54', 0.2, 0.05, [0.62, 1.98, 0], [Math.PI / 2, 0, 0]).build();
  };
  // A sleepy moon tied to the top of a spiral stair, with a nightcap on.
  const moon = new Sculpt().use('rock').lathe('#5C5A86', [[15, -5], [13, 1], [6, 3], [0.02, 3.2]], {}, 36);
  moon.use('bark').lathe('#4C4A6E', [[4.6, 2], [2.8, 10], [2.2, 24], [2.6, 34], [4, 37]], {}, 30);
  for (let i = 0; i < 46; i++) { const a = i * 0.42; moon.use('plank').add(new THREE.BoxGeometry(3.2, 0.35, 1.3), '#8F86B8', { p: [Math.cos(a) * 4, 3 + i * 0.7, Math.sin(a) * 4], r: [0, -a, 0] }); }
  moon.use('latex').ball('#FFF0B8', 10, [0, 46, 0], 1, 40);
  for (const x of [-3.4, 3.4]) moon.use('skin').ring('#2B2D6E', 1.5, 0.28, [x, 47, 9.4], [0.05, x * 0.1, 0], [1, 0.5, 1], 20).use('latex').ball('#FFB0A8', 1.5, [x * 1.6, 44.4, 8], [1, 0.7, 0.4], 14);
  moon.use('skin').ball('#7A1C2C', 1.1, [0, 43.2, 9.5], [1, 0.8, 0.4], 14);
  moon.use('knit').tube('#4C6CC8', [[0, 54, 0], [1, 60, 0], [5, 64, 0], [10, 61, 0], [12, 57, 0]], 2.6, 40, 16).ball(C.cream, 2.6, [12, 55, 0], 1, 18).ring(C.cream, 6.6, 1.3, [0, 53.6, 0], [Math.PI / 2, 0, 0], 1, 34);
  const pillow = new Sculpt().use('knit').ball('#F1ECFA', 2.7, [0, 0.2, 0], [1, 0.32, 1], 26);
  for (let i = 0; i < 4; i++) pillow.ball('#B39DDB', 0.35, [Math.cos(i * 1.57 + 0.78) * 2.5, 0.25, Math.sin(i * 1.57 + 0.78) * 2.5], 1, 10);
  return {
    caps: [lantern('#FFE48A'), lantern('#8FF0E4'), mushroom('#B39DDB', '#F5EAF8')],
    houses: [house('#8C84C0', '#3A3A66', '#3F9A94'), house('#A49ACB', '#3A3A66', '#5C4A9A'), house('#7F8FC0', '#33345C', '#8E5AA0')],
    landmark: moon.build(), bounce: pillow.build(), cross: snail.build(), roll: acorn.build(), stomp: pillow.build(), glow: '#FFE9A8',
    gate: (half) => {
      const s = new Sculpt().use('bark').tube('#4C4A6E', bow(half, 12), 0.6, 90, 10);
      bow(half - 0.4, 11).forEach(([x, y], i) => {
        if (i < 3 || i > 21 || i % 2) return;
        s.use('knit').pill('#3A3D54', 0.05, 1.4, [x, y - 0.6, 0]);
        s.use('latex').ball(['#FFE48A', '#8FF0E4', '#FFB8D0'][i % 3], 0.8, [x, y - 2, 0], [1, 1.15, 1], 16);
      });
      return s.build();
    },
  };
}

function downtown(): Theme {
  // A stubby little bus with a driver-less grin.
  const bus = new Sculpt().use('paint').add(new THREE.BoxGeometry(3.1, 2.3, 4.2, 6, 6, 6), (_x, y) => (y > 0.1 ? '#FFF1D8' : C.coral), { p: [0, 1.95, 0] });
  bus.add(new THREE.BoxGeometry(3.3, 0.3, 4.4), C.ink, { p: [0, 3.2, 0] }).add(new THREE.BoxGeometry(3.4, 0.4, 4.6), C.ink, { p: [0, 0.8, 0] });
  bus.use('glass').add(new THREE.BoxGeometry(2.6, 0.85, 4.26), '#31465A', { p: [0, 2.55, 0] }).add(new THREE.BoxGeometry(3.16, 0.85, 3.4), '#31465A', { p: [0, 2.55, 0] });
  for (const x of [-1, 1]) bus.use('glass').ball('#FFF0B0', 0.36, [x, 1.4, 2.12], [1, 1, 0.5], 14).use('rubber').add(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 18).rotateZ(Math.PI / 2), '#1E2026', { p: [x * 1.5, 0.62, 1.3] }).add(new THREE.CylinderGeometry(0.62, 0.62, 0.5, 18).rotateZ(Math.PI / 2), '#1E2026', { p: [x * 1.5, 0.62, -1.3] });
  bus.use('metal').add(new THREE.BoxGeometry(2, 0.3, 0.2), '#C9CDD4', { p: [0, 1.15, 2.2] });

  // An alarm clock that keeps dropping in.
  const clock = new Sculpt().use('metal').add(new THREE.CylinderGeometry(2.6, 2.6, 1.7, 40).rotateX(Math.PI / 2), C.tangerine, { p: [0, 3.1, 0] });
  for (const z of [-0.9, 0.9]) {
    clock.use('plaster').add(new THREE.CylinderGeometry(2.25, 2.25, 0.1, 40).rotateX(Math.PI / 2), '#FFF8E7', { p: [0, 3.1, z] });
    for (let i = 0; i < 12; i++) clock.use('paint').ball(C.ink, i % 3 ? 0.11 : 0.2, [Math.sin(i * 0.5236) * 1.85, 3.1 + Math.cos(i * 0.5236) * 1.85, z * 1.07], [1, 1, 0.4], 8);
    clock.pill(C.ink, 0.1, 1.2, [0.35, 3.65, z * 1.1], [0, 0, -0.6]).pill(C.coral, 0.08, 1.5, [-0.5, 3.6, z * 1.12], [0, 0, 0.8]);
  }
  for (const x of [-1, 1]) clock.use('metal').ball('#D9B24A', 0.95, [x * 1.5, 5.6, 0], [1, 0.8, 1], 18).pill('#8C9096', 0.22, 0.9, [x * 1.4, 0.55, 0], [0, 0, x * 0.4]);
  balloons(clock, 5.8);

  const lamp = new Sculpt().use('metal').tube('#2B2D4E', [[0, -0.1, 0], [0.08, 0.8, 0], [-0.08, 1.6, 0], [0.12, 2.3, 0]], 0.08, 30, 10).lathe('#2B2D4E', [[0.32, -0.05], [0.3, 0.1], [0.1, 0.25]], {}, 18).use('latex').ball('#FFE9A0', 0.3, [0.13, 2.5, 0], 1, 16);
  const hydrant = new Sculpt().use('paint').lathe(C.coral, [[0.45, 0], [0.45, 0.12], [0.3, 0.16], [0.3, 1], [0.42, 1.04], [0.42, 1.14], [0.3, 1.2], [0.2, 1.42], [0.02, 1.48]], {}, 22).add(new THREE.CylinderGeometry(0.13, 0.13, 1, 12).rotateZ(Math.PI / 2), C.lemon, { p: [0, 0.75, 0] });
  const sign = new Sculpt().use('metal').pill('#8C9096', 0.07, 2.2, [0, 1.05, 0]);
  for (const [y, a, c] of [[2.05, 0.3, C.teal], [1.7, 2.4, C.lemon], [1.35, 4.2, C.coral]] as const) sign.use('paint').add(new THREE.BoxGeometry(1.1, 0.24, 0.07), c, { p: [Math.cos(a) * 0.4, y, -Math.sin(a) * 0.4], r: [0, a, 0.12] });

  // Half the houses stand on their heads.
  const over = (pair: House) => pair.map((g) => { const s = new Sculpt().use('rock').lathe('#8A7A84', [[2.4, -1.4], [2.2, 0.5], [1.2, 0.9], [0.02, 0.95]], {}, 20); return s.add(g, null, { p: [0, 20.6, 0], r: [Math.PI, 0, 0.07] }).build(); }) as House;
  const hall = new Sculpt().use('rock').lathe('#7C6A84', [[15, -5], [14, 1.2], [9, 2.4], [0.02, 2.6]], {}, 8);
  hall.use('shingle').lathe('#3E4A8A', [[0.4, 1.6], [4, 8], [7.6, 15], [9, 16]], {}, 4);
  hall.use('plaster').add(new THREE.BoxGeometry(11, 34, 11, 1, 12, 1), (_x, y) => (Math.floor(y / 2.84) % 2 ? '#F0D2A8' : '#E8B684'), { p: [0, 33, 0], r: [0, Math.PI / 4, 0.03] });
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + Math.PI / 4, out = (d: number, x: number, y: number): V3 => [Math.sin(a) * d + Math.cos(a) * x, y, Math.cos(a) * d - Math.sin(a) * x];
    hall.use('plaster').add(new THREE.CylinderGeometry(4.3, 4.3, 0.6, 36).rotateX(Math.PI / 2), '#FFF8E7', { p: out(5.7, 0, 24), r: [0, a, 0] });
    hall.use('metal').add(new THREE.TorusGeometry(4.3, 0.35, 8, 36), C.ink, { p: out(5.9, 0, 24), r: [0, a, 0] }).add(new THREE.BoxGeometry(0.4, 3.2, 0.3), C.ink, { p: out(6.2, 0.9, 22.8), r: [0, a, 0.5] }).add(new THREE.BoxGeometry(0.4, 2.3, 0.3), C.coral, { p: out(6.2, -0.7, 24.6), r: [0, a, 0.9] });
    for (const y of [34, 40, 46]) for (const x of [-2.6, 2.6]) hall.use('glass').add(new THREE.BoxGeometry(1.7, 3, 0.4), '#FFDD8A', { p: out(5.5, x, y), r: [0, a, 0] });
  }
  hall.use('rock').add(new THREE.BoxGeometry(14, 2, 14), '#7C6A84', { p: [0, 50.6, 0], r: [0, Math.PI / 4, 0.03] });
  const drain = new Sculpt().use('metal').lathe('#C9A24A', [[2.7, 0], [2.7, 0.35], [2.3, 0.6], [0.02, 0.7]], {}, 30);
  for (let i = 0; i < 9; i++) drain.ring('#8C6A2A', 0.3 + i * 0.27, 0.06, [0, 0.72 - i * 0.012, 0], [Math.PI / 2, 0, 0], 1, 26);
  return {
    caps: [lamp.build(), hydrant.build(), sign.build()],
    houses: [over(house('#F0C890', '#5A3A4A', '#4A5AA0')), house('#E8A878', '#4A3450', '#8A3F5A'), over(house('#D8B8C8', '#3E3A66', '#C8562E'))],
    landmark: hall.build(), bounce: drain.build(), cross: bus.build(), roll: bus.build(), stomp: clock.build(), glow: '#FFC870',
    gate: (half) => {
      // A row of upside-down lamps on a beam between two crooked posts.
      const s = new Sculpt().use('metal');
      for (const k of [-1, 1]) s.tube('#2B2D4E', [[k * half, 0, 0], [k * (half + 0.8), 5, 0], [k * (half - 0.3), 10.5, 0]], 0.55, 20, 12);
      s.tube('#2B2D4E', [[-half, 10.4, 0], [0, 11.4, 0], [half, 10.4, 0]], 0.4, 30, 10);
      for (let i = -4; i <= 4; i++) s.use('metal').lathe('#C9A24A', [[0.95, 0], [0.5, 0.7], [0.1, 1]], { p: [(i * half) / 5, 9.9, 0] }, 16).use('latex').ball('#FFE9A0', 0.55, [(i * half) / 5, 9.8, 0], 1, 12);
      return s.build();
    },
  };
}

function fizzwater(): Theme {
  const crab = new Sculpt().use('plastic').ball('#FF7A4D', 1.7, [0, 1.35, 0], [1.25, 0.72, 0.9], 26);
  face(crab, 2.6, 0.55, 0.9);
  for (const k of [-1, 1]) {
    crab.use('plastic').pill('#FF7A4D', 0.12, 0.8, [k * 0.38, 2, 0.5]);
    crab.tube('#FF7A4D', [[k * 1.7, 1.4, 0.6], [k * 2.5, 1.8, 1.1], [k * 2.4, 2.7, 1.3]], 0.24, 14, 8).ball('#FF9A6A', 0.72, [k * 2.35, 3.1, 1.3], [1, 1.15, 0.6], 16);
    for (let i = 0; i < 3; i++) crab.tube('#E8623A', [[k * 1.5, 1.1, -0.7 + i * 0.55], [k * 2.4, 1.1, -0.9 + i * 0.6], [k * 2.7, 0, -1 + i * 0.7]], 0.15, 10, 7);
  }
  const palm = new Sculpt().use('bark').tube('#A8784A', [[0, -0.1, 0], [0.08, 0.7, 0], [0.24, 1.4, 0], [0.5, 2, 0]], 0.09, 24, 9);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * ROUND, c = Math.cos(a), z = Math.sin(a), side = new THREE.Vector3(-z, 0, c), grow = new THREE.Vector3(c, 0.12, z).normalize();
    palm.leaves('bough', i % 2 ? '#5FB04A' : '#7CC457', [0.5 + c * 0.02, 2.02, z * 0.02], grow, side, 0.5, 1.15, [0.5, 1.2, 0], 0.02, 0.28);
  }
  palm.use('bark').ball('#7A5030', 0.12, [0.58, 1.92, 0.1]).ball('#7A5030', 0.12, [0.44, 1.9, -0.1]);
  const shade = new Sculpt().use('plank').pill('#E8DCC0', 0.045, 2, [0, 0.95, 0]).use('knit').lathe((x, _y, z) => (Math.sin(Math.atan2(z, x) * 5) > 0 ? C.coral : '#FFF8E7'), [[1.15, 1.45], [0.9, 1.7], [0.5, 1.92], [0.02, 2.02]], {}, 60).lathe('#D8C8B0', [[0.02, 1.98], [0.88, 1.66], [1.13, 1.42]], { s: [0.98, 1, 0.98] }, 40);
  const shell = new Sculpt().use('plastic').lathe((_x, y) => (Math.sin(y * 16) > 0 ? '#FFD0B8' : '#FFF3E6'), Array.from({ length: 28 }, (_, i): [number, number] => [0.85 * (1 - i / 27) + 0.06 * Math.sin(i * 1.9) + 0.02, i * 0.065]), { r: [0, 0, 0.25] }, 26);

  // A fizzy bottle as tall as a tower, bubbling over.
  const pop = new Sculpt().use('sand').lathe('#E2CF92', [[16, -5], [14, 0.8], [10, 2], [0.02, 2.2]], {}, 40);
  pop.use('glass').lathe('#38C6B4', [[9.4, 1.6], [9.8, 3], [9.8, 22], [9, 27], [5.4, 34], [3.4, 40], [3.2, 48], [3.9, 48.6], [3.9, 50], [3.3, 50.4]], {}, 48);
  pop.use('paint').lathe((_x, y) => (y > 9.6 && y < 17.4 ? C.lemon : C.coral), [[9.95, 7.5], [9.95, 9.5], [9.95, 9.7], [9.95, 17.3], [9.95, 17.5], [9.95, 19.5]], {}, 48);
  for (let i = 0; i < 26; i++) { const a = i * 2.4, y = 50 + ((i * 5) % 9) * 0.9, r = 3.4 - (y - 50) * 0.25 + (i % 3) * 0.4; pop.use('latex').ball('#FFFDF5', 1.3 + (i % 4) * 0.35, [Math.cos(a) * r, y, Math.sin(a) * r], 1, 12); }
  for (let i = 0; i < 8; i++) { const a = i * 0.9 + 0.3, l = 4 + ((i * 3) % 5) * 2; pop.use('latex').tube('#FFFDF5', [[Math.cos(a) * 3.8, 50, Math.sin(a) * 3.8], [Math.cos(a) * 4, 46, Math.sin(a) * 4], [Math.cos(a) * (4.2 + l * 0.15), 44 - l, Math.sin(a) * (4.2 + l * 0.15)]], 0.7, 12, 8); }
  const ringy = new Sculpt().use('rubber');
  for (let i = 0; i < 8; i++) ringy.add(new THREE.TorusGeometry(2.1, 0.62, 10, 8, ROUND / 8), i % 2 ? C.coral : '#FFF8E7', { p: [0, 0.35, 0], r: [Math.PI / 2, 0, (i * ROUND) / 8] });
  ringy.use('knit').lathe(C.teal, [[1.8, 0.45], [1, 0.62], [0.02, 0.68]], {}, 24);
  const ball = new Sculpt().use('plastic').add(new THREE.SphereGeometry(2.1, 36, 24), (x, _y, z) => [C.coral, C.cream, C.lemon, C.cream, C.teal, C.cream][Math.floor(((Math.atan2(z, x) + Math.PI) / ROUND) * 5.999)]);
  return {
    caps: [palm.build(), shade.build(), shell.build()],
    houses: [house('#FFF3E0', '#4AA8B0', '#FF8A5C'), house('#D8F0EC', '#F0F0E8', '#2E9CA8'), house('#FFE3B0', '#E8F4F0', '#F0B840')],
    landmark: pop.build(), bounce: ringy.build(), cross: crab.build(), roll: ball.build(), stomp: crab.build(),
    gate: (half) => {
      const s = new Sculpt();
      for (const k of [-1, 1]) s.use('bark').tube('#A8784A', [[k * half, -0.3, 0], [k * (half + 0.6), 5, 0], [k * (half - 0.6), 11, 0]], 0.5, 20, 10);
      s.use('knit').tube('#D9C9A0', [[-half + 0.6, 10.6, 0], [0, 8.6, 0], [half - 0.6, 10.6, 0]], 0.12, 30, 6);
      for (let i = -6; i <= 6; i++) { const x = (i * (half - 1)) / 6.5, y = 8.6 + 2 * (x / half) ** 2; s.use('knit').add(new THREE.ConeGeometry(0.85, 1.9, 3, 1).rotateX(Math.PI), [C.coral, C.lemon, C.teal, C.cream][(i + 6) % 4], { p: [x, y - 1, 0], s: [1, 1, 0.12] }); }
      return s.build();
    },
  };
}

function drum(r: number, h: number, shell: string, at: V3, s: Sculpt, seg = 36) {
  const [x, y, z] = at;
  s.use('metal').lathe(shell, [[r * 0.7, 0], [r * 0.95, h * 0.35], [r, h]], { p: at }, seg);
  s.ring('#E0B050', r, r * 0.055, [x, y + h, z], [Math.PI / 2, 0, 0], 1, seg).ring('#E0B050', r * 0.72, r * 0.05, [x, y + 0.05, z], [Math.PI / 2, 0, 0], 1, seg);
  s.use('leather').lathe('#F4E6C8', [[r * 0.98, 0], [r * 0.6, r * 0.06], [0.02, r * 0.08]], { p: [x, y + h, z] }, seg);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * ROUND; s.use('knit').tube('#FFF1D0', [[x + Math.cos(a) * r, y + h, z + Math.sin(a) * r], [x + Math.cos(a + 0.4) * r * 0.86, y + h * 0.3, z + Math.sin(a + 0.4) * r * 0.86], [x + Math.cos(a + 0.8) * r, y + h, z + Math.sin(a + 0.8) * r]], r * 0.02, 10, 5); }
  return s;
}

function kettledrum(): Theme {
  // A drumstick as thick as a tree, lifted by balloons.
  const stick = new Sculpt().use('knit').ball(C.coral, 2.9, [0, 2.5, 0], [1, 0.88, 1], 30).use('plank').lathe('#D9A860', [[0.5, 4.5], [0.62, 6], [0.5, 10.5], [0.02, 10.9]], {}, 18);
  stick.use('metal').ring('#E0B050', 0.75, 0.2, [0, 5, 0], [Math.PI / 2, 0, 0]);
  balloons(stick, 9.6);
  const barrel = new Sculpt().use('plank').lathe('#A8683F', [[0.02, -1.9], [1.45, -1.9], [1.85, -0.9], [1.98, 0], [1.85, 0.9], [1.45, 1.9], [0.02, 1.9]], { r: [0, 0, Math.PI / 2] }, 28);
  for (const x of [-1.25, 0, 1.25]) barrel.use('metal').ring('#5A4A44', x ? 1.76 : 1.99, 0.1, [x, 0, 0], [0, Math.PI / 2, 0], 1, 32);
  for (const x of [-1.93, 1.93]) barrel.use('paint').ring('#F4E6C8', 0.8, 0.14, [x, 0, 0], [0, Math.PI / 2, 0]);
  const stack = drum(0.62, 0.85, '#B5502E', [0, 0, 0], new Sculpt());
  drum(0.48, 0.65, '#3F8A84', [0.05, 0.95, 0], stack);
  drum(0.32, 0.45, '#8A5AA0', [0, 1.68, 0.03], stack);
  const gong = new Sculpt().use('plank').pill('#6B3A28', 0.08, 2, [-0.85, 1, 0]).pill('#6B3A28', 0.08, 2, [0.85, 1, 0]).pill('#6B3A28', 0.08, 1.9, [0, 2.05, 0], [0, 0, Math.PI / 2]);
  gong.use('metal').lathe('#E0B050', [[0.72, 0], [0.7, 0.06], [0.3, 0.09], [0.22, 0.17], [0.02, 0.19]], { p: [0, 1.15, -0.05], r: [Math.PI / 2, 0, 0] }, 34).lathe('#C8963C', [[0.02, 0], [0.72, 0.02]], { p: [0, 1.15, -0.06], r: [Math.PI / 2, 0, 0] }, 34);
  const bell = new Sculpt().use('plank').tube('#6B3A28', [[-0.6, 0, 0], [-0.4, 1.6, 0], [0, 2.2, 0], [0.4, 1.6, 0], [0.6, 0, 0]], 0.08, 30, 8).use('metal').lathe('#D08A4A', [[0.5, 0.8], [0.44, 0.92], [0.3, 1.3], [0.2, 1.65], [0.02, 1.75]], {}, 26).ball('#8A5A2C', 0.12, [0, 0.8, 0]);
  const tall = new Sculpt().use('rock').lathe('#6A4A3C', [[17, -5], [15, 1], [11, 2.4], [0.02, 2.6]], {}, 36);
  drum(12, 15, '#B5502E', [0, 2, 0], tall, 48);
  drum(9, 11, '#3F8A84', [1, 18, 0], tall, 44);
  drum(6, 8, '#C8963C', [-0.6, 30, 0.6], tall, 40);
  for (const k of [-1, 1]) tall.use('plank').add(new THREE.CylinderGeometry(0.6, 0.8, 26, 14), '#D9A860', { p: [k * 6, 48, 0], r: [0.25, 0, k * 0.75] }).use('knit').ball(C.coral, 2.3, [k * -2.8, 39.4, -2.4 + (k + 1) * 0.4], 1, 18);
  const pad = drum(2.7, 0.75, '#B5502E', [0, -0.05, 0], new Sculpt());
  return {
    caps: [stack.build(), gong.build(), bell.build()],
    houses: [house('#E0B884', '#5A3428', '#3F8A84'), house('#D8A070', '#4A2E28', '#8A3A28'), house('#EAD0A0', '#6B3A28', '#6A5A90')],
    landmark: tall.build(), bounce: pad.build(), cross: barrel.build(), roll: barrel.build(), stomp: stick.build(),
    gate: (half) => {
      const s = new Sculpt();
      for (const k of [-1, 1]) {
        drum(2.2, 3.4, '#B5502E', [k * half, 0, 0], s);
        s.use('plank').add(new THREE.CylinderGeometry(0.42, 0.55, half * 1.62, 14), '#D9A860', { p: [k * half * 0.42, 9.2, k * 0.55], r: [0, 0, k * 0.94] });
        s.use('knit').ball(C.coral, 1.5, [k * -half * 0.234, 17.2, k * 0.55], 1, 18);
      }
      return s.build();
    },
  };
}

const THEMES: Record<string, () => Theme> = { puddingpeak, snorewood, upside_downtown: downtown, fizzwater_bay: fizzwater, kettledrum_heights: kettledrum };
export const themeOf = (map: string): Theme | null => THEMES[map]?.() ?? null;
