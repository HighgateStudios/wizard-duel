// Ground: grass, dirt, and cobbles blended by vertex color, plus a live map of scorch, water, and embers.
import * as THREE from 'three';
import { patchState, shared, type Materials } from './materials';

const RES = 320;

export class Ground {
  mesh: THREE.Object3D;
  private data = new Uint8Array(RES * RES * 4); // r scorch, g wet, b heat
  private tex = new THREE.DataTexture(this.data, RES, RES, THREE.RGBAFormat);
  private live = false; private changed = false; private acc = 0;

  constructor(template: THREE.Object3D | null, mats: Materials, private half: number) {
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, map: mats.tex.get('grass')!, normalMap: mats.tex.get('grass_n')! });
    const U = { tDirt: 'dirt', tDirtN: 'dirt_n', tCob: 'cobble', tCobN: 'cobble_n' };
    patchState(mat, (s) => {
      for (const [k, v] of Object.entries(U)) s.uniforms[k] = { value: mats.tex.get(v)! };
      s.uniforms.tLive = { value: this.tex };
      s.uniforms.uHalf = { value: half };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\n vW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vW; uniform sampler2D tDirt, tDirtN, tCob, tCobN, tLive; uniform float uHalf;
          vec3 gW; vec4 gLive = vec4(0.0);`)
        .replace('#include <map_fragment>', `
          vec4 gn = texture2D(uNoise, vW.xz * 0.11); vec4 gn2 = texture2D(uNoise, vW.xz * 0.53);
          vec3 cG = texture2D(map, vMapUv).rgb, cD = texture2D(tDirt, vMapUv).rgb, cC = texture2D(tCob, vMapUv).rgb;
          cG = mix(cG, texture2D(map, vMapUv * 0.31).rgb, 0.45) * mix(vec3(0.92, 0.80, 0.70), vec3(1.30, 1.02, 0.86), gn.r);
          cD = mix(cD, texture2D(tDirt, vMapUv * 0.37).rgb, 0.4) * mix(0.86, 1.12, gn.r);
          cC = cC * mix(0.84, 1.12, gn.r);
          // vertex color: r = dirt, g = cobble, b = brightness. Edges break up along the painted detail.
          float e = (gn2.r - 0.5) * 0.55 + (gn2.b - 0.5) * 0.25;
          float wd = smoothstep(0.36, 0.60, vColor.r + e + (0.45 - dot(cG, vec3(0.33))) * 0.35);
          float wc = smoothstep(0.42, 0.58, vColor.g + e * 0.7 + (dot(cC, vec3(0.33)) - 0.35) * 0.5);
          gW = vec3(wd, wc, 0.0);
          diffuseColor.rgb = mix(mix(cG, cD, wd), cC, wc) * vColor.b;
          vec2 luv = vW.xz / (uHalf * 2.0) + 0.5;
          if (all(greaterThan(luv, vec2(0.0))) && all(lessThan(luv, vec2(1.0)))) gLive = texture2D(tLive, luv);
          float rag = texture2D(uNoise, vW.xz * 1.9).r * 0.45 + gn2.r * 0.55;
          float sc = smoothstep(0.10 + rag * 0.72, 0.34 + rag * 0.72, gLive.r * 1.08);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.50, 0.42), smoothstep(0.0, 0.30, gLive.r)); // singed edge
          vec3 ash = mix(vec3(0.010, 0.008, 0.008), vec3(0.17, 0.16, 0.16), smoothstep(0.60, 0.86, texture2D(uNoise, vW.xz * 0.83).b) * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, ash, sc * 0.97);
          wdWet = smoothstep(0.05 + rag * 0.62, 0.22 + rag * 0.62, gLive.g);
          wdPool = mix(0.10, 1.0, smoothstep(0.50, 0.62, gn.b * 0.45 + gn2.r * 0.55)); // puddles with damp ground between
          diffuseColor.rgb *= mix(1.0, 0.42, wdWet);
          float crawlG = texture2D(uNoise, vW.xz * 0.9 + vec2(uTime * 0.02, -uTime * 0.03)).a;
          wdHeat = gLive.b * (0.25 + smoothstep(0.6, 0.95, crawlG)) * (1.0 - wdWet);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 nG = texture2D(normalMap, vNormalMapUv).xyz, nD = texture2D(tDirtN, vNormalMapUv).xyz, nC = texture2D(tCobN, vNormalMapUv).xyz;
          vec3 mapN = mix(mix(nG, nD, gW.x), nC, gW.y) * 2.0 - 1.0;
          mapN.xy *= mix(1.0, 0.12, wdWet * wdPool);
          normal = normalize(tbn * mapN);`)
        .replace('roughnessFactor = mix(roughnessFactor, 0.16, wdWet);', 'roughnessFactor = mix(roughnessFactor, mix(0.42, 0.08, wdPool), wdWet);');
      // The stock color step would tint by the weights, so drop it; patchState's own block only acts on vState, which stays zero.
      s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '');
    }, '-ground');
    this.mesh = template ? template.clone(true) : new THREE.Mesh(this.flat());
    this.mesh.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = mat; m.receiveShadow = true; m.castShadow = false; } });
  }

  private flat() {
    const g = new THREE.PlaneGeometry(140, 140, 70, 70).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); uv.setXY(i, x / 2, z / 2); c[i * 3] = r < 16 || Math.abs(x) < 3 ? 1 : 0; c[i * 3 + 1] = r < 9 ? 1 : 0; c[i * 3 + 2] = 1; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  }

  /** Stain the ground. ch: 0 scorch, 1 wet, 2 embers. amount 0..1. */
  stamp(x: number, z: number, r: number, ch: 0 | 1 | 2, amount: number, rays = false) {
    const ph = Math.random() * 6.28;
    const k = RES / (this.half * 2), cx = (x + this.half) * k, cz = (z + this.half) * k, R = r * k;
    for (let j = Math.max(0, Math.floor(cz - R)); j <= Math.min(RES - 1, Math.ceil(cz + R)); j++)
      for (let i = Math.max(0, Math.floor(cx - R)); i <= Math.min(RES - 1, Math.ceil(cx + R)); i++) {
        const dx = i + 0.5 - cx, dz = j + 0.5 - cz;
        let d = Math.hypot(dx, dz) / R;
        if (ch === 0 && rays) { const th = Math.atan2(dz, dx); d /= 0.60 + 0.40 * Math.abs(Math.sin(th * 3.5 + ph) * Math.sin(th * 2.3 + ph * 2.7)) ** 0.6; } // blown outward in streaks
        if (d >= 1) continue;
        const o = (j * RES + i) * 4, a = amount * (1 - d * d) * 255;
        this.data[o + ch] = Math.min(255, Math.max(this.data[o + ch], this.data[o + ch] * 0.6 + a));
        if (ch === 1) this.data[o + 2] *= 0.2;
      }
    this.changed = this.live = true;
  }

  clear() { this.data.fill(0); this.changed = true; }

  update(dt: number) {
    this.acc += dt;
    if (this.acc > 0.25 && this.live) {
      const wet = Math.max(1, Math.round(this.acc * 9)), hot = Math.max(1, Math.round(this.acc * 46));
      let any = false;
      for (let i = 0; i < this.data.length; i += 4) {
        const w = this.data[i + 1], h = this.data[i + 2];
        if (w) { this.data[i + 1] = w > wet ? w - wet : 0; any = true; }
        if (h) { this.data[i + 2] = h > hot ? h - hot : 0; any = true; }
      }
      this.live = any;
      this.changed = true;
    }
    if (this.acc > 0.25) this.acc = 0;
    if (this.changed) { this.tex.needsUpdate = true; this.changed = false; }
  }
}
void shared;
