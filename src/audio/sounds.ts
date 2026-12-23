// Every sound in the game as code: how it is made and how loud it sits in the mix.
import {
  brown, bubbles, drive, filter, finish, glide, grains, halve, line, loop, loudness, mix, perc, pink, pluck, resonate, Rnd, saw, shape, sine, SR, strike, sweep, thump, times, white, wobble, zeros,
  type Buf, type Fn, type Mode,
} from './dsp';

export interface Sound {
  n: number;        // random variants
  lv: number;       // loudness in dB (loudest 200 ms, ear weighted) when played at gain 1
  ref: number;      // meters at which it still has full level: bigger = carries further
  gap: number;      // shortest time between two starts, seconds
  max: number;      // how many may play at once
  wet: number;      // share of the outdoor reverb
  vary: number;     // random pitch change, +/-
  loop: boolean;
  half: boolean;    // stored at half the sample rate
  make: (r: Rnd, k: number) => Buf;
}
const S = (n: number, lv: number, make: Sound['make'], o: Partial<Sound> = {}): Sound => ({ n, lv, make, ref: 6, gap: 0.04, max: 4, wet: 1, vary: 0.06, loop: false, half: false, ...o });
const L = (lv: number, make: Sound['make'], o: Partial<Sound> = {}): Sound => S(1, lv, make, { loop: true, vary: 0.04, ...o });

const jit = (r: Rnd, amount: number) => 1 + r.range(-amount, amount);
/** Partials of a struck thing: ratios on a base pitch, each a little off. */
const partials = (r: Rnd, base: number, t60: number, ratios: number[], tilt = 0.7): Mode[] =>
  ratios.map((k) => [base * k * jit(r, 0.05), (t60 / Math.pow(k, 0.55)) * r.range(0.75, 1.25), Math.pow(k, -tilt) * r.range(0.6, 1)]);
const WOOD = [1, 1.58, 2.24, 2.92, 3.9, 5.3], STONE = [1, 1.37, 1.9, 2.61, 3.4, 4.7, 6.2], METAL = [1, 1.51, 1.98, 2.44, 2.93, 3.87, 4.75, 5.42, 6.9, 8.3];

// ---------------------------------------------------------------- pieces shared by several sounds
/** Sharp snap of breaking wood. */
function crack(o: Buf, r: Rnd, when: number, base: number, level: number) {
  mix(o, resonate(shape(white(0.12, r), perc(0.0006, 0.004)), partials(r, base, 0.075, WOOD, 0.35)), level, when);
  mix(o, filter(shape(white(0.02, r), perc(0.0004, 0.0014)), 'hp', 1700), level * 0.65, when);
}
/** Blunt knock of something solid hitting the ground. */
function knock(o: Buf, r: Rnd, when: number, base: number, t60: number, ratios: number[], level: number) {
  mix(o, resonate(shape(white(t60 * 1.4 + 0.03, r), perc(0.001, 0.005)), partials(r, base, t60, ratios, 0.9)), level, when);
}
const boom = (o: Buf, r: Rnd, from: number, to: number, drop: number, tau: number, level: number, when = 0, k = 1.6) => mix(o, drive(thump(r, from, to, drop, tau), k), level, when);
const fireCrackle = (dur: number, r: Rnd, rate: number, env?: Fn, from = 0, to = dur) => grains(dur, r, { from, to, rate, env, f: [900, 6500], tau: [0.0003, 0.0022], tone: 0.45, pow: 4 });
/** Turbulent roar of burning gas. */
function roar(dur: number, r: Rnd, cut: number, flutter: number, depth: number) {
  const o = zeros(dur);
  mix(o, shape(filter(filter(pink(dur, r), 'lp', cut), 'hp', 70), wobble(r, flutter, depth, dur)), 1);
  mix(o, shape(filter(brown(dur, r), 'lp', cut * 0.28), wobble(r, flutter * 0.6, depth, dur)), 0.8);
  return o;
}
const wetPops = (dur: number, r: Rnd, count: number, lo: number, hi: number, from: number, to: number, late = 1.7) => bubbles(dur, r, { from, to, count, late, f: () => [lo, hi] });

// ---------------------------------------------------------------- water
function boltCast(r: Rnd) {
  const o = zeros(0.36), p = jit(r, 0.08);
  mix(o, shape(filter(white(0.32, r), 'bp', sweep([0, 700 * p], [0.05, 2300 * p], [0.28, 750 * p]), 1.2), perc(0.014, 0.06)), 0.8);
  mix(o, filter(shape(white(0.12, r), perc(0.004, 0.022)), 'hp', 3200), 0.2);
  // the blip: a big droplet, pitch climbing as it lets go
  const f = 370 * p, up: Fn = (t) => f * (1 + 1.35 * (1 - Math.exp(-t / 0.045)));
  mix(o, shape(sine(0.2, up), perc(0.005, 0.034)), 0.62);
  mix(o, shape(sine(0.2, (t) => up(t) * 2.02), perc(0.004, 0.017)), 0.14);
  mix(o, thump(r, 210, 85, 0.03, 0.03), 0.55);
  mix(o, wetPops(0.36, r, 9, 650, 2300, 0.05, 0.26), 0.3);
  return finish(o);
}
function splat(r: Rnd, size: number) {
  const o = zeros(0.6);
  mix(o, shape(filter(white(0.4, r), 'lp', sweep([0, 7500], [0.03, 3000], [0.16, 700]), 0.8), perc(0.0015, 0.036 * size)), 0.95);
  mix(o, thump(r, 190, 62, 0.028, 0.042), 0.75);
  mix(o, shape(filter(filter(white(0.5, r), 'hp', 2300), 'lp', 8500), times(perc(0.02, 0.085), wobble(r, 60, 0.8, 0.6))), 0.24);
  mix(o, wetPops(0.6, r, 60, 480, 3000, 0.012, 0.4), 0.42);
  return finish(drive(o, 1.3));
}
function splash(r: Rnd) {
  const o = zeros(0.65);
  mix(o, shape(filter(pink(0.6, r), 'bp', sweep([0, 1200], [0.08, 2400], [0.5, 900]), 0.7), times(perc(0.03, 0.1), wobble(r, 35, 0.6, 0.7))), 0.7);
  mix(o, wetPops(0.65, r, 60, 420, 2800, 0.01, 0.5, 1.4), 0.6);
  return finish(o);
}
function waveCast(r: Rnd) {
  const o = zeros(1.15), env = line([0, 0], [0.1, 1], [0.4, 0.55], [1.1, 0]);
  mix(o, shape(filter(pink(1.15, r), 'lp', sweep([0, 260], [0.17, 2600], [0.5, 1000], [1.1, 300]), 0.9), times(env, wobble(r, 16, 0.35, 1.2))), 0.9);
  mix(o, shape(filter(brown(1.1, r), 'lp', 170), env), 0.55);
  boom(o, r, 100, 46, 0.09, 0.15, 0.55, 0.02);
  mix(o, shape(filter(white(0.8, r), 'hp', 2800), times(line([0, 0], [0.18, 1], [0.7, 0]), wobble(r, 45, 0.7, 1))), 0.2);
  mix(o, wetPops(1.15, r, 90, 280, 2000, 0.04, 0.95, 1.3), 0.4);
  return finish(drive(o, 1.4));
}
function waveBody(r: Rnd) {
  const d = 3.4, o = zeros(d), roll = wobble(r, 5, 0.55, d);
  mix(o, shape(filter(pink(d, r), 'lp', (t) => 700 + 900 * roll(t)), roll), 0.8);
  mix(o, shape(filter(brown(d, r), 'lp', 170), wobble(r, 4, 0.5, d)), 0.6);
  mix(o, shape(filter(filter(white(d, r), 'hp', 2600), 'lp', 7500), times(wobble(r, 9, 0.7, d), wobble(r, 60, 0.6, d))), 0.16);
  mix(o, bubbles(d, r, { to: d, count: 230, late: 1, env: () => 1, f: () => [220, 1700] }), 0.42);
  return loop(o, 0.5);
}
function waveCrash(r: Rnd) {
  const o = zeros(1.8);
  mix(o, shape(filter(white(1.5, r), 'lp', sweep([0, 8500], [0.12, 3800], [0.6, 1200], [1.4, 420]), 0.7), perc(0.006, 0.23)), 0.9);
  boom(o, r, 120, 44, 0.06, 0.12, 0.8);
  mix(o, shape(filter(brown(1.2, r), 'lp', 240), perc(0.01, 0.25)), 0.5);
  mix(o, shape(filter(filter(white(1.7, r), 'hp', 2200), 'lp', 8000), times(line([0, 0], [0.16, 1], [0.6, 0.4], [1.65, 0]), wobble(r, 70, 0.8, 1.8))), 0.22);
  mix(o, wetPops(1.8, r, 170, 300, 2800, 0.05, 1.4, 1.5), 0.4);
  return finish(drive(o, 1.6), 0.1);
}

