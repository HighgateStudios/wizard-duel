// The opponent. Produces the same InputCmd a player would, and sees only what line of sight allows.
import type { GameEvent } from './events';
import type { Game, WizardState } from './game';
import { SPELLS } from './game';
import { clamp, dist, lerp, mad, Rng, sub, v3, wrapAngle, type V3 } from './math';
import { NavGrid, type NavNode } from './nav';
import { emptyCmd, MOVE, type InputCmd } from './pmove';

export class Bot {
  cmd: InputCmd = emptyCmd();
  nav: NavGrid;
  skill = 0.55; // 0..1: aim error, reaction, dodging
  mode: 'hunt' | 'fight' | 'quench' = 'hunt';
  private rng: Rng;
  private route: NavNode[] = [];
  private think = 0;
  private seenFor = 0; private lostFor = 9;
  private lastSeen: V3 | null = null;
  private strafe = 1; private strafeT = 0; private jumpT = 0; private holdFire = 0; private wantSpecial = 0;
  private errYaw = 0; private errPitch = 0; private errT = 0;
  private stuck = 0; private lastPos = v3();
  private yawV = 0; private pitchV = 0;

  constructor(private game: Game, private id: number, seed = 77, nav?: NavGrid) {
    this.rng = new Rng(seed);
    this.nav = nav ?? new NavGrid(game.brushes, game.level.half);
    this.cmd.yaw = game.wizards[id].yaw;
  }

  /** Show the bot what happened, so it plans around new holes and rubble. */
  observe(e: GameEvent) {
    this.nav.observe(e);
  }

