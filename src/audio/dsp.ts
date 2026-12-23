// Building blocks for synthesized sound: noise, sweeping filters, resonators, envelopes, bubbles, crackles.
// Everything works on mono arrays at SR samples per second. Runs in a worker, so no browser audio in here.
export const SR = 44100;
export type Buf = Float32Array<ArrayBuffer>;
export type Fn = (t: number) => number;
export type Num = number | Fn;
/** Frequency in Hz, ring time in seconds (to -60 dB), level. */
export type Mode = [f: number, t60: number, a: number];
const STEP = 16; // envelopes and sweeps are evaluated every STEP samples and interpolated
const TAU = Math.PI * 2;

export class Rnd {
  constructor(private s: number) { this.s = s | 0 || 1; for (let i = 0; i < 4; i++) this.next(); }
  int() { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (this.s = s); }
  next() { return (this.int() >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  /** Spread evenly in octaves, which is how pitch is heard. */
  oct(a: number, b: number) { return a * Math.pow(b / a, this.next()); }
}

export const zeros = (dur: number): Buf => new Float32Array(Math.max(1, Math.round(dur * SR)));
const at = (f: Num, t: number) => (typeof f === 'number' ? f : f(t));

// ---------------------------------------------------------------- sources
export function white(dur: number, r: Rnd): Buf {
  const o = zeros(dur);
  let s = r.int();
  for (let i = 0; i < o.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; o[i] = s * 4.656612873e-10; }
  return o;
}
/** Equal energy per octave: softer and more natural than white. */
export function pink(dur: number, r: Rnd): Buf {
  const o = white(dur, r);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < o.length; i++) {
    const w = o[i];
    a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913;
    o[i] = (a + b + c + w * 0.1848) * 0.25;
  }
  return o;
}
/** Deep rumbling noise. */
export function brown(dur: number, r: Rnd): Buf {
  const o = white(dur, r);
  let y = 0;
  for (let i = 0; i < o.length; i++) { y = y * 0.996 + o[i] * 0.06; o[i] = y; }
  return o;
}
export function sine(dur: number, f: Num, phase = 0): Buf {
  const o = zeros(dur), n = o.length;
  let p = phase, w = (at(f, 0) * TAU) / SR;
  for (let i = 0; i < n; i += STEP) {
    const w1 = (at(f, (i + STEP) / SR) * TAU) / SR, d = (w1 - w) / STEP, e = Math.min(n, i + STEP);
    for (let j = i; j < e; j++) { o[j] = Math.sin(p); p += w; w += d; }
    w = w1;
  }
  return o;
}
/** Low thump whose pitch falls from a to b. The pitch trembles a little, so it sounds like a mass and not like a tone. */
export function thump(r: Rnd, a: number, b: number, drop: number, tau: number): Buf {
  const f = glide(a, b, drop), shake = wobble(r, 38, 0.34, tau * 6 + 0.1);
  return shape(sine(tau * 6, (t) => f(t) * (0.17 + shake(t))), perc(0.0025, tau));
}
/** Sawtooth without the harsh digital edge. */
export function saw(dur: number, f: Num): Buf {
  const o = zeros(dur), n = o.length;
  let p = 0.5, dt = at(f, 0) / SR;
  for (let i = 0; i < n; i += STEP) {
    const e = Math.min(n, i + STEP);
    for (let j = i; j < e; j++) {
      let v = 2 * p - 1;
      if (p < dt) { const k = p / dt; v -= k + k - k * k - 1; } else if (p > 1 - dt) { const k = (p - 1) / dt; v -= k * k + k + k + 1; }
      o[j] = v; p += dt; if (p >= 1) p -= 1;
    }
    dt = at(f, e / SR) / SR;
  }
  return o;
}
/** Plucked string (Karplus-Strong). */
export function pluck(dur: number, f: number, r: Rnd, bright = 0.5): Buf {
  const o = zeros(dur), len = SR / f - 0.5, n = Math.floor(len), fr = len - n, line = white((n + 2) / SR, r);
  filter(line, 'lp', 900 + 5000 * bright);
  const size = line.length;
  let y1 = 0, k = 0;
  const loss = Math.pow(0.001, 1 / (f * 1.9));
  for (let i = 0; i < o.length; i++) {
    const a = line[k], b = line[(k + 1) % size], v = a + (b - a) * (1 - fr);
    const y = loss * (0.62 * v + 0.38 * y1);
    y1 = v; o[i] = v; line[(k + n + 1) % size] = y; k = (k + 1) % size;
  }
  return o;
}

// ---------------------------------------------------------------- curves
/** Quick rise, exponential fall with time constant tau. */
export const perc = (attack: number, tau: number): Fn => (t) => { if (t < attack) { const s = t / attack; return s * s * (3 - 2 * s); } return Math.exp((attack - t) / tau); };
type Pt = [t: number, v: number];
const curve = (pts: Pt[], mix: (a: number, b: number, k: number) => number): Fn => (t) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [t0, a] = pts[i - 1], [t1, b] = pts[i]; return mix(a, b, (t - t0) / (t1 - t0)); }
  return pts[pts.length - 1][1];
};
/** Smooth envelope through points. */
export const line = (...pts: Pt[]) => curve(pts, (a, b, k) => a + (b - a) * k * k * (3 - 2 * k));
/** Frequency path through points, moving evenly in octaves. */
export const sweep = (...pts: Pt[]) => curve(pts, (a, b, k) => a * Math.pow(b / a, k));
/** Frequency falling (or rising) from a to b, most of it within about tau. */
export const glide = (a: number, b: number, tau: number): Fn => (t) => b + (a - b) * Math.exp(-t / tau);
/** Slow random movement between 1 - depth and 1. */
export function wobble(r: Rnd, rate: number, depth: number, dur = 12): Fn {
  const v = Array.from({ length: Math.ceil(dur * rate) + 3 }, () => 1 - depth * r.next());
  return (t) => { const p = Math.max(0, t * rate), i = Math.min(v.length - 2, Math.floor(p)), k = Math.min(1, p - i); return v[i] + (v[i + 1] - v[i]) * k * k * (3 - 2 * k); };
}
export const times = (...f: Fn[]): Fn => (t) => { let v = 1; for (const k of f) v *= k(t); return v; };