// ---------------------------------------------------------------- fire
function fireCast(r: Rnd) {
  const o = zeros(0.8), p = jit(r, 0.07);
  mix(o, shape(filter(pink(0.7, r), 'lp', sweep([0, 240 * p], [0.05, 2400 * p], [0.22, 700 * p], [0.65, 200]), 1), perc(0.02, 0.1)), 0.95);
  boom(o, r, 135 * p, 48, 0.05, 0.075, 0.8, 0.004, 1.8);
  mix(o, shape(roar(0.7, r, 850, 26, 0.7), perc(0.06, 0.15)), 0.42);
  mix(o, fireCrackle(0.8, r, 190, line([0, 0.5], [0.06, 1], [0.6, 0])), 0.5);
  return finish(drive(o, 1.5));
}
function fireFly(r: Rnd) {
  const d = 2.4, o = zeros(d);
  mix(o, roar(d, r, 900, 15, 0.6), 0.9);
  mix(o, fireCrackle(d, r, 34), 0.32);
  mix(o, shape(filter(white(d, r), 'bp', 3200, 0.6), wobble(r, 20, 0.8, d)), 0.12);
  return loop(o, 0.4);
}
function explosion(r: Rnd) {
  const o = zeros(2), p = jit(r, 0.1);
  mix(o, shape(filter(white(0.05, r), 'lp', 5200), perc(0.0006, 0.006)), 0.6);
  boom(o, r, 150 * p, 36, 0.07, 0.17, 0.85, 0, 2.6);
  mix(o, drive(shape(filter(white(1.5, r), 'lp', sweep([0, 5200], [0.07, 1900], [0.35, 560], [1.3, 140]), 0.9), perc(0.004, 0.2)), 2.2), 0.95);
  mix(o, shape(filter(brown(1.8, r), 'lp', 130), line([0, 0], [0.08, 1], [0.6, 0.4], [1.7, 0])), 0.5);
  // debris hiss and burning bits
  mix(o, shape(filter(filter(white(1.7, r), 'hp', 1900), 'lp', 6500), times(line([0, 0], [0.12, 1], [0.5, 0.35], [1.6, 0]), wobble(r, 80, 0.85, 2))), 0.2);
  mix(o, fireCrackle(2, r, 170, line([0, 0], [0.12, 1], [0.6, 0.35], [1.8, 0])), 0.3);
  mix(o, grains(2, r, { from: 0.15, to: 1.5, rate: 45, env: line([0.15, 1], [1.5, 0]), f: [260, 1300], tau: [0.004, 0.014], tone: 0.7 }), 0.2);
  return finish(drive(o, 1.5), 0.15);
}
function flameStart(r: Rnd) {
  const o = zeros(0.65);
  mix(o, shape(filter(pink(0.6, r), 'lp', sweep([0, 260], [0.07, 2400], [0.5, 900]), 0.9), line([0, 0], [0.05, 1], [0.2, 0.6], [0.6, 0])), 0.95);
  boom(o, r, 120, 55, 0.04, 0.055, 0.65, 0.005);
  mix(o, fireCrackle(0.65, r, 90, line([0, 1], [0.6, 0])), 0.35);
  return finish(drive(o, 1.5), 0.08);
}
function flameLoop(r: Rnd) {
  const d = 3.6, o = zeros(d);
  mix(o, roar(d, r, 1500, 19, 0.5), 0.9);
  mix(o, shape(filter(pink(d, r), 'bp', (t) => 520 + 160 * Math.sin(t * 5.1) + 90 * Math.sin(t * 12.7), 1.1), wobble(r, 24, 0.5, d)), 0.45);
  mix(o, shape(filter(white(d, r), 'hp', 3000), wobble(r, 30, 0.7, d)), 0.14);
  mix(o, fireCrackle(d, r, 42), 0.3);
  return loop(drive(o, 1.5), 0.5);
}
function flameStop(r: Rnd) {
  const o = zeros(0.55);
  mix(o, shape(filter(pink(0.5, r), 'lp', sweep([0, 1700], [0.45, 200]), 0.8), times(line([0, 0], [0.02, 1], [0.12, 0.6], [0.48, 0]), wobble(r, 28, 0.6, 0.6))), 0.9);
  mix(o, fireCrackle(0.55, r, 60, line([0, 1], [0.5, 0])), 0.3);
  return finish(o, 0.08);
}
function ignite(r: Rnd) {
  const o = zeros(0.75), p = jit(r, 0.12);
  mix(o, shape(filter(pink(0.6, r), 'lp', sweep([0, 160], [0.09, 1000 * p], [0.5, 210]), 0.9), line([0, 0], [0.08, 1], [0.2, 0.5], [0.58, 0])), 0.95);
  mix(o, shape(sine(0.35, glide(88 * p, 52, 0.08)), line([0, 0], [0.06, 1], [0.3, 0])), 0.4);
  mix(o, fireCrackle(0.75, r, 55, line([0, 0], [0.1, 1], [0.7, 0.2])), 0.35);
  return finish(o, 0.08);
}
function fireBed(r: Rnd) {
  const d = 7, o = zeros(d), busy = wobble(r, 1.6, 0.85, d);
  mix(o, roar(d, r, 520, 7, 0.55), 0.3);
  mix(o, shape(filter(filter(pink(d, r), 'hp', 1300), 'lp', 5200), wobble(r, 11, 0.7, d)), 0.1);
  mix(o, fireCrackle(d, r, 110, busy), 0.7);
  mix(o, grains(d, r, { to: d, rate: 6, env: busy, f: [650, 2600], tau: [0.002, 0.006], tone: 0.5, pow: 2 }), 0.85);
  return loop(o, 0.5);
}
function blaze(r: Rnd) {
  const d = 5.5, o = zeros(d);
  mix(o, shape(filter(brown(d, r), 'lp', 260), wobble(r, 5, 0.6, d)), 1);
  mix(o, shape(filter(pink(d, r), 'bp', (t) => 330 + 110 * Math.sin(t * 2.9), 0.8), wobble(r, 8, 0.7, d)), 0.6);
  return loop(drive(o, 1.4), 0.6);
}
function pop(r: Rnd) {
  const o = zeros(0.22), b = r.oct(700, 1700);
  mix(o, resonate(shape(white(0.09, r), perc(0.0005, 0.0022)), partials(r, b, 0.022, [1, 1.7, 2.6, 3.8], 0.3)), 0.9);
  mix(o, filter(shape(white(0.02, r), perc(0.0004, 0.0009)), 'hp', 1500), 0.5);
  mix(o, fireCrackle(0.22, r, 60, line([0, 1], [0.2, 0]), 0.012), 0.4);
  return finish(o);
}

