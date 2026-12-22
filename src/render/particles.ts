import * as THREE from 'three';

const MAX = 900;

/** One pool of flat round or star-shaped puffs, drawn in a single call. */
export class Particles {
  readonly points: THREE.Points;
  private life = new Float32Array(MAX);
  private span = new Float32Array(MAX).fill(1);
  private vel = new Float32Array(MAX * 3);
  private grav = new Float32Array(MAX);
  private size0 = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private look = new Float32Array(MAX * 3);
  private next = 0;
  private tmp = new THREE.Color();
  readonly material: THREE.ShaderMaterial;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('look', new THREE.BufferAttribute(this.look, 3));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 500 } },
      vertexShader: `attribute vec3 tint; attribute vec3 look; varying vec3 vTint; varying vec3 vLook; uniform float uScale;
        void main(){ vTint = tint; vLook = look; vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv; // Puffs shrink away right in front of the lens.
        gl_PointSize = min(look.x * uScale / max(0.5, -mv.z), 160.0) * smoothstep(2.6, 5.5, -mv.z); }`,
      fragmentShader: `varying vec3 vTint; varying vec3 vLook;
        void main(){ if (vLook.y <= 0.0) discard; vec2 p = gl_PointCoord - 0.5; float r = length(p);
        float a = atan(p.y, p.x) + vLook.y * 3.0;
        float edge = vLook.z > 0.5 ? 0.27 + 0.2 * cos(a * 5.0) : 0.48;
        if (r > edge) discard;
        gl_FragColor = vec4(mix(vTint, vec3(1.0, 0.97, 0.88), (1.0 - smoothstep(0.0, edge, r)) * 0.55), min(1.0, vLook.y * 2.5));
        #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: string, size: number, life: number, o: { gravity?: number; grow?: number; star?: boolean } = {}) {
    const i = this.next;
    this.next = (i + 1) % MAX;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.tmp.set(color);
    this.col.set([this.tmp.r, this.tmp.g, this.tmp.b], i * 3);
    this.life[i] = this.span[i] = life;
    this.size0[i] = size;
    this.grav[i] = o.gravity ?? 0;
    this.grow[i] = o.grow ?? 0;
    this.look[i * 3 + 2] = o.star ? 1 : 0;
  }

  burst(x: number, y: number, z: number, n: number, colors: readonly string[], speed: number, size: number, life: number, o: { gravity?: number; star?: boolean; up?: number } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, u = Math.random();
      const v = speed * (0.5 + Math.random() * 0.5);
      this.emit(x, y, z, Math.cos(a) * v * (1 - u * 0.5), v * u + (o.up ?? 0), Math.sin(a) * v * (1 - u * 0.5), colors[i % colors.length], size * (0.7 + Math.random() * 0.6), life * (0.7 + Math.random() * 0.6), o);
    }
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) { this.look[i * 3 + 1] = 0; this.look[i * 3] = 0; continue; }
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.span[i]);
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt;
      this.look[i * 3] = this.size0[i] * (this.grow[i] > 0 ? 1 + this.grow[i] * (1 - t) : 0.35 + 0.65 * t);
      this.look[i * 3 + 1] = t;
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.tint.needsUpdate = a.look.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
  }
}
