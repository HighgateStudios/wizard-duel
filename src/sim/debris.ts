// Loose pieces: Rapier rigid bodies with a hard cap. Old pieces shrink away and are removed.
import RAPIER from '@dimforge/rapier3d-compat';
import { clamp, dist, len, sub, type V3 } from './math';
import type { GameEvent } from './events';
import { matOf } from './matprops';
import type { Element } from './structures';

export const MAX_DEBRIS = 150;
const LIFE = 16, RUBBLE_LIFE = 8, SHRINK = 0.7;
const CLEAR = 0.3; // seconds before a new piece collides with other pieces, so a wall bursts instead of staying wedged in its own hole
const G_STATIC = 0x0001, G_DEBRIS = 0x0002, G_WIZARD = 0x0004;
const groups = (member: number, hits: number) => (member << 16) | hits;

export interface Debris {
  id: number; el: Element; cell: number; body: RAPIER.RigidBody; pos: V3; rot: { x: number; y: number; z: number; w: number };
  col: RAPIER.Collider; free: boolean; prev: V3; prevRot: { x: number; y: number; z: number; w: number }; age: number; life: number; scale: number; size: number;
  char: number; heat: number; wet: number; speed: number; settled: number;
}

export class DebrisWorld {
  world!: RAPIER.World;
  list: Debris[] = [];
  removed: number[] = []; // ids dropped since the renderer last looked
  private statics = new Map<object, RAPIER.Collider>();
  private pushers: RAPIER.RigidBody[] = [];
  private nextId = 1;
  /** A server listens here, so that clients can throw the same pieces. */
  onSpawn: ((el: Element, cell: number, vel: V3) => void) | null = null;
  onShove: ((p: V3, radius: number, speed: number, dir: V3 | undefined, wet: number, heat: number) => void) | null = null;
  constructor(private emit: (e: GameEvent) => void) {}

  static ready = () => RAPIER.init();

