import * as THREE from 'three';
import { Rng } from '../sim/math';
import { layerOf } from './surfaces';

interface Coat {
  /** Which way the feathers lie, before they are laid flat on the skin. */
  flow: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Vector3;
  /** Length of a feather here in metres, or 0 for bare skin. */
  size: (p: THREE.Vector3, n: THREE.Vector3) => number;
  colour: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color;
  /** How far apart they grow, next to their length. */
  gap?: number;
}

const ROWS = [[0, 0.5, 0], [0.35, 1, 0.35], [0.72, 0.92, 0.8], [0.92, 0.55, 1], [1, 0.05, 1.05]] as const;

/** Collects single feathers into one mesh. */
export class Plumage {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];

  /** One feather: a bent, ridged blade from its root along `way`, on a skin that faces `up`. */
  feather(root: THREE.Vector3, way: THREE.Vector3, up: THREE.Vector3, length: number, width: number, colour: THREE.Color, lift = 0.16) {
    const x = way.clone().cross(up).normalize(), z = x.clone().cross(way).normalize(), base = this.pos.length / 3, p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
    for (const [t, w, light] of ROWS) for (const k of [-1, 0, 1]) {
      // It rises from the skin and curls back towards it at the tip.
      const rise = Math.sin(t * 2.2) * lift * length + (k ? 0 : 0.09 * width * (1 - t));
      p.copy(root).addScaledVector(way, t * length).addScaledVector(x, k * w * width * 0.5).addScaledVector(z, rise);
      n.copy(z).addScaledVector(x, k * 0.45).addScaledVector(way, (t - 0.45) * 0.5).normalize();
      // Dark at the root, pale along the edge.
      c.copy(colour).multiplyScalar(0.5 + 0.62 * light + (k ? 0.08 : -0.06));
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < ROWS.length - 1; j++) for (const i of [0, 1]) {
      const a = base + j * 3 + i;
      this.idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
    return this;
  }

  /** Covers a skin with overlapping feathers. */
  cover(skin: THREE.BufferGeometry, coat: Coat, seed: number) {
    const rng = new Rng(seed), P = skin.attributes.position, I = skin.index!, v = [0, 1, 2].map(() => new THREE.Vector3()), n = new THREE.Vector3(), p = new THREE.Vector3();
    const kept: [THREE.Vector3, THREE.Vector3, number][] = [], grid = new Map<string, THREE.Vector3[]>(), cell = 0.05, gap = coat.gap ?? 0.42;
    for (let round = 0; round < 6; round++) for (let t = 0; t < I.count; t += 3) {
      v.forEach((q, k) => q.fromBufferAttribute(P, I.getX(t + k)));
      let a = rng.range(0, 1), b = rng.range(0, 1);
      if (a + b > 1) { a = 1 - a; b = 1 - b; }
      p.copy(v[0]).multiplyScalar(1 - a - b).addScaledVector(v[1], a).addScaledVector(v[2], b);
      n.copy(v[1]).sub(v[0]).cross(v[2].sub(v[0])).normalize();
      const size = coat.size(p, n), apart = size * gap;
      if (!size) continue;
      const [i, j, k] = [p.x, p.y, p.z].map((q) => Math.floor(q / cell)), reach = Math.ceil(apart / cell);
      let free = true;
      for (let x = i - reach; free && x <= i + reach; x++) for (let y = j - reach; free && y <= j + reach; y++) for (let z = k - reach; free && z <= k + reach; z++) free = !grid.get(`${x},${y},${z}`)?.some((q) => q.distanceTo(p) < apart);
      if (!free) continue;
      const at = p.clone(), key = `${i},${j},${k}`;
      grid.set(key, [...(grid.get(key) ?? []), at]);
      kept.push([at, n.clone(), size]);
    }
    for (const [at, up, size] of kept) {
      const way = coat.flow(at, up).clone();
      way.addScaledVector(up, -way.dot(up)).normalize();
      way.applyAxisAngle(up, rng.range(-0.2, 0.2));
      const l = size * rng.range(0.88, 1.15);
      this.feather(at.addScaledVector(up, -0.004), way, up, l, l * 0.72, coat.colour(at, up).clone().multiplyScalar(rng.range(0.86, 1.12)));
    }
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry(), count = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('layer', new THREE.Float32BufferAttribute(new Float32Array(count).fill(layerOf('feather')), 1));
    g.setAttribute('card', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    g.setIndex(this.idx);
    return g;
  }
}
