// Runs inside the game's page. Walks the scene and packs it into plain numbers.
import * as THREE from 'three';
import { RACERS, buildRacer } from '/src/render/racers.ts';
import { minimapPath } from '/src/render/world.ts';
import { FACES, ITEM_ICONS } from '/src/ui/icons.ts';
import { Bank } from '/src/audio/bank.ts';
import lengths from '/src/audio/loops.json';
import { SURFACES, SURFACE_NAMES, TILES, layerOf } from '/src/render/surfaces.ts';
import heightsUrl from '/src/textures/heights.webp';
import kerbUrl from '/src/textures/kerb.webp';
import edgesUrl from '/src/textures/leaf-edges.webp';
import leavesUrl from '/src/textures/leaves.webp';
import roadBumpsUrl from '/src/textures/road-heights.webp';
import roadUrl from '/src/textures/road.webp';
import surfacesUrl from '/src/textures/surfaces.webp';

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

/** Each point has room for one pair of numbers: where it is on the material's picture, or else on its picture of leaves. */
function mesh(g, m, name) {
  if (meshOf.has(g.uuid)) return meshOf.get(g.uuid);
  const across = m.map || m.isShaderMaterial ? g.attributes.uv : g.attributes.card?.array.some((v) => v !== 0) ? g.attributes.card : null;
  const P = g.attributes.position, N = g.attributes.normal, n = P.count;
  const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    pos.set([P.getX(i), P.getY(i), P.getZ(i)], i * 3);
    if (N) nor.set([N.getX(i), N.getY(i), N.getZ(i)].map((v) => Math.round(v * 127)), i * 4);
  }
  const out = { name: name ?? `mesh${meshes.length}`, verts: n, pos: push(pos), normal: N ? push(nor) : -1, colour: -1, uv: -1, lie: -1, index: 0, indices: 0, wide: false };
  const C = g.attributes.color, L = g.attributes.layer;
  if (C || L) {
    const c = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) c.set([...(C ? [C.getX(i), C.getY(i), C.getZ(i)].map(srgb) : [255, 255, 255]), L ? L.getX(i) : 0], i * 4);
    out.colour = push(c);
  }
  if (across) out.uv = push(new Float32Array(across.array));
  if (g.attributes.lie) out.lie = push(new Float32Array(g.attributes.lie.array));
  const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i);
  out.wide = n > 65535;
  out.indices = idx.length;
  out.index = push(out.wide ? Uint32Array.from(idx) : Uint16Array.from(idx));
  meshes.push(out);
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

function material(m, receive, g) {
  // Only leaves and signs have see-through edges.
  const leafy = g?.attributes.layer?.array.includes(layerOf('card')), cut = m.alphaTest > 0 && !!(leafy || m.map);
  const id = m.uuid + receive + cut;
  if (materialOf.has(id)) return materialOf.get(id);
  const key = m.customProgramCacheKey?.() ?? '';
  const o = {
    kind: 'solid', colour: '#' + (m.color?.getHexString() ?? 'ffffff'), emissive: '#' + (m.emissive?.getHexString() ?? '000000'), glow: m.emissive && m.emissive.getHex() ? m.emissiveIntensity : 0,
    map: '', bumps: '', glowMap: !!m.emissiveMap, grain: 0, force: 0, coat: 0, cut, sway: 0, bounce: 0, near: 0, far: 1e6, soft: false, flow: 0, deep: '', shallow: '',
    painted: !!m.vertexColors, twoSided: m.side === THREE.DoubleSide, fog: m.fog !== false, receive,
  };
  const ground = /^surface-ground-([a-z]+)-([\d.]+)/.exec(key), wobble = /^surface-wobbly([\d.e-]+)-([\d.e-]+)-([\d.e+]+),([\d.e+]+)-(true|false)/.exec(key);
  if (ground) Object.assign(o, { kind: 'ground', grain: layerOf(ground[1]), force: +ground[2] });
  else if (key.startsWith('surface-land')) o.kind = 'land';
  else if (wobble) Object.assign(o, { kind: 'wobbly', sway: +wobble[1], bounce: +wobble[2], near: +wobble[3], far: +wobble[4], soft: wobble[5] === 'true' });
  else if (key.startsWith('surface-furry')) Object.assign(o, { kind: 'fur', coat: +key.slice(13) });
  else if (key.startsWith('surface-varnished')) o.coat = 1;
  else if (m.isShaderMaterial) {
    const flow = /run = uTime \* ([\d.]+)/.exec(m.fragmentShader);
    if (!flow) throw new Error('Unknown shader');
    Object.assign(o, { kind: 'water', flow: +flow[1], deep: '#' + m.uniforms.uDeep.value.getHexString(), shallow: '#' + m.uniforms.uShallow.value.getHexString() });
  } else if (m.isMeshBasicMaterial) o.kind = 'flat';
  else if (!key.startsWith('surface-solid')) throw new Error('Unknown material ' + key);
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
      mesh: o.isMesh ? mesh(o.geometry, o.material) : -1, material: o.isMesh ? material(o.material, true, o.geometry) : -1, cast: !!o.castShadow,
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
}

/**
 * What things are made of: names for the shaders, and the numbers for Look.cs to hand to them. A table inside the shader
 * itself would be filled in again for every pixel, which made each picture ten times slower to draw.
 */
