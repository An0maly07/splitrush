// Runs inside the game's page. Walks the scene and packs it into plain numbers.
import * as THREE from 'three';
import { RACERS, buildRacer } from '/src/render/racers.ts';
import { minimapPath } from '/src/render/world.ts';
import { FACES, ITEM_ICONS } from '/src/ui/icons.ts';
import { Bank } from '/src/audio/bank.ts';
import lengths from '/src/audio/loops.json';
import bumpsUrl from '/src/textures/bumps.webp';
import kerbUrl from '/src/textures/kerb.webp';
import paintUrl from '/src/textures/paint.webp';
import roadBumpsUrl from '/src/textures/road-bumps.webp';
import roadUrl from '/src/textures/road.webp';

let bytes = new Uint8Array(1 << 25), size = 0;
function push(array) {
  const at = (size + 3) & ~3, src = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  while (at + src.length > bytes.length) { const more = new Uint8Array(bytes.length * 2); more.set(bytes); bytes = more; }
  bytes.set(src, at);
  size = at + src.length;
  return at;
}

const meshes = [], materials = [], pictures = {};
const meshOf = new Map(), materialOf = new Map(), pictureOf = new Map();
const srgb = (v) => Math.round(255 * Math.min(1, Math.max(0, v < 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));

function mesh(g, name) {
  if (meshOf.has(g.uuid)) return meshOf.get(g.uuid);
  const P = g.attributes.position, N = g.attributes.normal, n = P.count;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    pos.set([P.getX(i), P.getY(i), P.getZ(i)], i * 3);
    if (N) nor.set([N.getX(i), N.getY(i), N.getZ(i)].map((v) => Math.round(v * 127)), i * 4);
  }
  const m = { name: name ?? `mesh${meshes.length}`, verts: n, pos: push(pos), normal: N ? push(nor) : -1, colour: -1, uv: -1, lie: -1, index: 0, indices: 0, wide: false };
  const C = g.attributes.color, L = g.attributes.layer;
  if (C) {
    const c = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) c.set([srgb(C.getX(i)), srgb(C.getY(i)), srgb(C.getZ(i)), L ? L.getX(i) : 0], i * 4);
    m.colour = push(c);
  }
  if (g.attributes.uv) m.uv = push(new Float32Array(g.attributes.uv.array));
  if (g.attributes.lie) m.lie = push(new Float32Array(g.attributes.lie.array));
  const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
  m.wide = n > 65535;
  m.indices = idx.length;
  m.index = push(m.wide ? Uint32Array.from(idx) : Uint16Array.from(idx));
  meshes.push(m);
  meshOf.set(g.uuid, meshes.length - 1);
  return meshes.length - 1;
}

function draw(w, h, f) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  f(el.getContext('2d'));
  return el;
}

function picture(t, name) {
  if (!t) return '';
  if (!pictureOf.has(t.uuid)) {
    const img = t.image, file = name ?? DRAWN[drawn++];
    pictures[`Textures/${file}.png`] = draw(img.width, img.height, (c) => c.drawImage(img, 0, 0)).toDataURL('image/png');
    pictureOf.set(t.uuid, file);
  }
  return pictureOf.get(t.uuid);
}

/** The pictures drawn by code, in the order the game makes them. */
const DRAWN = ['Pad', 'RampArrows', 'CanyonArrows', 'FinishLine', 'Sign', 'QuestionBox'];
let drawn = 0;
const NAMED = { [roadUrl]: 'Road', [roadBumpsUrl]: 'RoadBumps', [kerbUrl]: 'Kerb' };
const nameFor = (t) => (t?.image?.src ? NAMED[new URL(t.image.src).pathname] : undefined);

