// The whole duel, with no rendering in it. Feed it one InputCmd per wizard per tick and read the state back.
// Three places run it: the browser (solo, against the bot), the match server (server/), and the browser again as a
// `mirror` of that server, where only the player's own wizard moves ahead of what the server has confirmed.
import { BrushWorld } from './brush';
import { DebrisWorld } from './debris';
import type { GameEvent, Spell } from './events';
import { add, clamp, copy, cross, dist, dot, len, lookDir, mad, norm, Rng, scale, sub, v3, type V3 } from './math';
import { MOVE, pmove, type InputCmd, type MoveState } from './pmove';
import { StructureWorld, type Element, type Placement, type Structure, type StructureDef } from './structures';

export type Kind = 'blue' | 'red';
export const TICK = 1 / 120;
export const WIN_SCORE = 7;
export const RESPAWN = 3;

/** Complete state of one wizard. Plain data: this is what a server would send. */
export interface WizardState extends MoveState {
  id: number; kind: Kind; yaw: number; pitch: number; hp: number; mana: number; alive: boolean; respawnIn: number;
  cool1: number; cool2: number; castAge: number; castSpell: Spell; flaming: boolean; burn: number; wet: number; sinceHurt: number; score: number; stride: number; shield: number;
  ticks: number; // inputs run so far
}
export interface Projectile { id: number; owner: number; spell: 'bolt' | 'fireball'; p: V3; prev: V3; v: V3; age: number; seq: number /* input that cast it */ }
export interface Wave { id: number; owner: number; p: V3; prev: V3; dir: V3; gone: number; energy: number; hit: Set<number>; hitWizard: boolean; onFire: Map<number, boolean> }
export interface GroundFire { id: number; p: V3; age: number; life: number; r: number }

export const SPELLS = {
  bolt: { speed: 46, cool: 0.38, direct: 12, splash: 6, radius: 1.5 },
  fireball: { speed: 34, cool: 0.8, direct: 14, splash: 46, radius: 3.7 },
  wave: { speed: 15, cool: 1.1, mana: 46, damage: 11, range: 21, half: 2.3 },
  flame: { range: 9.5, manaPerSec: 24, damage: 1.9, tick: 0.05 },
};

const TRAIL = 32;    // ticks of wizard positions kept, about a quarter of a second
const MAX_NUDGE = 8; // ticks a remote player's projectile may start ahead

type Mark = { x: number; z: number; yaw: number };
export interface Level { half: number; spawns: { p: V3; yaw: number }[]; placements: Placement[]; menu: { cam: { x: number; y: number; z: number; yaw: number; pitch: number }; blue: Mark; red: Mark } }

export class Game {
  brushes = new BrushWorld();
  events: GameEvent[] = [];
  /** What loose pieces report. A match server leaves this to the clients, which move their own copies. */
  debrisEvent: ((e: GameEvent) => void) | null = (e) => this.events.push(e);
  debris = new DebrisWorld((e) => this.debrisEvent?.(e));
  /** True in a browser that follows a match server. */
  mirror = false;
  rng = new Rng(1234);
  structures = new StructureWorld(this.brushes, this.debris, (e) => this.events.push(e), this.rng);
  wizards: WizardState[];
  projectiles: Projectile[] = [];
  waves: Wave[] = [];
  fires: GroundFire[] = [];
  time = 0;
  over = 0; // seconds left on the victory screen
  winner = -1;
  tick = 0;
  private replaying = false;
  private trail: V3[][] = [[], []]; // where each wizard was lately
  private nextId = 1;
  private flameT = 0;

  constructor(public level: Level, kinds: [Kind, Kind] = ['blue', 'red']) {
    this.wizards = kinds.map((kind, id) => ({
      id, kind, pos: v3(), vel: v3(), yaw: 0, pitch: 0, onGround: false, jumpHeld: false, sprinting: false, knock: 0, canSprint: true, hp: 100, mana: 100, alive: true,
      respawnIn: 0, cool1: 0, cool2: 0, castAge: 9, castSpell: kind === 'blue' ? 'bolt' : 'fireball', flaming: false, burn: 0, wet: 0, sinceHurt: 9, score: 0, stride: 0, shield: 0, ticks: 0,
    }));
  }

