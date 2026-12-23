// Turns game events and game state into sound. All of it is synthesized (see sounds.ts); there are no audio files.
import type { GameEvent } from '../sim/events';
import type { Game } from '../sim/game';
import { matOf, type MatProps } from '../sim/matprops';
import type { V3 } from '../sim/math';
import type { Element } from '../sim/structures';
import { Bank } from './bank';
import { Mixer, type Voice } from './mixer';
import { NAMES, SOUNDS, type SoundName } from './sounds';

export interface Listener { x: number; y: number; z: number; yaw: number }

const ID = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<SoundName, number>;
const LV = NAMES.map((n) => Math.pow(10, SOUNDS[n].lv / 20)), GAP = NAMES.map((n) => SOUNDS[n].gap);
type Chips = MatProps['chips'];
const BREAK: Record<Chips, SoundName> = { wood: 'brk_wood', straw: 'brk_straw', dust: 'brk_dust', stone: 'brk_stone', cloth: 'brk_cloth', metal: 'brk_metal', leaf: 'brk_leaf' };
const THUD: Record<Chips, SoundName> = { wood: 'thud_wood', straw: 'thud_soft', dust: 'thud_dust', stone: 'thud_stone', cloth: 'thud_soft', metal: 'thud_metal', leaf: 'thud_soft' };
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Big things sound lower. 2.2 m is the typical element. */
const pitchOf = (size: number) => clamp(Math.pow(2.2 / Math.max(0.3, size), 0.28), 0.68, 1.45);

/** One wish to play a sound this frame. Repeats of the same sound collapse into the loudest one. */
interface Wish { id: number; n: number; loud: number; x: number; y: number; z: number; gain: number; rate: number; own: boolean; gap: number; t: number; tLoud: number }
/** A continuous sound tied to something in the game. It fades once nobody has refreshed it. */
interface Loop { id: number; key: number; until: number; x: number; y: number; z: number; gain: number; rate: number; own: boolean; v: Voice | null }

const BEDS = 3; // left, right, deep
export class Sfx {
  muted = false;
  bank = new Bank();
  mixer: Mixer | null = null;
  private ctx: AudioContext | null = null; // the real output (tests attach an offline one instead)
  private wishes: Wish[] = [];
  private pending: Wish[] = [];
  private flames: Loop[] = [this.slot('flame_loop'), this.slot('flame_loop')];
  private waves: Loop[] = [this.slot('wave_loop'), this.slot('wave_loop')];
  private balls: Loop[] = [this.slot('fire_fly'), this.slot('fire_fly'), this.slot('fire_fly')];
  private moving = [...this.flames, ...this.waves, ...this.balls];
  private beds: (Voice | null)[] = Array(BEDS).fill(null);
  private wind: Voice | null = null;
  private me = 0;
  private flamed = [0, 0];
  private wet = [0, 0];
  private lx = 0; private ly = 0; private lz = 0;
  private quiet = true; private seen = 0; private asleep = false; private vol = -1;
  private gameTime = -1; private still = 1; private fanfare = 0; // seconds left in which to start the new match call
  private birdIn = 5;
  // falling elements add up to one rumble
  private fall = 0; private fallX = 0; private fallY = 0; private fallZ = 0; private fallAt = -9; private bigAt = -9;
  // fire near the listener, summed up each frame
  private fL = 0; private fR = 0; private fD = 0; private fX = 0; private fY = 0; private fZ = 0; private rx = 1; private rz = 0;

  constructor() { for (let i = 0; i < NAMES.length * 2; i++) this.wishes.push({ id: i >> 1, n: 0, loud: 0, x: 0, y: 0, z: 0, gain: 1, rate: 1, own: false, gap: 0, t: -9, tLoud: 0 }); }
  private slot(n: SoundName): Loop { return { id: ID[n], key: -1, until: -1, x: 0, y: 0, z: 0, gain: 1, rate: 1, own: false, v: null }; }

