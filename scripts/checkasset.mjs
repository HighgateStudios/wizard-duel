#!/usr/bin/env node
// Checks built assets against the rules in CLAUDE.md, in the real game:  ./wd checkasset house_b cart
//   budgets, parts, stands up on its own, falls when its base is gone, burns, and stays inside the ground limits.
import { stat } from 'node:fs/promises';
import { chromium } from 'playwright';

const BUDGET = [ // name pattern, max triangles, elements, fragments, KB
  [/^house_/, 11000, 160, 650, 2200],
  [/^(gate|tower)/, 7000, 90, 380, 1400],
  [/^(wall|stairs)/, 3000, 36, 150, 600],
  [/^(stall|cart|tree|well|crates|smith)/, 2600, 34, 130, 500],
  [/^wizard_/, 6500, 0, 0, 260],
  [/^fp_/, 5500, 0, 0, 220],
  [/^backdrop$/, 18000, 0, 0, 500],
  [/^ground$/, 24000, 0, 0, 300],
  [/./, 1300, 14, 60, 250],
];
const PARTS = {
  wizard_: 'root hips skirt1 skirt2 skirt3 leg_L leg_R chest head hat1 hat2 hat3 arm_L fore_L hand_L arm_R fore_R hand_R staff staff_tip'.split(' '),
  fp_: 'root arm_R hand_R staff staff_tip arm_L hand_L'.split(' '),
};
const names = process.argv.slice(2);
if (!names.length) { console.error('usage: ./wd checkasset <name...>'); process.exit(2); }
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
for (const name of names) {
  const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
  await page.routeWebSocket(/.*/, () => {});
  const errs = [], bad = [];
  page.on('pageerror', (e) => errs.push(e.message));
  let r = null;
  try {
    await page.goto(`http://localhost:5173/?shot=1&hud=0&only=${name}`);
    await page.waitForFunction(() => window.__wd?.ready, null, { timeout: 60000 });
    r = await page.evaluate((name) => {
      const wd = window.__wd, g = wd.game, model = wd.lib.models.get(name);
      const tri = (geo) => geo.index.count / 3;
      if (model) { let tris = 0; const parts = []; model.root.traverse((o) => { if (o.isMesh) tris += tri(o.geometry); else parts.push(o.name); }); return { kind: 'model', tris, parts }; }
      const s = g.structures.list[0], geo = wd.lib.structures.get(name).geo;
      const out = { kind: 'structure', els: s.els.length, frags: s.els.reduce((n, e) => n + e.cells.length, 0), tris: geo.elements.reduce((n, e) => n + e.parts.reduce((m, p) => m + tri(p.geo), 0), 0) };
      out.size = ['x', 'y', 'z'].map((a) => +(s.max[a] - s.min[a]).toFixed(2)); out.minY = +s.min.y.toFixed(2);
      out.off = [+((s.max.x + s.min.x) / 2).toFixed(2), +((s.max.z + s.min.z) / 2).toFixed(2)];
      wd.start('red');
      const idle = { yaw: 0, pitch: 0, fwd: 0, side: 0, jump: false, sprint: false, fire1: false, fire2: false };
      const tick = (t) => { for (let i = 0; i < t * 120; i++) { g.step([idle, idle]); g.drain(); } };
      s.check = 0.01; tick(3);
      out.fell = s.els.filter((e) => e.state !== 0).map((e) => `E${e.idx}:${e.def.mat}@${e.center.x.toFixed(1)},${e.center.y.toFixed(1)},${e.center.z.toFixed(1)}`);
      out.lonely = s.els.filter((e) => !e.def.anchor && !e.links.length).length;
      out.flat = s.els.filter((e) => ['x', 'y', 'z'].some((a) => e.hull.max[a] - e.hull.min[a] < 0.03)).length;
      // Take away everything below 40% of the height: what is above must come down
      g.restart(); g.drain();
      const cut = s.min.y + (s.max.y - s.min.y) * 0.4, up = s.els.filter((e) => e.center.y > cut), low = s.els.filter((e) => e.center.y <= cut);
      if (up.length && low.length) { for (const e of low) g.structures.damage(e, 99999, e.center, 9, 2); tick(3); out.floating = up.filter((e) => e.state === 0).length; }
      // Light it and see how much goes
      g.restart(); g.drain();
      const wood = s.els.filter((e) => ['timber', 'planks', 'boards', 'thatch', 'cloth', 'leaf'].includes(e.def.mat));
      if (wood.length) { const t = wood.sort((a, b) => a.center.y - b.center.y)[0]; g.structures.heat(t, 9); tick(60); out.burned = Math.round((wood.filter((e) => e.state === 2 || e.char > 0.5).length / wood.length) * 100); }
      return out;
    }, name);
  } catch (e) { errs.push(e.message.split('\n')[0]); }
  const kb = await stat(`public/assets/${name}.glb`).then((s) => Math.round(s.size / 1024), () => 0);
  if (r) {
    const [, tris, els, frags, size] = BUDGET.find(([re]) => re.test(name));
    if (r.tris > tris) bad.push(`${r.tris} triangles, budget ${tris}`);
    if (kb > size) bad.push(`${kb} KB, budget ${size}`);
    if (r.kind === 'structure') {
      if (r.els > els) bad.push(`${r.els} elements, budget ${els}`);
      if (r.frags > frags) bad.push(`${r.frags} fragments, budget ${frags}`);
      if (r.fell.length) bad.push(`falls on its own (nothing under it, or no contact): ${r.fell.slice(0, 8).join(' ')}`);
      if (r.floating) bad.push(`${r.floating} elements float after the base is destroyed`);
      if (r.lonely) bad.push(`${r.lonely} elements touch nothing`);
      if (r.flat) bad.push(`${r.flat} elements are thinner than 3 cm`);
      if (r.minY < -0.6) bad.push(`reaches ${r.minY} m below ground`);
    } else for (const [k, list] of Object.entries(PARTS)) if (name.startsWith(k)) { const miss = list.filter((p) => !r.parts.includes(p)); if (miss.length) bad.push(`missing parts: ${miss.join(' ')}`); }
    const d = r.kind === 'structure' ? `${r.els} elements, ${r.frags} fragments, ${r.tris} tris, ${kb} KB, ${r.size.join(' x ')} m (x, height, z), center offset ${r.off.join(', ')}${r.burned === undefined ? '' : `, ${r.burned}% of the wood burned in 60 s`}` : `${r.tris} tris, ${kb} KB, ${r.parts.length} parts`;
    console.log(`${bad.length || errs.length ? 'FAIL' : 'PASS'}  ${name}: ${d}`);
  } else console.log(`FAIL  ${name}`);
  for (const b of [...bad, ...errs]) console.log(`      ${b}`);
  if (bad.length || errs.length || !r) failed++;
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
