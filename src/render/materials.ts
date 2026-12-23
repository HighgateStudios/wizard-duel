// Every surface material in the game. Models only carry material names; this file gives them their look.
//
// All of them share one extra input, the "state" vector:
//   x char  0..1  burned black
//   y heat  0..1  glowing embers
//   z wet   0..1  dark and shiny
//   w flash 0..1  white hit flash
// Plain meshes use a uniform. Loose pieces store it per instance, in the batching color texture. Standing structures
// are drawn whole: their instance color holds (first element index + 1) in w, and each vertex looks its own element up.
import * as THREE from 'three';

export const shared = {
  uTime: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
  /** State of every structure element, one texel each. Alpha is 1 while the element stands. */
  uElems: { value: null as THREE.DataTexture | null },
};

export const SUN_DIR = new THREE.Vector3(-0.52, 0.62, 0.58).normalize();
export const FOG = { color: new THREE.Color('#b9cbd6'), sun: new THREE.Color('#ffd9a0'), density: 0.0085, falloff: 0.035 };

const v3 = (c: THREE.Color | THREE.Vector3) => {
  const [a, b, d] = c.toArray();
  return `vec3(${[a, b, d].map((n) => n.toFixed(5)).join(',')})`;
};

// Fog with height falloff that warms toward the sun. Replaces the stock chunks, so every material gets it.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying vec3 vFogRay;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
export const FOG_FN = `
vec3 wdFog(vec3 col, vec3 ray, vec3 cam) {
  float d = length(ray);
  vec3 dir = ray / max(d, 1e-4);
  float k = ${FOG.falloff.toFixed(4)};
  float h = dir.y * d * k;
  float hf = exp(-max(cam.y, 0.0) * k) * (abs(h) > 1e-3 ? (1.0 - exp(-h)) / h : 1.0);
  float f = 1.0 - exp(-max(d - 6.0, 0.0) * ${FOG.density.toFixed(5)} * hf);
  float s = pow(max(dot(dir, ${v3(SUN_DIR)}), 0.0), 5.0);
  return mix(col, mix(${v3(FOG.color)}, ${v3(FOG.sun)}, s * 0.75), clamp(f, 0.0, 1.0));
}`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  varying vec3 vFogRay;
  ${FOG_FN}
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  gl_FragColor.rgb = wdFog(gl_FragColor.rgb, vFogRay, cameraPosition);
#endif`;

/** Shared by the visible and the shadow shader: finds the state of this vertex, and whether its element is gone. */
const ELEM_PARS = `
#ifdef USE_BATCHING_COLOR
attribute float aElem;
uniform highp sampler2D uElems;
vec4 wdElem(vec4 own, out float id) {
  id = -1.0;
  if (own.w < 0.5) return vec4(own.xyz, 1.0);
  id = own.w - 1.0 + aElem;
  int i = int(id + 0.5), w = textureSize(uElems, 0).x;
  return texelFetch(uElems, ivec2(i % w, i / w), 0);
}
#endif
`;
const HIDE_GONE = `#include <project_vertex>
#ifdef USE_BATCHING_COLOR
  if (wdAlive < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // the whole triangle collapses to one point off screen
#endif`;

/** Shadow pass material for structures. */
export function structureDepth() {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => {
    s.uniforms.uElems = shared.uElems;
    s.vertexShader = s.vertexShader.replace('#include <batching_pars_vertex>', '#include <batching_pars_vertex>\n' + ELEM_PARS)
      .replace('#include <project_vertex>', `
#ifdef USE_BATCHING_COLOR
  float wdId; float wdAlive = wdElem(getBatchingColor(getIndirectIndex(gl_DrawID)), wdId).w;
#endif
` + HIDE_GONE);
  };
  m.customProgramCacheKey = () => 'wd-depth';
  return m;
}

const STATE_VERT_PARS = `
varying vec4 vState;
varying vec3 vLocal;
uniform vec4 uState;
${ELEM_PARS}
#include <color_pars_vertex>`;
const STATE_VERT = `
#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA ) || defined( USE_BATCHING_COLOR )
  vColor = vec4(1.0);
#endif
#if defined( USE_COLOR_ALPHA )
  vColor *= color;
#elif defined( USE_COLOR )
  vColor.rgb *= color;
#endif
#ifdef USE_BATCHING_COLOR
  float wdId;
  vState = wdElem(getBatchingColor(getIndirectIndex(gl_DrawID)), wdId);
  float wdAlive = vState.w;
  vState.w = 0.0;
  if (wdId < 0.0) wdId = getIndirectIndex(gl_DrawID);
  vLocal = position + fract(vec3(wdId) * vec3(0.7549, 0.5698, 0.3247)) * 5.0;
#else
  vState = uState;
  vLocal = position;
#endif`;
const STATE_FRAG_PARS = `
varying vec4 vState;
varying vec3 vLocal;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uGlow;
uniform float uShine;
float wdHeat = 0.0;
float wdWet = 0.0;
float wdPool = 1.0; // how much water stands here
#include <color_pars_fragment>`;
const STATE_FRAG = `
#include <color_fragment>
if (vState.x + vState.y + vState.z > 0.004) {
  vec2 nuv = vec2(vLocal.x + vLocal.z * 0.83, vLocal.y + vLocal.z * 0.41) * 0.42;
  vec4 nz = texture2D(uNoise, nuv);
  float burnt = smoothstep(nz.r * 0.85, nz.r * 0.85 + 0.22, vState.x * 1.12);
  vec3 coal = vec3(0.030, 0.024, 0.024) * (0.5 + 1.7 * nz.b);
  diffuseColor.rgb = mix(diffuseColor.rgb, coal, burnt * 0.95);
  float rim = smoothstep(0.22, 0.0, abs(nz.r * 0.85 + 0.03 - vState.x * 1.12));
  diffuseColor.rgb *= 1.0 - 0.55 * rim * step(0.02, vState.x) * (1.0 - burnt);
  float crawl = texture2D(uNoise, nuv * 1.7 + vec2(uTime * 0.021, -uTime * 0.034)).a;
  float veins = smoothstep(0.80, 1.0, crawl) * (0.25 + 0.65 * burnt) + rim * 0.6;
  wdHeat = uGlow * vState.y * veins * (0.75 + 0.25 * sin(uTime * 7.0 + nz.g * 20.0));
  wdWet = smoothstep(nz.g * 0.5, nz.g * 0.5 + 0.3, vState.z);
  diffuseColor.rgb *= mix(1.0, 0.52, wdWet);
}`;

