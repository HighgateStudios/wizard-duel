// Loads GLBs built by assets/build.mjs and splits them into simulation data (hulls) and render data (geometry).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { StructureDef } from '../sim/structures';

export interface GeoPart { mat: string; geo: THREE.BufferGeometry }
/** Render geometry for one structure asset, parallel to StructureDef.elements. */
export interface StructureGeo { elements: { parts: GeoPart[]; cells: GeoPart[] }[] }
/** A model with named parts: a template to clone. Mesh materials are placeholders whose names pick the real ones. */
export interface ModelAsset { root: THREE.Object3D; meta: Record<string, unknown> }

/** Undo quantization and interleaving so every geometry has the same plain float layout. */
function canonical(src: THREE.BufferGeometry, m?: THREE.Matrix4): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = src.attributes.position.count;
  const read = (name: string, size: number, fill: number) => {
    const a = src.attributes[name], out = new Float32Array(n * size).fill(fill);
    if (a) for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    return new THREE.BufferAttribute(out, size);
  };
  g.setAttribute('position', read('position', 3, 0));
  g.setAttribute('normal', read('normal', 3, 0));
  g.setAttribute('uv', read('uv', 2, 0));
  g.setAttribute('color', read('color', 3, 1));
  const idx = src.index ? Uint32Array.from(src.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (m) g.applyMatrix4(m);
  return g;
}

export class AssetLib {
  structures = new Map<string, { def: StructureDef; geo: StructureGeo }>();
  models = new Map<string, ModelAsset>();
  names: string[] = [];
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  /** `read` fetches a file under public/. The match server passes one that reads from disk. */
  constructor(private read = async (path: string) => (await fetch(path)).arrayBuffer()) {}

  async loadAll(only?: string[]) {
    this.names = JSON.parse(new TextDecoder().decode(await this.read('/assets/manifest.json')));
    await Promise.all((only ?? this.names).map((n) => this.load(n)));
  }

  async load(name: string) {
    const gltf = await this.loader.parseAsync(await this.read(`/assets/${name}.glb`), '');
    let meta: any = null;
    gltf.scene.traverse((o) => { if (typeof o.userData.wd === 'string') meta = JSON.parse(o.userData.wd); });
    if (!meta) throw new Error(`${name}.glb has no "wd" metadata; build it through wdkit`);
    gltf.scene.updateMatrixWorld(true);
    if (meta.kind === 'structure') this.structures.set(name, this.structure(name, gltf.scene, meta));
    else this.models.set(name, { root: this.model(gltf.scene, meta), meta });
  }

  private structure(name: string, scene: THREE.Object3D, meta: any) {
    const byName = new Map<string, THREE.Object3D>();
    scene.traverse((o) => { if (/^E\d+(_c\d+)?$/.test(o.name)) byName.set(o.name, o); });
    const pos = new THREE.Vector3();
    // Quantization can move scale and offset into the node, so bake the world matrix and re-center on a known point.
    const partsOf = (o: THREE.Object3D, center: THREE.Vector3): GeoPart[] => {
      const out: GeoPart[] = [], shift = new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z);
      o.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (mesh.isMesh) out.push({ mat: (mesh.material as THREE.Material).name, geo: canonical(mesh.geometry, shift.clone().multiply(mesh.matrixWorld)) });
      });
      return out;
    };
    const elements: StructureDef['elements'] = [], geos: StructureGeo['elements'] = [];
    meta.elements.forEach((e: any, i: number) => {
      const hull = Float32Array.from(e.hull), c = new THREE.Vector3();
      for (let k = 0; k < hull.length; k += 3) c.add(pos.set(hull[k], hull[k + 1], hull[k + 2]));
      c.multiplyScalar(3 / hull.length);
      const cells: StructureDef['elements'][0]['cells'] = [], cellGeos: GeoPart[] = [];
      for (let k = 0; k < e.cells; k++) {
        const o = byName.get(`E${i}_c${k}`);
        if (!o) continue;
        const box = new THREE.Box3().setFromObject(o), cc = box.getCenter(new THREE.Vector3());
        const [part] = partsOf(o, cc);
        if (!part) continue;
        const pts: number[] = [], seen = new Set<string>(), a = part.geo.attributes.position;
        for (let v = 0; v < a.count; v++) {
          const key = [a.getX(v), a.getY(v), a.getZ(v)].map((x) => x.toFixed(2)).join();
          if (!seen.has(key)) { seen.add(key); pts.push(a.getX(v) + cc.x, a.getY(v) + cc.y, a.getZ(v) + cc.z); }
        }
        cells.push({ center: { x: cc.x, y: cc.y, z: cc.z }, hull: Float32Array.from(pts) });
        cellGeos.push(part);
      }
      elements.push({ mat: e.mat, anchor: e.anchor, hp: e.hp, center: { x: c.x, y: c.y, z: c.z }, hull, cells });
      geos.push({ parts: partsOf(byName.get(`E${i}`)!, c), cells: cellGeos });
    });
    return { def: { name, label: meta.label ?? name, elements, meta }, geo: { elements: geos } };
  }

  /** Rebuild the part hierarchy from the exported pivots, with geometry baked relative to each pivot. */
  private model(scene: THREE.Object3D, meta: any) {
    const nodes = new Map<string, THREE.Group>(), world = new Map<string, THREE.Vector3>();
    let root: THREE.Group | null = null;
    for (const p of meta.parts as { name: string; parent: string | null; pivot: number[] }[]) {
      const g = new THREE.Group(), pv = new THREE.Vector3().fromArray(p.pivot);
      g.name = p.name;
      nodes.set(p.name, g);
      world.set(p.name, pv);
      if (p.parent) { g.position.copy(pv).sub(world.get(p.parent)!); nodes.get(p.parent)!.add(g); } else { g.position.copy(pv); root ??= g; }
    }
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      let owner: THREE.Object3D | null = o;
      while (owner && !nodes.has(owner.name)) owner = owner.parent;
      if (!owner) throw new Error(`mesh ${o.name} belongs to no part`);
      const pv = world.get(owner.name)!, m = new THREE.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z).multiply(mesh.matrixWorld);
      nodes.get(owner.name)!.add(new THREE.Mesh(canonical(mesh.geometry, m), mesh.material));
    });
    return root!;
  }
}
