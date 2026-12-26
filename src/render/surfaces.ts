import * as THREE from 'three';
import edgesUrl from '../textures/leaf-edges.webp';
import heightsUrl from '../textures/heights.webp';
import kerbUrl from '../textures/kerb.webp';
import leavesUrl from '../textures/leaves.webp';
import roadHeightsUrl from '../textures/road-heights.webp';
import roadUrl from '../textures/road.webp';
import surfacesUrl from '../textures/surfaces.webp';
import { makeNoise } from './noise';
import { look } from './looks';
import { skyCode, sunWay } from './sky';

/** Colours from the Art Bible. */
export const C = {
  teal: '#2EC4B6', coral: '#FF6B6B', lemon: '#FFD93D', lilac: '#B39DDB', green: '#6BCB77',
  tangerine: '#FF9F45', ink: '#2B2D6E', cream: '#FFF8E7',
  tealDark: '#1FA195', coralDark: '#E24F58', lemonDark: '#F2B92E', lilacDark: '#8E77C4',
  greenDark: '#4FB062', greenLight: '#9BE08B', nut: '#C77B4A', nutLight: '#F0C08C', sky: '#8FD8F2',
} as const;

/** Shared by every material. */
export const uniforms = {
  uTime: { value: 0 },
  uPlayer: { value: new THREE.Vector3(0, -999, 0) },
  uEye: { value: new THREE.Vector3() },
  /** Scales every drawing distance: 1 on high quality, less on low. */
  uDetail: { value: 1 },
  uSun: { value: sunWay() },
  uNoise: { value: null as THREE.Texture | null },
};

/** Haze that softens the far side of the island. */
export const HAZE = { near: 160, far: 4200 };

// ---- Surfaces ----

/** Tiles in surfaces.webp, from the top. */
export const TILES = ['paint', 'grass', 'leaf', 'bark', 'fur', 'knit', 'shingle', 'brick', 'cap', 'rock', 'plank', 'asphalt', 'sand', 'rubber', 'dirt'] as const;

interface Surfacing {
  /** Which tile it shows, how often that repeats per metre, how strongly its colours show, and how deep it is. */
  tile: (typeof TILES)[number]; scale: number; force: number; relief: number;
  /** Roughness from 0, a mirror, to 1, chalk. Metal and clear varnish from 0 to 1. */
  rough: number; metal?: number; coat?: number;
}

/** What things are made of. The order is stored in the models, so add new ones at the end. */
export const SURFACES = {
  paint: { tile: 'paint', scale: 0.5, force: 1, relief: 0.25, rough: 0.42, coat: 1 },
  grass: { tile: 'grass', scale: 0.4, force: 1, relief: 1, rough: 0.92 },
  leaf: { tile: 'leaf', scale: 0.42, force: 1, relief: 1.2, rough: 0.7 },
  bark: { tile: 'bark', scale: 0.5, force: 1, relief: 1.4, rough: 0.95 },
  fur: { tile: 'fur', scale: 1.7, force: 1, relief: 0, rough: 0.85 },
  knit: { tile: 'knit', scale: 1.3, force: 1, relief: 1.2, rough: 0.95 },
  shingle: { tile: 'shingle', scale: 0.4, force: 1, relief: 1.2, rough: 0.75 },
  brick: { tile: 'brick', scale: 0.4, force: 1, relief: 1, rough: 0.9 },
  cap: { tile: 'cap', scale: 0.4, force: 1, relief: 0.4, rough: 0.38 },
  rock: { tile: 'rock', scale: 0.12, force: 1, relief: 1.6, rough: 0.92 },
  plank: { tile: 'plank', scale: 0.4, force: 1, relief: 1, rough: 0.75 },
  asphalt: { tile: 'asphalt', scale: 0.5, force: 0.9, relief: 0.8, rough: 0.88 },
  sand: { tile: 'sand', scale: 0.3, force: 1, relief: 0.8, rough: 0.95 },
  rubber: { tile: 'rubber', scale: 1.5, force: 1, relief: 0.5, rough: 0.78 },
  dirt: { tile: 'dirt', scale: 0.35, force: 1, relief: 1, rough: 0.96 },
  metal: { tile: 'paint', scale: 1.5, force: 1, relief: 0.6, rough: 0.38, metal: 1 },
  chrome: { tile: 'paint', scale: 0.5, force: 0.3, relief: 0.1, rough: 0.12, metal: 1 },
  skin: { tile: 'cap', scale: 1, force: 0.5, relief: 0.15, rough: 0.48 },
  glass: { tile: 'paint', scale: 0.5, force: 0, relief: 0, rough: 0.06, coat: 1 },
  leather: { tile: 'cap', scale: 3, force: 0.8, relief: 0.8, rough: 0.55 },
  latex: { tile: 'paint', scale: 0.5, force: 0.5, relief: 0.1, rough: 0.22 },
  plaster: { tile: 'sand', scale: 0.25, force: 0.5, relief: 0.5, rough: 0.9 },
  plastic: { tile: 'paint', scale: 1, force: 0.6, relief: 0.4, rough: 0.5 },
  card: { tile: 'leaf', scale: 1, force: 0, relief: 0, rough: 0.8 },
  cloth: { tile: 'knit', scale: 5, force: 0.6, relief: 0.35, rough: 0.92 },
  feather: { tile: 'fur', scale: 2, force: 0.25, relief: 0.1, rough: 0.62 },
} as const satisfies Record<string, Surfacing>;
export type Surface = keyof typeof SURFACES;
export const SURFACE_NAMES = Object.keys(SURFACES) as Surface[];
export const layerOf = (s: Surface) => SURFACE_NAMES.indexOf(s);
const TILE = 512;

