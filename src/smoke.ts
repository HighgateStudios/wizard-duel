// Phase 0 smoke page: loads the Blender-built, glTF-Transform-processed cube.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x24324a);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 100);
scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x40352a, 1.2));
const sun = new THREE.DirectionalLight(0xfff0d8, 3);
sun.position.set(3, 5, 2);
scene.add(sun);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.loadAsync('/smoke/cube.glb');
scene.add(gltf.scene);

const gl = renderer.getContext();
const dbg = gl.getExtension('WEBGL_debug_renderer_info');
const render = () => renderer.render(scene, camera);
const wd = {
  ready: true,
  gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown',
  setCam(x: number, y: number, z: number, yaw = 0, pitch = 0) {
    camera.position.set(x, y, z);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    render();
  },
};
camera.position.set(3, 2.4, 4);
camera.lookAt(0, 0, 0);
addEventListener('keydown', (e) => {
  if (e.code === 'KeyR') gltf.scene.rotation.y += Math.PI / 4;
  render();
});
render();
(window as any).__wd = wd;