// ---------------------------------------------------------------- steam
function steam(r: Rnd, dur: number) {
  const o = zeros(dur), tail = dur * 0.27, p = jit(r, 0.12);
  mix(o, shape(filter(filter(white(dur, r), 'hp', sweep([0, 2300 * p], [dur * 0.25, 3600 * p], [dur, 2500 * p])), 'lp', 11000), times(perc(0.016, tail), wobble(r, 55, 0.45, dur))), 0.9);
  mix(o, shape(filter(white(dur, r), 'bp', 5200 * p, 2.5), times(perc(0.03, tail * 0.8), wobble(r, 24, 0.7, dur))), 0.35);
  mix(o, grains(dur, r, { to: dur * 0.75, rate: 170, env: perc(0.01, tail), f: [1800, 7500], tau: [0.0004, 0.002], tone: 0.35 }), 0.5); // spitting droplets
  mix(o, shape(filter(pink(0.3, r), 'lp', 900), perc(0.008, 0.04)), 0.2);
  return finish(o, 0.1);
}
function fireOut(r: Rnd) {
  const o = zeros(0.75);
  mix(o, shape(filter(pink(0.6, r), 'bp', sweep([0, 2600], [0.12, 1100], [0.55, 330]), 0.9), perc(0.012, 0.09)), 0.8);
  mix(o, shape(filter(filter(white(0.7, r), 'hp', 2400), 'lp', 6500), times(perc(0.02, 0.13), wobble(r, 48, 0.85, 0.8))), 0.28);
  mix(o, fireCrackle(0.75, r, 90, line([0, 1], [0.5, 0])), 0.3);
  return finish(o, 0.08);
}

