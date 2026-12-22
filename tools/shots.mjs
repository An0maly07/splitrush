// Takes screenshots of the running dev server: node tools/shots.mjs outDir [name ...]
// Start `npm run dev` first. Set CHROME to the path of a Chrome or Chromium binary.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'shots';
const only = process.argv.slice(3);
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.setViewport({ width: 1120, height: 640 });
await page.evaluateOnNewDocument(() => {
  const raf = window.requestAnimationFrame;
  let left = 4;
  // Freeze the game's own loop after start-up. Frames are stepped by hand.
  window.requestAnimationFrame = (f) => (left-- > 0 ? raf(f) : 0);
});
await page.goto(process.env.URL ?? 'http://localhost:5173/', { waitUntil: 'load' });
await page.waitForFunction('window.rushGame', { timeout: 60000, polling: 200 });

const shot = async (name) => { await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 80 }); console.log(name); };
/** Runs the race without drawing, then draws a few frames so the camera settles. */
const run = (seconds) => page.evaluate((sec) => {
  const g = window.rushGame, draw = g.view.draw;
  g.race.autopilot(0);
  g.view.draw = () => {};
  for (let t = 0; t < sec - 0.1; t += 1 / 60) g.tick(1 / 60);
  g.view.draw = function (...a) { this.renderer.render = () => {}; draw.apply(this, a); delete this.renderer.render; };
  g.view.draw = draw;
  const r = g.view.renderer, real = r.render;
  r.render = () => {};
  for (let i = 0; i < 40; i++) g.tick(1 / 60);
  r.render = real;
  g.tick(1 / 60);
  const k = g.race.karts[0];
  return { t: g.race.time, s: k.spot.s, place: k.place, lap: k.lap, calls: r.info.render.calls, tris: r.info.render.triangles };
}, seconds);
const want = (n) => !only.length || only.includes(n);

