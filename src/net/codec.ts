// Binary form of the match. The server sends one snapshot every few ticks: the wizards and spells as they are, plus
// whatever changed in the village since the last one. The connection never drops or reorders, so changes are enough.
import type { GameEvent } from '../sim/events';
import type { Game, GroundFire, WizardState } from '../sim/game';
import { clamp, type V3 } from '../sim/math';
import { MATS } from '../sim/matprops';
import type { InputCmd } from '../sim/pmove';
import type { Element } from '../sim/structures';

export class Writer {
  private a = new Uint8Array(4096); private d = new DataView(this.a.buffer); n = 0;
  private at(k: number) {
    if (this.n + k > this.a.length) { const b = new Uint8Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; this.d = new DataView(b.buffer); }
    const i = this.n; this.n += k; return i;
  }
  u8(v: number) { const i = this.at(1); this.d.setUint8(i, v); }
  i8(v: number) { const i = this.at(1); this.d.setInt8(i, v); }
  u16(v: number) { const i = this.at(2); this.d.setUint16(i, v); }
  i16(v: number) { const i = this.at(2); this.d.setInt16(i, clamp(Math.round(v), -32768, 32767)); }
  u32(v: number) { const i = this.at(4); this.d.setUint32(i, v); }
  f32(v: number) { const i = this.at(4); this.d.setFloat32(i, v); }
  f64(v: number) { const i = this.at(8); this.d.setFloat64(i, v); }
  pos(p: V3) { this.i16(p.x * 256); this.i16(p.y * 256); this.i16(p.z * 256); }        // to 4 mm, within 128 m
  dir(p: V3) { this.i16(p.x * 32767); this.i16(p.y * 32767); this.i16(p.z * 32767); }  // length up to 1
  vec(p: V3) { this.f32(p.x); this.f32(p.y); this.f32(p.z); }
  bytes(b: Uint8Array) { const i = this.at(b.length); this.a.set(b, i); }
  done() { return this.a.slice(0, this.n); }
}
export class Reader {
  private d: DataView; n = 0;
  constructor(b: ArrayBuffer | Uint8Array) { this.d = b instanceof Uint8Array ? new DataView(b.buffer, b.byteOffset, b.byteLength) : new DataView(b); }
  get left() { return this.d.byteLength - this.n; }
  u8() { return this.d.getUint8(this.n++); }
  i8() { return this.d.getInt8(this.n++); }
  u16() { this.n += 2; return this.d.getUint16(this.n - 2); }
  i16() { this.n += 2; return this.d.getInt16(this.n - 2); }
  u32() { this.n += 4; return this.d.getUint32(this.n - 4); }
  f32() { this.n += 4; return this.d.getFloat32(this.n - 4); }
  f64() { this.n += 8; return this.d.getFloat64(this.n - 8); }
  pos(): V3 { return { x: this.i16() / 256, y: this.i16() / 256, z: this.i16() / 256 }; }
  dir(): V3 { return { x: this.i16() / 32767, y: this.i16() / 32767, z: this.i16() / 32767 }; }
  vec(): V3 { return { x: this.f32(), y: this.f32(), z: this.f32() }; }
}

// ---------------------------------------------------------------- events

