import * as THREE from 'three';

const SIZE = 256;

/** Adds up finer and finer noise, then spreads it evenly around a half. */
function layers(cells: number, count: number, seed: number, ridges: boolean) {
  const sum = new Float32Array(SIZE * SIZE);
  let state = seed, strength = 1;
  const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  for (let n = 0; n < count; n++, cells *= 2, strength *= 0.5) {
    const slopes = Float32Array.from({ length: cells * cells }, () => next() * Math.PI * 2);
    const corner = (i: number, j: number, x: number, y: number) => { const a = slopes[(j % cells) * cells + (i % cells)]; return Math.cos(a) * x + Math.sin(a) * y; };
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      let u = (x * cells) / SIZE, v = (y * cells) / SIZE;
      const i = Math.floor(u), j = Math.floor(v);
      u -= i; v -= j;
      const a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10);
      const top = corner(i, j, u, v) * (1 - a) + corner(i + 1, j, u - 1, v) * a, low = corner(i, j + 1, u, v - 1) * (1 - a) + corner(i + 1, j + 1, u - 1, v - 1) * a;
      const value = top * (1 - b) + low * b;
      sum[y * SIZE + x] += (ridges ? 0.5 - Math.abs(value) * 2 : value) * strength;
    }
  }
  const mean = sum.reduce((a, b) => a + b, 0) / sum.length;
  const spread = Math.sqrt(sum.reduce((a, b) => a + (b - mean) ** 2, 0) / sum.length);
  return sum.map((v) => Math.min(1, Math.max(0, 0.5 + ((v - mean) / spread) * 0.16)));
}

/** Seamless noise for clouds, water and wind. Red holds billows, green and blue how steeply they slope, and alpha thin wisps. */
export function makeNoise() {
  const soft = layers(5, 5, 11, false), thin = layers(4, 5, 29, true), data = new Uint8Array(SIZE * SIZE * 4);
  const at = (x: number, y: number) => soft[(y & (SIZE - 1)) * SIZE + (x & (SIZE - 1))];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const slope = [at(x + 1, y) - at(x - 1, y), at(x, y + 1) - at(x, y - 1)].map((d) => Math.min(1, Math.max(0, 0.5 + d * 5)));
    data.set([at(x, y), ...slope, thin[y * SIZE + x]].map((v) => v * 255), (y * SIZE + x) * 4);
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