  build(defs: Map<string, StructureDef>) {
    const B = this.level.half;
    this.debris.init(B + 20);
    this.brushes.addBox(v3(-200, -4, -200), v3(200, 0, 200), 'ground');
    for (const [a, b] of [[v3(-200, -4, B), v3(200, 60, 200)], [v3(-200, -4, -200), v3(200, 60, -B)], [v3(B, -4, -200), v3(200, 60, 200)], [v3(-200, -4, -200), v3(-B, 60, 200)]]) this.brushes.addBox(a, b, 'limit');
    for (const p of this.level.placements) {
      const d = defs.get(p.asset);
      if (d) this.structures.add(d, p); else console.warn(`layout uses unknown structure "${p.asset}"`);
    }
    this.structures.finish();
    this.wizards.forEach((w) => this.spawn(w));
  }

  eye(w: WizardState): V3 { return v3(w.pos.x, w.pos.y + MOVE.eye, w.pos.z); }
  chest(w: WizardState): V3 { return v3(w.pos.x, w.pos.y + 1.05, w.pos.z); }
  foe(w: WizardState) { return this.wizards[1 - w.id]; }

  spawn(w: WizardState) {
    const other = this.foe(w), s = this.level.spawns;
    // Farthest spawns from the opponent, with a little variety, and never inside something.
    const ok = s.filter((q) => { const c = v3(q.p.x, q.p.y + 0.9, q.p.z); return !this.brushes.trace(c, c, MOVE.half.x, MOVE.half.y, MOVE.half.z).startSolid; });
    const ranked = (ok.length ? ok : s).slice().sort((a, b) => dist(b.p, other.pos) - dist(a.p, other.pos));
    const pick = this.time === 0 ? s[w.id % s.length] : ranked[Math.floor(this.rng.next() * Math.min(3, ranked.length))];
    Object.assign(w, { pos: copy(pick.p), vel: v3(), yaw: pick.yaw, pitch: 0, hp: 100, mana: 100, alive: true, respawnIn: 0, burn: 0, wet: 0, cool1: 0.3, cool2: 0.3, castAge: 9, knock: 0, sinceHurt: 9, flaming: false, shield: 1.2 });
    this.events.push({ t: 'respawn', who: w.id, p: copy(w.pos), yaw: w.yaw });
  }

  /** Advance by one tick (1/120 s). A remote player's inputs arrive unevenly, so theirs is a list: none, one, or several to catch up. */
  step(cmds: (InputCmd | InputCmd[])[]) {
    const dt = TICK;
    this.time += dt;
    this.tick++;
    if (this.over > 0) { this.over -= dt; if (this.over <= 0) this.restart(); }
    this.wizards.forEach((w, i) => { const c = cmds[i]; if (Array.isArray(c)) for (const k of c) this.wizard(w, k, dt); else this.wizard(w, c, dt); });
    this.wizards.forEach((w, i) => { this.trail[i][this.tick % TRAIL] = copy(w.pos); });
    this.moveProjectiles(dt);
    if (this.tick % 2 === 0) {
      const d2 = dt * 2;
      this.moveWaves(d2);
      this.groundFires(d2);
      this.structures.step(d2);
      this.debris.step(this.wizards);
      this.crush();
    }
  }

  /** Mirror only: run one of our own inputs ahead of the server. `again` repeats one the server has not confirmed yet, without effects. */
  predict(w: WizardState, cmd: InputCmd, again: boolean) {
    const events = this.events;
    if (again) this.events = [];
    this.replaying = again;
    this.wizard(w, cmd, TICK);
    this.replaying = false;
    this.events = events;
  }

  /** Where a wizard stood when the tick `view` was on the shooter's screen. */
  private seen(w: WizardState, view?: number): V3 {
    const at = view === undefined ? undefined : this.trail[w.id][clamp(view, this.tick - TRAIL + 1, this.tick - 1) % TRAIL];
    return at && dist(at, w.pos) < 4 ? v3(at.x, at.y + 1.05, at.z) : this.chest(w);
  }

  restart() {
    this.over = 0; this.winner = -1;
    this.structures.resetAll();
    this.debris.clear();
    this.projectiles = []; this.waves = []; this.fires = [];
    this.wizards.forEach((w) => { w.score = 0; });
    this.wizards.forEach((w) => this.spawn(w));
    this.events.push({ t: 'reset' });
  }

