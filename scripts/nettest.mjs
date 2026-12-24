#!/usr/bin/env node
// Two-player tests without a browser: a real server, real sockets, two mirrored games, and a proxy that makes the line bad.
//   ./wd run node scripts/nettest.mjs            all of them at once
//   ./wd run node scripts/nettest.mjs awful      one of them
import { fork } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';

const LINES = { // one-way delay, extra random delay, and stalls (a lost packet holds up everything behind it), in ms
  home: { delay: 1, jitter: 1, stall: 0 }, internet: { delay: 35, jitter: 12, stall: 0 }, awful: { delay: 90, jitter: 40, stall: 220 },
};
const which = process.argv[2];
if (!which) {
  const t0 = Date.now(), codes = await Promise.all([...Object.keys(LINES), 'seats'].map((n) => new Promise((done) => fork(process.argv[1], [n]).on('exit', done))));
  console.log(`${codes.filter((c) => c === 0).length}/${codes.length} groups passed in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}

let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${which}: ${name}${detail ? ': ' + detail : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { createServer } = await import('vite');
const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (p) => vite.ssrLoadModule(p);
const [{ Rooms }, { NetGame }, { Game }, { Bot }, { AssetLib }, { LEVEL }] = await Promise.all(['/server/rooms.ts', '/src/net/client.ts', '/src/sim/game.ts', '/src/sim/bot.ts', '/src/world/assets.ts', '/src/world/layout.ts'].map(load));
const { WebSocketServer } = await import('ws');

const read = async (p) => { const b = await readFile('public' + p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const rooms = await Rooms.open({ read });
const lib = new AssetLib(read);
await lib.loadAll([...new Set(LEVEL.placements.map((p) => p.asset))]);
const defs = new Map([...lib.structures].map(([k, v]) => [k, v.def]));
const web = http.createServer(), wss = new WebSocketServer({ server: web, maxPayload: 2048 });
wss.on('connection', (ws) => rooms.accept(ws));
await new Promise((r) => web.listen(0, '127.0.0.1', r));

/** TCP proxy with delay. Order is kept, as on a real connection. */
const pipes = new Set();
const proxy = net.createServer((a) => {
  const b = net.connect(web.address().port, '127.0.0.1'), L = LINES[which] ?? LINES.home;
  a.setNoDelay(true); b.setNoDelay(true);
  const pair = { cut() { a.destroy(); b.destroy(); } };
  pipes.add(pair);
  for (const [from, to] of [[a, b], [b, a]]) {
    const line = []; // first in, first out: timers alone can swap two packets that are due in the same millisecond
    let last = 0;
    const deliver = () => { while (line.length && line[0].at <= performance.now() + 0.5) { const { d } = line.shift(); if (to.writable) to.write(d); } if (line.length) setTimeout(deliver, line[0].at - performance.now()); };
    from.on('data', (d) => { const now = performance.now(); last = Math.max(last, now + L.delay + Math.random() * L.jitter + (Math.random() < 0.004 ? L.stall : 0)); line.push({ at: last, d }); if (line.length === 1) setTimeout(deliver, last - now); });
    from.on('close', () => { to.destroy(); pipes.delete(pair); });
    from.on('error', () => {});
  }
});
await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
const url = `ws://127.0.0.1:${proxy.address().port}/`;

class Player {
  constructor() {
    this.game = new Game(LEVEL); this.game.build(defs); this.game.drain();
    this.net = new NetGame(this.game, url);
    this.log = []; this.foes = []; this.fixes = []; this.shown = []; this.events = {}; this.hold = true; this.peace = true; this.frozen = false; this.last = performance.now(); this.acc = 0;
    this.net.onJoined = (back) => { this.log.push(back ? 'back' : 'joined'); this.bot = new Bot(this.game, this.net.me, 5 + this.net.me); };
    this.net.onFoe = (f) => this.log.push('foe ' + f); this.net.onEnd = (w) => this.log.push('end ' + w); this.net.onLost = () => this.log.push('lost');
    this.net.onFix = (d, jump) => { if (!jump) this.fixes.push({ size: Math.hypot(d.x, d.y, d.z), hit: this.game.wizards[this.net.me].sinceHurt < 0.3 + this.net.stats.rtt / 1000 }); };
  }
  frame() { // like a browser at 60 frames a second
    const now = performance.now();
    this.acc = Math.min(0.1, this.acc + (now - this.last) / 1000); this.last = now;
    while (this.acc >= 1 / 120) {
      this.acc -= 1 / 120;
      if (this.net.state !== 'on' || this.frozen) continue;
      const c = this.hold ? { yaw: this.bot.cmd.yaw, pitch: 0, fwd: 0, side: 0 } : { ...this.bot.update(1 / 120) };
      if (this.peace || this.hold) c.fire1 = c.fire2 = false;
      c.jump = !!c.jump; c.sprint = !!c.sprint;
      this.net.tick(c);
    }
    this.net.update(1 / 60);
    for (const e of this.game.drain()) { this.events[e.t] = (this.events[e.t] ?? 0) + 1; this.bot?.observe(e); if (e.t === 'reset') this.bot = new Bot(this.game, this.net.me, 9); }
    const f = this.game.wizards[1 - this.net.me];
    if (this.net.state === 'on') this.shown.push([Math.round(this.net.view), f.pos.x, f.pos.y, f.pos.z]);
  }
}
const until = async (f, ms = 8000) => { const t = performance.now(); while (!f() && performance.now() - t < ms) await wait(10); return !!f(); };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)] ?? 0; };
const cm = (m) => `${(m * 100).toFixed(1)} cm`;

