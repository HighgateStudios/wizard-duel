#!/usr/bin/env node
// Two real browser windows play each other through an invite link:  ./wd run node scripts/duotest.mjs [url] [name]
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://localhost:5173/', name = process.argv[3] ?? 'dev';
await mkdir('shots', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const t0 = Date.now();
const check = (n, ok, d = '') => { if (!ok) failed++; console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s  ${ok ? 'PASS' : 'FAIL'}  ${name}: ${n}${d ? ': ' + d : ''}`); };
const problems = [], pages = {};
process.on('uncaughtException', async (e) => { // say what was on screen when a step did not work
  console.log(`FAIL  ${name}: stopped: ${String(e?.stack ?? e).split('\n').filter((l) => /Error|waiting|duotest/.test(l)).join(' ')}`);
  for (const [k, p] of Object.entries(pages)) console.log(`      ${k}: ${await p.evaluate(() => { const d = document.querySelector('[role=dialog]:not(.hide)'); return `${__wd.net.state}, ${__wd.net.stats.snapshots} snapshots, dialog: ${d?.innerText.replace(/\s+/g, ' ') ?? 'none'}`; }).catch((x) => x.message)}`);
  if (problems.length) console.log('      ' + problems.join('\n      '));
  process.exit(1);
});
async function open(address, who) {
  const page = await (await browser.newContext({ viewport: { width: 800, height: 450 } })).newPage();
  page.setDefaultTimeout(20000); pages[who] = page;
  page.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
  // While the game is shared, the dev server points to port 4173. That does not exist inside this container, so the page plays on here.
  const elsewhere = (m) => new URL(address).port !== '4173' && /ERR_CONNECTION_REFUSED/.test(m.text()) && new URL(m.location().url || 'x:').port === '4173';
  page.on('console', (m) => { if (elsewhere(m)) return; if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text()))) problems.push(`${who}: ${m.text()}`); });
  await page.goto(address, { timeout: 60000 }); await page.waitForFunction(() => window.__wd?.ready, null, { timeout: 60000 });
  await page.evaluate(() => __wd.drawEvery(3000)); // the rules run at full speed, only the picture is slow without a graphics card
  page.shot = async (n) => { await page.evaluate(() => __wd.frame()); await page.screenshot({ path: `shots/duo_${name}_${n}.png` }); };
  page.panel = async (t) => page.getByRole('dialog').getByText(t).first().waitFor();
  page.net = () => page.evaluate(() => { const { net, game } = __wd; return { me: net.me, state: net.state, foe: net.foe, link: net.link, code: net.code, rtt: Math.round(net.stats.rtt), pos: game.wizards.map((w) => [w.pos.x, w.pos.y, w.pos.z]), score: game.wizards.map((w) => w.score), broken: game.structures.elements.filter((e) => e.state).length }; });
  return page;
}
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

const [a, b, c] = await Promise.all([open(url, 'host'), open(url, 'friend'), open(`${url}#nosuchcode`, 'stranger')]);
await a.shot('menu');
const warned = (p) => p.getByText('This browser is not using your graphics card').isVisible();
check('a browser without a graphics card is told so', await warned(a));
await a.getByText('Invite a friend').first().click();
await a.getByText('Copy link').waitFor();
await a.shot('invite');
const link = await a.locator('input').inputValue(), code = link.split('#')[1];
check('inviting gives a link', /#[a-z0-9]{10}$/.test(link), link.replace(code, '…'));
await a.getByText('Copy link').click();
check('the copy button works', await a.getByText('Copied').isVisible());
await a.getByText('Start playing').click();
await a.waitForFunction(() => __wd.net.stats.snapshots > 20);
check('the bot plays until the friend arrives', (await a.net()).foe === 'bot');

// Same path as the link, but on the address under test: a public link would leave this machine
const follow = (p) => p.evaluate((h) => { location.hash = h; }, code);
await follow(b);
await b.panel('You are invited to a duel'); await b.shot('join');
check('the friend is told which wizard they play', await b.getByText('You play the red fire wizard').isVisible());
await c.panel('That duel is over'); await c.shot('gone');
await b.getByText('Join the duel').click();
await a.waitForFunction(() => __wd.net.foe === 'friend'); await b.waitForFunction(() => __wd.net.state === 'on' && __wd.net.stats.snapshots > 5);
await a.waitForTimeout(300); await a.shot('joined');
check('that warning stays out of the game itself', !(await warned(a)));
const n0 = [await a.net(), await b.net()];
check('both are in the same match', n0[0].me === 0 && n0[1].me === 1 && n0[0].foe === 'friend' && n0[1].foe === 'friend');
await c.getByText('Back to the menu').click(); await follow(c);
await c.panel('That duel already has two players');
check('a third player is told the duel is full', true);
await c.close();

await Promise.all([a.keyboard.down('KeyW'), b.keyboard.down('KeyD'), a.keyboard.down('ShiftLeft')]);
await a.waitForTimeout(1500);
await Promise.all([a.keyboard.up('KeyW'), b.keyboard.up('KeyD'), a.keyboard.up('ShiftLeft')]);
await a.waitForTimeout(1200);
const n1 = [await a.net(), await b.net()];
check('each sees the other move', far(n0[0].pos[0], n1[1].pos[0]) > 1.5 && far(n0[1].pos[1], n1[0].pos[1]) > 1.5, `blue ${far(n0[0].pos[0], n1[1].pos[0]).toFixed(1)} m, red ${far(n0[1].pos[1], n1[0].pos[1]).toFixed(1)} m`);
check('both agree where everyone stands', far(n1[0].pos[0], n1[1].pos[0]) < 0.05 && far(n1[0].pos[1], n1[1].pos[1]) < 0.05, `${(far(n1[0].pos[0], n1[1].pos[0]) * 100).toFixed(1)} and ${(far(n1[0].pos[1], n1[1].pos[1]) * 100).toFixed(1)} cm apart, round trip ${n1[0].rtt} ms`);

await a.mouse.down({ button: 'left' }); await b.mouse.down({ button: 'left' });
for (let i = 0; i < 16; i++) { await b.mouse.move(480 + i * 14, 270 + (i % 5) * 3); await b.waitForTimeout(350); }
await a.keyboard.press('F3'); await a.waitForTimeout(200);
const stats = (p) => p.evaluate(() => document.querySelector('.stats').textContent.split('\n').at(-1));
check('F3 shows the round trip in a shared match', /^round trip \d+ ms/.test(await stats(a)), await stats(a));
await a.shot('fight_host'); await b.shot('fight_friend');
await a.mouse.up({ button: 'left' }); await b.mouse.up({ button: 'left' });
await a.waitForFunction(() => __wd.game.projectiles.length === 0 && __wd.game.structures.burning.size === 0, null, { timeout: 30000 }).catch(() => {});
await a.waitForTimeout(1000);
const village = (p) => p.evaluate(() => __wd.game.structures.elements.filter((e) => e.state).map((e) => `${e.gid}:${e.state}:${e.cells.map((k) => +k.alive).join('')}`).join());
const [va, vb] = [await village(a), await village(b)];
check('the same things broke for both', va === vb && va.length > 0, `${va ? va.split(',').length : 0} and ${vb ? vb.split(',').length : 0} broken parts`);

await a.evaluate(() => document.exitPointerLock()); await a.panel('Your friend is here'); await a.shot('pause');
check('pausing does not stop the match', true);
await a.getByText('Back to the duel').click();
await b.reload(); await b.waitForFunction(() => window.__wd?.ready, null, { timeout: 60000 });
await b.evaluate(() => __wd.drawEvery(3000));
await b.panel('Welcome back');
check('the host sees the friend is away', (await a.net()).foe === 'away');
await b.getByRole('button', { name: 'Return to the duel' }).click(); await b.waitForFunction(() => __wd.net.state === 'on' && __wd.net.stats.snapshots > 5);
// Something may still be burning, and the two pages are asked one after the other: give them a few tries to match
let differ = [], tries = 0;
do { await b.waitForTimeout(300); const [x, y] = (await Promise.all([village(a), village(b)])).map((v) => new Set(v.split(','))); differ = [...x].filter((v) => !y.has(v)).concat([...y].filter((v) => !x.has(v))); } while (differ.length && ++tries < 15);
check('after a reload the friend is back in the same place, with the same damage', (await b.net()).me === 1 && !differ.length, `seat ${(await b.net()).me}, ${differ.length} differences after ${tries + 1} tries, ${await a.evaluate(() => __wd.game.structures.burning.size)} parts burning ${differ.slice(0, 4).join(' ')}`);
await b.evaluate(() => document.exitPointerLock()); await b.getByText('Leave the duel').click();
await a.waitForFunction(() => __wd.net.foe === 'bot'); await a.waitForTimeout(400); await a.shot('left');
check('when the friend leaves, the host plays the bot again', (await a.net()).state === 'on');
// A page too busy to read the answer must not blame the connection
const busy = a.evaluate(() => new Promise((ok) => { const until = performance.now() + 5000, hog = () => { const t = performance.now(); while (performance.now() - t < 400); if (performance.now() < until) requestAnimationFrame(hog); else ok({ ...__wd.net.stats }); }; requestAnimationFrame(hog); })); // right after the game's own work, like a slow picture
await b.waitForTimeout(500); await b.getByText('Play fire').click(); await b.waitForTimeout(1500);
check('solo play still works after a shared match', await b.evaluate(() => !__wd.game.mirror && __wd.net.state === 'off' && __wd.game.structures.elements.every((e) => e.state === 0 || __wd.game.time > 0)));
await b.keyboard.press('F3'); await b.waitForTimeout(200);
check('F3 says a solo game has none', /^solo game/.test(await stats(b)), await stats(b));
const slow = await busy;
check('a slow computer is not mistaken for a slow connection', slow.line !== null && slow.rtt > slow.line + 50, `line ${slow.line?.toFixed(0)} ms, with the wait in the page ${slow.rtt.toFixed(0)} ms`);
await a.evaluate(() => document.exitPointerLock()); await a.getByText('Leave the duel').click();
check('leaving returns to the menu', await a.getByText('Play water').isVisible() && !(await a.evaluate(() => location.hash)));
check('no errors or warnings', !problems.length, [...new Set(problems)].slice(0, 5).join(' | '));
await browser.close();
process.exit(failed ? 1 : 0);
