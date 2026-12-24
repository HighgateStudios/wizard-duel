// Plays a match that runs on a server. `game` becomes a mirror: the village, spells, and scores follow the server, the
// opponent is shown a moment in the past so their movement is smooth, and our own wizard runs ahead on our own inputs.
// Nothing here draws or touches the page, so the tests run it in Node.
import { TICK, type Game, type Kind, type Projectile, type Wave } from '../sim/game';
import { clamp, copy, dist, lerp, mad, sub, v3, wrapAngle, type V3 } from '../sim/math';
import type { InputCmd } from '../sim/pmove';
import { MAX_INPUTS, Reader, readSnapshot, writeInputs, type NetCmd, type Snapshot, type WizardData } from './codec';
import { PROTOCOL, type ClientMsg, type Foe, type ServerMsg } from './protocol';

export type Trouble = 'full' | 'gone' | 'busy' | 'idle' | 'old' | 'replaced' | 'offline';
type Flight = Projectile & { sid: number; from: V3; at: number; err: V3; stuck: number; lost: number };
const TRY_FOR = 40; // seconds of trying to get back in
const OWN = new Set(['cast', 'jump', 'land', 'step', 'flame', 'empty']); // things we already saw ourselves do

export class NetGame {
  me = 0; code = ''; token = ''; link: string | null = null; foe: Foe = 'bot';
  state: 'off' | 'connecting' | 'on' | 'lost' = 'off';
  /** Round trip in ms until the page has the answer, the same for the line alone (null: not known yet), how far behind the opponent is shown in ms, and the size of recent corrections in meters. */
  stats = { rtt: 0, line: null as number | null, delay: 0, fix: 0, fixes: 0, bytes: 0, snapshots: 0 };

  onJoined: (back: boolean) => void = () => {};
  onFoe: (foe: Foe, before: Foe) => void = () => {};
  onEnd: (why: Trouble) => void = () => {};
  onLost: () => void = () => {};
  onMoved: (port: number) => void = () => {};
  /** The server disagrees about where we are: shift the picture by d. */
  onFix: (d: V3, jump: boolean) => void = () => {};

  private ws: WebSocket | null = null;
  private seq = 0; private pending: NetCmd[] = []; private out: NetCmd[] = [];
  private samples: { tick: number; w: WizardData }[] = [];
  private lateness: { at: number; d: number }[] = [];
  private base = 0; private late = 0.03; private view = 0;
  private flights: Flight[] = [];
  private swells: { w: Wave; from: V3; gone: number; at: number }[] = [];
  private tries = 0; private lostAt = 0; private pingAt = 0; private even = false; private silent = 0; private frameAt = 0;

  constructor(private game: Game, private url: string, private now = () => performance.now() / 1000) {}

  // ------------------------------------------------------------ connection