function material(m, receive) {
  const id = m.uuid + receive;
  if (materialOf.has(id)) return materialOf.get(id);
  const key = m.customProgramCacheKey?.() ?? '';
  const o = {
    kind: 'toon', colour: '#' + (m.color?.getHexString() ?? 'ffffff'), emissive: '#' + (m.emissive?.getHexString() ?? '000000'), glow: m.emissive && m.emissive.getHex() ? m.emissiveIntensity : 0,
    map: '', bumps: '', grain: '', force: 0, sway: 0, bounce: 0, near: 0, far: 1e6, soft: false, flow: 0,
    painted: !!m.vertexColors, twoSided: m.side === THREE.DoubleSide, fog: m.fog !== false, receive, width: 0,
  };
  const ground = /^paint-ground-([a-z]+)-([\d.]+)/.exec(key), wobble = /^paint-wobbly([\d.e-]+)-([\d.e-]+)-([\d.e+]+),([\d.e+]+)-(true|false)/.exec(key);
  if (ground) Object.assign(o, { kind: 'ground', grain: ground[1], force: +ground[2] });
  else if (key.startsWith('paint-land')) o.kind = 'land';
  else if (wobble) Object.assign(o, { kind: 'wobbly', sway: +wobble[1], bounce: +wobble[2], near: +wobble[3], far: +wobble[4], soft: wobble[5] === 'true' });
  else if (key.startsWith('outline')) Object.assign(o, { kind: 'outline', width: +key.slice(7) });
  else if (m.isShaderMaterial) {
    const flows = [...m.fragmentShader.matchAll(/-uTime \* ([\d.]+)/g)];
    if (!flows.length) throw new Error('Unknown shader');
    Object.assign(o, { kind: 'water', flow: +flows[0][1] });
  } else if (m.isMeshBasicMaterial) o.kind = 'flat';
  else if (!key.startsWith('paint-plain')) throw new Error('Unknown material ' + key);
  o.map = picture(m.map, nameFor(m.map));
  o.bumps = picture(m.bumpMap, nameFor(m.bumpMap));
  // The game makes some materials more than once. One of each is enough.
  const text = JSON.stringify(o);
  let at = materials.findIndex((x) => JSON.stringify(x) === text);
  if (at < 0) at = materials.push(o) - 1;
  materialOf.set(id, at);
  return at;
}

const place = (matrix) => {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  matrix.decompose(p, q, s);
  return [p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.x];
};

/** A racer as a list of joints, parents first. */
function rig(style) {
  const m = buildRacer(style), joints = [], index = new Map();
  const roles = new Map([[m.root, 'root'], [m.body, 'body'], [m.driver, 'driver']]);
  m.heads.forEach((h) => roles.set(h, 'head'));
  m.arms.forEach((a) => roles.set(a, 'arm'));
  if (m.hat) roles.set(m.hat, 'hat');
  if (m.neck) roles.set(m.neck, 'neck');
  m.wheels.forEach((w) => { roles.set(w.pivot, w.front ? 'front' : 'back'); roles.set(w.spin, 'spin'); });
  m.root.traverse((o) => {
    index.set(o, joints.length);
    joints.push({
      role: roles.get(o) ?? '', parent: o === m.root ? -1 : index.get(o.parent),
      p: o.position.toArray(), r: [o.rotation.x, o.rotation.y, o.rotation.z], s: o.scale.toArray(),
      mesh: o.isMesh ? mesh(o.geometry) : -1, material: o.isMesh ? material(o.material, false) : -1, cast: !!o.castShadow,
    });
  });
  return { ...style, joints };
}

async function svg(text, px) {
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" `));
  await img.decode();
  return draw(px, px, (c) => c.drawImage(img, 0, 0)).toDataURL('image/png');
}

async function strip(url, name) {
  const img = new Image();
  img.src = url;
  await img.decode();
  pictures[`Resources/${name}.bytes`] = draw(img.width, img.height, (c) => c.drawImage(img, 0, 0)).toDataURL('image/jpeg', 0.93);
}

const base64 = (b) => {
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
};

/** Renders one seamless loop through the given filters, as 16-bit samples. Unity has no sound filters in the browser. */
async function loop(name, start, seconds, chain) {
  const rate = 24000, n = Math.round(seconds * rate), ctx = new OfflineAudioContext(1, n * 2, rate);
  const src = await start(ctx);
  // Land on a whole number of samples, so the join is exact.
  src.playbackRate.value = seconds * rate / n;
  chain(ctx).reduce((a, b) => a.connect(b), src).connect(ctx.destination);
  // The second time round, the filters have settled.
  const d = (await ctx.startRendering()).getChannelData(0).subarray(n);
  pictures[`Resources/Loops/${name}.bytes`] = 'data:,' + base64(new Uint8Array(Int16Array.from(d, (v) => Math.max(-1, Math.min(1, v)) * 32767).buffer));
}

