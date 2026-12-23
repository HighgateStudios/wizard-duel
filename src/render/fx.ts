// Spells, fire, steam, and impacts. Reads simulation state and events; never changes them.
import * as THREE from 'three';
import type { GameEvent } from '../sim/events';
import type { Game } from '../sim/game';
import { matOf } from '../sim/matprops';
import type { V3 } from '../sim/math';
import type { AssetLib } from '../world/assets';
import type { Ground } from './ground';
import { FOG_FN, SUN_DIR, shared, type Materials } from './materials';
import type { Particles } from './particles';

type RGB = [number, number, number];
const CHIP: Record<string, RGB> = {
  timber: [0.42, 0.24, 0.12], planks: [0.55, 0.35, 0.18], boards: [0.62, 0.5, 0.36], thatch: [0.85, 0.6, 0.22], plaster: [0.92, 0.82, 0.62],
  stone: [0.55, 0.53, 0.54], shingle: [0.72, 0.32, 0.17], cloth: [0.8, 0.76, 0.7], leaf: [0.3, 0.55, 0.2], iron: [0.35, 0.36, 0.42], ground: [0.5, 0.36, 0.22],
};
const FIRE: RGB = [1.0, 0.45, 0.12], WATER: RGB = [0.25, 0.65, 1.0];
const LIGHTS = 5;
interface Flash { p: THREE.Vector3; c: RGB; i: number; age: number; life: number; r: number }