// ---------------------------------------------------------------- things breaking, by material
function breakWood(r: Rnd) {
  const o = zeros(0.85), b = r.range(230, 380);
  let t = 0.001;
  for (let i = 0, n = 3 + Math.floor(r.next() * 3); i < n; i++) { crack(o, r, t, b * r.range(0.8, 1.5), i ? r.range(0.35, 0.8) : 1); t += r.range(0.012, 0.055); }
  mix(o, thump(r, 150, 68, 0.03, 0.035), 0.6);
  mix(o, grains(0.85, r, { from: 0.004, to: 0.34, rate: 420, env: line([0, 1], [0.1, 0.6], [0.34, 0]), f: [1300, 5200], tau: [0.0004, 0.002], tone: 0.5 }), 0.5); // splinters
  for (let i = 0; i < 4; i++) knock(o, r, r.range(0.22, 0.6), r.range(520, 1100), 0.05, WOOD, r.range(0.07, 0.18)); // bits landing
  return finish(o);
}
function breakStraw(r: Rnd) {
  const o = zeros(0.75), sw = line([0, 0], [0.035, 1], [0.16, 0.45], [0.26, 0.75], [0.65, 0]);
  mix(o, grains(0.75, r, { to: 0.66, rate: 1500, env: sw, f: [1900, 7000], tau: [0.0004, 0.0016], tone: 0.4, pow: 2 }), 0.85);
  mix(o, shape(filter(white(0.7, r), 'bp', sweep([0, 3000], [0.1, 4400], [0.65, 2600]), 0.8), times(sw, wobble(r, 50, 0.7, 0.8))), 0.42);
  mix(o, shape(filter(pink(0.3, r), 'lp', 420), perc(0.01, 0.045)), 0.4);
  return finish(o, 0.06);
}
function breakPlaster(r: Rnd) {
  const o = zeros(0.95);
  mix(o, shape(filter(white(0.3, r), 'lp', sweep([0, 2600], [0.08, 600]), 0.8), perc(0.0015, 0.028)), 0.9);
  mix(o, thump(r, 135, 70, 0.03, 0.036), 0.5);
  mix(o, grains(0.95, r, { from: 0.01, to: 0.8, rate: 520, env: line([0, 1], [0.15, 0.55], [0.8, 0]), f: [480, 2300], tau: [0.0012, 0.0055], tone: 0.55 }), 0.75); // crumbs
  mix(o, shape(filter(filter(pink(0.9, r), 'hp', 500), 'lp', 2900), perc(0.05, 0.17)), 0.24); // dust
  return finish(o, 0.08);
}
function breakStone(r: Rnd) {
  const o = zeros(1.25), b = r.range(380, 560);
  mix(o, filter(shape(white(0.05, r), perc(0.0004, 0.0035)), 'hp', 700), 1);
  knock(o, r, 0.001, b, 0.06, STONE, 0.9);
  knock(o, r, r.range(0.018, 0.045), b * 1.3, 0.05, STONE, 0.6);
  mix(o, thump(r, 105, 46, 0.05, 0.065), 0.8);
  mix(o, shape(filter(brown(1.1, r), 'lp', 230), times(perc(0.02, 0.2), wobble(r, 22, 0.6, 1.2))), 0.5); // rumble
  mix(o, grains(1.25, r, { from: 0.03, to: 1.05, rate: 130, env: line([0, 1], [0.25, 0.5], [1.05, 0]), f: [800, 3800], tau: [0.0015, 0.006], tone: 0.75 }), 0.5); // gravel
  mix(o, shape(filter(pink(0.9, r), 'bp', 1500, 0.6), perc(0.03, 0.13)), 0.18);
  return finish(o, 0.08);
}
function breakCloth(r: Rnd) {
  const o = zeros(0.55), len = r.range(0.24, 0.34), ripEnv = line([0, 0.2], [0.04, 0.9], [len * 0.8, 1], [len, 0]), rip = zeros(0.55);
  // a rip is a fast run of snapping threads, speeding up
  for (let t = 0.002; t < len; t += jit(r, 0.35) / (170 + (260 * t) / len)) mix(rip, filter(shape(white(0.008, r), perc(0.0004, 0.0009)), 'bp', r.oct(1300, 4600), 0.9), ripEnv(t) * r.range(0.35, 1), t);
  mix(o, rip, 0.85);
  mix(o, shape(filter(white(0.5, r), 'bp', sweep([0, 1500], [len, 3000]), 0.9), times(ripEnv, wobble(r, 130, 0.9, 0.6))), 0.45);
  mix(o, shape(filter(pink(0.25, r), 'bp', 420, 0.8), perc(0.02, 0.045)), 0.4, len * 0.85); // loose end flaps
  return finish(o, 0.05);
}
function breakMetal(r: Rnd) {
  const o = zeros(1.5), b = r.range(290, 430);
  const ring = (when: number, a: number, base: number) => { const m = partials(r, base, 1.15, METAL, 0.45); strike(o, when, m, a * 0.16); strike(o, when, m.map(([f, t, g]) => [f * 1.0035, t * 0.9, g] as Mode), a * 0.12); };
  ring(0.001, 1, b); ring(r.range(0.09, 0.16), 0.4, b * r.range(1.1, 1.4));
  mix(o, filter(shape(white(0.03, r), perc(0.0004, 0.002)), 'hp', 1200), 0.6);
  mix(o, thump(r, 170, 95, 0.02, 0.03), 0.5);
  return finish(o, 0.1);
}
function breakLeaf(r: Rnd) {
  const o = zeros(0.85), sw = line([0, 0], [0.06, 1], [0.22, 0.4], [0.36, 0.65], [0.8, 0]);
  mix(o, shape(filter(white(0.85, r), 'bp', sweep([0, 1900], [0.12, 3300], [0.8, 1700]), 0.8), times(sw, wobble(r, 34, 0.85, 0.9))), 0.75);
  mix(o, grains(0.85, r, { to: 0.75, rate: 520, env: sw, f: [1500, 6200], tau: [0.0005, 0.0024], tone: 0.4, pow: 2 }), 0.6);
  for (let i = 0; i < 3; i++) crack(o, r, r.range(0.005, 0.14), r.range(700, 1200), r.range(0.15, 0.32)); // twigs
  return finish(o, 0.08);
}

// ---------------------------------------------------------------- pieces landing
function thudWood(r: Rnd) {
  const o = zeros(0.45), b = r.range(130, 200), again = r.range(0.07, 0.12);
  knock(o, r, 0.001, b, 0.13, WOOD, 0.9);
  mix(o, shape(filter(white(0.12, r), 'lp', 750), perc(0.0015, 0.016)), 0.6);
  mix(o, thump(r, 110, 62, 0.03, 0.03), 0.6);
  knock(o, r, again, b * 1.25, 0.09, WOOD, 0.32); knock(o, r, again * 1.7, b * 1.4, 0.07, WOOD, 0.14);
  return finish(o);
}
function thudStone(r: Rnd) {
  const o = zeros(0.5);
  mix(o, thump(r, 98, 44, 0.035, 0.036), 0.75);
  mix(o, shape(filter(white(0.2, r), 'lp', sweep([0, 3200], [0.08, 520])), perc(0.001, 0.024)), 0.9);
  knock(o, r, 0.001, r.range(430, 620), 0.035, STONE, 0.75);
  mix(o, grains(0.5, r, { from: 0.02, to: 0.4, rate: 90, env: line([0, 1], [0.4, 0]), f: [900, 3400], tau: [0.0012, 0.004], tone: 0.7 }), 0.25);
  return finish(o);
}
function thudPlaster(r: Rnd) {
  const o = zeros(0.45);
  mix(o, shape(filter(white(0.2, r), 'lp', sweep([0, 1500], [0.06, 380])), perc(0.002, 0.024)), 0.95);
  mix(o, thump(r, 115, 65, 0.03, 0.03), 0.5);
  mix(o, grains(0.45, r, { from: 0.006, to: 0.36, rate: 260, env: line([0, 1], [0.36, 0]), f: [450, 2000], tau: [0.001, 0.004], tone: 0.5 }), 0.5);
  return finish(o);
}
function thudMetal(r: Rnd) {
  const o = zeros(0.8), b = r.range(420, 640);
  strike(o, 0.001, partials(r, b, 0.42, METAL, 0.6), 0.2); strike(o, r.range(0.08, 0.13), partials(r, b * 1.12, 0.3, METAL, 0.5), 0.08);
  mix(o, shape(filter(white(0.1, r), 'lp', 1300), perc(0.001, 0.01)), 0.6);
  mix(o, thump(r, 150, 85, 0.02, 0.024), 0.5);
  return finish(o);
}
function thudSoft(r: Rnd) {
  const o = zeros(0.4);
  mix(o, shape(filter(pink(0.25, r), 'lp', 380), perc(0.006, 0.035)), 0.9);
  mix(o, grains(0.4, r, { to: 0.34, rate: 420, env: line([0, 0.3], [0.03, 1], [0.34, 0]), f: [1500, 6500], tau: [0.0003, 0.0014], tone: 0.4, pow: 2 }), 0.42);
  return finish(o, 0.05);
}