const SURFACES: (string | null)[] = [null, 'ground', 'wall', 'limit', ...Object.keys(MATS)], KINDS = ['bolt', 'wave', 'fireball', 'flame', 'burn', 'debris'];
type Field = 'u8' | 'u32' | 'bool' | 'f32' | 'pos' | 'dir' | 'surf' | 'kind';
const EVENTS: { [K in GameEvent['t']]?: [string, Field][] } = {
  cast: [['who', 'u8'], ['spell', 'kind'], ['p', 'pos'], ['dir', 'dir']],
  impact: [['spell', 'kind'], ['p', 'pos'], ['n', 'dir'], ['surf', 'surf'], ['who', 'u8']],
  flame: [['who', 'u8'], ['from', 'pos'], ['to', 'pos'], ['hit', 'bool']],
  wave: [['id', 'u32'], ['p', 'pos'], ['dir', 'dir'], ['end', 'bool']],
  break: [['p', 'pos'], ['at', 'pos'], ['mat', 'surf'], ['size', 'f32'], ['fire', 'bool']],
  collapse: [['p', 'pos'], ['mat', 'surf'], ['size', 'f32']],
  ignite: [['p', 'pos'], ['mat', 'surf']],
  burnout: [['p', 'pos'], ['mat', 'surf'], ['size', 'f32']],
  steam: [['p', 'pos'], ['amount', 'f32']],
  groundfire: [['p', 'pos'], ['out', 'bool']],
  jump: [['who', 'u8'], ['p', 'pos']],
  respawn: [['who', 'u8'], ['p', 'pos'], ['yaw', 'f32']],
  land: [['who', 'u8'], ['p', 'pos'], ['speed', 'f32']],
  step: [['who', 'u8'], ['p', 'pos']],
  hurt: [['who', 'u8'], ['by', 'u8'], ['amount', 'f32'], ['p', 'pos'], ['kind', 'kind'], ['dir', 'dir']],
  die: [['who', 'u8'], ['by', 'u8'], ['p', 'pos'], ['kind', 'kind'], ['vel', 'pos']],
  empty: [['who', 'u8']],
  match: [['winner', 'u8']],
  reset: [],
};
const NAMES = Object.keys(EVENTS) as GameEvent['t'][];

function putEvent(w: Writer, e: GameEvent) {
  w.u8(NAMES.indexOf(e.t));
  for (const [k, f] of EVENTS[e.t]!) {
    const v = (e as any)[k];
    if (f === 'bool') w.u8(v ? 1 : 0); else if (f === 'surf') w.u8(Math.max(0, SURFACES.indexOf(v))); else if (f === 'kind') w.u8(KINDS.indexOf(v)); else w[f](v as never);
  }
}
function getEvent(r: Reader): GameEvent {
  const t = NAMES[r.u8()], e: any = { t };
  for (const [k, f] of EVENTS[t]!) e[k] = f === 'bool' ? r.u8() === 1 : f === 'surf' ? SURFACES[r.u8()] : f === 'kind' ? KINDS[r.u8()] : r[f]();
  return e;
}

// ---------------------------------------------------------------- wizards

const NUMBERS = ['yaw', 'pitch', 'hp', 'mana', 'respawnIn', 'cool1', 'cool2', 'castAge', 'burn', 'wet', 'sinceHurt', 'stride', 'shield', 'knock'] as const;
const FLAGS = ['alive', 'onGround', 'jumpHeld', 'sprinting', 'canSprint', 'flaming'] as const;
export type WizardData = Omit<WizardState, 'id' | 'kind' | 'ticks'>;

function putWizard(w: Writer, s: WizardState) {
  for (const v of [s.pos, s.vel]) { w.f64(v.x); w.f64(v.y); w.f64(v.z); } // exact, so that repeating inputs lands on the same spot
  for (const k of NUMBERS) w.f32(s[k]);
  w.u8(FLAGS.reduce((a, k, i) => a | (s[k] ? 1 << i : 0), 0));
  w.u8(KINDS.indexOf(s.castSpell)); w.u8(s.score);
}
function getWizard(r: Reader): WizardData {
  const v = (): V3 => ({ x: r.f64(), y: r.f64(), z: r.f64() }), o: any = { pos: v(), vel: v() };
  for (const k of NUMBERS) o[k] = r.f32();
  const f = r.u8();
  FLAGS.forEach((k, i) => (o[k] = ((f >> i) & 1) === 1));
  o.castSpell = KINDS[r.u8()]; o.score = r.u8();
  return o;
}

// ---------------------------------------------------------------- village

/** Everything about an element that a client can see, in 31 bits: state 2, burning 1, char 6, heat 5, wet 5, standing pieces 12. */
function pack(e: Element) {
  let alive = 0;
  if (e.state === 1) for (const c of e.cells) if (c.alive) alive |= 1 << c.idx;
  return e.state | (e.burning ? 4 : 0) | (Math.round(e.char * 63) << 3) | (Math.round((Math.min(1.2, e.heat) / 1.2) * 31) << 9) | (Math.round(e.wet * 31) << 14) | (alive << 19);
}
type PieceOp = { op: 'spawn'; gid: number; cell: number; vel: V3 } | { op: 'shove'; p: V3; radius: number; speed: number; dir?: V3; wet: number; heat: number };

