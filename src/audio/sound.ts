import type { GameEvent } from '../sim/kart';
import type { CharacterId } from '../render/racers';
import { Bank } from './bank';
import { Motor, type Drive, type Rival } from './motor';
import { Music, type Mood } from './music';

/** How high each driver's voice is, and which set of voices they use. */
const VOICE: Record<CharacterId, { rate: number; set: '' | 'gruff' }> = {
  pip: { rate: 1.12, set: '' }, grumbleboot: { rate: 0.92, set: 'gruff' }, twigtuck: { rate: 1.36, set: '' }, nana: { rate: 0.88, set: '' },
};

/** Semitones for fizz drops picked up one after another. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

const VOLUME = { all: 0.9, music: 0.62, sfx: 0.66 };

/** Where a sound comes from: how loud (0 to 1), and left to right (-1 to 1). */
export interface Heard { near: number; pan: number }

/** All the game's sound. The recordings and songs are listed in CREDITS.md. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private sfx!: GainNode;
  private bank!: Bank;
  private music: Music | null = null;
  private motor: Motor | null = null;
  private mood: Mood | null = null;
  private streak = 0;
  private lastCoin = -9;
  private readonly heard = new Map<string, number>();
  muted = false;

  get song() { return this.music?.title ?? ''; }

  /** Browsers only allow sound after a click or key press. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    let c: AudioContext;
    try { c = this.ctx = new AudioContext(); } catch { return; }
    const limit = new DynamicsCompressorNode(c, { threshold: -7, knee: 5, ratio: 10, attack: 0.003, release: 0.14 });
    limit.connect(c.destination);
    this.out = new GainNode(c, { gain: this.muted ? 0 : VOLUME.all });
    this.out.connect(limit);
    this.sfx = new GainNode(c, { gain: VOLUME.sfx });
    this.sfx.connect(this.out);
    const songs = new GainNode(c, { gain: VOLUME.music });
    songs.connect(this.out);
    this.music = new Music(c, songs);
    if (this.mood) this.music.play(this.mood);
    this.bank = new Bank(c);
    void this.bank.ready.then(() => { this.motor = new Motor(c, this.bank, this.sfx); });
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : VOLUME.all, this.ctx.currentTime, 0.03);
  }

  pause(on: boolean) {
    if (on) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  playMusic(mood: Mood) {
    this.mood = mood;
    this.music?.play(mood);
  }

  /** The start of a lap. The last one gets its own fanfare and faster music. */
  lap(final: boolean) {
    this.play(final ? 'final' : 'lap', 0.8);
    this.play('clap', 0.4);
    if (final) this.music?.hurry();
  }

  private play(name: string, volume: number, o: { rate?: number; vary?: number; pan?: number; wait?: number } = {}) {
    if (!this.ctx || volume < 0.03) return;
    const now = this.ctx.currentTime;
    // Eight karts can do the same thing at once. One copy is enough.
    if (now - (this.heard.get(name) ?? -1) < 0.05 && !o.wait) return;
    const buffer = this.bank.pick(name);
    if (!buffer) return;
    this.heard.set(name, now);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (o.vary ?? 0.05));
    src.connect(new GainNode(this.ctx, { gain: volume })).connect(new StereoPannerNode(this.ctx, { pan: o.pan ?? 0 })).connect(this.sfx);
    src.start(now + (o.wait ?? 0));
  }

  speak(who: CharacterId, mood: 'happy' | 'ouch' | 'sad', at: Heard = { near: 1, pan: 0 }) {
    const { rate, set } = VOICE[who];
    this.play(set + mood, 0.75 * at.near, { rate, pan: at.pan });
  }

  click() { this.play('click', 0.6); }

  handle(e: GameEvent, me: number, voice: (kart: number) => CharacterId, from: (kart: number) => Heard) {
    if (!this.ctx) return;
    if (e.type === 'count') {
      if (e.n === 0) { this.play('go', 0.9, { vary: 0 }); this.play('clap', 0.5); }
      else this.play('tick', 0.8, { rate: 0.75, vary: 0 });
      return;
    }
    const mine = e.kart === me;
    const at = mine ? { near: 1, pan: 0 } : from(e.kart);
    const v = mine ? 1 : at.near * 0.6;
    if (v < 0.04) return;
    const { pan } = at;
    const say = (mood: 'happy' | 'ouch' | 'sad') => this.speak(voice(e.kart), mood, { near: v, pan });
    switch (e.type) {
      case 'hop': if (mine) this.play('hop', 0.45); break;
      case 'boing': this.play('spring', 0.8 * v, { pan }); this.play('rise', 0.4 * v, { pan }); break;
      case 'launch': this.play('whoosh', 0.8 * v, { pan }); this.play('rise', 0.55 * v, { pan, rate: 0.9 }); if (mine) say('happy'); break;
      case 'coin': if (mine) this.coin(); break;
      case 'guard': if (mine) this.play('bubble', 0.5, { rate: 0.8 }); break;
      case 'rescue': this.play('rescue', 0.55 * v, { pan }); break;
      case 'splash': this.play('splash', 0.75 * v, { pan }); break;
      case 'land': {
        const hard = Math.min(1, (e.power ?? 8) / 16);
        this.play('land', (0.35 + hard * 0.5) * v, { pan, rate: 1.1 - hard * 0.25 });
        if (hard > 0.6) this.play('spring', 0.25 * v, { pan, rate: 0.75 });
        break;
      }
      case 'trick': this.play('trick', 0.55 * v, { pan, rate: 1.1 }); if (Math.random() < 0.4) say('happy'); break;
      case 'driftTier': if (mine) this.play('tier', 0.65, { rate: [1, 1.19, 1.5, 1.89][e.tier], vary: 0 }); break;
      case 'driftBoost': this.boost(v * (0.6 + e.tier * 0.13), pan, 0.85 + e.tier * 0.12); break;
      case 'pad': case 'startBoost': this.boost(v, pan, 1); if (mine && e.type === 'startBoost') say('happy'); break;
      case 'slip': this.play('whoosh', 0.7 * v, { pan, rate: 1.15 }); break;
      case 'startStall': this.play('flood', 0.6, { rate: 0.8 }); say('sad'); break;
      case 'wall': {
        const hard = Math.min(1, (e.power ?? 10) / 24);
        this.play('wall', (0.4 + hard * 0.5) * v, { pan, rate: 1.1 - hard * 0.2 });
        if (hard > 0.5) this.play('spring', 0.35 * v, { pan, rate: 0.8 });
        break;
      }
      case 'bump': this.play('bump', 0.55 * v, { pan, vary: 0.12 }); break;
      case 'box': this.play('box', 0.55 * v, { pan }); this.play('pop', 0.6 * v, { pan }); break;
      case 'gotItem': if (mine) this.play('got', 0.75, { vary: 0 }); break;
      case 'useItem':
        if (e.item === 'spring') { this.play('spring', 0.85 * v, { pan, rate: 1.1 }); this.play('rise', 0.4 * v, { pan }); }
        else if (e.item === 'jelly') this.play('jelly', 0.85 * v, { pan });
        else if (e.item === 'kazoo') this.play('toot', 0.8 * v, { pan, rate: 1.2 });
        else if (e.item === 'bubble') this.play('bubble', 0.85 * v, { pan });
        else if (e.item === 'swirl') this.play('twirl', 0.85 * v, { pan });
        else this.play('copy', 0.65 * v, { pan });
        break;
      case 'steal': if (mine) this.play('pop', 0.6); break;
      case 'hit': this.play('bonk', 0.8 * v, { pan }); this.play('fall', 0.5 * v, { pan }); say('ouch'); break;
      case 'blocked': this.play('pop', 0.9 * v, { pan, rate: 0.8 }); break;
      case 'finish': if (mine) this.finish(e.place, voice(e.kart)); break;
      case 'overtake': if (mine && Math.random() < 0.35) say('happy'); break;
      default: break;
    }
  }

  private boost(v: number, pan: number, rate: number) {
    this.play('zoom', 0.7 * v, { pan, rate });
    this.play('whoosh', 0.75 * v, { pan, rate });
  }

  /** Each drop in a row rings one step higher. */
  private coin() {
    const now = this.ctx!.currentTime;
    this.streak = now - this.lastCoin < 1.3 ? Math.min(this.streak + 1, SCALE.length - 1) : 0;
    this.lastCoin = now;
    this.play('coin', 0.5, { rate: 0.62 * 2 ** (SCALE[this.streak] / 12), vary: 0 });
  }

  private finish(place: number, who: CharacterId) {
    this.mood = null;
    this.music?.stop();
    if (place <= 3) {
      this.play('go', 0.9, { vary: 0 });
      this.play('win', 0.8, { vary: 0, wait: 0.75 });
      this.play('confetti', 0.6, { wait: 0.2 });
      this.play('cheer', 0.8, { wait: 0.1 });
    } else {
      this.play(place <= 5 ? 'finish' : 'lose', 0.8, { vary: 0 });
      this.play('clap', 0.7, { wait: 0.1 });
    }
    this.speak(who, place <= 5 ? 'happy' : 'sad');
  }

  /** Call every frame. */
  drive(d: Drive, rival: Rival | null, dt: number) {
    if (this.ctx?.state === 'running') this.motor?.update(d, rival, dt);
  }
}