// ---------------------------------------------------------------- buildings coming down
function collapse(r: Rnd, big: boolean) {
  const d = big ? 3.6 : 1.5, o = zeros(d), env = big ? line([0, 0], [0.18, 0.8], [0.65, 1], [1.6, 0.5], [3.5, 0]) : line([0, 0], [0.06, 1], [0.4, 0.55], [1.45, 0]);
  mix(o, shape(filter(brown(d, r), 'lp', 190), times(env, wobble(r, 9, 0.5, d))), 0.85);
  mix(o, shape(filter(filter(pink(d, r), 'lp', 750), 'hp', 130), times(env, wobble(r, 17, 0.8, d))), 0.6); // tumbling
  for (let i = 0, n = big ? 4 : 2; i < n; i++) boom(o, r, r.range(85, 110), r.range(34, 42), 0.06, r.range(0.09, 0.16), r.range(0.5, 0.85), i ? r.range(0.12, d * 0.36) : 0.005);
  for (let i = 0, n = big ? 34 : 11; i < n; i++) { const t = Math.pow(r.next(), 1.4) * d * 0.72, a = r.range(0.15, 0.5) * (0.3 + 0.7 * env(t)); if (r.next() < 0.6) knock(o, r, t, r.range(150, 420), 0.09, WOOD, a); else knock(o, r, t, r.range(300, 620), 0.05, STONE, a); }
  for (let i = 0, n = big ? 9 : 4; i < n; i++) crack(o, r, r.next() * d * 0.4, r.range(230, 480), r.range(0.2, 0.45));
  mix(o, grains(d, r, { to: d * 0.92, rate: 240, env: (t) => env(t) * 0.9, f: [500, 3200], tau: [0.001, 0.005], tone: 0.55 }), 0.42);
  mix(o, shape(filter(filter(pink(d, r), 'hp', 700), 'lp', 3000), line([0, 0], [d * 0.3, 1], [d * 0.95, 0])), 0.14); // dust settling
  return finish(drive(o, 1.7), big ? 0.35 : 0.15);
}
function creak(r: Rnd) {
  const d = 0.8, exc = zeros(d), env = line([0, 0], [0.12, 0.8], [0.45, 1], [0.75, 0]), hz = sweep([0, r.range(26, 36)], [0.4, r.range(75, 105)], [0.8, r.range(34, 48)]);
  for (let t = 0.01; t < d - 0.05; t += jit(r, 0.14) / hz(t)) mix(exc, shape(white(0.006, r), perc(0.0005, 0.0011)), env(t) * r.range(0.6, 1), t);
  return finish(resonate(exc, partials(r, r.range(260, 360), 0.05, WOOD, 0.3)), 0.06);
}
function burnout(r: Rnd) {
  const o = zeros(1.1);
  mix(o, grains(1.1, r, { from: 0.002, to: 0.7, rate: 420, env: line([0, 0.5], [0.05, 1], [0.7, 0]), f: [600, 3000], tau: [0.0008, 0.0032], tone: 0.4 }), 0.85); // charcoal giving way
  mix(o, shape(filter(brown(0.9, r), 'lp', 260), times(perc(0.03, 0.15), wobble(r, 20, 0.5, 1))), 0.6);
  mix(o, shape(filter(pink(0.8, r), 'lp', sweep([0, 220], [0.12, 1000], [0.7, 220])), line([0, 0], [0.11, 1], [0.7, 0])), 0.5); // embers puff up
  for (let i = 0; i < 3; i++) crack(o, r, r.range(0.001, 0.12), r.range(200, 330), r.range(0.3, 0.5));
  mix(o, fireCrackle(1.1, r, 60, line([0, 1], [1.05, 0])), 0.3);
  return finish(o, 0.1);
}

