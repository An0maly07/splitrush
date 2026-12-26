import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BLAST, JELLY } from '../sim/items';
import { TUNE, type GameEvent, type Kart } from '../sim/kart';
import { angDiff, clamp, damp, lerp } from '../sim/math';
import { gust, makeThings } from '../sim/fun';
import type { Race } from '../sim/race';
import type { Track } from '../sim/track';
import { Particles } from './particles';
import { buildRacer, type RacerModel, type RacerStyle } from './racers';
import { look } from './looks';
import { sunWay } from './sky';
import { C, HAZE, SHELLS, Sculpt, canvasTexture, solid, varnished, uniforms } from './surfaces';
import { Funfair } from './funfair';
import { themeOf } from './themes';
import { buildWorld, type World } from './world';

const SPARK = [C.cream, C.teal, C.tangerine, C.lilac];
const CONFETTI = [C.coral, C.lemon, C.teal, C.lilac, C.green, C.tangerine];


interface Seat {
  style: RacerStyle;
  m: RacerModel;
  shadow: THREE.Mesh;
  bubble: THREE.Mesh;
  casts: boolean;
  squash: number;
  squashV: number;
  roll: number;
  hop: number;
  hatT: number;
  throwT: number;
  cheer: number;
  yaw: number;
  /** Two-wheel lean at the start of a drift. */
  bank: number;
  /** Springy body height and wheel droop, each with its own speed. */
  heave: number;
  heaveV: number;
  droop: number;
  droopV: number;
  long: number;
  longV: number;
  balloon: THREE.Group;
  balloonT: number;
  /** Lean of the ground from side to side. */
  camber: number;
}

/** Moves a value towards a goal like a weight on a spring, overshooting a little. */
function spring(x: number, v: number, goal: number, stiff: number, drag: number, dt: number): [number, number] {
  v += ((goal - x) * stiff - v * drag) * dt;
  return [x + v * dt, v];
}

function buildBalloon(color: string) {
  const s = new Sculpt().use('knit');
  s.ball(color, 1.9, [0, 6.6, 0], [1, 1.12, 1], 24);
  for (let i = 0; i < 6; i++) s.ring(C.cream, 1.92, 0.07, [0, 6.6, 0], [0, (i * Math.PI) / 6, 0], [1, 1.12, 1], 36);
  s.use('paint').lathe(C.lemon, [[0.02, 0], [0.3, 0], [0.18, 0.3], [0.02, 0.32]], { p: [0, 4.2, 0] }, 12);
  for (const [x, z] of [[0.7, 0.9], [-0.7, 0.9], [0.7, -0.9], [-0.7, -0.9]]) s.tube(C.ink, [[x, 1, z], [x * 0.35, 2.8, z * 0.35], [0, 4.25, 0]], 0.035, 8, 5);
  const g = new THREE.Group();
  const m = new THREE.Mesh(s.build(), solid());
  m.castShadow = true;
  g.add(m);
  g.visible = false;
  return g;
}

