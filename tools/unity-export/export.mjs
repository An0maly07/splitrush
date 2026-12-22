// Copies the island, karts, characters, icons and textures of the browser game into unity/Assets/Art:
//   node tools/unity-export/export.mjs
// The models are made by code in src/render, so this runs the game and saves what that code built.
// Set CHROME to the path of a Chrome or Chromium binary.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const art = join(root, 'unity/Assets/Art');
for (const d of ['Resources/Loops', 'Textures', 'Icons']) mkdirSync(join(art, d), { recursive: true });

const server = await createServer({ root, server: { port: 5199 }, logLevel: 'error' });
await server.listen();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log(m.text()); });
  await page.evaluateOnNewDocument(() => {
    const raf = window.requestAnimationFrame;
    let left = 3;
    window.requestAnimationFrame = (f) => (left-- > 0 ? raf(f) : 0);
  });
  await page.goto('http://localhost:5199/', { waitUntil: 'load' });
  await page.waitForFunction('window.rushGame', { timeout: 60000, polling: 200 });
  await page.addScriptTag({ type: 'module', url: '/tools/unity-export/page.js' });
  await page.waitForFunction('window.rushExport', { timeout: 120000, polling: 100 });
  const done = await page.evaluate(() => window.rushExport.run());

  let blob = '';
  for (let i = 0; i < done.size; i += 1 << 22) blob += await page.evaluate((a, b) => window.rushExport.part(a, b), i, i + (1 << 22));
  // Parts arrive as base64, each padded on its own.
  const body = Buffer.concat(blob.split('|').filter(Boolean).map((t) => Buffer.from(t, 'base64')));
  const head = Buffer.from(JSON.stringify(done.head));
  const size = Buffer.alloc(4);
  size.writeInt32LE(head.length);
  const packed = gzipSync(Buffer.concat([size, head, body]), { level: 9 });
  writeFileSync(join(art, 'World.bytes'), packed);
  const by = '// Written by tools/unity-export from src/render/surfaces.ts and sky.ts. Do not change it by hand.\n';
  writeFileSync(join(root, 'unity/Assets/Shaders/Kinds.hlsl'), by + done.names);
  writeFileSync(join(root, 'unity/Assets/Scripts/World/Kinds.cs'), by + done.tables);
  for (const [name, url] of Object.entries(done.pictures)) writeFileSync(join(art, name), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  const { meshes, materials, statics, groups, rigs } = done.head;
  console.log(`${meshes.length} meshes, ${meshes.reduce((n, m) => n + m.verts, 0)} points, ${materials.length} materials, ${statics.length} objects, ${groups.length} groups with ${groups.reduce((n, g) => n + g.count, 0)} copies, ${rigs.length} racers`);
  console.log(`World.bytes ${(packed.length / 1e6).toFixed(2)} MB (${(body.length / 1e6).toFixed(1)} MB unpacked), ${Object.keys(done.pictures).length} pictures`);
} finally {
  await browser.close();
  await server.close();
}