// ---------------------------------------------------------------- wizards
function step(r: Rnd, wet: boolean) {
  const o = zeros(0.24), scuff = r.range(0.014, 0.026);
  mix(o, shape(filter(filter(white(0.12, r), 'lp', r.range(300, 420)), 'lp', 900), perc(0.003, 0.014)), 0.9);
  mix(o, thump(r, 118, 62, 0.012, 0.014), 0.5);
  mix(o, shape(filter(white(0.14, r), 'bp', r.range(1300, 2100), 0.7), perc(0.01, 0.02)), 0.24, scuff);
  mix(o, grains(0.2, r, { from: 0.004, to: 0.1, rate: 260, env: line([0, 1], [0.1, 0]), f: [1500, 4500], tau: [0.0004, 0.0014], tone: 0.4 }), 0.2); // grit under the sole
  if (wet) { mix(o, wetPops(0.24, r, 9, 500, 1900, 0.01, 0.15), 0.6); mix(o, shape(filter(white(0.15, r), 'bp', sweep([0, 900], [0.12, 2300]), 1.4), perc(0.02, 0.025)), 0.4); }
  return finish(o);
}
function land(r: Rnd) {
  const o = zeros(0.45), second = r.range(0.02, 0.04);
  mix(o, thump(r, 125, 48, 0.025, 0.042), 0.95);
  mix(o, shape(filter(white(0.2, r), 'lp', 520), perc(0.002, 0.03)), 0.8);
  mix(o, shape(filter(white(0.15, r), 'lp', 600), perc(0.002, 0.018)), 0.45, second);
  mix(o, shape(filter(white(0.2, r), 'bp', 1600, 0.6), perc(0.008, 0.032)), 0.22, second * 0.6);
  mix(o, shape(filter(pink(0.35, r), 'bp', 750, 0.8), times(perc(0.05, 0.06), wobble(r, 30, 0.6, 0.4))), 0.24, 0.02); // robe settling
  return finish(o);
}
function jump(r: Rnd) {
  const o = zeros(0.4), p = jit(r, 0.12);
  mix(o, shape(filter(pink(0.36, r), 'bp', sweep([0, 420 * p], [0.1, 1300 * p], [0.32, 520 * p]), 1), times(line([0, 0], [0.075, 1], [0.34, 0]), wobble(r, 32, 0.55, 0.4))), 0.9);
  mix(o, shape(filter(white(0.12, r), 'lp', 480), perc(0.002, 0.014)), 0.5);
  mix(o, shape(filter(white(0.12, r), 'bp', 2100, 0.7), perc(0.004, 0.016)), 0.16);
  return finish(o, 0.05);
}
function hurt(r: Rnd, burning: boolean) {
  const o = zeros(burning ? 0.55 : 0.45), d = 0.4, p = jit(r, 0.08), env = burning ? line([0, 0], [0.03, 1], [0.14, 0.6], [0.36, 0]) : line([0, 0], [0.022, 1], [0.1, 0.6], [0.3, 0]);
  // breath through an open mouth, with only a little voice in it
  const breath = pink(d, r);
  mix(breath, filter(saw(d, glide(168 * p, 98 * p, 0.12)), 'lp', 1400), peakOf(breath) * (burning ? 0.3 : 0.5));
  const mouth = resonate(breath, [[560 * p, 0.018, 1], [1080 * p, 0.014, 0.65], [2450 * p, 0.009, burning ? 0.55 : 0.32], [3500 * p, 0.006, burning ? 0.4 : 0.15]]);
  mix(o, shape(mouth, env), burning ? 0.7 : 0.62, burning ? 0.02 : 0.012);
  if (burning) {
    mix(o, shape(filter(white(0.5, r), 'hp', 2600), times(perc(0.012, 0.11), wobble(r, 50, 0.8, 0.6))), 0.38);
    mix(o, fireCrackle(0.55, r, 150, line([0, 1], [0.45, 0])), 0.5);
    mix(o, shape(filter(pink(0.4, r), 'lp', 700), perc(0.015, 0.06)), 0.4);
  } else {
    mix(o, thump(r, 165, 58, 0.025, 0.036), 0.95);
    mix(o, shape(filter(white(0.12, r), 'lp', 1300), perc(0.0012, 0.014)), 0.7);
  }
  return finish(o, 0.05);
}
const peakOf = (x: Buf) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; };
function hit(r: Rnd) {
  const o = zeros(0.13), p = jit(r, 0.03);
  mix(o, resonate(shape(white(0.1, r), perc(0.0006, 0.0018)), [[1240 * p, 0.07, 1], [2070 * p, 0.055, 0.9], [3350 * p, 0.035, 0.6]]), 0.9);
  mix(o, shape(sine(0.08, glide(560 * p, 380 * p, 0.012)), perc(0.0012, 0.008)), 0.3);
  mix(o, filter(shape(white(0.015, r), perc(0.0004, 0.0008)), 'hp', 2500), 0.3);
  return finish(o);
}
function kill(r: Rnd) {
  const o = zeros(0.9);
  for (const [t, k] of [[0.001, 1], [0.085, 1.335]]) { // two solid knocks, a fourth apart
    mix(o, resonate(shape(white(0.3, r), perc(0.0008, 0.0025)), [[294 * k, 0.2, 1], [588 * k, 0.13, 0.6], [890 * k, 0.09, 0.45], [1480 * k, 0.05, 0.35]]), t > 0.01 ? 0.9 : 0.65, t);
    mix(o, thump(r, 150, 78, 0.02, 0.03), 0.5, t);
  }
  mix(o, shape(resonate(white(0.8, r), [[1176, 0.12, 1], [1764, 0.1, 0.6]]), perc(0.03, 0.16)), 0.13, 0.09);
  return finish(o, 0.08);
}
function dieWater(r: Rnd) {
  const d = 1.9, o = zeros(d);
  mix(o, shape(filter(white(0.5, r), 'lp', sweep([0, 6500], [0.05, 2500], [0.3, 600])), perc(0.002, 0.05)), 0.85);
  boom(o, r, 170, 40, 0.16, 0.16, 0.7);
  // the body lets go of its shape and pours out, slower and deeper
  const gurgle: Fn = (t) => 0.62 + 0.38 * Math.sin(2 * Math.PI * (11 * t - 2.6 * t * t));
  mix(o, shape(filter(pink(d, r), 'lp', sweep([0, 2800], [0.45, 1200], [1.6, 260]), 1.1), times(line([0, 0], [0.09, 1], [0.7, 0.6], [1.75, 0]), gurgle)), 0.75);
  mix(o, bubbles(d, r, { from: 0.03, to: 1.6, count: 170, late: 1.15, rise: 0.3, env: line([0, 1], [1, 0.7], [1.6, 0.15]), f: (t) => [Math.max(170, 620 - 330 * t), Math.max(420, 2400 - 1300 * t)] }), 0.75);
  mix(o, shape(filter(white(1.2, r), 'hp', 2600), times(line([0, 0], [0.1, 1], [1.1, 0]), wobble(r, 60, 0.85, 1.3))), 0.15);
  return finish(drive(o, 1.3), 0.15);
}
function dieFire(r: Rnd) {
  const d = 2, o = zeros(d);
  mix(o, shape(filter(pink(1.4, r), 'lp', sweep([0, 300], [0.07, 2600], [0.4, 900], [1.3, 220]), 0.9), perc(0.03, 0.24)), 0.9);
  boom(o, r, 140, 40, 0.08, 0.13, 0.6, 0.005, 2.2);
  mix(o, shape(roar(1.6, r, 1200, 13, 0.8), line([0, 0], [0.15, 1], [0.6, 0.5], [1.5, 0])), 0.5);
  mix(o, shape(filter(white(1.3, r), 'bp', sweep([0, 1100], [1.2, 5200]), 1.5), times(line([0, 0], [0.45, 1], [1.25, 0]), wobble(r, 26, 0.75, 1.4))), 0.2, 0.1); // embers rushing up
  mix(o, fireCrackle(d, r, 230, line([0, 0.6], [0.15, 1], [0.7, 0.5], [1.85, 0])), 0.55);
  return finish(drive(o, 1.4), 0.15);
}
function respawn(r: Rnd) {
  const d = 1.6, o = zeros(d);
  // air blown over glass: noise through narrow resonances, no pure tones
  [587, 880, 1175, 1480, 1760, 2349, 2960].forEach((f, i) => mix(o, shape(resonate(white(d - i * 0.06, r), [[f, 0.32, 1], [f * 1.006, 0.28, 0.7]]), times(line([0, 0], [0.16 + i * 0.03, 1], [0.6, 0.5], [d - i * 0.06 - 0.05, 0]), wobble(r, 11, 0.6, d))), 0.4 / (1 + i * 0.22), i * 0.06));
  mix(o, shape(filter(pink(1, r), 'bp', sweep([0, 300], [0.4, 2600], [0.95, 1200]), 0.9), line([0, 0], [0.34, 1], [0.95, 0])), 0.42);
  mix(o, shape(sine(0.9, glide(74, 147, 0.2)), line([0, 0], [0.3, 1], [0.85, 0])), 0.3);
  return finish(o, 0.2);
}
function empty(r: Rnd) {
  const o = zeros(0.5);
  [0.001, 0.05, 0.088, 0.142, 0.21].forEach((t, i) => mix(o, shape(filter(white(0.09, r), 'bp', sweep([0, 1900 - i * 210], [0.05, 620]), 1.1), perc(0.003, 0.011)), 0.85 * Math.pow(0.72, i) * r.range(0.8, 1.1), t * jit(r, 0.1)));
  mix(o, thump(r, 150, 82, 0.03, 0.02), 0.28);
  mix(o, shape(filter(white(0.45, r), 'hp', 3000), times(perc(0.03, 0.08), wobble(r, 70, 0.9, 0.5))), 0.16);
  return finish(o, 0.05);
}