// ---------------------------------------------------------------- shaping
export function shape(x: Buf, f: Fn): Buf {
  let a = f(0);
  for (let i = 0; i < x.length; i += STEP) {
    const b = f((i + STEP) / SR), d = (b - a) / STEP, e = Math.min(x.length, i + STEP);
    for (let j = i; j < e; j++) { x[j] *= a; a += d; }
    a = b;
  }
  return x;
}
/** State variable filter, stable while its frequency moves. 'bp' has unity gain at its center. */
export function filter(x: Buf, mode: 'lp' | 'hp' | 'bp', f: Num, q = 0.707): Buf {
  const k = 1 / q, moving = typeof f !== 'number';
  let s1 = 0, s2 = 0, a1 = 0, a2 = 0, a3 = 0;
  for (let i = 0; i < x.length; i += STEP) {
    if (moving || i === 0) { const g = Math.tan((Math.PI * Math.min(SR * 0.45, Math.max(15, at(f, i / SR)))) / SR); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }
    const e = Math.min(x.length, i + STEP);
    for (let j = i; j < e; j++) {
      const v0 = x[j], v3 = v0 - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
      x[j] = mode === 'lp' ? v2 : mode === 'bp' ? k * v1 : v0 - k * v1 - v2;
    }
  }
  return x;
}
export function peak(x: Buf) { let p = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > p) p = a; } return p; }
/** Soft saturation. Thickens low sounds so small speakers can carry them. */
export function drive(x: Buf, k: number): Buf {
  const s = k / (peak(x) || 1), n = 1 / Math.tanh(k);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * s) * n;
  return x;
}
/** Add a layer so that its loudest sample lands at `level`. */
export function mix(out: Buf, layer: Buf, level: number, when = 0): Buf {
  const o = Math.round(when * SR), k = level / (peak(layer) || 1), n = Math.min(layer.length, out.length - o);
  for (let i = 0; i < n; i++) out[o + i] += layer[i] * k;
  return out;
}

