import * as THREE from 'three';
import bumpsUrl from '../textures/bumps.webp';
import kerbUrl from '../textures/kerb.webp';
import paintUrl from '../textures/paint.webp';
import roadBumpsUrl from '../textures/road-bumps.webp';
import roadUrl from '../textures/road.webp';

/** Colours from the Art Bible. */
export const C = {
  teal: '#2EC4B6', coral: '#FF6B6B', lemon: '#FFD93D', lilac: '#B39DDB', green: '#6BCB77',
  tangerine: '#FF9F45', ink: '#2B2D6E', cream: '#FFF8E7',
  tealDark: '#1FA195', coralDark: '#E24F58', lemonDark: '#F2B92E', lilacDark: '#8E77C4',
  greenDark: '#4FB062', greenLight: '#9BE08B', nut: '#C77B4A', nutLight: '#F0C08C', sky: '#8FD8F2',
} as const;

/** Shared by every wobbling material. */
export const uniforms = {
  uTime: { value: 0 },
  uPlayer: { value: new THREE.Vector3(0, -999, 0) },
  uEye: { value: new THREE.Vector3() },
  /** Scales every drawing distance: 1 on high quality, less on low. */
  uDetail: { value: 1 },
};

/** Haze that softens the far side of the island. */
export const HAZE = { colour: '#CDEBF3', near: 420, far: 3000 };

// ---- Painted surfaces ----

/** Tiles in paint.webp, in order, with repeats per metre and how strongly they show. */
const SURFACES = {
  paint: [0.5, 1], grass: [0.3, 1.2], leaf: [0.42, 1.25], bark: [0.42, 1.3], fur: [0.85, 1.5], knit: [0.95, 1.35], feather: [0.9, 1.5],
  brick: [0.2, 1.4], cap: [0.4, 1.5], rock: [0.1, 1.5], plank: [0.2, 1.4], asphalt: [0.4, 1.4], sand: [0.16, 1.4], rubber: [0.9, 1.3],
} as const satisfies Record<string, readonly [number, number]>;
export type Surface = keyof typeof SURFACES;
const NAMES = Object.keys(SURFACES) as Surface[];
export const layerOf = (s: Surface) => NAMES.indexOf(s);
const TILE = 512;

const paint = {
  uPaint: { value: null as THREE.DataArrayTexture | null },
  uScale: { value: NAMES.map((n) => SURFACES[n][0]) },
  uForce: { value: NAMES.map((n) => SURFACES[n][1]) },
};
export const maps = {} as { road: THREE.Texture; roadBumps: THREE.Texture; kerb: THREE.Texture };