function kinds() {
  const of = SURFACE_NAMES.map((n) => SURFACES[n]), f = (v) => `${v ?? 0}f`;
  const table = (name, row) => `        public static readonly Vector4[] ${name} =\n        {\n${of.map((s, i) => `            new Vector4(${row(s).map(f).join(', ')}), // ${SURFACE_NAMES[i]}\n`).join('')}        };\n`;
  return {
    names: SURFACE_NAMES.map((name, i) => `#define KIND_${name.toUpperCase()} ${i}\n`).join('') + `#define KINDS ${of.length}\n`,
    tables: `using UnityEngine;\n\nnamespace SplitRush\n{\n    /// <summary>What things are made of, in the order of Kinds.hlsl.</summary>\n    public static class Kinds\n    {\n`
      + `        /// <summary>Which texture, its repeats a metre, how strong its colours are and how deep its relief is.</summary>\n${table('Made', (s) => [TILES.indexOf(s.tile), s.scale, s.force, s.relief])}\n`
      + `        /// <summary>Roughness, metal and clear varnish.</summary>\n${table('Shine', (s) => [s.rough, s.metal, s.coat, 0])}    }\n}\n`,
  };
}

/** The light of the whole sky, boiled down to nine colours: spherical harmonics, already spread out over a half sphere. */
function skyLight(view) {
  const size = 64, sum = Array.from({ length: 9 }, () => [0, 0, 0]), scene = new THREE.Scene(), r = view.renderer;
  const cam = new THREE.PerspectiveCamera(90, 1, 1, 5000), target = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType });
  const was = r.toneMapping, d = new THREE.Vector3(), px = new Float32Array(size * size * 4);
  const sky = view.sky.clone();
  sky.position.set(0, 0, 0);
  sky.updateMatrix();
  scene.add(sky);
  r.toneMapping = THREE.NoToneMapping;
  r.setRenderTarget(target);
  // Averaged over many skies, because the clouds keep moving.
  const clock = view.sky.material.uniforms.uTime, now = clock.value;
  let all = 0;
  for (clock.value = 0; clock.value < 24000; clock.value += 2000) {
    for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0.0001], [0, -1, 0.0001], [0, 0, 1], [0, 0, -1]]) {
      cam.lookAt(x, y, z);
      cam.updateMatrixWorld();
      r.render(scene, cam);
      r.readRenderTargetPixels(target, 0, 0, size, size, px);
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const u = (i + 0.5) / size * 2 - 1, v = (j + 0.5) / size * 2 - 1, share = Math.pow(1 + u * u + v * v, -1.5);
        d.set(u, v, -1).normalize().applyQuaternion(cam.quaternion);
        const basis = [0.282095, 0.488603 * d.y, 0.488603 * d.z, 0.488603 * d.x, 1.092548 * d.x * d.y, 1.092548 * d.y * d.z, 0.315392 * (3 * d.z * d.z - 1), 1.092548 * d.x * d.z, 0.546274 * (d.x * d.x - d.y * d.y)];
        basis.forEach((b, n) => { for (let c = 0; c < 3; c++) sum[n][c] += px[(j * size + i) * 4 + c] * b * share; });
        all += share;
      }
    }
  }
  clock.value = now;
  r.setRenderTarget(null);
  r.toneMapping = was;
  const norm = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274], spread = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25];
  return `static const half3 SKY_LIGHT[9] = { ${sum.map((c, n) => `half3(${c.map((v) => (v / all * 4 * Math.PI * norm[n] * spread[n] * view.scene.environmentIntensity).toFixed(4)).join(', ')})`).join(', ')} };\n`;
}

async function run() {
  const { view, track } = window.rushGame, { group } = view.world;
  group.updateMatrixWorld(true);
  const statics = [], groups = [], spots = [], meadow = [];
  const boing = (o) => track.boings.findIndex((b) => o.position.x === b.x && o.position.z === b.z);
  group.traverse((o) => {
    if (!o.isMesh || o.name === 'sky') return;
    const mat = material(o.material, o.receiveShadow, o.geometry);
    if (o.isInstancedMesh) {
      if (o.userData.reach === undefined) { meadow.push({ mesh: mesh(o.geometry, o.material, `Meadow${meadow.length}`), material: mat }); return; }
      const start = spots.length / 8, m = new THREE.Matrix4();
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); spots.push(...place(m)); }
      groups.push({ mesh: mesh(o.geometry, o.material), material: mat, start, count: o.count, reach: o.userData.reach, cast: o.castShadow });
      return;
    }
    let tag = '';
    if (o.parent.isMesh) tag = 'sail';
    else if (o.parent !== group) tag = o.material.map ? 'sign' : 'arch';
    else if (boing(o) >= 0) tag = 'boing';
    statics.push({ mesh: mesh(o.geometry, o.material), material: mat, at: place(o.matrixWorld), cast: o.castShadow, tag });
  });

  const props = [], prop = (name, o, cast = true) => props.push({ name, mesh: mesh(o.geometry, o.material, name), material: material(o.material, true, o.geometry), cast });
  prop('Box', view.boxes);
  prop('Goo', view.jellies);
  view.swirls.forEach((m, i) => prop(`Swirl${i}`, m));
  prop('Ring', view.blastRings[0], false);
  const rigs = RACERS.map(rig);
  view.setRacers(RACERS);
  view.seats.forEach((s, i) => prop(`Balloon${i}`, s.balloon.children[0]));

  await loops();
  await shapes();
  for (const [url, name] of [[surfacesUrl, 'Surfaces'], [heightsUrl, 'Heights'], [leavesUrl, 'Leaves'], [edgesUrl, 'LeafEdges']]) await strip(url, name);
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
  const { names, tables } = kinds();
  return { size, pictures, names: names + skyLight(view), tables, head: { meshes, materials, statics, groups, spots: at, meadow, props, rigs, map: mapping } };
}

/** One slice of the packed numbers as base64, ending in a bar. */
function part(from, to) {
  return base64(bytes.subarray(from, Math.min(to, size))) + '|';
}

window.rushExport = { run, part };
