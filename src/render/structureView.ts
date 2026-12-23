// Draws every structure and loose piece with one BatchedMesh per material.
import * as THREE from 'three';
import type { Debris, DebrisWorld } from '../sim/debris';
import type { Element, StructureWorld } from '../sim/structures';
import type { AssetLib } from '../world/assets';
import type { Materials } from './materials';

interface Ref { batch: THREE.BatchedMesh; id: number }
interface GeoRef { mat: string; geo: number }
interface AssetGeo { parts: GeoRef[]; cells: GeoRef }

const UP = new THREE.Vector3(0, 1, 0);

export class StructureView {
  group = new THREE.Group();
  private batches = new Map<string, THREE.BatchedMesh>();
  private geos = new Map<string, { parts: GeoRef[]; cells: GeoRef[] }[]>();
  private whole = new Map<Element, Ref[]>();
  private cells = new Map<Element, (Ref | null)[]>();
  private loose = new Map<number, Ref[]>();
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1);
  private state = new THREE.Vector4();

  constructor(private sim: StructureWorld, private debris: DebrisWorld, lib: AssetLib, mats: Materials) {
    const used = new Set(sim.list.map((s) => s.def.name));
    const verts = new Map<string, number>(), idx = new Map<string, number>(), inst = new Map<string, number>();
    const bump = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
    for (const n of used) for (const e of lib.structures.get(n)!.geo.elements) for (const p of [...e.parts, ...e.cells]) { bump(verts, p.mat, p.geo.attributes.position.count); bump(idx, p.mat, p.geo.index!.count); }
    for (const s of sim.list) lib.structures.get(s.def.name)!.geo.elements.forEach((e) => e.parts.forEach((p) => bump(inst, p.mat, 1)));
    for (const [mat, v] of verts) {
      const b = new THREE.BatchedMesh((inst.get(mat) ?? 0) + 1400, v, idx.get(mat)!, mats.get(mat));
      b.castShadow = b.receiveShadow = true;
      b.frustumCulled = false;
      b.sortObjects = false;
      b.name = 'village:' + mat;
      this.batches.set(mat, b);
      this.group.add(b);
    }
    for (const n of used) this.geos.set(n, lib.structures.get(n)!.geo.elements.map((e) => ({
      parts: e.parts.map((p) => ({ mat: p.mat, geo: this.batches.get(p.mat)!.addGeometry(p.geo) })),
      cells: e.cells.map((p) => ({ mat: p.mat, geo: this.batches.get(p.mat)!.addGeometry(p.geo) })),
    })));
    this.sync();
  }

  private spawn(g: GeoRef): Ref { const batch = this.batches.get(g.mat)!; return { batch, id: batch.addInstance(g.geo) }; }
  private free(r: Ref) { r.batch.deleteInstance(r.id); }
  private paint(r: Ref) { r.batch.setColorAt(r.id, this.state as unknown as THREE.Color); }
  private at(p: { x: number; y: number; z: number }, yaw: number) { return this.m.compose(this.p.set(p.x, p.y, p.z), this.q.setFromAxisAngle(UP, yaw), this.s.set(1, 1, 1)); }

  /** Apply everything that changed since last time. */
  sync() {
    for (const e of this.sim.dirty) {
      const g = this.geos.get(e.st.def.name)![e.idx];
      this.state.set(e.char, e.burning ? Math.max(0.6, e.heat) : e.heat * 0.7, e.wet, 0);
      let w = this.whole.get(e), c = this.cells.get(e);
      if (e.state === 0) {
        if (c) { c.forEach((r) => r && this.free(r)); this.cells.delete(e); }
        if (!w) { w = g.parts.map((p) => this.spawn(p)); w.forEach((r) => r.batch.setMatrixAt(r.id, this.at(e.center, e.st.yaw))); this.whole.set(e, w); }
        w.forEach((r) => this.paint(r));
        continue;
      }
      if (w) { w.forEach((r) => this.free(r)); this.whole.delete(e); }
      if (e.state === 1 && !c) { c = e.cells.map(() => null); this.cells.set(e, c); }
      if (c) e.cells.forEach((k, i) => {
        if (k.alive) {
          if (!c![i] && g.cells[i]) { c![i] = this.spawn(g.cells[i]); c![i]!.batch.setMatrixAt(c![i]!.id, this.at(k.center, e.st.yaw)); }
          if (c![i]) this.paint(c![i]!);
        } else if (c![i]) { this.free(c![i]!); c![i] = null; }
      });
      if (e.state === 2) this.cells.delete(e);
    }
    this.sim.dirty.clear();
  }

  /** Move loose pieces. alpha blends between the last two physics steps. */
  update(alpha: number) {
    for (const id of this.debris.removed) { this.loose.get(id)?.forEach((r) => this.free(r)); this.loose.delete(id); }
    this.debris.removed.length = 0;
    for (const d of this.debris.list) {
      let refs = this.loose.get(d.id);
      if (!refs) { refs = this.partsOf(d).map((g) => this.spawn(g)); this.loose.set(d.id, refs); }
      this.q.set(d.prevRot.x, d.prevRot.y, d.prevRot.z, d.prevRot.w).slerp(this.q2.set(d.rot.x, d.rot.y, d.rot.z, d.rot.w), alpha);
      this.q.multiply(this.q2.setFromAxisAngle(UP, d.el.st.yaw)); // geometry is stored before the structure's own yaw
      this.p.set(d.prev.x, d.prev.y, d.prev.z).lerp(this.s.set(d.pos.x, d.pos.y, d.pos.z), alpha);
      this.m.compose(this.p, this.q, this.s.setScalar(d.scale));
      this.state.set(d.char, d.heat, d.wet, 0);
      for (const r of refs) { r.batch.setMatrixAt(r.id, this.m); this.paint(r); }
    }
  }
  private partsOf(d: Debris): GeoRef[] {
    const g = this.geos.get(d.el.st.def.name)![d.el.idx];
    return d.cell < 0 ? g.parts : g.cells[d.cell] ? [g.cells[d.cell]] : [];
  }

  get stats() { let instances = 0; this.batches.forEach((b) => (instances += b.instanceCount)); return { batches: this.batches.size, instances }; }
}
export type { AssetGeo };
