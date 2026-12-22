// Turns the dune kart model (an OBJ) into the small file the game loads, with about as many triangles as eight karts can afford.
// Run: npm i --no-save meshoptimizer && node tools/kart.mjs path/to/split_rush_dune_kart.obj
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const lib = process.env.MESHOPT ?? 'meshoptimizer';
const { MeshoptSimplifier: simplifier } = await import(lib.startsWith('/') ? pathToFileURL(lib).href : lib);
await simplifier.ready;

/** Materials in the order the game knows them: keep it the same as PAINTS in src/render/dunekart.ts. */
const MATERIALS = ['cream', 'navy', 'orange', 'teal', 'graphite', 'dark', 'engine_grey', 'silver', 'steel', 'lens', 'seat_brown', 'grip_brown', 'bolt', 'rubber'];
/** Parts that move on their own, and where they turn. Everything else is one piece with the body. */
const MOVING = {
  wheel_front_left: [0.98, 0.43, 0.88], wheel_front_right: [-0.98, 0.43, 0.88],
  wheel_rear_left: [0.98, 0.52, -0.96], wheel_rear_right: [-0.98, 0.52, -0.96],
};
/** Share of the triangles kept, and how far the surface may move for it, in metres. */
const KEEP = 0.42, ERROR = 0.006;

const v = [], vn = [], parts = new Map();
let part, material;
for (const line of readFileSync(resolve(process.argv[2]), 'utf8').split('\n')) {
  const [k, ...a] = line.trim().split(/\s+/);
  if (k === 'v') v.push(a.slice(0, 3).map(Number));
  else if (k === 'vn') vn.push(a.slice(0, 3).map(Number));
  else if (k === 'o') part = a[0] in MOVING ? a[0] : 'body';
  else if (k === 'usemtl') material = MATERIALS.indexOf(a[0]);
  else if (k === 'f') {
    if (material < 0) throw new Error('A material the game does not know');
    let p = parts.get(part);
    if (!p) parts.set(part, p = { pos: [], nor: [], mat: [], idx: [], seen: new Map() });
    const corners = a.map((t) => {
      const [i, , n] = t.split('/').map(Number), key = `${i}/${n}/${material}`;
      let at = p.seen.get(key);
      if (at === undefined) {
        p.seen.set(key, at = p.mat.length);
        const turn = MOVING[part] ?? [0, 0, 0];
        p.pos.push(...v[i - 1].map((c, d) => c - turn[d]));
        p.nor.push(...vn[n - 1]);
        p.mat.push(material);
      }
      return at;
    });
    for (let i = 2; i < corners.length; i++) p.idx.push(corners[0], corners[i - 1], corners[i]);
  }
}

const head = { materials: MATERIALS, parts: [] }, chunks = [];
let offset = 0;
const push = (array) => {
  const at = offset, bytes = Buffer.from(array.buffer), pad = (4 - (bytes.length % 4)) % 4;
  chunks.push(bytes, Buffer.alloc(pad));
  offset += bytes.length + pad;
  return at;
};
let total = 0;
for (const [name, p] of parts) {
  const pos = Float32Array.from(p.pos), nor = Float32Array.from(p.nor), idx = Uint32Array.from(p.idx);
  // Edges between colours stay put, so no gaps open between them.
  const [kept] = simplifier.simplifyWithAttributes(idx, pos, 3, nor, 3, [0.3, 0.3, 0.3], null, Math.floor((idx.length / 3) * KEEP) * 3, ERROR, ['ErrorAbsolute', 'LockBorder']);
  const map = new Map(), P = [], N = [], M = [], I = [];
  for (const old of kept) {
    let at = map.get(old);
    if (at === undefined) {
      map.set(old, at = M.length);
      for (let d = 0; d < 3; d++) { P.push(Math.round(pos[old * 3 + d] * 1000)); N.push(Math.round(nor[old * 3 + d] * 127)); }
      M.push(p.mat[old]);
    }
    I.push(at);
  }
  if (M.length > 65535) throw new Error(`${name} has too many points`);
  total += I.length / 3;
  head.parts.push({ name, at: MOVING[name] ?? [0, 0, 0], points: M.length, corners: I.length, pos: push(Int16Array.from(P)), nor: push(Int8Array.from(N)), mat: push(Uint8Array.from(M)), idx: push(Uint16Array.from(I)) });
}
const json = Buffer.from(JSON.stringify(head).padEnd(Math.ceil(JSON.stringify(head).length / 4) * 4)), size = Buffer.alloc(4);
size.writeUInt32LE(json.length);
const file = Buffer.concat([size, json, ...chunks]);
writeFileSync(new URL('../src/models/dunekart.bin', import.meta.url), file);
console.log(`${parts.size} parts, ${total} triangles, ${(file.length / 1e3).toFixed(0)} KB (${(gzipSync(file).length / 1e3).toFixed(0)} KB packed)`);
