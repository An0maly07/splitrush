/** Everything a key can do, with its two default keys. */
export const ACTIONS = {
  gas: ['Accelerate', 'KeyW', 'ArrowUp'],
  brake: ['Brake and reverse', 'KeyS', 'ArrowDown'],
  left: ['Steer left', 'KeyA', 'ArrowLeft'],
  right: ['Steer right', 'KeyD', 'ArrowRight'],
  drift: ['Hop and drift', 'Space', 'ShiftLeft'],
  item: ['Use item', 'KeyE', 'KeyX'],
  flip: ['Throw item the other way', 'KeyF', 'KeyZ'],
  look: ['Look behind', 'KeyQ', 'KeyC'],
  reset: ['Back to the road', 'KeyR', ''],
  pause: ['Pause', 'KeyP', 'Escape'],
  mute: ['Sound on or off', 'KeyM', ''],
} as const;
export type Action = keyof typeof ACTIONS;
export const ACTION_IDS = Object.keys(ACTIONS) as Action[];
export type Bindings = Record<Action, [string, string]>;

export const defaults = (): Bindings => Object.fromEntries(ACTION_IDS.map((a) => [a, [ACTIONS[a][1], ACTIONS[a][2]]])) as Bindings;

export function loadBindings(saved: string | null): Bindings {
  const b = defaults();
  try {
    const old = JSON.parse(saved ?? '{}') as Partial<Bindings>;
    for (const a of ACTION_IDS) {
      const v = old[a];
      if (Array.isArray(v) && v.length === 2 && v.every((k) => typeof k === 'string')) b[a] = [v[0], v[1]];
    }
  } catch { /* fall back to the defaults */ }
  return b;
}

/** Gives a key to one action and takes it away from any other. */
export function bind(b: Bindings, action: Action, slot: 0 | 1, code: string) {
  for (const a of ACTION_IDS) for (const i of [0, 1] as const) if (b[a][i] === code) b[a][i] = '';
  b[action][slot] = code;
}

const NAMES: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right Shift',
  ControlLeft: 'Ctrl', ControlRight: 'Right Ctrl', AltLeft: 'Alt', AltRight: 'Right Alt', MetaLeft: 'Cmd', MetaRight: 'Right Cmd',
  Escape: 'Esc', Enter: 'Enter', Tab: 'Tab', Backspace: 'Delete', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', CapsLock: 'Caps',
};
export const keyName = (code: string) => (code ? NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ') : 'None');