  // ------------------------------------------------------------ wizards

  private wizard(w: WizardState, cmd: InputCmd, dt: number) {
    w.ticks++;
    w.castAge += dt; w.sinceHurt += dt;
    w.cool1 = Math.max(0, w.cool1 - dt); w.cool2 = Math.max(0, w.cool2 - dt);
    w.shield = Math.max(0, w.shield - dt); w.wet = Math.max(0, w.wet - dt * 0.24);
    if (!w.alive) {
      w.flaming = false;
      const idle = { ...cmd, fwd: 0, side: 0, jump: false, sprint: false };
      pmove(this.brushes, w, idle, dt);
      if (this.mirror) w.respawnIn = Math.max(0, w.respawnIn - dt);
      else if (this.over <= 0 && (w.respawnIn -= dt) <= 0) this.spawn(w);
      return;
    }
    w.yaw = cmd.yaw; w.pitch = clamp(cmd.pitch, -1.54, 1.54);
    w.canSprint = w.castAge > 0.35 && !w.flaming; // casting breaks a sprint
    const r = pmove(this.brushes, w, cmd, dt);
    if (r.jumped) this.events.push({ t: 'jump', who: w.id, p: copy(w.pos) });
    if (r.landed > 3) this.events.push({ t: 'land', who: w.id, p: copy(w.pos), speed: r.landed });
    if (w.onGround) {
      w.stride += Math.hypot(w.vel.x, w.vel.z) * dt;
      if (w.stride > 2.3) { w.stride = 0; this.events.push({ t: 'step', who: w.id, p: copy(w.pos) }); }
    }
    if (w.pos.y < -10 && !this.mirror) this.hurt(w, w.id, 999, 'debris', v3());
    w.mana = Math.min(100, w.mana + dt * (w.flaming ? 0 : 13));
    if (w.sinceHurt > 6) w.hp = Math.min(100, w.hp + dt * 6);
    // Standing in or beside fire
    if (w.ticks % 12 === 0 && !this.mirror) {
      let near = 0;
      this.structures.within(v3(w.pos.x, w.pos.y + 0.5, w.pos.z), 0.75, (e) => { if (e.burning) near = 1; });
      for (const f of this.fires) if (dist(f.p, w.pos) < f.r + 0.3) near = 1;
      if (near && w.wet < 0.35) w.burn = Math.max(w.burn, w.kind === 'red' ? 0.6 : 1.4);
    }
    if (w.burn > 0 && !this.mirror) {
      if (w.wet > 0.35) { this.events.push({ t: 'steam', p: this.chest(w), amount: 0.6 }); w.burn = 0; }
      else { w.burn -= dt; if (w.ticks % 30 === 0) this.hurt(w, this.lastBurner(w), w.kind === 'red' ? 1 : 2, 'burn', v3()); }
    }
    if (this.over > 0 || !w.alive) { w.flaming = false; return; }
    this.cast(w, cmd, dt);
  }

  private burner = [-1, -1];
  private lastBurner(w: WizardState) { return this.burner[w.id] >= 0 ? this.burner[w.id] : 1 - w.id; }

  /** Where spells leave the staff, and the direction that converges on the crosshair. */
  muzzle(w: WizardState): { from: V3; dir: V3 } {
    const eye = this.eye(w), look = lookDir(w.yaw, w.pitch), right = v3(Math.cos(w.yaw), 0, -Math.sin(w.yaw)), up = cross(right, look);
    let from = add(add(mad(eye, look, 0.75), scale(right, 0.30)), scale(up, -0.14));
    if (!this.brushes.clear(eye, from)) from = mad(eye, look, 0.1);
    const t = this.brushes.trace(eye, mad(eye, look, 120));
    const aim = dist(t.end, eye) < 2 ? mad(eye, look, 12) : t.end;
    return { from, dir: norm(sub(aim, from)) };
  }

