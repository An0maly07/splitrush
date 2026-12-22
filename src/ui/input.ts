import type { Input } from '../sim/kart';
import { clamp } from '../sim/math';
import type { Action, Bindings } from './bindings';

/** Merges keyboard, gamepad and touch into one set of controls. */
export class Controls {
  private keys = new Set<string>();
  /** Keys tapped since the last read, so a very quick tap still counts. */
  private taps = new Set<string>();
  touch = false;
  autoGas = false;
  private stick = 0;
  private tDrift = false;
  private tItem = false;
  private tFlip = 0;
  private itemY = 0;
  active = false;
  onKey: (code: string) => void = () => {};
  /** While set, the next key goes here instead of to the game. */
  capture: ((code: string) => void) | null = null;
  private padWas: boolean[] = [];

  constructor(public bindings: Bindings) {
    addEventListener('keydown', (e) => {
      if (this.capture) {
        e.preventDefault();
        const f = this.capture;
        this.capture = null;
        f(e.code);
        return;
      }
      if (this.active && !e.metaKey && !e.ctrlKey && this.known(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.taps.add(e.code);
      this.onKey(e.code);
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      // macOS never reports key releases while Cmd is held.
      if (e.code.startsWith('Meta')) this.keys.clear();
    });
    addEventListener('blur', () => this.keys.clear());
    addEventListener('contextmenu', (e) => this.active && e.preventDefault());

    const stick = document.getElementById('stick')!, knob = stick.firstElementChild as HTMLElement;
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect();
      const v = clamp((e.clientX - r.left - r.width / 2) / (r.width * 0.32), -1, 1);
      // A small dead zone, then a gentle curve for fine corrections.
      const a = Math.max(0, Math.abs(v) - 0.08) / 0.92;
      this.stick = Math.sign(v) * Math.pow(a, 1.25);
      knob.style.transform = `translateX(${v * r.width * 0.3}px)`;
    };
    const drop = () => { this.stick = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); move(e); });
    stick.addEventListener('pointermove', (e) => stick.hasPointerCapture(e.pointerId) && move(e));
    stick.addEventListener('pointerup', drop);
    stick.addEventListener('pointercancel', drop);
    const hold = (id: string, down: (e: PointerEvent) => void, up: (e: PointerEvent) => void) => {
      const b = document.getElementById(id)!;
      b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); down(e); });
      for (const n of ['pointerup', 'pointercancel'] as const) b.addEventListener(n, up);
    };
    hold('tDrift', () => (this.tDrift = true), () => (this.tDrift = false));
    hold('tItem', (e) => { this.tItem = true; this.itemY = e.clientY; }, (e) => {
      this.tItem = false;
      // Flick upwards to lob goo ahead.
      if (this.itemY - e.clientY > 26) this.tFlip = 6;
    });
    addEventListener('pointerdown', (e) => {
      const t = e.pointerType === 'touch';
      if (t !== this.touch) { this.touch = t; document.body.classList.toggle('touch', t); }
    }, true);
    if (matchMedia('(pointer: coarse)').matches) { this.touch = true; document.body.classList.add('touch'); }
  }

  private known(code: string) {
    return Object.values(this.bindings).some((b) => b.includes(code));
  }

  is(action: Action, code: string) {
    return this.bindings[action].includes(code);
  }

  private down(a: Action) {
    return this.bindings[a].some((c) => c !== '' && (this.keys.has(c) || this.taps.has(c)));
  }

  private pad() {
    return navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard') ?? null;
  }

  /** A gamepad button pressed this frame. Lets a controller work the menus. */
  padPressed(i: number) {
    const now = this.pad()?.buttons[i]?.pressed ?? false;
    const was = this.padWas[i] ?? false;
    this.padWas[i] = now;
    return now && !was;
  }

  rumble(strong: number, ms: number) {
    void this.pad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 }).catch(() => {});
  }

  read(started: boolean): Input {
    const pad = this.pad();
    const b = (i: number) => pad?.buttons[i]?.pressed ?? false;
    let steer = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    const axis = pad?.axes[0] ?? 0;
    if (Math.abs(axis) > 0.14) steer = Math.sign(axis) * Math.pow((Math.abs(axis) - 0.14) / 0.86, 1.3);
    if (b(14)) steer = -1;
    if (b(15)) steer = 1;
    if (this.stick) steer = this.stick;
    const brake = this.down('brake') || b(1) || b(6);
    const auto = this.touch || this.autoGas;
    const gas = this.down('gas') || b(0) || b(7) || (auto && !brake && (started || this.tDrift || (!this.touch && this.down('drift'))));
    const flip = this.down('flip') || b(12) || this.tFlip > 0;
    if (this.tFlip > 0) this.tFlip--;
    const input: Input = {
      steer, throttle: gas ? 1 : 0, brake: brake ? 1 : 0,
      drift: this.down('drift') || b(5) || (this.tDrift && started),
      item: this.down('item') || this.down('flip') || b(2) || b(4) || b(12) || this.tItem,
      flip, look: this.down('look') || b(3),
    };
    this.taps.clear();
    return input;
  }
}
