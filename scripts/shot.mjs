#!/usr/bin/env node
// Screenshot tool: opens a page in headless Chromium, runs actions in order, saves PNGs.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const HELP = `usage: ./wd shot [options] [actions...]

options
  --url <url|path>   page to open (default /)
  --size <WxH>       viewport (default 1280x720)
  --out <dir>        output folder (default shots)
  --timeout <s>      load timeout (default 90)

actions, run in the order given
  --cam x,y,z[,yaw,pitch]   place the camera (radians; yaw 0 looks toward -Z)
  --key <Code[:ms]>         press a key, optionally holding it (KeyW:500, Space, F2)
  --mouse <button[:ms]>     press a mouse button (left, right)
  --step <seconds>          advance the simulation without rendering each frame
  --wait <ms>               wait in real time
  --eval <js>               run JavaScript in the page and print the result
  --snap <name>             save <out>/<name>.png

Without any --snap, one image named "shot" is saved at the end.
The page can expose window.__wd = { ready, gpu, setCam(), step(), frame() }.`;

const argv = process.argv.slice(2);
if (argv.includes('--help')) { console.log(HELP); process.exit(0); }
const opt = { url: '/', size: '1280x720', out: 'shots', timeout: '90' };
const actions = [];
for (let i = 0; i < argv.length; i += 2) {
  const k = argv[i].replace(/^--/, ''), v = argv[i + 1];
  if (v === undefined) { console.error(`missing value for --${k}`); process.exit(2); }
  if (k in opt) opt[k] = v;
  else if (['cam', 'key', 'mouse', 'step', 'wait', 'eval', 'snap'].includes(k)) actions.push([k, v]);
  else { console.error(`unknown option --${k}\n\n${HELP}`); process.exit(2); }
}
if (!actions.some(([k]) => k === 'snap')) actions.push(['snap', 'shot']);

const [width, height] = opt.size.split('x').map(Number);
export const chromiumArgs = process.env.WD_GPU
  ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const browser = await chromium.launch({ args: chromiumArgs });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  // No live reload in here: someone else saving a file must not restart the page mid-capture.
  await page.routeWebSocket(/.*/, () => {});
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`[page ${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => { failed = true; console.log(`[page exception] ${e.message}`); });
  await page.goto(new URL(opt.url, 'http://localhost:5173').href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__wd?.ready, null, { timeout: Number(opt.timeout) * 1000 });
  console.log(`renderer: ${await page.evaluate(() => window.__wd.gpu)}`);

  for (const [k, v] of actions) {
    const [name, ms] = v.split(':');
    if (k === 'cam') await page.evaluate((a) => window.__wd.setCam(...a), v.split(',').map(Number));
    else if (k === 'key') { await page.keyboard.down(name); await page.waitForTimeout(Number(ms ?? 60)); await page.keyboard.up(name); }
    else if (k === 'mouse') { await page.mouse.down({ button: name }); await page.waitForTimeout(Number(ms ?? 60)); await page.mouse.up({ button: name }); }
    else if (k === 'step') await page.evaluate((s) => window.__wd.step(s), Number(v));
    else if (k === 'wait') await page.waitForTimeout(Number(v));
    else if (k === 'eval') { const r = await page.evaluate(v); if (r !== undefined) console.log(typeof r === 'string' ? r : JSON.stringify(r)); }
    else if (k === 'snap') {
      const file = resolve(opt.out, `${v}.png`);
      await mkdir(dirname(file), { recursive: true });
      await page.evaluate(() => window.__wd.frame?.());
      const png = await page.screenshot({ path: file, timeout: 60000 });
      const { channels } = await sharp(png).stats();
      const spread = Math.max(...channels.slice(0, 3).map((c) => c.stdev));
      const blank = spread < 2;
      if (blank) failed = true;
      console.log(`${file.replace(process.cwd() + '/', '')}  spread=${spread.toFixed(1)}${blank ? '  BLANK IMAGE' : ''}`);
    }
  }
} catch (e) {
  failed = true;
  console.error(String(e.message ?? e));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
