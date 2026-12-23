// Player movement: a port of Quake 3's bg_pmove.c, in meters (1 m = 40 Quake units), plus a sprint.
// Air acceleration is limited by the speed ALONG the wish direction, not total speed. That one rule is what makes
// strafe jumping work: turn while strafing in the air and you keep gaining.
import type { BrushWorld } from './brush';
import { clamp, dot, type V3 } from './math';

export const MOVE = {
  run: 7.2, sprint: 9.0, airWish: 7.8, gravity: 20, jump: 6.75, friction: 6, stop: 2.5, accel: 10, airAccel: 1.0, softCap: 15, step: 0.46,
  walkNormal: 0.69, overclip: 1.001, half: { x: 0.36, y: 0.875, z: 0.36 }, eye: 1.58,
};

/** One frame of input. A local player, a bot, or a remote server can all produce this. */
export interface InputCmd {
  yaw: number; pitch: number; fwd: number; side: number; jump: boolean; sprint: boolean; fire1: boolean; fire2: boolean;
  seq?: number;  // remote players: number of this input
  view?: number; // remote players: the tick their screen showed the opponent at
}
export const emptyCmd = (): InputCmd => ({ yaw: 0, pitch: 0, fwd: 0, side: 0, jump: false, sprint: false, fire1: false, fire2: false });

/** The part of a wizard that movement reads and writes. Plain data, safe to serialize. */
export interface MoveState { pos: V3; vel: V3; onGround: boolean; jumpHeld: boolean; sprinting: boolean; knock: number; canSprint: boolean }
export interface MoveResult { jumped: boolean; landed: number; groundOwner: unknown; stepped: number }

function clipVel(v: V3, n: V3, over: number) {
  let b = dot(v, n);
  b = b < 0 ? b * over : b / over;
  v.x -= n.x * b; v.y -= n.y * b; v.z -= n.z * b;
}