/** Pictures of leaves in leaves.webp, from the top. */
export const CARDS = { spray: 0, bough: 1, blossom: 2, blades: 3 } as const;
export type Card = keyof typeof CARDS;

const pictures = {
  uSkin: { value: null as THREE.DataArrayTexture | null },
  uSlope: { value: null as THREE.DataArrayTexture | null },
  uCards: { value: null as THREE.DataArrayTexture | null },
};
export const maps = {} as { road: THREE.Texture; roadHeights: THREE.Texture; kerb: THREE.Texture };

async function picture(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

function stack(data: Uint8Array, layers: number, anisotropy: number, wrap: THREE.Wrapping = THREE.RepeatWrapping) {
  const t = new THREE.DataArrayTexture(data as Uint8Array<ArrayBuffer>, TILE, TILE, layers);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = wrap;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Two pictures side by side in memory: colours from one, and the brightness of the other as transparency. */
function join(colour: HTMLImageElement, alpha: HTMLImageElement) {
  const el = document.createElement('canvas');
  el.width = colour.width;
  el.height = colour.height;
  const c = el.getContext('2d', { willReadFrequently: true })!;
  const read = (img: HTMLImageElement) => { c.drawImage(img, 0, 0); return c.getImageData(0, 0, el.width, el.height).data; };
  const data = read(colour), a = read(alpha);
  for (let i = 0; i < data.length; i += 4) data[i + 3] = a[i];
  return new Uint8Array(data.buffer);
}

/** Works out slopes, gloss and shade from the heights next to the colours. */
function slopes(skin: Uint8Array) {
  const out = new Uint8Array(skin.length), mask = TILE - 1;
  for (let n = 0; n < TILES.length; n++) {
    const from = n * TILE * TILE;
    const h = (x: number, y: number) => skin[(from + (y & mask) * TILE + (x & mask)) * 4 + 3];
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const o = (from + y * TILE + x) * 4, here = h(x, y);
      const dx = h(x - 1, y) - h(x + 1, y) + (h(x - 1, y - 1) - h(x + 1, y - 1) + h(x - 1, y + 1) - h(x + 1, y + 1)) / 2;
      const dy = h(x, y - 1) - h(x, y + 1) + (h(x - 1, y - 1) - h(x - 1, y + 1) + h(x + 1, y - 1) - h(x + 1, y + 1)) / 2;
      // Lower than its surroundings means shaded and dusty.
      const around = (h(x - 5, y) + h(x + 5, y) + h(x, y - 5) + h(x, y + 5) + h(x - 11, y - 11) + h(x + 11, y + 11) + h(x - 11, y + 11) + h(x + 11, y - 11)) / 8;
      const dip = Math.max(0, around - here);
      out[o] = Math.max(0, Math.min(255, 128 + dx));
      out[o + 1] = Math.max(0, Math.min(255, 128 + dy));
      out[o + 2] = Math.max(0, Math.min(255, 128 + (128 - here) * 0.4 + dip * 0.5));
      out[o + 3] = Math.max(60, 255 - dip * 2.2);
    }
  }
  return out;
}

/** Loads the textures. Call once, before building anything. */
export async function loadSurfaces(anisotropy: number) {
  const [colour, height, leaves, edges, road, roadHeights, kerb] = await Promise.all([surfacesUrl, heightsUrl, leavesUrl, edgesUrl, roadUrl, roadHeightsUrl, kerbUrl].map(picture));
  const skin = join(colour, height), some = Math.min(4, anisotropy);
  pictures.uSkin.value = stack(skin, TILES.length, some);
  pictures.uSlope.value = stack(slopes(skin), TILES.length, some);
  pictures.uCards.value = stack(join(leaves, edges), Object.keys(CARDS).length, some, THREE.ClampToEdgeWrapping);
  uniforms.uNoise.value = makeNoise();
  const tex = (img: HTMLImageElement, srgb: boolean) => {
    const m = new THREE.Texture(img);
    m.wrapS = m.wrapT = THREE.RepeatWrapping;
    if (srgb) m.colorSpace = THREE.SRGBColorSpace;
    m.anisotropy = Math.min(8, anisotropy);
    m.needsUpdate = true;
    return m;
  };
  maps.road = tex(road, true);
  maps.roadHeights = tex(roadHeights, false);
  maps.kerb = tex(kerb, true);
}

const table = (f: (s: Surfacing) => number, type = 'float') =>
  `${type}[${SURFACE_NAMES.length}](${SURFACE_NAMES.map((n) => { const v = f(SURFACES[n]); return type === 'int' ? v : v.toFixed(4); }).join(',')})`;
const N = SURFACE_NAMES.length;

const HEAD = `
  uniform highp sampler2DArray uSkin, uSlope, uCards;
  uniform sampler2D uNoise;
  uniform vec3 uSun;
  uniform float uTime;
  const int TILE[${N}] = ${table((s) => TILES.indexOf(s.tile), 'int')};
  const float SCALE[${N}] = ${table((s) => s.scale)};
  const float FORCE[${N}] = ${table((s) => s.force)};
  const float RELIEF[${N}] = ${table((s) => s.relief)};
  const float ROUGH[${N}] = ${table((s) => s.rough)};
  const float METAL[${N}] = ${table((s) => s.metal ?? 0)};
  const float COAT[${N}] = ${table((s) => s.coat ?? 0)};
  varying vec3 vAt; varying vec3 vUpward; flat varying float vLayer; varying vec2 vCard; varying float vShell; varying vec3 vWorld;
  flat varying mat3 vTurn;
  // Tint, height, slope in the model's own space, how much rougher or smoother than usual, and shade.
  struct Skin { vec3 tint; float high; vec3 slope; float rough; float shade; };
  Skin made(int kind, vec4 c, vec4 d, vec3 slope) {
    return Skin(max(vec3(0.0), 1.0 + (c.rgb * 1.992 - 1.0) * FORCE[kind]), c.a, slope * RELIEF[kind] * 2.0, (d.b - 0.5) * FORCE[kind], mix(1.0, d.a, min(1.0, RELIEF[kind])));
  }
  // The texture from three sides, so nothing needs its own unwrapped picture.
  Skin wrapped(int kind, vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(5.0));
    w /= w.x + w.y + w.z + 1e-5;
    vec3 q = p * SCALE[kind];
    float L = float(TILE[kind]);
    vec3 a = vec3(q.z, -q.y, L), b = vec3(q.x, q.z, L), e = vec3(q.x, -q.y, L);
    vec4 c = texture(uSkin, a) * w.x + texture(uSkin, b) * w.y + texture(uSkin, e) * w.z;
    vec4 da = texture(uSlope, a), db = texture(uSlope, b), de = texture(uSlope, e);
    vec2 sa = da.xy - 0.5, sb = db.xy - 0.5, se = de.xy - 0.5;
    return made(kind, c, da * w.x + db * w.y + de * w.z, vec3(0.0, -sa.y, sa.x) * w.x + vec3(sb.x, 0.0, sb.y) * w.y + vec3(se.x, -se.y, 0.0) * w.z);
  }
  // Laid flat on the ground: one look instead of three.
  Skin laid(int kind, vec2 p, float scale) {
    vec3 q = vec3(p * SCALE[kind] * scale, float(TILE[kind]));
    vec4 d = texture(uSlope, q);
    return made(kind, texture(uSkin, q), d, vec3(d.x - 0.5, 0.0, d.y - 0.5));
  }
  Skin blend(Skin a, Skin b, float t) {
    return Skin(mix(a.tint, b.tint, t), mix(a.high, b.high, t), mix(a.slope, b.slope, t), mix(a.rough, b.rough, t), mix(a.shade, b.shade, t));
  }
  // How much sun gets past the clouds that drift over the island.
  float cloudLight(vec3 at) {
    vec2 p = at.xz + uSun.xz * ((420.0 - at.y) / uSun.y);
    return 1.0 - smoothstep(0.5, 0.66, texture2D(uNoise, p / 1100.0 + uTime * vec2(0.004, 0.0024)).r) * 0.5;
  }
  Skin skin; int kind; float rough, metal, through;`;

interface Hooks { vertexHead?: string; vertex?: string; fragmentHead?: string; colour?: string }

/** Gives a physical material our surfaces. */
function surfaced<T extends THREE.MeshStandardMaterial>(m: T, key: string, o: Hooks = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, pictures);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float layer; attribute vec2 card; varying vec3 vAt; varying vec3 vUpward; flat varying float vLayer; varying vec2 vCard; varying float vShell; varying vec3 vWorld;
        flat varying mat3 vTurn;
        uniform float uTime; uniform vec3 uPlayer; uniform vec3 uEye; uniform float uDetail; ${o.vertexHead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = position; vUpward = normal; vLayer = layer; vCard = card; vShell = 0.0; ${o.vertex ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        mat3 turn = mat3(modelViewMatrix);
        vec4 inWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          turn = turn * mat3(instanceMatrix);
          inWorld = instanceMatrix * inWorld;
        #endif
        vWorld = (modelMatrix * inWorld).xyz;
        vTurn = turn / max(1e-5, length(turn[1]));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}\n${o.fragmentHead ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        kind = int(vLayer + 0.5); through = 0.0;
        ${o.colour ?? `skin = wrapped(kind, vAt, vUpward);
        rough = ROUGH[kind]; metal = METAL[kind];
        diffuseColor.rgb *= skin.tint;
        if (kind == ${layerOf('card')}) {
          vec2 size = fwidth(vCard) * ${TILE}.0;
          vec4 leaf = texture(uCards, vec3(fract(vCard.x), vCard.y, floor(vCard.x * 0.5)));
          diffuseColor.rgb *= leaf.rgb * 1.992;
          // Leaves far away would thin out to nothing without this.
          diffuseColor.a = leaf.a * (1.0 + max(0.0, log2(max(size.x, size.y))) * 0.3);
          // Branches right in front of the lens would hide the kart.
          diffuseColor.a *= smoothstep(2.5, 6.5, vViewPosition.z);
          through = 1.0;
        }`}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough + skin.rough * 0.7, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (through > 0.0) normal = normalize(vNormal);
        normal = normalize(normal + vTurn * skin.slope);`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= COAT[kind];
        #endif`)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= skin.shade;
        reflectedLight.indirectSpecular *= skin.shade;
        float sunny = cloudLight(vWorld);
        reflectedLight.directDiffuse *= sunny;
        reflectedLight.directSpecular *= sunny;
        #if NUM_DIR_LIGHTS > 0
          // Sun shining through leaves towards you.
          float behind = pow(saturate(dot(-normalize(vViewPosition), directionalLights[0].direction)), 3.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * diffuseColor.rgb * directionalLights[0].color * (behind * through * 0.5 * sunny);
        #endif`);
  };
  m.customProgramCacheKey = () => 'surface-' + key;
  return m;
}

type Options = THREE.MeshPhysicalMaterialParameters;

/** For anything solid that is coloured point by point. */
export function solid(opts: Options = {}) {
  return surfaced(new THREE.MeshStandardMaterial({ vertexColors: !opts.map && !opts.color, ...opts }), 'solid');
}

/** The same with a layer of clear varnish over painted parts, for karts and drivers close to the camera. */
export function varnished(opts: Options = {}) {
  return surfaced(new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.05, ...opts }), 'varnished');
}

