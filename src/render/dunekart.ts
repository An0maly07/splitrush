// The dune kart: a model made outside the game, packed by tools/kart.mjs into one small file.
import * as THREE from 'three';
import file from '../models/dunekart.bin?url';
import { layerOf, type Surface } from './surfaces';

/** What each material is made of and its colour, in the order of MATERIALS in tools/kart.mjs. Null takes the racer's colour. */
const PAINTS: [Surface, string | null][] = [
  ['paint', '#F6EBD2'], ['paint', '#27336B'], ['paint', null], ['paint', null], ['plastic', '#3A3D44'], ['plastic', '#17181B'],
  ['metal', '#6F747C'], ['chrome', '#E3E7EC'], ['metal', '#9AA0A8'], ['glass', '#F4FAFF'], ['leather', '#6B4532'], ['leather', '#4A3024'],
  ['chrome', '#C9CED6'], ['rubber', '#1E1F22'],
];
const ORANGE = 2, TEAL = 3;

export type KartPart = 'body' | 'wheel_front_left' | 'wheel_front_right' | 'wheel_rear_left' | 'wheel_rear_right';

interface Part { name: KartPart; at: [number, number, number]; points: number; corners: number; pos: number; nor: number; mat: number; idx: number }

// Nothing can be built without it, so whoever imports this waits for it. The one-file build carries it inside the
// page, which some pages may not fetch from.
const data: ArrayBuffer = file.startsWith('data:')
  ? Uint8Array.from(atob(file.slice(file.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer
  : await (await fetch(file)).arrayBuffer();
const length = new DataView(data).getUint32(0, true);
const head: { parts: Part[] } = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, length)));
const body = data.slice(4 + length);

const find = (name: KartPart) => head.parts.find((p) => p.name === name)!;

/** Where a moving part turns. */
export const turnPoint = (name: KartPart) => find(name).at;

/** One part in a racer's colours. */
export function kartPart(name: KartPart, main: string, second: string) {
  const d = find(name);
  const pos = new Int16Array(body, d.pos, d.points * 3), nor = new Int8Array(body, d.nor, d.points * 3), mat = new Uint8Array(body, d.mat, d.points);
  const colours = PAINTS.map(([, c], i) => new THREE.Color(c ?? (i === ORANGE ? main : i === TEAL ? second : '#FFFFFF')));
  const layers = PAINTS.map(([s]) => layerOf(s));
  const col = new Float32Array(d.points * 3), lay = new Float32Array(d.points);
  for (let i = 0; i < d.points; i++) {
    colours[mat[i]].toArray(col, i * 3);
    lay[i] = layers[mat[i]];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos, (v) => v / 1000), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(nor, (v) => v / 127), 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('layer', new THREE.BufferAttribute(lay, 1));
  g.setAttribute('card', new THREE.BufferAttribute(new Float32Array(d.points * 2), 2));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(body, d.idx, d.corners).slice(), 1));
  return g;
}
