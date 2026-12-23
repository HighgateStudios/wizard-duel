// Voices and routing. A fixed pool of voices, each source -> volume -> low-pass -> pan -> master, with a share to the reverb.
// Master: compressor, then a soft ceiling that nothing can get past.
import type { Bank } from './bank';
import { SR } from './dsp';
import { NAMES, SOUNDS, type Sound } from './sounds';

export const VOICES = 28;
const DEFS: Sound[] = NAMES.map((n) => SOUNDS[n]);
const HELD = 1e9;

export interface Voice {
  low: BiquadFilterNode; pan: StereoPannerNode; send: GainNode;
  src: AudioBufferSourceNode | null; vol: GainNode | null;
  id: number; held: boolean; own: boolean; t0: number; end: number; loud: number;
  x: number; y: number; z: number; level: number; // position, and gain before distance
  gNow: number; pNow: number; fNow: number; sNow: number; // values last sent to the nodes
}

export class Mixer {
  voices: Voice[] = [];
  /** Where the last place() call landed: gain, pan, low-pass, reverb share. */
  att = 1; pan = 0; cut = 20000; wet = 0.1;
  private lx = 0; private ly = 0; private lz = 0; private rx = 1; private rz = 0;
  private master: GainNode; private bus: GainNode; private reverb: ConvolverNode;
  private last: number[] = NAMES.map(() => 0);

