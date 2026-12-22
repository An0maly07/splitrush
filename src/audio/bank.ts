import lengths from './loops.json';

/** Every recording in ./sfx, by file name. Several takes of one sound are named hop-0, hop-1 and so on. */
const FILES = Object.fromEntries(
  Object.entries(import.meta.glob<string>('./sfx/*.mp3', { query: '?url', import: 'default', eager: true }))
    .map(([path, url]) => [path.slice(6, -4), url]),
);

export type LoopId = keyof typeof lengths;

/** The loops have 0.2 seconds spare at each end, so starting inside skips any silence the MP3 decoder adds. */
const LOOP_START = 0.1;

async function bytes(url: string) {
  // The one-file build holds the sounds as text, and some pages may not fetch those.
  if (url.startsWith('data:')) return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer;
  return (await fetch(url)).arrayBuffer();
}

export class Bank {
  private readonly takes = new Map<string, AudioBuffer[]>();
  private readonly last = new Map<string, number>();
  readonly ready: Promise<void>;

  constructor(private readonly ctx: BaseAudioContext) {
    this.ready = Promise.all(Object.entries(FILES).map(async ([file, url]) => {
      try {
        const sound = await ctx.decodeAudioData(await bytes(url));
        const take = /^(.+)-(\d+)$/.exec(file);
        const name = take ? take[1] : file, list = this.takes.get(name) ?? [];
        list[take ? +take[2] : 0] = sound;
        this.takes.set(name, list);
      } catch { /* The game plays on without this one. */ }
    })).then(() => undefined);
  }

  /** A take of this sound, never the same one twice running. */
  pick(name: string): AudioBuffer | undefined {
    const list = this.takes.get(name);
    if (!list) return undefined;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this.last.get(name)) i = (i + 1) % list.length;
    this.last.set(name, i);
    return list[i];
  }

  loop(id: LoopId): AudioBufferSourceNode {
    const src = this.ctx.createBufferSource();
    src.buffer = this.takes.get(id)?.[0] ?? null;
    src.loop = true;
    src.loopStart = LOOP_START;
    src.loopEnd = LOOP_START + lengths[id];
    src.start(0, LOOP_START + Math.random() * lengths[id]);
    return src;
  }
}
