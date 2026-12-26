import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-900.css';
import './ui/style.css';
import { Sound } from './audio/sound';
import { RACERS, type RacerStyle } from './render/racers';
import { View, type Shot } from './render/view';
import { loadSurfaces } from './render/surfaces';
import { groundOf, useLook } from './render/looks';
import { minimapPath } from './render/world';
import { ITEMS, ITEM_IDS } from './sim/items';
import { POWERS, TUNE, type GameEvent, type Input, type Power } from './sim/kart';
import { angDiff } from './sim/math';
import { DT, Race } from './sim/race';
import { MAPS } from './sim/maps';
import { Track } from './sim/track';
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
/** The map picked last time. Picking another one loads the page again. */
const MAP = MAPS.find((m) => m.id === store.get('map')) ?? MAPS[0];

class Game {
  private readonly track = new Track(MAP);
  private readonly view = new View($<HTMLCanvasElement>('game'), this.track);
  private readonly controls = new Controls(loadBindings(store.get('keys')));
  private readonly hints = new Hints(store.get('hints'), (v) => store.set('hints', v));
  private stay = store.get('stay') === '1';
  private hintText = '';
  private throttle = 0;
  private readonly sound = new Sound();
  private readonly dots: SVGCircleElement[] = [];
  private readonly map = minimapPath(this.track);
  private race!: Race;
  private field: RacerStyle[] = [];
  private screen: Screen = 'loading';
  private pick = Math.max(0, RACERS.slice(0, 4).findIndex((r) => r.id === store.get('driver')));
  private power: Power = POWERS.find((p) => String(p) === store.get('power')) ?? 150;
  private last = 0;
  private acc = 0;
  private callerT = 0;
  private wrongT = 0;
  private strayT = 0;
  /** Driving around freely instead of racing. */
  private roaming = false;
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

  prepare() {
    return this.view.prepare(RACERS);
  }

  private setRace(bots: number, roam = false) {
    this.roaming = roam;
    document.body.classList.toggle('roam', roam);
    const mine = RACERS[this.pick];
    const others = RACERS.filter((r) => r !== mine);
    this.field = [mine, ...others.slice(0, bots)];
    this.race = new Race(this.track, { seed: Math.floor(Math.random() * 1e9), bots, power: this.power, roam });
    this.view.setRacers(this.field);
    this.acc = 0;
  }

  private toMenu() {
    this.setRace(0);
    const k = this.race.karts[ME];
    k.put(this.track, 28, 0);
    this.sound.playMusic('menu');
    this.view.cheer(ME, 1.2);
    this.paintBest();
    this.show('menu');
  }

  /** Each horsepower keeps its own best time. */
  private get bestKey() {
    return MAP === MAPS[0] ? `best.v4.${this.power}` : `best.v4.${MAP.id}.${this.power}`;
  }

  private paintBest() {
    const best = store.get(this.bestKey);
    $('best').textContent = best ? `Your best on ${MAP.name} at ${this.power} horsepower: ${clock(+best)}` : '';
  }

  private start(roam = false) {
    this.sound.unlock();
    this.setRace(roam ? 0 : 7, roam);
    this.finishT = this.wrongT = this.strayT = 0;
    this.hudPlace = 0;
    this.hudItem = this.tableKey = '';
    this.dots.forEach((d, i) => {
      d.style.display = this.field[i] ? '' : 'none';
      if (this.field[i]) d.setAttribute('fill', this.field[i].kart);
    });
    this.sound.playMusic(roam ? 'explore' : 'race');
    this.call(roam ? 'No race, no rush, no finishing line. Go where you like and take your time!' : say('start'), 4);
    this.show('race');
    (document.activeElement as HTMLElement | null)?.blur();
  }

