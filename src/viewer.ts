// Asset viewer with the exact in-game materials, light, fog, and post pipeline.
//   /viewer.html?asset=house_a            one asset (comma-separate for several, spaced along X)
//   &yaw=0.6&pitch=0.25&dist=1.4          orbit; dist is a multiple of the asset's size
//   &cells=1                              show pre-cut fragments instead of intact meshes
//   &explode=0.3                          push fragments apart
//   &hulls=1                              show collision hulls
//   &state=char,heat,wet                  preview burn and wet states (0..1 each)
//   &pixel=1                              pixel mode      &human=1  1.75 m reference post
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { AssetLib } from './world/assets';
import { Environment } from './render/env';
import { Materials, shared } from './render/materials';
import { Pipeline } from './render/post';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.append(renderer.domElement);
const pipe = new Pipeline(renderer);
pipe.pixel = q.get('pixel') === '1';
const scene = new THREE.Scene();
const env = new Environment(scene);
const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 1000);
const mats = new Materials(), lib = new AssetLib();
const names = (q.get('asset') ?? 'house_a').split(',');
await Promise.all([mats.load(), lib.loadAll(names)]);

const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 48).rotateX(-Math.PI / 2), mats.create('dirt'));
const uv = ground.geometry.attributes.uv, gp = ground.geometry.attributes.position;
for (let i = 0; i < uv.count; i++) uv.setXY(i, gp.getX(i) / 2, gp.getZ(i) / 2);
ground.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(uv.count * 3).fill(0.85), 3));
ground.receiveShadow = true;
scene.add(ground);

const state = (q.get('state') ?? '0,0,0').split(',').map(Number);
const stateful = new Map<string, THREE.Material>();
const mat = (n: string) => {
  let m = stateful.get(n);
  if (!m) { const c = mats.create(n); c.userData.uState.value.set(state[0], state[1] ?? 0, state[2] ?? 0, 0); stateful.set(n, (m = c)); }
  return m;
};
const all = new THREE.Group();
scene.add(all);
let x = 0;
const info: string[] = [];
for (const n of names) {
  const g = new THREE.Group();
  let tris = 0, cellCount = 0;
  const put = (geo: THREE.BufferGeometry, m: string, at: { x: number; y: number; z: number }) => {
    const me = new THREE.Mesh(geo, mat(m));
    me.position.set(at.x, at.y, at.z);
    me.castShadow = me.receiveShadow = true;
    g.add(me);
    return me;
  };
  const s = lib.structures.get(n);
  if (s) {
    const mid = new THREE.Vector3();
    s.def.elements.forEach((e, i) => {
      const ge = s.geo.elements[i];
      ge.parts.forEach((p) => (tris += p.geo.index!.count / 3));
      cellCount += e.cells.length;
      if (q.has('hulls')) {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k < e.hull.length; k += 3) pts.push(new THREE.Vector3(e.hull[k], e.hull[k + 1], e.hull[k + 2]));
        g.add(new THREE.Mesh(new ConvexGeometry(pts), new THREE.MeshNormalMaterial({ flatShading: true })));
      } else if (q.has('cells') || q.has('explode')) {
        const ex = num('explode', 0);
        e.cells.forEach((c, k) => {
          const d = new THREE.Vector3(c.center.x, c.center.y - 1.2, c.center.z).sub(mid).multiplyScalar(ex);
          put(ge.cells[k].geo, ge.cells[k].mat, { x: c.center.x + d.x, y: c.center.y + d.y, z: c.center.z + d.z });
        });
      } else ge.parts.forEach((p) => put(p.geo, p.mat, e.center));
    });
    info.push(`${n}: ${s.def.elements.length} elements, ${cellCount} fragments, ${tris} intact triangles`);
  } else {
    const m = lib.models.get(n)!, c = m.root.clone(true);
    c.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.material = mat((me.material as THREE.Material).name); me.castShadow = me.receiveShadow = true; tris += me.geometry.index!.count / 3; } });
    g.add(c);
    info.push(`${n}: ${tris} triangles`);
  }
  const b = new THREE.Box3().setFromObject(g), size = b.getSize(new THREE.Vector3());
  g.position.x = x - (names.length > 1 ? b.min.x : 0);
  x += size.x + 0.6;
  info.push(`  size ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} m`);
  all.add(g);
}
if (q.has('human')) {
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.75, 0.6), new THREE.MeshStandardMaterial({ color: '#d050d0' }));
  post.position.set(-0.9, 0.875, 2.2);
  post.castShadow = true;
  all.add(post);
}
document.getElementById('i')!.textContent = q.has('clean') ? '' : info.join('\n');
const box = new THREE.Box3().setFromObject(all), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
let yaw = num('yaw', 0.6), pitch = num('pitch', 0.22), dist = num('dist', 0.95) * r / Math.tan((camera.fov * Math.PI) / 360);
let free = false;
const place = () => {
  if (free) return;
  camera.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * dist, c.y + Math.sin(pitch) * dist, c.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(c);
};
let time = 1;
const frame = () => {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(1);
  if (renderer.domElement.width !== w || renderer.domElement.height !== h) { renderer.setSize(w, h); pipe.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  place();
  shared.uTime.value = time;
  env.follow(c);
  pipe.render((rr) => rr.render(scene, camera));
};
addEventListener('pointermove', (e) => { if (e.buttons) { yaw -= e.movementX * 0.008; pitch = Math.min(1.5, Math.max(-0.1, pitch + e.movementY * 0.008)); frame(); } });
addEventListener('wheel', (e) => { dist *= Math.exp(e.deltaY * 0.001); frame(); });
addEventListener('resize', frame);
frame();
const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
(window as any).__wd = {
  ready: true, gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?', frame, info,
  step: (s: number) => { time += s; frame(); },
  setCam: (px: number, py: number, pz: number, ya = 0, pi = 0) => { free = true; camera.position.set(px, py, pz); camera.rotation.set(pi, ya, 0, 'YXZ'); frame(); },
};
