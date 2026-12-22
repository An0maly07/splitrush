import { TUNE } from '../sim/kart';
import { clamp, smooth } from '../sim/math';
import type { Bank, LoopId } from './bank';

export interface Drive {
  on: boolean;
  speed: number;
  /** 0 to 1. */
  throttle: number;
  boost: boolean;
  drifting: boolean;
  tier: number;
  grounded: boolean;
  surface: string;
  waiting: boolean;
}

export interface Rival { near: number; pan: number; speed: number; closing: number }

/** Share of top speed where each gear ends. */
const GEARS = [0.24, 0.47, 0.72, 1.5];

/** The engine loops, with the note each one was recorded at. */
const LAYERS: { id: LoopId; note: number }[] = [
  { id: 'engine-idle', note: 43 }, { id: 'engine-low', note: 62 }, { id: 'engine-high', note: 75 },
];

/** Three real engine recordings that blend with the revs, plus tyres, ground and wind. */
export class Motor {
  private readonly layers: { src: AudioBufferSourceNode; gain: GainNode; note: number }[];
  private readonly engine: GainNode;
  private readonly tone: BiquadFilterNode;
  private readonly trim: BiquadFilterNode;
  private readonly skid: { src: AudioBufferSourceNode; gain: GainNode };
  private readonly ground: { gain: GainNode; tone: BiquadFilterNode };
  private readonly wind: { gain: GainNode; tone: BiquadFilterNode };
  private readonly rival: { src: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode };
  private gear = 0;
  private revs = 0;
  private shift = 0;