  private cast(w: WizardState, cmd: InputCmd, dt: number) {
    const wasFlaming = w.flaming;
    w.flaming = false;
    if (w.kind === 'blue') {
      if (cmd.fire2 && w.cool2 <= 0) {
        if (w.mana >= SPELLS.wave.mana) {
          w.mana -= SPELLS.wave.mana; w.cool2 = SPELLS.wave.cool; w.cool1 = Math.max(w.cool1, 0.35);
          w.castAge = 0; w.castSpell = 'wave';
          if (this.replaying) return;
          const d = lookDir(w.yaw, 0), start = mad(v3(w.pos.x, w.pos.y, w.pos.z), d, 1.4);
          if (!this.mirror) this.waves.push({ id: this.nextId++, owner: w.id, p: start, prev: copy(start), dir: d, gone: 0, energy: 100, hit: new Set(), hitWizard: false, onFire: new Map() });
          // The splash puts the caster out, but does not leave them fireproof
          if (w.burn > 0) { w.burn = 0; this.events.push({ t: 'steam', p: this.chest(w), amount: 0.8 }); }
          w.wet = Math.max(w.wet, 0.3);
          this.events.push({ t: 'cast', who: w.id, spell: 'wave', p: this.muzzle(w).from, dir: d });
          return;
        }
        w.cool2 = 0.4;
        this.events.push({ t: 'empty', who: w.id });
      }
      if (cmd.fire1 && w.cool1 <= 0) this.shoot(w, 'bolt', cmd);
    } else {
      if (cmd.fire2 && (w.mana > (wasFlaming ? 1 : 12))) {
        w.flaming = true;
        w.castAge = 0; w.castSpell = 'flame';
        w.mana = Math.max(0, w.mana - SPELLS.flame.manaPerSec * dt);
        if (this.replaying) return;
        if (!wasFlaming) { this.events.push({ t: 'cast', who: w.id, spell: 'flame', p: this.muzzle(w).from, dir: lookDir(w.yaw, w.pitch) }); this.flameT = 0; }
        if ((this.flameT -= dt) <= 0) { this.flameT = SPELLS.flame.tick; this.flameTick(w, cmd); }
        return;
      }
      if (cmd.fire2 && !wasFlaming && w.cool2 <= 0) { w.cool2 = 0.5; this.events.push({ t: 'empty', who: w.id }); }
      if (cmd.fire1 && w.cool1 <= 0) this.shoot(w, 'fireball', cmd);
    }
  }

  private shoot(w: WizardState, spell: 'bolt' | 'fireball', cmd: InputCmd) {
    const S = SPELLS[spell];
    w.cool1 = S.cool; w.castAge = 0; w.castSpell = spell;
    if (this.replaying) return;
    const { from, dir } = this.muzzle(w), v = scale(dir, S.speed);
    this.events.push({ t: 'cast', who: w.id, spell, p: copy(from), dir });
    // A remote player cast this a moment ago: start it where it would be by now, so they need not aim ahead of their own lag
    let p = from;
    const late = cmd.view === undefined ? 0 : clamp(this.tick - cmd.view, 0, MAX_NUDGE), foe = this.foe(w);
    if (late > 0) {
      const to = mad(from, v, late * TICK), t = this.brushes.trace(from, to, 0.17, 0.17, 0.17);
      if (t.frac === 1 && !t.startSolid && !(foe.alive && segBox(from, to, foe, 0.17))) p = to;
    }
    this.projectiles.push({ id: this.mirror ? -this.nextId++ : this.nextId++, owner: w.id, spell, p, prev: copy(p), v, age: 0, seq: cmd.seq ?? 0 });
  }

  private flameTick(w: WizardState, cmd: InputCmd) {
    const { from, dir } = this.muzzle(w), F = SPELLS.flame;
    const j = norm(add(dir, v3(this.rng.range(-0.07, 0.07), this.rng.range(-0.05, 0.05), this.rng.range(-0.07, 0.07))));
    let to = mad(from, j, F.range), hit = false;
    // Water walls stop fire
    for (const wv of this.waves) {
      const k = segPoint(from, to, add(wv.p, v3(0, 0.9, 0)));
      if (k.d < 1.9) { to = k.p; if (!this.mirror) this.events.push({ t: 'steam', p: copy(to), amount: 0.6 }); wv.energy -= 6; }
    }
    const t = this.brushes.trace(from, to, 0.12, 0.12, 0.12);
    if (t.frac < 1) { to = t.end; hit = true; }
    this.events.push({ t: 'flame', who: w.id, from: copy(from), to: copy(to), hit });
    if (this.mirror) return;
    const foe = this.foe(w);
    if (foe.alive && segPoint(from, to, this.seen(foe, cmd.view)).d < 0.95 && this.brushes.clear(this.eye(w), this.chest(foe))) {
      if (foe.wet < 0.35) { foe.burn = Math.max(foe.burn, 2.4); this.burner[foe.id] = w.id; }
      this.hurt(foe, w.id, F.damage * (foe.wet > 0.35 ? 0.5 : 1), 'flame', scale(dir, 0.25));
    }
    if (hit) {
      this.structures.heatAround(to, 1.15, 0.19);
      this.debris.shove(to, 1.2, 0.6, undefined, 0, 0.25);
      if (t.normal.y > 0.7) this.addFire(to, 0.75, 4.5);
    } else this.structures.heatAround(to, 0.7, 0.08);
  }

