import type { Kart } from '../sim/kart';
import { clamp, mod } from '../sim/math';
import type { Track } from '../sim/track';

/**
 * Optional help that nudges the steering back when the kart is about to leave
 * the road. It only touches the controls, so the race rules stay the same.
 */
export function stayOnRoad(k: Kart, track: Track, steer: number) {
  if (!k.grounded || k.speed < 10 || k.spot.surface === 'cut' || k.spin > 0) return steer;
  const ahead = track.main.at(mod(k.spot.s + k.speed * 0.45, track.length));
  const x = k.x + Math.sin(k.dir) * k.speed * 0.45, z = k.z + Math.cos(k.dir) * k.speed * 0.45;
  const l = (x - ahead.x) * ahead.rx + (z - ahead.z) * ahead.rz;
  const over = Math.abs(l) - (ahead.hw - 2.2);
  if (over <= 0) return steer;
  return clamp(steer - Math.sign(l) * clamp(over / 5, 0, 1) * 1.5, -1, 1);
}