/** How many layers a coat of fur is drawn in, up close. */
export const SHELLS = 18;

/**
 * Fur: the same shape drawn again and again, each a little further out, showing only the strands that reach that far.
 * Use it on an InstancedMesh with up to SHELLS copies.
 */
export function furry(length: number) {
  const m = surfaced(new THREE.MeshStandardMaterial({ vertexColors: true, alphaTest: 0.5 }), `furry${length}`, {
    vertex: `
      vShell = float(gl_InstanceID) / ${SHELLS}.0;
      transformed += (normal + vec3(0.0, -0.5, -0.55) * vShell) * vShell * card.x * ${length.toFixed(4)};`,
    colour: `
      skin = wrapped(kind, vAt, vUpward);
      rough = ROUGH[kind]; metal = 0.0;
      // Only the tips catch the light. It is dark down between the strands.
      float patchy = texture2D(uNoise, vAt.xy * 0.21 + vAt.z * 0.13).r;
      diffuseColor.rgb *= skin.tint * mix(0.55, 1.25, sqrt(vShell)) * mix(0.72, 1.24, smoothstep(0.3, 0.7, patchy)) * mix(0.86, 1.1, smoothstep(-0.6, 0.9, vUpward.y));
      diffuseColor.a = vShell < 0.01 ? 1.0 : step(vShell, skin.high * 1.05);
      skin.rough = 0.0; skin.shade = mix(0.6, 1.0, vShell); skin.slope = vec3(0.0);
      through = 0.0;`,
  });
  return m;
}