  private send(m: ClientMsg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  private hello() { return { v: PROTOCOL, n: this.game.structures.elements.length }; }

  /** Ask about a match without joining it. */
  peek(code: string): Promise<Extract<ServerMsg, { t: 'info' }> | null> {
    return new Promise((done) => {
      const ws = new WebSocket(this.url), end = (m: Extract<ServerMsg, { t: 'info' }> | null) => { clearTimeout(t); done(m); ws.close(); }, t = setTimeout(() => end(null), 8000);
      ws.onopen = () => ws.send(JSON.stringify({ t: 'peek', code } satisfies ClientMsg));
      ws.onmessage = (e) => { if (typeof e.data === 'string') { const m: ServerMsg = JSON.parse(e.data); if (m.t === 'info') end(m); } };
      ws.onerror = () => end(null);
    });
  }
  create(kind: Kind, here = false) { this.code = this.token = ''; this.open(() => this.send({ t: 'create', kind, here, ...this.hello() })); }
  join(code: string, token = '') { this.code = code; this.token = token; this.open(() => this.send({ t: 'join', code, token: token || undefined, ...this.hello() })); }
  leave() { this.send({ t: 'leave' }); this.stop(); }

  private stop() {
    const ws = this.ws;
    this.ws = null; this.state = 'off'; this.game.mirror = false; this.token = '';
    if (ws) { ws.onclose = ws.onmessage = ws.onerror = ws.onopen = null; ws.close(); }
  }
  private end(why: Trouble) { this.stop(); this.onEnd(why); }

  private open(hello: () => void) {
    if (this.state !== 'lost') this.state = 'connecting';
    const ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws; this.silent = 0;
    ws.onopen = hello;
    ws.onmessage = (e) => { if (ws !== this.ws) return; this.silent = 0; if (typeof e.data === 'string') this.control(JSON.parse(e.data)); else this.snapshot(e.data as ArrayBuffer); };
    ws.onclose = () => { if (ws === this.ws) this.dropped(); };
  }

  private dropped() {
    this.ws = null;
    if (this.state !== 'on' && this.state !== 'lost') { this.end('offline'); return; } // never got in
    if (this.state === 'on') { this.state = 'lost'; this.lostAt = this.now(); this.tries = 0; this.onLost(); }
    if (this.now() - this.lostAt > TRY_FOR) { this.end('offline'); return; }
    setTimeout(() => { if (this.state === 'lost' && !this.ws) this.open(() => this.send({ t: 'join', code: this.code, token: this.token, ...this.hello() })); }, Math.min(3000, 250 * 2 ** this.tries++));
  }

  private control(m: ServerMsg) {
    if (m.t === 'joined') {
      const back = this.state === 'lost' && m.token === this.token;
      Object.assign(this, { me: m.seat, code: m.code, token: m.token, link: m.link, foe: m.foe, state: 'on', seq: 0, pending: [], out: [], samples: [], lateness: [], flights: [], swells: [], view: 0 });
      Object.assign(this.game, { mirror: true, projectiles: [], waves: [], fires: [], events: [] });
      this.onJoined(back);
    } else if (m.t === 'foe') { const before = this.foe; this.foe = m.foe; if (before !== m.foe) this.onFoe(m.foe, before); }
    else if (m.t === 'no') this.end(m.why);
    else if (m.t === 'moved') { this.stop(); this.onMoved(m.port); }
    else if (m.t === 'pong') { const r = (this.now() - m.at) * 1000; this.stats.rtt = this.stats.rtt ? lerp(this.stats.rtt, r, 0.3) : r; if (typeof m.line === 'number') this.stats.line = this.stats.line === null ? m.line : lerp(this.stats.line, m.line, 0.3); }
  }

  // ------------------------------------------------------------ what the server says

  private snapshot(data: ArrayBuffer) {
    if (this.state !== 'on') return;
    const g = this.game, now = this.now(), s = readSnapshot(new Reader(data), g);
    this.stats.bytes += data.byteLength; this.stats.snapshots++;
    // Server clock: the quickest recent arrival shows the true offset, the spread of the others shows how uneven the line is
    // (news that waited because this page was busy says nothing about the line)
    if (!this.lateness.length || now - this.frameAt < 0.15) this.lateness.push({ at: now, d: now - s.tick * TICK });
    while (this.lateness.length > 1 && now - this.lateness[0].at > 3) this.lateness.shift();
    const sorted = this.lateness.map((l) => l.d).sort((a, b) => a - b);
    this.base = sorted[0];
    this.late = clamp(sorted[Math.floor((sorted.length - 1) * 0.97)] - sorted[0], 0, 0.25);

    g.over = s.over; g.winner = s.winner;
    this.samples.push({ tick: s.tick, w: s.wizards[1 - this.me] });
    if (this.samples.length > 60) this.samples.shift();
    this.ours(s.wizards[this.me], s.ack, s.whole);
    this.spells(s);
    for (const e of s.events) {
      if ('who' in e && e.who === this.me && OWN.has(e.t)) continue;
      if (e.t === 'reset') { g.debris.clear(); this.flights = []; this.swells = []; }
      g.events.push(e);
    }
    if (g.events.length > 1500) g.events = g.events.filter((e) => e.t === 'reset' || e.t === 'match'); // hidden tab: nobody is watching
  }

  /** Take the server's word for our wizard at input `ack`, then repeat the inputs it has not seen yet. */
  private ours(from: WizardData, ack: number, fresh: boolean) {
    const g = this.game, w = g.wizards[this.me], was = copy(w.pos), dead = !w.alive, look = { yaw: w.yaw, pitch: w.pitch };
    Object.assign(w, from);
    let i = 0;
    while (i < this.pending.length && this.pending[i].seq <= ack) i++;
    this.pending.splice(0, i);
    for (const c of this.pending) g.predict(w, c, true);
    if (!fresh && w.alive && !dead) Object.assign(w, look);
    const d = sub(w.pos, was), size = Math.hypot(d.x, d.y, d.z);
    if (size > 1e-4) { this.stats.fix = Math.max(this.stats.fix * 0.98, size); if (size > 0.02) this.stats.fixes++; this.onFix(d, size > 2.5 || fresh || (dead && w.alive)); }
  }

  private spells(s: Snapshot) {
    const g = this.game, clock = this.clock();
    for (const b of s.bolts) {
      let f = this.flights.find((k) => k.sid === b.id);
      if (!f) {
        f = b.owner === this.me ? this.flights.find((k) => k.sid === 0 && k.seq === b.seq) : undefined;
        if (!f) this.flights.push((f = { ...b, prev: copy(b.p), age: 0, sid: 0, from: b.p, at: s.tick, err: v3(), stuck: 0, lost: 0 }));
        // We have been showing our own shot ahead of the server. Slide it onto the server's path instead of jumping.
        else f.err = sub(f.p, mad(b.p, b.v, (clock - s.tick) * TICK));
        f.sid = b.id;
      }
      f.from = b.p; f.v = b.v; f.at = s.tick;
    }
    const live = new Set(s.bolts.map((b) => b.id));
    this.flights = this.flights.filter((f) => f.sid === 0 || live.has(f.sid));
    this.swells = s.swells.map((k) => {
      const old = this.swells.find((o) => o.w.id === k.id);
      return { w: old?.w ?? { ...k, prev: copy(k.p), p: copy(k.p), energy: 100, hit: new Set(), hitWizard: false, onFire: new Map() }, from: k.p, gone: k.gone, at: s.tick };
    });
    if (s.fires) g.fires = s.fires;
  }

  // ------------------------------------------------------------ our side of the clock

  /** The server's tick right now, as seen from here (its news always arrives this old). */
  private clock() { return (this.now() - this.base) / TICK; }

  /** One 1/120 s input. */
  tick(cmd: InputCmd) {
    if (this.state !== 'on' || !this.samples.length) return;
    // Exactly what the message can carry, or the server would run something else than we do
    const g = this.game, c: NetCmd = { ...cmd, fwd: Math.round(clamp(cmd.fwd, -1, 1)), side: Math.round(clamp(cmd.side, -1, 1)), yaw: Math.fround(cmd.yaw), pitch: Math.fround(clamp(cmd.pitch, -1.54, 1.54)), seq: ++this.seq, view: 0 }, had = g.projectiles.length;
    this.pending.push(c); this.out.push(c);
    if (this.pending.length > 480) this.pending.shift();
    g.time += TICK; g.tick++;
    g.predict(g.wizards[this.me], c, false);
    for (const q of g.projectiles.splice(had)) this.flights.push({ ...q, sid: 0, from: copy(q.p), at: this.clock(), err: v3(), stuck: 0, lost: 0 });
    if ((this.even = !this.even)) g.debris.step(g.wizards);
  }

  /** Once per frame, after the inputs: send them, and move everything that belongs to the server. */
  update(dt: number) {
    const now = this.now();
    this.frameAt = now;
    if (this.state !== 'on') return;
    if (this.out.length && this.ws?.readyState === 1) { for (let i = 0; i < this.out.length; i += MAX_INPUTS) this.ws.send(writeInputs(this.out.slice(i, i + MAX_INPUTS), Math.round(this.view)) as Uint8Array<ArrayBuffer>); this.out = []; }
    if (now > this.pingAt) { this.pingAt = now + 1.5; this.send({ t: 'ping', at: now }); }
    this.silent += Math.min(dt, 0.1); // a browser that froze for a while still has the news waiting
    if (this.silent > 5) { const ws = this.ws; this.ws = null; if (ws) { ws.onclose = null; ws.close(); } this.dropped(); return; } // silence: the line is dead even if nobody said so
    if (!this.samples.length) return;
    this.opponent(dt);
    this.fly(dt);
  }

  private opponent(dt: number) {
    // Far enough back that the next snapshot is nearly always here already
    const g = this.game, target = this.clock() - (0.03 + this.late) / TICK;
    this.view = Math.abs(target - this.view) > 60 ? target : this.view + dt / TICK + clamp((target - this.view) * dt * 4, -dt * 40, dt * 40);
    this.stats.delay = (this.clock() - this.view) * TICK * 1000;
    const S = this.samples, t = this.view;
    while (S.length > 2 && S[1].tick <= t) S.shift();
    const a = S[0], b = S[1], w = g.wizards[1 - this.me], late = (t - a.tick) * TICK;
    Object.assign(w, a.w, { pos: copy(a.w.pos), vel: copy(a.w.vel), castAge: a.w.castAge + Math.max(0, late) });
    if (b && t > a.tick) {
      const k = clamp((t - a.tick) / (b.tick - a.tick), 0, 1);
      if (dist(a.w.pos, b.w.pos) < 3) { w.pos = { x: lerp(a.w.pos.x, b.w.pos.x, k), y: lerp(a.w.pos.y, b.w.pos.y, k), z: lerp(a.w.pos.z, b.w.pos.z, k) }; w.vel = { x: lerp(a.w.vel.x, b.w.vel.x, k), y: lerp(a.w.vel.y, b.w.vel.y, k), z: lerp(a.w.vel.z, b.w.vel.z, k) }; }
      w.yaw = a.w.yaw + wrapAngle(b.w.yaw - a.w.yaw) * k; w.pitch = lerp(a.w.pitch, b.w.pitch, k);
      if (t > b.tick) w.pos = mad(w.pos, w.vel, Math.min(0.12, (t - b.tick) * TICK)); // nothing newer yet: carry on for a moment
    }
  }

  private fly(dt: number) {
    const g = this.game, clock = this.clock();
    for (const f of this.flights) {
      f.age += dt;
      if (f.sid === 0) f.lost += dt;
      if (f.stuck) { f.stuck += dt; continue; }
      const k = Math.exp(-dt * 9);
      f.err = { x: f.err.x * k, y: f.err.y * k, z: f.err.z * k };
      const to = mad(mad(f.from, f.v, clamp((clock - f.at) * TICK, -0.05, f.sid ? 0.2 : 2)), f.err, 1), t = g.brushes.trace(f.p, to, 0.12, 0.12, 0.12);
      f.p = t.end;
      f.prev = copy(f.p); // moved once per frame, so there is nothing to blend
      if (t.frac < 1) f.stuck = dt; // it hit something here. Wait there for the server's bang
    }
    this.flights = this.flights.filter((f) => f.lost < 0.6 + this.stats.rtt / 1000 && f.stuck < 0.5);
    g.projectiles = this.flights;
    g.waves = this.swells.map((s) => {
      const d = clamp((clock - s.at) * TICK, 0, 0.2) * 15, w = s.w;
      w.gone = s.gone + d;
      const p = mad(s.from, w.dir, d);
      w.p = { x: p.x, y: lerp(w.p.y, p.y, Math.min(1, dt * 25)), z: p.z };
      w.prev = copy(w.p);
      g.events.push({ t: 'wave', id: w.id, p: copy(w.p), dir: w.dir, end: false });
      return w;
    });
    for (let i = g.fires.length - 1; i >= 0; i--) if ((g.fires[i].age += dt) > g.fires[i].life) g.fires.splice(i, 1);
  }
}
