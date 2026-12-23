// One draw call for every particle. Premultiplied blending lets fire (additive) and smoke (opaque) share it.
import * as THREE from 'three';
import { FOG_FN, shared } from './materials';

const MAX = 3000;
type RGB = [number, number, number];
interface Kind {
  sprite: number; count?: number;         // atlas cell, and how many variants follow it
  life: [number, number]; size: [number, number, number]; // size at birth, middle, death (x random scale)
  color: RGB[]; alpha: [number, number, number]; add: number; // additive amount 0..1
  drag?: number; grav?: number; turb?: number; spin?: number; stretch?: number; flat?: boolean; lit?: boolean; bounce?: boolean; fire?: boolean;
}
export const KINDS = {
  flame:   { sprite: 0, count: 4, fire: true, life: [0.45, 0.9], size: [0.6, 1.2, 0.3], color: [[1.75, 1.0, 0.27], [1.6, 0.58, 0.08], [1.15, 0.24, 0.03], [0.40, 0.06, 0.03]], alpha: [1, 1, 0], add: 0.08, drag: 1.4, grav: -3.4, turb: 2.2, spin: 0.5 },
  jet:     { sprite: 0, count: 4, fire: true, life: [0.34, 0.52], size: [0.16, 0.9, 1.25], color: [[3.2, 2.2, 1.0], [2.5, 0.95, 0.12], [1.4, 0.24, 0.03], [0.3, 0.05, 0.03]], alpha: [0.95, 1, 0], add: 0.22, drag: 1.1, grav: -2.2, turb: 1.4, spin: 3 },
  smoke:   { sprite: 4, count: 3, life: [1.8, 3.6], size: [0.5, 1.5, 2.6], color: [[0.20, 0.17, 0.16], [0.24, 0.22, 0.22], [0.36, 0.36, 0.38]], alpha: [0, 0.52, 0], add: 0, drag: 0.7, grav: -1.5, turb: 0.9, spin: 0.5, lit: true },
  steam:   { sprite: 4, count: 3, life: [0.9, 2.0], size: [0.35, 1.45, 2.3], color: [[0.60, 0.64, 0.69], [0.56, 0.61, 0.67], [0.52, 0.57, 0.64]], alpha: [0.70, 0.46, 0], add: 0.04, drag: 1.7, grav: -2.6, turb: 1.4, spin: 0.7, lit: true },
  mist:    { sprite: 4, count: 3, life: [0.4, 0.9], size: [0.3, 0.8, 1.3], color: [[0.42, 0.70, 0.98], [0.50, 0.74, 0.95]], alpha: [0.42, 0.26, 0], add: 0.1, drag: 2.2, grav: 1.0, turb: 0.5, spin: 0.6, lit: true },
  dust:    { sprite: 4, count: 3, life: [0.8, 1.9], size: [0.4, 1.3, 2.1], color: [[1, 1, 1]], alpha: [0.6, 0.42, 0], add: 0, drag: 2.2, grav: -0.25, turb: 0.4, spin: 0.5, lit: true },
  ember:   { sprite: 15, life: [0.9, 2.4], size: [0.055, 0.05, 0.015], color: [[5, 2.4, 0.5], [4, 1.1, 0.1], [1.6, 0.2, 0.03]], alpha: [1, 1, 0], add: 1, drag: 0.8, grav: -1.5, turb: 5, spin: 4 },
  spark:   { sprite: 8, life: [0.25, 0.7], size: [0.12, 0.1, 0.03], color: [[10, 6, 2.2], [7, 2, 0.3]], alpha: [1, 1, 0], add: 1, drag: 0.6, grav: 11, stretch: 0.045, bounce: true },
  drop:    { sprite: 7, life: [0.45, 1.0], size: [0.10, 0.08, 0.03], color: [[0.42, 0.80, 1.25], [0.16, 0.50, 1.0]], alpha: [0.95, 0.9, 0.5], add: 0.2, drag: 0.35, grav: 13.5, stretch: 0.016 },
  splash:  { sprite: 11, life: [0.16, 0.26], size: [0.3, 1.5, 2.0], color: [[0.7, 1.0, 1.4], [0.22, 0.6, 1.1]], alpha: [1, 0.8, 0], add: 0.3 },
  ring:    { sprite: 10, life: [0.35, 0.5], size: [0.3, 2.2, 3.4], color: [[1, 1, 1]], alpha: [0.9, 0.5, 0], add: 0.7, flat: true },
  glow:    { sprite: 9, life: [0.12, 0.2], size: [1, 1.2, 1.3], color: [[1, 1, 1]], alpha: [1, 0.6, 0], add: 1 },
  star:    { sprite: 14, life: [0.12, 0.24], size: [0.4, 1.1, 0.2], color: [[6, 5, 3.4], [4, 2, 0.6]], alpha: [1, 1, 0], add: 1, spin: 2 },
  splinter:{ sprite: 12, life: [0.7, 1.5], size: [0.22, 0.22, 0.14], color: [[1, 1, 1]], alpha: [1, 1, 0], add: 0, drag: 0.6, grav: 13, spin: 14, lit: true, bounce: true },
  chip:    { sprite: 13, life: [0.7, 1.5], size: [0.13, 0.13, 0.08], color: [[1, 1, 1]], alpha: [1, 1, 0], add: 0, drag: 0.5, grav: 15, spin: 12, lit: true, bounce: true },
  ash:     { sprite: 15, life: [1.6, 3.4], size: [0.05, 0.05, 0.03], color: [[0.10, 0.09, 0.09], [0.2, 0.2, 0.2]], alpha: [1, 0.9, 0], add: 0, drag: 1.6, grav: 0.5, turb: 3, spin: 3 },
  magic:   { sprite: 9, life: [0.3, 0.6], size: [0.10, 0.08, 0.0], color: [[1, 1, 1]], alpha: [1, 0.8, 0], add: 1, drag: 2, turb: 1.5 },
} satisfies Record<string, Kind>;
export type PKind = keyof typeof KINDS;
const NAMES = Object.keys(KINDS) as PKind[], TABLE = NAMES.map((n) => KINDS[n] as Kind);

