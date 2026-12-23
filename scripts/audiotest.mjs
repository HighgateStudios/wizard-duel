#!/usr/bin/env node
// Sound tests: renders every synthesized sound and checks its samples, then mixes a stress case and a real duel.
//   ./wd run node scripts/audiotest.mjs            everything, about 40 s
//   ./wd run node scripts/audiotest.mjs explosion  only sounds whose name contains "explosion", no mixes
// Writes to shots/audio: sheet_*.png (waveforms and spectrograms), duel.wav and all.wav (for listening).
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

const OUT = 'shots/audio', SECONDS = 20;
// What each sound should be: [shortest, longest] in seconds, [lowest, highest] spectral centroid in Hz, slowest attack in ms.
const WANT = {
  step: [0.06, 0.3, 100, 1500, 25], bolt_cast: [0.15, 0.45, 500, 2500, 40], bolt_hit: [0.25, 0.7, 300, 2500, 20], fire_cast: [0.35, 0.9, 80, 1200, 60],
  explosion: [1, 2.2, 40, 500, 30], newmatch: [1.2, 2.5, 150, 1500, 400], hit: [0.04, 0.2, 500, 3000, 10], hurt: [0.15, 0.6, 100, 1200, 30], land: [0.12, 0.5, 60, 900, 25],
  jump: [0.15, 0.5, 300, 2000, 120], fire_fly: [1.5, 4, 100, 1500], wave_cast: [0.7, 1.4, 100, 1800, 160], wave_loop: [2, 5, 150, 1800], wave_crash: [1, 2.2, 100, 2000, 60],
  flame_start: [0.3, 0.8, 100, 1500, 90], flame_loop: [2, 5, 200, 2000], flame_stop: [0.25, 0.7, 150, 1800, 60], steam_s: [0.3, 0.8, 4000, 9000, 60], steam_l: [1, 2.2, 4000, 9000, 80],
  ignite: [0.3, 0.9, 80, 1000, 140], fire_out: [0.3, 0.9, 600, 5000, 50], fire_bed: [4, 9, 400, 4000], blaze: [3, 8, 60, 500], pop: [0.02, 0.3, 800, 5000, 20],
  brk_wood: [0.3, 1, 250, 3000, 40], brk_dust: [0.4, 1.1, 150, 1600, 30], brk_straw: [0.4, 0.9, 1800, 6500, 80], brk_stone: [0.6, 1.4, 150, 2500, 20], brk_cloth: [0.25, 0.7, 1200, 5000, 250],
  brk_metal: [0.6, 1.8, 500, 3500, 20], brk_leaf: [0.4, 1, 1500, 5500, 150], thud_wood: [0.1, 0.6, 80, 900, 20], thud_stone: [0.15, 0.6, 50, 900, 20], thud_dust: [0.15, 0.6, 80, 1100, 20],
  thud_metal: [0.2, 0.9, 200, 3000, 20], thud_soft: [0.1, 0.5, 100, 2500, 50], creak: [0.4, 1, 250, 2200, 450], collapse_s: [0.9, 1.8, 50, 900, 200], collapse_l: [2.4, 4, 40, 700, 700],
  burnout: [0.5, 1.3, 200, 2200, 180], splash: [0.3, 0.8, 500, 3000, 100], step_wet: [0.08, 0.35, 200, 2200, 60], hurt_burn: [0.25, 0.7, 400, 4500, 60], empty: [0.15, 0.6, 400, 3500, 40],
  kill: [0.3, 1, 150, 1500, 110], die_water: [1.1, 2.1, 100, 1800, 80], die_fire: [1.2, 2.2, 80, 1500, 100], respawn: [1, 1.9, 300, 2800, 450], win: [2, 3.2, 200, 1500, 700],
  lose: [2.3, 3.5, 120, 1000, 1200], wind: [7, 14, 100, 1000], bird: [0.3, 2, 2000, 4600, 1500],
};