// ---------------------------------------------------------------- physical bits
/** Struck object: a set of decaying resonances. */
export function strike(out: Buf, when: number, modes: Mode[], level = 1): Buf {
  const o = Math.round(when * SR);
  for (const [f, t60, a] of modes) {
    if (f > SR * 0.42) continue;
    const w = (TAU * f) / SR, r = Math.pow(0.001, 1 / (t60 * SR)), c = 2 * r * Math.cos(w), rr = r * r, n = Math.min(out.length - o, Math.round(t60 * SR * 1.15));
    let y1 = 0, y2 = -Math.sin(w) * a * level / r;
    for (let i = 0; i < n; i++) { const y = c * y1 - rr * y2; y2 = y1; y1 = y; out[o + i] += y; }
  }
  return out;
}
/** Resonances driven by a layer (noise burst, creak pulses): rougher and more natural than strike(). */
export function resonate(exc: Buf, modes: Mode[]): Buf {
  const out: Buf = new Float32Array(exc.length);
  for (const [f, t60, a] of modes) { if (f > SR * 0.42) continue; const y = filter(exc.slice(), 'bp', f, Math.max(0.5, (Math.PI * f * t60) / 6.9)); const g = a * Math.sqrt(Math.max(1, f * t60)); for (let i = 0; i < y.length; i++) out[i] += y[i] * g; }
  return out;
}
export interface Grains { from?: number; to: number; rate: number; f: [number, number]; tau: [number, number]; env?: Fn; tone?: number; pow?: number }
/** A shower of tiny snaps: fire crackle, splinters, gravel, straw. `rate` per second, thinned and scaled by `env`. */
export function grains(dur: number, r: Rnd, g: Grains): Buf {
  const out = zeros(dur), tone = g.tone ?? 0.6, pow = g.pow ?? 2.5;
  for (let t = g.from ?? 0; ; ) {
    t -= Math.log(1 - r.next()) / g.rate;
    if (t >= g.to) return out;
    const e = g.env ? g.env(t) : 1;
    if (r.next() > e) continue;
    const f = r.oct(g.f[0], g.f[1]), tau = r.oct(g.tau[0], g.tau[1]), w = (TAU * f) / SR, d = Math.exp(-1 / (tau * SR));
    let a = (0.12 + 0.88 * Math.pow(r.next(), pow)) * (0.4 + 0.6 * e), p = r.next() * TAU;
    const o = Math.round(t * SR), n = Math.min(out.length - o, Math.round(tau * 6 * SR));
    // The rough part is noise redrawn 2.4 times per cycle, so it keeps the grain's own pitch range
    const hop = Math.min(1, (2.4 * f) / SR);
    let n0 = r.range(-1, 1), n1 = r.range(-1, 1), q = r.next();
    for (let i = 0; i < n; i++) { out[o + i] += a * (tone * Math.sin(p) + (1 - tone) * 1.5 * (n0 + (n1 - n0) * q)); p += w; a *= d; if ((q += hop) >= 1) { q -= 1; n0 = n1; n1 = r.range(-1, 1); } }
  }
}
export interface Bubbles { from?: number; to: number; count: number; f: (t: number) => [number, number]; late?: number; rise?: number; env?: Fn }
/** Air bubbles ringing under water. Small ones ring high and short; pitch climbs as they reach the surface. */
export function bubbles(dur: number, r: Rnd, b: Bubbles): Buf {
  const out = zeros(dur), t0 = b.from ?? 0;
  for (let k = 0; k < b.count; k++) {
    const t = t0 + (b.to - t0) * Math.pow(r.next(), b.late ?? 1.7), [lo, hi] = b.f(t), f = r.oct(lo, hi), R = 3 / f;
    const damp = 0.13 / R + 0.0072 * Math.pow(R, -1.5), rise = r.next() * (b.rise ?? 0.2) * damp, o = Math.round(t * SR), n = Math.min(out.length - o, Math.round((5 / damp) * SR));
    const amp = (0.15 + 0.85 * Math.pow(r.next(), 2)) * Math.pow(500 / f, 0.35) * (b.env ? b.env(t) : 1 - 0.75 * ((t - t0) / (b.to - t0)));
    let p = 0;
    for (let i = 0; i < n; i++) { const s = i / SR; out[o + i] += amp * Math.min(1, s * 420) * Math.exp(-damp * s) * Math.sin(p); p += (TAU * f * (1 + rise * s)) / SR; }
  }
  return out;
}