/** The engine, tyres, ground and wind, filtered as in src/audio/motor.ts at a middling speed. */
async function loops() {
  const filter = (ctx, type, frequency, Q = 0.5, gain = 0) => new BiquadFilterNode(ctx, { type, frequency, Q, gain });
  const recording = (id) => async (ctx) => {
    const bank = new Bank(ctx);
    await bank.ready;
    const src = ctx.createBufferSource();
    src.buffer = bank.pick(id);
    Object.assign(src, { loop: true, loopStart: 0.1, loopEnd: 0.1 + lengths[id] });
    src.start(0, 0.1);
    return src;
  };
  // Overdrive for warmth on small speakers. The last step makes room for it below full volume.
  const engine = (tone, trim) => (ctx) => [
    new WaveShaperNode(ctx, { curve: Float32Array.from({ length: 513 }, (_, i) => Math.tanh((i / 256 - 1) * 5 + 0.35) - Math.tanh(0.35)), oversample: '2x' }),
    filter(ctx, 'highpass', trim, 0.7), filter(ctx, 'peaking', 560, 0.6, 6), filter(ctx, 'lowpass', tone), new GainNode(ctx, { gain: 0.4 }),
  ];
  await loop('EngineIdle', recording('engine-idle'), lengths['engine-idle'], engine(1300, 140));
  await loop('EngineLow', recording('engine-low'), lengths['engine-low'], engine(1900, 200));
  await loop('EngineHigh', recording('engine-high'), lengths['engine-high'], engine(2400, 280));
  await loop('EngineRival', recording('engine-high'), lengths['engine-high'], (ctx) => [filter(ctx, 'lowpass', 1300)]);
  await loop('Skid', recording('skid'), lengths.skid, (ctx) => [filter(ctx, 'lowpass', 2600)]);

  const noise = (ctx) => {
    const n = ctx.sampleRate * 3, soft = new Float32Array(n), fade = ctx.sampleRate / 4;
    for (let i = 0, low = 0; i < n; i++) soft[i] = (low = low * 0.96 + (Math.random() * 2 - 1) * 0.04) * 4;
    for (let i = 0; i < fade; i++) soft[i] = soft[i] * Math.sqrt(i / fade) + soft[n - fade + i] * Math.sqrt(1 - i / fade);
    const buffer = ctx.createBuffer(1, n - fade, ctx.sampleRate);
    buffer.copyToChannel(soft.subarray(0, n - fade), 0);
    const src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    src.start();
    return src;
  };
  await loop('Ground', noise, 2.75, (ctx) => [filter(ctx, 'lowpass', 420)]);
  await loop('Wind', noise, 2.75, (ctx) => [filter(ctx, 'bandpass', 700, 0.7)]);
}

/** White shapes and small pictures for the screens. */
async function shapes() {
  const white = (name, px, f) => { pictures[`Icons/${name}.png`] = draw(px, px, (c) => { c.fillStyle = '#fff'; f(c); }).toDataURL('image/png'); };
  white('round', 128, (c) => { c.beginPath(); c.arc(64, 64, 63.5, 0, 7); c.fill(); });
  // Lines rushing past the edges of the screen.
  white('rush', 512, (c) => {
    c.translate(256, 256);
    for (let a = 0; a < 360; a += 11) {
      for (const [from, to, alpha] of [[0, 0.9, 0.75], [5, 5.7, 0.5]]) {
        c.globalAlpha = alpha;
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 400, (a + from) * Math.PI / 180, (a + to) * Math.PI / 180); c.fill();
      }
    }
    const clear = c.createRadialGradient(0, 0, 0, 0, 0, 362);
    clear.addColorStop(0.46, '#000');
    clear.addColorStop(0.78, 'transparent');
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = clear;
    c.fillRect(-256, -256, 512, 512);
  });
  pictures['Icons/drop.png'] = await svg(document.querySelector('#fizz svg').outerHTML, 96);
}

