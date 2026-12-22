import type { Race } from '../sim/race';
import { keyName, type Bindings } from './bindings';

type Step = 'gas' | 'drift' | 'release' | 'item' | 'trick';

/** Teaches one thing at a time, only when it matters, and only once. */
export class Hints {
  private done: Set<Step>;
  private lastTier = 0;
  private shown: Step | null = null;
  private left = 0;

  constructor(saved: string | null, private readonly save: (v: string) => void) {
    this.done = new Set((saved ?? '').split(',').filter(Boolean) as Step[]);
  }

  private learn(s: Step) {
    if (this.done.has(s)) return;
    this.done.add(s);
    this.save([...this.done].join(','));
    if (this.shown === s) this.shown = null;
  }

  /** The hint to show now, as HTML built only from fixed words and key names. */
  update(race: Race, me: number, b: Bindings, touch: boolean, dt: number): string {
    const k = race.karts[me];
    if (k.speed > 20) this.learn('gas');
    if (k.tier > 0) this.learn('drift');
    if (this.lastTier > 0 && k.drift === 0 && k.boost > 0) this.learn('release');
    this.lastTier = k.tier;
    if (k.trick) this.learn('trick');

    let want: Step | null = null;
    if (race.time < 0 || (race.time < 6 && k.speed < 5)) want = touch ? null : 'gas';
    else if (k.tier > 0) want = 'release';
    else if (k.item && k.roulette <= 0) want = 'item';
    else if (!k.grounded && k.air > 0.15 && k.bounced === 0 && !k.trick) want = 'trick';
    else if (race.time > 7 && k.grounded) {
      const bend = Math.abs(race.track.main.at((k.spot.s + 30) % race.track.length).k);
      if (bend > 1 / 75 || this.shown === 'drift') want = 'drift';
    }
    if (want && this.done.has(want)) want = null;
    if (want !== this.shown && (want || (this.left -= dt) <= 0)) {
      this.shown = want;
      this.left = 0.8;
    }
    return this.shown ? this.text(this.shown, b, touch) : '';
  }

  used() {
    this.learn('item');
  }

  private text(s: Step, b: Bindings, touch: boolean) {
    const key = (a: keyof Bindings, onTouch: string) => `<kbd>${touch ? onTouch : keyName(b[a][0] || b[a][1]).replace(/[<&]/g, '')}</kbd>`;
    switch (s) {
      case 'gas': return `Hold ${key('gas', '')} when you see 1 for a flying start`;
      case 'drift': return `Hold ${key('drift', 'Drift')} while you turn to drift`;
      case 'release': return `Let go of ${key('drift', 'Drift')} to boost`;
      case 'item': return `Press ${key('item', 'Item')} to use your item`;
      case 'trick': return `Tap ${key('drift', 'Drift')} in the air for a trick`;
    }
  }
}