const only = process.argv[2] ?? '';
let failed = 0;
const say = (ok, name, msg) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${msg}`); };
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/raw`, { recursive: true });

// ---------------------------------------------------------------- measuring
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let s = 2; s <= n; s <<= 1) for (let k = 0; k < s / 2; k++) {
    const wr = Math.cos((-2 * Math.PI * k) / s), wi = Math.sin((-2 * Math.PI * k) / s);
    for (let i = k; i < n; i += s) { const j = i + s / 2, xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr; re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi; }
  }
}
function centroid(x, rate) {
  const N = 2048; let num = 0, den = 0;
  for (let o = 0; o < x.length; o += N / 2) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N && o + i < x.length; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
    fft(re, im);
    for (let k = 1; k < N / 2; k++) { const p = re[k] ** 2 + im[k] ** 2; num += p * k; den += p; }
  }
  return ((num / den) * rate) / N;
}
function measure(x, rate, loop) {
  let peak = 0, sum = 0, sq = 0, bad = 0, jump = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]; if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); sum += v; sq += v * v; if (i) jump = Math.max(jump, Math.abs(v - x[i - 1])); }
  let rise = 0; while (rise < x.length && Math.abs(x[rise]) < peak * 0.5) rise++;
  return { bad, peak, dc: sum / x.length, rms: Math.sqrt(sq / x.length), dur: x.length / rate, first: Math.abs(x[0]), last: Math.abs(x.at(-1)), seam: Math.abs(x[0] - x.at(-1)), jump, attack: (rise / rate) * 1000, cent: centroid(x, rate), loop };
}
function verdict(name, m) {
  const w = WANT[name], bad = [];
  if (!w) return ['no expectation written for this sound'];
  if (m.bad) bad.push(`${m.bad} NaN`);
  if (m.peak < 0.2 || m.peak > 1) bad.push(`peak ${m.peak.toFixed(2)}`);
  if (m.rms < 0.01) bad.push(`almost silent, rms ${m.rms.toFixed(4)}`);
  if (Math.abs(m.dc) > 0.004) bad.push(`DC ${m.dc.toFixed(4)}`);
  if (m.loop ? m.seam > m.jump : m.first > 0.01 || m.last > 0.01) bad.push(m.loop ? `seam ${m.seam.toFixed(3)}` : `click, ends at ${m.first.toFixed(3)} and ${m.last.toFixed(3)}`);
  if (m.dur < w[0] || m.dur > w[1]) bad.push(`lasts ${m.dur.toFixed(2)} s, want ${w[0]} to ${w[1]}`);
  if (m.cent < w[2] || m.cent > w[3]) bad.push(`centroid ${m.cent.toFixed(0)} Hz, want ${w[2]} to ${w[3]}`);
  if (!m.loop && m.attack > w[4]) bad.push(`attack ${m.attack.toFixed(0)} ms, want under ${w[4]}`);
  return bad;
}
function wav(path, chans, rate) {
  const n = chans[0].length, c = chans.length, b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, chans[k][i])) * 32767), 44 + (i * c + k) * 2);
  writeFileSync(path, b);
}
const floats = (b64) => { const b = Buffer.from(b64, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

// ---------------------------------------------------------------- in the page
const helpers = async () => {
  // Vite may serve an edited module under a time-stamped address: use the one the game itself loaded.
  const url = (f) => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes(f)).at(-1) ?? f;
  window.b64 = (x) => { const u = new Uint8Array(x.buffer, x.byteOffset, x.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  window.S = await import(url('/src/audio/sounds.ts'));
  window.SfxClass = (await import(url('/src/audio/sfx.ts'))).Sfx;
  const up = SfxClass.prototype.update;
  SfxClass.prototype.update = function (...a) { window.__sfx = this; return up.apply(this, a); };
  // Log every source that starts, so voices are counted from outside the mixer
  window.log = [];
  const Src = window.AudioBufferSourceNode;
  window.AudioBufferSourceNode = class extends Src {
    constructor(ctx, o) { super(ctx, o); this.rec = { buf: o.buffer, from: 0, to: 1e9, rate: o.playbackRate ?? 1, loop: !!o.loop }; }
    start(t, off) { super.start(t, off); this.rec.from = t; if (!this.rec.loop) this.rec.to = t + this.rec.buf.duration / this.rec.rate; window.log.push(this.rec); }
    stop(t) { super.stop(t); this.rec.to = Math.min(this.rec.to, t); }
  };
  window.nameOf = (sfx, buf) => { const i = sfx.bank.buffers.findIndex((l) => l.includes(buf)); return S.NAMES[i]; };
  window.most = (log) => { let n = 0; const ev = log.flatMap((l) => [[l.from, 1], [l.to, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); let best = 0; for (const [, d] of ev) best = Math.max(best, (n += d)); return best; };
  /** Run a frame callback inside an offline render: exact, faster than real time, and the samples can be checked. */
  window.offline = async (sfx, seconds, frame, rate = 44100, fps = 60) => {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
    sfx.attach(ctx); window.log = [];
    let k = 0, worst = 0, total = 0;
    const next = () => { const t0 = performance.now(); frame(k, ctx.currentTime); const ms = performance.now() - t0; total += ms; worst = Math.max(worst, ms); k++; if (k / fps < seconds - 0.01) ctx.suspend(k / fps).then(next); ctx.resume(); };
    ctx.suspend(0).then(next);
    const b = await ctx.startRendering();
    return { l: b.getChannelData(0), r: b.getChannelData(1), worst, total, frames: k };
  };
  window.stats = (o) => { let peak = 0, bad = 0, sq = 0; for (const c of [o.l, o.r]) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (!(a < 9)) bad++; if (a > peak) peak = a; sq += a * a; } return { peak, bad, rms: Math.sqrt(sq / o.l.length / 2) }; };
};

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
const open = async (path) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.routeWebSocket(/.*/, () => {}); // no live reload mid-test
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()); });
  await page.goto(`http://localhost:5173${path}`);
  await page.waitForFunction(() => window.__wd?.ready, null, { timeout: 90000 });
  await page.evaluate(`(${helpers.toString()})()`);
  return page;
};