// ---------------------------------------------------------------- music
/** A plain hunting horn: two slightly detuned reeds, brighter when blown harder. */
function horn(dur: number, f: number, r: Rnd, bright: number): Buf {
  const pitch = (k: number): Fn => (t) => f * k * (1 - 0.024 * Math.exp(-t / 0.028)) * (1 + 0.0038 * Math.sin(33 * t) * Math.min(1, Math.max(0, (t - 0.28) / 0.35)));
  const env = line([0, 0], [0.05, 1], [Math.min(0.16, dur * 0.4), 0.82], [dur * 0.72, 0.74], [dur, 0]), o = zeros(dur);
  mix(o, saw(dur, pitch(1.0016)), 1); mix(o, saw(dur, pitch(0.9978)), 0.85);
  mix(o, filter(white(dur, r), 'bp', f * 3, 0.8), 0.16);
  const cut: Fn = (t) => f * (1.1 + 5.4 * bright * Math.pow(env(t), 1.6));
  const body = filter(o.slice(), 'bp', 470, 1.1);
  filter(filter(o, 'lp', cut, 0.9), 'lp', (t) => cut(t) * 1.5, 0.7);
  mix(o, shape(body, env), peakOf(o) * 0.22);
  return shape(o, env);
}
function drum(o: Buf, r: Rnd, when: number, level: number) {
  mix(o, thump(r, 128, 72, 0.035, 0.12), level, when);
  mix(o, shape(filter(white(0.2, r), 'lp', 1100), perc(0.0015, 0.018)), level * 0.5, when);
}
const NOTE = { D2: 73.4, F2: 87.3, A2: 110, D3: 146.8, F3: 174.6, A3: 220, C4: 261.6, D4: 293.7, FS4: 370, A4: 440, D5: 587.3 };
function win(r: Rnd) {
  const o = zeros(2.7), N = NOTE;
  const seq: [number, number, number][] = [[0, N.A3, 0.17], [0.16, N.D4, 0.17], [0.32, N.FS4, 0.2], [0.5, N.A4, 1.6]];
  for (const [t, f, d] of seq) { mix(o, horn(d + 0.05, f, r, 1), 0.62, t); mix(o, pluck(1.2, f, r, 0.8), 0.34, t); }
  mix(o, horn(1.6, N.D4, r, 0.75), 0.36, 0.5); mix(o, horn(1.6, N.FS4, r, 0.7), 0.26, 0.5); mix(o, horn(1.6, N.D3, r, 0.7), 0.34, 0.5);
  mix(o, pluck(2, N.D5, r, 0.7), 0.22, 0.56);
  drum(o, r, 0, 0.4); drum(o, r, 0.32, 0.35); drum(o, r, 0.5, 0.85);
  return finish(o, 0.3);
}
function lose(r: Rnd) {
  const o = zeros(3.1), N = NOTE;
  const seq: [number, number, number][] = [[0, N.D4, 0.34], [0.33, N.C4, 0.34], [0.66, N.A3, 0.38], [1.03, N.F3, 1.7]];
  for (const [t, f, d] of seq) { mix(o, horn(d + 0.05, f, r, 0.5), 0.62, t); mix(o, pluck(1.4, f / 2, r, 0.35), 0.3, t); }
  mix(o, horn(1.75, N.D3, r, 0.4), 0.42, 1.03); mix(o, horn(1.75, N.A2, r, 0.4), 0.32, 1.03);
  drum(o, r, 0, 0.35); drum(o, r, 1.03, 0.8);
  return finish(o, 0.35);
}
function newMatch(r: Rnd) {
  const o = zeros(2), N = NOTE;
  mix(o, horn(0.3, N.D3, r, 0.8), 0.6, 0); mix(o, horn(1.45, N.A3, r, 0.95), 0.75, 0.24); mix(o, horn(1.45, N.D3, r, 0.7), 0.4, 0.24);
  drum(o, r, 0, 0.65); drum(o, r, 0.24, 0.95);
  return finish(o, 0.3);
}

// ---------------------------------------------------------------- the place itself
function wind(r: Rnd) {
  const d = 11, o = zeros(d), gust = wobble(r, 0.55, 0.75, d + 1), drift = wobble(r, 0.35, 1, d + 1);
  mix(o, shape(filter(pink(d, r), 'bp', (t) => 210 + 330 * drift(t), 0.9), gust), 0.9);
  mix(o, shape(filter(pink(d, r), 'bp', (t) => 700 + 500 * drift(t), 2.2), times(gust, gust)), 0.22);
  return loop(o, 1.5);
}
function bird(r: Rnd, k: number) {
  const o = zeros(1.9), base = r.range(2500, 3400) * (k % 2 ? 0.8 : 1), notes = 3 + Math.floor(r.next() * 4);
  let t = 0.02;
  for (let i = 0; i < notes; i++) {
    const d = r.range(0.06, 0.15), f0 = base * r.range(0.85, 1.3), f1 = base * r.range(0.8, 1.35), trill = r.next() < 0.4 ? r.range(0.02, 0.05) : 0, hz = r.range(150, 260);
    const path: Fn = (s) => f0 * Math.pow(f1 / f0, s / d) * (1 + 0.12 * Math.sin((Math.PI * s) / d)) * (1 + trill * Math.sin(hz * s));
    const note = shape(sine(d, path), times(line([0, 0], [d * 0.3, 1], [d, 0]), wobble(r, 45, 0.4, 0.3)));
    mix(note, shape(filter(white(d, r), 'bp', f0, 5), line([0, 0], [d * 0.3, 1], [d, 0])), 0.22); // breath
    const a = r.range(0.5, 1);
    mix(o, note, a, t); mix(o, note, a * 0.3, t + 0.083); mix(o, note, a * 0.17, t + 0.151); mix(o, note, a * 0.1, t + 0.262); // echo off the houses
    t += d + r.range(0.03, 0.17);
  }
  return finish(filter(o, 'lp', 4600), 0.08);
}

