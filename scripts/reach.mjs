#!/usr/bin/env node
// Which roofs and ledges can be reached on foot? Prints the highest reachable spot on every building.
//   ./wd run node scripts/reach.mjs
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
await page.routeWebSocket(/.*/, () => {});
await page.goto('http://localhost:5173/?shot=1&hud=0');
await page.waitForFunction(() => window.__wd?.ready, null, { timeout: 90000 });
console.log(await page.evaluate(() => {
  const wd = window.__wd, g = wd.game, nav = new wd.Bot(g, 0).nav, out = [];
  for (const s of g.structures.list) {
    if (!/^(house|gate|tower|wall|stall)/.test(s.def.name)) continue;
    let best = null, n = 0;
    for (let x = Math.ceil(s.min.x); x <= s.max.x; x++) for (let z = Math.ceil(s.min.z); z <= s.max.z; z++) for (const y of [1, 2.2, 3.4, 4.6, 5.8, 7]) {
      const e = nav.path({ x: 0.5, y: 0, z: 12 }, { x, y, z }).at(-1);
      if (e && Math.hypot(e.x - x, e.z - z) < 1.1 && Math.abs(e.y - y) < 0.7 && e.y > 0.9) { n++; if (!best || e.y > best.y) best = e; }
    }
    out.push(`${s.def.name.padEnd(8)} (${s.at.x}, ${s.at.z})  ${best ? `up to ${best.y.toFixed(1)} m, ${n} spots` : 'ground only'}`);
  }
  // Real jumps: stand on top of each stack and take a running jump every way
  wd.start('blue');
  const w = g.wizards[0], foe = g.wizards[1], idle = { yaw: 0, pitch: 0, fwd: 0, side: 0, jump: false, sprint: false, fire1: false, fire2: false };
  for (const s of g.structures.list) {
    if (!/^(crates|hay|cart|stall|table|woodpile)/.test(s.def.name)) continue;
    const tops = s.els.filter((e) => e.hull.max.y > s.min.y + 0.6).sort((a, b) => b.hull.max.y - a.hull.max.y);
    let best = 0, at = null, stand = 0;
    for (const t of tops.slice(0, 3)) for (let k = 0; k < 24; k++) {
      foe.pos = { x: 33, y: 0, z: 33 };
      w.alive = true; w.hp = 100; w.pos = { x: t.center.x, y: t.hull.max.y + 0.1, z: t.center.z }; w.vel = { x: 0, y: 0, z: 0 };
      const yaw = (k / 24) * Math.PI * 2;
      for (let i = 0; i < 20; i++) g.step([{ ...idle, yaw }, idle]);
      const y0 = w.pos.y; if (w.onGround) stand = Math.max(stand, y0);
      for (let i = 0; i < 150; i++) { g.step([{ ...idle, yaw, fwd: 1, sprint: true, jump: i > 4 && i % 2 === 0 }, idle]); if (w.onGround && w.pos.y > best && w.pos.y > y0 + 0.2) { best = w.pos.y; at = { ...w.pos }; } }
      g.drain();
    }
    out.push(`${s.def.name.padEnd(8)} (${s.at.x}, ${s.at.z})  stand at ${stand.toFixed(2)}, jump on to ${best.toFixed(2)} m${at ? ` at (${at.x.toFixed(1)}, ${at.z.toFixed(1)})` : ''}`);
  }
  return out.join('\n');
}));
await browser.close();
