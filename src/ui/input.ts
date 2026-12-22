import { clamp, lerp } from '../sim/math';
import type { Input } from '../sim/kart';

const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyX', 'KeyC', 'KeyQ'];

/** Merges keyboard, gamepad and touch into one set of controls. */
export class Controls {
  private keys = new Set<string>();
  private steer = 0;
  touch = false;
  private stick = 0;
  private tDrift = false;
  private tItem = false;
  active = false;
  onKey: (code: string) => void = () => {};

  constructor() {
    addEventListener('keydown', (e) => {
      if (this.active && GAME_KEYS.includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.onKey(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('contextmenu', (e) => this.active && e.preventDefault());

    const stick = document.getElementById('stick')!, knob = stick.firstElementChild as HTMLElement;
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      this.stick = clamp((e.clientX - r.left - r.width / 2) / (r.width * 0.33), -1, 1);
      knob.style.transform = `translateX(${this.stick * r.width * 0.3}px)`;
    };
    const drop = () => { this.stick = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); move(e); });
    stick.addEventListener('pointermove', (e) => stick.hasPointerCapture(e.pointerId) && move(e));
    stick.addEventListener('pointerup', drop);
    stick.addEventListener('pointercancel', drop);
    const hold = (id: string, set: (v: boolean) => void) => {
      const b = document.getElementById(id)!;
      b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true); });
      for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => set(false));
    };
    hold('tDrift', (v) => (this.tDrift = v));
    hold('tItem', (v) => (this.tItem = v));
    addEventListener('pointerdown', (e) => {
      const t = e.pointerType === 'touch';
      if (t !== this.touch) { this.touch = t; document.body.classList.toggle('touch', t); }
    }, true);
    if (matchMedia('(pointer: coarse)').matches) { this.touch = true; document.body.classList.add('touch'); }
  }

  read(dt: number, started: boolean): Input {
    const k = (...c: string[]) => c.some((x) => this.keys.has(x));
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    const b = (i: number) => pad?.buttons[i]?.pressed ?? false;
    const axis = pad ? pad.axes[0] : 0;
    let want = (k('ArrowRight', 'KeyD') ? 1 : 0) - (k('ArrowLeft', 'KeyA') ? 1 : 0);
    if (Math.abs(axis) > 0.16) want = axis;
    if (b(14)) want = -1;
    if (b(15)) want = 1;
    if (this.stick) want = this.stick;
    // Keys ease in a little, so a tap is a nudge and a hold is a turn.
    const back = want === 0 || Math.sign(want) !== Math.sign(this.steer);
    this.steer = lerp(this.steer, want, 1 - Math.exp(-(back ? 20 : 11) * dt));
    const gas = k('ArrowUp', 'KeyW') || b(0) || b(7);
    return {
      steer: this.steer,
      // Phones accelerate on their own. On the grid, Drift revs the engine.
      throttle: gas || (this.touch && (started || this.tDrift)) ? 1 : 0,
      brake: k('ArrowDown', 'KeyS') || b(1) || b(6) ? 1 : 0,
      drift: k('Space', 'ShiftLeft', 'ShiftRight') || b(5) || (this.tDrift && started),
      item: k('KeyE', 'KeyX') || b(2) || b(4) || this.tItem,
      look: k('KeyC', 'KeyQ') || b(3),
    };
  }
}