  constructor(public ctx: BaseAudioContext, private bank: Bank) {
    const comp = new DynamicsCompressorNode(ctx, { threshold: -9, knee: 8, ratio: 4, attack: 0.008, release: 0.16 });
    const trim = new GainNode(ctx, { gain: 0.38 }), n = 2048, curve = new Float32Array(n * 2 + 1);
    // Straight up to 0.6, then bends toward 0.96. The curve covers -2..2 and the shaper takes -1..1,
    // so a trim of 0.5 would be neutral. It is lower because the compressor adds makeup gain by itself.
    for (let i = 0; i < curve.length; i++) { const x = ((i - n) / n) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.36 * Math.tanh((a - 0.6) / 0.36)); }
    const ceiling = new WaveShaperNode(ctx, { curve });
    this.bus = new GainNode(ctx); this.master = new GainNode(ctx, { gain: 0 }); this.reverb = new ConvolverNode(ctx);
    const floor = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 36, Q: 0.6 }); // rumble below hearing would only pump the compressor
    this.bus.connect(floor).connect(comp); this.reverb.connect(new GainNode(ctx, { gain: 0.8 })).connect(comp);
    comp.connect(trim).connect(ceiling).connect(this.master).connect(ctx.destination);
    if (bank.reverb.length === 2) this.outdoors(); else bank.onReverb = () => this.outdoors();
    for (let i = 0; i < VOICES; i++) {
      const low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: 0.5 }), pan = new StereoPannerNode(ctx), send = new GainNode(ctx, { gain: 0.1 });
      low.connect(pan); pan.connect(this.bus); pan.connect(send).connect(this.reverb);
      this.voices.push({ low, pan, send, src: null, vol: null, id: -1, held: false, own: false, t0: 0, end: 0, loud: 0, x: 0, y: 0, z: 0, level: 1, gNow: 0, pNow: 0, fNow: 20000, sNow: 0.1 });
    }
  }

  /** A convolver only takes a buffer at the output's own sample rate, which is 48000 on most machines. */
  private outdoors() {
    const rate = this.ctx.sampleRate, k = SR / rate, n = Math.floor(this.bank.reverb[0].length / k) - 1, b = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: rate });
    this.bank.reverb.forEach((x, c) => { const o = b.getChannelData(c); for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p); o[i] = x[j] + ((x[j + 1] ?? 0) - x[j]) * (p - j); } });
    this.reverb.buffer = b;
  }

  volume(v: number, fade = 0.05) { this.master.gain.setTargetAtTime(v, this.ctx.currentTime, fade); }

  listen(x: number, y: number, z: number, yaw: number) { this.lx = x; this.ly = y; this.lz = z; this.rx = Math.cos(yaw); this.rz = -Math.sin(yaw); }

  /** How something at a point sounds from here. Results land in att, pan, cut, and wet. */
  place(id: number, x: number, y: number, z: number, own: boolean) {
    const s = DEFS[id];
    if (own) { this.att = 1; this.pan = 0; this.cut = 20000; this.wet = 0.06 * s.wet; return; }
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz, d = Math.sqrt(dx * dx + dy * dy + dz * dz), flat = Math.sqrt(dx * dx + dz * dz) + 1e-6;
    const side = (dx * this.rx + dz * this.rz) / flat, front = (dx * this.rz - dz * this.rx) / flat; // forward is (rz, -rx)
    const far = d > 70 ? Math.max(0, 1 - (d - 70) / 40) : 1;
    this.att = (d > s.ref ? s.ref / d : 1) * far;
    this.pan = side * 0.85 * Math.min(1, d / 2.5);
    this.cut = 19000 / (1 + Math.pow(d / 20, 1.5)) * (0.84 + 0.16 * front); // air, and a little duller behind you
    this.wet = Math.min(0.55, 0.09 + d * 0.011) * s.wet;
  }

  /** Current rough loudness of a voice, for deciding which one to drop. */
  private worth(v: Voice, now: number) { return v.held ? HELD : v.loud * (1 - 0.85 * Math.min(1, Math.max(0, (now - v.t0) / (v.end - v.t0)))); }

  private grab(id: number, loud: number, held: boolean): Voice | null {
    const now = this.ctx.currentTime, max = DEFS[id].max;
    let free: Voice | null = null, low: Voice | null = null, lowV = HELD, same = 0, sameLow: Voice | null = null, sameV = HELD;
    for (const v of this.voices) {
      if (!v.src) { free = v; continue; }
      const w = this.worth(v, now);
      if (w < lowV) { lowV = w; low = v; }
      if (v.id === id && !v.held) { same++; if (w < sameV) { sameV = w; sameLow = v; } }
    }
    if (!held && same >= max) { if (sameV >= loud) return null; this.cutOff(sameLow!); return sameLow; }
    if (free) return free;
    if (!low || (!held && lowV >= loud)) return null;
    this.cutOff(low);
    return low;
  }
  /** Silence a voice within a few milliseconds, without a click. */
  private cutOff(v: Voice) {
    const now = this.ctx.currentTime;
    v.vol!.gain.cancelScheduledValues(now); v.vol!.gain.setTargetAtTime(0, now, 0.003);
    v.src!.stop(now + 0.018);
    v.src = v.vol = null; v.held = false;
  }

  /** Start a sound. `gain` is on top of the sound's own level. Returns null if it would not be heard. */
  play(id: number, x: number, y: number, z: number, gain: number, rate: number, own: boolean): Voice | null {
    const list = this.bank.buffers[id], s = DEFS[id];
    if (!list.length) return null;
    this.place(id, x, y, z, own);
    const loud = gain * this.att * Math.pow(10, s.lv / 20);
    if (loud < 0.0012 && !s.loop) return null; // under about -58 dB
    const v = this.grab(id, loud, s.loop);
    if (!v) return null;
    let k = Math.floor(Math.random() * list.length);
    if (k === this.last[id] && list.length > 1) k = (k + 1) % list.length;
    this.last[id] = k;
    const ctx = this.ctx, now = ctx.currentTime, b = list[k] ?? list[0], sp = rate * (1 + (Math.random() * 2 - 1) * s.vary);
    v.level = gain * (this.bank.gains[id][k] ?? 1);
    v.gNow = v.level * this.att; v.pNow = this.pan; v.fNow = this.cut; v.sNow = this.wet;
    v.pan.pan.cancelScheduledValues(now); v.pan.pan.setValueAtTime(v.pNow, now);
    v.low.frequency.cancelScheduledValues(now); v.low.frequency.setValueAtTime(v.fNow, now);
    v.send.gain.cancelScheduledValues(now); v.send.gain.setValueAtTime(v.sNow, now);
    v.src = new AudioBufferSourceNode(ctx, { buffer: b, playbackRate: sp, loop: s.loop });
    v.vol = new GainNode(ctx, { gain: s.loop ? 0 : v.gNow });
    v.src.connect(v.vol).connect(v.low);
    if (s.loop) { v.vol.gain.setTargetAtTime(v.gNow, now, 0.04); v.src.start(now, Math.random() * b.duration); } else v.src.start(now);
    v.id = id; v.held = s.loop; v.own = own; v.t0 = now; v.end = s.loop ? HELD : now + b.duration / sp; v.loud = loud;
    v.x = x; v.y = y; v.z = z;
    return v;
  }

  /** Move a voice toward new values. Small changes are skipped to keep the audio thread quiet. */
  steer(v: Voice, gain: number, pan: number, cut: number, wet: number, tc = 0.03) {
    const now = this.ctx.currentTime;
    if (Math.abs(gain - v.gNow) > 0.02 * v.gNow + 1e-4) { v.vol!.gain.setTargetAtTime(gain, now, tc); v.gNow = gain; }
    if (Math.abs(pan - v.pNow) > 0.012) { v.pan.pan.setTargetAtTime(pan, now, 0.02); v.pNow = pan; }
    if (Math.abs(cut - v.fNow) > 0.05 * v.fNow) { v.low.frequency.setTargetAtTime(cut, now, 0.03); v.fNow = cut; }
    if (Math.abs(wet - v.sNow) > 0.02) { v.send.gain.setTargetAtTime(wet, now, 0.05); v.sNow = wet; }
  }

  /** Fade a held voice out and give it back to the pool. */
  release(v: Voice, tc = 0.05) {
    if (!v.src) return;
    const now = this.ctx.currentTime;
    v.vol!.gain.cancelScheduledValues(now); v.vol!.gain.setTargetAtTime(0, now, tc);
    v.src.stop(now + tc * 6);
    v.held = false; v.t0 = now; v.end = now + tc * 6; v.gNow = 0; v.level = 0;
  }

  /** Once per frame: free finished voices, and keep the others in place while the listener turns and moves. */
  update() {
    const now = this.ctx.currentTime;
    for (const v of this.voices) {
      if (!v.src || v.held) continue;
      if (now >= v.end) { v.src = v.vol = null; continue; }
      if (v.own || v.level === 0) continue;
      this.place(v.id, v.x, v.y, v.z, false);
      this.steer(v, v.level * this.att, this.pan, this.cut, this.wet);
    }
  }
  active() { let n = 0; for (const v of this.voices) if (v.src) n++; return n; }
}
