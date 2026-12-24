// Browser client: input, camera, and the loop that ties the simulation to rendering and sound.
import * as THREE from 'three';
import { Sfx } from './audio/sfx';
import { Environment } from './render/env';
import { FX } from './render/fx';
import { ADVICE, graphics } from './render/gpu';
import { Ground } from './render/ground';
import { Materials, shared } from './render/materials';
import { Particles } from './render/particles';
import { Pipeline } from './render/post';
import { StructureView } from './render/structureView';
import { ViewModel } from './render/viewmodel';
import { WizardRig } from './render/wizardRig';
import { NetGame, type Trouble } from './net/client';
import { Bot } from './sim/bot';
import { DebrisWorld } from './sim/debris';
import { Game, TICK, type Kind } from './sim/game';
import { emptyCmd, MOVE, type InputCmd } from './sim/pmove';
import { Hud } from './ui/hud';
import { AssetLib } from './world/assets';
import { LEVEL as VILLAGE } from './world/layout';

const q = new URLSearchParams(location.search);
const SHOT = q.has('shot'); // scripted mode: time only advances when asked to
// ?only=house_b,cart puts just those assets on open ground, for checking one asset in the real game
const only = q.get('only')?.split(',').filter(Boolean);
const LEVEL = only ? { ...VILLAGE, placements: only.map((asset, i) => ({ asset, x: (i - (only.length - 1) / 2) * 10, z: 0, yaw: 0 })) } : VILLAGE;
const canvas = document.getElementById('view') as HTMLCanvasElement;
const hud = new Hud(document.getElementById('ui')!);
const renderer = (() => { try { return new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false }); } catch (e) { hud.loading(ADVICE.none); throw e; } })();
const card = graphics(renderer.getContext());
if (card.software && !SHOT) hud.notice(ADVICE.software);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const pipe = new Pipeline(renderer);
const scene = new THREE.Scene(), env = new Environment(scene), camera = new THREE.PerspectiveCamera(70, 1, 0.08, 900);
const mats = new Materials(), lib = new AssetLib(), sfx = new Sfx();

await Promise.all([mats.load(), lib.loadAll(), DebrisWorld.ready()]);
const game = new Game(LEVEL);
game.build(new Map([...lib.structures].map(([k, v]) => [k, v.def])));
const view = new StructureView(game.structures, game.debris, lib, mats);
const ground = new Ground(lib.models.get('ground')?.root ?? null, mats, LEVEL.half + 4);
const particles = new Particles(mats.tex.get('sprites')!);
const fx = new FX(game, particles, ground, lib, mats);
scene.add(view.group, ground.mesh, particles.mesh, fx.group);
const backdrop = lib.models.get('backdrop');
if (backdrop) { const b = backdrop.root.clone(true); b.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = mats.get((m.material as THREE.Material).name); m.receiveShadow = m.castShadow = false; } }); scene.add(b); }
const rigs = { blue: new WizardRig('blue', lib, mats), red: new WizardRig('red', lib, mats) };
scene.add(rigs.blue.root, rigs.red.root);
const vms = { blue: new ViewModel('blue', lib, mats), red: new ViewModel('red', lib, mats) };

let me = 0, bot = new Bot(game, 1), botOn = q.get('bot') !== '0';
let mode: 'menu' | 'play' | 'pause' = 'menu';
let free = false, stats = false;
const cmd: InputCmd = emptyCmd();
const prev = game.wizards.map((w) => new THREE.Vector3(w.pos.x, w.pos.y, w.pos.z));
const cur = prev.map((p) => p.clone());
let acc = 0, eyeLift = 0, dip = 0, roll = 0, fov = 70, hurtFx = 0;

