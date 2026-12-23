// Procedural animation for the robed wizards. Rigid parts, springs for cloth, hat, and beard. No skinning.
import * as THREE from 'three';
import type { WizardState } from '../sim/game';
import type { AssetLib } from '../world/assets';
import type { Materials } from './materials';
import { MOVE } from '../sim/pmove';

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** Damped spring for one swinging part. */
class Swing { x = 0; v = 0; constructor(private k: number, private c: number) {} to(t: number, dt: number) { const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n; for (let i = 0; i < n; i++) { this.v += ((t - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; } }

export class WizardRig {
  root = new THREE.Group();
  body: THREE.Object3D;
  tip = new THREE.Vector3();
  private n = new Map<string, THREE.Object3D>();
  private mats: THREE.MeshStandardMaterial[] = [];
  private phase = 0; private run = 0; private lean = 0; private roll = 0; private air = 0; private lastYaw = 0; private deadT = -1; private flash = 0;
  private sk = [new Swing(120, 11), new Swing(85, 9), new Swing(60, 7)]; private skr = [new Swing(120, 11), new Swing(85, 9), new Swing(60, 7)];
  private hat = [new Swing(150, 13), new Swing(110, 9), new Swing(80, 6)]; private beard = [new Swing(110, 10), new Swing(80, 8)];
  private rest = new Map<THREE.Object3D, THREE.Vector3>();
  private hatV = new THREE.Vector3(); private hatSpin = new THREE.Vector3(); private hatHome: THREE.Object3D | null = null; private t = 0;

  constructor(kind: 'blue' | 'red', lib: AssetLib, mats: Materials) {
    const model = lib.models.get(`wizard_${kind}`) ?? lib.models.get('wizard_blue')!;
    this.body = model.root.clone(true);
    const own = new Map<string, THREE.MeshStandardMaterial>();
    this.body.traverse((o) => {
      if (o.name) { this.n.set(o.name, o); this.rest.set(o, o.position.clone()); }
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        const name = (m.material as THREE.Material).name;
        if (!own.has(name)) { const c = mats.create(name); own.set(name, c); this.mats.push(c); }
        m.material = own.get(name)!;
        m.castShadow = m.receiveShadow = true;
      }
    });
    this.root.add(this.body);
  }

  hit(k = 1) { this.flash = Math.max(this.flash, k); }
  private g(name: string) { return this.n.get(name) ?? this.body; }

