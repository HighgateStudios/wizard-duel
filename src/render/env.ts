// Sun, sky, and ambient light.
import * as THREE from 'three';
import { FOG, FOG_FN, SUN_DIR, shared } from './materials';

const SHADOW_HALF = 30;

export class Environment {
  sun = new THREE.DirectionalLight('#ffe9c6', 3.9);
  hemi = new THREE.HemisphereLight('#bcd3ff', '#b09a78', 2.1);
  sky: THREE.Mesh;

  constructor(scene: THREE.Scene, shadowSize = 2048) {
    const s = this.sun;
    s.castShadow = true;
    s.shadow.mapSize.set(shadowSize, shadowSize);
    s.shadow.camera.left = s.shadow.camera.bottom = -SHADOW_HALF;
    s.shadow.camera.right = s.shadow.camera.top = SHADOW_HALF;
    s.shadow.camera.near = 1;
    s.shadow.camera.far = 130;
    s.shadow.bias = -0.0004;
    s.shadow.normalBias = 0.045;
    s.shadow.radius = 2.5;
    scene.add(s, s.target, this.hemi);
    scene.fog = new THREE.FogExp2(FOG.color.getHex(), 0.01); // only switches fog on; the shader has its own formula

    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { uNoise: shared.uNoise, uTime: shared.uTime, uSun: { value: SUN_DIR } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `
        varying vec3 vDir; uniform sampler2D uNoise; uniform float uTime; uniform vec3 uSun;
        ${FOG_FN}
        void main(){
          vec3 d = normalize(vDir);
          float up = max(d.y, 0.0);
          vec3 zenith = vec3(0.075, 0.235, 0.62), mid = vec3(0.30, 0.55, 0.86);
          vec3 c = mix(mid, zenith, smoothstep(0.05, 0.75, up));
          float s = max(dot(d, uSun), 0.0);
          c += vec3(1.0, 0.72, 0.36) * (pow(s, 6.0) * 0.28 + pow(s, 48.0) * 0.6);
          c += vec3(1.0, 0.86, 0.6) * smoothstep(0.9988, 0.9994, s) * 9.0;
          // chunky painted clouds in two layers
          vec2 p = d.xz / (up + 0.22);
          float n = texture2D(uNoise, p * 0.115 + vec2(uTime * 0.0011, 0.0)).r * 0.66 + texture2D(uNoise, p * 0.36 + vec2(uTime * 0.0017, 0.3)).r * 0.34;
          float n2 = texture2D(uNoise, (p + uSun.xz * 0.16) * 0.115 + vec2(uTime * 0.0011, 0.0)).r * 0.66 + texture2D(uNoise, (p + uSun.xz * 0.16) * 0.36 + vec2(uTime * 0.0017, 0.3)).r * 0.34;
          float cov = smoothstep(0.50, 0.60, n) * smoothstep(0.02, 0.16, up);
          float lit = clamp(0.55 + (n - n2) * 5.0, 0.0, 1.0);
          vec3 cloud = mix(vec3(0.50, 0.57, 0.74), vec3(1.12, 1.02, 0.88), lit);
          cloud += vec3(1.0, 0.7, 0.35) * pow(s, 10.0) * 0.7;
          c = mix(c, cloud, cov * 0.94);
          vec3 haze = wdFog(vec3(0.0), d * 1000.0, vec3(0.0));
          c = mix(c, haze, smoothstep(0.24, 0.0, d.y));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.IcosahedronGeometry(400, 3), mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1000;
    scene.add(this.sky);
  }

  /** Keep the shadow box around the viewer, snapped to whole texels so edges do not crawl. */
  follow(p: THREE.Vector3, forward?: THREE.Vector3) {
    const s = this.sun, texel = (SHADOW_HALF * 2) / s.shadow.mapSize.x;
    const c = p.clone();
    if (forward) c.addScaledVector(new THREE.Vector3(forward.x, 0, forward.z), SHADOW_HALF * 0.55);
    c.y = 0;
    const right = new THREE.Vector3(0, 1, 0).cross(SUN_DIR).normalize(), up = SUN_DIR.clone().cross(right);
    const a = Math.round(c.dot(right) / texel) * texel, b = Math.round(c.dot(up) / texel) * texel;
    c.copy(right).multiplyScalar(a).addScaledVector(up, b);
    s.target.position.copy(c);
    s.position.copy(c).addScaledVector(SUN_DIR, 65);
    s.target.updateMatrixWorld();
  }
}