/** A fresh village, seen as wizard `who`. */
function begin(who: number) {
  me = who;
  game.restart();
  game.drain();
  fx.event({ t: 'reset' }, camera.position);
  cmd.yaw = game.wizards[me].yaw; cmd.pitch = 0;
  hud.setKind(game.wizards[me].kind);
  game.wizards.forEach((w, i) => { cur[i].set(w.pos.x, w.pos.y, w.pos.z); prev[i].copy(cur[i]); });
  free = false;
}
function start(kind: Kind) {
  begin(kind === 'blue' ? 0 : 1);
  bot = new Bot(game, 1 - me);
  hud.versus('');
  mode = 'play';
  hud.screen('game');
}
function toMenu() {
  mode = 'menu'; online = false;
  keys.clear(); cmd.fire1 = cmd.fire2 = false;
  if (document.pointerLockElement) document.exitPointerLock();
  begin(me);
  hud.screen('menu');
}

// ---------------------------------------------------------------- playing over the network
const net = new NetGame(game, `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/match`);
let online = false, armed = false, guest = false; // armed: we are sending inputs. guest: came in through a link
const slide = new THREE.Vector3(); // corrections from the server, faded out so the view does not jerk
const WIZARD = { blue: 'blue water wizard', red: 'red fire wizard' };
const store = (v: object | null) => { try { if (v) sessionStorage.setItem('wd-seat', JSON.stringify(v)); else sessionStorage.removeItem('wd-seat'); } catch { /* private window */ } };
const stored = (): { code: string; token: string } | null => { try { return JSON.parse(sessionStorage.getItem('wd-seat') ?? 'null'); } catch { return null; } };
const setHash = (code: string) => history.replaceState(null, '', location.pathname + location.search.replace(/[?&]host=\w+/, '') + (code ? '#' + code : ''));
const versus = () => hud.versus({ bot: 'against the bot', friend: 'against your friend', away: 'friend is reconnecting' }[net.foe]);

/** What to show while the mouse is free: the invite, or just a way back in. */
function lobby(first = false) {
  mode = 'pause'; keys.clear(); cmd.fire1 = cmd.fire2 = false;
  hud.screen('game');
  const other = WIZARD[game.wizards[1 - me].kind], local = /^(localhost|127\.)/.test(location.hostname), lan = !net.link && location.protocol === 'http:';
  const alone = net.foe === 'bot';
  hud.panel({
    title: alone ? 'Invite a friend' : net.foe === 'friend' ? 'Your friend is here' : 'Your friend dropped out',
    text: alone ? `Send them this link. They play the ${other}, and a new match starts when they arrive. Until then you fight the bot.` : net.foe === 'friend' ? 'The duel goes on while you are here, so they can still hit you.' : 'Their seat is kept for a minute. The bot plays for them until they are back.',
    link: alone ? `${net.link ?? location.origin}/#${net.code}` : undefined,
    note: alone && lan ? (local ? 'This link only works on this computer. ' : 'This link only works in your home network. ') + 'For one that works anywhere, run ./wd share first.' : undefined,
    go: first && alone ? 'Start playing' : 'Back to the duel', onGo: () => { hud.panel(null); armed = true; mode = 'play'; lock(); },
    no: 'Leave the duel', onNo: quit,
  });
}
function quit() { net.leave(); store(null); setHash(''); hud.panel(null); toMenu(); }