if (want('menu')) {
  for (const d of ['pip', 'grumbleboot', 'twigtuck', 'nana']) {
    await page.click('#d-' + d);
    await page.evaluate(() => { for (let i = 0; i < 3; i++) window.rushGame.tick(0.05); });
    await shot('menu-' + d);
  }
  await page.click('#d-pip');
}
await page.click('#go');
await page.evaluate(() => window.dispatchEvent(new Event('focus')));
const stops = [['intro', 0.2], ['grid', 2], ['early', 5], ['bend', 6], ['mid', 7], ['cut', 9], ['late', 8], ['lap', 14]];
for (const [name, sec] of stops) {
  const info = await run(sec);
  if (want(name)) { console.log(JSON.stringify(info)); await shot(name); }
}
/** Drops the player at a spot on the lap and drives on for a moment. */
const at = async (name, s, sec, setup = '') => {
  if (!want(name)) return;
  await page.evaluate((d, code) => {
    const g = window.rushGame, k = g.race.karts[0], keep = k.dist;
    k.put(g.track, d, 0); k.speed = 38; k.dist = keep; g.view.cut();
    new Function('g', 'k', code)(g, k);
  }, s, setup);
  await run(sec);
  await shot(name);
};
await at('ramp', 160, 0.2);
await at('lake', 706, 0.6);
await at('bridge', 846, 0.3);
await at('village', 1051, 0.4);
await at('climb', 1356, 0.6);
await at('peak', 1766, 0.5);
await at('pass', 2016, 0.4);
await at('canyon', 2176, 0.2);
await at('fly', 2226, 1.2);
await at('boings', 2456, 0.2);
await at('tunnel', 2656, 0.2);
await at('inside', 2716, 0.2);
await at('over', 2916, 0.4);
await at('under', 3856, 0.3);
await at('ripples', 3956, 0.4);
await at('valley', 4390, 0.4);
await at('hairpin', 4970, 0.4);
await at('home', 5170, 0.4);
await at('items', 1086, -9, 'k.shield = 6; const p = g.track.place(1107, 3); g.race.jellies.push({ id: 5, ...p, s: 1107, l: 3, owner: 3, age: 2, fly: 0, from: [0, 0, 0] }); const q = g.track.place(1104, -3); g.race.swirls.push({ id: 6, x: q.x, y: q.y, z: q.z, px: q.x, pz: q.z, s: 1104, l: -3, owner: 0, target: -1, age: 0.5, way: 1 });');
/** Out in the open: a place, a heading and a speed. */
const field = async (name, x, z, yaw, ticks = 20) => {
  if (!want(name)) return;
  await page.evaluate((x, z, yaw, n) => {
    const g = window.rushGame;
    g.start(true);
    const k = g.race.karts[0], L = g.track.land;
    k.spot = g.track.locate(x, z); k.x = k.px = x; k.z = k.pz = z; k.y = k.py = k.spot.y; k.dir = k.yaw = k.pyaw = yaw; k.speed = 26; g.view.cut();
    g.controls.read = () => ({ steer: 0, throttle: 1, brake: 0, drift: false, item: false, flip: false, look: false });
    const r = g.view.renderer, real = r.render;
    r.render = () => {};
    for (let i = 0; i < n; i++) g.tick(1 / 60);
    r.render = real;
    g.tick(1 / 60);
  }, x, z, yaw, ticks);
  await shot(name);
};
await field('beacon', 230, 296, 1.2);
await field('beach', 250, 640, 1.9, 60);
await field('mill', 100, 150, 1.1);
await field('coast', 566, -560, 3.0);
await field('summit', 1306, 470, -2.0);
await field('jump', 801, 306, 1.3, 60);
await field('water', 330, 600, 1.4, 60);
await field('ravine', 916, 60, 1.5, 5);
// Poses worth checking after a physics change: sliding, flying and landing.
const steer = async (name, s, ticks, code) => {
  if (!want(name)) return;
  await page.evaluate((d, n, c) => {
    const g = window.rushGame, k = g.race.karts[0];
    g.race.bots.delete(0);
    k.put(g.track, d, 0); k.speed = 38; g.view.cut();
    const f = new Function('i', 'k', c), r = g.view.renderer, real = r.render;
    g.controls.read = () => ({ steer: 0, throttle: 1, brake: 0, drift: false, item: false, flip: false, look: false, ...f(g.i = (g.i ?? 0) + 1, k) });
    g.i = 0;
    r.render = () => {};
    for (let i = 0; i < n; i++) g.tick(1 / 60);
    r.render = real;
    g.tick(1 / 60);
  }, s, ticks, code);
  await shot(name);
};
await steer('drift', 1766, 75, 'return { steer: -0.9, drift: true };');
await steer('boing', 2462, 38, 'k.x += 0; return { steer: i < 10 ? -0.5 : 0 };');
await steer('hopping', 4700, 9, 'return { drift: i > 2 };');
await steer('leap', 166, 56, 'return {};');
if (want('top')) {
  await page.evaluate(() => {
    const v = window.rushGame.view, c = v.camera;
    c.position.set(540, 1250, -1150); c.lookAt(540, 0, 60); c.fov = 58; c.far = 8000; c.updateProjectionMatrix();
    v.scene.fog.near = 5000; v.scene.fog.far = 9000;
    v.world.group.traverse((o) => { if (o.userData.reach) o.visible = true; });
    v.renderer.render(v.scene, c);
  });
  await shot('top');
}
if (want('help')) { await page.evaluate(() => { window.rushGame.setPaused(true); }); await shot('paused'); await page.evaluate(() => window.rushGame.help(true)); await shot('help'); await page.evaluate(() => { window.rushGame.help(false); window.rushGame.setPaused(false); }); }
if (want('phone')) {
  await page.evaluate(() => document.body.classList.add('touch'));
  for (const [n, w, h] of [['phone-wide', 780, 360], ['phone-tall', 390, 780]]) {
    await page.setViewport({ width: w, height: h });
    await page.evaluate(() => { window.rushGame.view.resize(); for (let i = 0; i < 2; i++) window.rushGame.tick(1 / 60); });
    await shot(n);
    await page.evaluate(() => { window.rushGame.toMenu(); window.rushGame.tick(0.05); });
    await shot(n + '-menu');
    await page.evaluate(() => { window.rushGame.start(); });
    await run(8);
  }
  await page.setViewport({ width: 1120, height: 640 });
}
if (want('results')) {
  await page.evaluate(() => { window.rushGame.race.autopilot(0); });
  for (let i = 0; i < 12 && await page.evaluate(() => window.rushGame.screen !== 'results'); i++) await run(20);
  await shot('results');
}
if (process.env.EVAL) console.log(JSON.stringify(await page.evaluate(process.env.EVAL)));
await browser.close();
