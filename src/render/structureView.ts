// Draws every structure and loose piece with one BatchedMesh per material.
//
// A standing structure is one instance per material, whatever its number of elements: 169 structures are about 700 draws
// instead of 4,900. Elements that broke are hidden in the vertex shader through a small state texture. Only broken-off
// pieces get instances of their own.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Debris, DebrisWorld } from '../sim/debris';
import type { Element, StructureWorld } from '../sim/structures';
import type { AssetLib } from '../world/assets';
import { shared, structureDepth, type Materials } from './materials';

interface Ref { batch: THREE.BatchedMesh; id: number }
interface GeoRef { mat: string; geo: number }

const UP = new THREE.Vector3(0, 1, 0);
const SMALL = 0.3; // parts with a smaller radius are detail: no shadow, and hidden far away
const DETAIL_RANGE = 38;

export class StructureView {
  group = new THREE.Group();
  private batches = new Map<string, THREE.BatchedMesh>();
  private geos = new Map<string, { parts: GeoRef[]; cells: GeoRef[] }[]>();
  private base: number[] = []; // structure id -> its first texel
  private texels: Float32Array; private tex: THREE.DataTexture;
  private details: { ref: Ref; x: number; z: number; on: boolean }[] = [];
  private cells = new Map<Element, (Ref | null)[]>();
  private loose = new Map<number, Ref[]>();
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1);
  private state = new THREE.Vector4();

  constructor(private sim: StructureWorld, private debris: DebrisWorld, lib: AssetLib, mats: Materials) {
    let n = 0;
    for (const s of sim.list) { this.base[s.id] = n; n += s.els.length; }
    const side = Math.max(4, Math.ceil(Math.sqrt(n)));
    this.texels = new Float32Array(side * side * 4);
    this.tex = shared.uElems.value = new THREE.DataTexture(this.texels, side, side, THREE.RGBAFormat, THREE.FloatType);

    // Collect geometry: merged structures, their small details, and single pieces for whatever breaks off
    const add = new Map<string, { geo: THREE.BufferGeometry; done: (id: number) => void }[]>(), count = new Map<string, number>();
    const want = (key: string, geo: THREE.BufferGeometry, done: (id: number) => void) => { let l = add.get(key); if (!l) add.set(key, (l = [])); l.push({ geo, done }); };
    const merged = new Map<string, GeoRef[]>();
    const used = new Set(sim.list.map((s) => s.def.name));
    for (const name of used) {
      const { def, geo } = lib.structures.get(name)!, groups = new Map<string, THREE.BufferGeometry[]>();
      geo.elements.forEach((e, i) => e.parts.forEach((p) => {
        const g = p.geo.clone(), c = def.elements[i].center;
        g.computeBoundingSphere();
        const key = (g.boundingSphere!.radius < SMALL ? 'detail:' : '') + p.mat;
        g.translate(c.x, c.y, c.z);
        g.setAttribute('aElem', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(i), 1));
        let l = groups.get(key); if (!l) groups.set(key, (l = [])); l.push(g);
      }));
      const refs: GeoRef[] = [];
      merged.set(name, refs);
      for (const [mat, l] of groups) want(mat, mergeGeometries(l), (id) => refs.push({ mat, geo: id }));
      const single = (p: { mat: string; geo: THREE.BufferGeometry }): GeoRef => {
        const r = { mat: p.mat, geo: -1 };
        if (!p.geo.attributes.aElem) p.geo.setAttribute('aElem', new THREE.BufferAttribute(new Float32Array(p.geo.attributes.position.count), 1));
        want(p.mat, p.geo, (id) => (r.geo = id));
        return r;
      };
      this.geos.set(name, geo.elements.map((e) => ({ parts: e.parts.map(single), cells: e.cells.map(single) })));
      for (const s of sim.list) if (s.def.name === name) for (const mat of groups.keys()) count.set(mat, (count.get(mat) ?? 0) + 1);
    }
    const depth = structureDepth();
    for (const [key, list] of add) {
      const detail = key.startsWith('detail:'), sum = (f: (g: THREE.BufferGeometry) => number) => list.reduce((a, x) => a + f(x.geo), 0);
      const b = new THREE.BatchedMesh((count.get(key) ?? 0) + (detail ? 0 : 600), sum((g) => g.attributes.position.count), sum((g) => g.index!.count), mats.get(key.replace('detail:', '')));
      b.castShadow = !detail;
      b.receiveShadow = true;
      b.customDepthMaterial = depth;
      b.frustumCulled = false; // the batch culls its instances one by one
      b.sortObjects = false;
      b.name = 'village:' + key;
      for (const x of list) x.done(b.addGeometry(x.geo));
      this.batches.set(key, b);
      this.group.add(b);
    }
    for (const s of sim.list) for (const g of merged.get(s.def.name)!) {
      const ref = this.spawn(g);
      ref.batch.setMatrixAt(ref.id, this.at(s.at, s.yaw));
      this.state.set(0, 0, 0, this.base[s.id] + 1);
      this.paint(ref);
      if (g.mat.startsWith('detail:')) this.details.push({ ref, x: (s.min.x + s.max.x) / 2, z: (s.min.z + s.max.z) / 2, on: true });
    }
    this.sync();
  }

  private spawn(g: GeoRef): Ref { const batch = this.batches.get(g.mat)!; return { batch, id: batch.addInstance(g.geo) }; }
  private free(r: Ref) { r.batch.deleteInstance(r.id); }
  private paint(r: Ref) { r.batch.setColorAt(r.id, this.state as unknown as THREE.Color); }
  private at(p: { x: number; y: number; z: number }, yaw: number) { return this.m.compose(this.p.set(p.x, p.y, p.z), this.q.setFromAxisAngle(UP, yaw), this.s.set(1, 1, 1)); }

  /** Apply everything that changed since last time. */
  sync() {
    if (!this.sim.dirty.size) return;
    for (const e of this.sim.dirty) {
      const x = e.char, y = e.burning ? Math.max(0.6, e.heat) : e.heat * 0.7, z = e.wet;
      this.texels.set([x, y, z, e.state === 0 ? 1 : 0], (this.base[e.st.id] + e.idx) * 4);
      let c = this.cells.get(e);
      if (e.state === 0) {
        if (c) { c.forEach((r) => r && this.free(r)); this.cells.delete(e); }
        continue;
      }
      const g = this.geos.get(e.st.def.name)![e.idx];
      this.state.set(x, y, z, 0);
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
    this.tex.needsUpdate = true;
  }

  /** Hide small details far from the camera. */
  cull(x: number, z: number) {
    for (const d of this.details) {
      const on = Math.hypot(d.x - x, d.z - z) < DETAIL_RANGE;
      if (on !== d.on) { d.on = on; d.ref.batch.setVisibleAt(d.ref.id, on); }
    }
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

  get stats() { let instances = 0, draws = 0; this.batches.forEach((b) => { instances += b.instanceCount; draws += (b as unknown as { _multiDrawCount: number })._multiDrawCount; }); return { batches: this.batches.size, instances, draws }; }
}