  update(dt: number, w: WizardState, pos: THREE.Vector3, visible: boolean) {
    this.t += dt;
    this.root.visible = visible;
    this.root.position.copy(pos);
    this.root.rotation.y = w.yaw + Math.PI;
    const sy = Math.sin(w.yaw), cy = Math.cos(w.yaw);
    const f = -w.vel.x * sy - w.vel.z * cy, s = w.vel.x * cy - w.vel.z * sy; // forward and right speed
    const sp = Math.hypot(w.vel.x, w.vel.z), turn = Math.atan2(Math.sin(w.yaw - this.lastYaw), Math.cos(w.yaw - this.lastYaw)) / Math.max(dt, 1e-3);
    this.lastYaw = w.yaw;
    this.run = damp(this.run, w.onGround ? Math.min(1.3, sp / MOVE.run) : 0.15, 12, dt);
    this.air = damp(this.air, w.onGround ? 0 : 1, 10, dt);
    this.lean = damp(this.lean, THREE.MathUtils.clamp(f * 0.032, -0.22, 0.34), 9, dt);
    this.roll = damp(this.roll, THREE.MathUtils.clamp(s * 0.025, -0.22, 0.22), 9, dt);
    this.phase += sp * dt * (1.55 - 0.25 * Math.min(1, sp / 9)) * (f < -1 ? -1 : 1);
    const ph = this.phase, run = this.run, br = Math.sin(this.t * 1.9), stride = Math.sin(ph);

    // Death: knocked onto the back, then the body dissolves into its element
    if (!w.alive) this.deadT = this.deadT < 0 ? 0 : this.deadT + dt; else if (this.deadT >= 0) { this.deadT = -1; this.hatBack(); this.body.scale.setScalar(1); }
    const dead = this.deadT >= 0, fall = dead ? ease(this.deadT / 0.55) : 0, dt2 = this.deadT;

    const hips = this.g('hips'), hr = this.rest.get(hips)!;
    hips.position.set(hr.x, hr.y + Math.abs(Math.cos(ph)) * 0.07 * run - 0.03 * run + br * 0.006, hr.z);
    this.body.rotation.set(dead ? -fall * 1.5 : 0, 0, 0);
    this.body.position.y = dead ? fall * 0.18 : 0;
    this.body.position.z = dead ? -fall * 0.35 : 0;
    hips.rotation.set(this.lean * 0.75, stride * 0.13 * run, -this.roll + Math.sin(ph) * 0.03 * run);
    this.g('chest').rotation.set(this.lean * 0.35 - w.pitch * 0.22 + br * 0.012, -stride * 0.2 * run, this.roll * 0.4);
    this.g('head').rotation.set(-w.pitch * 0.55 - this.lean * 0.8 + (dead ? -0.3 * fall : 0), Math.sin(this.t * 0.6) * 0.06 * (1 - run), 0);

    // Legs peek out under the hem
    for (const [name, k] of [['leg_L', 1], ['leg_R', -1]] as const) this.g(name).rotation.set(-stride * k * 0.75 * run * Math.sign(f || 1) + this.air * (k > 0 ? -0.75 : 0.35) - this.lean * 0.6, 0, this.roll * 0.7);
    // Robe tiers trail behind the motion, each one looser than the last
    const back = this.lean * 0.9 + (this.air > 0.2 ? THREE.MathUtils.clamp(w.vel.y * 0.02, -0.12, 0.12) : 0);
    ['skirt1', 'skirt2', 'skirt3'].forEach((n, i) => {
      const o = this.g(n), sway = Math.sin(ph * 2 - i * 0.7) * 0.05 * run;
      o.rotation.set(this.sk[i].to(back * (0.35 + i * 0.25) + sway, dt), Math.sin(ph - i * 0.6) * 0.06 * run, this.skr[i].to(-this.roll * (0.3 + i * 0.3) + Math.sin(ph - i * 0.5) * 0.05 * run, dt));
      const flare = 1 + this.air * (0.05 + i * 0.06) + run * 0.02 * i;
      o.scale.set(flare, 1, flare);
    });
    ['hat1', 'hat2', 'hat3'].forEach((n, i) => { const o = this.g(n); if (this.hatHome && i === 0) return; o.rotation.set(this.hat[i].to(-this.lean * (0.15 + i * 0.35) + Math.sin(ph * 2 - i) * 0.05 * run * (i + 0.4) - w.vel.y * 0.012 * i, dt), 0, THREE.MathUtils.clamp(turn * 0.02 * i, -0.3, 0.3)); });
    ['beard1', 'beard2'].forEach((n, i) => { if (this.n.has(n)) this.g(n).rotation.x = this.beard[i].to(this.lean * 0.9 + w.pitch * 0.3 + Math.sin(ph * 2 - i) * 0.07 * run, dt); });

    // Arms. Negative x rotation swings forward. Shoulder + elbow = -PI/2 holds the staff upright.
    const c = w.castAge, sprint = w.sprinting ? 1 : 0;
    let rs = -0.30 - stride * 0.22 * run - sprint * 0.1, re = -1.28 + 0.12 * run, ro = -0.12;
    let ls = -0.12 + stride * 0.75 * run, le = -0.45 - 0.55 * run, lo = 0.16 + br * 0.02;
    if (this.air > 0.05) { ls += (-0.7 - ls) * this.air * 0.6; lo += 0.7 * this.air; ro -= 0.35 * this.air; }
    const up = -w.pitch;
    if (w.flaming) {
      const j = Math.sin(this.t * 41) * 0.03;
      rs = -1.05 + up + j; re = -0.42; ro = 0.05; ls = -1.0 + up - j; le = -0.55; lo = -0.12;
    } else if (w.castSpell === 'wave' && c < 0.7) {
      const a = ease(c / 0.12), b = ease((c - 0.14) / 0.14), k = ease((c - 0.42) / 0.28);
      const S = THREE.MathUtils.lerp(THREE.MathUtils.lerp(rs, -2.7, a), -0.75, b), E = THREE.MathUtils.lerp(THREE.MathUtils.lerp(re, -0.35, a), -0.25, b);
      rs = THREE.MathUtils.lerp(S, rs, k); re = THREE.MathUtils.lerp(E, re, k);
      ls = THREE.MathUtils.lerp(THREE.MathUtils.lerp(THREE.MathUtils.lerp(ls, -2.6, a), -0.9, b), ls, k); lo = 0.25;
    } else if (c < 0.5) {
      const a = ease(c / 0.05), k = ease((c - 0.13) / 0.36);
      rs = THREE.MathUtils.lerp(THREE.MathUtils.lerp(rs, -1.25 + up, a), rs, k); re = THREE.MathUtils.lerp(THREE.MathUtils.lerp(re, -0.18, a), re, k);
      ls = THREE.MathUtils.lerp(THREE.MathUtils.lerp(ls, 0.5, a), ls, k);
    }
    if (dead) { rs = THREE.MathUtils.lerp(rs, -2.5, fall); re = -0.4; ls = THREE.MathUtils.lerp(ls, -2.7, fall); le = -0.3; lo = 0.8; ro = -0.7; }
    this.g('arm_R').rotation.set(rs - this.lean * 0.6, 0, ro); this.g('fore_R').rotation.set(re, 0, 0);
    this.g('arm_L').rotation.set(ls, 0, lo); this.g('fore_L').rotation.set(le, 0, 0);

    // The hat pops off, tumbles, and lands on its brim
    if (dead) {
      const h = this.g('hat1'), gone = Math.max(0.001, 1 - ease((dt2 - 1.5) / 0.8));
      if (!this.hatHome && this.root.parent && h.parent) {
        this.hatHome = h.parent;
        this.root.updateMatrixWorld(true);
        this.root.parent.attach(h);
        this.hatV.set(-sy * -1.1 + (Math.random() - 0.5), 4.4, -cy * -1.1 + (Math.random() - 0.5));
        this.hatSpin.set(-5.5, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
      }
      if (this.hatHome) {
        const floor = pos.y + 0.09;
        this.hatV.y -= 15 * dt;
        h.position.addScaledVector(this.hatV, dt);
        h.rotation.x += this.hatSpin.x * dt; h.rotation.y += this.hatSpin.y * dt; h.rotation.z += this.hatSpin.z * dt;
        if (h.position.y < floor) {
          h.position.y = floor;
          this.hatV.set(this.hatV.x * 0.4, this.hatV.y < -2 ? -this.hatV.y * 0.25 : 0, this.hatV.z * 0.4);
          this.hatSpin.multiplyScalar(0.3);
        }
        if (h.position.y < floor + 0.12) { const up = 1 - Math.exp(-dt * 11); h.rotation.x -= Math.atan2(Math.sin(h.rotation.x), Math.cos(h.rotation.x)) * up; h.rotation.z -= Math.atan2(Math.sin(h.rotation.z), Math.cos(h.rotation.z)) * up; }
        h.visible = visible;
        h.scale.setScalar(gone);
      }
      this.body.scale.setScalar(gone);
    }

    this.flash = Math.max(0, this.flash - dt * 6);
    for (const m of this.mats) (m.userData.uState.value as THREE.Vector4).set(w.burn > 0 ? 0.35 : dead ? 0.5 : 0, w.burn > 0 ? 0.6 : 0, w.wet * 0.8, this.flash * 0.8);
    if (visible) { this.root.updateMatrixWorld(true); this.g('staff_tip').getWorldPosition(this.tip); }
  }
  private hatBack() {
    const h = this.g('hat1');
    if (!this.hatHome) return;
    this.hatHome.add(h);
    this.hatHome = null;
    h.position.copy(this.rest.get(h)!); h.rotation.set(0, 0, 0); h.scale.setScalar(1); h.visible = true;
  }
  get deadTime() { return this.deadT; }
}
