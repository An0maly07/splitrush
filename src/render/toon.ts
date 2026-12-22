import * as THREE from 'three';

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
};

const ramp = new THREE.DataTexture(new Uint8Array([150, 205, 255, 255]), 4, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
ramp.needsUpdate = true;

export function toon(opts: THREE.MeshToonMaterialParameters = {}) {
  return new THREE.MeshToonMaterial({ gradientMap: ramp, vertexColors: !opts.map && !opts.color, ...opts });
}

/** Toon material for props that sway, and squash when the player drives past. */
export function wobbly(sway: number, bounce: number) {
  const m = toon();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uPlayer;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 root = instanceMatrix[3].xyz;
          float ph = root.x * 0.37 + root.z * 0.21;
          float near = 1.0 - smoothstep(4.0, 16.0, distance(root, uPlayer));
          float sq = sin(uTime * 11.0 + ph) * near * ${bounce.toFixed(3)} + sin(uTime * 2.4 + ph) * ${(bounce * 0.12).toFixed(4)};
          transformed.y *= 1.0 + sq;
          transformed.xz *= 1.0 - sq * 0.6;
          transformed.x += sin(uTime * 1.5 + ph) * position.y * position.y * ${sway.toFixed(4)};
        #endif`);
  };
  m.customProgramCacheKey = () => `wobbly${sway}-${bounce}`;
  return m;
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
