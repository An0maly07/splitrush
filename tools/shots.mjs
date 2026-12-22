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
await page.waitForFunction('window.rushGame', { timeout: 120000 });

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
    k.put(g.track, d, 0); k.speed = 28; k.dist = keep; g.view.cut();
    new Function('g', 'k', code)(g, k);
  }, s, setup);
  await run(sec);
  await shot(name);
};
await at('shortcut', 610, 0.2);
await at('path', 655, 0.1, 'const p = g.track.cut.at(48); k.x = k.px = p.x; k.y = k.py = p.y; k.z = k.pz = p.z; k.dir = k.yaw = k.pyaw = Math.atan2(p.tx, p.tz); k.spot = g.track.locate(k.x, k.z); k.speed = 5;');
await at('ramp', 576, 0.2);
await at('items', 470, -9, 'k.shield = 6; const p = g.track.place(491, 3); g.race.jellies.push({ id: 5, ...p, s: 491, l: 3, owner: 3, age: 2 }); const q = g.track.place(488, -3); g.race.swirls.push({ id: 6, x: q.x, y: q.y, z: q.z, px: q.x, pz: q.z, s: 488, l: -3, owner: 0, target: -1, age: 0.5, hint: -1 });');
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
if (want('results')) { await run(110); await page.evaluate(() => window.rushGame.tick(0.05)); await shot('results'); }
if (process.env.EVAL) console.log(JSON.stringify(await page.evaluate(process.env.EVAL)));
await browser.close();
