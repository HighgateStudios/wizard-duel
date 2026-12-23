// Frame pipeline: HDR scene (MSAA) -> bloom -> tone map and grade -> screen.
// Pixel mode renders the same scene at about 240 lines, dithers to a small palette, and scales up with nearest filtering.
import * as THREE from 'three';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const LEVELS = 5;

export class Pipeline {
  pixel = false;
  scale = 1; // dynamic resolution, 0.5..1
  hurt = 0;
  tint = new THREE.Color(0, 0, 0); // additive screen tint (spell feedback)
  private main!: THREE.WebGLRenderTarget;
  private low!: THREE.WebGLRenderTarget;
  private down: THREE.WebGLRenderTarget[] = [];
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private qs = new THREE.Scene();
  private qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mDown = this.mat(`uniform sampler2D tex; uniform vec2 px; uniform float first; varying vec2 vUv;
    vec3 s(vec2 o){ vec3 c = min(texture2D(tex, vUv + o * px).rgb, vec3(24.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.15, 2.6, l); } return c; }
    void main(){ gl_FragColor = vec4((s(vec2(0.0)) * 4.0 + s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0))) / 8.0, 1.0); }`,
    { tex: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  private mUp = this.mat(`uniform sampler2D tex; uniform vec2 px; uniform float k; varying vec2 vUv;
    void main(){ vec3 c = vec3(0.0);
      c += texture2D(tex, vUv + vec2(-2.0, 0.0) * px).rgb + texture2D(tex, vUv + vec2(2.0, 0.0) * px).rgb + texture2D(tex, vUv + vec2(0.0, 2.0) * px).rgb + texture2D(tex, vUv + vec2(0.0, -2.0) * px).rgb;
      c += 2.0 * (texture2D(tex, vUv + vec2(-1.0, 1.0) * px).rgb + texture2D(tex, vUv + vec2(1.0, 1.0) * px).rgb + texture2D(tex, vUv + vec2(1.0, -1.0) * px).rgb + texture2D(tex, vUv + vec2(-1.0, -1.0) * px).rgb);
      gl_FragColor = vec4(c / 12.0 * k, 1.0); }`,
    { tex: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, true);
  private mOut = this.mat(`uniform sampler2D tex, bloom; uniform vec2 res; uniform float pixel, hurt, time; uniform vec3 tint; varying vec2 vUv;
    // Straight below 0.7, then each channel rolls off by itself: overlapping fire climbs orange -> yellow -> white.
    vec3 tone(vec3 c){ const float s = 0.70; vec3 hi = s + (1.0 - s) * (1.0 - exp(-(c - s) / (1.0 - s) * 0.62)); return mix(c, hi, step(s, c)); }
    float bayer(vec2 p){ ivec2 q = ivec2(p) & 3; int v = q.x ^ q.y; return float(((v & 1) << 3) | ((q.y & 1) << 2) | ((v & 2)) | ((q.y & 2) >> 1)) / 16.0; }
    void main(){
      vec3 c = texture2D(tex, vUv).rgb + texture2D(bloom, vUv).rgb * 0.34 + tint;
      vec2 q = vUv - 0.5; float v = dot(q, q);
      c *= 1.06 - v * 0.62;
      c = tone(c * 1.24);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.05);                                  // saturation
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.12);                  // contrast
      c += (1.0 - smoothstep(0.0, 0.35, l)) * vec3(-0.004, 0.0, 0.012); // cool shadows
      c = mix(c, vec3(0.62, 0.03, 0.02), clamp(hurt, 0.0, 1.0) * smoothstep(0.08, 0.42, v) * 0.75);
      c = clamp(c, 0.0, 1.0);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      if (pixel > 0.5) { vec3 n = vec3(15.0, 17.0, 13.0); c = floor(c * n + bayer(gl_FragCoord.xy) * 0.92 + 0.04) / n; }
      gl_FragColor = vec4(c, 1.0);
    }`, { tex: { value: null }, bloom: { value: null }, res: { value: new THREE.Vector2() }, pixel: { value: 0 }, hurt: { value: 0 }, time: { value: 0 }, tint: { value: this.tint } });
  private mBlit = this.mat(`uniform sampler2D tex; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tex, vUv); }`, { tex: { value: null } });
  private w = 0; private h = 0; private key = '';

  constructor(public renderer: THREE.WebGLRenderer, private samples = 4) {
    this.quad.frustumCulled = false;
    this.qs.add(this.quad);
    renderer.autoClear = false;
    renderer.toneMapping = THREE.NoToneMapping;
  }

  private mat(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, add = false) {
    return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, glslVersion: null,
      blending: add ? THREE.AdditiveBlending : THREE.NoBlending, transparent: add });
  }

  setSize(w: number, h: number) { this.w = w; this.h = h; }

  /** Size the scene is really rendered at. */
  get internal(): [number, number] {
    if (this.pixel) { const k = Math.max(2, Math.round(this.h / 240)); return [Math.ceil(this.w / k), Math.ceil(this.h / k)]; }
    return [Math.max(2, Math.round(this.w * this.scale)), Math.max(2, Math.round(this.h * this.scale))];
  }

  private alloc() {
    const [w, h] = this.internal, key = `${w}x${h}:${this.pixel}`;
    if (key === this.key) return;
    this.key = key;
    this.main?.dispose(); this.low?.dispose(); this.down.forEach((d) => d.dispose());
    const f = this.pixel ? THREE.NearestFilter : THREE.LinearFilter;
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.pixel ? 0 : this.samples, minFilter: f, magFilter: f });
    this.low = new THREE.WebGLRenderTarget(this.pixel ? w : 1, this.pixel ? h : 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.down = Array.from({ length: LEVELS }, (_, i) => new THREE.WebGLRenderTarget(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)),
      { type: THREE.HalfFloatType, depthBuffer: false }));
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.qs, this.qc);
  }

  render(draw: (r: THREE.WebGLRenderer) => void, time = 0) {
    this.alloc();
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.clear();
    draw(r);
    let src = this.main;
    for (let i = 0; i < LEVELS; i++) {
      this.mDown.uniforms.tex.value = src.texture;
      this.mDown.uniforms.px.value.set(1 / src.width, 1 / src.height);
      this.mDown.uniforms.first.value = i === 0 ? 1 : 0;
      this.pass(this.mDown, this.down[i]);
      src = this.down[i];
    }
    for (let i = LEVELS - 1; i > 0; i--) {
      this.mUp.uniforms.tex.value = this.down[i].texture;
      this.mUp.uniforms.px.value.set(0.5 / this.down[i].width, 0.5 / this.down[i].height);
      this.mUp.uniforms.k.value = 0.9;
      this.pass(this.mUp, this.down[i - 1]);
    }
    const u = this.mOut.uniforms;
    u.tex.value = this.main.texture; u.bloom.value = this.down[0].texture; u.pixel.value = this.pixel ? 1 : 0; u.hurt.value = this.hurt; u.time.value = time;
    this.pass(this.mOut, this.pixel ? this.low : null);
    if (this.pixel) { this.mBlit.uniforms.tex.value = this.low.texture; this.pass(this.mBlit, null); }
    r.setRenderTarget(null);
  }
}