  /** Call from a click or key press. Browsers allow sound only after one. */
  unlock() {
    this.bank.start();
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return;
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.attach(this.ctx);
      this.seen = performance.now();
      // The game stops calling update() while paused or hidden: fall silent then, and freeze.
      setInterval(() => {
        if (this.asleep || performance.now() - this.seen < 400) return;
        this.asleep = true; this.vol = 0; this.mixer!.volume(0, 0.04);
        setTimeout(() => { if (this.asleep) void this.ctx!.suspend(); }, 250);
      }, 200);
    }
    if (this.ctx.state === 'suspended' && !this.asleep) void this.ctx.resume();
  }
  attach(ctx: BaseAudioContext) { this.mixer = new Mixer(ctx, this.bank); this.vol = -1; }

  // ------------------------------------------------------------ events
  event(e: GameEvent, me: number, g: Game) {
    this.me = me;
    const mx = this.mixer;
    if (!mx || this.quiet) return;
    switch (e.t) {
      case 'cast': {
        const own = e.who === me;
        this.say(e.spell === 'bolt' ? 'bolt_cast' : e.spell === 'wave' ? 'wave_cast' : e.spell === 'fireball' ? 'fire_cast' : 'flame_start', e.p, own ? 0.85 : 1, 1, own);
        break;
      }
      case 'impact': {
        if (e.spell === 'fireball') { this.say('explosion', e.p, 1); if (e.surf && e.surf !== 'ground') this.say(BREAK[matOf(e.surf).chips], e.p, 0.4, 0.9); }
        else if (e.spell === 'wave') this.say('wave_crash', e.p, 1);
        else {
          this.say('bolt_hit', e.p, 1);
          if (!e.surf) this.say('splash', e.p, 0.9, 1.1);
          else this.say(e.surf === 'ground' ? 'thud_dust' : THUD[matOf(e.surf).chips], e.p, 0.55, 1.15);
        }
        break;
      }
      case 'flame': { // the loudest part of the jet is wherever it comes closest to you
        const f = this.flames[e.who], dx = e.to.x - e.from.x, dy = e.to.y - e.from.y, dz = e.to.z - e.from.z;
        const k = clamp(((this.lx - e.from.x) * dx + (this.ly - e.from.y) * dy + (this.lz - e.from.z) * dz) / Math.max(0.01, dx * dx + dy * dy + dz * dz), 0, 1);
        f.x = e.from.x + dx * k; f.y = e.from.y + dy * k; f.z = e.from.z + dz * k; f.gain = e.hit ? 1.15 : 1;
        break;
      }
      case 'wave': {
        const w = this.find(this.waves, e.id);
        if (!w) break;
        w.x = e.p.x; w.y = e.p.y + 0.8; w.z = e.p.z; w.gain = 1; w.until = e.end ? -1 : mx.ctx.currentTime + 0.15;
        break;
      }
      case 'break': {
        const chips = matOf(e.mat).chips, tile = e.mat === 'shingle' ? 1.3 : e.mat === 'timber' ? 0.88 : 1;
        this.say(BREAK[chips], e.at, clamp(0.55 + e.size * 0.2, 0.6, 1.25), pitchOf(e.size) * tile);
        if (e.fire) this.say('burnout', e.p, 0.5, 1.1);
        break;
      }
      case 'collapse': {
        const chips = matOf(e.mat).chips;
        const k = e.size / (this.fall + e.size);
        this.fallX += (e.p.x - this.fallX) * k; this.fallY += (e.p.y - this.fallY) * k; this.fallZ += (e.p.z - this.fallZ) * k;
        this.fall += e.size;
        this.say(BREAK[chips], e.p, clamp(0.3 + e.size * 0.12, 0.35, 0.8), pitchOf(e.size) * 0.9);
        if (chips === 'wood') this.say('creak', e.p, clamp(0.4 + e.size * 0.15, 0.5, 1), pitchOf(e.size));
        break;
      }
      case 'thud': {
        const hard = clamp((e.speed - 1.5) / 9, 0.1, 1.2) * clamp(0.4 + e.size * 0.3, 0.45, 1.3);
        this.say(THUD[matOf(e.mat).chips], e.p, hard, pitchOf(e.size) * (e.mat === 'shingle' ? 1.35 : 1));
        break;
      }
      case 'ignite': this.say('ignite', e.p, matOf(e.mat).flam > 1 ? 1 : 0.8, matOf(e.mat).flam > 1 ? 1.08 : 0.94); break;
      case 'burnout': this.say('burnout', e.p, clamp(0.5 + e.size * 0.17, 0.6, 1.2), pitchOf(e.size)); this.fall += e.size * 0.15; break;
      case 'steam': this.say(e.amount > 1.5 ? 'steam_l' : 'steam_s', e.p, e.amount > 1.5 ? clamp(e.amount / 2.5, 0.7, 1.2) : clamp(0.55 + e.amount * 0.5, 0.6, 1.1), e.amount > 0.9 ? 0.95 : 1.1); break;
      case 'groundfire': if (e.out) this.say('fire_out', e.p, 1); else this.say('ignite', e.p, 0.6, 1.15); break;
      case 'jump': this.say('jump', e.p, 1, 1, e.who === me); break;
      case 'respawn': this.say('respawn', e.p, e.who === me ? 1 : 0.8, g.wizards[e.who]?.kind === 'red' ? 0.84 : 1, e.who === me); break;
      case 'land': this.say('land', e.p, clamp(0.35 + (e.speed - 3) * 0.085, 0.4, 1.5), clamp(1.12 - e.speed * 0.018, 0.8, 1.1), e.who === me); break;
      case 'step': {
        const w = g.wizards[e.who], v = w ? Math.hypot(w.vel.x, w.vel.z) : 7, own = e.who === me;
        this.say(w && w.wet > 0.3 ? 'step_wet' : 'step', e.p, clamp(0.35 + v * 0.085, 0.4, 1.5) * (own ? 1 : 2.2), clamp(1.14 - v * 0.018, 0.85, 1.12), own); // hearing the other wizard matters more
        break;
      }
      case 'hurt': {
        const own = e.who === me, soft = e.kind === 'burn' || e.kind === 'flame';
        if (soft) this.say('hurt_burn', e.p, own ? 1 : 0.8, g.wizards[e.who]?.kind === 'red' ? 0.94 : 1.03, own, 0.42);
        else this.say('hurt', e.p, clamp(0.6 + e.amount * 0.018, 0.65, 1.2), g.wizards[e.who]?.kind === 'red' ? 0.94 : 1.03, own);
        if (e.by === me && !own && e.kind !== 'burn' && e.kind !== 'debris') this.say('hit', e.p, e.kind === 'flame' ? 0.5 : clamp(0.75 + e.amount * 0.012, 0.8, 1.25), 1 + Math.min(0.18, e.amount * 0.005), true, e.kind === 'flame' ? 0.1 : 0.04);
        break;
      }
      case 'die':
        this.say(g.wizards[e.who]?.kind === 'red' ? 'die_fire' : 'die_water', e.p, 1, 1, e.who === me);
        if (e.by === me && e.who !== me) this.say('kill', e.p, 1, 1, true);
        break;
      case 'empty': if (e.who === me) this.say('empty', g.wizards[e.who].pos, 1, 1, true); break;
      case 'match': this.say(e.winner === me ? 'win' : 'lose', g.wizards[me].pos, 1, 1, true); break;
      case 'reset': this.fanfare = 3; this.fall = 0; break;
    }
  }

  /** Ask for a sound. The loudest request per sound wins the frame, own sounds counted apart. */
  private say(name: SoundName, p: V3, gain: number, rate = 1, own = false, gap = 0) {
    const id = ID[name], w = this.wishes[id * 2 + (own ? 1 : 0)];
    this.mixer!.place(id, p.x, p.y, p.z, own);
    const loud = gain * this.mixer!.att * LV[id];
    if (w.n++ === 0) this.pending.push(w); else if (loud <= w.loud) return;
    w.loud = loud; w.x = p.x; w.y = p.y; w.z = p.z; w.gain = gain; w.rate = rate; w.own = own; w.gap = gap || GAP[id];
  }
  private flush(now: number) {
    for (const w of this.pending) {
      // Too soon after the last one, unless this one is far louder
      if (now - w.t >= w.gap || w.loud > w.tLoud * 2.5) {
        const many = Math.min(1.5, 1 + 0.1 * (w.n - 1));
        if (this.mixer!.play(w.id, w.x, w.y, w.z, w.gain * many, w.rate, w.own)) { w.t = now; w.tLoud = w.loud; }
      }
      w.n = 0;
    }
    this.pending.length = 0;
  }

  // ------------------------------------------------------------ every frame
  update(dt: number, l: Listener, g: Game) {
    this.bank.start(); // the first frame on screen starts the synthesis, well before the first click
    const mx = this.mixer;
    if (!mx) return;
    this.seen = performance.now();
    if (this.asleep) { this.asleep = false; void this.ctx?.resume(); }
    this.quiet = this.muted || (this.ctx !== null && this.ctx.state !== 'running');
    const now = mx.ctx.currentTime, vol = this.muted ? 0 : 1;
    if (vol !== this.vol) { this.vol = vol; mx.volume(vol, 0.05); }
    this.lx = l.x; this.ly = l.y; this.lz = l.z; this.rx = Math.cos(l.yaw); this.rz = -Math.sin(l.yaw);
    mx.listen(l.x, l.y, l.z, l.yaw);

    // Game time standing still means the menu: when it starts to move, a match begins.
    if (g.time === this.gameTime) this.still += dt;
    else { if (this.still > 0.3) this.fanfare = 3; this.still = 0; this.gameTime = g.time; }
    if (this.fanfare > 0) {
      this.fanfare -= dt;
      if (this.quiet || !this.bank.buffers[ID.newmatch].length) { /* wait until it can be heard */ } else { this.fanfare = 0; this.say('newmatch', l, 1, 1, true); }
    }

    this.wizards(g, now);
    this.ballsInFlight(g, now);
    for (const p of this.moving) this.follow(p, now, dt);
    this.fires(g, dt);
    this.rumble(now, dt);
    this.air(dt);
    this.flush(now);
    mx.update();
  }

  private wizards(g: Game, now: number) {
    for (let i = 0; i < 2; i++) {
      const w = g.wizards[i], f = this.flames[i];
      if (!w) continue;
      if (w.flaming) {
        if (this.flamed[i] === 0) { f.x = w.pos.x; f.y = w.pos.y + 1.4; f.z = w.pos.z; }
        this.flamed[i]++; f.until = now; f.own = i === this.me;
      } else {
        if (this.flamed[i] > 6) this.say('flame_stop', w.pos, 1, 1, i === this.me);
        this.flamed[i] = 0;
      }
      if (w.wet > this.wet[i] + 0.25 && w.alive) this.say('splash', w.pos, i === this.me ? 0.8 : 1, 1, i === this.me);
      this.wet[i] = w.wet;
    }
  }

  private ballsInFlight(g: Game, now: number) {
    for (const q of g.projectiles) {
      if (q.spell !== 'fireball') continue;
      const b = this.find(this.balls, q.id);
      if (!b) continue;
      const dx = q.p.x - this.lx, dy = q.p.y - this.ly, dz = q.p.z - this.lz, d = Math.hypot(dx, dy, dz) + 0.01;
      b.x = q.p.x; b.y = q.p.y; b.z = q.p.z; b.until = now; b.gain = q.owner === this.me ? 0.8 : 1.3;
      b.rate = 1 / (1 + (q.v.x * dx + q.v.y * dy + q.v.z * dz) / d / 150); // pitch drops as it flies past
    }
  }
  private find(list: Loop[], key: number): Loop | null {
    let idle: Loop | null = null;
    for (const p of list) { if (p.key === key) return p; if (p.until < 0) idle = p; }
    if (idle) { idle.key = key; idle.rate = 1; idle.own = false; }
    return idle;
  }
  /** Start, move, or fade a continuous sound. */
  private follow(p: Loop, now: number, dt: number) {
    const mx = this.mixer!;
    if (now > p.until || this.quiet) {
      if (p.v) { mx.release(p.v, 0.06); p.v = null; }
      if (now > p.until) { p.until = -1; p.key = -1; }
      return;
    }
    if (!p.v) { p.v = mx.play(p.id, p.x, p.y, p.z, p.gain, p.rate, p.own); if (!p.v) return; p.v.level /= p.gain; }
    mx.place(p.id, p.x, p.y, p.z, p.own);
    mx.steer(p.v, p.v.level * p.gain * mx.att, mx.pan, mx.cut, mx.wet);
    const r = p.v.src!.playbackRate;
    if (Math.abs(r.value - p.rate) > 0.01) r.value += (p.rate - r.value) * Math.min(1, dt * 25);
  }

  /** The burning village: two beds, left and right of you, a deep roar once much is alight, and snaps from real spots. */
  private fires(g: Game, dt: number) {
    this.fL = this.fR = this.fD = 0;
    g.structures.burning.forEach(this.addElement);
    for (const f of g.fires) this.addFire(f.p.x, f.p.y, f.p.z, 0.5);
    for (const w of g.wizards) if (w.alive && w.burn > 0) this.addFire(w.pos.x, w.pos.y + 1, w.pos.z, 0.5);
    const sum = this.fL + this.fR, loud = 1 - Math.exp(-0.42 * Math.sqrt(sum)), cut = sum > 0 ? 17000 / (1 + Math.pow(this.fD / sum / 20, 1.5)) : 8000;
    this.bed(0, 'fire_bed', sum > 0 ? loud * Math.sqrt(this.fL / sum) : 0, -0.7, cut);
    this.bed(1, 'fire_bed', sum > 0 ? loud * Math.sqrt(this.fR / sum) : 0, 0.7, cut);
    this.bed(2, 'blaze', 1 - Math.exp(-0.28 * Math.max(0, Math.sqrt(sum) - 1.2)), 0, 6000);
    if (sum > 0 && Math.random() < dt * 8 * loud) { TMP.x = this.fX; TMP.y = this.fY; TMP.z = this.fZ; this.say('pop', TMP, 0.4 + Math.random() * 0.9); }
  }
  private addElement = (e: Element) => this.addFire(e.center.x, e.center.y, e.center.z, 1);
  private addFire(x: number, y: number, z: number, size: number) {
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz, d = Math.hypot(dx, dy, dz) + 0.01, a = 6 / Math.max(6, d), w = size * a * a;
    const side = ((dx * this.rx + dz * this.rz) / d) * Math.min(1, d / 3);
    this.fL += w * (1 - side) * 0.5; this.fR += w * (1 + side) * 0.5; this.fD += w * d;
    if (Math.random() * (this.fL + this.fR) < w) { this.fX = x; this.fY = y; this.fZ = z; } // near ones are picked more often
  }
  private bed(i: number, name: SoundName, gain: number, pan: number, cut: number) {
    const mx = this.mixer!, v = this.beds[i];
    if (gain < 0.02 || this.quiet) { if (v) { mx.release(v, 0.25); this.beds[i] = null; } return; }
    if (!v) { const n = (this.beds[i] = mx.play(ID[name], 0, 0, 0, 1, i ? 1.03 : 0.98, true)); if (n) { n.vol!.gain.cancelScheduledValues(0); n.vol!.gain.value = 0; n.gNow = 0; } return; }
    mx.steer(v, v.level * gain, pan, cut, 0.08, 0.15);
  }

  /** Falling pieces come in bursts of dozens. They add up, and one rumble of the right size answers. */
  private rumble(now: number, dt: number) {
    if (this.fall > 13 && now - this.bigAt > 1.6) {
      TMP.x = this.fallX; TMP.y = this.fallY; TMP.z = this.fallZ;
      this.say('collapse_l', TMP, clamp(0.6 + this.fall * 0.01, 0.7, 1.15), clamp(1.12 - this.fall * 0.003, 0.85, 1.1));
      this.bigAt = this.fallAt = now; this.fall *= 0.15;
    } else if (this.fall > 3.5 && now - this.fallAt > 0.45 && now - this.bigAt > 0.7) {
      TMP.x = this.fallX; TMP.y = this.fallY; TMP.z = this.fallZ;
      this.say('collapse_s', TMP, clamp(0.45 + this.fall * 0.045, 0.5, 1.1), clamp(1.2 - this.fall * 0.02, 0.9, 1.2));
      this.fallAt = now; // keeps its sum, so a house that goes on falling still grows into the big one
    }
    this.fall *= Math.exp(-dt * 1.1);
  }

  private air(dt: number) {
    if (!this.wind && !this.quiet) this.wind = this.mixer!.play(ID.wind, 0, 0, 0, 1, 1, true);
    if ((this.birdIn -= dt) > 0) return;
    this.birdIn = 5 + Math.random() * 14;
    if (this.fL + this.fR > 4) return; // birds leave a burning village
    const a = Math.random() * Math.PI * 2, d = 25 + Math.random() * 20;
    TMP.x = this.lx + Math.cos(a) * d; TMP.y = 9; TMP.z = this.lz + Math.sin(a) * d;
    this.say('bird', TMP, 4); // placed far away, so the distance takes most of this back
  }
}
const TMP: V3 = { x: 0, y: 0, z: 0 };
