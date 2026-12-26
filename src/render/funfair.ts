import * as THREE from 'three';
import { REACH, type Thing } from '../sim/fun';
import { lerp } from '../sim/math';
import type { Race } from '../sim/race';
import type { Theme } from './themes';
import { C, Sculpt, solid } from './surfaces';

type Kind = Thing['kind'];

/** Draws everything on the road that moves by itself. */
export class Funfair {
  private readonly meshes = new Map<Kind, THREE.InstancedMesh>();
  private readonly marks: THREE.InstancedMesh;
  private readonly o = new THREE.Object3D();
  private readonly roll = new THREE.Quaternion();
  private marked = false;

  constructor(scene: THREE.Scene, theme: Theme, things: readonly Thing[]) {
    const spray = new Sculpt().use('glass').lathe('#BFF4F2', [[2.1, 0], [1.3, 1.5], [1.1, 5], [1.6, 7.5], [0.6, 8.6], [0.02, 8.8]], {}, 22).use('latex');
    for (let i = 0; i < 16; i++) { const a = i * 2.4; spray.ball('#FFFFFF', 0.55 + (i % 3) * 0.2, [Math.cos(a) * (1 + (i % 4) * 0.35), i < 9 ? 7.4 + (i % 3) * 0.8 : 0.4, Math.sin(a) * (1 + (i % 4) * 0.35)], 1, 10); }
    const ring = new Sculpt().use('metal').ring(C.lemon, REACH.hoop - 0.2, 0.34, [0, 0, 0], [0, 0, 0], 1, 48);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ring.use('latex').ball([C.coral, C.teal, C.lilac][i % 3], 0.58, [Math.cos(a) * (REACH.hoop - 0.2), Math.sin(a) * (REACH.hoop - 0.2), 0], 1, 12); }
    const shapes: Record<Kind, THREE.BufferGeometry> = { cross: theme.cross, roll: theme.roll, stomp: theme.stomp, geyser: spray.build(), hoop: ring.build() };
    for (const kind of Object.keys(shapes) as Kind[]) {
      const n = things.filter((t) => t.kind === kind).length;
      if (!n) continue;
      const mat = kind === 'hoop' ? solid({ vertexColors: true, emissive: '#FFD93D', emissiveIntensity: 0.35 }) : kind === 'geyser' ? solid({ vertexColors: true, transparent: true, opacity: 0.86 }) : solid();
      const m = new THREE.InstancedMesh(shapes[kind], mat, n);
      m.castShadow = kind !== 'geyser';
      m.frustumCulled = false;
      this.meshes.set(kind, m);
      scene.add(m);
    }
    // A coral ring shows where something is going to come down or burst.
    const mark = new Sculpt().use('paint').ring(C.coral, 3.3, 0.16, [0, 0.06, 0], [Math.PI / 2, 0, 0], [1, 1, 0.5], 40).ring('#FFF8E7', 2.4, 0.1, [0, 0.05, 0], [Math.PI / 2, 0, 0], [1, 1, 0.5], 36).build();
    this.marks = new THREE.InstancedMesh(mark, solid({ vertexColors: true, emissive: '#FF6B6B', emissiveIntensity: 0.25 }), Math.max(1, things.filter((t) => t.kind === 'stomp' || t.kind === 'geyser').length));
    this.marks.frustumCulled = false;
    this.marks.count = 0;
    scene.add(this.marks);
  }

  pose(race: Race, alpha: number, time: number) {
    const { o } = this, count = new Map<Kind, number>();
    let marks = 0;
    for (const t of race.things) {
      const m = this.meshes.get(t.kind), i = count.get(t.kind) ?? 0;
      if (!m) continue;
      count.set(t.kind, i + 1);
      const back = t.wait > 0 ? Math.max(0, 1 - t.wait * 2) : 1;
      let y = lerp(t.py, t.y, alpha), size = t.size * back, tall = 1;
      if (!this.marked && (t.kind === 'stomp' || t.kind === 'geyser')) {
        o.position.set(t.x, t.y, t.z); o.quaternion.identity(); o.scale.setScalar(1); o.updateMatrix();
        this.marks.setMatrixAt(marks++, o.matrix);
      }
      o.rotation.set(0, t.turn, 0);
      // Crabs go sideways, looking at whoever is coming.
      if (t.kind === 'cross' && race.track.def.id === 'fizzwater_bay') { const p = race.track.main.at(t.s); o.rotation.y = Math.atan2(-p.tx, -p.tz); }
      if (t.kind === 'stomp') { y += t.up * 9; tall = t.up === 0 ? 0.94 : 1; }
      if (t.kind === 'geyser') { tall = Math.max(0.02, t.up) * (1 + Math.sin(time * 23 + i) * 0.05); size = 0.55 + t.up * 0.45; }
      if (t.kind === 'cross') { const step = Math.sin(time * 6.8 + i); tall = 1 + step * 0.05; o.rotation.z = step * 0.05; }
      if (t.kind === 'hoop') o.rotation.z = time * 0.7 + i;
      if (t.kind === 'roll' && !race.track.def.land.streets) {
        // Wheels, barrels and balls turn as far as they travel. Buses do not.
        y += 2;
        o.quaternion.multiply(this.roll.setFromAxisAngle(this.o.up.clone().set(1, 0, 0), t.rolled / 2));
        if (race.track.def.id === 'puddingpeak') o.quaternion.multiply(this.roll.setFromAxisAngle(this.o.up, Math.PI / 2));
      }
      o.position.set(lerp(t.px, t.x, alpha), y, lerp(t.pz, t.z, alpha));
      o.scale.set(size, size * tall, size);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    for (const m of this.meshes.values()) m.instanceMatrix.needsUpdate = true;
    if (!this.marked) { this.marked = true; this.marks.count = marks; this.marks.instanceMatrix.needsUpdate = true; }
  }
}
