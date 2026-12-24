#!/usr/bin/env node
// Simulation tests. Each runs in its own headless page against the real game with rendering off.
//   ./wd test            all tests
//   ./wd test strafe     only tests whose name contains "strafe"
import { chromium } from 'playwright';

const T = {
  // ---- what the player is told about their computer
  'graphics cards are named, and drawing without one is noticed'() {
    const all = [
      ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002484) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'NVIDIA GeForce RTX 3070', false],
      ['ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Intel(R) UHD Graphics 620', false],
      ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'AMD Radeon(TM) Graphics', false],
      ['ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'Apple M1', false],
      ['ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)', 'Intel(R) UHD Graphics 620 (KBL GT2)', false],
      ['ANGLE (AMD, AMD Radeon RX 6800 XT (0x000073BF) Direct3D11 vs_5_0 ps_5_0, D3D11-31.0.1)', 'AMD Radeon RX 6800 XT', false],
      ['ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 3070/PCIe/SSE2, OpenGL 4.5.0)', 'NVIDIA GeForce RTX 3070', false],
      // Firefox: the model is made up, only the maker is true
      ['ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar', 'NVIDIA graphics, exact model hidden by Firefox', false, 'NVIDIA GeForce GTX 980'],
      ['ANGLE (AMD, Radeon HD 3200 Graphics Direct3D11 vs_5_0 ps_5_0), or similar', 'AMD graphics, exact model hidden by Firefox', false, 'Radeon HD 3200 Graphics'],
      ['ANGLE (Intel, Intel(R) HD Graphics Direct3D11 vs_5_0 ps_5_0), or similar', 'Intel graphics, exact model hidden by Firefox', false, 'Intel(R) HD Graphics'],
      ['ANGLE (Apple, ANGLE Metal Renderer: Apple M1), or similar', 'Apple graphics, exact model hidden by Firefox', false, 'Apple M1'],
      ['GeForce GTX 980, or similar', 'NVIDIA graphics, exact model hidden by Firefox', false, 'GeForce GTX 980'],
      ['ANGLE (Samsung Xclipse 920) on Vulkan, or similar', 'unknown graphics, exact model hidden by Firefox', false, 'Samsung Xclipse 920'],
      ['Generic Renderer', 'unknown graphics, exact model hidden by Firefox', false, 'Generic Renderer'],
      ['ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0), or similar', null, true],
      ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', null, true],
      ['ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)', null, true],
      ['llvmpipe, or similar', null, true],
    ];
    return import('/src/render/gpu.ts').then(({ describe }) => {
      const bad = all.filter(([raw, name, software, standIn = '']) => { const d = describe(raw); return d.software !== software || (name && (d.name !== name || d.standIn !== standIn)); }).map(([raw]) => `${raw} -> ${JSON.stringify(describe(raw))}`);
      return [!bad.length, bad.join(' | ') || `${all.length} kinds recognized`];
    });
  },
  // ---- movement
  'run and sprint reach their speeds'() {
    const { g, tick, w } = setup('blue');
    clearLane(g); w.pos = { x: 0, y: 0, z: 30 };
    const run = tick(2, { fwd: 1, yaw: 0 }), a = speed(w);
    tick(1.5, { fwd: 1, yaw: 0, sprint: true }); const b = speed(w);
    void run;
    return [Math.abs(a - 7.2) < 0.15 && Math.abs(b - 9) < 0.15, `run ${a.toFixed(2)} m/s, sprint ${b.toFixed(2)} m/s`];
  },
  'crossing the village takes about 10 seconds at a sprint'() {
    const { g, tick, w } = setup('blue');
    clearLane(g); w.pos = { x: 0, y: 0, z: 34.5 };
    let t = 0; while (w.pos.z > -34.5 && t < 20) { tick(0.1, { fwd: 1, yaw: 0, sprint: true }); t += 0.1; }
    return [t > 6.5 && t < 12, `${t.toFixed(1)} s over 69 m, straight line`];
  },
  'jump height clears a crate'() {
    const { g, tick, w } = setup('blue');
    clearLane(g); w.pos = { x: 0, y: 0, z: 10 }; tick(0.1, {});
    let top = 0; tick(0.01, { jump: true }); for (let i = 0; i < 90; i++) { tick(1 / 120, { jump: true }); top = Math.max(top, w.pos.y); }
    return [top > 1.05 && top < 1.25, `peak ${top.toFixed(2)} m`];
  },
  'strafe jumping beats sprint speed'() {
    const { g, tick, w } = setup('blue');
    clearLane(g);
    w.pos = { x: -30, y: 0, z: 30 };
    let side = 1, top = 0, held = false;
    const yaw = -Math.PI / 4;
    tick(1, { fwd: 1, yaw, sprint: true });
    const start = speed(w);
    for (let i = 0; i < 120 * 5; i++) {
      // Aim the wish direction at the angle that gains most: just past where projected speed meets the limit
      const v = speed(w), va = Math.atan2(-w.vel.x, -w.vel.z), lim = 7.8, gain = 7.8 / 120;
      const off = Math.acos(Math.min(1, Math.max(-1, (lim - gain) / Math.max(v, lim))));
      // fwd + side input points 45 degrees off the view
      held = !w.onGround ? i % 2 === 0 : true;
      tick(1 / 120, { fwd: 1, side, yaw: side > 0 ? va - (off - Math.PI / 4) : va + (off - Math.PI / 4), sprint: true, jump: held });
      if (i % 90 === 89) side = -side;
      if (!w.onGround) top = Math.max(top, speed(w));
      if (Math.abs(w.pos.x) > 34 || Math.abs(w.pos.z) > 34) break;
    }
    return [top > start * 1.25 && top < 22, `sprint ${start.toFixed(1)} -> ${top.toFixed(1)} m/s`];
  },
  'holding forward while hopping does not gain speed'() {
    const { g, tick, w } = setup('blue');
    clearLane(g); w.pos = { x: 0, y: 0, z: 34 };
    let top = 0; for (let i = 0; i < 120 * 4; i++) { tick(1 / 120, { fwd: 1, yaw: 0, sprint: true, jump: i % 2 === 0 }); top = Math.max(top, speed(w)); }
    return [top < 9.2, `top ${top.toFixed(2)} m/s`];
  },
  'landing neither bounces nor adds speed'() {
    const { g, tick, w } = setup('blue'), bad = [];
    clearLane(g);
    for (const y of [0.01, 0.02, 0.05, 0.3, 1, 3]) for (const vz of [0, -7]) {
      w.pos = { x: 5, y, z: 25 }; w.vel = { x: 0, y: 0, z: vz }; w.onGround = false;
      let landed = false, up = 0, top = 0;
      for (let i = 0; i < 100; i++) { tick(1 / 120, {}); if (w.onGround) landed = true; if (landed) up = Math.max(up, w.vel.y); top = Math.max(top, speed(w)); }
      if (!w.onGround || up > 0.05 || top > Math.abs(vz) + 0.01) bad.push(`from ${y} m at ${vz}: ground ${w.onGround}, up ${up.toFixed(2)}, speed ${top.toFixed(2)}`);
    }
    return [!bad.length, bad.length ? bad.join('; ') : '12 drops, all settle'];
  },
  'a fireball sets the smithy on fire'() {
    const { g, tick, put } = setup('red'), s = g.structures.list.find((k) => k.def.name === 'house_d');
    const t = s.els.filter((e) => e.def.mat === 'timber' && e.center.y > 0.8 && e.center.y < 2)[0];
    aimAt(g, put, t, 6); tick(0.4, {}); tick(0.05, { fire1: true }); tick(1.2, {});
    const at = s.els.filter((e) => e.burning).length; let peak = at; for (let i = 0; i < 40; i++) { tick(1, {}); peak = Math.max(peak, s.els.filter((e) => e.burning).length); }
    return [at >= 1 && peak >= 6, `${at} burning after the hit, ${peak} at the peak within 40 s`];
  },
  'walls stop you, steps do not'() {
    const { g, tick, w } = setup('blue');
    clearLane(g, true);
    g.brushes.addBox({ x: -3, y: 0, z: 9 }, { x: 3, y: 0.42, z: 10 }, 'step', false);
    g.brushes.addBox({ x: -3, y: 0, z: 0 }, { x: 3, y: 1.6, z: 1 }, 'wall', false);
    w.pos = { x: 0, y: 0, z: 14 };
    let climbed = 0; for (let i = 0; i < 240; i++) { tick(1 / 120, { fwd: 1, yaw: 0 }); climbed = Math.max(climbed, w.pos.y); }
    return [climbed > 0.4 && climbed < 0.6 && Math.abs(w.pos.z - 1.36) < 0.05, `climbed ${climbed.toFixed(2)} m, stopped at z ${w.pos.z.toFixed(2)}`];
  },
  // ---- destruction
  'a fireball knocks a hole in a wall'() {
    const { g, house, put, tick } = setup('red');
    const p = house.els.filter((e) => e.def.mat === 'plaster').sort((a, b) => a.center.y - b.center.y)[2];
    aimAt(g, put, p); tick(0.4, {}); tick(0.05, { fire1: true }); tick(1, {});
    return [p.state !== 0, `panel state ${p.state}, ${g.debris.list.length} loose pieces`];
  },
  'losing its posts brings a house down'() {
    const { g, house, tick } = setup('red');
    const roof = house.els.filter((e) => e.center.y > house.max.y * 0.62), before = roof.length;
    for (const e of house.els) if (e.center.y < house.max.y * 0.45) g.structures.damage(e, 9999, e.center, 5, 3);
    tick(3, {});
    const left = roof.filter((e) => e.state === 0).length;
    return [left === 0, `${before} roof elements, ${left} still floating`];
  },
  'one missing panel does not collapse a house'() {
    const { g, house, tick } = setup('red');
    const p = house.els.find((e) => e.def.mat === 'plaster');
    g.structures.damage(p, 9999, p.center, 5, 3); tick(3, {});
    const gone = house.els.filter((e) => e.state !== 0).length;
    return [gone <= 5, `${gone} of ${house.els.length} elements affected`];
  },
  'nothing falls on its own'() {
    const { g, tick } = setup('red');
    for (const s of g.structures.list) s.check = 0.01;
    tick(3, {});
    const bad = {}; for (const e of g.structures.elements) if (e.state !== 0) { const k = `${e.st.def.name}:${e.idx}:${e.def.mat}`; bad[k] = (bad[k] ?? 0) + 1; }
    return [Object.keys(bad).length === 0, Object.keys(bad).length ? `unsupported: ${Object.keys(bad).slice(0, 12).join(' ')}` : `${g.structures.elements.length} elements stand`];
  },
  'debris is capped and cleaned up'() {
    const { g, tick } = setup('red');
    let peak = 0;
    for (const s of g.structures.list.slice(0, 5)) for (const e of s.els) g.structures.damage(e, 9999, e.center, 5, 5);
    for (let i = 0; i < 20; i++) { tick(0.1, {}); peak = Math.max(peak, g.debris.list.length); }
    tick(24, {});
    return [peak <= 150 && g.debris.list.length < 10, `peak ${peak}, ${g.debris.list.length} left after 26 s`];
  },
  // ---- elements
  'fire spreads and burns a house down'() {
    const { g, house, tick } = setup('red');
    const t = house.els.find((e) => e.def.mat === 'thatch'), flam = house.els.filter((e) => ['timber', 'planks', 'boards', 'thatch'].includes(e.def.mat));
    g.structures.heat(t, 2); let peak = 0, half = 0;
    for (let i = 0; i < 75; i++) { tick(1, {}); peak = Math.max(peak, house.els.filter((e) => e.burning).length); if (!half && flam.filter((e) => e.state === 2).length > flam.length / 2) half = i + 1; }
    const left = flam.filter((e) => e.state !== 2).length;
    return [peak > 15 && left < flam.length * 0.35, `peak ${peak} burning, half gone at ${half} s, ${left}/${flam.length} left at 75 s`];
  },
  'a tidal wave puts a fire out with steam'() {
    const { g, house, put, tick } = setup('blue');
    for (const e of house.els) if (e.center.y < 2.2) g.structures.heat(e, 9);
    const before = house.els.filter((e) => e.burning).length;
    const steam0 = window.__steam; const p = house.els.find((e) => e.burning);
    aimAt(g, put, p, 6); tick(0.4, {}); tick(0.05, { fire2: true }); tick(1.5, {});
    const after = house.els.filter((e) => e.burning).length;
    return [before > 5 && after < before * 0.75 && window.__steam > steam0, `burning ${before} -> ${after}, ${window.__steam - steam0} steam bursts`];
  },
  'a burning house can be saved'() {
    const { g, house, put, tick } = setup('blue');
    for (const e of house.els) if (e.idx % 9 === 0) g.structures.heat(e, 3);
    tick(2.5, {});
    const lit = house.els.filter((e) => e.burning).length, c = house.at, s = Math.sin(house.yaw), k = Math.cos(house.yaw);
    let waves = 0; const trail = [];
    for (; waves < 6 && house.els.some((e) => e.burning); waves++) { // from the front, then the back, as mana allows
      const d = waves % 2 ? -8 : 8, x = waves % 4 < 2 ? 1.2 : -1.2;
      put(c.x + x * k + d * s, 0, c.z - x * s + d * k, Math.atan2(d * s, d * k), 0);
      tick(0.1, {}); tick(0.05, { fire2: true }); tick(1.2, {}); const now = house.els.filter((e) => e.burning).length; tick(2.3, {}); trail.push(now + '/' + house.els.filter((e) => e.burning).length + '/n' + g.structures.elements.filter((e) => e.burning && e.st !== house).length);
    }
    tick(8, {});
    const left = house.els.filter((e) => e.burning).length, broken = house.els.filter((e) => e.state === 2).length;
    return [lit > 20 && !left && broken < house.els.length * 0.25, `${lit} burning, then ${trail.join(', ')} after each wave, ${left} relit 8 s later, ${broken}/${house.els.length} lost`];
  },
  'wet things resist fire'() {
    const { g, house, tick } = setup('red');
    const [a, b] = house.els.filter((e) => e.def.mat === 'thatch');
    g.structures.douse(a.center, 0.3, 1); g.structures.heat(a, 1); g.structures.heat(b, 1); tick(0.1, {});
    return [!a.burning && b.burning, `wet ${a.burning ? 'burns' : 'does not burn'}, dry ${b.burning ? 'burns' : 'does not burn'}`];
  },
  'fire and water cancel in the air'() {
    const { g, tick } = setup('red'), v = g.events;
    clearLane(g, true); void v;
    g.wizards[0].pos = { x: 0, y: 0, z: 25 }; g.wizards[1].pos = { x: 0, y: 0, z: -25 };
    g.projectiles.push({ id: 9001, owner: 0, spell: 'bolt', p: { x: 0, y: 1.5, z: 5 }, prev: { x: 0, y: 1.5, z: 5 }, v: { x: 0, y: 0, z: -40 }, age: 0 }, { id: 9002, owner: 1, spell: 'fireball', p: { x: 0, y: 1.5, z: -5 }, prev: { x: 0, y: 1.5, z: -5 }, v: { x: 0, y: 0, z: 25 }, age: 0 });
    const s0 = window.__steam; tick(0.4, {});
    return [g.projectiles.length === 0 && window.__steam > s0, `${g.projectiles.length} projectiles left`];
  },
  // ---- layout
  'every asset in the layout exists'() {
    const { wd, g } = setup('blue'), want = new Set(wd.LEVEL.placements.map((p) => p.asset)), miss = [...want].filter((n) => !wd.lib.structures.has(n));
    return [!miss.length && g.structures.list.length === wd.LEVEL.placements.length, miss.length ? `missing: ${miss.join(' ')}` : `${want.size} assets placed ${g.structures.list.length} times, ${g.structures.elements.length} elements`];
  },
  'structures do not run into each other'() {
    const { g } = setup('blue'), bad = [], join = /^(wall|gate|tower|stairs|fieldwall|fence)/;
    const deep = (a, b) => { // how far two convex hulls overlap, by the best separating axis among their face normals
      let best = 1e9;
      for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i < p.planes.length; i += 4) { let m = 1e9; for (let k = 0; k < q.points.length; k += 3) m = Math.min(m, q.points[k] * p.planes[i] + q.points[k + 1] * p.planes[i + 1] + q.points[k + 2] * p.planes[i + 2] - p.planes[i + 3]); best = Math.min(best, -m); }
      return best;
    };
    const L = g.structures.list;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (['x', 'y', 'z'].some((k) => a.min[k] > b.max[k] || b.min[k] > a.max[k]) || (join.test(a.def.name) && join.test(b.def.name))) continue;
      let w = 0; for (const e of a.els) for (const f of b.els) if (!['x', 'y', 'z'].some((k) => e.hull.min[k] > f.hull.max[k] || f.hull.min[k] > e.hull.max[k])) w = Math.max(w, deep(e.hull, f.hull));
      if (w > 0.12) bad.push(`${a.def.name}(${a.at.x},${a.at.z})+${b.def.name}(${b.at.x},${b.at.z}) ${w.toFixed(2)}`);
    }
    return [!bad.length, bad.length ? bad.join('; ') : `${L.length} structures`];
  },
  'spawn points are open and connected, and high ground can be reached'() {
    const { wd, g } = setup('blue'), nav = new wd.Bot(g, 0).nav, S = wd.LEVEL.spawns, H = { x: 0.36, y: 0.875, z: 0.36 };
    const stuck = S.filter((s) => { const c = { x: s.p.x, y: s.p.y + 0.9, z: s.p.z }; return g.brushes.trace(c, c, H.x, H.y, H.z).startSolid; }).length;
    const far = S.filter((s) => { const p = nav.path(s.p, { x: 3, y: 0, z: 3 }), e = p.at(-1); return !e || Math.hypot(e.x - 3, e.z - 3) > 1.6; }).length;
    const goals = { 'wall walk': [10, 3.6, -30], 'other wall walk': [-10, 3.6, -30], 'over the gate': [0, 3.6, -30] }, no = [];
    for (const [n, [x, y, z]] of Object.entries(goals)) { const e = nav.path({ x: 0.5, y: 0, z: 12 }, { x, y, z }).at(-1); if (!e || Math.abs(e.y - y) > 0.5 || Math.hypot(e.x - x, e.z - z) > 2) no.push(`${n} (${e ? [e.x, e.y, e.z].map((v) => v.toFixed(1)) : 'no path'})`); }
    return [!stuck && !far && !no.length, `${S.length} spawns, ${stuck} blocked, ${far} cut off${no.length ? `, unreachable: ${no.join(', ')}` : ', walls reachable'}`];
  },
  // ---- game
  'bot against bot plays a full duel'() {
    const { wd, g } = setup('blue');
    const a = new wd.Bot(g, 0), b = new wd.Bot(g, 1);
    let walked = 0, idle = 0, worst = 0, worstAt = '', slow = 0, resets = 0, kills = 0, by = [0, 0], fires = 0, broke = 0, last = g.wizards.map((w) => ({ ...w.pos }));
    const t0 = performance.now();
    for (let i = 0; i < 120 * 100; i++) {
      const s = performance.now(); g.step([a.update(1 / 120), b.update(1 / 120)]); const ms = performance.now() - s, ev = g.drain(), reset = ev.some((e) => e.t === 'reset');
      if (reset) resets++; else { if (ms > 8) slow++; if (ms > worst) { worst = ms; worstAt = `${(i / 120).toFixed(1)} s, ${g.structures.burning.size} burning, ${g.debris.list.length} debris, ${ev.length} events`; } }
      for (const e of ev) { if (e.t === 'die') { kills++; if (e.by !== e.who) by[e.by]++; } if (e.t === 'ignite') fires++; if (e.t === 'break') broke++; if (e.t === 'break' || e.t === 'collapse' || e.t === 'burnout') for (const n of [a, b]) n.nav.invalidate({ x: e.p.x - 1, y: 0, z: e.p.z - 1 }, { x: e.p.x + 1, y: 0, z: e.p.z + 1 }); }
      if (i % 240 === 239) { g.wizards.forEach((w, k) => { const d = Math.hypot(w.pos.x - last[k].x, w.pos.z - last[k].z); walked += d; if (w.alive && d < 0.6) idle++; last[k] = { ...w.pos }; }); }
    }
    const ms = (performance.now() - t0) / (120 * 100), ok = g.wizards.every((w) => Number.isFinite(w.pos.x + w.pos.y + w.pos.z + w.hp));
    return [ok && kills >= 3 && idle < 14 && ms < 2, `${kills} kills in 100 s (blue ${by[0]}, red ${by[1]}), ${resets} matches finished, ${broke} broken, ${fires} ignitions, idle ${idle}/100, ${ms.toFixed(2)} ms per tick, worst ${worst.toFixed(0)} ms at ${worstAt}, ${slow} over 8 ms`];
  },
  'a new match rebuilds the village'() {
    const { g, tick } = setup('red');
    for (const s of g.structures.list.slice(0, 3)) for (const e of s.els) g.structures.damage(e, 9999, e.center, 5, 5);
    tick(2, {}); const broken = g.structures.elements.filter((e) => e.state).length, n0 = g.brushes.count;
    g.restart(); tick(0.5, {});
    return [broken > 50 && g.structures.elements.every((e) => e.state === 0) && g.debris.list.length === 0 && g.brushes.count > n0, `${broken} broken, then all intact`];
  },
};