async function picture(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

/** Loads the painted textures. Call once, before building anything. */
export async function loadPaint(anisotropy: number) {
  const [colour, height, road, roadBumps, kerb] = await Promise.all([paintUrl, bumpsUrl, roadUrl, roadBumpsUrl, kerbUrl].map(picture));
  const el = document.createElement('canvas');
  el.width = TILE;
  el.height = TILE * NAMES.length;
  const c = el.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(colour, 0, 0);
  const data = c.getImageData(0, 0, el.width, el.height).data;
  c.drawImage(height, 0, 0);
  const h = c.getImageData(0, 0, el.width, el.height).data;
  // Pack the height next to its colour, so one lookup gets both.
  for (let i = 0; i < data.length; i += 4) data[i + 3] = h[i];
  const t = new THREE.DataArrayTexture(new Uint8Array(data.buffer), TILE, TILE, NAMES.length);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = Math.min(4, anisotropy);
  t.needsUpdate = true;
  paint.uPaint.value = t;
  const tex = (img: HTMLImageElement, srgb: boolean) => {
    const m = new THREE.Texture(img);
    m.wrapS = m.wrapT = THREE.RepeatWrapping;
    if (srgb) m.colorSpace = THREE.SRGBColorSpace;
    m.anisotropy = Math.min(8, anisotropy);
    m.needsUpdate = true;
    return m;
  };
  maps.road = tex(road, true);
  maps.roadBumps = tex(roadBumps, false);
  maps.kerb = tex(kerb, true);
}

/** Three soft-edged bands of light: shade, middle and sun. */
const bands = new Uint8Array(64);
for (let i = 0; i < 64; i++) {
  const x = i / 63;
  const up = (at: number) => THREE.MathUtils.smoothstep(x, at - 0.02, at + 0.02);
  bands[i] = 128 + 46 * up(0.46) + 46 * up(0.6) + 35 * up(0.82);
}
const ramp = new THREE.DataTexture(bands, 64, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.LinearFilter;
ramp.needsUpdate = true;

const HEAD = `
  uniform highp sampler2DArray uPaint;
  uniform float uScale[${NAMES.length}];
  uniform float uForce[${NAMES.length}];
  varying vec3 vAt; varying vec3 vUpward; varying float vLayer;
  // Paint from three sides, so nothing needs its own unwrapped texture.
  vec4 brush(int layer, vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(4.0));
    w /= w.x + w.y + w.z + 1e-5;
    vec3 q = p * uScale[layer];
    float L = float(layer);
    vec4 c = texture(uPaint, vec3(q.z, -q.y, L)) * w.x + texture(uPaint, vec3(q.x, q.z, L)) * w.y + texture(uPaint, vec3(q.x, -q.y, L)) * w.z;
    c.rgb = max(vec3(0.05), 1.0 + (c.rgb * 1.992 - 1.0) * uForce[layer]);
    return c;
  }
  vec3 emboss(vec3 at, vec3 n, float h) {
    vec2 dh = vec2(dFdx(h), dFdy(h));
    vec3 sx = dFdx(at), sy = dFdy(at);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
    return normalize(abs(det) * n - g);
  }`;

interface PaintHooks { vertexHead?: string; vertex?: string; fragmentHead?: string; colour?: string; relief?: number }

/** Adds the painted surfaces to a toon material. */
function painted(m: THREE.MeshToonMaterial, key: string, o: PaintHooks = {}) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, paint);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float layer; varying vec3 vAt; varying vec3 vUpward; varying float vLayer;
        uniform float uTime; uniform vec3 uPlayer; uniform vec3 uEye; uniform float uDetail; ${o.vertexHead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = position; vUpward = normal; vLayer = layer; ${o.vertex ?? ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}\n${o.fragmentHead ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float relief = 0.0;
        ${o.colour ?? `int kind = int(vLayer + 0.5);
        vec4 pt = brush(kind, vAt, vUpward);
        diffuseColor.rgb *= pt.rgb;
        relief = pt.a / uScale[kind];`}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = emboss(-vViewPosition, normal, relief * ${(o.relief ?? 0.05).toFixed(3)});`);
  };
  m.customProgramCacheKey = () => 'paint-' + key;
  return m;
}

export function toon(opts: THREE.MeshToonMaterialParameters = {}) {
  return painted(new THREE.MeshToonMaterial({ gradientMap: ramp, vertexColors: !opts.map && !opts.color, ...opts }), 'plain');
}

/** For roads and paths laid flat on the ground: a picture plus fine grain on top. */
export function ground(opts: THREE.MeshToonMaterialParameters, grain: Surface, force = 1) {
  return painted(new THREE.MeshToonMaterial({ gradientMap: ramp, ...opts }), `ground-${grain}-${force}`, {
    colour: `vec4 pt = brush(${layerOf(grain)}, vAt, vec3(0.0, 1.0, 0.0));
      diffuseColor.rgb *= mix(vec3(1.0), pt.rgb, ${force.toFixed(2)});
      relief = pt.a / uScale[${layerOf(grain)}] * ${force.toFixed(2)};`,
  });
}

/** Island ground: meadow, flower fields, striped hills, sandy tracks, rock where it is steep and icing on the peaks. */
export function landMaterial() {
  const col = (h: string) => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
  return painted(new THREE.MeshToonMaterial({ gradientMap: ramp, color: '#ffffff' }), 'land', {
    // x: how hilly, y: metres to a sandy track, z: metres above the nearest lake.
    vertexHead: 'attribute vec3 lie; varying vec3 vLie;',
    vertex: 'vLie = lie;',
    fragmentHead: 'varying vec3 vLie;',
    relief: 0.07,
    colour: `
      vec3 up = normalize(vUpward);
      float wave = vAt.y * 0.8 + sin(vAt.x * 0.07) * 1.1 + cos(vAt.z * 0.08) * 1.1;
      vec4 g = brush(${layerOf('grass')}, vAt, vec3(0.0, 1.0, 0.0));
      vec4 big = brush(${layerOf('grass')}, vAt.zyx * 0.13, vec3(0.0, 1.0, 0.0));
      float fuzz = g.a - 0.5;
      float band = smoothstep(-0.12, 0.12, sin(wave * 0.62) + fuzz * 0.35);
      // Broad drifts of colour, so no two fields look alike.
      float drift = sin(vAt.x * 0.021 + 1.7 * sin(vAt.z * 0.013)) + cos(vAt.z * 0.026 + 1.3 * sin(vAt.x * 0.011));
      vec3 meadow = mix(${col('#6CCB79')}, ${col('#8FDA72')}, smoothstep(0.1, 0.5, drift + fuzz * 0.6));
      meadow = mix(meadow, ${col('#57BE7E')}, smoothstep(0.5, 0.9, -drift + fuzz * 0.6));
      vec3 striped = mix(${col('#56BC6E')}, ${col('#A6E07A')}, band);
      vec3 grassy = mix(meadow, striped, smoothstep(0.45, 0.6, vLie.x + fuzz * 0.2)) * g.rgb * mix(vec3(1.0), big.rgb, 0.5);
      vec4 r = brush(${layerOf('rock')}, vAt, up);
      vec3 rocky = mix(${col('#B98463')}, ${col('#D9A47C')}, smoothstep(-0.2, 0.2, sin(vAt.y * 0.5 + sin(vAt.x * 0.06) * 1.4))) * r.rgb;
      vec4 d = brush(${layerOf('sand')}, vAt, vec3(0.0, 1.0, 0.0));
      float path = min(vLie.y, vLie.z * 2.5 - 1.5) + fuzz * 1.6;
      vec3 sandy = mix(${col('#F6C878')}, ${col('#E5AE62')}, smoothstep(-1.4, -0.7, path)) * d.rgb;
      grassy = mix(sandy, grassy, smoothstep(-0.25, 0.25, path));
      float steep = smoothstep(0.7, 0.62, up.y + fuzz * 0.12);
      diffuseColor.rgb = mix(grassy, rocky, steep);
      // Peaks are iced like buns, with the icing running down in drips.
      float ang = atan(sin(vAt.x * 0.045), cos(vAt.z * 0.045));
      float icing = smoothstep(-0.6, 0.6, vAt.y - 92.0 - sin(vAt.x * 0.16) * 5.0 - sin(vAt.z * 0.19 + ang) * 5.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(${col('#FFC9D6')}, ${col('#FFF8E7')}, smoothstep(0.0, 14.0, vAt.y - 94.0)) * mix(vec3(1.0), d.rgb, 0.4), icing);
      relief = mix(g.a / uScale[${layerOf('grass')}], r.a / uScale[${layerOf('rock')}] * 1.6, steep) * (1.0 - icing);`,
  });
}

/** Cartoon water with drifting rings of foam. */
export function waterMaterial(flow: number) {
  const haze = new THREE.Color(HAZE.colour);
  return new THREE.ShaderMaterial({
    uniforms: { uTime: uniforms.uTime },
    side: THREE.DoubleSide,
    vertexShader: 'varying vec2 q; varying float far; void main(){ q = uv; vec4 v = modelViewMatrix * vec4(position, 1.0); far = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: `varying vec2 q; varying float far; uniform float uTime;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float cell(vec2 p){ vec2 i = floor(p), f = fract(p); float d = 1.0; for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 o = vec2(x,y); float r = h(i+o); vec2 c = o + 0.5 + 0.4*sin(uTime*1.3 + 6.28*vec2(r, h(i+o+7.0))) - f; d = min(d, dot(c,c)); } return sqrt(d); }
      void main(){ float a = cell(q + vec2(0.0, -uTime * ${flow.toFixed(2)})), b = cell(q * 0.31 + vec2(3.0, -uTime * ${(flow * 0.5).toFixed(2)}));
        vec3 col = mix(vec3(0.05,0.44,0.60), vec3(0.14,0.68,0.74), smoothstep(0.2, 0.7, b));
        float soft = clamp(fwidth(q.x) + fwidth(q.y), 0.02, 1.0);
        float foam = smoothstep(0.66 - soft * 0.4, 0.68 + soft, a) * 0.8 * (1.0 - smoothstep(0.25, 0.9, soft));
        col = mix(col, vec3(0.93,0.98,0.95), foam);
        col = mix(col, vec3(${haze.r.toFixed(3)},${haze.g.toFixed(3)},${haze.b.toFixed(3)}), smoothstep(${HAZE.near.toFixed(1)}, ${HAZE.far.toFixed(1)}, far));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Toon material for props that sway, squash and lean out of the way as you
 * pass. With a range, copies only show between those distances from the camera,
 * and shrink away softly at the far end if asked to.
 */
export function wobbly(sway: number, bounce: number, range: [number, number] = [0, 1e6], soft = false) {
  return painted(new THREE.MeshToonMaterial({ gradientMap: ramp, vertexColors: true }), `wobbly${sway}-${bounce}-${range}-${soft}`, {
    vertex: `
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
      #endif`,
  });
}

/** Ink outline: the same shape, pushed out along its normals and seen from inside. */
export function outlineMaterial(width: number) {
  const m = new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${width.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => `outline${width}`;
  return m;
}

type V3 = [number, number, number];
interface Place { p?: V3; r?: V3; s?: V3 | number }

/** Builds one vertex-coloured mesh out of many simple shapes. */
export class Sculpt {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private lay: number[] = [];
  private layer = 0;

  /** Everything added after this is painted with the given surface. */
  use(surface: Surface) {
    this.layer = layerOf(surface);
    return this;
  }

  add(geo: THREE.BufferGeometry, color: string | ((x: number, y: number, z: number) => string), at: Place = {}) {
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
    const c = new THREE.Color();
    if (typeof color === 'string') c.set(color);
    for (let i = 0; i < P.count; i++) {
      this.pos.push(P.getX(i), P.getY(i), P.getZ(i));
      this.nor.push(N.getX(i), N.getY(i), N.getZ(i));
      if (typeof color !== 'string') c.set(color(local.getX(i), local.getY(i), local.getZ(i)));
      this.col.push(c.r, c.g, c.b);
      this.lay.push(this.layer);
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

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('layer', new THREE.Float32BufferAttribute(this.lay, 1));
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