/** For roads and paths laid flat on the ground: a picture plus fine grain on top. */
export function ground(opts: Options, grain: Surface, force = 1) {
  return surfaced(new THREE.MeshStandardMaterial({ ...opts }), `ground-${grain}-${force}`, {
    colour: `
      kind = ${layerOf(grain)};
      skin = laid(kind, vAt.xz, 1.0);
      rough = ROUGH[kind]; metal = METAL[kind];
      diffuseColor.rgb *= mix(vec3(1.0), skin.tint, ${force.toFixed(2)});`,
  });
}

/** Island ground: grass, sandy tracks and beaches, rock where it is steep and snow on the peaks. */
export function landMaterial() {
  const col = (h: string) => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
  const k = (s: Surface) => layerOf(s);
  return surfaced(new THREE.MeshStandardMaterial({ color: '#ffffff' }), 'land', {
    // x: how hilly, y: metres to a sandy track, z: metres above the nearest lake.
    vertexHead: 'attribute vec3 lie; varying vec3 vLie;',
    vertex: 'vLie = lie;',
    fragmentHead: 'varying vec3 vLie;',
    colour: `
      vec3 up = normalize(vUpward);
      vec3 wide = texture2D(uNoise, vAt.xz / 310.0).rga, near = texture2D(uNoise, vAt.xz / 47.0).rga;
      // Two sizes of grass on top of each other, so the pattern never shows.
      Skin turf = laid(${k('grass')}, vAt.xz, 1.0);
      Skin far = laid(${k('grass')}, vAt.zx + 7.3, 0.23);
      turf.tint *= mix(vec3(1.0), far.tint, 0.6);
      vec3 grassy = mix(${col(look.turf[0])}, ${col(look.turf[1])}, smoothstep(0.3, 0.7, wide.x * 0.6 + near.x * 0.4));
      grassy = mix(grassy, ${col(look.turf[2])}, smoothstep(0.58, 0.78, wide.z * 0.6 + near.y * 0.4) * 0.55);
      vec3 ground = grassy * turf.tint;
      rough = ROUGH[${k('grass')}];
      skin = turf;

      // Tracks and shores: sand, with grass creeping in at the edges.
      float path = min(vLie.y, vLie.z * 2.5 - 1.5) + (near.x - 0.5) * 5.0 + (turf.high - 0.5) * 1.4;
      float shore = smoothstep(9.0, 2.0, vAt.y + 30.0 + near.x * 5.0);
      float sandy = max(smoothstep(0.35, -0.35, path), shore);
      Skin dust = laid(${k('dirt')}, vAt.xz, 1.0), beach = laid(${k('sand')}, vAt.xz, 1.0);
      float wetness = max(shore, smoothstep(2.5, 0.8, vLie.z));
      vec3 path1 = mix(${col(look.sand[0])} * dust.tint, ${col(look.sand[1])} * beach.tint, wetness);
      skin = blend(skin, blend(dust, beach, wetness), sandy);
      ground = mix(ground, path1, sandy);

      // Bare rock where it is too steep to grow anything.
      Skin stone = wrapped(${k('rock')}, vAt, up);
      float steep = smoothstep(0.74, 0.62, up.y + (turf.high - 0.5) * 0.16 + (near.x - 0.5) * 0.18);
      vec3 rocky = mix(${col(look.rock[0])}, ${col(look.rock[1])}, smoothstep(0.35, 0.65, near.y * 0.5 + 0.25 + 0.25 * sin(vAt.y * 0.42 + wide.x * 9.0))) * stone.tint;
      ground = mix(ground, rocky, steep);
      skin = blend(skin, stone, steep);

      // Snow on the peaks, thinner where it is steep.
      float snow = smoothstep(-5.0, 5.0, vAt.y - 92.0 - (near.x - 0.5) * 34.0 - (stone.high - 0.5) * 12.0 - (1.0 - up.y) * 26.0);
      ground = mix(ground, vec3(0.86, 0.9, 0.96) * mix(vec3(1.0), beach.tint, 0.25), snow);
      rough = mix(rough, 0.6, snow);
      skin.slope *= 1.0 - snow * 0.6;
      diffuseColor.rgb = ground;
      metal = 0.0;`,
  });
}