async function duel() {
  const a = new Player(), b = new Player(), loop = setInterval(() => { a.frame(); b.frame(); }, 1000 / 60);
  a.net.create('blue');
  await until(() => a.net.state === 'on');
  b.net.join(a.net.code);
  await until(() => b.net.state === 'on' && a.net.foe === 'friend');
  check('friend takes the other wizard', a.net.me === 0 && b.net.me === 1 && a.net.foe === 'friend' && b.net.foe === 'friend');
  const m = rooms.matches.get(a.net.code), track = [], step = m.step.bind(m);
  m.step = () => { step(); track[m.game.tick] = m.game.wizards.map((w) => ({ ...w.pos })); };

  // Running, sprinting, and jumping without a fight: prediction should be exact
  await wait(1200); a.hold = b.hold = false; a.fixes = []; b.fixes = []; a.shown = []; b.shown = [];
  await wait(6000);
  const calm = [...a.fixes, ...b.fixes].map((f) => f.size);
  check('moving is never corrected while nothing hits you', Math.max(0, ...calm) < 0.01, `largest ${cm(Math.max(0, ...calm))} in ${calm.length} corrections`);
  const off = [a, b].flatMap((p) => p.shown.filter((s) => track[s[0]]).map(([t, x, y, z]) => { const q = track[t][1 - p.net.me]; return Math.hypot(q.x - x, q.y - y, q.z - z); }));
  check('the opponent is drawn where they were', off.length > 300 && pct(off, 0.95) < 0.15 + 0.0045 * LINES[which].jitter /* the server itself sees them move in steps when their inputs arrive unevenly: half the jitter at 9 m/s */, `95% within ${cm(pct(off, 0.95))}, shown ${a.net.stats.delay.toFixed(0)} ms behind, round trip ${a.net.stats.rtt.toFixed(0)} ms`);

  const L = LINES[which], line = a.net.stats.line;
  check('the round trip shown is that of the line', line > L.delay * 2 && line < (L.delay + L.jitter) * 2 + L.stall + 15, `${line?.toFixed(0)} ms, the line takes ${L.delay * 2} to ${(L.delay + L.jitter) * 2} ms`);

  // A real fight
  a.peace = b.peace = false; a.fixes = []; b.fixes = []; a.net.stats.bytes = 0;
  const t0 = performance.now();
  await wait(14000);
  await until(() => (a.events.hurt ?? 0) > 5 && (a.events.impact ?? 0) > 10, 20000);
  const secs = (performance.now() - t0) / 1000, all = [...a.fixes, ...b.fixes], g = m.game, seen = (t) => (a.events[t] ?? 0);
  check('both sides hit and break things', seen('hurt') > 5 && seen('impact') > 10, `${seen('hurt')} hits, ${seen('impact')} impacts, ${seen('die')} deaths, ${g.structures.elements.filter((e) => e.state).length} parts broken`);
  // Being knocked back cannot be known before the news arrives, so it moves you by at most (knockback speed x round trip).
  // Anything else would be a mistake in the prediction. A wall that just broke next to you is the one other honest cause.
  const hits = all.filter((f) => f.hit).map((f) => f.size), odd = all.filter((f) => !f.hit).map((f) => f.size), allowed = 16 * (a.net.stats.rtt / 1000 + 0.06);
  check('in a fight, only being hit moves you off course', pct(odd, 0.98) < 0.1 && odd.filter((x) => x > 0.05).length <= 3, `${hits.length} from hits, ${odd.length} others, largest ${cm(Math.max(0, ...odd))}`);
  check('a hit throws you no further than the delay explains', Math.max(0, ...hits) < allowed, `largest ${cm(Math.max(0, ...hits))}, limit ${cm(allowed)}`);
  check('traffic is modest', a.net.stats.bytes / secs < 90000, `${(a.net.stats.bytes / secs / 1024).toFixed(0)} KB/s down to each player`);

  // One of them drops out in the middle of it and gets the whole village again, while the other keeps following the changes
  [...pipes].at(-1).cut();
  await until(() => b.log.includes('back')); await wait(1500);
  check('a player who dropped out gets back into the fight', b.log.includes('back') && b.net.state === 'on' && b.net.me === 1, b.log.join(', '));

  // Freeze the server, let the last news arrive, and compare the two villages part by part
  a.frozen = b.frozen = true; await wait(1000); while (m.game.tick % 3) await wait(1); m.step = () => {};
  await wait(1200);
  for (const [n, p] of [['blue', a], ['red', b]]) {
    const wrong = g.structures.elements.filter((e, i) => { const k = p.game.structures.elements[i]; return k.state !== e.state || k.burning !== e.burning || Math.abs(k.char - e.char) > 0.03 || Math.abs(k.wet - e.wet) > 0.04 || !!k.brush !== !!e.brush || (e.state === 1 && e.cells.some((c, j) => c.alive !== k.cells[j].alive)); }).length;
    check(`${n} sees the same village as the server`, wrong === 0 && p.game.brushes.count === g.brushes.count && g.structures.elements.some((e) => e.state), `${wrong} of ${g.structures.elements.length} parts differ, ${p.game.brushes.count} solid pieces on both`);
  }
  check('scores and health agree', [a, b].every((p) => p.game.wizards.every((w, i) => w.score === g.wizards[i].score && Math.abs(w.hp - g.wizards[i].hp) < 1.5)), g.wizards.map((w) => `${w.kind} ${w.score}`).join(', '));
  check('the server keeps up', rooms.stats.skipped === 0 && rooms.stats.worst < 40, `longest tick ${rooms.stats.worst.toFixed(0)} ms, ${rooms.stats.skipped} ticks skipped`);
  clearInterval(loop); a.net.leave(); b.net.leave();
}

