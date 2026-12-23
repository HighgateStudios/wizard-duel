#!/usr/bin/env node
// Bot against bot over several seeds, to see whether one wizard is stronger.   ./wd run node scripts/balance.mjs [seconds] [seeds]
import { chromium } from 'playwright';
const secs = Number(process.argv[2] ?? 60), seeds = Number(process.argv[3] ?? 8);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const queue = Array.from({ length: seeds }, (_, i) => i + 1), all = [];
await Promise.all(Array.from({ length: Math.min(4, seeds) }, async () => {
  const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
  await page.routeWebSocket(/.*/, () => {});
  for (let seed; (seed = queue.shift());) {
    await page.goto('http://localhost:5173/?shot=1&hud=0');
    await page.waitForFunction(() => window.__wd?.ready, null, { timeout: 90000 });
    all.push(await page.evaluate(([secs, seed]) => {
      const wd = window.__wd, g = wd.game; wd.start('blue');
      const a = new wd.Bot(g, 0, seed * 31), b = new wd.Bot(g, 1, seed * 57 + 5), dmg = [{}, {}], kills = [0, 0], casts = {}, self = [0, 0];
      for (let i = 0; i < 120 * secs; i++) {
        g.step([a.update(1 / 120), b.update(1 / 120)]);
        for (const e of g.drain()) {
          if (e.t === 'hurt') { const o = dmg[e.by]; if (e.by === e.who) self[e.by] += e.amount; else o[e.kind] = (o[e.kind] ?? 0) + e.amount; }
          if (e.t === 'die' && e.by !== e.who) kills[e.by]++;
          if (e.t === 'cast') casts[e.spell] = (casts[e.spell] ?? 0) + 1;
        }
      }
      return { seed, kills, dmg, casts, self };
    }, [secs, seed]));
  }
}));
await browser.close();
const sum = { kills: [0, 0], self: [0, 0], dmg: [{}, {}], casts: {} };
for (const r of all.sort((x, y) => x.seed - y.seed)) {
  console.log(`seed ${r.seed}: blue ${r.kills[0]}, red ${r.kills[1]}`);
  for (const i of [0, 1]) { sum.kills[i] += r.kills[i]; sum.self[i] += r.self[i]; for (const [k, v] of Object.entries(r.dmg[i])) sum.dmg[i][k] = (sum.dmg[i][k] ?? 0) + v; }
  for (const [k, v] of Object.entries(r.casts)) sum.casts[k] = (sum.casts[k] ?? 0) + v;
}
const f = (o) => Object.entries(o).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ');
console.log(`total  blue ${sum.kills[0]} kills (${f(sum.dmg[0])}, self ${Math.round(sum.self[0])})\n       red  ${sum.kills[1]} kills (${f(sum.dmg[1])}, self ${Math.round(sum.self[1])})\n       casts ${f(sum.casts)}`);