  init(half: number) {
    this.world = new RAPIER.World({ x: 0, y: -17, z: 0 });
    this.world.timestep = 1 / 60;
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(half, 1, half).setTranslation(0, -1, 0).setFriction(0.9).setCollisionGroups(groups(G_STATIC, G_DEBRIS)));
    for (let i = 0; i < 2; i++) { // wizards shove loose pieces aside, but are never blocked by them
      const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
      this.world.createCollider(RAPIER.ColliderDesc.capsule(0.45, 0.42).setCollisionGroups(groups(G_WIZARD, G_DEBRIS)), b);
      this.pushers.push(b);
    }
  }

  addStatic(key: object, points: Float32Array) {
    const d = RAPIER.ColliderDesc.convexHull(points);
    if (d) this.statics.set(key, this.world.createCollider(d.setFriction(0.8).setCollisionGroups(groups(G_STATIC, G_DEBRIS))));
  }
  removeStatic(key: object) {
    const c = this.statics.get(key);
    if (c) { this.world.removeCollider(c, true); this.statics.delete(key); }
  }

  spawn(el: Element, cell: number, center: V3, hull: { points: Float32Array; min: V3; max: V3 }, vel: V3, density: number) {
    this.onSpawn?.(el, cell, vel);
    while (this.list.length >= MAX_DEBRIS) this.kill(0);
    const pts = new Float32Array(hull.points.length);
    for (let i = 0; i < pts.length; i += 3) { // a touch smaller, so pieces do not start wedged together
      pts[i] = (hull.points[i] - center.x) * 0.93; pts[i + 1] = (hull.points[i + 1] - center.y) * 0.93; pts[i + 2] = (hull.points[i + 2] - center.z) * 0.93;
    }
    const size = len(sub(hull.max, hull.min)), spin = 5 / (0.5 + size);
    const r = () => (Math.sin(this.nextId * 12.9898 + pts[0] * 78.233 + (seed += 1.7)) * 43758.5453) % 1;
    let seed = 0;
    const sp = clamp(Math.hypot(vel.x, vel.y, vel.z) / 4, 0.25, 2.2);
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(center.x, center.y, center.z).setLinvel(vel.x, vel.y, vel.z)
      .setAngvel({ x: r() * spin * sp, y: r() * spin * sp, z: r() * spin * sp }).setLinearDamping(0.08).setAngularDamping(0.5));
    const desc = RAPIER.ColliderDesc.convexHull(pts) ?? RAPIER.ColliderDesc.ball(size * 0.25);
    const col = this.world.createCollider(desc.setDensity(density).setFriction(0.75).setRestitution(0.12).setCollisionGroups(groups(G_DEBRIS, G_STATIC | G_WIZARD)), body);
    const life = matOf(el.def.mat).flam > 0.2 ? LIFE : RUBBLE_LIFE; // stone goes sooner, so an opened wall soon looks open
    const pos = { ...center }, q = { x: 0, y: 0, z: 0, w: 1 };
    this.list.push({ id: this.nextId++, el, cell, body, col, free: true, pos, rot: q, prev: { ...pos }, prevRot: { ...q }, age: 0, life: life * (0.75 + Math.abs(r()) * 0.5), scale: 1, size,
      char: el.char, heat: el.burning ? 1 : el.heat, wet: el.wet, speed: 0, settled: 0 });
  }

  private kill(i: number) {
    const d = this.list[i];
    this.world.removeRigidBody(d.body);
    this.removed.push(d.id);
    this.list.splice(i, 1);
  }

  clear() { while (this.list.length) this.kill(this.list.length - 1); }

  /** Radial shove, plus an optional direction. Used by explosions and water. */
  shove(p: V3, radius: number, speed: number, dir?: V3, wet = 0, heat = 0) {
    if (this.list.length) this.onShove?.(p, radius, speed, dir, wet, heat);
    for (const d of this.list) {
      const k = dist(d.pos, p);
      if (k > radius) continue;
      const f = (1 - k / radius) * speed / (1 + d.size * 0.35), a = Math.max(k, 0.2), v = d.body.linvel();
      const dx = (d.pos.x - p.x) / a, dy = (d.pos.y - p.y) / a, dz = (d.pos.z - p.z) / a;
      d.body.setLinvel({ x: v.x + dx * f + (dir ? dir.x * speed * 0.8 : 0), y: v.y + Math.abs(dy) * f * 0.6 + f * 0.45, z: v.z + dz * f + (dir ? dir.z * speed * 0.8 : 0) }, true);
      d.body.setAngvel({ x: dz * f * 1.5, y: f * 0.4, z: -dx * f * 1.5 }, true);
      if (wet) { if (d.heat > 0.3) this.emit({ t: 'steam', p: { ...d.pos }, amount: 0.35 }); d.wet = Math.min(1, d.wet + wet); d.heat = 0; }
      if (heat && d.wet < 0.3) d.heat = Math.min(1, d.heat + heat);
      d.age = Math.min(d.age, d.life * 0.5);
    }
  }

  step(wizards: { pos: V3; alive: boolean }[]) {
    wizards.forEach((w, i) => this.pushers[i]?.setNextKinematicTranslation(w.alive ? { x: w.pos.x, y: w.pos.y + 0.9, z: w.pos.z } : { x: i * 4, y: -50, z: 0 }));
    this.world.step();
    const dt = this.world.timestep;
    let thuds = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i], t = d.body.translation(), r = d.body.rotation(), v = d.body.linvel();
      d.prev = d.pos; d.prevRot = d.rot;
      d.pos = { x: t.x, y: t.y, z: t.z }; d.rot = { x: r.x, y: r.y, z: r.z, w: r.w };
      const sp = Math.hypot(v.x, v.y, v.z);
      if (d.speed - sp > 2.2 && thuds < 6 && d.size > 0.3) { thuds++; this.emit({ t: 'thud', p: { ...d.pos }, mat: d.el.def.mat, speed: d.speed, size: d.size }); }
      d.speed = sp;
      d.age += dt;
      if (d.free && d.age > CLEAR) { d.free = false; d.col.setCollisionGroups(groups(G_DEBRIS, G_STATIC | G_DEBRIS | G_WIZARD)); }
      d.heat = Math.max(0, d.heat - dt * (matOf(d.el.def.mat).flam > 0 ? 0.09 : 0.3));
      d.wet = Math.max(0, d.wet - dt * 0.03);
      if (d.heat > 0.2) d.char = Math.min(1, d.char + dt * 0.12);
      const left = d.life - d.age;
      d.scale = left < SHRINK ? Math.max(0.01, left / SHRINK) : 1;
      if (left <= 0 || t.y < -8) this.kill(i);
    }
  }
}