net.onJoined = (back) => {
  store({ code: net.code, token: net.token }); setHash(net.code);
  slide.set(0, 0, 0);
  if (!back) begin(net.me);
  online = true;
  versus();
  if (back) { hud.toast('Connected again'); if (mode === 'play') hud.panel(null); else lobby(!armed); return; }
  if (guest && document.pointerLockElement) { armed = true; mode = 'play'; hud.panel(null); hud.screen('game'); } else { armed = false; lobby(true); }
};
net.onFoe = (foe, before) => {
  versus();
  hud.toast(foe === 'friend' ? (before === 'away' ? 'Your friend is back' : 'Your friend joined. New match!') : foe === 'away' ? 'Your friend lost the connection' : before === 'away' ? 'Your friend is gone. The bot takes over' : 'Your friend left. The bot takes over', 4);
  if (mode === 'pause') lobby(!armed);
};
net.onLost = () => { hud.versus('no connection'); hud.panel({ title: 'Connection lost', text: 'Trying to get you back into the duel.', no: 'Give up', onNo: quit }); };
net.onEnd = (why: Trouble) => {
  const text = {
    full: 'That duel already has two players.', gone: 'That duel is over. Start a new one and send your friend the new link.', busy: 'Too many duels are running right now. Try again in a few minutes.',
    idle: 'You were away for ten minutes, so your place was given up.', old: 'The game has been updated since you opened this page.', replaced: 'You opened this duel in another tab or window.', offline: 'The match server does not answer.',
  }[why];
  if (why !== 'replaced') store(null);
  if (why !== 'old') setHash('');
  toMenu();
  hud.panel({ title: why === 'old' ? 'Please reload' : why === 'offline' ? 'No connection' : 'This duel has ended', text, go: why === 'old' ? 'Reload the page' : 'Back to the menu', onGo: () => { if (why === 'old') location.reload(); else hud.panel(null); } });
};
net.onFix = (d, jump) => {
  if (jump) { slide.set(0, 0, 0); const p = game.wizards[me].pos; cur[me].set(p.x, p.y, p.z); prev[me].copy(cur[me]); return; }
  for (const v of [cur[me], prev[me]]) v.add(tmp.set(d.x, d.y, d.z));
  slide.sub(tmp);
};
let hosting: Kind = 'blue';
function host(k: Kind, here = false) { hosting = k; guest = false; hud.panel({ title: 'Setting up the duel…', no: 'Cancel', onNo: () => { net.leave(); hud.panel(null); } }); net.create(k, here); }
net.onMoved = async (port) => { // a friend can only reach the shared server, so the duel has to be there
  const there = `${location.protocol}//${location.hostname}:${port}/`;
  if (await fetch(there, { mode: 'no-cors', signal: AbortSignal.timeout(2500) }).then(() => true, () => false)) location.href = `${there}?host=${hosting}`; else host(hosting, true);
};

/** Opened through an invite link, or reloaded in the middle of a duel. */
async function arrive() {
  const code = location.hash.slice(1);
  if (!/^[a-z0-9]{6,20}$/.test(code) || code === net.code && online) return;
  if (online) { net.leave(); toMenu(); }
  const mine = stored(), join = (token = '') => { guest = true; lock(); hud.panel({ title: 'Joining…' }); net.join(code, token); };
  hud.screen('menu');
  hud.panel({ title: 'Looking for the duel…' });
  if (mine?.code === code) { hud.panel({ title: 'Welcome back', text: 'Your duel is still on.', go: 'Return to the duel', onGo: () => join(mine.token), no: 'Leave it', onNo: () => { store(null); setHash(''); hud.panel(null); } }); return; }
  const info = await net.peek(code);
  if (!info) net.onEnd('offline'); else if (info.state !== 'open') net.onEnd(info.state);
  else hud.panel({ title: 'You are invited to a duel', text: `You play the ${WIZARD[info.kind!]}. Move with W A S D, aim with the mouse, and cast with both mouse buttons.`, go: 'Join the duel', onGo: () => join(), no: 'Not now', onNo: () => { setHash(''); hud.panel(null); } });
}