/** Water that mirrors the sky, with ripples, sun glitter and white water where it falls. */
export function waterMaterial(flow: number, [deep, shallow] = look.lake) {
  const haze = new THREE.Color(look.haze);
  return new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime, uNoise: uniforms.uNoise, uSun: uniforms.uSun, uDeep: { value: new THREE.Color(deep) }, uShallow: { value: new THREE.Color(shallow) } },
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 q; varying vec3 at; varying float far; void main(){ q = uv; vec4 w = modelMatrix * vec4(position, 1.0); at = w.xyz; vec4 v = viewMatrix * w; far = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec2 q; varying vec3 at; varying float far; uniform float uTime; uniform sampler2D uNoise; uniform vec3 uDeep, uShallow;
      ${skyCode()}
      vec2 ripples(vec2 p) {
        vec2 a = texture2D(uNoise, p / 31.0 + uTime * vec2(0.017, 0.011)).gb, b = texture2D(uNoise, p.yx / 11.0 - uTime * vec2(0.031, 0.018)).gb, c = texture2D(uNoise, p / 4.3 + uTime * vec2(-0.05, 0.043)).gb;
        return a * 0.9 + b.yx * 0.7 + c * 0.4 - 1.0;
      }
      void main(){
        float level = smoothstep(0.6, 0.9, abs(normalize(cross(dFdx(at), dFdy(at))).y));
        vec3 eye = normalize(cameraPosition - at);
        float calm = 1.0 / (1.0 + far / 260.0);
        vec2 slope = ripples(at.xz) * level * calm;
        vec3 n = normalize(vec3(slope.x * 0.42, 1.0, slope.y * 0.42));
        float wide = texture2D(uNoise, at.xz / 210.0).r;
        vec3 col = mix(uDeep, uShallow, smoothstep(0.35, 0.65, wide) * 0.5 + slope.x * 0.25);
        vec3 mirror = reflect(-eye, n);
        mirror.y = abs(mirror.y);
        float glance = 0.03 + 0.97 * pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 5.0);
        col = mix(col, skyAt(mirror), glance * level);
        // Glitter where the ripples catch the sun.
        vec3 halfway = normalize(eye + uSun);
        float lobe = pow(max(0.0, dot(n, halfway)), 480.0) * 26.0;
        col += vec3(1.0, 0.93, 0.8) * lobe * level;
        // Fast and falling water breaks up into white.
        float run = uTime * ${flow.toFixed(2)};
        float froth = texture2D(uNoise, q * vec2(0.16, 0.05) + vec2(0.0, -run * 0.06)).r * 0.6 + texture2D(uNoise, q * vec2(0.5, 0.13) + vec2(0.3, -run * 0.15)).a * 0.6;
        float white = smoothstep(0.62, 0.86, froth + (1.0 - level) * 0.24) * ${flow > 0.5 ? '1.0' : '0.0'};
        col = mix(col, vec3(0.86, 0.93, 0.97), white * 0.9);
        col = mix(col, vec3(${haze.r.toFixed(3)},${haze.g.toFixed(3)},${haze.b.toFixed(3)}), smoothstep(${HAZE.near.toFixed(1)}, ${HAZE.far.toFixed(1)}, far));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * For props that sway, squash and lean out of the way as you pass. With a range, copies only show between those
 * distances from the camera, and shrink away softly at the far end if asked to.
 */
export function wobbly(sway: number, bounce: number, range: [number, number] = [0, 1e6], soft = false) {
  const vertex = `
    #ifdef USE_INSTANCING
      vec3 root = instanceMatrix[3].xyz;
      float ph = root.x * 0.37 + root.z * 0.21;
      vec2 off = root.xz - uPlayer.xz;
      float close = 1.0 - smoothstep(4.0, 20.0, length(off) + abs(root.y - uPlayer.y));
      float sq = sin(uTime * 11.0 + ph) * close * ${bounce.toFixed(3)} + sin(uTime * 2.4 + ph) * ${(bounce * 0.18).toFixed(4)};
      transformed.y *= 1.0 + sq;
      transformed.xz *= 1.0 - sq * 0.6;
      float lift = position.y * position.y * ${sway.toFixed(4)};
      transformed.x += sin(uTime * 1.5 + ph) * lift;
      // Blown aside by the kart, then springing back.
      vec3 push = vec3(normalize(off + 0.001), 0.0).xzy * close * lift * (2.2 + sin(uTime * 13.0 + ph));
      transformed += (transpose(mat3(instanceMatrix)) * push) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
      float away = distance(root.xz, uEye.xz) / uDetail;
      transformed *= step(${range[0].toFixed(1)}, away) * ${soft ? `(1.0 - smoothstep(${(range[1] * 0.72).toFixed(1)}, ${range[1].toFixed(1)}, away))` : `(1.0 - step(${range[1].toFixed(1)}, away))`};
    #endif`;
  return surfaced(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true }), `wobbly${sway}-${bounce}-${range}-${soft}`, { vertex });
}

