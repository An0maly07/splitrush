export type Mood = 'menu' | 'race' | 'explore';

/** Song files in public/music, with their names and composers. */
const SONGS: Record<string, [title: string, by: string]> = {
  'managing-mischief': ['Managing Mischief', 'Bryan Teoh'],
  'going-bananas': ['Going Bananas', 'Bryan Teoh'],
  'hillbilly-swing': ['Hillbilly Swing', 'Kevin MacLeod'],
  'take-the-ride': ['Take the Ride', 'Bryan Teoh'],
  'wakka-wakka': ['Wakka Wakka', 'Bryan Teoh'],
  'busybody': ['Busybody', 'Bryan Teoh'],
  'village-tarantella': ['Village Tarantella', 'Kevin MacLeod'],
  'pickled-pink': ['Pickled Pink', 'Kevin MacLeod'],
  'city-sunshine': ['City Sunshine', 'Kevin MacLeod'],
  'silly-boy': ['Silly Boy', 'Rafael Krux'],
};

const SETS: Record<Mood, string[]> = {
  menu: ['managing-mischief'],
  race: ['going-bananas', 'hillbilly-swing', 'take-the-ride', 'wakka-wakka', 'busybody', 'village-tarantella'],
  explore: ['pickled-pink', 'city-sunshine', 'silly-boy'],
};

const FADE = 0.5;

/** Plays a different song each race. One song is held in memory at a time. */
export class Music {
  private mood: Mood | null = null;
  private song = '';
  private playing: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private readonly bags: Record<Mood, string[]> = { menu: [], race: [], explore: [] };
  private readonly fetched = new Map<string, Promise<ArrayBuffer>>();

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode) {}

  /** For the pause screen. */
  get title() {
    return this.playing ? SONGS[this.song].join(' by ') : '';
  }

  play(mood: Mood) {
    if (mood === 'menu' && this.mood === 'menu') return;
    this.mood = mood;
    void this.start(this.next(mood));
  }

  stop() {
    this.mood = null;
    this.song = '';
    this.fade();
  }

  /** The last lap runs a little faster. */
  hurry() {
    this.playing?.src.playbackRate.setTargetAtTime(1.09, this.ctx.currentTime + 0.4, 0.25);
  }

  private next(mood: Mood) {
    const bag = this.bags[mood];
    if (!bag.length) {
      bag.push(...SETS[mood]);
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // Songs come off the end, so keep the one just heard away from there.
      if (bag.length > 1 && bag[bag.length - 1] === this.song) bag.unshift(bag.pop()!);
    }
    return bag.pop()!;
  }

  private fetch(song: string) {
    let got = this.fetched.get(song);
    if (!got) {
      got = fetch(`./music/${song}.mp3`).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); });
      got.catch(() => this.fetched.delete(song));
      this.fetched.set(song, got);
    }
    return got;
  }

  private async start(song: string) {
    this.song = song;
    this.fade();
    let buffer: AudioBuffer;
    try {
      // Decoding empties what was fetched, so drop it. The browser keeps its own copy.
      const data = await this.fetch(song);
      this.fetched.delete(song);
      buffer = await this.ctx.decodeAudioData(data);
    } catch { return; }
    if (this.song !== song || !this.mood || this.playing) return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer;
    src.loop = this.mood === 'menu';
    src.connect(gain).connect(this.out);
    src.start();
    src.onended = () => {
      if (this.playing?.src !== src || !this.mood) return;
      this.playing = null;
      void this.start(this.next(this.mood));
    };
    this.playing = { src, gain };
    // Have the next race's song waiting before the race starts.
    if (this.mood === 'menu') {
      const race = this.next('race');
      this.bags.race.push(race);
      this.fetch(race).catch(() => undefined);
    }
  }

  private fade() {
    if (!this.playing) return;
    const { src, gain } = this.playing, t = this.ctx.currentTime;
    this.playing = null;
    gain.gain.setValueAtTime(1, t);
    gain.gain.linearRampToValueAtTime(0, t + FADE);
    src.stop(t + FADE + 0.05);
  }
}
