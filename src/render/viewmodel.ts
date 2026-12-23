// First-person hands and staff. Drawn in its own scene after the world, so it never clips into walls.
//
// Models are fp_blue and fp_red. Space: the camera sits at the origin looking down -Z (Blender +Y), X right.
// Parts: root > arm_R > hand_R > staff > staff_tip, and root > arm_L > hand_L.
import * as THREE from 'three';
import type { WizardState } from '../sim/game';
import type { AssetLib } from '../world/assets';
import { SUN_DIR, type Materials } from './materials';

const L = THREE.MathUtils.lerp, damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export class ViewModel {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(58, 1, 0.02, 10);
  private n = new Map<string, THREE.Object3D>(); private rest = new Map<string, THREE.Vector3>();
  private mats: THREE.MeshStandardMaterial[] = [];
  private sun = new THREE.DirectionalLight('#ffe9c6', 3.4); private hemi = new THREE.HemisphereLight('#bcd3ff', '#b09a78', 2.2); private glow = new THREE.PointLight('#fff', 0, 3, 1.4);
  private t = 0; private phase = 0; private sway = new THREE.Vector2(); private bob = 0; private airY = 0; private lastYaw = 0; private lastPitch = 0; private land = 0; private raise = 0; private calm = 0;
  ready = false;

  constructor(private kind: 'blue' | 'red', lib: AssetLib, mats: Materials) {
    this.scene.add(this.sun, this.sun.target, this.hemi, this.glow);
    const a = lib.models.get(`fp_${kind}`);
    if (!a) return;
    const root = a.root.clone(true), own = new Map<string, THREE.MeshStandardMaterial>();
    root.traverse((o) => {
      if (o.name) { this.n.set(o.name, o); this.rest.set(o.name, o.position.clone()); }
      const m = o as THREE.Mesh;
      if (m.isMesh) { const k = (m.material as THREE.Material).name; if (!own.has(k)) { const c = mats.create(k); c.fog = false; own.set(k, c); this.mats.push(c); } m.material = own.get(k)!; m.frustumCulled = false; }
    });
    this.scene.add(root);
    this.ready = true;
  }
  landed(speed: number) { this.land = Math.min(0.09, speed * 0.008); }

  update(dt: number, w: WizardState, camQ: THREE.Quaternion) {
    if (!this.ready) return;
    this.t += dt;
    const sp = Math.hypot(w.vel.x, w.vel.z), g = (k: string) => this.n.get(k)!, r = (k: string) => this.rest.get(k)!;
    const dy = Math.atan2(Math.sin(w.yaw - this.lastYaw), Math.cos(w.yaw - this.lastYaw)), dp = w.pitch - this.lastPitch;
    this.lastYaw = w.yaw; this.lastPitch = w.pitch;
    this.sway.x = damp(this.sway.x, THREE.MathUtils.clamp(dy / Math.max(dt, 0.004) * 0.012, -0.09, 0.09), 9, dt); this.sway.y = damp(this.sway.y, THREE.MathUtils.clamp(dp / Math.max(dt, 0.004) * 0.012, -0.07, 0.07), 9, dt);
    this.bob = damp(this.bob, w.onGround ? Math.min(1, sp / 8) : 0, 10, dt); this.phase += sp * dt * 1.25; this.airY = damp(this.airY, w.onGround ? 0 : THREE.MathUtils.clamp(-w.vel.y * 0.008, -0.05, 0.06), 10, dt); this.land = damp(this.land, 0, 8, dt); this.raise = damp(this.raise, w.alive ? 1 : 0, 7, dt);
    const s = Math.sin(this.phase), c2 = Math.abs(Math.cos(this.phase)), br = Math.sin(this.t * 1.7) * 0.004;
    const root = g('root');
    root.position.set(this.sway.x * 0.45 + s * 0.012 * this.bob, -this.sway.y * 0.4 + br - c2 * 0.017 * this.bob + this.airY - this.land - (1 - this.raise) * 0.5, 0);
    root.rotation.set(this.sway.y * 0.5, this.sway.x * 0.7, -this.sway.x * 0.4 + s * 0.008 * this.bob);

    // Pose offsets: [arm pitch, arm yaw, arm roll, dx, dy, dz] for each hand. Negative pitch tips forward.
    const R = [0, 0, 0, 0, 0, 0], Q = [0, 0, 0, 0, 0, 0], sprint = w.sprinting ? 1 : 0, c = w.castAge;
    R[0] += sprint * 0.12; R[4] -= sprint * 0.03; Q[2] += sprint * 0.2 + s * 0.05 * this.bob; Q[5] += s * 0.05 * this.bob; R[5] -= s * 0.02 * this.bob;
    if (w.flaming) {
      const j = Math.sin(this.t * 47) * 0.006, k = Math.sin(this.t * 31) * 0.006;
      R[0] = -0.50; R[1] = 0.14; R[3] = -0.06 + j; R[4] = 0.12 + k; R[5] = -0.10; Q[0] = 0.1; Q[1] = -0.25; Q[3] = 0.06; Q[4] = 0.03 + k; Q[5] = -0.06;
    } else if (w.castSpell === 'wave' && c < 0.75) {
      const a = ease(c / 0.10), b = ease((c - 0.13) / 0.13), k = 1 - ease((c - 0.42) / 0.33);
      R[0] = L(L(0, 0.35, a), -0.62, b) * k; R[4] = L(L(0, 0.10, a), 0.08, b) * k; R[3] = L(0, -0.10, a) * k; R[5] = L(0, -0.16, b) * k;
      Q[0] = L(L(0, 0.35, a), -0.45, b) * k; Q[4] = L(L(0, 0.12, a), 0.12, b) * k; Q[3] = L(0, 0.10, a) * k; Q[5] = L(0, -0.18, b) * k;
    } else if (c < 0.5) {
      const heavy = this.kind === 'red' ? 1 : 0.65, a = ease(c / 0.045), k = 1 - ease((c - 0.07) / (this.kind === 'red' ? 0.42 : 0.24));
      R[0] = -0.45 * a * k * heavy; R[4] = 0.075 * a * k; R[5] = -0.16 * a * k * heavy; R[3] = -0.03 * a * k;
      Q[0] = 0.25 * a * k; Q[4] = 0.05 * a * k * heavy; Q[5] = -0.05 * a * k; Q[2] = -0.15 * a * k;
    }
    // Between fights the free hand sinks out of the view
    this.calm = damp(this.calm, w.flaming || c < 1.6 ? 0 : 1, w.flaming || c < 0.2 ? 22 : 3, dt);
    Q[4] -= 0.075 * this.calm; Q[3] -= 0.035 * this.calm; Q[0] -= 0.16 * this.calm; R[4] -= 0.02 * this.calm; R[3] += 0.015 * this.calm;
    for (const [arm, v] of [['arm_R', R], ['arm_L', Q]] as const) { const o = g(arm), p = r(arm); o.rotation.set(v[0], v[1], v[2]); o.position.set(p.x + v[3], p.y + v[4], p.z + v[5]); }

    // Light it like the world around it
    const inv = camQ.clone().invert();
    this.sun.position.copy(SUN_DIR).applyQuaternion(inv).multiplyScalar(5);
    this.hemi.position.set(0, 1, 0).applyQuaternion(inv);
    const hot = w.flaming ? 1 : Math.max(0, 1 - c / 0.3);
    g('staff_tip').getWorldPosition(this.glow.position);
    this.glow.color.set(this.kind === 'red' ? '#ff7a2a' : '#4ab4ff'); this.glow.intensity = 0.35 + hot * (this.kind === 'red' ? 5 : 2.6);
    for (const m of this.mats) (m.userData.uState.value as THREE.Vector4).set(w.burn > 0 ? 0.3 : 0, w.burn > 0 ? 0.5 : 0, w.wet * 0.8, 0);
  }
}
