import type { Rng } from './math';

export type ItemId = 'spring' | 'jelly' | 'kazoo' | 'bubble' | 'swirl' | 'copycat';

export const ITEMS: Record<ItemId, { name: string; tip: string }> = {
  spring: { name: 'Boing Spring', tip: 'Leap over trouble' },
  jelly: { name: 'Jelly Splat', tip: 'Hold it behind you as a guard, let go to drop it, or lob it ahead' },
  kazoo: { name: 'Kazoo Blast', tip: 'Bonk everyone near you' },
  bubble: { name: 'Bubble Shield', tip: 'Blocks one hit' },
  swirl: { name: 'Swirlwind', tip: 'Chases the kart ahead, or send it backwards' },
  copycat: { name: 'Copycat', tip: "Swipe a rival's item" },
};
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

/** Odds for the front of the race and the back. Places in between are blended. */
const FRONT: Record<ItemId, number> = { spring: 1, jelly: 4, kazoo: 1.2, bubble: 3.4, swirl: 0, copycat: 0.4 };
const BACK: Record<ItemId, number> = { spring: 4.2, jelly: 0.3, kazoo: 2.2, bubble: 0.8, swirl: 3.6, copycat: 1.8 };

export function rollItem(rng: Rng, place: number, field: number): ItemId {
  const t = field > 1 ? (place - 1) / (field - 1) : 0;
  const w = ITEM_IDS.map((id) => FRONT[id] * (1 - t) + BACK[id] * t);
  let r = rng.next() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) if ((r -= w[i]) <= 0) return ITEM_IDS[i];
  return 'bubble';
}

export interface ItemBox { id: number; x: number; y: number; z: number; s: number; l: number; wait: number }
export interface Jelly { id: number; x: number; y: number; z: number; s: number; l: number; owner: number; age: number; fly: number; from: [number, number, number] }
export interface Coin { id: number; x: number; y: number; z: number; s: number; wait: number }
export interface Swirl { id: number; x: number; y: number; z: number; px: number; pz: number; s: number; l: number; owner: number; target: number; age: number; way: 1 | -1 }
export interface Blast { id: number; owner: number; x: number; y: number; z: number; age: number; hit: Set<number> }

export const COINS = { max: 10, each: 0.006, drop: 3 };
export const BLAST = { radius: 18, time: 0.45 };
export const SWIRL = { speed: 90, life: 7, radius: 2.3 };
export const JELLY = { radius: 2.2, life: 45, lob: 40, fly: 0.75 };