  update(dt: number): InputCmd {
    const g = this.game, me = g.wizards[this.id], foe = g.foe(me), c = this.cmd;
    c.fire1 = c.fire2 = c.jump = false;
    if (!me.alive) { this.route = []; this.seenFor = 0; this.lastSeen = null; c.yaw = me.yaw; this.yawV = this.pitchV = 0; return c; }
    const eye = g.eye(me), d = dist(me.pos, foe.pos);
    const sees = foe.alive && d < 60 && (g.brushes.clear(eye, g.chest(foe)) || g.brushes.clear(eye, g.eye(foe)));
    if (sees) { this.seenFor += dt; this.lostFor = 0; this.lastSeen = { ...foe.pos }; } else { this.seenFor = 0; this.lostFor += dt; }

    // Aim error wanders, and shrinks the longer the target stays in view
    if ((this.errT -= dt) <= 0) { this.errT = this.rng.range(0.25, 0.6); const e = lerp(0.12, 0.035, this.skill) * (this.seenFor > 1.2 ? 0.7 : 1.35); this.errYaw = this.rng.range(-e, e); this.errPitch = this.rng.range(-e, e) * 0.5; }

    if ((this.think -= dt) <= 0) {
      this.think = this.rng.range(0.35, 0.6);
      this.nav.refresh(24);
      this.mode = sees ? 'fight' : 'hunt';
      // Out of sight for a while: it "hears" roughly where you are, so the hunt never stalls
      const goal = sees ? foe.pos : this.lostFor > 2.5 || !this.lastSeen ? v3(foe.pos.x + this.rng.range(-5, 5), foe.pos.y, foe.pos.z + this.rng.range(-5, 5)) : this.lastSeen;
      if (!foe.alive) this.route = this.nav.path(me.pos, v3(this.rng.range(-20, 20), 0, this.rng.range(-20, 20)));
      else if (!sees || d > 16) this.route = this.nav.path(me.pos, goal);
      this.wantSpecial = this.rng.next();
    }

    let wish = v3(), aim: V3 | null = null;
    if (this.mode === 'fight' && sees) {
      const keep = me.kind === 'red' ? [4.5, 9.5] : [8, 17];
      if ((this.strafeT -= dt) <= 0) { this.strafeT = this.rng.range(0.45, 1.3); if (this.rng.next() < 0.7) this.strafe *= -1; }
      const to = sub(foe.pos, me.pos), l = Math.hypot(to.x, to.z) || 1, fx = to.x / l, fz = to.z / l;
      const push = d > keep[1] ? 1 : d < keep[0] ? -0.9 : 0.15;
      wish = v3(fx * push - fz * this.strafe, 0, fz * push + fx * this.strafe);
      // Do not strafe into walls or off high ledges
      const probe = mad(v3(me.pos.x, me.pos.y + 0.95, me.pos.z), v3(wish.x, 0, wish.z), 1.1);
      if (g.brushes.trace(v3(me.pos.x, me.pos.y + 1.0, me.pos.z), probe, 0.3, 0.5, 0.3).frac < 0.8) { this.strafe *= -1; this.strafeT = 0.5; if (this.stuck > 0.4) wish = v3(fx, 0, fz); }
      if (d > keep[1] + 4 && this.route.length > 1) wish = this.follow(me);
      // Sidestep a wave that is coming this way, once it has been noticed
      for (const q of g.waves) if (q.owner !== me.id && q.gone > lerp(6, 1.5, this.skill)) {
        const r = sub(me.pos, q.p), along = r.x * q.dir.x + r.z * q.dir.z, across = r.z * q.dir.x - r.x * q.dir.z;
        if (along > -0.5 && along < 11 && Math.abs(across) < 3.2) { const k = across >= 0 ? 1 : -1; wish = v3(-q.dir.z * k, 0, q.dir.x * k); }
      }
      if ((this.jumpT -= dt) <= 0) { this.jumpT = this.rng.range(0.7, 2.2); c.jump = this.rng.next() < 0.35 + this.skill * 0.4; }
      // Lead the target; splash spells go for the feet
      const S = me.kind === 'red' ? SPELLS.fireball : SPELLS.bolt, tof = d / S.speed;
      const drop = foe.onGround ? 0 : -0.5 * MOVE.gravity * tof * tof;
      aim = v3(foe.pos.x + foe.vel.x * tof * 0.9, foe.pos.y + (me.kind === 'red' && foe.onGround ? 0.35 : 1.0) + (foe.onGround ? 0 : foe.vel.y * tof + drop), foe.pos.z + foe.vel.z * tof * 0.9);
    } else {
      wish = this.follow(me);
      const ahead = this.route[Math.min(3, this.route.length - 1)];
      if (ahead) aim = v3(ahead.x, ahead.y + 1.5, ahead.z);
      const fire = me.kind === 'blue' && this.lostFor > 0.8 ? this.nearFire(me) : null;
      if (fire) { this.mode = 'quench'; aim = fire; }
      else if (foe.alive && this.lostFor < 1.6 && this.lastSeen && this.seenFor === 0) aim = v3(this.lastSeen.x, this.lastSeen.y + 1, this.lastSeen.z); // keep watching the corner
    }

    // Turn like a hand on a mouse: a damped spring with a speed limit
    if (aim) {
      const t = sub(aim, eye), wy = Math.atan2(-t.x, -t.z) + this.errYaw, wp = Math.atan2(t.y, Math.hypot(t.x, t.z)) + this.errPitch;
      const k = lerp(70, 170, this.skill), damp = 2 * Math.sqrt(k) * 0.85, dy = wrapAngle(wy - c.yaw), dp = wp - c.pitch;
      this.yawV = clamp(this.yawV + (dy * k - this.yawV * damp) * dt, -11, 11);
      this.pitchV = clamp(this.pitchV + (dp * k - this.pitchV * damp) * dt, -7, 7);
      c.yaw += this.yawV * dt; c.pitch = clamp(c.pitch + this.pitchV * dt, -1.4, 1.4);
      const on = Math.abs(dy) < 0.09 && Math.abs(dp) < 0.09;
      this.holdFire -= dt;
      if (this.mode === 'fight' && sees && this.seenFor > lerp(0.5, 0.2, this.skill)) {
        const flame = me.kind === 'red' && d < SPELLS.flame.range - 0.8 && me.mana > (me.flaming ? 3 : 35) && foe.wet < 0.5;
        const wave = me.kind === 'blue' && me.mana >= SPELLS.wave.mana && d < 14 && Math.abs(foe.pos.y - me.pos.y) < 1.5 && (this.wantSpecial < 0.16 || me.burn > 0.4 || (d < 4 && this.wantSpecial < 0.5));
        if (flame && Math.abs(dy) < 0.3) c.fire2 = true;
        else if (wave && Math.abs(dy) < 0.15) c.fire2 = true;
        else if (on && this.holdFire <= 0) { c.fire1 = true; if (this.rng.next() < 0.12) this.holdFire = this.rng.range(0.25, 0.8); }
      } else if (this.mode === 'quench' && on) c.fire1 = true;
      else if (me.kind === 'red' && foe.alive && foe.pos.y > me.pos.y + 2 && this.lostFor > 1.5 && d < 24) { // you are hiding up high: burn the building down
        const up = sub(v3(foe.pos.x, foe.pos.y - 0.4, foe.pos.z), eye);
        c.yaw += wrapAngle(Math.atan2(-up.x, -up.z) - c.yaw) * dt * 6; c.pitch += (Math.atan2(up.y, Math.hypot(up.x, up.z)) - c.pitch) * dt * 6;
        c.fire1 = true;
      }
    }
    if (me.kind === 'blue' && me.burn > 0.8 && me.mana >= SPELLS.wave.mana) c.fire2 = true;

    // World-space wish to forward and side input
    const wl = Math.hypot(wish.x, wish.z);
    if (wl > 0.01) { const sx = Math.sin(c.yaw), cx = Math.cos(c.yaw); c.fwd = (-wish.x * sx - wish.z * cx) / wl; c.side = (wish.x * cx - wish.z * sx) / wl; } else c.fwd = c.side = 0;
    c.sprint = this.mode === 'hunt' && c.fwd > 0.6;

    // Unstick: hop, then shoot whatever is in the way
    const moved = Math.hypot(me.pos.x - this.lastPos.x, me.pos.z - this.lastPos.z) / Math.max(dt, 1e-4);
    this.lastPos = { ...me.pos };
    this.stuck = wl > 0.01 && moved < 1.2 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 0.35) c.jump = Math.floor(this.stuck * 5) % 2 === 0;
    if (this.stuck > 1.6) { c.fire1 = true; this.strafe *= this.rng.next() < 0.02 ? -1 : 1; if (this.stuck > 3) { this.think = 0; this.stuck = 1; } }
    return c;
  }

  private follow(me: WizardState): V3 {
    while (this.route.length > 1 && Math.hypot(this.route[0].x - me.pos.x, this.route[0].z - me.pos.z) < 0.75) this.route.shift();
    if (this.route.length > 1) { // skip a waypoint that is already behind us
      const [a, b] = this.route;
      if (Math.hypot(b.x - me.pos.x, b.z - me.pos.z) < Math.hypot(a.x - b.x, a.z - b.z) && Math.abs(a.y - me.pos.y) < 0.6) this.route.shift();
    }
    const n = this.route[0];
    if (!n) return v3();
    if (n.y > me.pos.y + 0.55 && me.onGround) this.cmd.jump = Math.floor(this.game.time * 6) % 2 === 0;
    return v3(n.x - me.pos.x, 0, n.z - me.pos.z);
  }

  private nearFire(me: WizardState): V3 | null {
    let best: V3 | null = null, bd = 13;
    for (const e of this.game.structures.burning) { const d = dist(e.center, me.pos); if (d < bd && this.game.brushes.trace(this.game.eye(me), e.center).brush?.owner === e) { bd = d; best = e.center; } }
    return best;
  }
}