  constructor(private readonly ctx: BaseAudioContext, bank: Bank, out: AudioNode) {
    const filter = (type: BiquadFilterType, frequency: number, Q = 0.5) => new BiquadFilterNode(ctx, { type, frequency, Q });
    const silent = () => new GainNode(ctx, { gain: 0 });

    this.engine = silent();
    this.tone = filter('lowpass', 900);
    // Small speakers cannot play the deep end. Gentle overdrive adds warmth above it, and the rumble itself is trimmed.
    const warm = new WaveShaperNode(ctx, { curve: Float32Array.from({ length: 513 }, (_, i) => Math.tanh((i / 256 - 1) * 5 + 0.35) - Math.tanh(0.35)), oversample: '2x' });
    const body = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 560, Q: 0.6, gain: 6 });
    this.trim = filter('highpass', 120, 0.7);
    warm.connect(this.trim).connect(body).connect(this.tone).connect(this.engine).connect(out);
    this.layers = LAYERS.map(({ id, note }) => {
      const src = bank.loop(id), gain = silent();
      src.connect(gain).connect(warm);
      return { src, gain, note };
    });

    const skid = bank.loop('skid');
    this.skid = { src: skid, gain: silent() };
    skid.connect(filter('lowpass', 2600)).connect(this.skid.gain).connect(out);

    const noise = this.softNoise();
    this.ground = { gain: silent(), tone: filter('lowpass', 420) };
    noise.connect(this.ground.tone).connect(this.ground.gain).connect(out);
    this.wind = { gain: silent(), tone: filter('bandpass', 700, 0.7) };
    noise.connect(this.wind.tone).connect(this.wind.gain).connect(out);

    const other = bank.loop('engine-high');
    this.rival = { src: other, gain: silent(), pan: new StereoPannerNode(ctx) };
    other.connect(filter('lowpass', 1300)).connect(this.rival.gain).connect(this.rival.pan).connect(out);
  }

  /** Noise with the harsh top taken off. */
  private softNoise() {
    const { sampleRate } = this.ctx;
    const buffer = this.ctx.createBuffer(1, sampleRate * 3, sampleRate), d = buffer.getChannelData(0);
    let low = 0;
    for (let i = 0; i < d.length; i++) d[i] = (low = low * 0.96 + (Math.random() * 2 - 1) * 0.04) * 4;
    // Fade the end into the start so the loop has no click.
    const n = sampleRate >> 2, cut = d.length - n;
    for (let i = 0; i < n; i++) d[i] = d[i] * Math.sqrt(i / n) + d[cut + i] * Math.sqrt(1 - i / n);
    const src = new AudioBufferSourceNode(this.ctx, { buffer, loop: true, loopEnd: cut / sampleRate });
    src.start();
    return src;
  }

  update(d: Drive, rival: Rival | null, dt: number) {
    const t = this.ctx.currentTime;
    const v = Math.abs(d.speed) / TUNE.topSpeed;
    if (this.gear < 3 && v > GEARS[this.gear]) { this.gear++; this.shift = 0.12; }
    else if (this.gear > 0 && v < GEARS[this.gear - 1] - 0.06) this.gear--;
    this.shift = Math.max(0, this.shift - dt);

    const from = this.gear ? GEARS[this.gear - 1] : 0, to = this.gear < 3 ? GEARS[this.gear] : 1;
    let want = (this.gear ? 0.46 : 0.1) + clamp((v - from) / (to - from), 0, 1.5) * (this.gear < 3 ? 0.48 : 0.36);
    if (d.waiting) want = d.throttle > 0.5 ? 0.66 + Math.sin(t * 19) * 0.07 : 0.06;
    else if (!d.grounded) want += 0.1;
    if (d.boost) want += 0.12;
    this.revs += (clamp(want, 0.05, 1.15) - this.revs) * Math.min(1, dt * 11);
    const r = this.revs;

    // A slight waver keeps a steady speed from sounding like a machine tone.
    const note = (68 + r * 112) * (1 + Math.sin(t * 2.3) * 0.006 + Math.sin(t * 7.1) * 0.004);
    const blend = [1 - smooth(0.1, 0.42, r), smooth(0.08, 0.36, r) * (1 - smooth(0.5, 0.85, r)), smooth(0.45, 0.85, r)];
    this.layers.forEach((l, i) => {
      l.src.playbackRate.setTargetAtTime(note / l.note, t, 0.025);
      l.gain.gain.setTargetAtTime(Math.sqrt(blend[i]), t, 0.05);
    });
    this.tone.frequency.setTargetAtTime(1000 + r * 1300 + d.throttle * 400 + (d.boost ? 700 : 0), t, 0.06);
    this.trim.frequency.setTargetAtTime(130 + r * 170, t, 0.06);
    // The deep idle needs more help to be heard than high revs do.
    const push = (0.62 + d.throttle * 0.38) * (this.shift > 0 ? 0.45 : 1) * (2.1 - 1.35 * smooth(0, 0.95, r));
    this.engine.gain.setTargetAtTime(d.on ? 0.12 * push : 0, t, 0.035);

    const rolling = d.on && d.grounded && !d.waiting ? Math.min(1, v) : 0;
    this.skid.gain.gain.setTargetAtTime(d.drifting && rolling ? 0.1 : 0, t, d.drifting ? 0.05 : 0.09);
    this.skid.src.playbackRate.setTargetAtTime(0.78 + d.tier * 0.07 + v * 0.08, t, 0.1);

    const rough = { road: 0.12, trail: 0.7, grass: 0.8, water: 0.65 }[d.surface] ?? 0.1;
    this.ground.gain.gain.setTargetAtTime(rough * rolling * 0.34, t, 0.08);
    this.ground.tone.frequency.setTargetAtTime(d.surface === 'water' ? 1500 : d.surface === 'grass' ? 760 : 380, t, 0.1);
    this.wind.gain.gain.setTargetAtTime(d.on ? smooth(0.55, 1.25, v) * 0.5 + (d.grounded ? 0 : 0.12) : 0, t, 0.15);
    this.wind.tone.frequency.setTargetAtTime(500 + v * 650, t, 0.2);

    this.rival.gain.gain.setTargetAtTime(d.on && rival ? rival.near ** 2 * 0.2 : 0, t, 0.1);
    if (rival) {
      this.rival.pan.pan.setTargetAtTime(rival.pan, t, 0.06);
      this.rival.src.playbackRate.setTargetAtTime((0.85 + clamp(rival.speed / TUNE.topSpeed, 0, 1.2) * 0.62) * (1 + clamp(rival.closing / 340, -0.12, 0.12)), t, 0.08);
    }
  }
}