// ---------------------------------------------------------------- input
const keys = new Set<string>();
let sens = Number(localStorage.getItem('wd-sens')) || 1;
const lock = () => { sfx.unlock(); if (!SHOT) { try { const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => hud.toast('Click again to capture the mouse')); } catch { /* the browser asked for another click */ } } };
hud.onPick = (k) => { start(k); lock(); };
hud.onResume = () => { mode = 'play'; hud.screen('game'); lock(); };
hud.onQuit = toMenu;
hud.onInvite = (k) => { sfx.unlock(); host(k); };
addEventListener('hashchange', () => void arrive());
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && mode === 'play' && !SHOT) { if (online) { lobby(); return; } mode = 'pause'; keys.clear(); cmd.fire1 = cmd.fire2 = false; hud.screen('pause'); } });
addEventListener('mousemove', (e) => {
  if (mode !== 'play' || (!document.pointerLockElement && !SHOT)) return;
  if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; // some browsers report a jump when the lock starts
  cmd.yaw -= e.movementX * 0.0022 * sens; cmd.pitch = THREE.MathUtils.clamp(cmd.pitch - e.movementY * 0.0022 * sens, -1.54, 1.54);
});
addEventListener('mousedown', (e) => { if (mode !== 'play') return; if (!document.pointerLockElement && !SHOT) { lock(); return; } if (e.button === 0) cmd.fire1 = true; if (e.button === 2) cmd.fire2 = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) cmd.fire1 = false; if (e.button === 2) cmd.fire2 = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => { keys.clear(); cmd.fire1 = cmd.fire2 = false; });
addEventListener('keydown', (e) => {
  if (['Space', 'F3', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyP') { pipe.pixel = !pipe.pixel; hud.toast(pipe.pixel ? 'Pixel mode' : 'Smooth mode'); }
  if (e.code === 'KeyM') { sfx.muted = !sfx.muted; hud.toast(sfx.muted ? 'Sound off' : 'Sound on'); }
  if (e.code === 'F3') { stats = !stats; hud.stats(stats ? '' : null); }
  if (e.code === 'Minus' || e.code === 'Equal') { sens = THREE.MathUtils.clamp(sens * (e.code === 'Equal' ? 1.12 : 1 / 1.12), 0.1, 6); localStorage.setItem('wd-sens', String(sens)); hud.toast(`Mouse speed ${sens.toFixed(2)}`); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
let scripted: Partial<InputCmd> | null = null;
function readInput() {
  const k = (a: string, b = '') => (keys.has(a) || keys.has(b) ? 1 : 0);
  cmd.fwd = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'); cmd.side = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
  cmd.jump = !!k('Space'); cmd.sprint = !!k('ShiftLeft', 'ShiftRight');
  if (scripted) Object.assign(cmd, scripted);
}

// ---------------------------------------------------------------- simulation step
let simMs = 0;
function advance(dt: number, real = dt) {
  const t0 = performance.now(), running = mode === 'play' || online;
  if (running) {
    acc = online ? Math.min(acc + real, 0.25) : Math.min(acc + dt, 0.1); // a shared match does not wait for a slow computer
    if (mode === 'play') readInput(); else { cmd.fwd = cmd.side = 0; cmd.jump = cmd.sprint = false; }
    while (acc >= TICK) {
      acc -= TICK;
      game.wizards.forEach((w, i) => { prev[i].set(w.pos.x, w.pos.y, w.pos.z); });
      const y0 = game.wizards[me].pos.y, grounded = game.wizards[me].onGround;
      if (online) { if (armed) net.tick(cmd); } else {
        const cmds: InputCmd[] = [];
        cmds[me] = cmd;
        cmds[1 - me] = botOn ? bot.update(TICK) : emptyCmd();
        if (!botOn) cmds[1 - me].yaw = game.wizards[1 - me].yaw;
        game.step(cmds);
      }
      const w = game.wizards[me], dy = w.pos.y - y0;
      if (grounded && w.onGround && Math.abs(dy) > 0.08 && Math.abs(dy) < 0.6) eyeLift -= dy; // smooth out stairs
      game.wizards.forEach((k, i) => { cur[i].set(k.pos.x, k.pos.y, k.pos.z); if (cur[i].distanceTo(prev[i]) > 3) prev[i].copy(cur[i]); });
    }
    if (online) {
      net.update(real);
      const p = game.wizards[1 - me].pos; // already smooth, so nothing to blend
      cur[1 - me].set(p.x, p.y, p.z); prev[1 - me].copy(cur[1 - me]);
    }
    let events = game.drain();
    if (real > 1) events = events.filter((e) => e.t === 'reset' || e.t === 'match' || e.t === 'respawn'); // back from another tab: do not replay it all at once
    for (const e of events) {
      fx.event(e, camera.position); hud.event(e, me, game); sfx.event(e, me, game);
      if (e.t === 'hurt') { if (e.who === me) hurtFx = Math.min(1, hurtFx + 0.12 + e.amount * 0.02); rigs[game.wizards[e.who].kind].hit(e.kind === 'burn' ? 0 : e.kind === 'flame' ? 0.2 : 1); }
      if (e.t === 'land' && e.who === me) { dip = Math.min(0.16, e.speed * 0.016); vms[game.wizards[me].kind].landed(e.speed); }
      if (e.t === 'respawn' && e.who === me) { cmd.yaw = e.yaw; cmd.pitch = 0; }
      if (online) continue;
      bot.observe(e);
      if (e.t === 'reset') bot = new Bot(game, 1 - me);
    }
  }
  slide.multiplyScalar(Math.exp(-dt * 11));
  const alpha = running ? acc / TICK : 1;
  view.sync();
  view.update(alpha);
  fx.update(dt, alpha, camera);
  ground.update(dt);
  simMs = simMs * 0.9 + (performance.now() - t0) * 0.1;
  pose(dt, alpha);
  if (running) hud.update(dt, game.wizards[me], game); else hud.tick(dt);
  sfx.update(dt, { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: cmd.yaw }, game);
}

const tmp = new THREE.Vector3(), menuT = { t: 0 };
function pose(dt: number, alpha: number) {
  shared.uTime.value += dt;
  const w = game.wizards[me];
  if (mode === 'menu') {
    menuT.t += dt;
    const M = LEVEL.menu, idle = (kind: Kind, p: { x: number; z: number; yaw: number }) => {
      const k = { ...game.wizards[kind === 'blue' ? 0 : 1], pos: { x: p.x, y: 0, z: p.z }, vel: { x: 0, y: 0, z: 0 }, yaw: p.yaw, pitch: 0, alive: true, onGround: true, castAge: 9, flaming: false, wet: 0, burn: 0 };
      rigs[kind].update(dt, k, tmp.set(p.x, 0, p.z), true);
    };
    idle('blue', M.blue); idle('red', M.red);
    if (!free) { camera.position.set(M.cam.x + Math.sin(menuT.t * 0.23) * 0.35, M.cam.y + Math.sin(menuT.t * 0.31) * 0.06, M.cam.z); camera.rotation.set(M.cam.pitch, M.cam.yaw + Math.sin(menuT.t * 0.23) * 0.02, 0, 'YXZ'); }
    for (const kind of ['blue', 'red'] as const) if (Math.random() < dt * 26) { const p = rigs[kind].tip; if (kind === 'blue') particles.spawn('drop', p.x, p.y, p.z, (Math.random() - 0.5) * 0.8, 0.9, (Math.random() - 0.5) * 0.8, { size: 0.55 }); else particles.spawn('ember', p.x, p.y, p.z, (Math.random() - 0.5) * 0.7, 0.8, (Math.random() - 0.5) * 0.7, { size: 0.8 }); }
    camera.fov = 48;
  } else {
    game.wizards.forEach((k, i) => {
      const p = tmp.copy(prev[i]).lerp(cur[i], alpha);
      rigs[k.kind].update(dt, i === me ? { ...k, yaw: cmd.yaw, pitch: cmd.pitch } : k, p, i !== me || free || !k.alive);
      const d = rigs[k.kind].deadTime;
      if (d > 1.2 && d < 2.3) { const blue = k.kind === 'blue'; if (Math.random() < dt * 60) particles.spawn(blue ? 'drop' : 'ember', p.x + (Math.random() - 0.5) * 1.2, p.y + 0.3, p.z + (Math.random() - 0.5) * 1.2, 0, 2 + Math.random() * 2, 0, { size: 1.2 }); if (Math.random() < dt * 12) particles.spawn(blue ? 'mist' : 'smoke', p.x, p.y + 0.3, p.z, 0, 1, 0, { size: 0.8 }); }
    });
    const eye = tmp.copy(prev[me]).lerp(cur[me], alpha).add(slide);
    eyeLift *= Math.exp(-dt * 14); dip *= Math.exp(-dt * 7);
    hurtFx = Math.max(0, hurtFx - dt * 1.6);
    if (!free) {
      const sp = Math.hypot(w.vel.x, w.vel.z), side = w.vel.x * Math.cos(cmd.yaw) - w.vel.z * Math.sin(cmd.yaw);
      roll += (-side * 0.0022 - roll) * Math.min(1, dt * 9);
      fov += (70 + THREE.MathUtils.clamp((sp - 7) * 1.5, 0, 11) - fov) * Math.min(1, dt * 7);
      const k = fx.shake * fx.shake * 0.05, T = shared.uTime.value * 34, dead = rigs[w.kind].deadTime;
      if (w.alive) {
        camera.position.set(eye.x, eye.y + MOVE.eye + eyeLift - dip, eye.z);
        camera.rotation.set(cmd.pitch + Math.sin(T * 1.13) * k, cmd.yaw + Math.sin(T) * k, roll + Math.sin(T * 0.87) * k, 'YXZ');
      } else { // watch your own demise from behind
        const back = Math.min(1, dead * 1.6) * 3.2;
        camera.position.set(eye.x + Math.sin(cmd.yaw) * back, eye.y + 1.6 + back * 0.35, eye.z + Math.cos(cmd.yaw) * back);
        camera.rotation.set(-0.42, cmd.yaw, 0, 'YXZ');
      }
      camera.fov = fov;
    }
    vms[w.kind].update(dt, { ...w, yaw: cmd.yaw, pitch: cmd.pitch }, camera.quaternion);
  }
}

// ---------------------------------------------------------------- drawing
let info = { calls: 0, tris: 0 }, shadowAt = 0;
function frame() {
  const w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio, 1.5);
  if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) { renderer.setPixelRatio(pr); renderer.setSize(w, h, false); pipe.setSize(Math.round(w * pr), Math.round(h * pr)); }
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  particles.upload(camera);
  view.cull(camera.position.x, camera.position.z);
  // Shadows refresh at up to 45 times a second. Nobody can tell, and it saves half the triangles on average.
  const now = performance.now();
  if (SHOT || now - shadowAt > 21) { renderer.shadowMap.needsUpdate = true; shadowAt = now; }
  env.follow(camera.position, camera.getWorldDirection(tmp));
  pipe.hurt = mode === 'play' ? hurtFx + (game.wizards[me].hp < 25 && game.wizards[me].alive ? 0.22 : 0) : 0;
  renderer.info.autoReset = false;
  renderer.info.reset();
  pipe.render((r) => {
    r.render(scene, camera);
    if (mode !== 'menu' && !free && game.wizards[me].alive) {
      const vm = vms[game.wizards[me].kind];
      if (vm.ready) { vm.camera.aspect = w / h; vm.camera.updateProjectionMatrix(); r.clearDepth(); r.render(vm.scene, vm.camera); }
    }
  }, shared.uTime.value);
  info = { calls: renderer.info.render.calls, tris: renderer.info.render.triangles };
}

// Warm up every shader before the first frame players see
scene.traverse((o) => (o.frustumCulled = false));
hud.setKind('blue');
pose(0.016, 1);
frame();
scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.BatchedMesh).isBatchedMesh && o !== particles.mesh && o !== env.sky) o.frustumCulled = true; });

