// Browser client: input, camera, and the loop that ties the simulation to rendering and sound.
import * as THREE from 'three';
import { Sfx } from './audio/sfx';
import { Environment } from './render/env';
import { FX } from './render/fx';
import { Ground } from './render/ground';
import { Materials, shared } from './render/materials';
import { Particles } from './render/particles';
import { Pipeline } from './render/post';
import { StructureView } from './render/structureView';
import { ViewModel } from './render/viewmodel';
import { WizardRig } from './render/wizardRig';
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
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false });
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

function start(kind: Kind) {
  me = kind === 'blue' ? 0 : 1;
  game.restart();
  game.drain();
  fx.event({ t: 'reset' }, camera.position);
  bot = new Bot(game, 1 - me);
  cmd.yaw = game.wizards[me].yaw; cmd.pitch = 0;
  hud.setKind(kind);
  game.wizards.forEach((w, i) => { cur[i].set(w.pos.x, w.pos.y, w.pos.z); prev[i].copy(cur[i]); });
  mode = 'play'; free = false;
  hud.screen('game');
}

// ---------------------------------------------------------------- input
const keys = new Set<string>();
let sens = Number(localStorage.getItem('wd-sens')) || 1;
const lock = () => { sfx.unlock(); if (!SHOT) { try { const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => hud.toast('Click again to capture the mouse')); } catch { /* the browser asked for another click */ } } };
hud.onPick = (k) => { start(k); lock(); };
hud.onResume = () => { mode = 'play'; hud.screen('game'); lock(); };
hud.onQuit = () => { mode = 'menu'; game.restart(); game.drain(); fx.event({ t: 'reset' }, camera.position); hud.screen('menu'); };
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && mode === 'play' && !SHOT) { mode = 'pause'; keys.clear(); cmd.fire1 = cmd.fire2 = false; hud.screen('pause'); } });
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
function advance(dt: number) {
  const t0 = performance.now();
  if (mode === 'play') {
    acc = Math.min(acc + dt, 0.1);
    readInput();
    while (acc >= TICK) {
      acc -= TICK;
      game.wizards.forEach((w, i) => { prev[i].set(w.pos.x, w.pos.y, w.pos.z); });
      const cmds: InputCmd[] = [];
      cmds[me] = cmd;
      cmds[1 - me] = botOn ? bot.update(TICK) : emptyCmd();
      if (!botOn) cmds[1 - me].yaw = game.wizards[1 - me].yaw;
      const y0 = game.wizards[me].pos.y, grounded = game.wizards[me].onGround;
      game.step(cmds);
      const w = game.wizards[me], dy = w.pos.y - y0;
      if (grounded && w.onGround && Math.abs(dy) > 0.08 && Math.abs(dy) < 0.6) eyeLift -= dy; // smooth out stairs
      game.wizards.forEach((k, i) => { cur[i].set(k.pos.x, k.pos.y, k.pos.z); if (cur[i].distanceTo(prev[i]) > 3) prev[i].copy(cur[i]); });
    }
    for (const e of game.drain()) {
      fx.event(e, camera.position); hud.event(e, me, game); sfx.event(e, me, game);
      if (e.t === 'hurt') { if (e.who === me) hurtFx = Math.min(1, hurtFx + 0.12 + e.amount * 0.02); rigs[game.wizards[e.who].kind].hit(e.kind === 'burn' ? 0 : e.kind === 'flame' ? 0.2 : 1); }
      if (e.t === 'land' && e.who === me) { dip = Math.min(0.16, e.speed * 0.016); vms[game.wizards[me].kind].landed(e.speed); }
      if (e.t === 'respawn' && e.who === me) { cmd.yaw = game.wizards[me].yaw; cmd.pitch = 0; }
      if (e.t === 'break' || e.t === 'collapse' || e.t === 'burnout') bot.nav.invalidate({ x: e.p.x - e.size / 2, y: 0, z: e.p.z - e.size / 2 }, { x: e.p.x + e.size / 2, y: 0, z: e.p.z + e.size / 2 });
      if (e.t === 'reset') bot = new Bot(game, 1 - me);
    }
  }
  const alpha = mode === 'play' ? acc / TICK : 1;
  view.sync();
  view.update(alpha);
  fx.update(dt, alpha, camera);
  ground.update(dt);
  simMs = simMs * 0.9 + (performance.now() - t0) * 0.1;
  pose(dt, alpha);
  if (mode === 'play') hud.update(dt, game.wizards[me], game); else hud.tick(dt);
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
    const eye = tmp.copy(prev[me]).lerp(cur[me], alpha);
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

let last = performance.now(), avg = 16, slow = 0, fast = 0, fpsN = 0, fpsT = 0, fps = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  const real = Math.min(250, now - last), dt = Math.min(0.05, real / 1000);
  last = now;
  if (mode !== 'pause') advance(dt);
  frame();
  // Hold the frame rate by trading resolution
  avg = avg * 0.95 + real * 0.05;
  if (!pipe.pixel && document.hasFocus()) {
    if (avg > 18.5) { slow += real; fast = 0; } else if (avg < 17.2) { fast += real; slow = 0; } else slow = fast = 0;
    if (slow > 700 && pipe.scale > 0.55) { pipe.scale = Math.max(0.55, pipe.scale - 0.1); slow = 0; avg = 17; }
    if (fast > 6000 && pipe.scale < 1) { pipe.scale = Math.min(1, pipe.scale + 0.05); fast = 0; }
  }
  fpsN++; fpsT += real;
  if (fpsT > 500) { fps = (fpsN * 1000) / fpsT; fpsN = fpsT = 0; }
  if (stats) hud.stats(`${fps.toFixed(0)} fps   sim+fx ${simMs.toFixed(1)} ms\nresolution ${pipe.internal.join(' x ')}\ndraw calls ${info.calls}   triangles ${(info.tris / 1000).toFixed(0)}k\nparticles ${particles.count}   debris ${game.debris.list.length}   burning ${game.structures.burning.size}\nbot ${bot.mode}`);
}

const kind = q.get('wizard');
if (kind === 'blue' || kind === 'red') start(kind); else hud.screen('menu');
if (q.get('pixel') === '1') pipe.pixel = true;
if (q.get('hud') === '0') document.getElementById('ui')!.style.display = 'none';
const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
/** Hooks for scripts/shot.mjs and the tests. */
(window as any).__wd = {
  ready: true, gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?', THREE,
  game, lib, scene, camera, pipe, fx, particles, view, env, ground, hud, rigs, vms, LEVEL, start, frame, advance, Bot, get bot() { return bot; }, get info() { return info; }, get simMs() { return simMs; },
  bots(on: boolean) { botOn = on; },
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