// ---------------------------------------------------------------- finishing
const fadeEnds = (x: Buf, a: number, b: number) => {
  const n = Math.min(x.length, Math.round(a * SR)), m = Math.min(x.length, Math.round(b * SR));
  for (let i = 0; i < n; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
  for (let i = 0; i < m; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / m);
};
const level = (x: Buf, to: number) => { const k = to / (peak(x) || 1); for (let i = 0; i < x.length; i++) x[i] *= k; return x; };
/** One-shot: remove DC, cut the silent end, fade both ends, set the peak. */
export function finish(x: Buf, fadeOut = 0.03): Buf {
  filter(x, 'hp', 26);
  const floor = peak(x) * 0.0016;
  let n = x.length;
  while (n > 64 && Math.abs(x[n - 1]) < floor) n--;
  x = x.slice(0, n);
  fadeEnds(x, 0.0005, Math.min(fadeOut, n / SR / 4));
  return level(x, 0.9);
}
/** Loop: blend the last `blend` seconds into the first, so it repeats without a seam. */
export function loop(x: Buf, blend = 0.4): Buf {
  filter(x, 'hp', 26);
  const m = Math.round(blend * SR), n = x.length - m, o = x.slice(0, n);
  for (let i = 0; i < m; i++) { const k = (i / m) * Math.PI * 0.5; o[i] = x[i] * Math.sin(k) + x[n + i] * Math.cos(k); }
  return level(o, 0.9);
}
/** Half the sample rate, for dull sounds that would waste memory. */
export function halve(x: Buf, looped: boolean): Buf {
  const lead = looped ? 2048 : 0, y: Buf = new Float32Array(x.length + lead); // a loop's filter must start as if it had been running
  y.set(x.subarray(x.length - lead)); y.set(x, lead);
  filter(filter(y, 'lp', 8800), 'lp', 8800);
  const o: Buf = new Float32Array(x.length >> 1);
  for (let i = 0; i < o.length; i++) o[i] = y[lead + i * 2];
  return o;
}
/** Loudest 200 ms in dB, weighted for the ear on ordinary speakers (deep bass counts little, presence counts more). */
export function loudness(x: Buf, sr = SR): number {
  const k = sr / SR, hi = filter(x.slice(), 'hp', 1500 / k), y = x.slice();
  for (let i = 0; i < y.length; i++) y[i] += hi[i] * 0.58;
  filter(y, 'hp', 90 / k);
  const w = Math.round(0.2 * sr), hop = w >> 2;
  let best = 0;
  for (let i = 0; i === 0 || i + w - hop < y.length; i += hop) { let s = 0; for (let j = i, e = Math.min(y.length, i + w); j < e; j++) s += y[j] * y[j]; best = Math.max(best, s / w); }
  return 10 * Math.log10(best + 1e-12);
}