export function patchState(mat: THREE.MeshStandardMaterial, extra?: (s: THREE.WebGLProgramParametersWithUniforms) => void, key = '', glow = 1) {
  const uState = { value: new THREE.Vector4(0, 0, 0, 0) };
  mat.userData.uState = uState;
  mat.onBeforeCompile = (s) => {
    s.uniforms.uState = uState;
    s.uniforms.uGlow = { value: glow }; // how much burning surfaces light up: straw a lot, plaster barely
    s.uniforms.uShine = { value: key === '-ground' ? 0.62 : 0.26 };
    s.uniforms.uTime = shared.uTime;
    s.uniforms.uNoise = shared.uNoise;
    s.uniforms.uElems = shared.uElems;
    s.vertexShader = s.vertexShader.replace('#include <color_pars_vertex>', STATE_VERT_PARS).replace('#include <color_vertex>', STATE_VERT).replace('#include <project_vertex>', HIDE_GONE);
    s.fragmentShader = s.fragmentShader
      .replace('#include <color_pars_fragment>', STATE_FRAG_PARS)
      .replace('#include <color_fragment>', STATE_FRAG)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.16, wdWet);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, wdWet * 0.5)); // a film of water smooths the bumps')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += mix(vec3(1.5, 0.20, 0.02), vec3(2.3, 0.72, 0.08), wdHeat) * wdHeat * wdHeat;
  totalEmissiveRadiance += vec3(1.0, 0.9, 0.8) * vState.w;
  if (wdWet > 0.01) { // the sky mirrored in the water
    vec3 wv = normalize(vViewPosition), wr = (vec4(reflect(-wv, normal), 0.0) * viewMatrix).xyz;
    float fr = 0.05 + 0.95 * pow(1.0 - clamp(dot(wv, normal), 0.0, 1.0), 3.2);
    totalEmissiveRadiance += mix(vec3(0.66, 0.74, 0.78), vec3(0.16, 0.36, 0.72), smoothstep(0.0, 0.7, wr.y)) * smoothstep(-0.25, 0.15, wr.y) * fr * wdWet * uShine * wdPool;
  }`);
    extra?.(s);
  };
  mat.customProgramCacheKey = () => 'wd-state' + key;
  return mat;
}

const SURF: Record<string, { rough: number; metal?: number; bump?: number; glow?: number }> = {
  timber: { rough: 0.82 }, planks: { rough: 0.8 }, boards: { rough: 0.78 }, thatch: { rough: 0.95 }, plaster: { rough: 0.92, glow: 0.45 }, stone: { rough: 0.84, glow: 0.4 },
  cobble: { rough: 0.8, glow: 0.4 }, grass: { rough: 0.95 }, dirt: { rough: 0.95 }, shingle: { rough: 0.72, glow: 0.5 }, cloth: { rough: 0.95 },
  robe: { rough: 0.9, bump: 0.7 }, iron: { rough: 0.45, metal: 0.55 }, leaf: { rough: 0.85 }, paint: { rough: 0.6, bump: 0.5 },
};
export const SURFACE_NAMES = Object.keys(SURF);

export class Materials {
  tex = new Map<string, THREE.Texture>();
  private cache = new Map<string, THREE.MeshStandardMaterial>();

  async load(base = '/textures/') {
    const loader = new THREE.TextureLoader();
    const get = async (file: string, srgb: boolean, repeat = true) => {
      const t = await loader.loadAsync(base + file);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      return t;
    };
    await Promise.all([
      ...SURFACE_NAMES.flatMap((n) => [
        get(`${n}.webp`, true).then((t) => this.tex.set(n, t)),
        get(`${n}_n.webp`, false).then((t) => this.tex.set(n + '_n', t)),
      ]),
      get('noise.png', false).then((t) => { this.tex.set('noise', t); shared.uNoise.value = t; }),
      get('sprites.webp', false, false).then((t) => this.tex.set('sprites', t)),
    ]);
  }

  /** Shared material for a surface name. */
  get(name: string): THREE.MeshStandardMaterial {
    let m = this.cache.get(name);
    if (!m) this.cache.set(name, (m = this.create(name)));
    return m;
  }

  /** A fresh copy, for models that need their own state uniform (wizards). */
  create(name: string): THREE.MeshStandardMaterial {
    if (name === 'glow') {
      const g = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, name });
      return patchState(g, (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * vColor.rgb * 3.4;');
      }, '-glow');
    }
    const d = SURF[name];
    if (!d) throw new Error(`no material named "${name}"`);
    const b = d.bump ?? 1;
    return patchState(new THREE.MeshStandardMaterial({
      name, vertexColors: true, roughness: d.rough, metalness: d.metal ?? 0,
      map: this.tex.get(name)!, normalMap: this.tex.get(name + '_n')!, normalScale: new THREE.Vector2(b, b),
    }), undefined, '', d.glow ?? 1);
  }
}