export function pmove(w: BrushWorld, s: MoveState, cmd: InputCmd, dt: number): MoveResult {
  const H = MOVE.half, res: MoveResult = { jumped: false, landed: 0, groundOwner: null, stepped: 0 };
  // Work with the box center; state stores the feet.
  const p: V3 = { x: s.pos.x, y: s.pos.y + H.y, z: s.pos.z }, v = s.vel;
  const trace = (a: V3, b: V3) => w.trace(a, b, H.x, H.y, H.z);

  if (!cmd.jump) s.jumpHeld = false;
  s.knock = Math.max(0, s.knock - dt);
  s.sprinting = cmd.sprint && s.canSprint && cmd.fwd > 0;

  // Stuck (something rebuilt or fell into us): nudge out.
  if (trace(p, p).startSolid) {
    outer: for (const r of [0.05, 0.15, 0.3, 0.6, 1.0])
      for (const [x, y, z] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0.7, 0, 0.7], [-0.7, 0, 0.7], [0.7, 0, -0.7], [-0.7, 0, -0.7], [0, -1, 0]]) {
        const q = { x: p.x + x * r, y: p.y + y * r, z: p.z + z * r };
        if (!trace(q, q).startSolid) { p.x = q.x; p.y = q.y; p.z = q.z; break outer; }
      }
  }

  // Ground check
  let groundN: V3 | null = null, walking = false;
  const ground = () => {
    const t = trace(p, { x: p.x, y: p.y - 0.012, z: p.z });
    groundN = null; walking = false;
    if (t.frac === 1 || t.startSolid) return;
    if (v.y > 0 && dot(v, t.normal) > 0.25) return; // kicked off
    groundN = t.normal;
    walking = t.normal.y >= MOVE.walkNormal;
    if (walking) res.groundOwner = t.brush?.owner ?? null;
  };
  /** Touching down. The ground stops the fall; otherwise the slope rule below would turn it into a bounce or a free boost. */
  const touchDown = (was: boolean) => {
    if (!walking || was) return;
    res.landed = Math.max(0.01, res.landed, -v.y);
    if (dot(v, groundN!) < 0) clipVel(v, groundN!, 1);
  };
  ground();
  touchDown(s.onGround);

  // Jump: must be released between jumps, but may be pressed in the air to fire on landing.
  if (walking && cmd.jump && !s.jumpHeld) {
    s.jumpHeld = true; groundN = null; walking = false;
    v.y = MOVE.jump;
    res.jumped = true;
  }

  // Friction
  const speed = walking ? Math.hypot(v.x, v.z) : Math.hypot(v.x, v.y, v.z);
  if (walking && s.knock <= 0) {
    if (speed < 0.03) { v.x = 0; v.z = 0; } else {
      const drop = Math.max(speed, MOVE.stop) * MOVE.friction * dt, k = Math.max(0, speed - drop) / speed;
      v.x *= k; v.y *= k; v.z *= k;
    }
  }

  // Wish direction
  const sy = Math.sin(cmd.yaw), cy = Math.cos(cmd.yaw);
  const f = clamp(cmd.fwd, -1, 1), r = clamp(cmd.side, -1, 1);
  const wd: V3 = { x: -sy * f + cy * r, y: 0, z: -cy * f - sy * r };
  const wl = Math.hypot(wd.x, wd.z);
  if (wl > 0) { wd.x /= wl; wd.z /= wl; }
  const wishSpeed = Math.min(1, wl) * (s.sprinting ? MOVE.sprint : MOVE.run);

  const accelerate = (dir: V3, wish: number, accel: number) => {
    const add = wish - dot(v, dir);
    if (add <= 0) return;
    const a = Math.min(accel * dt * wish, add);
    v.x += a * dir.x; v.y += a * dir.y; v.z += a * dir.z;
  };

  if (walking) {
    const n = groundN! as V3;
    const d = { ...wd };
    clipVel(d, n, MOVE.overclip);
    const l = Math.hypot(d.x, d.y, d.z);
    if (l > 1e-5) { d.x /= l; d.y /= l; d.z /= l; }
    accelerate(d, wishSpeed, s.knock > 0 ? MOVE.airAccel : MOVE.accel);
    // Follow slopes without losing speed
    const sp = Math.hypot(v.x, v.y, v.z);
    clipVel(v, n, MOVE.overclip);
    const sp2 = Math.hypot(v.x, v.y, v.z);
    if (sp2 > 1e-5 && s.knock <= 0) { const k = sp / sp2; v.x *= k; v.y *= k; v.z *= k; }
    if (v.x || v.z) res.stepped = stepSlide(false);
  } else {
    // Gains taper off above softCap so a perfect run stays playable in a 70 m village.
    const fast = Math.hypot(v.x, v.z) / MOVE.softCap, ease = fast > 1 ? Math.max(0, 1 - (fast - 1) * 2.2) : 1;
    accelerate(wd, Math.min(wishSpeed, MOVE.airWish), MOVE.airAccel * (dot(v, wd) > 0 ? ease : 1));
    if (groundN) clipVel(v, groundN, MOVE.overclip);
    res.stepped = stepSlide(true);
  }

  const before = walking;
  ground();
  touchDown(before || s.onGround);
  s.onGround = walking;
  s.pos.x = p.x; s.pos.y = p.y - H.y; s.pos.z = p.z;
  return res;

  /** PM_SlideMove: move, clipping against up to five planes. `e` is the velocity after the full gravity step. */
  function slide(gravity: boolean): boolean {
    let left = dt, bump = 0;
    const e: V3 = { ...v };
    if (gravity) {
      e.y -= MOVE.gravity * dt;
      v.y = (v.y + e.y) / 2;
      if (groundN) clipVel(v, groundN, MOVE.overclip);
    }
    const planes: V3[] = [];
    if (groundN) planes.push(groundN);
    const sp = Math.hypot(v.x, v.y, v.z);
    if (sp > 1e-6) planes.push({ x: v.x / sp, y: v.y / sp, z: v.z / sp });
    for (; bump < 4; bump++) {
      const t = trace(p, { x: p.x + v.x * left, y: p.y + v.y * left, z: p.z + v.z * left });
      if (t.allSolid) { v.y = 0; return true; }
      if (t.frac > 0) { p.x = t.end.x; p.y = t.end.y; p.z = t.end.z; }
      if (t.frac === 1) break;
      left -= left * t.frac;
      if (planes.length >= 5) { v.x = v.y = v.z = 0; return true; }
      if (planes.some((q) => dot(t.normal, q) > 0.99)) { v.x += t.normal.x * 0.025; v.y += t.normal.y * 0.025; v.z += t.normal.z * 0.025; continue; }
      planes.push(t.normal);
      for (let i = 0; i < planes.length; i++) {
        if (dot(v, planes[i]) >= 0.0025) continue;
        const c = { ...v }, ec = { ...e };
        clipVel(c, planes[i], MOVE.overclip);
        clipVel(ec, planes[i], MOVE.overclip);
        for (let j = 0; j < planes.length; j++) {
          if (j === i || dot(c, planes[j]) >= 0.0025) continue;
          clipVel(c, planes[j], MOVE.overclip);
          clipVel(ec, planes[j], MOVE.overclip);
          if (dot(c, planes[i]) >= 0) continue;
          const A = planes[i], B = planes[j]; // slide along the crease
          let dx = A.y * B.z - A.z * B.y, dy = A.z * B.x - A.x * B.z, dz = A.x * B.y - A.y * B.x;
          const l = Math.hypot(dx, dy, dz) || 1;
          dx /= l; dy /= l; dz /= l;
          const m = dx * v.x + dy * v.y + dz * v.z, em = dx * e.x + dy * e.y + dz * e.z;
          c.x = dx * m; c.y = dy * m; c.z = dz * m;
          ec.x = dx * em; ec.y = dy * em; ec.z = dz * em;
          for (let k = 0; k < planes.length; k++) if (k !== i && k !== j && dot(c, planes[k]) < 0.0025) { v.x = v.y = v.z = 0; return true; }
        }
        v.x = c.x; v.y = c.y; v.z = c.z;
        e.x = ec.x; e.y = ec.y; e.z = ec.z;
        break;
      }
    }
    if (gravity) { v.x = e.x; v.y = e.y; v.z = e.z; }
    return bump !== 0;
  }

  function stepSlide(gravity: boolean): number {
    const p0 = { ...p }, v0 = { ...v };
    if (!slide(gravity)) {
      if (!gravity) { // walking: stay glued to stairs and slopes going down
        const d = trace(p, { x: p.x, y: p.y - MOVE.step, z: p.z });
        if (d.frac < 1 && !d.startSolid && d.normal.y >= MOVE.walkNormal) { p.y = d.end.y; }
      }
      return 0;
    }
    const down = trace(p0, { x: p0.x, y: p0.y - MOVE.step, z: p0.z });
    if (v0.y > 0 && (down.frac === 1 || down.normal.y < MOVE.walkNormal)) return 0; // never step up while rising in open air
    const pA = { ...p }, vA = { ...v };
    const up = trace(p0, { x: p0.x, y: p0.y + MOVE.step, z: p0.z });
    if (up.allSolid) return 0;
    const h = up.end.y - p0.y;
    p.x = up.end.x; p.y = up.end.y; p.z = up.end.z;
    v.x = v0.x; v.y = v0.y; v.z = v0.z;
    slide(gravity);
    const back = trace(p, { x: p.x, y: p.y - h, z: p.z });
    if (!back.allSolid) { p.x = back.end.x; p.y = back.end.y; p.z = back.end.z; }
    if (back.frac < 1) {
      if (back.normal.y < MOVE.walkNormal) { p.x = pA.x; p.y = pA.y; p.z = pA.z; v.x = vA.x; v.y = vA.y; v.z = vA.z; return 0; }
      clipVel(v, back.normal, MOVE.overclip);
    }
    // Keep whichever attempt got further
    const dA = (pA.x - p0.x) ** 2 + (pA.z - p0.z) ** 2, dB = (p.x - p0.x) ** 2 + (p.z - p0.z) ** 2;
    if (dA >= dB) { p.x = pA.x; p.y = pA.y; p.z = pA.z; v.x = vA.x; v.y = vA.y; v.z = vA.z; return 0; }
    return Math.max(0, p.y - p0.y);
  }
}
