// Holds the finished AudioBuffers. They are made once, in a worker, so the game never waits for them.
import { JOBS, NAMES, render, SOUNDS, type Rendered } from './sounds';

export class Bank {
  /** Per sound (index in NAMES): its variants, and the gain that brings each to its place in the mix. */
  buffers: AudioBuffer[][] = NAMES.map(() => []);
  gains: number[][] = NAMES.map(() => []);
  /** Left and right channel of the outdoor reverb. */
  reverb: Rendered['data'][] = [];
  onReverb = () => {};
  done = 0; ms = 0; bytes = 0;
  ready: Promise<void>;
  private finish!: () => void;
  private started = false;
  constructor() { this.ready = new Promise((r) => (this.finish = r)); }

  start() {
    if (this.started) return;
    this.started = true;
    let w: Worker;
    try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { this.here(); return; }
    w.onmessage = (e: MessageEvent<Rendered | null>) => { if (e.data) this.take(e.data); else w.terminate(); };
    w.onerror = () => { w.terminate(); this.here(); };
  }
  /** Fallback without a worker: one buffer at a time, with room for frames in between. */
  private here() {
    if (this.done >= JOBS.length) return;
    this.take(render(JOBS[this.done]));
    setTimeout(() => this.here(), 25);
  }
  private take(d: Rendered) {
    if (d.name === 'reverb') {
      this.reverb[d.k] = d.data;
      if (this.reverb.length === 2) this.onReverb();
    } else {
      const b = new AudioBuffer({ numberOfChannels: 1, length: d.data.length, sampleRate: d.rate }), i = NAMES.indexOf(d.name);
      b.copyToChannel(d.data, 0);
      this.buffers[i][d.k] = b;
      this.gains[i][d.k] = Math.pow(10, (SOUNDS[d.name].lv - d.loud) / 20);
    }
    this.ms += d.ms; this.bytes += d.data.byteLength;
    if (++this.done === JOBS.length) this.finish();
  }
}