  private setPaused(on: boolean) {
    this.show(on ? 'paused' : 'race');
    this.sound.pause(on);
    if (on) $('song').textContent = this.sound.song && `Now playing: ${this.sound.song}`;
    if (on) $('rate').textContent = `Drawing ${this.view.fps} frames a second in ${this.view.quality} quality.`;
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
    $('go').textContent = `Race ${MAP.name}`;
    $('maps').innerHTML = MAPS.map((m) => `<button role="radio" id="m-${m.id}" aria-checked="${m === MAP}"><i style="background:${groundOf(m.id)}"></i>${m.name}</button>`).join('');
    for (const m of MAPS) $('m-' + m.id).addEventListener('click', () => {
      if (m === MAP) return;
      store.set('map', m.id);
      if (store.get('map') === m.id) location.reload();
    });
    $('laps').querySelector('i')!.textContent = `/${MAP.laps}`;
    $('levels').innerHTML = POWERS.map((p) => `<button role="radio" id="l-${p}">${p}</button>`).join('');
    const paint = () => {
      drivers.forEach((r, i) => $('d-' + r.id).setAttribute('aria-checked', String(i === this.pick)));
      POWERS.forEach((p) => $('l-' + p).setAttribute('aria-checked', String(p === this.power)));
      this.paintBest();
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
    POWERS.forEach((p) => $('l-' + p).addEventListener('click', () => { this.power = p; store.set('power', String(p)); this.sound.unlock(); this.sound.click(); paint(); }));
    paint();
    this.paintSound();
    const on = (id: string, f: () => void) => $(id).addEventListener('click', () => { this.sound.unlock(); this.sound.click(); f(); });
    on('go', () => this.start());
    on('roam', () => this.start(true));
    on('back', () => this.race.respawn(this.race.karts[ME]));
    on('again', () => this.start());
    on('restart', () => { this.sound.pause(false); this.start(this.roaming); });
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
      'A drift follows the bend by itself. Steer in to cut closer, or steer out to run wide.',
      'Hold drift and a direction as you land to slide straight into the next bend.',
      'Tap the brake in a bend to tuck the nose in.',
      'Start holding the gas just as the countdown reaches 1.',
      'Tuck in behind a kart to catch its slipstream.',
      'Hit a wandering or rolling obstacle while you are boosting and it goes flying. Big stompers never do.',
      'Drive or fly through the big rings for a boost. Rings out in the fields mark a second way round.',
      'You can leave the road anywhere. Grass is slow, sandy tracks and lakes are quicker, and a boost ignores all of it.',
      'A coral ring on the road means something is about to land there, or burst.',
    ];
    $('tips').innerHTML = tips.map((t) => `<li>${t}</li>`).join('');
    $('itemList').innerHTML = ITEM_IDS.map((i) => `<li>${ITEM_ICONS[i]}<span>${ITEMS[i].name}: ${ITEMS[i].tip.toLowerCase()}</span></li>`).join('');
  }

  private buildMap() {
    const svg = $('map');
    const [a, b] = [this.track.main.at(0), this.track.main.at(0)];
    const p = this.map.map(a.x + a.rx * 42, a.z + a.rz * 42), q = this.map.map(b.x - b.rx * 42, b.z - b.rz * 42);
    const { over, land, d } = this.map;
    svg.innerHTML = `<image href="${land}" x="${-over}" y="${-over}" width="${100 + over * 2}" height="${100 + over * 2}"/><path d="${d}" stroke="#2B2D6E" stroke-width="6"/><path d="${d}" stroke="#FFF8E7" stroke-width="3"/><path d="M${p}L${q}" stroke="#FF6B6B" stroke-width="3"/>`;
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
      this.throttle = input.throttle;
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

    if (this.screen !== 'paused') this.sound.drive({
      on: this.screen === 'race' && !me.finished, speed: me.effort, throttle: this.throttle, boost: me.boost > 0,
      drifting: me.drift !== 0 && me.grounded, tier: me.tier, grounded: me.grounded, surface: me.spot.surface, waiting: this.race.time < 0,
    }, this.nearestRival(), dt);
    const racing = this.screen === 'race' && !me.finished;
    $('rush').classList.toggle('on', racing && me.boost > 0);
    $('rush').classList.toggle('wind', racing && me.boost <= 0 && me.effort > TUNE.topSpeed * 0.9);
    if (running) this.hud(dt);
  }

  /** How loud another kart is from here, and on which side. */
  private hear(id: number) {
    const me = this.race.karts[ME], k = this.race.karts[id];
    const x = k.x - me.x, z = k.z - me.z, d = Math.hypot(x, z);
    return { near: Math.max(0, 1 - d / 55), pan: ((z * Math.sin(me.yaw) - x * Math.cos(me.yaw)) / Math.max(d, 6)) * 0.7 };
  }