async function seats() {
  const a = new Player(), b = new Player(), c = new Player(), all = [a, b, c], loop = setInterval(() => all.forEach((p) => p.frame()), 1000 / 60);
  a.net.create('red');
  await until(() => a.net.state === 'on');
  const code = a.net.code, m = rooms.matches.get(code);
  a.hold = false;
  check('the creator gets the wizard they picked, and the bot plays the other', a.net.me === 1 && a.net.foe === 'bot' && /^[a-z2-9]{10}$/.test(code));
  const p0 = { ...m.game.wizards[0].pos }; await wait(1500);
  check('the bot plays until a friend joins', Math.hypot(m.game.wizards[0].pos.x - p0.x, m.game.wizards[0].pos.z - p0.z) > 1);
  const open = await c.net.peek(code), none = await c.net.peek('nosuchcode');
  check('a link shows which wizard is free', open?.state === 'open' && open.kind === 'blue' && none?.state === 'gone');
  m.game.wizards[1].score = 3;
  b.net.join(code); await until(() => b.net.state === 'on');
  check('a friend joining starts a new match', m.game.wizards.every((w) => w.score === 0) && m.seats.every((s) => !s.bot));
  c.net.join(code); await until(() => c.log.length);
  check('a third player is turned away', c.log.includes('end full') && c.net.state === 'off');
  c.net.join('nosuchcode'); await until(() => c.log.length > 1);
  check('a dead link says so', c.log.includes('end gone'));

  await wait(300); m.game.wizards[0].score = 2;
  [...pipes].forEach((p) => p.cut()); // both lines go dead at once
  await until(() => a.log.includes('back') && b.log.includes('back'));
  check('a dropped connection comes back to the same seat and score', b.net.me === 0 && a.net.me === 1 && m.game.wizards[0].score === 2 && a.log.includes('lost'), a.log.join(', '));
  const same = new Player(); same.net.join(code, b.net.token); all.push(same); await until(() => same.net.state === 'on');
  check('reloading the page takes the seat back', same.net.me === 0 && m.game.wizards[0].score === 2); await until(() => b.net.state === 'off');
  check('the old tab is told', b.log.includes('end replaced'));
  same.net.leave(); await until(() => a.net.foe === 'bot');
  await wait(200);
  check('when a friend leaves, the bot takes over', a.net.foe === 'bot' && !!m.seats[0].bot);

  // Seats that are not used
  const d = new Player(); all.push(d); d.net.join(code); await until(() => d.net.state === 'on');
  [...pipes].at(-1).cut(); d.net.stop(); await until(() => a.net.foe === 'away');
  m.seats[0].gone = 3; await until(() => m.seats[0].bot);
  check('the bot fills in for someone who dropped out', a.net.foe === 'away' && m.seats[0].held && !!m.seats[0].bot);
  m.seats[0].gone = 61; await until(() => a.net.foe === 'bot');
  check('their seat is free again after a minute', !m.seats[0].held && (await c.net.peek(code)).state === 'open');
  const e = new Player(); all.push(e); e.net.join(code); await until(() => e.net.state === 'on');
  m.seats[0].touched = m.game.time - 601; await until(() => e.net.state === 'off');
  check('someone who fell asleep loses their seat', e.log.includes('end idle') && a.net.foe === 'bot');

  // Strangers
  const raw = (send) => new Promise((done) => { const ws = new WebSocket(url); ws.binaryType = 'arraybuffer'; ws.onopen = () => send(ws); ws.onclose = (e) => done(e.code); setTimeout(() => { done('open'); ws.close(); }, 1500); });
  const bad = await Promise.all([raw((w) => w.send('{oops')), raw((w) => w.send(new Uint8Array(7))), raw((w) => w.send('null')), raw((w) => w.send(new Uint8Array(5000))), raw((w) => { for (let i = 0; i < 600; i++) w.send('{"t":"ping","at":1}'); }), raw((w) => w.send('{"t":"constructor"}'))]);
  check('nonsense gets a connection closed, and nothing else', bad.every((x) => x !== 'open') && a.net.state === 'on', bad.join(', '));
  const raws = []; const more = [];
  for (let i = 0; i < 4; i++) raws.push(await new Promise((done) => { const ws = new WebSocket(url); more.push(ws); ws.onopen = () => ws.send(JSON.stringify({ t: 'create', kind: 'blue', v: 1, n: m.game.structures.elements.length })); ws.onmessage = (e) => { if (typeof e.data === 'string') done(JSON.parse(e.data)); }; }));
  check('there is a limit on running matches', raws.slice(0, 3).every((r) => r.t === 'joined') && raws[3].why === 'busy' && rooms.matches.size === 4);
  const broken = [...rooms.matches.values()].at(-1), log = console.error; console.error = () => {};
  broken.step = () => { throw new Error('on purpose'); }; await until(() => rooms.matches.size === 3); console.error = log;
  const t1 = m.game.tick; await wait(200);
  check('a match that breaks does not take the others down', rooms.matches.size === 3 && m.game.tick > t1 + 12 && a.net.state === 'on');
  const old = await new Promise((done) => { const ws = new WebSocket(url); more.push(ws); ws.onopen = () => ws.send(JSON.stringify({ t: 'join', code, v: 0, n: 1 })); ws.onmessage = (e) => done(JSON.parse(e.data)); });
  check('an outdated page is asked to reload', old.why === 'old');
  more.forEach((w) => w.close()); a.net.leave(); await wait(100);
  m.empty = 91; await until(() => !rooms.matches.has(code), 2000);
  check('empty matches are cleaned up', !rooms.matches.has(code));
  clearInterval(loop);
}

await (which === 'seats' ? seats() : duel());
rooms.close(); web.close(); proxy.close();
await vite.close();
process.exit(failed ? 1 : 0);