const ORB_VERT = `varying vec3 vN, vP, vRay; uniform float uTime; uniform sampler2D uNoise; uniform float uAmp;
void main(){ vec3 p = position; vec2 n = p.xy * 0.7 + p.z * 0.4; float d = texture2D(uNoise, n + uTime * vec2(0.9, -0.7)).r - 0.5;
 p += normal * d * uAmp; vP = position; vec4 w = modelMatrix * vec4(p, 1.0); vRay = w.xyz - cameraPosition; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;

export class FX {
  group = new THREE.Group();
  shake = 0;
  quality = 1;
  private lights: THREE.PointLight[] = [];
  private flashes: Flash[] = [];
  private orbs = new Map<number, THREE.Object3D>();
  private waves = new Map<number, THREE.Mesh>();
  private fireGeo = new THREE.IcosahedronGeometry(1, 3);
  private fireMat: THREE.ShaderMaterial; private waterMat: THREE.ShaderMaterial; private waveMat: THREE.ShaderMaterial;
  private waveGeo: THREE.BufferGeometry | null = null;
  private acc = 0; private tmp = new THREE.Vector3();
  private lastPos = new Map<number, THREE.Vector3>();

  constructor(private game: Game, public ps: Particles, private ground: Ground, lib: AssetLib, mats: Materials) {
    for (let i = 0; i < LIGHTS; i++) { const l = new THREE.PointLight('#fff', 0, 14, 1.7); this.lights.push(l); this.group.add(l); }
    const U = () => ({ uTime: shared.uTime, uNoise: shared.uNoise });
    this.fireMat = new THREE.ShaderMaterial({ uniforms: { ...U(), uAmp: { value: 0.55 } }, vertexShader: ORB_VERT,
      fragmentShader: `varying vec3 vN, vP, vRay; uniform sampler2D uNoise; uniform float uTime;
        void main(){ float n = texture2D(uNoise, vP.xy * 0.5 + vec2(uTime * 1.3, -uTime * 1.7)).r * 0.6 + texture2D(uNoise, vP.yz * 0.9 - uTime * 1.1).a * 0.5;
          float f = 1.0 - abs(dot(normalize(vRay), vN)); float h = clamp(n * 1.1 + 0.42 - f * 0.55, 0.0, 1.0);
          vec3 c = mix(vec3(1.6, 0.16, 0.01), vec3(3.4, 1.05, 0.12), smoothstep(0.25, 0.6, h)); c = mix(c, vec3(6.0, 4.4, 1.7), smoothstep(0.62, 0.9, h));
          gl_FragColor = vec4(c, 1.0); }` });
    this.waterMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U(), uAmp: { value: 0.5 }, uSun: { value: SUN_DIR } }, vertexShader: ORB_VERT,
      fragmentShader: `varying vec3 vN, vP, vRay; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uSun;
        void main(){ vec3 V = normalize(vRay); float n = texture2D(uNoise, vP.xy * 0.6 + vec2(-uTime * 0.9, uTime * 0.5)).r;
          vec3 N = normalize(vN + (n - 0.5) * 0.9); float f = pow(1.0 - abs(dot(V, N)), 2.0);
          vec3 c = mix(vec3(0.02, 0.28, 0.85), vec3(0.25, 0.85, 1.35), smoothstep(0.35, 0.7, n)) * 1.5 + vec3(0.9, 1.25, 1.5) * f * 1.6;
          c += vec3(6.0) * pow(max(dot(reflect(V, N), uSun), 0.0), 40.0) + vec3(2.4) * smoothstep(0.72, 0.8, n);
          gl_FragColor = vec4(c, 0.78 + 0.22 * f); }` });
    this.waveMat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { ...U(), uSun: { value: SUN_DIR }, uGrow: { value: 1 } },
      vertexShader: `varying vec2 vU; varying vec3 vN, vRay; uniform float uTime; uniform sampler2D uNoise;
        void main(){ vU = vec2(uv.x, 1.0 - uv.y); vec3 p = position; float n = texture2D(uNoise, vec2(vU.x * 0.8, vU.y * 0.35 - uTime * 0.55)).r - 0.5; float n2 = texture2D(uNoise, vec2(uv.x * 0.35 + uTime * 0.12, 0.3)).r - 0.5;
          p += normal * n * 0.42; p.y *= 1.0 + n2 * 0.65; vec4 w = modelMatrix * vec4(p, 1.0); vRay = w.xyz - cameraPosition; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec2 vU; varying vec3 vN, vRay; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uSun; ${FOG_FN}
        void main(){ vec3 V = normalize(vRay), N = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
          float a = texture2D(uNoise, vec2(vU.x * 1.6, vU.y * 0.9 - uTime * 1.1)).r, b = texture2D(uNoise, vec2(vU.x * 4.0 + 0.3, vU.y * 1.6 - uTime * 1.9)).b;
          N = normalize(N + vec3(a - 0.5, 0.0, b - 0.5) * 0.9);
          float f = pow(1.0 - abs(dot(V, N)), 2.0), crest = smoothstep(0.42, 0.66, vU.y) * smoothstep(1.0, 0.86, vU.y), base = smoothstep(0.14, 0.0, vU.y) + smoothstep(0.9, 1.0, vU.y);
          vec3 c = mix(vec3(0.012, 0.13, 0.40), vec3(0.10, 0.52, 0.90), smoothstep(0.25, 0.75, a * 0.7 + vU.y * 0.45));
          c += vec3(0.16, 0.55, 0.62) * pow(max(dot(V, uSun), 0.0), 3.0) + vec3(0.35, 0.62, 0.8) * f;
          float foam = smoothstep(0.56, 0.66, (a * 0.55 + b * 0.45) * 0.80 + crest * 0.24 + base * 0.30) * 0.92;
          c = mix(c, vec3(0.92, 1.04, 1.12) * (0.75 + 0.35 * b), foam);
          c += vec3(1.6) * pow(max(dot(reflect(V, N), uSun), 0.0), 60.0);
          float edge = smoothstep(0.0, 0.10, vU.x) * smoothstep(1.0, 0.90, vU.x);
          gl_FragColor = vec4(wdFog(c, vRay, cameraPosition), clamp(edge * (0.86 + foam * 0.14), 0.0, 1.0)); }` });
    const w = lib.models.get('fx_wave');
    if (w) w.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) this.waveGeo = m.geometry; });
  }

  private flash(p: V3, c: RGB, i: number, life: number, r = 14) { this.flashes.push({ p: new THREE.Vector3(p.x, p.y, p.z), c, i, age: 0, life, r }); if (this.flashes.length > 12) this.flashes.shift(); }

  event(e: GameEvent, cam: THREE.Vector3) {
    const P = this.ps, near = (p: V3) => 1 / (1 + this.tmp.set(p.x, p.y, p.z).distanceTo(cam) * 0.09);
    switch (e.t) {
      case 'cast':
        if (e.spell === 'fireball') { P.burst('jet', 7, e.p, 3.2, { dir: e.dir, spread: 0.7, size: 0.55 }); P.burst('ember', 10, e.p, 4, { dir: e.dir }); this.flash(e.p, FIRE, 26, 0.16); }
        else if (e.spell === 'bolt') { P.spawn('splash', e.p.x, e.p.y, e.p.z, 0, 0, 0, { size: 0.42 }); P.burst('drop', 9, e.p, 4, { dir: e.dir, spread: 0.8, size: 0.8 }); this.flash(e.p, WATER, 10, 0.12, 9); }
        else if (e.spell === 'wave') { P.burst('drop', 40, e.p, 7, { up: 3, r: 0.7 }); P.burst('mist', 14, e.p, 3, { r: 0.8 }); this.flash(e.p, WATER, 18, 0.3); }
        break;
      case 'impact': this.impact(e); this.shake = Math.max(this.shake, (e.spell === 'fireball' ? 0.75 : e.spell === 'wave' ? 0.35 : 0.1) * near(e.p)); break;
      case 'flame': {
        const d = new THREE.Vector3(e.to.x - e.from.x, e.to.y - e.from.y, e.to.z - e.from.z), L = d.length();
        d.normalize();
        for (let i = 0; i < 5; i++) { const v = 17 + Math.random() * 7; P.spawn('jet', e.from.x + d.x * 0.25, e.from.y + d.y * 0.25, e.from.z + d.z * 0.25, d.x * v + (Math.random() - 0.5) * 2.2, d.y * v + (Math.random() - 0.5) * 2.2, d.z * v + (Math.random() - 0.5) * 2.2, { life: Math.min(1.15, (L / 9.5) * 1.15 + 0.12) }); }
        if (Math.random() < 0.7) P.burst('ember', 2, e.from, 13, { dir: d, spread: 0.25 });
        if (e.hit) { P.burst('flame', 2, e.to, 1.8, { size: 0.9, r: 0.35 }); if (Math.random() < 0.25) P.burst('smoke', 1, e.to, 0.8); if (e.to.y < 0.4) this.ground.stamp(e.to.x, e.to.z, 1.0, 0, 0.35); }
        this.flash({ x: e.from.x + d.x * L * 0.55, y: e.from.y + d.y * L * 0.55, z: e.from.z + d.z * L * 0.55 }, FIRE, 20, 0.09, 13);
        break;
      }
      case 'break': this.chips(e.at, e.mat, Math.min(22, 7 + e.size * 5), 5.5); if (e.mat === 'thatch' || e.mat === 'plaster' || e.mat === 'stone' || e.mat === 'shingle') this.dust(e.at, e.mat, 4 + e.size, 1); this.shake = Math.max(this.shake, 0.22 * near(e.p)); break;
      case 'collapse': this.chips(e.p, e.mat, 4, 2.5); this.dust(e.p, e.mat, 2 + e.size * 0.6, 0.8); break;
      case 'thud': if (e.size > 0.5) this.dust({ x: e.p.x, y: Math.max(0.15, e.p.y - 0.2), z: e.p.z }, e.mat === 'plaster' || e.mat === 'stone' ? e.mat : 'ground', Math.min(5, 1 + e.size * 1.5), Math.min(1.1, 0.45 + e.size * 0.3)); if (e.speed > 6) { this.chips(e.p, e.mat, 4, 2.5); this.shake = Math.max(this.shake, 0.25 * e.size * near(e.p)); } break;
      case 'ignite': P.burst('flame', 7, e.p, 1.6, { up: 2, r: 0.5, size: 1.1 }); P.burst('ember', 8, e.p, 2.5, { up: 3 }); this.flash(e.p, FIRE, 14, 0.3); break;
      case 'burnout': P.burst('ember', 16, e.p, 2.6, { up: 3, r: 0.6 }); P.burst('ash', 12, e.p, 1.5, { up: 1, r: 0.7 }); P.burst('smoke', 4, e.p, 0.8, { r: 0.6 });
        // Ash and cinders come down under whatever burned away
        this.ground.stamp(e.p.x, e.p.z, 0.9 + e.size * 0.42, 0, e.p.y < 3 ? 0.85 : 0.5); this.ground.stamp(e.p.x, e.p.z, 0.8 + e.size * 0.3, 2, 0.8); break;
      case 'steam': { const n = Math.ceil(3.4 * Math.min(3.5, e.amount * 1.3)); P.burst('steam', n, e.p, 1.6 + e.amount, { up: 2.6, r: 0.35, size: 0.7 + Math.min(0.9, e.amount * 0.35) }); if (e.amount > 2) { P.burst('drop', 24, e.p, 6); P.burst('ember', 18, e.p, 6); this.flash(e.p, [0.8, 0.9, 1], 14, 0.2); } break; }
      case 'groundfire': if (!e.out) { this.ground.stamp(e.p.x, e.p.z, 1.15, 0, 0.8); this.ground.stamp(e.p.x, e.p.z, 0.8, 2, 0.9); } break;
      case 'land': this.dust(e.p, 'ground', Math.min(6, e.speed * 0.6), 0.55); break;
      case 'hurt': if (e.kind === 'bolt' || e.kind === 'wave') P.burst('drop', 12, e.p, 4.5); else if (e.kind !== 'debris') P.burst('ember', 5, e.p, 3.5); break;
      case 'respawn': { const c: RGB = this.game.wizards[e.who].kind === 'blue' ? [0.6, 1.6, 3.2] : [3.4, 1.0, 0.25]; for (let i = 0; i < 36; i++) { const a = (i / 36) * 6.283 * 2, r = 0.7; P.spawn('magic', e.p.x + Math.cos(a) * r, e.p.y + i * 0.055, e.p.z + Math.sin(a) * r, -Math.sin(a) * 1.5, 1.2, Math.cos(a) * 1.5, { tint: c, size: 2, life: 1.6 }); } P.spawn('ring', e.p.x, e.p.y + 0.06, e.p.z, 0, 0, 0, { tint: c, size: 0.7 }); this.flash({ x: e.p.x, y: e.p.y + 1, z: e.p.z }, [c[0] / 3, c[1] / 3, c[2] / 3], 16, 0.5); break; }
      case 'reset': this.ground.clear(); P.clear(); break;
    }
  }

  private impact(e: Extract<GameEvent, { t: 'impact' }>) {
    const P = this.ps, p = { x: e.p.x + e.n.x * 0.1, y: e.p.y + e.n.y * 0.1, z: e.p.z + e.n.z * 0.1 };
    if (e.spell === 'fireball') {
      P.spawn('glow', p.x, p.y, p.z, 0, 0, 0, { size: 4.0, tint: [2.2, 0.9, 0.2] });
      P.spawn('star', p.x, p.y, p.z, 0, 0, 0, { size: 3.4 });
      P.burst('flame', 22, p, 5.2, { dir: e.n, spread: 0.9, size: 1.55, r: 0.3 });
      P.burst('jet', 10, p, 7.5, { dir: e.n, spread: 1, size: 1.2 });
      P.burst('ember', 26, p, 8, { dir: e.n, up: 3 });
      P.burst('spark', 18, p, 13, { dir: e.n });
      P.burst('smoke', 9, p, 2.4, { dir: e.n, up: 1.5, r: 0.5 });
      if (e.n.y > 0.7) { P.spawn('ring', p.x, p.y, p.z, 0, 0, 0, { tint: [4, 1.5, 0.35], size: 1.25 }); this.ground.stamp(e.p.x, e.p.z, 2.9, 0, 1, true); this.ground.stamp(e.p.x, e.p.z, 1.3, 0, 1); this.ground.stamp(e.p.x, e.p.z, 1.3, 2, 1); }
      else if (e.p.y < 1.6) this.ground.stamp(e.p.x + e.n.x * 0.5, e.p.z + e.n.z * 0.5, 1.5, 0, 0.6);
      this.flash(p, FIRE, 90, 0.42, 18);
    } else if (e.spell === 'bolt') {
      P.spawn('splash', p.x, p.y, p.z, 0, 0, 0, { size: 0.95 });
      P.burst('drop', 24, p, 6.2, { dir: e.n, spread: 0.85, up: 1.5 });
      P.burst('mist', 6, p, 2.0, { dir: e.n, size: 0.8 });
      if (e.p.y < 1.2) { this.ground.stamp(e.p.x, e.p.z, 1.35, 1, 0.9); if (e.n.y > 0.7) P.spawn('ring', p.x, p.y, p.z, 0, 0, 0, { tint: [0.5, 0.9, 1.3], size: 0.6 }); }
      this.flash(p, WATER, 9, 0.16, 8);
    } else { // the wave breaking
      P.burst('drop', 80, p, 8.5, { up: 6, r: 1.6 }); P.burst('mist', 26, p, 3.6, { up: 2.4, r: 1.6, size: 1.7 }); P.burst('splash', 4, p, 0.5, { r: 1.2, size: 1.8 });
      this.ground.stamp(e.p.x, e.p.z, 3.4, 1, 1);
      if (e.surf) for (const [y, on, n] of [[2.4, 0.2, 50], [4.4, 1.0, 40]]) { // surging up the wall and over the roof
        const q = { x: p.x - e.n.x * on, y: p.y + y, z: p.z - e.n.z * on };
        P.burst('drop', n, q, 6, { up: 7, r: 1.5 }); P.burst('mist', 12, q, 2.6, { up: 3, r: 1.5, size: 1.6 }); P.burst('splash', 3, q, 0.5, { r: 1.2, size: 1.6 });
      }
    }
  }

  private chips(p: V3, mat: string, n: number, speed: number) {
    const k = matOf(mat).chips, tint = CHIP[mat] ?? CHIP.timber;
    this.ps.burst(k === 'wood' || k === 'straw' ? 'splinter' : 'chip', Math.round(n), p, speed, { up: 3, r: 0.35, tint, size: k === 'straw' ? 1.2 : 1 });
  }
  private dust(p: V3, mat: string, n: number, size: number) {
    const c = CHIP[mat] ?? CHIP.ground;
    this.ps.burst('dust', Math.round(n), p, 1.5, { up: 0.7, r: 0.45 * size, size, tint: [c[0] * 0.75 + 0.15, c[1] * 0.75 + 0.15, c[2] * 0.75 + 0.14] });
  }

  /** Continuous effects. alpha blends between simulation ticks. */
  update(dt: number, alpha: number, cam: THREE.Camera) {
    const g = this.game, P = this.ps, camP = cam.getWorldPosition(new THREE.Vector3());
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const lights: { p: THREE.Vector3; c: RGB; i: number; r: number }[] = [];
    // Projectiles
    const seen = new Set<number>();
    for (const q of g.projectiles) {
      seen.add(q.id);
      const x = q.prev.x + (q.p.x - q.prev.x) * alpha, y = q.prev.y + (q.p.y - q.prev.y) * alpha, z = q.prev.z + (q.p.z - q.prev.z) * alpha;
      let o = this.orbs.get(q.id);
      if (!o) {
        o = new THREE.Mesh(this.fireGeo, q.spell === 'fireball' ? this.fireMat : this.waterMat);
        if (q.spell === 'fireball') o.scale.setScalar(0.25); else { o.scale.set(0.13, 0.13, 0.36); o.lookAt(q.v.x, q.v.y, q.v.z); }
        this.group.add(o);
        this.orbs.set(q.id, o);
        this.lastPos.set(q.id, new THREE.Vector3(x, y, z));
      }
      o.position.set(x, y, z);
      if (q.spell === 'fireball') o.rotation.set(q.age * 9, q.age * 7, 0);
      const last = this.lastPos.get(q.id)!, d = Math.hypot(x - last.x, y - last.y, z - last.z), n = Math.min(14, Math.ceil(d / (q.spell === 'fireball' ? 0.16 : 0.24)));
      for (let i = 0; i < n; i++) {
        const t = (i + Math.random()) / n, px = last.x + (x - last.x) * t, py = last.y + (y - last.y) * t, pz = last.z + (z - last.z) * t, j = () => (Math.random() - 0.5);
        if (q.spell === 'fireball') { P.spawn('flame', px + j() * 0.12, py + j() * 0.12, pz + j() * 0.12, q.v.x * 0.10 + j(), q.v.y * 0.10 + j(), q.v.z * 0.10 + j(), { size: 0.5, life: 0.6 }); if (i % 4 === 0) P.spawn('ember', px, py, pz, j() * 3, j() * 3, j() * 3); if (i % 7 === 0) P.spawn('smoke', px, py, pz, j(), j(), j(), { size: 0.32, life: 0.4, alpha: 0.5 }); }
        else { P.spawn('drop', px + j() * 0.14, py + j() * 0.14, pz + j() * 0.14, q.v.x * 0.16 + j() * 2, q.v.y * 0.16 + j() * 2 + 0.6, q.v.z * 0.16 + j() * 2, { size: 0.75, life: 0.7 }); if (i % 3 === 0) P.spawn('mist', px, py, pz, j(), j(), j(), { size: 0.26, life: 0.6, alpha: 0.7 }); }
      }
      last.set(x, y, z);
      lights.push({ p: o.position, c: q.spell === 'fireball' ? FIRE : WATER, i: q.spell === 'fireball' ? 26 : 9, r: q.spell === 'fireball' ? 14 : 8 });
    }
    for (const [id, o] of this.orbs) if (!seen.has(id)) { this.group.remove(o); this.orbs.delete(id); this.lastPos.delete(id); }
    // Waves
    const live = new Set<number>();
    for (const w of g.waves) {
      live.add(w.id);
      let m = this.waves.get(w.id);
      if (!m && this.waveGeo) { m = new THREE.Mesh(this.waveGeo, this.waveMat); m.renderOrder = 5; m.rotation.y = Math.atan2(w.dir.x, w.dir.z); this.group.add(m); this.waves.set(w.id, m); }
      const x = w.prev.x + (w.p.x - w.prev.x) * alpha, y = w.prev.y + (w.p.y - w.prev.y) * alpha, z = w.prev.z + (w.p.z - w.prev.z) * alpha;
      const k = Math.min(1, 0.35 + w.gone / 2.6) * (1 - Math.max(0, w.gone / 21 - 0.72) * 1.8);
      if (m) { m.position.set(x, y, z); m.scale.set(0.8 + 0.2 * k, k, k); }
      const sx = -w.dir.z, sz = w.dir.x;
      for (let i = 0; i < Math.ceil(dt * 150); i++) {
        const u = (Math.random() - 0.5) * 4.4, hy = (1.5 + Math.random() * 0.6) * k * (1 - Math.abs(u) / 3.4);
        P.spawn('drop', x + sx * u + w.dir.x * 0.5, y + hy, z + sz * u + w.dir.z * 0.5, w.dir.x * (9 + Math.random() * 6), 1 + Math.random() * 3.2, w.dir.z * (9 + Math.random() * 6), { size: 1.2 });
        if (Math.random() < 0.3) P.spawn('mist', x + sx * u + w.dir.x * 0.7, y + 0.2, z + sz * u + w.dir.z * 0.7, w.dir.x * 8, 0.8, w.dir.z * 8, { size: 1.25 });
      }
      if (y < 0.5) for (const u of [-1.5, 0, 1.5]) this.ground.stamp(x + sx * u, z + sz * u, 1.25, 1, 1);
    }
    for (const [id, m] of this.waves) if (!live.has(id)) { this.group.remove(m); this.waves.delete(id); }

    // Fire on buildings, ground, wizards, and debris. A fixed budget is shared by whatever is burning.
    this.acc += dt;
    const tickDt = Math.min(this.acc, 0.1);
    this.acc = 0;
    const burning = [...g.structures.burning], clusters = new Map<string, { p: THREE.Vector3; n: number }>();
    let total = 0;
    const weights = burning.map((e) => { const d = this.tmp.set(e.center.x, e.center.y, e.center.z).distanceTo(camP), sz = Math.hypot(e.hull.max.x - e.hull.min.x, e.hull.max.y - e.hull.min.y, e.hull.max.z - e.hull.min.z), w = (0.5 + sz) / (1 + d * 0.035); total += w; return w; });
    const budget = Math.min(620, total * 24) * this.quality * tickDt;
    burning.forEach((e, i) => {
      const h = e.hull, pts = h.points, np = pts.length / 3, rate = (weights[i] / Math.max(total, 1e-3)) * budget;
      let n = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
      const grow = Math.min(1, 0.45 + (1 - e.fuel / e.fuel0) * 3) * Math.min(1, 0.35 + e.fuel / e.fuel0);
      while (n-- > 0) {
        const a = ((Math.random() * np) | 0) * 3, b = ((Math.random() * np) | 0) * 3, t = Math.random();
        const x = pts[a] + (pts[b] - pts[a]) * t, y = pts[a + 1] + (pts[b + 1] - pts[a + 1]) * t, z = pts[a + 2] + (pts[b + 2] - pts[a + 2]) * t;
        const ox = x - e.center.x, oz = z - e.center.z, r = Math.random();
        if (r < 0.80) P.spawn('flame', x + ox * 0.08, y + 0.05, z + oz * 0.08, ox * 0.3, 0.6 + Math.random(), oz * 0.3, { size: (1.0 + Math.random() * 0.9) * grow });
        else if (r < 0.92) P.spawn('ember', x, y + 0.3, z, (Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 1.5);
        else P.spawn('smoke', x, y + 1.0, z, 0, 1.4, 0, { size: 1.25, alpha: 0.85 });
      }
      const key = `${Math.round(e.center.x / 5)},${Math.round(e.center.z / 5)}`, c = clusters.get(key);
      if (c) { c.p.add(this.tmp.set(e.center.x, e.center.y, e.center.z)); c.n++; } else clusters.set(key, { p: new THREE.Vector3(e.center.x, e.center.y, e.center.z), n: 1 });
    });
    for (const c of clusters.values()) lights.push({ p: c.p.divideScalar(c.n).add(this.tmp.set(0, 0.9, 0)), c: FIRE, i: Math.min(60, 12 + c.n * 5) * (0.85 + 0.15 * Math.sin(shared.uTime.value * 13 + c.p.x)), r: 17 });
    for (const f of g.fires) {
      const k = Math.min(1, f.age * 4) * Math.min(1, (f.life - f.age) * 0.9);
      if (Math.random() < tickDt * 26 * k) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * f.r; P.spawn('flame', f.p.x + Math.cos(a) * r, f.p.y + 0.12, f.p.z + Math.sin(a) * r, 0, 0.5, 0, { size: 0.95 * k }); }
      if (Math.random() < tickDt * 4) P.spawn('ember', f.p.x, f.p.y + 0.2, f.p.z, (Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2);
      lights.push({ p: new THREE.Vector3(f.p.x, f.p.y + 0.7, f.p.z), c: FIRE, i: 8 * k, r: 8 });
    }
    for (const d of g.debris.list) if (d.heat > 0.35 && matOf(d.el.def.mat).flam > 0 && Math.random() < tickDt * 9 * d.size) P.spawn('flame', d.pos.x, d.pos.y + 0.1, d.pos.z, 0, 0.5, 0, { size: 0.65 * Math.min(1, d.size) });
    for (const w of g.wizards) {
      if (!w.alive) continue;
      if (w.burn > 0.1 && Math.random() < tickDt * 34) P.spawn('flame', w.pos.x + (Math.random() - 0.5) * 0.5, w.pos.y + 0.3 + Math.random() * 1.1, w.pos.z + (Math.random() - 0.5) * 0.5, w.vel.x * 0.4, 1, w.vel.z * 0.4, { size: 0.7 });
      if (w.wet > 0.4 && Math.random() < tickDt * 12) P.spawn('drop', w.pos.x + (Math.random() - 0.5) * 0.5, w.pos.y + 0.4 + Math.random(), w.pos.z + (Math.random() - 0.5) * 0.5, w.vel.x * 0.5, 0, w.vel.z * 0.5, { size: 0.6 });
    }
    // Lights: the strongest few for this view get the real ones
    for (let i = this.flashes.length - 1; i >= 0; i--) { const f = this.flashes[i]; f.age += dt; if (f.age >= f.life) { this.flashes.splice(i, 1); continue; } lights.push({ p: f.p, c: f.c, i: f.i * (1 - f.age / f.life) ** 1.5, r: f.r }); }
    lights.sort((a, b) => b.i / (4 + b.p.distanceToSquared(camP) * 0.05) - a.i / (4 + a.p.distanceToSquared(camP) * 0.05));
    this.lights.forEach((l, i) => { const s = lights[i]; if (!s) { l.intensity = 0; return; } l.position.copy(s.p); l.color.setRGB(...s.c); l.intensity = s.i; l.distance = s.r; });
    P.step(dt);
  }
}