async function run() {
  const { view, track } = window.rushGame, { group } = view.world;
  group.updateMatrixWorld(true);
  const statics = [], groups = [], spots = [], meadow = [];
  const boing = (o) => track.boings.findIndex((b) => o.position.x === b.x && o.position.z === b.z);
  group.traverse((o) => {
    if (!o.isMesh || o.name === 'sky') return;
    const mat = material(o.material, o.receiveShadow);
    if (o.isInstancedMesh) {
      if (o.userData.reach === undefined) { meadow.push({ mesh: mesh(o.geometry, `Meadow${meadow.length}`), material: mat }); return; }
      const start = spots.length / 8, m = new THREE.Matrix4();
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); spots.push(...place(m)); }
      groups.push({ mesh: mesh(o.geometry), material: mat, start, count: o.count, reach: o.userData.reach, cast: o.castShadow });
      return;
    }
    let tag = '';
    if (o.parent.isMesh) tag = 'sail';
    else if (o.parent !== group) tag = o.material.isMeshBasicMaterial ? 'sign' : 'arch';
    else if (boing(o) >= 0) tag = 'boing';
    statics.push({ mesh: mesh(o.geometry), material: mat, at: place(o.matrixWorld), cast: o.castShadow, tag });
  });

  const props = [], prop = (name, o, cast = true) => props.push({ name, mesh: mesh(o.geometry, name), material: material(o.material, false), cast });
  prop('Box', view.boxes);
  prop('Drop', view.coins);
  prop('Goo', view.jellies);
  view.swirls.forEach((m, i) => prop(`Swirl${i}`, m));
  prop('Ring', view.blastRings[0], false);
  const rigs = RACERS.map(rig);
  view.setRacers(RACERS);
  view.seats.forEach((s, i) => prop(`Balloon${i}`, s.balloon.children[0]));

  await loops();
  await shapes();
  await strip(paintUrl, 'Paint');
  await strip(bumpsUrl, 'PaintBumps');
  for (const [id, text] of Object.entries(ITEM_ICONS)) pictures[`Icons/item-${id}.png`] = await svg(text, 192);
  for (const [id, text] of Object.entries(FACES)) pictures[`Icons/face-${id}.png`] = await svg(text, 192);

  // The small map, drawn once with the lap on top.
  const map = minimapPath(track), px = 512, k = px / (100 + map.over * 2), land = new Image();
  land.src = map.land;
  await land.decode();
  const a = track.main.at(0), across = [42, -42].map((d) => map.map(a.x + a.rx * d, a.z + a.rz * d));
  pictures['Icons/map.png'] = draw(px, px, (c) => {
    c.drawImage(land, 0, 0, px, px);
    c.setTransform(k, 0, 0, k, map.over * k, map.over * k);
    c.lineJoin = c.lineCap = 'round';
    for (const [colour, width] of [['#2B2D6E', 6], ['#FFF8E7', 3]]) { c.strokeStyle = colour; c.lineWidth = width; c.stroke(new Path2D(map.d)); }
    c.strokeStyle = '#FF6B6B';
    c.beginPath(); c.moveTo(...across[0]); c.lineTo(...across[1]); c.stroke();
  }).toDataURL('image/png');
  // Where a point of the island lands on that picture, from 0 to 1.
  const on = (x, z) => map.map(x, z).map((v) => (v + map.over) / (100 + map.over * 2)), o = on(0, 0), x = on(1000, 0), z = on(0, 1000);
  const mapping = [o[0], (x[0] - o[0]) / 1000, o[1], (z[1] - o[1]) / 1000];

  const at = push(new Float32Array(spots));
  return { size, pictures, head: { meshes, materials, statics, groups, spots: at, meadow, props, rigs, map: mapping } };
}

/** One slice of the packed numbers as base64, ending in a bar. */
function part(from, to) {
  return base64(bytes.subarray(from, Math.min(to, size))) + '|';
}

window.rushExport = { run, part };
