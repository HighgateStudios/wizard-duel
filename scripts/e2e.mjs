#!/usr/bin/env node
// Plays the real page the way a person does: open the URL, click a wizard, use keys and mouse.
//   ./wd run node scripts/e2e.mjs [http://<lan-ip>:5173/]
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5173/';
const out = [];
await mkdir('shots/e2e', { recursive: true });
async function duel(label, kind) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); // small: this runs without a GPU
  await page.routeWebSocket(/.*/, () => {});
  const problems = [];
  page.on('pageerror', (e) => problems.push(`exception: ${e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => { const h = new URL(r.url()); if (/^(http|ws)/.test(h.protocol) && h.host !== new URL(url).host) problems.push(`outside request: ${r.url()}`); });
  const check = (name, ok, detail = '') => { out.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ': ' + detail : ''}`); };
  const st = () => page.evaluate(() => { const w = window.__wd, g = w.game, me = g.wizards.find((k) => k.kind === window.__kind); return { x: me.pos.x, z: me.pos.z, y: me.pos.y, yaw: me.yaw, speed: Math.hypot(me.vel.x, me.vel.z), mana: me.mana, t: g.time, locked: !!document.pointerLockElement, pixel: w.pipe.pixel, foe: (() => { const f = g.wizards.find((k) => k !== me); return { x: f.pos.x, z: f.pos.z }; })(), shots: g.projectiles.length }; });
  /** Wait for seconds of game time, however slowly this machine draws. */
  const play = async (s) => { const until = (await st()).t + s; await page.waitForFunction((t) => window.__wd.game.time >= t, until, { timeout: 30000, polling: 30 }); };
  const t0 = Date.now();
  await page.goto(url);
  await page.waitForFunction(() => window.__wd?.ready, null, { timeout: 90000 });
  check(`${label}: page loads`, true, `${((Date.now() - t0) / 1000).toFixed(1)} s, ${url}`);
  check(`${label}: works without a secure context`, true, `isSecureContext = ${await page.evaluate(() => window.isSecureContext)}`);
  {
    await page.evaluate((k) => { window.__kind = k; }, kind);
    await page.getByText(label).click();
    await page.waitForFunction(() => document.pointerLockElement && window.__wd.game.time > 0, null, { timeout: 15000 }).catch(() => {});
    const a = await st();
    check(`${label}: game starts and the mouse is captured`, a.locked && a.t > 0);
    await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await play(1);
    const b = await st();
    check(`${label}: W and Shift move you`, Math.hypot(b.x - a.x, b.z - a.z) > 1.5, `${Math.hypot(b.x - a.x, b.z - a.z).toFixed(1)} m`);
    await page.keyboard.down('Space'); let top = 0; for (let i = 0; i < 12; i++) { await play(0.06); top = Math.max(top, (await st()).y); }
    await page.keyboard.up('Space'); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft');
    check(`${label}: Space jumps`, top - b.y > 0.4, `${(top - b.y).toFixed(2)} m up`);
    await page.mouse.move(320, 180); await page.mouse.move(420, 170, { steps: 4 }); await play(0.05);
    const c = await st();
    check(`${label}: the mouse turns the view`, Math.abs(c.yaw - b.yaw) > 0.05, `${(c.yaw - b.yaw).toFixed(2)} rad`);
    const casts = await page.evaluate(() => { window.__casts = { bolt: 0, wave: 0, fireball: 0, flame: 0 }; const g = window.__wd.game, me = g.wizards.find((k) => k.kind === window.__kind), d = g.drain.bind(g); g.drain = () => { const e = d(); for (const k of e) if (k.t === 'cast' && k.who === me.id) window.__casts[k.spell]++; return e; }; return 0; });
    void casts;
    await page.mouse.down(); await play(0.4); await page.mouse.up(); await play(0.4);
    await page.mouse.down({ button: 'right' }); await play(0.4); await page.mouse.up({ button: 'right' }); await play(0.1);
    const k = await page.evaluate(() => window.__casts), [p, s] = kind === 'red' ? ['fireball', 'flame'] : ['bolt', 'wave'];
    check(`${label}: both mouse buttons cast`, k[p] > 0 && k[s] > 0, `${p} ${k[p]}, ${s} ${k[s]}`);
    await page.screenshot({ path: `shots/e2e/${kind}.png` });
    await page.keyboard.press('KeyP'); await page.waitForTimeout(400);
    const d = await st(); await page.screenshot({ path: `shots/e2e/${kind}_pixel.png` });
    await page.keyboard.press('KeyP'); await page.waitForTimeout(200);
    check(`${label}: P switches the render mode and back`, d.pixel && !(await st()).pixel);
    const f0 = (await st()).foe; await play(1); const f1 = (await st()).foe;
    check(`${label}: the bot moves`, Math.hypot(f1.x - f0.x, f1.z - f0.z) > 0.2, `${Math.hypot(f1.x - f0.x, f1.z - f0.z).toFixed(1)} m`);
    await page.evaluate(() => document.exitPointerLock()); await page.waitForTimeout(400);
    check(`${label}: releasing the mouse pauses`, await page.getByText('Paused').isVisible());
    await page.getByText('Choose another wizard').click(); await page.waitForTimeout(300);
  }
  check(`${label}: no page errors, warnings, failed or outside requests`, !problems.length, [...new Set(problems)].slice(0, 6).join(' | '));
  await browser.close();
}
await Promise.all([duel('Play fire', 'red'), duel('Play water', 'blue')]);
console.log(`${out.filter(Boolean).length}/${out.length} passed`);
process.exit(out.every(Boolean) ? 0 : 1);
