#!/usr/bin/env node
// CPU cost of a frame, and how much it asks of the graphics card.   ./wd run node scripts/perf.mjs
// The browser here draws in software, so real frame rates cannot be measured: this times everything except drawing.
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
await page.routeWebSocket(/.*/, () => {});
await page.goto('http://localhost:5173/?shot=1&wizard=red&hud=1');
await page.waitForFunction(() => window.__wd?.ready, null, { timeout: 90000 });
const run = (name, setup) => page.evaluate(([name, setup]) => {
  const wd = window.__wd, g = wd.game; wd.start('red'); wd.bots(true);
  const mine = new wd.Bot(g, 1, 5);
  new Function('wd', 'g', setup)(wd, g);
  for (let i = 0; i < 120; i++) { wd.input({ ...mine.update(1 / 60) }); wd.advance(1 / 60); }
  const t = [], gl = []; let calls = 0, tris = 0, draws = 0, burning = 0, debris = 0, particles = 0;
  for (let i = 0; i < 900; i++) {
    const s = performance.now(); wd.input({ ...mine.update(1 / 60) }); wd.advance(1 / 60); wd.particles.upload(wd.camera); t.push(performance.now() - s);
    burning = Math.max(burning, g.structures.burning.size); debris = Math.max(debris, g.debris.list.length); particles = Math.max(particles, wd.particles.count);
    if (i % 150 === 0) { const s = performance.now(); wd.frame(); gl.push(performance.now() - s); calls = Math.max(calls, wd.info.calls); tris = Math.max(tris, wd.info.tris); draws = Math.max(draws, wd.view.stats.draws); }
  }
  t.sort((a, b) => a - b);
  const q = (k) => t[Math.min(t.length - 1, Math.floor(t.length * k))].toFixed(1);
  return `${name.padEnd(22)} CPU per frame: median ${q(0.5)} ms, 95% ${q(0.95)}, 99% ${q(0.99)}, worst ${q(1)}, over 8 ms: ${t.filter((x) => x > 8).length}/900 | at most ${burning} burning, ${debris} debris, ${particles} particles | ${calls} draw calls, ${draws} village draws per pass, ${(tris / 1000).toFixed(0)}k triangles`;
}, [name, setup]);
console.log(await run('duel', ''));
console.log(await run('duel, 5 houses on fire', `for (const s of g.structures.list.filter((s) => s.def.name.startsWith('house_')).slice(0, 5)) for (const e of s.els) if (e.idx % 3 === 0) g.structures.heat(e, 4);`));
await browser.close();