let drawGap = 0, drawnAt = 0; // tests without a graphics card draw less often
let warned = false, crawl = 0; // ms spent far too slow although the picture is as small as it gets
let last = performance.now(), avg = 16, slow = 0, fast = 0, fpsN = 0, fpsT = 0, fps = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  const gap = now - last, real = Math.min(250, gap), dt = Math.min(0.05, real / 1000);
  last = now;
  if (mode !== 'pause' || online) advance(dt, gap / 1000);
  if (now - drawnAt >= drawGap) { drawnAt = now; frame(); }
  // Hold the frame rate by trading resolution
  avg = avg * 0.95 + real * 0.05;
  if (!pipe.pixel && document.hasFocus()) {
    if (avg > 18.5) { slow += real; fast = 0; } else if (avg < 17.2) { fast += real; slow = 0; } else slow = fast = 0;
    if (slow > 700 && pipe.scale > 0.55) { pipe.scale = Math.max(0.55, pipe.scale - 0.1); slow = 0; avg = 17; }
    if (fast > 6000 && pipe.scale < 1) { pipe.scale = Math.min(1, pipe.scale + 0.05); fast = 0; }
    crawl = avg > 40 && pipe.scale <= 0.55 ? crawl + Math.min(1000, gap) : 0;
    if (crawl > 6000 && !card.software && !warned) { warned = true; hud.notice(ADVICE.slow(card.name)); if (mode === 'play') hud.toast('The game runs slowly here. Press Esc to see why', 6); }
  }
  fpsN++; fpsT += real;
  if (fpsT > 500) { fps = (fpsN * 1000) / fpsT; fpsN = fpsT = 0; }
  if (stats) hud.stats(`${fps.toFixed(0)} fps   sim+fx ${simMs.toFixed(1)} ms\ngraphics ${card.software ? 'NO CARD, drawn by the processor' : card.name + (card.standIn && ` (it says "${card.standIn}" instead)`)}\nresolution ${pipe.internal.join(' x ')}\ndraw calls ${info.calls}   triangles ${(info.tris / 1000).toFixed(0)}k\nparticles ${particles.count}   debris ${game.debris.list.length}   burning ${game.structures.burning.size}\n${online ? `${roundTrip()}   opponent ${net.stats.delay.toFixed(0)} ms behind   last correction ${(net.stats.fix * 100).toFixed(0)} cm` : `solo game, runs on this computer: no round trip   bot ${bot.mode}`}`);
}

