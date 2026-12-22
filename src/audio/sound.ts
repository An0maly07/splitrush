import type { GameEvent } from '../sim/kart';
import { clamp } from '../sim/math';
import type { CharacterId } from '../render/racers';

/**
 * Every sound is made in code, so there is nothing to download or license.
 * The tune is an original bouncy march for tuba, marimba and kazoo.
 */
const N = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

// Two bars of four per row, in eighth notes. 0 is a rest, - holds the note.
const LEAD_A = [79, 0, 76, 79, 84, 0, 83, 81, 79, 0, 76, 72, 74, 0, 0, 0, 77, 0, 74, 77, 81, 0, 79, 77, 76, 79, 0, 74, 72, 0, 0, 0];
const LEAD_B = [84, 84, 0, 81, 0, 84, 86, 0, 88, 0, 86, 84, 81, 0, 79, 0, 81, 81, 0, 77, 0, 81, 83, 0, 84, 0, 88, 86, 84, 0, 0, 0];
const CHORDS_A = [[48, 64, 67], [45, 60, 64], [48, 64, 67], [43, 59, 62], [41, 57, 60], [43, 59, 65], [48, 64, 67], [48, 64, 67]];
const CHORDS_B = [[45, 60, 64], [41, 57, 60], [48, 64, 67], [45, 60, 64], [41, 57, 60], [43, 59, 62], [48, 60, 64], [43, 59, 65]];
const TUNE = [
  { lead: LEAD_A, chords: CHORDS_A, solo: false }, { lead: LEAD_A, chords: CHORDS_A, solo: true },
  { lead: LEAD_B, chords: CHORDS_B, solo: true }, { lead: LEAD_A, chords: CHORDS_A, solo: false },
];