  private nearestRival() {
    const me = this.race.karts[ME];
    let best = null, near = 0;
    for (const k of this.race.karts) {
      if (k.id === ME) continue;
      const at = this.hear(k.id);
      if (at.near <= near) continue;
      near = at.near;
      const ahead = (k.x - me.x) * Math.sin(me.yaw) + (k.z - me.z) * Math.cos(me.yaw);
      best = { ...at, speed: k.effort, closing: (me.speed - k.speed) * Math.sign(ahead) };
    }
    return best;
  }

  private on(e: GameEvent) {
    const me = this.race.karts[ME];
    this.view.handle(e, this.race, ME);
    this.sound.handle(e, ME, (id) => this.field[id].character, (id) => this.hear(id));
    if (e.type === 'count') return this.shout(e.n === 0 ? 'Rush!' : String(e.n));
    if (e.type === 'bump' && e.other === ME) this.controls.rumble(0.4, 90);
    if (e.kart !== ME) return;
    if (e.type === 'useItem') this.hints.used();
    const buzz = { hit: 1, smash: 0.7, wall: 0.7, land: 0.4, boing: 0.6, launch: 0.8, driftBoost: 0.5, pad: 0.5, bump: 0.4 }[e.type as string];
    if (buzz) this.controls.rumble(buzz, 60 + buzz * 160);
    if (e.type === 'lap') {
      const final = e.lap === this.race.laps;
      this.shout(final ? 'Final lap!' : `Lap ${e.lap}`);
      this.sound.lap(final);
      if (final) this.call(say('last'));
    } else if (e.type === 'startBoost') this.call('Perfect start!', 2);
    else if (e.type === 'startStall') this.call('Too many revs! The engine flooded.', 2.5);
    else if (e.type === 'hit') this.call(say('hit'));
    else if (e.type === 'smash') this.call('Smash! Out of the way, a boosting kart is here to play!', 2.5);
    else if (e.type === 'skipped') this.call('You skipped a big bit! Back you fly, to give that stretch another try.', 4.5);
    else if (e.type === 'rescue') { if (this.callerT < 4) this.call('Up, up and out you go, mind the edge now, take it slow!'); }
    else if (e.type === 'launch' && this.callerT <= 0) this.call('Over the canyon, look at that, hold on tightly to your hat!');
    else if (e.type === 'overtake' && !me.finished) {
      if (e.place === 1) this.call(say('lead'));
      else if (this.callerT <= 0 && Math.random() < 0.3) this.call(say('climb'));
    } else if (e.type === 'finish') {
      this.shout('Finish!', true);
      this.race.autopilot(ME);
      this.finishT = 2.6;
      const best = +(store.get(this.bestKey) ?? Infinity);
      if (me.finished < best) store.set(this.bestKey, String(me.finished));
      $('rhyme').textContent = say(e.place === 1 ? 'win' : e.place <= 3 ? 'podium' : 'rest');
      $('verdict').textContent = e.place === 1 ? 'You won!' : `You came ${e.place}${ordinal(e.place)}`;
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
    if (this.finishT > 0 && (this.finishT -= dt) <= 0) { this.show('results'); this.sound.playMusic('menu'); }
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
    const wrong = !this.roaming && me.spot.off < 4 && me.speed > 5 && Math.abs(angDiff(Math.atan2(p.tx, p.tz), me.dir)) > 2 && me.spin <= 0;
    // Far from the road in a race: offer the way back.
    this.strayT = !this.roaming && !me.finished && me.spot.off > 45 && me.spot.surface !== 'lane' && this.race.time > 0 ? this.strayT + dt : 0;
    $('back').classList.toggle('on', this.strayT > 2.5);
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
    useLook(MAP.id);
    await loadSurfaces(8);
    const game = new Game();
    if (import.meta.env.DEV) Object.assign(window, { rushGame: game });
    // Make the other racers while the menu is up, so that a race starts at once.
    const more = () => { if (game.prepare()) setTimeout(more, 180); };
    setTimeout(more, 600);
  } catch (err) {
    console.error(err);
    $('loading').lastElementChild!.textContent = 'This browser could not start 3D graphics. Try updating it, or turn on hardware acceleration.';
  }
}
void boot();