/** Server side: watches one game and turns it into snapshots. */
export class Recorder {
  private sent: Uint32Array;
  private ops: PieceOp[] = [];
  private fireKey = '';
  constructor(private g: Game) {
    this.sent = new Uint32Array(g.structures.elements.length);
    g.debrisEvent = null; // clients hear their own pieces land
    g.debris.onSpawn = (el, cell, vel) => this.ops.push({ op: 'spawn', gid: el.gid, cell, vel: { ...vel } });
    g.debris.onShove = (p, radius, speed, dir, wet, heat) => this.ops.push({ op: 'shove', p: { ...p }, radius, speed, dir: dir && { ...dir }, wet, heat });
  }

  /** What every client needs to know since the last call. `whole` also describes everything that is not as it was built, for someone who just arrived. */
  take(events: GameEvent[], wantWhole: boolean): { changes: Uint8Array; whole: Uint8Array | null } {
    const g = this.g, changed: number[] = [], fires = g.fires.map((f) => `${f.id}:${f.life.toFixed(1)}:${Math.round((g.time - f.age) * 4)}`).join();
    for (const e of g.structures.dirty) { const p = pack(e); if (p !== this.sent[e.gid]) { this.sent[e.gid] = p; changed.push(e.gid); } }
    g.structures.dirty.clear();
    const w = new Writer();
    this.body(w, false, fires !== this.fireKey, this.ops, changed, events.filter((e) => EVENTS[e.t] && !(e.t === 'wave' && !e.end)));
    this.fireKey = fires;
    this.ops = [];
    let whole: Uint8Array | null = null;
    if (wantWhole) {
      const all: number[] = [];
      this.sent.forEach((p, i) => { if (p) all.push(i); });
      const f = new Writer();
      this.body(f, true, true, [], all, []);
      whole = f.done();
    }
    return { changes: w.done(), whole };
  }

  private body(w: Writer, whole: boolean, fires: boolean, ops: PieceOp[], elements: number[], events: GameEvent[]) {
    const g = this.g;
    for (const k of g.wizards) putWizard(w, k);
    w.f32(g.over); w.i8(g.winner);
    w.u8((whole ? 1 : 0) | (fires ? 2 : 0));
    w.u8(g.projectiles.length);
    for (const q of g.projectiles) { w.u32(q.id); w.u8(q.owner | (q.spell === 'bolt' ? 0 : 2)); w.vec(q.p); w.vec(q.v); w.u32(q.seq); }
    w.u8(g.waves.length);
    for (const q of g.waves) { w.u32(q.id); w.u8(q.owner); w.vec(q.p); w.dir(q.dir); w.f32(q.gone); }
    if (fires) { w.u8(g.fires.length); for (const f of g.fires) { w.u32(f.id); w.pos(f.p); w.f32(f.age); w.f32(f.life); w.f32(f.r); } }
    w.u16(ops.length);
    for (const o of ops) {
      if (o.op === 'spawn') { w.u8(0); w.u16(o.gid); w.i8(o.cell); w.vec(o.vel); }
      else { w.u8(o.dir ? 2 : 1); w.vec(o.p); w.f32(o.radius); w.f32(o.speed); w.f32(o.wet); w.f32(o.heat); if (o.dir) w.dir(o.dir); }
    }
    w.u16(elements.length);
    for (const gid of elements) { const p = this.sent[gid]; w.u16(gid); w.u8(p >>> 16 & 7); w.u16(p & 0xffff); if ((p & 3) === 1) w.u16(p >>> 19); }
    w.u16(events.length);
    for (const e of events) putEvent(w, e);
  }
}

export interface Bolt { id: number; owner: number; spell: 'bolt' | 'fireball'; p: V3; v: V3; seq: number }
export interface Swell { id: number; owner: number; p: V3; dir: V3; gone: number }
export interface Snapshot { tick: number; ack: number; wizards: WizardData[]; over: number; winner: number; whole: boolean; bolts: Bolt[]; swells: Swell[]; fires: GroundFire[] | null; events: GameEvent[] }

