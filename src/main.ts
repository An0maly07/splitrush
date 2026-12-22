import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-900.css';
import './ui/style.css';
import { Sound } from './audio/sound';
import { RACERS, type RacerStyle } from './render/racers';
import { View, type Shot } from './render/view';
import { loadPaint } from './render/toon';
import { minimapPath } from './render/world';
import type { Difficulty } from './sim/bots';
import { ITEMS, ITEM_IDS } from './sim/items';
import type { GameEvent, Input } from './sim/kart';
import { angDiff } from './sim/math';
import { DT, Race } from './sim/race';
import { SPRING_HOLLOW, Track } from './sim/track';
import { stayOnRoad } from './ui/assist';
import { ACTIONS, ACTION_IDS, bind, defaults, keyName, loadBindings, type Action } from './ui/bindings';
import { say } from './ui/caller';
import { Hints } from './ui/hints';
import { FACES, ITEM_ICONS } from './ui/icons';
import { Controls } from './ui/input';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Screen = 'loading' | 'menu' | 'race' | 'paused' | 'results';

const store = {
  get(k: string) { try { return localStorage.getItem('splitrush.' + k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem('splitrush.' + k, v); } catch { /* private window */ } },
};
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const ordinal = (n: number) => ['th', 'st', 'nd', 'rd'][n > 3 ? 0 : n];
const ME = 0;

class Game {
  private readonly track = new Track(SPRING_HOLLOW);
  private readonly view = new View($<HTMLCanvasElement>('game'), this.track);
  private readonly controls = new Controls(loadBindings(store.get('keys')));
  private readonly hints = new Hints(store.get('hints'), (v) => store.set('hints', v));
  private stay = store.get('stay') === '1';
  private hintText = '';
  private coins = -1;
  private readonly sound = new Sound();
  private readonly dots: SVGCircleElement[] = [];
  private readonly map = minimapPath(this.track);
  private race!: Race;
  private field: RacerStyle[] = [];
  private screen: Screen = 'loading';
  private pick = Math.max(0, RACERS.slice(0, 4).findIndex((r) => r.id === store.get('driver')));
  private level: Difficulty = (['easy', 'normal', 'hard'] as const).find((d) => d === store.get('level')) ?? 'normal';
  private last = 0;
  private acc = 0;
  private callerT = 0;
  private wrongT = 0;
  private finishT = 0;
  private hudPlace = 0;
  private hudItem = '';
  private tableKey = '';

  constructor() {
    this.view.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.sound.setMuted(store.get('muted') === '1');
    this.buildMenu();
    this.buildSetup();
    this.buildMap();
    this.controls.onKey = (c) => this.key(c);
    addEventListener('resize', () => this.view.resize());
    const hide = () => this.screen === 'race' && !this.race.karts[ME].finished && this.setPaused(true);
    addEventListener('blur', hide);
    document.addEventListener('visibilitychange', () => document.hidden && hide());
    this.view.resize();
    this.toMenu();
    requestAnimationFrame((t) => { this.last = t; this.frame(t); });
  }

  // ---- Screens ----

  private show(s: Screen) {
    this.screen = s;
    document.body.dataset.screen = s;
    this.controls.active = s === 'race';
  }

  private setRace(bots: number) {
    const mine = RACERS[this.pick];
    const others = RACERS.filter((r) => r !== mine);
    this.field = [mine, ...others.slice(0, bots)];
    this.race = new Race(this.track, { seed: Math.floor(Math.random() * 1e9), bots, difficulty: this.level });
    this.view.setRacers(this.field);
    this.acc = 0;
  }

  private toMenu() {
    this.setRace(0);
    const k = this.race.karts[ME];
    k.put(this.track, 28, 0);
    this.sound.startMusic(112);
    this.view.cheer(ME, 1.2);
    const best = store.get('best');
    $('best').textContent = best ? `Your best race: ${clock(+best)}` : '';
    this.show('menu');
  }

  private start() {
    this.sound.unlock();
    this.setRace(7);
    this.finishT = this.wrongT = 0;
    this.coins = -1;
    this.hudPlace = 0;
    this.hudItem = this.tableKey = '';
    this.dots.forEach((d, i) => d.setAttribute('fill', this.field[i].kart));
    this.sound.startMusic(132);
    this.call(say('start'), 4);
    this.show('race');
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private setPaused(on: boolean) {
    this.show(on ? 'paused' : 'race');
    this.sound.pause(on);
    if (on) $('resume').focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  private key(code: string) {
    const { controls } = this;
    if (code === 'Escape') {
      if (document.body.classList.contains('setup')) return this.setup(false);
      if (document.body.classList.contains('help')) return this.help(false);
    }
    if (controls.is('mute', code)) this.toggleSound();
    if (controls.is('pause', code)) this.pauseKey();
    if (controls.is('reset', code) && this.screen === 'race' && this.race.time > 0) this.race.respawn(this.race.karts[ME]);
  }

  private pauseKey() {
    if (this.screen === 'race' && !this.race.karts[ME].finished) this.setPaused(true);
    else if (this.screen === 'paused') this.setPaused(false);
  }

  /** Start and A on a gamepad work the menus too. */
  private padMenus() {
    const start = this.controls.padPressed(9), a = this.controls.padPressed(0);
    if (start) this.pauseKey();
    if (!a) return;
    if (this.screen === 'paused') this.setPaused(false);
    else if (this.screen === 'menu' || this.screen === 'results') this.start();
  }

  private setup(on: boolean) {
    this.controls.capture = null;
    document.body.classList.toggle('setup', on);
    if (on) { this.paintBinds(); $('controls').scrollTop = 0; $('setupClose').focus({ preventScroll: true }); }
  }

  private buildSetup() {
    const road = $<HTMLInputElement>('optRoad'), gas = $<HTMLInputElement>('optGas');
    road.checked = this.stay;
    gas.checked = this.controls.autoGas = store.get('autogas') === '1';
    road.addEventListener('change', () => { this.stay = road.checked; store.set('stay', road.checked ? '1' : '0'); });
    gas.addEventListener('change', () => { this.controls.autoGas = gas.checked; store.set('autogas', gas.checked ? '1' : '0'); });
    $('setup').addEventListener('click', () => this.setup(true));
    $('setup2').addEventListener('click', () => this.setup(true));
    $('setupClose').addEventListener('click', () => this.setup(false));
    $('bindReset').addEventListener('click', () => this.saveBinds(defaults()));
    $('binds').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-a]');
      if (!b) return;
      this.paintBinds();
      const again = $('binds').querySelector<HTMLElement>(`[data-a="${b.dataset.a}"][data-i="${b.dataset.i}"]`)!;
      again.textContent = 'Press…';
      again.className = 'wait';
      $('bindNote').textContent = 'Press the new key now.';
      this.controls.capture = (code) => {
        bind(this.controls.bindings, b.dataset.a as Action, b.dataset.i === '1' ? 1 : 0, code);
        this.saveBinds(this.controls.bindings);
      };
    });
  }

  private saveBinds(b: typeof this.controls.bindings) {
    this.controls.bindings = b;
    this.controls.capture = null;
    store.set('keys', JSON.stringify(b));
    this.paintBinds();
  }

  private paintBinds() {
    const b = this.controls.bindings;
    const lost = ACTION_IDS.filter((a) => a !== 'mute' && a !== 'reset' && !b[a][0] && !b[a][1]);
    $('bindNote').textContent = lost.length ? `No key set for: ${lost.map((a) => ACTIONS[a][0].toLowerCase()).join(', ')}.` : 'Pick a key to change it. Gamepads work too.';
    $('binds').replaceChildren(...ACTION_IDS.map((a) => {
      const row = document.createElement('div');
      const name = document.createElement('span');
      name.textContent = ACTIONS[a][0];
      row.append(name, ...[0, 1].map((i) => {
        const k = document.createElement('button');
        k.dataset.a = a;
        k.dataset.i = String(i);
        k.textContent = keyName(b[a][i]);
        k.className = b[a][i] ? '' : 'none';
        k.setAttribute('aria-label', `${ACTIONS[a][0]}, key ${i + 1}: ${keyName(b[a][i])}`);
        return k;
      }));
      return row;
    }));
  }

  private toggleSound() {
    this.sound.setMuted(!this.sound.muted);
    store.set('muted', this.sound.muted ? '1' : '0');
    this.paintSound();
  }

  private paintSound() {
    $('sound').textContent = this.sound.muted ? 'Sound off' : 'Sound on';
    $('sound').setAttribute('aria-pressed', String(!this.sound.muted));
  }

  private help(on: boolean) {
    const b = this.controls.bindings;
    $('keys').innerHTML = ACTION_IDS.map((a) => `<dt>${b[a].filter(Boolean).map((k) => keyName(k).replace(/[<&]/g, '')).join(' or ')}</dt><dd>${ACTIONS[a][0]}</dd>`).join('');
    document.body.classList.toggle('help', on);
    if (on) { $('helpClose').focus({ preventScroll: true }); $('help').scrollTop = 0; }
  }

  private buildMenu() {
    const drivers = RACERS.slice(0, 4);
    $('drivers').innerHTML = drivers.map((r) => `<button role="radio" id="d-${r.id}">${FACES[r.character]}<span>${r.name.replace('&', '&amp;')}</span></button>`).join('');
    const levels: [Difficulty, string][] = [['easy', 'Gentle'], ['normal', 'Quick'], ['hard', 'Wild']];
    $('levels').innerHTML = levels.map(([id, n]) => `<button role="radio" id="l-${id}">${n}</button>`).join('');
    const paint = () => {
      drivers.forEach((r, i) => $('d-' + r.id).setAttribute('aria-checked', String(i === this.pick)));
      levels.forEach(([id]) => $('l-' + id).setAttribute('aria-checked', String(id === this.level)));
      $('tag').textContent = drivers[this.pick].tag;
    };
    drivers.forEach((r, i) => $('d-' + r.id).addEventListener('click', () => {
      this.pick = i;
      store.set('driver', r.id);
      this.sound.unlock();
      this.toMenu();
      this.sound.speak(r.character, 'happy');
      paint();
    }));
    levels.forEach(([id]) => $('l-' + id).addEventListener('click', () => { this.level = id; store.set('level', id); this.sound.unlock(); this.sound.click(); paint(); }));
    paint();
    this.paintSound();
    const on = (id: string, f: () => void) => $(id).addEventListener('click', () => { this.sound.unlock(); this.sound.click(); f(); });
    on('go', () => this.start());
    on('again', () => this.start());
    on('restart', () => { this.sound.pause(false); this.start(); });
    on('home', () => this.toMenu());
    on('quit', () => { this.sound.pause(false); this.toMenu(); });
    on('resume', () => this.setPaused(false));
    on('sound', () => this.toggleSound());
    on('how', () => this.help(true));
    on('helpClose', () => this.help(false));
    $('pauseBtn').addEventListener('click', () => !this.race.karts[ME].finished && this.setPaused(true));
    const tips = [
      'Hold drift while turning. Sparks go teal, tangerine, then lilac. Let go for a bigger boost each time.',
      'Tap drift in the air for a trick, and land with a boost.',
      'Karts bounce when they land hard. Hold drift as you touch down to stick the landing and slide.',
      'Tap the brake in a bend to tuck the nose in.',
      'Start holding the gas just as the countdown reaches 1.',
      'Fizz drops raise your top speed, up to 10. A bonk costs you 3.',
      'Tuck in behind a kart to catch its slipstream.',
      'The sandy shortcut after the log tunnel is slow going, unless you are boosting.',
    ];
    $('tips').innerHTML = tips.map((t) => `<li>${t}</li>`).join('');
    $('itemList').innerHTML = ITEM_IDS.map((i) => `<li>${ITEM_ICONS[i]}<span>${ITEMS[i].name}: ${ITEMS[i].tip.toLowerCase()}</span></li>`).join('');
  }

  private buildMap() {
    const svg = $('map');
    const [a, b] = [this.track.main.at(0), this.track.main.at(0)];
    const p = this.map.map(a.x + a.rx * 30, a.z + a.rz * 30), q = this.map.map(b.x - b.rx * 30, b.z - b.rz * 30);
    svg.innerHTML = `<path d="${this.map.d}" stroke="#2B2D6E" stroke-width="13"/><path d="${this.map.d}" stroke="#FFF8E7" stroke-width="7"/><path d="M${p}L${q}" stroke="#FF6B6B" stroke-width="4"/>`;
    for (let i = 7; i >= 0; i--) {
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('r', i === ME ? '6' : '4');
      c.setAttribute('stroke', '#2B2D6E');
      c.setAttribute('stroke-width', i === ME ? '3' : '2');
      svg.append(c);
      this.dots[i] = c;
    }
  }

  // ---- Every frame ----

  private frame = (now: number) => {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.tick(dt);
    if (this.screen === 'race' && this.view.watchSpeed(dt)) this.view.setQuality('low');
  };

  tick(dt: number) {
    this.padMenus();
    const running = this.screen === 'race' || this.screen === 'results';
    if (running) {
      const input = this.controls.read(this.race.time >= 0);
      if (this.stay) input.steer = stayOnRoad(this.race.karts[ME], this.track, input.steer);
      this.acc += dt;
      const inputs = new Map<number, Input>([[ME, input]]);
      while (this.acc >= DT) {
        this.acc -= DT;
        this.race.step(inputs);
        for (const e of this.race.events.splice(0)) this.on(e);
      }
    }
    const me = this.race.karts[ME];
    let shot: Shot = 'race';
    if (this.screen === 'menu') shot = 'garage';
    else if (me.finished) shot = 'finish';
    else if (this.race.time < -2.1) shot = 'intro';
    else if (me.look) shot = 'back';
    this.view.draw(this.race, running ? this.acc / DT : 1, this.screen === 'paused' ? 0 : dt, ME, shot);

    this.sound.drive(this.screen === 'race' && !me.finished, this.race.time < 0 ? 4 : me.speed, me.boost > 0, me.drift !== 0 && me.grounded, me.tier);
    this.sound.update();
    $('rush').classList.toggle('on', this.screen === 'race' && me.boost > 0 && !me.finished);
    if (running) this.hud(dt);
  }

  private on(e: GameEvent) {
    const me = this.race.karts[ME];
    this.view.handle(e, this.race, ME);
    this.sound.handle(e, ME, this.field[ME].character, (id) => {
      const k = this.race.karts[id];
      return Math.max(0, 1 - Math.hypot(k.x - me.x, k.z - me.z) / 45);
    });
    if (e.type === 'count') return this.shout(e.n === 0 ? 'Rush!' : String(e.n));
    if (e.type === 'bump' && e.other === ME) this.controls.rumble(0.4, 90);
    if (e.kart !== ME) return;
    if (e.type === 'useItem') this.hints.used();
    const buzz = { hit: 1, wall: 0.7, land: 0.4, boing: 0.6, launch: 0.8, driftBoost: 0.5, pad: 0.5, bump: 0.4 }[e.type as string];
    if (buzz) this.controls.rumble(buzz, 60 + buzz * 160);
    if (e.type === 'lap') {
      const final = e.lap === this.race.laps;
      this.shout(final ? 'Final lap!' : `Lap ${e.lap}`);
      if (final) { this.sound.bpm = 156; this.call(say('last')); }
    } else if (e.type === 'startBoost') this.call('Perfect start!', 2);
    else if (e.type === 'startStall') this.call('Too many revs! The engine flooded.', 2.5);
    else if (e.type === 'hit') this.call(say('hit'));
    else if (e.type === 'rescue') this.call('Up, up and out you go, mind the edge now, take it slow!');
    else if (e.type === 'launch' && this.callerT <= 0) this.call('Over the canyon, look at that, hold on tightly to your hat!');
    else if (e.type === 'overtake' && !me.finished) {
      if (e.place === 1) this.call(say('lead'));
      else if (this.callerT <= 0 && Math.random() < 0.3) this.call(say('climb'));
    } else if (e.type === 'finish') {
      this.shout('Finish!', true);
      this.race.autopilot(ME);
      this.finishT = 2.6;
      const best = +(store.get('best') ?? Infinity);
      if (me.finished < best) store.set('best', String(me.finished));
      $('rhyme').textContent = say(e.place === 1 ? 'win' : e.place <= 3 ? 'podium' : 'rest');
      $('verdict').textContent = e.place === 1 ? 'You won!' : `You came ${e.place}${ordinal(e.place)}`;
      this.sound.bpm = 118;
    }
  }

  private shout(text: string, hold = false) {
    const el = $('big');
    el.textContent = text;
    el.className = '';
    void el.offsetWidth;
    el.className = hold ? 'hold' : 'show';
  }

  private call(text: string, seconds = 3.6) {
    $('caller').textContent = text;
    $('caller').classList.add('on');
    this.callerT = seconds;
  }

  private hud(dt: number) {
    const me = this.race.karts[ME];
    if (this.callerT > 0 && (this.callerT -= dt) <= 0) $('caller').classList.remove('on');
    if (this.finishT > 0 && (this.finishT -= dt) <= 0) this.show('results');
    if (this.screen === 'results') return this.results();

    if (me.place !== this.hudPlace) {
      const el = $('place');
      const up = me.place < this.hudPlace;
      this.hudPlace = me.place;
      el.children[0].textContent = String(me.place);
      el.children[1].textContent = ordinal(me.place);
      el.classList.remove('up');
      if (up) { void el.offsetWidth; el.classList.add('up'); }
    }
    const laps = $('laps');
    laps.children[1].textContent = String(Math.min(this.race.laps, Math.max(1, me.lap)));
    laps.children[3].textContent = clock(me.finished || Math.max(0, this.race.time));

    const rolling = me.roulette > 0;
    const shown = rolling ? ITEM_IDS[Math.floor(me.roulette * 14) % 6] : me.item ?? '';
    const key = shown + rolling;
    if (key !== this.hudItem) {
      this.hudItem = key;
      $('icon').innerHTML = shown ? ITEM_ICONS[shown] : '';
      $('item').className = rolling ? 'spin' : shown ? 'full' : '';
      $('itemName').textContent = shown && !rolling ? ITEMS[shown].name : '';
    }

    if (me.coins !== this.coins) {
      const el = $('fizz');
      el.className = me.coins >= 10 ? 'full' : '';
      if (me.coins > this.coins && this.coins >= 0) { void el.offsetWidth; el.classList.add('got'); }
      this.coins = me.coins;
      el.lastElementChild!.textContent = String(me.coins);
    }
    const hint = me.finished ? '' : this.hints.update(this.race, ME, this.controls.bindings, this.controls.touch, dt);
    if (hint !== this.hintText) {
      this.hintText = hint;
      if (hint) $('hint').innerHTML = hint;
      $('hint').classList.toggle('on', !!hint);
    }

    for (const k of this.race.karts) {
      const [x, y] = this.map.map(k.x, k.z);
      this.dots[k.id].setAttribute('cx', x.toFixed(1));
      this.dots[k.id].setAttribute('cy', y.toFixed(1));
    }
    const p = this.track.main.at(me.spot.s);
    const wrong = me.spot.surface !== 'cut' && me.speed > 5 && Math.abs(angDiff(Math.atan2(p.tx, p.tz), me.dir)) > 2 && me.spin <= 0;
    this.wrongT = wrong ? this.wrongT + dt : 0;
    $('wrong').classList.toggle('on', this.wrongT > 0.7);
  }

  private results() {
    const rows = this.race.standings;
    const key = rows.map((k) => k.id + ':' + (k.finished > 0)).join();
    if (key === this.tableKey) return;
    this.tableKey = key;
    $('table').innerHTML = rows.map((k) => {
      const r = this.field[k.id];
      return `<li class="${k.id === ME ? 'me' : ''}"><span>${k.place}</span><i style="background:${r.kart}"></i><span>${r.name.replace('&', '&amp;')}${k.bot ? '<em>Bot</em>' : ''}</span><time>${k.finished ? clock(k.finished) : 'racing'}</time></li>`;
    }).join('');
  }
}

async function boot() {
  try {
    await Promise.race([
      Promise.all([document.fonts.load('40px "Lilita One"'), document.fonts.load('700 17px Nunito')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch { /* fall back to system fonts */ }
  // Let the loading screen paint before the heavy work.
  await new Promise((r) => setTimeout(r, 40));
  try {
    await loadPaint(8);
    const game = new Game();
    if (import.meta.env.DEV) Object.assign(window, { rushGame: game });
  } catch (err) {
    console.error(err);
    $('loading').lastElementChild!.textContent = 'This browser could not start 3D graphics. Try updating it, or turn on hardware acceleration.';
  }
}
void boot();