/** Lets sun through the gaps between leaves, so trees throw leafy shadows. */
export const leafShadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, alphaTest: 0.5 });
leafShadow.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, pictures);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float layer; attribute vec2 card; flat varying float vLayer; varying vec2 vCard;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = layer; vCard = card;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uCards; flat varying float vLayer; varying vec2 vCard;')
    .replace('#include <alphatest_fragment>', `if (int(vLayer + 0.5) == ${layerOf('card')} && texture(uCards, vec3(fract(vCard.x), vCard.y, floor(vCard.x * 0.5))).a < 0.4) discard;`);
};

type V3 = [number, number, number];
interface Place { p?: V3; r?: V3; s?: V3 | number }

/** Builds one mesh, coloured point by point, out of many simple shapes. */
export class Sculpt {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private lay: number[] = [];
  private car: number[] = [];
  private layer = 0;

  /** Everything added after this is painted with the given surface. */
  use(surface: Surface) {
    this.layer = layerOf(surface);
    return this;
  }

  /** Without a colour, the shape brings its own colours, surfaces and pictures. */
  add(geo: THREE.BufferGeometry, color: string | ((x: number, y: number, z: number) => string) | null, at: Place = {}) {
    const s = at.s ?? 1;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(at.p ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(at.r ?? [0, 0, 0]))),
      typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s),
    );
    const local = geo.attributes.position;
    const g = geo.clone().applyMatrix4(m);
    const base = this.pos.length / 3;
    const P = g.attributes.position, N = g.attributes.normal;
    const own = color === null ? g.attributes.color : null, L = g.attributes.layer, K = g.attributes.card;
    const c = new THREE.Color();
    if (typeof color === 'string') c.set(color);
    for (let i = 0; i < P.count; i++) {
      this.pos.push(P.getX(i), P.getY(i), P.getZ(i));
      this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      if (own) c.setRGB(own.getX(i), own.getY(i), own.getZ(i));
      else if (typeof color === 'function') c.set(color(local.getX(i), local.getY(i), local.getZ(i)));
      this.col.push(c.r, c.g, c.b);
      this.lay.push(L ? L.getX(i) : this.layer);
      this.car.push(K ? K.getX(i) : 0, K ? K.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    return this;
  }

  ball(color: string, r: number, p: V3, s: V3 | number = 1, seg = 16, rot: V3 = [0, 0, 0]) {
    return this.add(new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))), color, { p, s, r: rot });
  }

  pill(color: string, r: number, len: number, p: V3, rot: V3 = [0, 0, 0], seg = 10) {
    return this.add(new THREE.CapsuleGeometry(r, len, 5, seg), color, { p, r: rot });
  }

  ring(color: string, r: number, tube: number, p: V3, rot: V3 = [0, 0, 0], s: V3 | number = 1, seg = 20) {
    return this.add(new THREE.TorusGeometry(r, tube, 8, seg), color, { p, r: rot, s });
  }

  lathe(color: string | ((x: number, y: number, z: number) => string), pts: [number, number][], at: Place = {}, seg = 20) {
    // Profiles must run upwards for the outside to face out.
    if (pts[pts.length - 1][1] < pts[0][1]) pts = [...pts].reverse();
    return this.add(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), color, at);
  }

  tube(color: string, pts: V3[], r: number, seg = 24, sides = 8) {
    return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, sides), color);
  }

  /**
   * A flat picture of leaves, facing any way, with its normals bent to face away from a middle point so that a whole
   * crown of them is lit like one soft shape. `grow` is up on the picture.
   */
  leaves(card: Card, color: string, p: V3, grow: THREE.Vector3, side: THREE.Vector3, w: number, h: number, middle: V3, root = 0.5, sag = 0) {
    const c = new THREE.Color(color), base = this.pos.length / 3, at = new THREE.Vector3(...p), m = new THREE.Vector3(...middle), q = new THREE.Vector3();
    // A branch that sags is bent in the middle, lifts again at the tip, and is dark near the trunk.
    const rows = sag ? [0, 0.45, 1] : [0, 1];
    for (const v of rows) for (const u of [0, 1]) {
      q.copy(at).addScaledVector(side, (u - 0.5) * w).addScaledVector(grow, (v - root) * h);
      if (sag) q.y -= (v === 0.45 ? 1 : v ? 0.35 : 0) * sag + Math.abs(u - 0.5) * sag * v;
      this.pos.push(q.x, q.y, q.z);
      q.sub(m).normalize();
      this.nor.push(q.x, q.y, q.z);
      const light = sag ? 0.42 + v * 0.75 : 1;
      this.col.push(c.r * light, c.g * light, c.b * light);
      this.lay.push(layerOf('card'));
      this.car.push(CARDS[card] * 2 + 0.004 + u * 0.992, 1 - v);
    }
    for (let i = 0; i < rows.length - 1; i++) { const n = base + i * 2; this.idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('layer', new THREE.Float32BufferAttribute(this.lay, 1));
    g.setAttribute('card', new THREE.Float32BufferAttribute(this.car, 2));
    g.setIndex(this.idx);
    return g;
  }
}

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  draw(el.getContext('2d')!);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