/** Client side: apply the village part to `g`, and return the rest. */
export function readSnapshot(r: Reader, g: Game): Snapshot {
  const tick = r.u32(), ack = r.u32(), wizards = g.wizards.map(() => getWizard(r)), over = r.f32(), winner = r.i8(), flags = r.u8(), whole = (flags & 1) === 1;
  const bolts: Bolt[] = [], swells: Swell[] = [], S = g.structures;
  for (let n = r.u8(); n > 0; n--) { const id = r.u32(), k = r.u8(); bolts.push({ id, owner: k & 1, spell: k & 2 ? 'fireball' : 'bolt', p: r.vec(), v: r.vec(), seq: r.u32() }); }
  for (let n = r.u8(); n > 0; n--) swells.push({ id: r.u32(), owner: r.u8(), p: r.vec(), dir: r.dir(), gone: r.f32() });
  let fires: GroundFire[] | null = null;
  if (flags & 2) { fires = []; for (let n = r.u8(); n > 0; n--) fires.push({ id: r.u32(), p: r.pos(), age: r.f32(), life: r.f32(), r: r.f32() }); }
  if (whole) { S.resetAll(); g.debris.clear(); }
  for (let n = r.u16(); n > 0; n--) {
    const op = r.u8();
    if (op === 0) { const e = S.elements[r.u16()], cell = r.i8(); S.throwPiece(e, cell, r.vec()); }
    else { const p = r.vec(), radius = r.f32(), speed = r.f32(), wet = r.f32(), heat = r.f32(); g.debris.shove(p, radius, speed, op === 2 ? r.dir() : undefined, wet, heat); }
  }
  for (let n = r.u16(); n > 0; n--) {
    const e = S.elements[r.u16()], p = r.u8() * 65536 + r.u16(), state = (p & 3) as 0 | 1 | 2;
    S.assume(e, state, (p & 4) !== 0, ((p >> 3) & 63) / 63, (((p >> 9) & 31) / 31) * 1.2, ((p >> 14) & 31) / 31, state === 1 ? r.u16() : 0);
  }
  const events: GameEvent[] = [];
  for (let n = r.u16(); n > 0; n--) events.push(getEvent(r));
  return { tick, ack, wizards, over, winner, whole, bolts, swells, fires, events };
}

// ---------------------------------------------------------------- inputs

export type NetCmd = InputCmd & { seq: number; view: number };
export const MAX_INPUTS = 60;

export function writeInputs(cmds: NetCmd[], view: number): Uint8Array {
  const w = new Writer();
  w.u32(cmds[0].seq); w.u32(Math.max(0, view)); w.u8(cmds.length);
  for (const c of cmds) {
    w.u8((c.fwd + 1) | ((c.side + 1) << 2) | (c.jump ? 16 : 0) | (c.sprint ? 32 : 0) | (c.fire1 ? 64 : 0) | (c.fire2 ? 128 : 0));
    w.f32(c.yaw); w.f32(c.pitch);
  }
  return w.done();
}
/** Returns null for anything malformed: this comes from strangers. */
export function readInputs(b: Uint8Array): NetCmd[] | null {
  if (b.length < 9) return null;
  const r = new Reader(b), seq = r.u32(), view = r.u32(), n = r.u8();
  if (!n || n > MAX_INPUTS || r.left !== n * 9) return null;
  const out: NetCmd[] = [];
  for (let i = 0; i < n; i++) {
    const k = r.u8(), yaw = r.f32(), pitch = r.f32();
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch) || Math.abs(yaw) > 1e6) return null;
    out.push({ seq: seq + i, view, yaw, pitch: clamp(pitch, -1.54, 1.54), fwd: clamp((k & 3) - 1, -1, 1), side: clamp(((k >> 2) & 3) - 1, -1, 1), jump: !!(k & 16), sprint: !!(k & 32), fire1: !!(k & 64), fire2: !!(k & 128) });
  }
  return out;
}