export type Quality = 'high' | 'low';
export type Shot = 'race' | 'back' | 'garage' | 'finish' | 'intro';

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(68, 1, 0.6, 5600);
  private readonly world: World;
  private readonly fair: Funfair | null;
  private readonly sun = new THREE.DirectionalLight(look.sun, look.sunPower);
  private seats: Seat[] = [];
  private readonly models = new Map<string, RacerModel>();
  private readonly fx = new Particles();
  private readonly boxes: THREE.InstancedMesh;
  private readonly jellies: THREE.InstancedMesh;
  private readonly swirls: THREE.InstancedMesh[] = [];
  private readonly blastRings: THREE.Mesh[] = [];
  private readonly dummy = new THREE.Object3D();
  private time = 0;
  private shake = 0;
  private kick = 0;
  private camYaw = 0;
  private camReady = false;
  private reach = 0;
  private camPos = new THREE.Vector3();
  private sky!: THREE.Object3D;
  private slowFrames = 0;
  /** Share of full sharpness being drawn, and the smoothed frame time. */
  private sharp = 1;
  private frameTime = 1 / 60;
  quality: Quality = 'high';
  reducedMotion = false;

  constructor(canvas: HTMLCanvasElement, readonly track: Track) {
    uniforms.uSun.value.copy(sunWay());
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.Fog(look.haze, HAZE.near, HAZE.far);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -48;
    sc.right = sc.top = 48;
    sc.near = 10;
    sc.far = 190;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    const theme = themeOf(track.def.id);
    this.fair = theme && new Funfair(this.scene, theme, makeThings(track));
    this.world = buildWorld(track, theme);
    this.sky = this.world.group.getObjectByName('sky')!;
    // Everything mirrors the sky and is lit by it.
    const dome = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(this.renderer);
    dome.add(this.sky.clone());
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.scene.environment = pmrem.fromScene(dome, 0, 1, 5000).texture;
    this.scene.environmentIntensity = look.fill;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.scene.add(this.world.group, this.fx.points);

    const q = canvasTexture(256, 256, (c) => {
      const g = c.createLinearGradient(0, 0, 256, 256);
      ['#1E8FD6', '#6B4FD0', '#D0409A', '#F08A2C'].forEach((k, i) => g.addColorStop(i / 3, k));
      c.fillStyle = g; c.fillRect(0, 0, 256, 256);
      c.strokeStyle = '#C9CDD4'; c.lineWidth = 20; c.strokeRect(10, 10, 236, 236);
      c.strokeStyle = '#5A5E68'; c.lineWidth = 3; c.strokeRect(21, 21, 214, 214);
      c.fillStyle = '#4A4E58';
      for (const x of [11, 245]) for (const y of [11, 245]) { c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill(); }
      c.fillStyle = '#FFFFFF'; c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 12; c.shadowOffsetY = 4; c.font = '210px "Lilita One", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('?', 128, 140);
    });
    this.boxes = new THREE.InstancedMesh(new RoundedBoxGeometry(2, 2, 2, 4, 0.22), varnished({ map: q, vertexColors: false, emissive: '#FFFFFF', emissiveMap: q, emissiveIntensity: 0.4 }), 96);
    const goo = new Sculpt().use('glass').ball('#F49AC1', 1.5, [0, 0.1, 0], [1, 0.42, 1], 20).ball('#FBC3DA', 0.5, [0.4, 0.55, 0.3], [1, 0.4, 1], 10).ball('#F49AC1', 0.6, [-0.7, 0.3, -0.5], [1, 0.8, 1], 10)
      .ring(C.coral, 1.65, 0.24, [0, 0.12, 0], [Math.PI / 2, 0, 0], 1, 26).build();
    this.jellies = new THREE.InstancedMesh(goo, solid(), 24);
    for (const [i, c] of [C.teal, C.cream, C.teal, C.cream, C.coral].entries()) {
      const r = 0.45 + i * 0.36;
      const g = new Sculpt().use('metal').ring(c, r, 0.2 + i * 0.03, [0.12 * (i % 2 ? 1 : -1), 0.3 + i * 0.72, 0], [Math.PI / 2 + 0.12, 0, 0], 1, 18).build();
      this.swirls.push(new THREE.InstancedMesh(g, solid(), 8));
    }
    for (const m of [this.boxes, this.jellies, ...this.swirls]) {
      m.frustumCulled = false;
      m.castShadow = true;
      m.count = 0;
      this.scene.add(m);
    }
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 8, 40), new THREE.MeshBasicMaterial({ color: C.lemon, transparent: true, opacity: 0.85 }));
      m.rotation.x = Math.PI / 2;
      m.visible = false;
      this.blastRings.push(m);
      this.scene.add(m);
    }
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.renderer.shadowMap.enabled = q === 'high';
    this.sun.castShadow = q === 'high';
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && 'needsUpdate' in m) m.needsUpdate = true;
    });
    this.resize();
  }

  resize() {
    const el = this.renderer.domElement;
    const w = el.clientWidth || innerWidth, h = el.clientHeight || innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.quality === 'low' ? 1 : matchMedia('(pointer: coarse)').matches ? 1.5 : 2) * this.sharp);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.fx.material.uniforms.uScale.value = h * this.renderer.getPixelRatio() * 0.75;
  }

  /** Models take a while to make, so each is made once and kept. */
  private model(style: RacerStyle) {
    let m = this.models.get(style.id);
    if (!m) this.models.set(style.id, m = buildRacer(style));
    return m;
  }

  /** Makes one more model for later, if any is missing. */
  prepare(styles: RacerStyle[]) {
    const next = styles.find((s) => !this.models.has(s.id));
    if (next) this.model(next);
    return !!next;
  }

  setRacers(styles: RacerStyle[]) {
    for (const s of this.seats) this.scene.remove(s.m.root, s.shadow, s.bubble, s.balloon);
    this.seats = styles.map((style) => {
      const m = this.model(style);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.35, 24), new THREE.MeshBasicMaterial({ color: '#0B0D14', transparent: true, opacity: 0.3, depthWrite: false }));
      shadow.rotation.order = 'YXZ';
      const bubble = new THREE.Mesh(
        new THREE.SphereGeometry(2.05, 24, 16),
        new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, uniforms: { t: uniforms.uTime },
          vertexShader: 'uniform float t; varying float r; varying float y; void main(){ vec3 p = position * (1.0 + 0.03 * sin(t*7.0 + position.y*3.0)); vec4 mv = modelViewMatrix*vec4(p,1.0); vec3 n = normalize(normalMatrix*normal); r = 1.0 - abs(dot(n, normalize(-mv.xyz))); y = position.y; gl_Position = projectionMatrix*mv; }',
          fragmentShader: 'varying float r; varying float y; void main(){ vec3 c = mix(vec3(0.45,0.92,0.88), vec3(0.85,0.75,1.0), 0.5+0.5*sin(y*2.0)); gl_FragColor = vec4(c, 0.12 + step(0.62, r)*0.55); }',
        }),
      );
      bubble.visible = false;
      const balloon = buildBalloon(style.accent);
      this.scene.add(m.root, shadow, bubble, balloon);
      return { style, m, shadow, bubble, casts: false, squash: 0, squashV: 0, roll: 0, hop: 0, hatT: 0, throwT: 0, cheer: 0, yaw: 0, bank: 0, heave: 0, heaveV: 0, droop: 0, droopV: 0, long: 0, longV: 0, balloon, balloonT: 0, camber: 0 };
    });
    this.fx.clear();
    this.camReady = false;
  }

  cut() {
    this.camReady = false;
  }

  cheer(id: number, seconds: number) {
    this.seats[id].cheer = seconds;
  }

  /** Turn what happened in the race into flashes, puffs and camera kicks. */
  handle(e: GameEvent, race: Race, me: number) {
    if (!('kart' in e)) return;
    const k = race.karts[e.kart], s = this.seats[e.kart];
    const mine = e.kart === me;
    const back = { x: k.x - Math.sin(k.yaw) * 1.6, z: k.z - Math.cos(k.yaw) * 1.6 };
    switch (e.type) {
      case 'hop': s.squashV += 3.4; break;
      case 'boing':
        s.squashV += 9;
        this.world.boing(k.x, k.z);
        this.fx.burst(k.x, k.y + 0.4, k.z, 16, [C.lemon, C.coral, C.cream], 9, 1, 0.6, { star: true, gravity: 10 });
        if (mine) { this.kick = 0.4; this.shake = Math.max(this.shake, 0.2); }
        break;
      case 'smash':
        this.fx.burst(k.x, k.y + 1.6, k.z, 34, CONFETTI, 13, 1.2, 0.9, { star: true, gravity: 12 });
        if (mine) { this.kick = 0.6; this.shake = Math.max(this.shake, 0.3); }
        break;
      case 'launch':
        s.squashV += 7;
        this.fx.burst(back.x, k.y + 0.4, back.z, 30, [C.cream, C.green, C.lemon], 11, 1.1, 0.7, { star: true });
        if (mine) { this.kick = 1; this.shake = 0.35; }
        break;
      case 'splash': this.fx.burst(k.x, k.y + 0.4, k.z, 24, ['#E9FBFF', '#9BE3EA', C.teal], 9, 1.1, 0.7, { gravity: 13, up: 4 }); s.squashV -= 4; break;
      case 'guard': s.squashV -= 2; break;
      case 'rescue': this.fx.burst(k.x, k.y + 1, k.z, 26, [C.lilac, C.cream, C.teal], 7, 1, 0.7); if (mine) this.camReady = false; break;
      case 'land':
        s.squashV -= clamp((e.power ?? 5) * 0.6, 3, 10);
        s.heaveV -= clamp((e.power ?? 5) * 0.25, 1, 4);
        this.fx.burst(k.x, k.y + 0.2, k.z, 10, [C.cream, '#E8DDF8'], 5, 0.9, 0.5);
        if (mine) this.shake = Math.max(this.shake, 0.25);
        break;
      case 'trick':
        s.hop = 1;
        this.fx.burst(k.x, k.y + 1, k.z, 12, [C.lemon, C.cream], 6, 0.8, 0.6, { star: true });
        break;
      case 'driftTier':
        this.fx.burst(back.x, k.y + 0.4, back.z, 12, [SPARK[e.tier]], 7, 0.7, 0.4, { star: true, gravity: 12 });
        break;
      case 'driftBoost':
        s.squashV -= 3;
        this.fx.burst(back.x, k.y + 0.5, back.z, 16, [SPARK[e.tier], C.cream], 9, 1, 0.45);
        if (mine) { this.kick = 0.5 + e.tier * 0.28; this.shake = 0.1 * e.tier; }
        break;
      case 'pad': case 'slip': case 'startBoost':
        s.squashV -= 2.6;
        this.fx.burst(back.x, k.y + 0.5, back.z, 14, [C.green, C.cream], 8, 1, 0.45);
        if (mine) { this.kick = 0.9; this.shake = Math.max(this.shake, 0.18); }
        break;
      case 'wall':
        s.squashV += 4;
        this.fx.burst(k.x, k.y + 0.8, k.z, 10, [C.greenLight, C.cream], 6, 0.8, 0.5, { gravity: 9 });
        if (mine) this.shake = Math.max(this.shake, 0.3);
        break;
      case 'bump':
        s.squashV += 3;
        this.fx.burst((k.x + race.karts[e.other].x) / 2, k.y + 0.9, (k.z + race.karts[e.other].z) / 2, 6, [C.lemon, C.cream], 5, 0.8, 0.35, { star: true });
        if (mine || e.other === me) this.shake = Math.max(this.shake, 0.16);
        break;
      case 'hit':
        s.squashV -= 6;
        s.hatT = 1.1;
        this.fx.burst(k.x, k.y + 1.4, k.z, 22, e.item === 'jelly' ? ['#F49AC1', C.coral] : [C.lemon, C.coral, C.cream], 8, 1.2, 0.8, { star: e.item !== 'jelly', gravity: 10 });
        if (mine) { this.shake = 0.7; this.kick = -0.5; }
        break;
      case 'blocked': this.fx.burst(k.x, k.y + 1.2, k.z, 26, [C.teal, C.cream, C.lilac], 9, 0.7, 0.5); break;
      case 'box': this.fx.burst(k.x, k.y + 1.4, k.z, 14, [C.lemon, C.cream, C.tangerine], 8, 0.8, 0.6, { star: true, gravity: 12 }); break;
      case 'useItem':
        s.throwT = 0.4;
        if (e.item === 'spring') this.fx.burst(k.x, k.y + 0.3, k.z, 18, [C.lemon, C.cream], 8, 1, 0.5);
        if (mine && (e.item === 'spring' || e.item === 'kazoo')) { this.kick = 0.8; this.shake = 0.25; }
        break;
      case 'respawn': this.fx.burst(k.x, k.y + 1, k.z, 20, [C.lilac, C.cream], 6, 1, 0.6); break;
      case 'finish':
        s.cheer = 99;
        this.fx.burst(k.x, k.y + 3, k.z, mine ? 120 : 24, CONFETTI, 14, 0.7, 2.2, { gravity: 9, up: 5 });
        break;
      default: break;
    }
  }

  /** Draw one frame. `alpha` blends between the last two physics steps. */
  draw(race: Race, alpha: number, dt: number, me: number, shot: Shot) {
    this.time += dt;
    uniforms.uTime.value = this.time;
    race.karts.forEach((k, i) => this.poseKart(this.seats[i], k, race, alpha, dt));
    this.poseItems(race, alpha);
    this.fair?.pose(race, alpha, this.time);
    this.wind(race, me, dt);
    const kart = race.karts[me];
    const root = this.seats[me].m.root.position;
    uniforms.uPlayer.value.copy(root);
    this.aim(kart, root, dt, shot, race);
    this.sun.target.position.copy(root);
    // Snap the light to whole texels, so shadow edges don't crawl.
    const snap = 96 / 2048 * 8;
    this.sun.target.position.set(Math.round(root.x / snap) * snap, root.y, Math.round(root.z / snap) * snap);
    this.sun.position.copy(this.sun.target.position).addScaledVector(uniforms.uSun.value, 100);
    this.world.update(this.time, dt, this.camera.position, this.quality === 'high' ? 1 : 0.6);
    this.fx.update(dt);
    this.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  /** Streaks across the road where it is gusting. */
  private wind(race: Race, me: number, dt: number) {
    const k = race.karts[me], blow = gust(race.track, k.spot.s, race.time);
    if (Math.abs(blow) < 2 || dt <= 0) return;
    const p = race.track.main.at(k.spot.s), far = 6 + Math.random() * 34, l = -Math.sign(blow) * (6 + Math.random() * 12);
    this.fx.emit(k.x + Math.sin(k.dir) * far + p.rx * l, k.y + 0.6 + Math.random() * 5, k.z + Math.cos(k.dir) * far + p.rz * l, p.rx * blow * 4, 0, p.rz * blow * 4, C.cream, 0.5, 0.6, { gravity: 0, grow: 0.2 });
  }

  /** Smoothed frames per second. */
  get fps() {
    return Math.round(1 / this.frameTime);
  }

  /**
   * Keeps the game smooth on slower machines. It draws a little less sharply
   * first, and asks for low quality only when that is not enough.
   */
  watchSpeed(dt: number) {
    this.frameTime = lerp(this.frameTime, clamp(dt, 0.001, 0.2), 0.05);
    if (this.quality === 'low') return false;
    this.slowFrames = dt > 1 / 48 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 0.7);
    if (this.slowFrames < 40) return false;
    this.slowFrames = 0;
    if (this.sharp < 0.62) {
      this.sharp = 1;
      return true;
    }
    this.sharp *= 0.84;
    this.resize();
    return false;
  }

  private poseKart(s: Seat, k: Kart, race: Race, alpha: number, dt: number) {
    const { root, body, driver, heads, arms, hat, neck, wheels } = s.m;
    const x = lerp(k.px, k.x, alpha), y = lerp(k.py, k.y, alpha), z = lerp(k.pz, k.z, alpha);
    const heading = k.pyaw + angDiff(k.yaw, k.pyaw) * alpha;
    s.yaw = heading;
    // The inside wheels lift as a drift begins, with the kart balanced on the outer pair.
    s.bank = lerp(s.bank, k.drift * k.swing, damp(14, dt));
    root.position.set(x, y + Math.abs(Math.sin(s.bank * 0.1)) * 0.98, z);
    const spinning = k.spin > 0 ? (1 - Math.pow(1 - k.spin / 1.15, 2)) * Math.PI * 4 : 0;
    s.hop = Math.max(0, s.hop - dt * 1.7);
    const trick = s.hop > 0 ? (1 - s.hop) * Math.PI * 2 : 0;
    // Feel the slope under the kart, so it lies flat on hillsides.
    const under = (a: number, b: number) => this.track.locate(x + a, z + b, k.spot.hint, k.y).y;
    const sin = Math.sin(heading), cos = Math.cos(heading), low = y - k.spot.y < 9 && k.spot.surface !== 'void';
    const nose = low ? Math.atan2(under(sin, cos) - under(-sin, -cos), 2) : 0;
    const side = low ? Math.atan2(under(cos, -sin) - under(-cos, sin), 2) : 0;
    s.camber = lerp(s.camber, k.grounded ? clamp(side, -0.6, 0.6) : 0, damp(14, dt));
    root.rotation.set(0, heading - k.slide + spinning + trick, s.camber - s.bank * 0.1, 'YXZ');
    const v = Math.max(6, Math.abs(k.speed));
    const pitch = clamp(-Math.atan2(k.vy, v) * (k.grounded ? 1 : 0.5), -0.5, 0.5);
    const rate = damp(k.grounded ? 18 : 7, dt);
    root.rotation.x = s.m.root.userData.pitch = lerp(root.userData.pitch ?? 0, pitch, rate);

    // Springy body: long and thin while flying, flat and wide on impact, with overshoot.
    const flying = k.grounded ? 0 : clamp(k.vy * 0.022, -0.12, 0.26);
    [s.squash, s.squashV] = spring(s.squash, s.squashV, flying, 170, 8.5, dt);
    s.squash = clamp(s.squash, -0.42, 0.45);
    [s.long, s.longV] = spring(s.long, s.longV, k.boost > 0 ? 0.24 : k.speed < 0 ? 0 : 0, 120, 9, dt);
    [s.heave, s.heaveV] = spring(s.heave, s.heaveV, k.grounded ? 0 : 0.12, 210, 10, dt);
    s.heave = clamp(s.heave, -0.24, 0.4);
    [s.droop, s.droopV] = spring(s.droop, s.droopV, k.grounded ? 0 : 1, 150, 9, dt);
    s.droop = clamp(s.droop, -0.35, 1.5);
    const idle = Math.abs(k.speed) < 1 ? Math.sin(this.time * 19 + k.id) * 0.014 : Math.sin(this.time * 34 + k.id) * 0.006;
    const q = s.squash + idle;
    const thin = 1 / Math.sqrt(Math.max(0.5, 1 + q));
    body.scale.set(thin * (1 - s.long * 0.35), 1 + q, thin * (1 + s.long));
    s.roll = lerp(s.roll, k.steer * 0.13 + k.drift * 0.07, damp(9, dt));
    // The back end drops and the nose lifts under a boost, like a startled cat.
    body.rotation.set(-s.long * 0.5, 0, -s.roll);
    body.position.y = s.heave;

    for (const w of wheels) {
      const side = Math.sign(w.pivot.position.x);
      w.pivot.rotation.y = w.front ? -k.steer * 0.46 + k.slide * 0.7 : 0;
      // Wheels dangle and splay out in the air, then tuck back on landing.
      w.pivot.rotation.z = side * s.droop * 0.42 + (k.grounded ? side * Math.max(0, -s.squash) * 0.9 : 0);
      w.pivot.position.y = 0.44 - s.droop * 0.26 + Math.sin(this.time * 23 + (w.front ? 0 : 2) + side) * 0.012 * Math.min(1, v / 20);
      w.spin.rotation.x += (k.speed / 0.47) * dt;
      const wob = 1 + Math.sin(this.time * 30) * 0.04 * Math.min(1, v / 25);
      const size = w.front ? 0.92 : 1.05;
      const oval = 1 + clamp(-s.squash * 0.5, -0.1, 0.2);
      w.pivot.scale.set(size * wob * (1 + Math.abs(k.steer) * 0.12), size / oval, size * oval * (1 + s.long * 0.5));
    }

    // The driver.
    s.cheer = Math.max(0, s.cheer - dt);
    s.throwT = Math.max(0, s.throwT - dt);
    const happy = s.cheer > 0;
    const jig = happy ? Math.abs(Math.sin(this.time * 9)) : 0;
    driver.position.y = 0.62 + jig * 0.4 + s.heave * 0.8 + Math.max(0, s.squash) * 0.35;
    driver.scale.set(1 - s.squash * 0.2, 1 + s.squash * 0.45, 1 - s.squash * 0.2);
    driver.rotation.set(k.boost > 0 ? 0.16 : 0, happy ? Math.sin(this.time * 4.5) * 0.5 : 0, k.steer * 0.1 + k.drift * 0.14 + s.bank * 0.16);
    heads.forEach((h, i) => {
      const sulk = race.time > 0 && k.finished && k.place > 4 && !happy;
      h.rotation.set(
        (k.boost > 0 ? -0.18 : 0) + Math.sin(this.time * 6 + i * 2 + k.id) * 0.035 + (sulk ? 0.4 : 0) + (k.sticky > 0 ? Math.sin(this.time * 30) * 0.08 : 0),
        k.look ? 2.4 : -k.steer * 0.35 - k.drift * 0.25 + (heads.length > 1 && k.drift ? Math.sin(this.time * 16) * 0.35 * (i ? 1 : -1) : 0),
        Math.sin(this.time * 4.3 + i + k.id) * 0.05 + (k.spin > 0 ? Math.sin(this.time * 25) * 0.25 : 0) + s.roll * 0.5,
      );
    });
    arms.forEach((a, i) => {
      const up = happy ? -1.9 - Math.sin(this.time * 14 + i) * 0.4 : i === 0 && s.throwT > 0 ? -2.2 * (s.throwT / 0.4) : k.spin > 0 ? -1.6 : (k.glide || k.trick) && !k.grounded ? -2 + Math.sin(this.time * 18 + i) * 0.25 : 0;
      a.rotation.set(up, 0, (i ? -1 : 1) * k.steer * -0.18);
    });
    if (neck) {
      const reach = k.boost > 0 ? 0.75 : 0;
      neck.rotation.x = lerp(neck.rotation.x, reach, damp(9, dt));
      neck.scale.y = lerp(neck.scale.y, k.boost > 0 ? 1.35 : 1, damp(9, dt));
    }
    if (hat) {
      s.hatT = Math.max(0, s.hatT - dt);
      const f = s.hatT > 0 ? s.hatT / 1.1 : 0;
      hat.position.y = 0.56 + Math.sin(f * Math.PI) * 2.2;
      hat.rotation.z = 0.16 + f * Math.PI * 4;
    }

    const ground = k.spot.y;
    s.shadow.position.set(x, ground + 0.09, z);
    s.shadow.rotation.set(-Math.PI / 2 - clamp(nose, -0.7, 0.7), heading, 0);
    s.shadow.visible = k.spot.surface !== 'void';
    const h = Math.max(0, y - ground);
    // A balloon pops up over the canyon and carries the kart across.
    s.balloonT = clamp(s.balloonT + (k.glide ? dt * 3.2 : -dt * 4), 0, 1);
    const puff = s.balloonT;
    s.balloon.visible = puff > 0;
    if (puff > 0) {
      const over = 1 + 1.7 * (puff - 1) ** 3 + 0.7 * (puff - 1) ** 2;
      s.balloon.position.set(x, y, z);
      s.balloon.rotation.set(Math.sin(this.time * 2.6) * 0.07 - 0.12, heading, Math.sin(this.time * 2.1) * 0.1);
      s.balloon.scale.set(over, k.glide ? over : over * 1.2, over);
    }
    s.shadow.scale.setScalar(clamp(1.1 - h * 0.08, 0.5, 1.1));
    s.bubble.visible = k.shield > 0 && (k.shield > 1.5 || Math.sin(this.time * 22) > 0);
    s.bubble.position.set(x, y + 1.15, z);

    // Fur gets thinner further away. Skip karts that would fill the lens.
    const lens = this.camera.position.distanceTo(root.position);
    const coats = this.quality === 'low' ? 1 : lens < 13 ? SHELLS : lens < 26 ? Math.ceil(SHELLS * 0.5) : lens < 60 ? 3 : 1;
    for (const f of s.m.furs) f.count = coats;
    if (s.casts !== lens < 32) { s.casts = lens < 32; root.traverse((o) => { o.castShadow = s.casts; }); }
    root.visible = lens > 2.6 && !this.blocks(root.position, lens);

    this.trails(k, x, y, z, heading - k.slide, dt);
  }

  /** Is this kart between the lens and the player's kart? */
  private blocks(p: THREE.Vector3, lens: number) {
    const c = this.camera.position, mine = uniforms.uPlayer.value;
    const far = c.distanceTo(mine);
    if (lens > far * 0.8) return false;
    const dot = ((p.x - c.x) * (mine.x - c.x) + (p.z - c.z) * (mine.z - c.z)) / (far * Math.max(0.1, lens));
    return dot > 0 && lens * Math.sqrt(Math.max(0, 1 - dot * dot)) < 1.7;
  }

  private trails(k: Kart, x: number, y: number, z: number, yaw: number, dt: number) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const often = (perSec: number) => Math.random() < perSec * dt;
    const at = (side: number, behind: number) => [x - fx * behind - fz * side, z - fz * behind + fx * side] as const;
    // Glows ride along with the kart, sparks and smoke are left behind.
    const vx = Math.sin(k.dir) * k.speed, vz = Math.cos(k.dir) * k.speed;
    const r = (n: number) => (Math.random() - 0.5) * n;
    if (k.drift !== 0 && k.grounded) {
      for (const side of [-1, 1]) {
        const [a, b] = at(side, 1.15);
        if (k.tier && often(50)) this.fx.emit(a, y + 0.3, b, vx, 0, vz, Math.random() < 0.4 ? C.cream : SPARK[k.tier], 0.75 + k.tier * 0.18 + Math.random() * 0.4, 0.1);
        if (k.tier && often(40 + k.tier * 14)) this.fx.emit(a, y + 0.25, b, vx * 0.72 + r(7), 2 + Math.random() * 5, vz * 0.72 + r(7), SPARK[k.tier], 0.5 + k.tier * 0.12, 0.32, { gravity: 16, star: true });
      }
      if (k.driftAge < 0.5 && often(45)) {
        // A thick plume off the outside back wheel as the kart whips round.
        const [a, b] = at(-k.drift, 1.3);
        this.fx.emit(a, y + 0.35, b, vx * 0.25 + r(3), 1 + Math.random() * 1.5, vz * 0.25 + r(3), Math.random() < 0.5 ? '#F6F2FF' : '#E3DAF5', 0.9, 0.55, { grow: 1.6 });
      } else if (often(9)) {
        const [a, b] = at(-k.drift, 1.3);
        this.fx.emit(a, y + 0.25, b, vx * 0.2, 1, vz * 0.2, '#EDE6FA', 0.6, 0.4, { grow: 1 });
      }
    }
    if (k.boost > 0) {
      for (const side of [-0.35, 0.35]) {
        const [a, b] = at(side, 1.75);
        if (often(55)) this.fx.emit(a, y + 0.75, b, vx * 0.86 + r(2), 0.6 + r(1.5), vz * 0.86 + r(2), [C.tangerine, C.lemon, C.cream][Math.floor(Math.random() * 3)], 0.75 + Math.random() * 0.35, 0.17);
      }
      if (often(30)) { const [a, b] = at(r(1), 2.2); this.fx.emit(a, y + 0.6, b, vx * 0.4, 1, vz * 0.4, C.tangerine, 0.45, 0.35, { star: true }); }
    }
    if (k.grounded && k.spot.surface === 'water' && Math.abs(k.speed) > 5) {
      // Two fans of spray and a foamy wake.
      for (const side of [-1, 1]) if (often(45)) {
        const [a, b] = at(side * 1.1, 0.6);
        this.fx.emit(a, y + 0.3, b, vx * 0.45 - fz * side * 5, 3 + Math.random() * 3.5, vz * 0.45 + fx * side * 5, Math.random() < 0.5 ? '#E9FBFF' : '#9BE3EA', 0.7, 0.55, { gravity: 13, grow: 0.5 });
      }
    } else if (k.grounded && k.spot.surface !== 'road' && k.spot.surface !== 'lane' && Math.abs(k.speed) > 6 && often(26)) {
      const [a, b] = at(Math.random() < 0.5 ? -1 : 1, 1);
      this.fx.emit(a, y + 0.2, b, 0, 2, 0, k.spot.surface === 'trail' ? '#F7D58C' : C.greenLight, 0.6, 0.5, { gravity: 5, grow: 0.6 });
    }
    if (k.sticky > 0 && often(20)) this.fx.emit(x, y + 0.5, z, (Math.random() - 0.5) * 4, 3, (Math.random() - 0.5) * 4, '#F49AC1', 0.5, 0.6, { gravity: 9 });
    if (k.spin > 0 && often(16)) this.fx.emit(x + Math.cos(this.time * 9) * 1.1, y + 2.7, z + Math.sin(this.time * 9) * 1.1, 0, 0.4, 0, C.lemon, 0.7, 0.4, { star: true });
    if (k.slip > 0.35 && often(24)) {
      const [a, b] = at((Math.random() - 0.5) * 3, -1.5);
      this.fx.emit(a, y + 0.6 + Math.random() * 1.4, b, -fx * 12, 0, -fz * 12, C.cream, 0.35, 0.3);
    }
  }

  private poseItems(race: Race, alpha: number) {
    const o = this.dummy;
    let n = 0;
    for (const b of race.boxes) {
      const grow = b.wait > 0 ? clamp(1 - b.wait * 3, 0, 1) : 1;
      if (grow <= 0) continue;
      o.position.set(b.x, b.y + 1.35 + Math.sin(this.time * 3 + b.id) * 0.18, b.z);
      o.rotation.set(0.25, this.time * 1.6 + b.id, 0.15);
      o.scale.setScalar(grow);
      o.updateMatrix();
      this.boxes.setMatrixAt(n++, o.matrix);
    }
    this.boxes.count = n;
    this.boxes.instanceMatrix.needsUpdate = true;

    n = 0;
    for (const j of race.jellies.slice(0, 24)) {
      const pop = Math.min(1, j.age * 5 + (j.fly > 0 ? 0.6 : 0));
      const w = Math.sin(this.time * 7 + j.id) * 0.07;
      // Lobbed goo sails over in a high arc.
      const t = clamp(j.fly / JELLY.fly, 0, 1);
      o.position.set(lerp(j.x, j.from[0], t), lerp(j.y + 0.05, j.from[1], t) + Math.sin(t * Math.PI) * 7, lerp(j.z, j.from[2], t));
      o.rotation.set(t * 9, j.id, 0);
      o.scale.set(pop * (1 + w), pop * (1 - w * 1.5) * (1 + t), pop * (1 + w));
      o.updateMatrix();
      this.jellies.setMatrixAt(n++, o.matrix);
    }
    // Goo held behind a kart as a guard.
    race.karts.forEach((k, i) => {
      if (!k.guard || n >= 24) return;
      const at = this.seats[i].m.root.position, yaw = this.seats[i].yaw - k.slide;
      const w = Math.sin(this.time * 11 + i) * 0.09;
      o.position.set(at.x - Math.sin(yaw) * 2.5, at.y + 0.12, at.z - Math.cos(yaw) * 2.5);
      o.rotation.set(0, yaw, 0);
      o.scale.set(0.46 * (1 + w), 0.6 * (1 - w), 0.46 * (1 + w));
      o.updateMatrix();
      this.jellies.setMatrixAt(n++, o.matrix);
    });
    this.jellies.count = n;
    this.jellies.instanceMatrix.needsUpdate = true;

    const live = race.swirls.slice(0, 8);
    this.swirls.forEach((m, layer) => {
      live.forEach((w, i) => {
        const lag = layer * 0.35;
        o.position.set(lerp(w.px, w.x, alpha) + Math.sin(this.time * 6 - lag) * 0.12 * layer, w.y, lerp(w.pz, w.z, alpha) + Math.cos(this.time * 6 - lag) * 0.12 * layer);
        o.rotation.set(0, this.time * (14 - layer), 0);
        o.scale.setScalar(Math.min(1, w.age * 5) * 1.1);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      });
      m.count = live.length;
      m.instanceMatrix.needsUpdate = true;
    });
    for (const w of live) if (Math.random() < 0.5) this.fx.emit(w.x, w.y + 0.3, w.z, (Math.random() - 0.5) * 6, 2, (Math.random() - 0.5) * 6, C.cream, 0.7, 0.4);

    this.blastRings.forEach((m, i) => {
      const b = race.blasts[i];
      m.visible = !!b;
      if (!b) return;
      const t = clamp(b.age / BLAST.time, 0, 1);
      m.position.set(b.x, b.y + 0.9, b.z);
      m.scale.set(1 + t * BLAST.radius, 1 + t * BLAST.radius, 8 * (1 - t * 0.5));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t * t);
    });
  }

  private aim(k: Kart, p: THREE.Vector3, dt: number, shot: Shot, race: Race) {
    const cam = this.camera;
    const seat = this.seats[k.id];
    this.shake = Math.max(0, this.shake - dt * 1.3);
    this.kick = lerp(this.kick, 0, damp(3, dt));
    let fov = 66;
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    const tall = cam.aspect < 0.8 ? 1.35 : 1;

    if (shot === 'garage') {
      const a = seat.yaw - 0.55 + Math.sin(this.time * 0.35) * 0.12;
      const wide = cam.aspect > 1.25;
      const d = wide ? 6.4 : 11;
      want.set(p.x + Math.sin(a) * d, p.y + 2.1, p.z + Math.cos(a) * d);
      // Slide the kart towards the free side of the screen.
      const side = wide ? 1.75 : 0;
      look.set(p.x - Math.cos(a) * side, p.y + (wide ? 1.25 : -0.9), p.z + Math.sin(a) * side);
      fov = 46;
    } else if (shot === 'finish') {
      const a = seat.yaw + 2.6 + this.time * 0.22;
      want.set(p.x + Math.sin(a) * 6.5, p.y + 2.4, p.z + Math.cos(a) * 6.5);
      // Leave the right side of a wide screen free for the results.
      const side = cam.aspect > 1.25 ? 1.9 : 0;
      look.set(p.x + Math.cos(a) * side, p.y + 1.3, p.z - Math.sin(a) * side);
      fov = 56;
    } else if (shot === 'intro') {
      const t = clamp((race.time + 3.6) / 1.5, 0, 1);
      const e = t * t * (3 - 2 * t);
      const a = seat.yaw + lerp(0.9, Math.PI, e);
      const d = lerp(17, 7.8, e);
      want.set(p.x + Math.sin(a) * d, p.y + lerp(8, 4.1, e), p.z + Math.cos(a) * d);
      look.set(p.x + Math.sin(seat.yaw) * 14 * e, p.y + 1.3, p.z + Math.cos(seat.yaw) * 14 * e);
      fov = lerp(66, 57, e);
      this.camYaw = seat.yaw;
      this.camReady = false;
    } else {
      // The camera follows where the kart is going a beat late, so the kart visibly turns and slides on screen.
      const target = k.dir - k.slide * 0.12;
      if (!this.camReady) this.camYaw = k.dir;
      this.camYaw += angDiff(target, this.camYaw) * damp(4.6, dt);
      const flip = shot === 'back' ? Math.PI : 0;
      const a = this.camYaw + flip;
      const fast = clamp(k.speed / TUNE.topSpeed, 0, 1.3);
      // Under a boost the kart pulls away from the camera, which then catches up.
      this.reach = lerp(this.reach, (k.boost > 0 ? 1.5 : 0) + (k.glide ? 2.6 : 0), damp(k.boost > 0 ? 5 : 2.2, dt));
      const d = (7.8 + fast * 0.5 + this.reach) * tall;
      want.set(p.x - Math.sin(a) * d, p.y + (4.1 + this.reach * 0.3) * tall, p.z - Math.cos(a) * d);
      // Aim past the kart: horizon a third of the way down, kart a third of the way up.
      look.set(p.x + Math.sin(a) * 14, lerp(this.camPos.y - 4.1 * tall, p.y, 0.5) + 1.25, p.z + Math.cos(a) * 14);
      if (!this.camReady) look.y = p.y + 1.25;
      // The view widens with speed, so the ground rushes past.
      fov = 57 + fast * fast * 11 + (k.boost > 0 ? 8 : 0) + this.kick * 4;
    }

    if (!this.camReady || shot !== 'race') this.camPos.copy(want);
    else {
      this.camPos.x = want.x;
      this.camPos.z = want.z;
      this.camPos.y = lerp(this.camPos.y, want.y, damp(k.grounded ? 10 : 5.5, dt));
    }
    if (shot === 'race') this.camReady = true;
    const floor = this.track.locate(this.camPos.x, this.camPos.z, k.spot.hint, this.camPos.y);
    this.camPos.y = Math.max(this.camPos.y, floor.y + 1.2);
    cam.position.copy(this.camPos);
    if (this.shake > 0 && !this.reducedMotion) {
      const s = this.shake * this.shake * 0.9 + this.shake * 0.12;
      cam.position.x += Math.sin(this.time * 71) * s * 0.4;
      cam.position.y += Math.sin(this.time * 83) * s * 0.4;
    }
    cam.lookAt(look);
    if (cam.aspect < 0.8 && shot === 'race') fov += 8;
    cam.fov = shot === 'race' ? lerp(cam.fov, this.reducedMotion ? 62 : fov, damp(7, dt)) : fov;
    cam.updateProjectionMatrix();
  }
}