try {
  const page = await open('/?shot=1&hud=0&wizard=red');

  // ---- every sound on its own
  const jobs = (await page.evaluate(() => S.JOBS)).filter(([n]) => n.includes(only));
  const index = []; let ms = 0, slowest = [0, ''], bytes = 0, okCount = 0;
  const all = [];
  for (const [name, k] of jobs) {
    const d = await page.evaluate((j) => { const r = S.render(j), s = S.SOUNDS[j[0]]; return { ...r, data: b64(r.data), loop: s?.loop ?? false, lv: s?.lv ?? 0 }; }, [name, k]);
    const x = floats(d.data);
    ms += d.ms; bytes += x.byteLength; if (d.ms > slowest[0]) slowest = [d.ms, `${name} ${k}`];
    writeFileSync(`${OUT}/raw/${name}_${k}.f32`, x);
    if (name === 'reverb') { index.push({ name, k, rate: d.rate, note: '' }); continue; }
    const m = measure(x, d.rate, d.loop), bad = verdict(name, m), gain = 10 ** ((d.lv - d.loud) / 20);
    if (gain > 2.5) bad.push(`needs gain ${gain.toFixed(1)} to reach its level`);
    const info = `${m.dur.toFixed(2)} s  peak ${m.peak.toFixed(2)}  centroid ${m.cent.toFixed(0).padStart(4)} Hz  attack ${m.attack.toFixed(0).padStart(3)} ms  loudness ${d.loud.toFixed(1)} -> ${d.lv} dB  ${d.ms.toFixed(0)} ms`;
    if (bad.length) say(false, `${name} ${k}`, `${bad.join(', ')}  |  ${info}`); else { okCount++; if (only || k === 0) console.log(`      ${name.padEnd(12)} ${info}`); }
    index.push({ name, k, rate: d.rate, note: `${m.dur.toFixed(2)}s ${m.cent.toFixed(0)}Hz${bad.length ? ' FAIL' : ''}` });
    if (k === 0) { const up = d.rate < 44100 ? Float32Array.from({ length: x.length * 2 }, (_, i) => x[i >> 1]) : x; all.push(up.map((v) => v * Math.min(1, gain * 3)), new Float32Array(15000)); }
  }
  say(okCount === index.filter((i) => i.name !== 'reverb').length, 'every sound', `${okCount} buffers are clean: level, ends, DC, length, attack, and brightness`);
  console.log(`      synthesis ${ms.toFixed(0)} ms in total (in a worker), slowest ${slowest[1]} at ${slowest[0].toFixed(0)} ms, ${(bytes / 1048576).toFixed(1)} MB`);
  writeFileSync(`${OUT}/raw/index.json`, JSON.stringify(index));
  const flat = new Float32Array(all.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of all) { flat.set(a, o); o += a.length; }
  if (!only) wav(`${OUT}/all.wav`, [flat], 44100);

  if (!only) {
    // ---- every event makes the sound it should
    const map = await page.evaluate(async () => {
      const sfx = new SfxClass(), g = __wd.game, p = { x: 3, y: 1, z: -4 }, d = { x: 0, y: 0, z: -1 };
      sfx.bank.start(); await sfx.bank.ready;
      const L = { x: 0, y: 1.6, z: 0, yaw: 0 }, base = { me: 1, g };
      const cases = {
        'cast bolt': [{ t: 'cast', who: 0, spell: 'bolt', p, dir: d }, 'bolt_cast'], 'cast wave': [{ t: 'cast', who: 0, spell: 'wave', p, dir: d }, 'wave_cast'],
        'cast fireball': [{ t: 'cast', who: 1, spell: 'fireball', p, dir: d }, 'fire_cast'], 'cast flame': [{ t: 'cast', who: 1, spell: 'flame', p, dir: d }, 'flame_start'],
        'impact bolt': [{ t: 'impact', spell: 'bolt', p, n: d, surf: 'planks', who: 0 }, 'bolt_hit'], 'impact bolt on a wizard': [{ t: 'impact', spell: 'bolt', p, n: d, surf: null, who: 0 }, 'splash'],
        'impact fireball': [{ t: 'impact', spell: 'fireball', p, n: d, surf: 'stone', who: 1 }, 'explosion'], 'impact wave': [{ t: 'impact', spell: 'wave', p, n: d, surf: null, who: 0 }, 'wave_crash'],
        wave: [{ t: 'wave', id: 5, p, dir: d, end: false }, 'wave_loop'],
        ...Object.fromEntries([['planks', 'brk_wood'], ['thatch', 'brk_straw'], ['plaster', 'brk_dust'], ['stone', 'brk_stone'], ['cloth', 'brk_cloth'], ['iron', 'brk_metal'], ['leaf', 'brk_leaf']].map(([mat, s]) => [`break ${mat}`, [{ t: 'break', p, at: p, mat, size: 2, fire: false }, s]])),
        ...Object.fromEntries([['timber', 'thud_wood'], ['thatch', 'thud_soft'], ['plaster', 'thud_dust'], ['stone', 'thud_stone'], ['iron', 'thud_metal']].map(([mat, s]) => [`thud ${mat}`, [{ t: 'thud', p, mat, speed: 7, size: 1.5 }, s]])),
        'collapse of one piece': [Array(2).fill({ t: 'collapse', p, mat: 'timber', size: 2.4 }), 'collapse_s'], 'collapse of a house': [Array(30).fill({ t: 'collapse', p, mat: 'timber', size: 2.4 }), 'collapse_l'],
        'collapse creaks': [{ t: 'collapse', p, mat: 'planks', size: 2 }, 'creak'], ignite: [{ t: 'ignite', p, mat: 'thatch' }, 'ignite'], burnout: [{ t: 'burnout', p, mat: 'planks', size: 2 }, 'burnout'],
        'steam small': [{ t: 'steam', p, amount: 0.5 }, 'steam_s'], 'steam big': [{ t: 'steam', p, amount: 2.5 }, 'steam_l'], 'groundfire out': [{ t: 'groundfire', p, out: true }, 'fire_out'], 'groundfire lit': [{ t: 'groundfire', p, out: false }, 'ignite'],
        jump: [{ t: 'jump', who: 1, p }, 'jump'], respawn: [{ t: 'respawn', who: 1, p }, 'respawn'], land: [{ t: 'land', who: 1, p, speed: 8 }, 'land'], step: [{ t: 'step', who: 1, p }, 'step'],
        hurt: [{ t: 'hurt', who: 1, by: 0, amount: 20, p, kind: 'bolt', dir: d }, 'hurt'], 'hurt by fire': [{ t: 'hurt', who: 1, by: 0, amount: 2, p, kind: 'burn', dir: d }, 'hurt_burn'], 'hit confirmed': [{ t: 'hurt', who: 0, by: 1, amount: 20, p, kind: 'fireball', dir: d }, 'hit'],
        'die blue': [{ t: 'die', who: 0, by: 1, p, kind: 'fireball', vel: d }, 'die_water'], 'die red': [{ t: 'die', who: 1, by: 0, p, kind: 'bolt', vel: d }, 'die_fire'], 'kill confirmed': [{ t: 'die', who: 0, by: 1, p, kind: 'fireball', vel: d }, 'kill'],
        empty: [{ t: 'empty', who: 1 }, 'empty'], 'match won': [{ t: 'match', winner: 1 }, 'win'], 'match lost': [{ t: 'match', winner: 0 }, 'lose'], reset: [{ t: 'reset' }, 'newmatch'],
      };
      const bad = [], heard = new Set();
      for (const [n, [ev, want]] of Object.entries(cases)) {
        await offline(sfx, 0.12, (k) => { if (k === 2) for (const e of [ev].flat()) sfx.event(e, base.me, g); sfx.update(1 / 60, L, g); });
        const names = log.map((l) => nameOf(sfx, l.buf)); names.forEach((x) => heard.add(x));
        if (!names.includes(want)) bad.push(`${n} gave ${names.join('+') || 'nothing'}, not ${want}`);
        // a fresh start for the next case
        for (const w of sfx.wishes) w.t = -9; for (const l of sfx.moving) { l.v = null; l.until = -1; l.key = -1; } sfx.beds.fill(null); sfx.wind = null; sfx.fall = 0; sfx.fallAt = sfx.bigAt = -9;
      }
      return { n: Object.keys(cases).length, bad, heard: [...heard] };
    });
    say(!map.bad.length, 'events to sounds', map.bad.length ? map.bad.join('; ') : `${map.n} event cases, ${map.heard.length} different sounds`);

    // ---- 400 events in one second, all near the listener, over a burning village
    const st = await page.evaluate(async () => {
      const sfx = new SfxClass(), g = __wd.game; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      sfx.bank.start(); await sfx.bank.ready;
      const mats = ['timber', 'planks', 'thatch', 'plaster', 'stone', 'cloth', 'leaf', 'iron'], at = () => ({ x: (rnd() - 0.5) * 24, y: rnd() * 4, z: (rnd() - 0.5) * 24 }), pick = (a) => a[Math.floor(rnd() * a.length)], d = { x: 1, y: 0, z: 0 };
      const make = [
        () => ({ t: 'collapse', p: at(), mat: pick(mats), size: 1 + rnd() * 4 }), () => ({ t: 'break', p: at(), at: at(), mat: pick(mats), size: 1 + rnd() * 3, fire: rnd() < 0.3 }), () => ({ t: 'thud', p: at(), mat: pick(mats), speed: 4 + rnd() * 8, size: 1 + rnd() * 2 }),
        () => ({ t: 'impact', spell: pick(['fireball', 'bolt', 'wave']), p: at(), n: d, surf: pick(mats), who: 1 }), () => ({ t: 'steam', p: at(), amount: rnd() * 3 }), () => ({ t: 'cast', who: pick([0, 1]), spell: pick(['bolt', 'fireball', 'wave']), p: at(), dir: d }),
        () => ({ t: 'hurt', who: pick([0, 1]), by: 1, amount: 20, p: at(), kind: 'fireball', dir: d }), () => ({ t: 'burnout', p: at(), mat: 'planks', size: 2 }), () => ({ t: 'ignite', p: at(), mat: 'thatch' }),
      ];
      g.wizards[0].flaming = g.wizards[1].flaming = true;
      const lit = g.structures.elements.filter((e) => e.def.mat !== 'stone').slice(0, 120); lit.forEach((e) => g.structures.burning.add(e));
      for (let i = 0; i < 3; i++) g.projectiles.push({ id: 900 + i, owner: 0, spell: 'fireball', p: at(), prev: at(), v: { x: 20, y: 0, z: 0 }, age: 0 });
      let sent = 0, inPool = 0;
      const o = await offline(sfx, 3, (k, t) => {
        if (t < 1) { const upTo = Math.min(400, Math.round((k + 1) * 400 / 60)); while (sent < upTo) { sfx.event(pick(make)(), 1, g); sent++; } for (let i = 0; i < 2; i++) sfx.event({ t: 'wave', id: 50 + i, p: at(), dir: d, end: false }, 1, g); }
        sfx.update(1 / 60, { x: 0, y: 1.6, z: 0, yaw: k * 0.05 }, g); inPool = Math.max(inPool, sfx.mixer.active());
      });
      lit.forEach((e) => g.structures.burning.delete(e)); g.projectiles.length = 0; g.wizards[0].flaming = g.wizards[1].flaming = false;
      const full = o.l.filter((v) => Math.abs(v) > 0.955).length;
      return { ...stats(o), sent, started: log.length, inPool, sources: most(log), worst: o.worst, avg: o.total / o.frames, full, l: b64(o.l), r: b64(o.r) };
    });
    say(st.sent === 400 && st.inPool <= 28 && st.sources <= 36 && st.peak < 0.99 && !st.bad, 'stress', `${st.sent} events in 1 s, ${st.started} sounds started, ${st.inPool} voices at most (${st.sources} counting 18 ms fade-outs), peak ${st.peak.toFixed(3)}, ${st.full} samples at the ceiling, ${st.avg.toFixed(2)} ms per frame, worst ${st.worst.toFixed(1)} ms`);
    wav(`${OUT}/stress.wav`, [floats(st.l), floats(st.r)], 44100);

    // ---- a real duel, mixed offline
    const du = await page.evaluate(async (seconds) => {
      const wd = __wd; wd.start('red');
      const mine = new wd.Bot(wd.game, 1); wd.step(1 / 60);
      const sfx = window.__sfx; await sfx.bank.ready;
      const count = {}, ev = sfx.event; let events = 0;
      sfx.event = function (e, ...a) { count[e.t] = (count[e.t] ?? 0) + 1; events++; return ev.call(this, e, ...a); };
      const upd = sfx.update; let own = 0, n = 0, top = 0; // time spent in the sound code alone
      sfx.update = function (...a) { const t = performance.now(); upd.apply(this, a); const m = performance.now() - t; own += m; n++; top = Math.max(top, m); };
      // At 48 kHz, as on most machines. Near the end the closest house loses its walls, for a real collapse.
      const R = 48000, o = await offline(sfx, seconds, (k) => {
        if (k === (seconds - 6) * 60) {
          const w = wd.game.wizards[1].pos, far = (s) => Math.hypot((s.min.x + s.max.x) / 2 - w.x, (s.min.z + s.max.z) / 2 - w.z);
          const house = wd.game.structures.list.filter((s) => s.els.filter((e) => e.state === 0).length > 40).sort((a, b) => far(a) - far(b))[0];
          for (const e of house?.els ?? []) if (e.center.y < house.max.y * 0.45) wd.game.structures.damage(e, 9999, e.center, 5, 3);
        }
        wd.input(mine.update(1 / 60)); wd.step(1 / 60);
      }, R);
      wd.input(null); delete sfx.event; delete sfx.update;
      const lvl = []; for (let i = 0; i + R <= o.l.length; i += R) { let s = 0; for (let j = i; j < i + R; j++) s += o.l[j] ** 2 + o.r[j] ** 2; lvl.push(Math.round(10 * Math.log10(s / R / 2 + 1e-12))); }
      const w50 = []; for (let i = 0; i + 2400 <= o.l.length; i += 2400) { let s = 0; for (let j = i; j < i + 2400; j++) s += o.l[j] ** 2 + o.r[j] ** 2; w50.push(10 * Math.log10(s / 4800 + 1e-12)); }
      w50.sort((a, b) => a - b); const punch = w50[Math.floor(w50.length * 0.98)] - w50[w50.length >> 1]; // how far big moments rise above the usual level
      const names = {}; for (const l of log) { const q = nameOf(sfx, l.buf); names[q] = (names[q] ?? 0) + 1; }
      return { ...stats(o), events, count, names, lvl, punch, sources: most(log), avg: own / n, top, l: b64(o.l), r: b64(o.r) };
    }, SECONDS);
    say(du.peak > 0.1 && du.peak < 0.99 && !du.bad && du.sources <= 36 && du.names.newmatch === 1 && du.names.collapse_l >= 1, 'duel mix', `${SECONDS} s, ${du.events} events, peak ${du.peak.toFixed(2)}, big moments ${du.punch.toFixed(1)} dB above the median, at most ${du.sources} sources, sound code ${du.avg.toFixed(3)} ms per frame, worst ${du.top.toFixed(1)} ms`);
    console.log(`      level per second (dB): ${du.lvl.join(' ')}`);
    console.log(`      played: ${Object.entries(du.names).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n} ${c}`).join(', ')}`);
    wav(`${OUT}/duel.wav`, [floats(du.l), floats(du.r)], 48000);
    await page.close();

    // ---- the way a player gets there: menu, click, real output device, pause
    const live = await open('/?shot=1');
    await live.evaluate(() => __wd.step(0.5)); // the menu is on screen for a moment
    await live.getByText('Play fire').click({ timeout: 10000 });
    const lv = await live.evaluate(async (seconds) => {
      const wd = __wd, sfx = window.__sfx, mine = new wd.Bot(wd.game, wd.game.wizards.findIndex((w) => w.kind === 'red')), wait = (t) => new Promise((r) => setTimeout(r, t));
      const inWorker = performance.getEntriesByType('resource').some((e) => e.name.includes('/audio/worker')); await sfx.bank.ready;
      for (let k = 0; k < seconds * 60; k++) { wd.input(mine.update(1 / 60)); wd.step(1 / 60); if (k % 3 === 2) await wait(12); }
      const state = sfx.ctx?.state, started = log.length, names = new Set(log.map((l) => nameOf(sfx, l.buf))).size;
      await wait(1100); const paused = sfx.ctx?.state; wd.step(1 / 60); await wait(150); wd.step(1 / 60);
      return { inWorker, state, started, names, paused, again: sfx.ctx?.state, ms: sfx.bank.ms };
    }, SECONDS);
    say(lv.state === 'running' && lv.started > 50 && lv.paused === 'suspended' && lv.again === 'running', 'live page', `menu click starts sound (${lv.state}), ${SECONDS} s of both wizards fighting, ${lv.started} sounds of ${lv.names} kinds, pause ${lv.paused}, resume ${lv.again}, synthesis ${lv.ms.toFixed(0)} ms${lv.inWorker ? ' in a worker' : ''}`);
  }
} catch (e) { say(false, 'test run', e.message.split('\n').slice(0, 3).join(' ')); }
say(!errs.length, 'page errors', errs.length ? errs.slice(0, 3).join(' | ') : 'none');
await browser.close();

// ---------------------------------------------------------------- pictures: waveform over spectrogram, log frequency
const py = `
import json, sys, numpy as np, wave
from PIL import Image, ImageDraw
out = sys.argv[1]; idx = json.load(open(out + "/raw/index.json"))
W, HW, HS = 300, 60, 150
stops = np.array([[0,0,4],[40,11,84],[101,21,110],[159,42,99],[212,72,66],[245,125,21],[250,193,39],[252,255,164]], float)
def color(v): v = np.clip(v, 0, 1) * 7; i = np.minimum(v.astype(int), 6); f = (v - i)[..., None]; return (stops[i] * (1 - f) + stops[i + 1] * f).astype(np.uint8)
def picture(x, rate, w=W):
    n = 1024 if len(x) > 9000 else 512
    hop = max(1, len(x) // w); pad = np.concatenate([np.zeros(n // 2), x, np.zeros(n)])
    k = np.arange(w) * len(x) // w; fr = np.stack([pad[i:i + n] for i in k]) * np.hanning(n)
    mag = 20 * np.log10(np.abs(np.fft.rfft(fr)) + 1e-9).T; mag -= mag.max()
    fq = 40 * (16000 / 40) ** (np.arange(HS)[::-1] / HS); b = np.minimum(fq / rate * n, n // 2)
    lo = b.astype(int); hi = np.minimum(lo + 1, n // 2); f = (b - lo)[:, None]
    s = color((mag[lo] * (1 - f) + mag[hi] * f + 70) / 70); s[fq > rate / 2] = 0
    wv = np.full((HW, w, 3), 18, np.uint8)
    for i in range(w):
        seg = x[i * len(x) // w: max((i + 1) * len(x) // w, i * len(x) // w + 1)]; a, c = seg.max(), seg.min()
        wv[int(HW / 2 - a * HW / 2):int(HW / 2 - c * HW / 2) + 1, i] = (120, 200, 255)
    return np.vstack([wv, s])
def sheet(items, path, cols, w=W):
    ch = HW + HS + 16; rows = -(-len(items) // cols); im = Image.new("RGB", (cols * (w + 6), rows * ch), (40, 40, 46)); d = ImageDraw.Draw(im)
    for i, (label, x, rate) in enumerate(items):
        px, py = (i % cols) * (w + 6), (i // cols) * ch; im.paste(Image.fromarray(picture(x, rate, w)), (px, py + 14)); d.text((px + 3, py + 1), label, fill=(240, 240, 240))
        for f in (100, 1000, 10000): y = py + 14 + HW + HS - int(np.log(f / 40) / np.log(400) * HS); d.line((px, y, px + 5, y), fill=(255, 255, 255))
    im.save(path); print("      " + path)
items = [(f"{e['name']} {e['k']}  {e['note']}", np.fromfile(f"{out}/raw/{e['name']}_{e['k']}.f32", np.float32), e["rate"]) for e in idx if e["k"] == 0 or len(idx) < 20]
for p in range(0, len(items), 20): sheet(items[p:p + 20], f"{out}/sheet_{p // 20 + 1}.png", 5)
mixes = []
for n in ("duel", "stress"):
    try: w = wave.open(f"{out}/{n}.wav"); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, 2) / 32768; mixes += [(f"{n}, {side}", a[:, c], w.getframerate()) for c, side in enumerate(("left", "right"))]
    except FileNotFoundError: pass
if mixes: sheet(mixes, f"{out}/mixes.png", 1, 1500)
`;
const pic = spawnSync('python3', ['-', OUT], { input: py, encoding: 'utf8' });
process.stdout.write(pic.stdout); if (pic.status) say(false, 'pictures', pic.stderr.split('\n').slice(-3).join(' '));
console.log(failed ? `${failed} FAILED` : 'all passed');
process.exit(failed ? 1 : 0);