export interface PSpawn { size?: number; tint?: RGB; life?: number; alpha?: number }

export class Particles {
  mesh: THREE.Mesh;
  count = 0;
  private f = new Float32Array(MAX * 16); // x y z vx vy vz age life size rot spin r g b alpha seed
  private kind = new Uint8Array(MAX); private sprite = new Uint8Array(MAX);
  private order = new Uint16Array(MAX); private depth = new Float32Array(MAX);
  private aPos: THREE.InstancedBufferAttribute; private aCol: THREE.InstancedBufferAttribute; private aMisc: THREE.InstancedBufferAttribute; private aVel: THREE.InstancedBufferAttribute;
  private geo = new THREE.InstancedBufferGeometry();
  private t = 0;

  constructor(sprites: THREE.Texture) {
    const g = this.geo;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n: string, size: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * size), size).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aPos = at('iPos', 4); this.aCol = at('iCol', 4); this.aMisc = at('iMisc', 4); this.aVel = at('iVel', 4);
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { tex: { value: sprites }, uTime: shared.uTime, uNoise: shared.uNoise },
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: `
        attribute vec4 iPos, iCol, iMisc, iVel; // pos+size, premultiplied-ready color, (rot, sprite, additive, flat), velocity+stretch
        varying vec2 vUv; varying vec3 vQ; varying vec4 vCol; varying float vAdd, vFire, vFade; varying vec3 vRay;
        void main(){
          float near = 0.0; vec3 shade = vec3(1.0);
          float c = cos(iMisc.x), s = sin(iMisc.x);
          vec2 q = position.xy;
          vec3 wp;
          if (iMisc.w > 0.5) { wp = iPos.xyz + vec3(q.x * c - q.y * s, 0.0, q.x * s + q.y * c) * iPos.w; }
          else {
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            if (iVel.w > 0.0) {
              vec3 view = normalize(cameraPosition - iPos.xyz), v = iVel.xyz - view * dot(iVel.xyz, view);
              float L = length(v); vec3 ax = L > 0.01 ? v / L : up, sd = normalize(cross(ax, view));
              wp = iPos.xyz + sd * q.x * iPos.w + ax * q.y * (iPos.w + L * iVel.w);
            } else { vec2 r = vec2(q.x * c - q.y * s, q.x * s + q.y * c); wp = iPos.xyz + (right * r.x + up * r.y) * iPos.w; near = iPos.w * (iMisc.w < -1.5 ? 1.15 : 0.6);
              if (iMisc.w < -0.5 && iMisc.w > -1.5) shade = mix(vec3(0.60, 0.64, 0.74), vec3(1.22, 1.16, 1.06), clamp(r.y * 0.42 + r.x * 0.12 + 0.55, 0.0, 1.0)); }
          }
          vec2 cell = vec2(mod(iMisc.y, 4.0), floor(iMisc.y / 4.0));
          vUv = (cell + vec2(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5) * 0.985 + 0.0075) / 4.0; vUv.y = 1.0 - vUv.y;
          vCol = vec4(iCol.rgb * shade, iCol.a); vAdd = iMisc.z; vQ = vec3(q, iVel.w); vFire = iMisc.w < -1.5 ? 1.0 : 0.0; vRay = wp - cameraPosition;
          vFade = smoothstep(0.25 + iPos.w * 0.5, 1.0 + iPos.w * 2.4, distance(iPos.xyz, cameraPosition)); // big puffs thin out before they fill the screen
          vec4 vp = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * vp;
          // Test puffs as if they were half a radius closer, so they do not end in a hard line where they enter a wall.
          if (near > 0.0) { vec4 k = projectionMatrix * vec4(vp.xy, min(vp.z + near, -0.1), 1.0); gl_Position.z = k.z / k.w * gl_Position.w; }
        }`,
      fragmentShader: `
        uniform sampler2D tex, uNoise; uniform float uTime; varying vec2 vUv; varying vec3 vQ; varying vec4 vCol; varying float vAdd, vFire, vFade; varying vec3 vRay;
        ${FOG_FN}
        void main(){
          vec2 uv = vUv;
          if (vFire > 0.5) { // tongues ripple upward, more toward the tip
            float h = clamp(vQ.y * 0.5 + 0.5, 0.0, 1.0), n = texture2D(uNoise, vec2(vQ.x * 0.16 + vQ.z * 0.37, vQ.y * 0.13 - uTime * 0.75 + vQ.z)).r - 0.5;
            uv += vec2(n * 0.115 * h, n * 0.03 * h) * smoothstep(1.0, 0.75, abs(vQ.x));
          }
          vec4 t = texture2D(tex, uv);
          float a = t.a * vCol.a * vFade;
          if (vFire > 0.5) { // burns away from the rim inward, so it never turns into a pale film over the sky
            float cut = (1.0 - vCol.a) * 1.25;
            a = t.a * smoothstep(cut - 0.02, cut + 0.16, 0.12 + t.r * 0.9 + (texture2D(uNoise, vQ.xy * 0.21 + vQ.z).r - 0.5) * 0.5 * (1.0 - vCol.a)) * vFade;
          }
          if (a < 0.004) discard;
          vec3 c = vCol.rgb * t.rgb;
          if (vFire > 0.5) c = vCol.rgb * mix(vec3(0.62, 0.17, 0.05), vec3(1.05, 1.12, 1.35), smoothstep(0.28, 1.0, t.r)); // red rim, hot core
          vec3 fg = wdFog(c, vRay, cameraPosition);
          c = mix(fg, c, vAdd);
          gl_FragColor = vec4(c * a, a * (1.0 - vAdd));
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50;
  }

  spawn(name: PKind, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0, o: PSpawn = {}) {
    let i = this.count;
    if (i >= MAX) { i = (Math.random() * MAX) | 0; if (TABLE[this.kind[i]].life[1] > 1 && Math.random() < 0.5) return; } else this.count++;
    const k = KINDS[name] as Kind, b = i * 16, f = this.f, r = Math.random();
    f[b] = x; f[b + 1] = y; f[b + 2] = z; f[b + 3] = vx; f[b + 4] = vy; f[b + 5] = vz;
    f[b + 6] = 0; f[b + 7] = (k.life[0] + (k.life[1] - k.life[0]) * r) * (o.life ?? 1);
    f[b + 8] = (0.75 + Math.random() * 0.5) * (o.size ?? 1);
    f[b + 9] = name === 'flame' ? (Math.random() - 0.5) * 0.7 : Math.random() * 6.283; f[b + 10] = (Math.random() - 0.5) * 2 * (k.spin ?? 0);
    const t = o.tint; f[b + 11] = t ? t[0] : 1; f[b + 12] = t ? t[1] : 1; f[b + 13] = t ? t[2] : 1; f[b + 14] = o.alpha ?? 1; f[b + 15] = Math.random() * 100;
    this.kind[i] = NAMES.indexOf(name);
    this.sprite[i] = k.sprite + ((Math.random() * (k.count ?? 1)) | 0);
  }

  /** n particles thrown from a point: random directions blended with a main direction. */
  burst(name: PKind, n: number, p: { x: number; y: number; z: number }, speed: number, o: PSpawn & { dir?: { x: number; y: number; z: number }; spread?: number; up?: number; r?: number } = {}) {
    const sp = o.spread ?? 1, d = o.dir;
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * 6.283, s = Math.sqrt(1 - u * u), v = speed * (0.35 + Math.random() * 0.75), rr = (o.r ?? 0) * Math.cbrt(Math.random());
      const rx = s * Math.cos(a), ry = u, rz = s * Math.sin(a);
      this.spawn(name, p.x + rx * rr, p.y + ry * rr, p.z + rz * rr, (rx * sp + (d?.x ?? 0)) * v, (ry * sp + (d?.y ?? 0)) * v + (o.up ?? 0) * Math.random(), (rz * sp + (d?.z ?? 0)) * v, o);
    }
  }

  clear() { this.count = 0; }

  step(dt: number) {
    const f = this.f;
    this.t += dt;
    for (let i = 0; i < this.count; i++) {
      const b = i * 16;
      if ((f[b + 6] += dt) >= f[b + 7]) { // swap-remove
        const l = --this.count;
        if (l !== i) { f.copyWithin(b, l * 16, l * 16 + 16); this.kind[i] = this.kind[l]; this.sprite[i] = this.sprite[l]; }
        i--;
        continue;
      }
      const k = TABLE[this.kind[i]], dr = Math.exp(-(k.drag ?? 0) * dt);
      f[b + 3] *= dr; f[b + 4] = f[b + 4] * dr - (k.grav ?? 0) * dt; f[b + 5] *= dr;
      if (k.turb) {
        const s = f[b + 15], T = this.t * 1.7 + s;
        f[b + 3] += Math.sin(T * 2.1 + f[b + 1] * 1.3) * k.turb * dt; f[b + 5] += Math.cos(T * 1.8 + f[b + 1] * 1.1 + s) * k.turb * dt; f[b + 4] += Math.sin(T * 2.7 + s * 2) * k.turb * 0.4 * dt;
      }
      f[b] += f[b + 3] * dt; f[b + 1] += f[b + 4] * dt; f[b + 2] += f[b + 5] * dt; f[b + 9] += f[b + 10] * dt;
      if (f[b + 1] < 0.03 && f[b + 4] < 0) {
        if (k.bounce) { f[b + 1] = 0.03; f[b + 4] *= -0.32; f[b + 3] *= 0.55; f[b + 5] *= 0.55; f[b + 10] *= 0.4; }
        else if (k === (KINDS.drop as Kind)) f[b + 6] = f[b + 7];
      }
    }
  }

  /** Fill the GPU buffers, sorted back to front. */
  upload(cam: THREE.Camera) {
    const n = this.count, f = this.f, e = cam.matrixWorld.elements, P = this.aPos.array as Float32Array, C = this.aCol.array as Float32Array, M = this.aMisc.array as Float32Array, V = this.aVel.array as Float32Array;
    for (let i = 0; i < n; i++) { this.order[i] = i; const b = i * 16; this.depth[i] = (f[b] - e[12]) * e[8] + (f[b + 1] - e[13]) * e[9] + (f[b + 2] - e[14]) * e[10]; }
    const ord = this.order.subarray(0, n).sort((a, b) => this.depth[a] - this.depth[b]);
    for (let j = 0; j < n; j++) {
      const i = ord[j], b = i * 16, k = TABLE[this.kind[i]], t = f[b + 6] / f[b + 7], o = j * 4;
      const [s0, s1, s2] = k.size, sz = t < 0.5 ? s0 + (s1 - s0) * Math.sqrt(t * 2) : s1 + (s2 - s1) * (t - 0.5) * 2;
      const [a0, a1, a2] = k.alpha, al = t < 0.3 ? a0 + (a1 - a0) * (t / 0.3) : a1 + (a2 - a1) * ((t - 0.3) / 0.7);
      const cs = k.color, ct = t * (cs.length - 1), ci = Math.min(cs.length - 2, ct | 0), cf = ct - ci, A = cs[Math.max(0, ci)], B = cs[Math.min(cs.length - 1, ci + 1)];
      const lit = k.lit ? 1.35 : 1;
      P[o] = f[b]; P[o + 1] = f[b + 1]; P[o + 2] = f[b + 2]; P[o + 3] = sz * f[b + 8] * 0.5;
      C[o] = (A[0] + (B[0] - A[0]) * cf) * f[b + 11] * lit; C[o + 1] = (A[1] + (B[1] - A[1]) * cf) * f[b + 12] * lit; C[o + 2] = (A[2] + (B[2] - A[2]) * cf) * f[b + 13] * lit; C[o + 3] = al * f[b + 14];
      M[o] = f[b + 9]; M[o + 1] = this.sprite[i]; M[o + 2] = k.add; M[o + 3] = k.flat ? 1 : k.lit ? -1 : k.fire ? -2 : 0;
      V[o] = f[b + 3]; V[o + 1] = f[b + 4]; V[o + 2] = f[b + 5]; V[o + 3] = k.fire ? -f[b + 15] * 0.01 : k.stretch ?? 0; // stretch, or for fire a random phase
    }
    for (const a of [this.aPos, this.aCol, this.aMisc, this.aVel]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    this.geo.instanceCount = n;
  }
}