// Runs in the page. Shared helpers for every test.
const helpers = () => {
  window.__steam = 0;
  window.speed = (w) => Math.hypot(w.vel.x, w.vel.z);
  window.setup = (kind) => {
    const wd = window.__wd, g = wd.game;
    wd.start(kind);
    const me = kind === 'blue' ? 0 : 1, w = g.wizards[me], foe = g.wizards[1 - me], base = { yaw: 0, pitch: 0, fwd: 0, side: 0, jump: false, sprint: false, fire1: false, fire2: false };
    foe.pos = { x: 33, y: 0, z: 33 };
    const cmd = { ...base };
    const tick = (s, c) => { Object.assign(cmd, { fwd: 0, side: 0, jump: false, sprint: false, fire1: false, fire2: false }, c); for (let i = 0; i < Math.round(s * 120); i++) { const cs = []; cs[me] = cmd; cs[1 - me] = base; g.step(cs); for (const e of g.drain()) if (e.t === 'steam') window.__steam++; } };
    const put = (x, y, z, yaw, pitch) => { w.pos = { x, y, z }; w.vel = { x: 0, y: 0, z: 0 }; cmd.yaw = yaw; cmd.pitch = pitch; };
    return { wd, g, w, foe, tick, put, me, house: g.structures.list.find((s) => s.def.name === 'house_a') };
  };
  /** Remove structures so movement tests have open ground. */
  window.clearLane = (g) => { for (const e of g.structures.elements) if (e.brush) { g.brushes.remove(e.brush); e.brush = null; e.state = 2; } };
  /** Stand in front of an element, outside its house, and look at it. */
  window.aimAt = (g, put, e, dist = 7) => {
    const c = e.center, s = e.st, mx = (s.min.x + s.max.x) / 2, mz = (s.min.z + s.max.z) / 2;
    let best = null;
    for (let k = 0; k < 24; k++) for (const d of [dist, dist * 0.7]) { const a = (k / 24) * Math.PI * 2, p = { x: c.x + Math.cos(a) * d, y: 1.58, z: c.z + Math.sin(a) * d }; const t = g.brushes.trace(p, c); const sc = t.brush?.owner === e && !t.startSolid ? 10 + Math.hypot(p.x - mx, p.z - mz) : 0; if (sc && (!best || sc > best.sc)) best = { sc, p }; }
    if (!best) throw new Error('no clear line to the element');
    const dx = c.x - best.p.x, dy = c.y - 1.58, dz = c.z - best.p.z;
    put(best.p.x, 0, best.p.z, Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)));
  };
};

const filter = process.argv.slice(2).join(' ');
const todo = Object.entries(T).filter(([n]) => n.includes(filter));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;
const queue = [...todo], t0 = performance.now();
await Promise.all(Array.from({ length: Math.min(6, queue.length) }, async () => {
  const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
  await page.routeWebSocket(/.*/, () => {}); // no live reload mid-test
  for (let job; (job = queue.shift());) {
    const [name, fn] = job;
    const errs = [];
    const onErr = (e) => errs.push(e.message);
    page.on('pageerror', onErr);
    let ok = false, msg = '';
    try {
      await page.goto('http://localhost:5173/?shot=1&hud=0');
      await page.waitForFunction(() => window.__wd?.ready, null, { timeout: 90000 });
      await page.evaluate(helpers);
      [ok, msg] = await page.evaluate(`(function ${fn.toString().replace(/^'[^']*'/, 'test')})()`);
    } catch (e) { msg = e.message.split('\n')[0]; }
    page.off('pageerror', onErr);
    if (errs.length) { ok = false; msg += ` | page error: ${errs[0]}`; }
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${msg}`);
  }
}));
await browser.close();
console.log(`${todo.length - failed}/${todo.length} passed in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
process.exit(failed ? 1 : 0);