const VOICE: Record<CharacterId, number> = { pip: 620, grumbleboot: 190, twigtuck: 760, nana: 380 };

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private music!: GainNode;
  private sfx!: GainNode;
  private noise!: AudioBuffer;
  private engine: { osc: OscillatorNode; sub: OscillatorNode; putt: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private skid: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private nextNote = 0;
  private stepNo = 0;
  private playing = false;
  bpm = 126;
  muted = false;

  /** Browsers only allow sound after a click or key press. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    const squeeze = c.createDynamicsCompressor();
    squeeze.connect(c.destination);
    this.out = c.createGain();
    this.out.gain.value = this.muted ? 0 : 0.8;
    this.out.connect(squeeze);
    this.music = c.createGain();
    this.music.gain.value = 0.34;
    this.music.connect(this.out);
    this.sfx = c.createGain();
    this.sfx.gain.value = 0.7;
    this.sfx.connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  pause(on: boolean) {
    if (on) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, o: { to?: number; at?: number; bus?: AudioNode; attack?: number; wobble?: number } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = o.at ?? c.currentTime;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    if (o.wobble) {
      const l = c.createOscillator(), lg = c.createGain();
      l.frequency.value = 22;
      lg.gain.value = freq * o.wobble;
      l.connect(lg).connect(osc.frequency);
      l.start(t);
      l.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + (o.attack ?? 0.006));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(g).connect(o.bus ?? this.sfx);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private hiss(dur: number, vol: number, from: number, to: number, o: { at?: number; bus?: AudioNode; q?: number } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = o.at ?? c.currentTime;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.noise;
    f.type = 'bandpass';
    f.Q.value = o.q ?? 0.9;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(o.bus ?? this.sfx);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.02);
  }

  private boing(base: number, vol = 0.3) {
    this.tone(base, 0.45, 'triangle', vol, { to: base * 2.6, wobble: 0.12 });
  }

  /** Made-up babble in each driver's own pitch. */
  speak(who: CharacterId, mood: 'happy' | 'ouch' | 'sad') {
    if (!this.ctx) return;
    const base = VOICE[who] * (0.95 + Math.random() * 0.1);
    const shape = { happy: [1, 1.25, 1.12, 1.6], ouch: [1.5, 0.9], sad: [1.1, 0.95, 0.8, 0.66] }[mood];
    shape.forEach((m, i) => {
      const t = this.ctx!.currentTime + i * 0.1;
      const c = this.ctx!;
      const osc = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(base * m, t);
      osc.frequency.linearRampToValueAtTime(base * m * 1.12, t + 0.08);
      f.type = 'bandpass';
      f.Q.value = 3;
      f.frequency.setValueAtTime(700 + Math.random() * 900, t);
      f.frequency.linearRampToValueAtTime(500 + Math.random() * 1500, t + 0.09);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.3, t + 0.015);
      g.gain.linearRampToValueAtTime(0, t + 0.095);
      osc.connect(f).connect(g).connect(this.sfx);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  click() { this.tone(620, 0.09, 'triangle', 0.22, { to: 930 }); }

  handle(e: GameEvent, me: number, voice: CharacterId, near: (kart: number) => number) {
    if (!this.ctx) return;
    if (e.type === 'count') {
      if (e.n === 0) { [523, 784, 1047].forEach((f) => this.tone(f, 0.7, 'square', 0.09)); }
      else this.tone(392, 0.25, 'square', 0.14);
      return;
    }
    const mine = e.kart === me;
    const v = mine ? 1 : near(e.kart) * 0.55;
    if (v < 0.04) return;
    switch (e.type) {
      case 'hop': if (mine) this.tone(260, 0.14, 'triangle', 0.2, { to: 460 }); break;
      case 'boing': this.boing(170, 0.42 * v); this.tone(340, 0.5, 'sine', 0.2 * v, { to: 1250, wobble: 0.18 }); break;
      case 'launch':
        this.whoosh(v);
        [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.15 * v, { at: this.ctx!.currentTime + i * 0.06 }));
        break;
      case 'bounce': this.boing(150, 0.2 * v); break;
      case 'coin': if (mine) { this.tone(1319, 0.09, 'triangle', 0.16); this.tone(1976, 0.24, 'triangle', 0.15, { at: this.ctx.currentTime + 0.07 }); } break;
      case 'guard': if (mine) this.tone(300, 0.16, 'sine', 0.3, { to: 180, wobble: 0.12 }); break;
      case 'rescue': this.tone(300, 0.7, 'sine', 0.3 * v, { to: 1100, wobble: 0.05 }); break;
      case 'land': this.tone(150, 0.16, 'sine', 0.4 * v, { to: 60 }); break;
      case 'trick': this.tone(500, 0.3, 'triangle', 0.22 * v, { to: 1500, wobble: 0.05 }); break;
      case 'driftTier': if (mine) { this.tone([0, 660, 880, 1175][e.tier], 0.2, 'triangle', 0.26); this.tone([0, 990, 1320, 1760][e.tier], 0.22, 'sine', 0.14); } break;
      case 'driftBoost': this.whoosh(v * (0.7 + e.tier * 0.15)); break;
      case 'pad': case 'slip': case 'startBoost':
        this.whoosh(v);
        if (mine) [523, 659, 784].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.16, { at: this.ctx!.currentTime + i * 0.05 }));
        break;
      case 'startStall': this.tone(180, 0.7, 'sawtooth', 0.12, { to: 60, wobble: 0.2 }); break;
      case 'wall': this.boing(130, 0.3 * v); break;
      case 'bump': this.boing(190, 0.2 * v); this.hiss(0.07, 0.25 * v, 900, 300); break;
      case 'box': this.hiss(0.16, 0.3 * v, 2600, 900); if (mine) [880, 1109, 1319, 1760].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.13, { at: this.ctx!.currentTime + i * 0.045 })); break;
      case 'gotItem': if (mine) { this.tone(784, 0.12, 'triangle', 0.22); this.tone(1175, 0.3, 'triangle', 0.22, { at: this.ctx.currentTime + 0.1 }); } break;
      case 'useItem':
        if (e.item === 'spring') this.boing(200, 0.38 * v);
        else if (e.item === 'jelly') { this.tone(340, 0.25, 'sine', 0.4 * v, { to: 90, wobble: 0.15 }); this.hiss(0.18, 0.2 * v, 700, 250); }
        else if (e.item === 'kazoo') [233, 293, 349].forEach((f) => this.tone(f, 0.6, 'sawtooth', 0.13 * v, { to: f * 1.5, wobble: 0.06 }));
        else if (e.item === 'bubble') this.tone(420, 0.35, 'sine', 0.35 * v, { to: 1250 });
        else if (e.item === 'swirl') this.hiss(0.8, 0.4 * v, 400, 2400, { q: 3 });
        else [900, 700, 1100].forEach((f, i) => this.tone(f, 0.1, 'square', 0.09 * v, { at: this.ctx!.currentTime + i * 0.07 }));
        break;
      case 'hit':
        this.boing(330, 0.3 * v);
        this.tone(700, 0.7, 'triangle', 0.2 * v, { to: 140 });
        if (mine) this.speak(voice, 'ouch');
        break;
      case 'blocked': this.tone(1300, 0.18, 'sine', 0.35 * v, { to: 500 }); this.hiss(0.1, 0.25 * v, 4000, 1500); break;
      case 'lap': if (mine) [659, 784, 1047].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.2, { at: this.ctx!.currentTime + i * 0.09 })); break;
      case 'finish':
        if (mine) {
          [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { this.tone(f, 0.32, 'square', 0.08, { at: this.ctx!.currentTime + i * 0.13 }); this.tone(f / 2, 0.32, 'triangle', 0.16, { at: this.ctx!.currentTime + i * 0.13 }); });
          this.speak(voice, e.place <= 4 ? 'happy' : 'sad');
        }
        break;
      case 'overtake': if (mine && Math.random() < 0.35) this.speak(voice, 'happy'); break;
      default: break;
    }
  }

  private whoosh(v: number) {
    this.hiss(0.55, 0.45 * v, 500, 3200);
    this.tone(120, 0.4, 'sawtooth', 0.1 * v, { to: 330 });
  }

  /** Toy putt-putt engine that rises with speed, plus tyre squeak. */
  drive(on: boolean, speed: number, boost: boolean, drifting: boolean, tier: number) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    if (!this.engine) {
      const osc = c.createOscillator(), sub = c.createOscillator(), putt = c.createOscillator();
      const filter = c.createBiquadFilter(), chop = c.createGain(), depth = c.createGain(), gain = c.createGain();
      osc.type = 'square'; sub.type = 'triangle'; putt.type = 'square';
      filter.type = 'lowpass'; filter.frequency.value = 500;
      chop.gain.value = 0.55; depth.gain.value = 0.45; gain.gain.value = 0;
      putt.connect(depth).connect(chop.gain);
      osc.connect(filter); sub.connect(filter);
      filter.connect(chop).connect(gain).connect(this.out);
      osc.start(); sub.start(); putt.start();
      this.engine = { osc, sub, putt, gain, filter };
      const src = c.createBufferSource(), f = c.createBiquadFilter(), sg = c.createGain();
      src.buffer = this.noise; src.loop = true; f.type = 'bandpass'; f.Q.value = 7; f.frequency.value = 1100; sg.gain.value = 0;
      src.connect(f).connect(sg).connect(this.out);
      src.start();
      this.skid = { gain: sg, filter: f };
    }
    const r = clamp(Math.abs(speed) / 40, 0, 1.4);
    const e = this.engine;
    e.osc.frequency.setTargetAtTime(58 + r * 88 + (boost ? 25 : 0), t, 0.05);
    e.sub.frequency.setTargetAtTime(116 + r * 176 + (boost ? 50 : 0), t, 0.05);
    e.putt.frequency.setTargetAtTime(9 + r * 24, t, 0.05);
    e.filter.frequency.setTargetAtTime(380 + r * 700, t, 0.08);
    e.gain.gain.setTargetAtTime(on ? 0.05 + r * 0.025 : 0, t, 0.08);
    this.skid!.gain.gain.setTargetAtTime(on && drifting ? 0.085 : 0, t, 0.04);
    this.skid!.filter.frequency.setTargetAtTime(950 + tier * 260, t, 0.1);
  }

  startMusic(bpm: number) {
    this.bpm = bpm;
    this.stepNo = 0;
    this.playing = true;
    if (this.ctx) this.nextNote = this.ctx.currentTime + 0.08;
  }

  stopMusic() { this.playing = false; }

  /** Schedules the next few notes. Call every frame. */
  update() {
    if (!this.ctx || !this.playing || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    if (this.nextNote < t - 0.3) this.nextNote = t + 0.02;
    while (this.nextNote < t + 0.14) {
      this.playStep(this.stepNo++, this.nextNote);
      this.nextNote += 30 / this.bpm;
    }
  }

  private playStep(n: number, at: number) {
    const bus = this.music;
    const part = TUNE[Math.floor(n / 32) % TUNE.length];
    const i = n % 32;
    const [root, a, b] = part.chords[Math.floor(i / 4)];
    const swing = i % 2 ? (30 / this.bpm) * 0.14 : 0;
    const t = at + swing;
    if (i % 4 === 0) this.tuba(root, t);
    if (i % 4 === 2) this.tuba(i % 8 === 2 ? root + 7 : root, t);
    if (i % 2 === 1) for (const k of [a, b]) this.tone(N(k + 12), 0.14, 'triangle', 0.16, { at: t, bus });
    const m = part.lead[i];
    if (m) {
      if (part.solo) this.tone(N(m - 12), 0.24, 'sawtooth', 0.1, { at: t, bus, wobble: 0.012, attack: 0.02 });
      this.tone(N(m), 0.3, 'sine', 0.3, { at: t, bus });
      this.tone(N(m + 24), 0.09, 'sine', 0.07, { at: t, bus });
    }
    if (i % 4 === 0) this.tone(110, 0.12, 'sine', 0.5, { at: t, bus, to: 45 });
    if (i % 4 === 2) this.hiss(0.09, 0.28, 1900, 1400, { at: t, bus });
    this.hiss(0.03, i % 2 ? 0.09 : 0.05, 7500, 7000, { at: t, bus });
  }

  private tuba(note: number, at: number) {
    this.tone(N(note - 12), 0.24, 'triangle', 0.55, { at, bus: this.music, attack: 0.015 });
    this.tone(N(note), 0.16, 'square', 0.06, { at, bus: this.music, attack: 0.02 });
  }
}