/** The line itself, and apart from it how long the answer then waits for this page to have time. */
function roundTrip() {
  const { rtt, line } = net.stats, wait = rtt - (line ?? rtt);
  return `round trip ${(line ?? rtt).toFixed(0)} ms${wait > 30 ? ` + ${wait.toFixed(0)} ms until this browser has time` : ''}`;
}

const kind = q.get('wizard');
const asHost = q.get('host');
if (kind === 'blue' || kind === 'red') start(kind); else hud.screen('menu');
if (location.hash.length > 1) void arrive(); else if (asHost === 'blue' || asHost === 'red') host(asHost);
if (q.get('pixel') === '1') pipe.pixel = true;
if (q.get('hud') === '0') document.getElementById('ui')!.style.display = 'none';
/** Hooks for scripts/shot.mjs and the tests. */
(window as any).__wd = {
  ready: true, gpu: card.raw, THREE,
  game, net, lib, scene, camera, pipe, fx, particles, view, env, ground, hud, rigs, vms, LEVEL, start, frame, advance, Bot, get bot() { return bot; }, get info() { return info; }, get simMs() { return simMs; },
  bots(on: boolean) { botOn = on; },
  drawEvery(ms: number) { drawGap = ms; },
  input(c: Partial<InputCmd> | null) { scripted = c; if (!c) { cmd.fire1 = cmd.fire2 = false; } else if (c.yaw !== undefined) cmd.yaw = c.yaw; },
  step(s: number) { const n = Math.max(1, Math.round(s * 60)); for (let i = 0; i < n; i++) advance(1 / 60); },
  setCam(x: number, y: number, z: number, yaw = 0, pitch = 0, f = 70) { free = true; camera.position.set(x, y, z); camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.fov = f; if (SHOT) { pose(0, 1); frame(); } },
  look(x: number, y: number, z: number, tx: number, ty: number, tz: number, f = 60) { free = true; camera.position.set(x, y, z); camera.up.set(0, 1, 0); camera.lookAt(tx, ty, tz); camera.fov = f; },
  firstPerson() { free = false; },
  /** Put a wizard somewhere, facing a point. */
  put(i: number, x: number, y: number, z: number, tx?: number, ty?: number, tz?: number) {
    const w = game.wizards[i]; w.pos = { x, y, z }; w.vel = { x: 0, y: 0, z: 0 }; cur[i].set(x, y, z); prev[i].copy(cur[i]);
    if (tx !== undefined) { const dx = tx - x, dy = ty! - y - MOVE.eye, dz = tz! - z; w.yaw = Math.atan2(-dx, -dz); w.pitch = Math.atan2(dy, Math.hypot(dx, dz)); if (i === me) { cmd.yaw = w.yaw; cmd.pitch = w.pitch; } }
  },
};
if (!SHOT) requestAnimationFrame((t) => { last = t; loop(t); });