  addFire(p: V3, r: number, life: number) {
    for (const f of this.fires) if (dist(f.p, p) < 0.95) { f.age = Math.min(f.age, f.life * 0.25); return; }
    if (this.fires.length >= 28) this.fires.shift();
    this.fires.push({ id: this.nextId++, p: copy(p), age: 0, life: life * this.rng.range(0.8, 1.25), r });
    this.events.push({ t: 'groundfire', p: copy(p), out: false });
  }

  private groundFires(dt: number) {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.age += dt;
      if (this.tick % 24 === 0) this.structures.heatAround(f.p, 0.9, 0.055);
      if (f.age > f.life) this.fires.splice(i, 1);
    }
  }

  /** Put out ground fire near p. */
  private quench(p: V3, r: number) {
    for (let i = this.fires.length - 1; i >= 0; i--) if (dist(this.fires[i].p, p) < r + 0.4) {
      this.events.push({ t: 'steam', p: copy(this.fires[i].p), amount: 0.8 }, { t: 'groundfire', p: copy(this.fires[i].p), out: true });
      this.fires.splice(i, 1);
    }
  }

  private moveProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const q = this.projectiles[i];
      if (!q) continue;
      q.age += dt; q.prev = copy(q.p);
      const next = mad(q.p, q.v, dt), r = q.spell === 'bolt' ? 0.12 : 0.17;
      const foe = this.wizards.find((w) => w.alive && (w.id !== q.owner) && segBox(q.p, next, w, r));
      const t = this.brushes.trace(q.p, next, r, r, r);
      // Fire meets water in the air: both vanish in a burst of steam
      const other = this.projectiles.find((o) => o.owner !== q.owner && o.spell !== q.spell && dist(o.p, q.p) < 0.95);
      const wv = q.spell === 'fireball' ? this.waves.find((k) => k.owner !== q.owner && dist(add(k.p, v3(0, 1, 0)), q.p) < 2.0) : undefined;
      if (other || wv) {
        this.events.push({ t: 'steam', p: copy(q.p), amount: 2.5 });
        this.projectiles = this.projectiles.filter((o) => o !== q && o !== other);
        if (wv) wv.energy -= 45;
        i = Math.min(i, this.projectiles.length);
        continue;
      }
      if (foe) { this.projectiles.splice(i, 1); this.burst(q, segBox(q.p, next, foe, r) as V3, scale(norm(q.v), -1), foe, null); continue; }
      if (t.frac < 1 || t.startSolid) {
        this.projectiles.splice(i, 1);
        const owner = t.brush?.owner;
        if (owner !== 'limit') this.burst(q, t.end, t.normal, null, typeof owner === 'object' && owner ? (owner as Element).def.mat : 'ground');
        continue;
      }
      q.p = next;
      if (q.age > 4) this.projectiles.splice(i, 1);
    }
  }

  private burst(q: Projectile, p: V3, n: V3, direct: WizardState | null, surf: string | null) {
    const S = SPELLS[q.spell], dir = norm(q.v);
    this.events.push({ t: 'impact', spell: q.spell, p: copy(p), n: copy(n), surf, who: q.owner });
    if (direct) this.hurt(direct, q.owner, S.direct, q.spell, scale(dir, q.spell === 'bolt' ? 2.6 : 3));
    if (q.spell === 'fireball') {
      this.explode(p, q.owner, S.radius, S.splash, 12.5, 'fireball');
      this.structures.blast(p, 2.3, 64, 8.5, scale(dir, 0.7));
      this.structures.heatAround(p, 2.7, 1.0);
      this.structures.heatAround(p, 1.3, 1.9); // whatever it lands on catches, even solid timber
      this.debris.shove(p, 4.2, 9, undefined, 0, 0.7);
      if (n.y > 0.7) this.addFire(p, 0.8, 5);
    } else {
      this.explode(p, q.owner, S.radius, S.splash, 5.2, 'bolt');
      this.structures.blast(mad(p, n, -0.05), 1.0, 17, 6.5, dir);
      this.structures.douse(p, 1.9, 0.75);
      this.debris.shove(p, 2.2, 6.5, dir, 0.7);
      this.quench(p, 1.5);
      for (const w of this.wizards) if (dist(this.chest(w), p) < 1.9) w.wet = Math.min(1, w.wet + 0.3);
    }
  }

  /** Splash damage and knockback, with rocket-jump style self push at reduced damage. */
  private explode(p: V3, owner: number, radius: number, damage: number, knock: number, kind: Spell) {
    for (const w of this.wizards) {
      if (!w.alive) continue;
      const c = v3(clamp(p.x, w.pos.x - 0.36, w.pos.x + 0.36), clamp(p.y, w.pos.y, w.pos.y + 1.75), clamp(p.z, w.pos.z - 0.36, w.pos.z + 0.36));
      const d = dist(c, p);
      if (d > radius) continue;
      if (!this.brushes.clear(mad(p, norm(sub(this.chest(w), p)), 0.08), this.chest(w)) && !this.brushes.clear(add(p, v3(0, 0.15, 0)), this.eye(w))) continue;
      const f = 1 - d / radius, away = norm(add(sub(v3(w.pos.x, w.pos.y + 1.1, w.pos.z), p), v3(0, 0.35, 0)));
      const self = w.id === owner;
      if (kind === 'fireball' && !self && w.wet < 0.35) { w.burn = Math.max(w.burn, 1.6); this.burner[w.id] = owner; }
      this.hurt(w, owner, damage * f * (self ? 0.45 : 1), kind, scale(away, knock * f));
    }
  }

  private moveWaves(dt: number) {
    const W = SPELLS.wave;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const q = this.waves[i], side = v3(-q.dir.z, 0, q.dir.x);
      q.prev = copy(q.p);
      const next = mad(q.p, q.dir, W.speed * dt);
      const g = this.brushes.trace(add(next, v3(0, 1.1, 0)), add(next, v3(0, -3, 0)), 0.2, 0.05, 0.2);
      next.y = g.startSolid ? q.p.y : Math.max(g.end.y - 0.05, q.p.y - 11 * dt);
      q.gone += W.speed * dt;
      let end = q.gone > W.range || q.energy <= 0;
      // A building that is on fire when the wave arrives gets the water, not the force: you can save it
      const onFire = (st: Structure) => {
        let b = q.onFire.get(st.id);
        if (b === undefined) q.onFire.set(st.id, b = st.els.some((k) => k.burning));
        return b;
      };
      if (this.tick % 6 === 0) this.structures.within(add(next, v3(0, 1, 0)), W.half + 1.2, (e) => { onFire(e.st); });
      // Hit what stands in the way, once each
      const power = clamp(1.25 - q.gone / W.range * 0.6, 0.5, 1.2);
      for (const o of [-0.72, 0, 0.72]) {
        const s = add(mad(next, side, o * W.half), v3(0, 0.85, 0));
        this.structures.within(s, 0.95, (e) => {
          if (q.hit.has(e.gid)) return;
          q.hit.add(e.gid);
          this.structures.damage(e, 56 * power * (onFire(e.st) ? 0.15 : 1), s, 1.5, 7.5, q.dir);
        });
      }
      const block = this.brushes.trace(add(q.p, v3(0, 0.95, 0)), add(next, v3(0, 0.95, 0)), 0.3, 0.4, 0.3);
      const surge = block.frac < 1 && block.normal.y < 0.6;
      if (surge) end = true;
      if (this.tick % 6 === 0) {
        this.structures.douse(add(next, v3(0, 1, 0)), W.half + 0.6, 0.8);
        this.quench(next, W.half);
        this.debris.shove(add(next, v3(0, 0.6, 0)), W.half + 0.4, 5, q.dir, 0.5);
      }
      for (const w of this.wizards) {
        if (w.id === q.owner || !w.alive || q.hitWizard) continue;
        const r = sub(w.pos, next), along = dot(r, q.dir), across = Math.abs(dot(r, side));
        if (Math.abs(along) < 1.3 && across < W.half + 0.25 && r.y > -1.6 && r.y < 2.1) {
          q.hitWizard = true;
          w.wet = 1; w.knock = 0.3;
          this.hurt(w, q.owner, W.damage * power, 'wave', add(scale(q.dir, 12.5 * power), v3(0, 6, 0)));
        }
      }
      q.p = next;
      this.events.push({ t: 'wave', id: q.id, p: copy(next), dir: q.dir, end });
      if (end) {
        this.waves.splice(i, 1);
        this.structures.douse(add(next, v3(0, 1, 0)), 3, 0.7);
        // Against a wall it shoots up and comes down over the roof
        if (surge) for (const [up, on] of [[3.2, 0.8], [5.4, 2.2]]) this.structures.douse(add(mad(next, q.dir, on), v3(0, up, 0)), 3.3, 0.8);
        this.events.push({ t: 'impact', spell: 'wave', p: add(next, v3(0, 0.5, 0)), n: scale(q.dir, -1), surf: surge ? 'wall' : null, who: q.owner });
      }
    }
  }

  /** Falling pieces hurt. */
  private crush() {
    for (const d of this.debris.list) {
      if (d.speed < 5.5 || d.size < 0.8 || d.age < 0.12) continue;
      for (const w of this.wizards) if (w.alive && w.sinceHurt > 0.25 && Math.hypot(d.pos.x - w.pos.x, d.pos.z - w.pos.z) < 0.55 + d.size * 0.2 && d.pos.y > w.pos.y + 0.6 && d.pos.y < w.pos.y + 2.2)
        this.hurt(w, 1 - w.id, clamp(d.speed * d.size * 0.5, 2, 12), 'debris', v3(0, -1, 0));
    }
  }

  hurt(w: WizardState, by: number, amount: number, kind: Spell | 'burn' | 'debris', push: V3) {
    if (!w.alive) return;
    w.vel.x += push.x; w.vel.y += push.y; w.vel.z += push.z;
    if (len(push) > 5) w.knock = Math.max(w.knock, 0.12);
    if (w.shield > 0 || this.over > 0) return;
    w.hp -= amount;
    w.sinceHurt = 0;
    this.events.push({ t: 'hurt', who: w.id, by, amount, p: this.chest(w), kind, dir: norm(push) });
    if (w.hp > 0) return;
    w.hp = 0; w.alive = false; w.respawnIn = RESPAWN; w.burn = 0; w.flaming = false;
    this.events.push({ t: 'die', who: w.id, by, p: copy(w.pos), kind, vel: copy(w.vel) });
    if (by === w.id) w.score = Math.max(0, w.score - 1); else this.wizards[by].score++;
    const top = this.wizards.find((k) => k.score >= WIN_SCORE);
    if (top) { this.winner = top.id; this.over = 7; this.events.push({ t: 'match', winner: top.id }); }
  }

  drain(): GameEvent[] { const e = this.events; this.events = []; return e; }
}

/** Closest point on segment ab to p. */
function segPoint(a: V3, b: V3, p: V3) {
  const d = sub(b, a), t = clamp(dot(sub(p, a), d) / Math.max(1e-6, dot(d, d)), 0, 1), q = mad(a, d, t);
  return { p: q, d: dist(q, p), t };
}
/** Segment against a wizard's box grown by r. Returns the entry point or null. */
function segBox(a: V3, b: V3, w: WizardState, r: number): V3 | null {
  let t0 = 0, t1 = 1;
  const lo = [w.pos.x - 0.42 - r, w.pos.y - r, w.pos.z - 0.42 - r], hi = [w.pos.x + 0.42 + r, w.pos.y + 1.9 + r, w.pos.z + 0.42 + r], A = [a.x, a.y, a.z], D = [b.x - a.x, b.y - a.y, b.z - a.z];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(D[i]) < 1e-9) { if (A[i] < lo[i] || A[i] > hi[i]) return null; continue; }
    let u = (lo[i] - A[i]) / D[i], v = (hi[i] - A[i]) / D[i];
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return null;
  }
  return mad(a, sub(b, a), t0);
}