/** In render order: what a duel needs first comes first. */
export const SOUNDS = {
  step:        S(5, -31, (r) => step(r, false), { ref: 5, wet: 0.5, vary: 0.08 }),
  bolt_cast:   S(4, -19, boltCast, { ref: 7 }),
  bolt_hit:    S(4, -17.5, (r) => splat(r, 1), { ref: 7 }),
  fire_cast:   S(4, -17, fireCast, { ref: 7 }),
  explosion:   S(4, -11, explosion, { ref: 9, wet: 1.4 }),
  newmatch:    S(1, -17, newMatch, { gap: 1, vary: 0 }),
  hit:         S(3, -20, hit, { wet: 0.2, vary: 0.02 }),
  hurt:        S(3, -17, (r) => hurt(r, false), { wet: 0.5, gap: 0.12, max: 2 }),
  land:        S(3, -25, land, { wet: 0.6 }),
  jump:        S(3, -29, jump, { ref: 5, wet: 0.5 }),
  fire_fly:    L(-21.5, fireFly, { ref: 5 }),
  wave_cast:   S(2, -14, waveCast, { ref: 7 }),
  wave_loop:   L(-18.5, waveBody, { ref: 6 }),
  wave_crash:  S(2, -13, waveCrash, { ref: 8, wet: 1.2 }),
  flame_start: S(2, -18, flameStart),
  flame_loop:  L(-19.5, flameLoop),
  flame_stop:  S(2, -23, flameStop),
  steam_s:     S(4, -24, (r) => steam(r, 0.6), { gap: 0.09, max: 3 }),
  steam_l:     S(3, -18, (r) => steam(r, 1.7), { ref: 7, max: 3 }),
  ignite:      S(3, -22, ignite, { gap: 0.09, max: 3 }),
  fire_out:    S(3, -23, fireOut, { gap: 0.08, max: 2 }),
  fire_bed:    L(-24, fireBed),
  blaze:       L(-22.5, blaze, { half: true }),
  pop:         S(6, -27, pop, { gap: 0.05, max: 3, vary: 0.15 }),
  brk_wood:    S(4, -16, breakWood, { ref: 7 }),
  brk_dust:    S(3, -18, breakPlaster, { ref: 7 }),
  brk_straw:   S(3, -22, breakStraw),
  brk_stone:   S(3, -15, breakStone, { ref: 8 }),
  brk_cloth:   S(3, -21, breakCloth),
  brk_metal:   S(3, -18, breakMetal, { ref: 7 }),
  brk_leaf:    S(3, -23, breakLeaf),
  thud_wood:   S(4, -20, thudWood, { gap: 0.05 }),
  thud_stone:  S(3, -18, thudStone, { gap: 0.05 }),
  thud_dust:   S(3, -21, thudPlaster, { gap: 0.05, max: 3 }),
  thud_metal:  S(2, -21, thudMetal, { gap: 0.05, max: 3 }),
  thud_soft:   S(3, -26, thudSoft, { gap: 0.06, max: 2 }),
  creak:       S(3, -22, creak, { gap: 0.3, max: 2, vary: 0.12 }),
  collapse_s:  S(3, -15, (r) => collapse(r, false), { ref: 9, gap: 0.3, max: 2, wet: 1.3 }),
  collapse_l:  S(2, -10.5, (r) => collapse(r, true), { ref: 12, gap: 0.8, max: 2, wet: 1.4 }),
  burnout:     S(3, -20, burnout, { gap: 0.15, max: 3 }),
  splash:      S(3, -20, splash, { max: 2 }),
  step_wet:    S(3, -29, (r) => step(r, true), { ref: 5, wet: 0.5, vary: 0.08 }),
  hurt_burn:   S(3, -19, (r) => hurt(r, true), { wet: 0.5, gap: 0.3, max: 2 }),
  empty:       S(2, -23, empty, { wet: 0.3, gap: 0.3 }),
  kill:        S(1, -17, kill, { wet: 0.4, vary: 0 }),
  die_water:   S(1, -14, dieWater, { ref: 9 }),
  die_fire:    S(1, -13, dieFire, { ref: 9 }),
  respawn:     S(1, -22, respawn, { gap: 0.3, vary: 0 }),
  win:         S(1, -14, win, { vary: 0, wet: 0.8 }),
  lose:        S(1, -15, lose, { vary: 0, wet: 0.8 }),
  wind:        L(-41, wind, { half: true, wet: 0, vary: 0 }),
  bird:        S(4, -38, bird, { half: true, wet: 1.5 }),
} satisfies Record<string, Sound>;
export type SoundName = keyof typeof SOUNDS;
export const NAMES = Object.keys(SOUNDS) as SoundName[];

// ---------------------------------------------------------------- rendering
export interface Rendered { name: SoundName | 'reverb'; k: number; data: Buf; rate: number; loud: number; ms: number }
/** Every buffer to make, in order: [sound, variant]. The reverb's two channels come last. */
export const JOBS: [SoundName | 'reverb', number][] = [...NAMES.flatMap((n) => Array.from({ length: SOUNDS[n].n }, (_, k) => [n, k] as [SoundName, number])), ['reverb', 0], ['reverb', 1]];

export function render([name, k]: [SoundName | 'reverb', number]): Rendered {
  const t0 = performance.now();
  let seed = 2166136261;
  for (const c of `${name}${k}`) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  const r = new Rnd(seed);
  if (name === 'reverb') return { name, k, data: outdoors(r), rate: SR, loud: 0, ms: performance.now() - t0 };
  const s: Sound = SOUNDS[name];
  let data = s.make(r, k);
  if (s.half) data = halve(data, s.loop);
  const rate = s.half ? SR / 2 : SR;
  return { name, k, data, rate, loud: loudness(data, rate), ms: performance.now() - t0 };
}
/** One ear of the village square: a few slaps off walls, then a short dull tail. */
function outdoors(r: Rnd): Buf {
  const d = 1.5, o = zeros(d);
  mix(o, shape(filter(filter(white(d, r), 'lp', sweep([0, 5200], [0.4, 2200], [d, 900])), 'hp', 170), times(line([0, 0], [0.05, 1], [d, 1]), (t) => Math.exp(-t / 0.23))), 0.34);
  for (let i = 0; i < 8; i++) { const t = 0.011 + 0.1 * Math.pow(r.next(), 1.3); mix(o, filter(shape(white(0.012, r), perc(0.0004, 0.0016)), 'lp', r.range(2200, 5200)), (r.next() < 0.5 ? -1 : 1) * r.range(0.25, 0.8) * (1 - t * 5), t); }
  return o;
}
