import * as THREE from 'three';
import { VERGE } from '../sim/land';
import { Rng, mod } from '../sim/math';
import type { Track } from '../sim/track';
import { look } from './looks';
import { flower, mushroom, tuft } from './props';
import { wobbly } from './surfaces';

/** One kind of small plant: a fixed number of copies that keep themselves around the camera. */
class Patch {
  private readonly mesh: THREE.InstancedMesh;
  private readonly home: Float32Array;
  private readonly at: Float32Array;
  private readonly o = new THREE.Object3D();

  constructor(private readonly track: Track, group: THREE.Group, geo: THREE.BufferGeometry, sway: number, bounce: number, private readonly count: number,
    private readonly span: number, private readonly size: [number, number], private readonly clump: number, rng: Rng) {
    this.mesh = new THREE.InstancedMesh(geo, wobbly(sway, bounce, [0, span / 2], true), count);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.home = new Float32Array(count * 4);
    this.at = new Float32Array(count * 2).fill(1e9);
    for (let i = 0; i < count * 4; i++) this.home[i] = rng.next();
    group.add(this.mesh);
  }

  /** Moves the copies left behind to the front, each onto its own fixed spot in the world. */
  follow(eye: THREE.Vector3, detail: number) {
    const { home, at, o, mesh } = this, { land } = this.track, span = this.span * detail;
    let moved = false;
    // On low quality the carpet is smaller, but just as thick.
    mesh.count = Math.floor(this.count * Math.min(1, detail * detail));
    for (let i = 0; i < mesh.count; i++) {
      const x = eye.x - span / 2 + mod(home[i * 4] * span - eye.x + span / 2, span);
      const z = eye.z - span / 2 + mod(home[i * 4 + 1] * span - eye.z + span / 2, span);
      if (Math.abs(x - at[i * 2]) < 0.5 && Math.abs(z - at[i * 2 + 1]) < 0.5) continue;
      at[i * 2] = x;
      at[i * 2 + 1] = z;
      moved = true;
      const gap = land.read(land.gap, x, z), h = land.read(land.h, x, z);
      const patchy = Math.sin(x * 0.07 + home[i * 4 + 2]) + Math.cos(z * 0.083);
      const grows = gap > 2 && h < 88 && land.read(land.trail, x, z) > 0.5 && land.read(land.rim, x, z) - h < 1 && land.water(x, z, h - 0.5) === null && patchy > this.clump && !land.bridged(x, z, 3);
      const near = gap < VERGE + 1 ? land.roadNear(x, z) : -1;
      o.position.set(x, (near >= 0 ? this.track.locate(x, z, near).y : h) - 0.06, z);
      o.rotation.set(0, home[i * 4 + 2] * 6.28, 0);
      o.scale.setScalar(grows ? this.size[0] + (this.size[1] - this.size[0]) * home[i * 4 + 3] : 0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    if (moved) mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Grass, flowers and toadstools that carpet the ground around you, wherever you drive. */
export class Meadow {
  private readonly patches: Patch[];

  constructor(track: Track, group: THREE.Group) {
    const rng = new Rng(77);
    this.patches = [
      new Patch(track, group, tuft(look.tuft), 0.1, 0, 5200, 110, [0.7, 1.5], -1.3, rng),
      ...['#D8403A', '#F6F2E8', '#8F6FC4'].map((c) => new Patch(track, group, flower(c), 0.05, 0.1, 170, 120, [1, 1.8], 0.1, rng)),
      ...([['#D3352B', '#FBF3E3'], ['#8E6BB8', '#F5EAF8']] as const).map(([a, b]) => new Patch(track, group, mushroom(a, b), 0.01, 0.22, 36, 190, [0.5, 1.4], 0.3, rng)),
    ];
  }

  follow(eye: THREE.Vector3, detail: number) {
    for (const p of this.patches) p.follow(eye, detail);
  }
}
