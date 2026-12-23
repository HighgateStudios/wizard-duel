// One duel on the server: two seats, each played by a person or by the bot. Runs the same rules as the browser.
import { randomBytes } from 'node:crypto';
import { Recorder, Writer, type NetCmd } from '../src/net/codec';
import { SEND_EVERY, type Foe, type ServerMsg } from '../src/net/protocol';
import { Bot } from '../src/sim/bot';
import { Game, TICK, type Kind } from '../src/sim/game';
import { NavGrid } from '../src/sim/nav';
import type { InputCmd } from '../src/sim/pmove';
import type { StructureDef } from '../src/sim/structures';
import { LEVEL } from '../src/world/layout';

const BURST = 42;          // ticks of input that may run at once after a hiccup (0.35 s: one lost packet on a slow line)
const HOLD = 60;           // seconds a seat waits for someone whose connection dropped
const BOT_AFTER = 2.5;     // seconds until the bot fills in for them
const IDLE_LIMIT = 600;    // seconds without touching a key before a seat is given up
const SLOW = 256 * 1024;   // unsent bytes at which a client is skipped until it catches up

/** What a match needs from a connection. */
export interface Peer { send(m: ServerMsg | Uint8Array): void; readonly backlog: number }

/** A village ready to play in. Building one takes a quarter of a second, so the server makes them all before anyone arrives. */
export class Stage {
  game = new Game(LEVEL); rec: Recorder; routes: NavGrid;
  constructor(defs: Map<string, StructureDef>) {
    this.game.build(defs);
    this.game.drain();
    this.rec = new Recorder(this.game);
    this.rec.take([], false);
    this.routes = new NavGrid(this.game.brushes, LEVEL.half);
  }
}

class Seat {
  peer: Peer | null = null; token = ''; bot: Bot | null = null;
  queue: NetCmd[] = []; credit = 0; ack = 0; dry = 0; last: InputCmd | null = null;
  gone = 0;          // seconds since the connection dropped
  touched = 0;       // match time of the last real input
  fresh = true;      // next snapshot has to describe the whole village
  constructor(public id: number, public kind: Kind) {}
  /** Taken by a person, even if their connection is down right now. */
  get held() { return this.token !== ''; }
  get foe(): Foe { return this.peer ? 'friend' : this.held ? 'away' : 'bot'; }
}

export class Match {
  code = Array.from(randomBytes(10), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  seats = [new Seat(0, 'blue'), new Seat(1, 'red')];
  empty = 0; // seconds without anyone here
  game: Game;
  private rec: Recorder;
  private nav: NavGrid; // kept up to date even without a bot, so that one can step in at any moment

  constructor(public stage: Stage) {
    this.game = stage.game; this.rec = stage.rec;
    this.nav = stage.routes.clone();
    this.game.restart();
  }

  get people() { return this.seats.filter((s) => s.held).length; }
  free(): Seat | null { return this.seats.find((s) => !s.held) ?? null; }

  sit(seat: Seat, peer: Peer, link: string | null) {
    const back = seat.held;
    if (!back) seat.token = randomBytes(18).toString('base64url');
    seat.peer?.send({ t: 'no', why: 'replaced' }); // the same player opened the match in another tab
    Object.assign(seat, { peer, bot: null, queue: [], credit: 0, ack: 0, dry: 0, last: null, gone: 0, fresh: true, touched: this.game.time });
    const other = this.seats[1 - seat.id];
    if (!back) this.game.restart(); // a new opponent means a new match
    peer.send({ t: 'joined', code: this.code, seat: seat.id, token: seat.token, foe: other.foe, link });
    other.peer?.send({ t: 'foe', foe: 'friend' });
  }

  /** The connection closed. The seat stays reserved for a while unless they chose to leave. */
  drop(peer: Peer, left: boolean) {
    const s = this.seats.find((k) => k.peer === peer);
    if (!s) return;
    s.peer = null; s.gone = 0; s.queue = [];
    if (left) s.token = '';
    this.seats[1 - s.id].peer?.send({ t: 'foe', foe: s.foe });
  }

  input(peer: Peer, cmds: NetCmd[]) {
    const s = this.seats.find((k) => k.peer === peer);
    if (!s) return;
    for (const c of cmds) {
      if (c.seq <= (s.queue.at(-1)?.seq ?? s.ack)) continue;
      if (!s.last || c.fwd || c.side || c.jump || c.fire1 || c.fire2 || c.yaw !== s.last.yaw || c.pitch !== s.last.pitch) s.touched = this.game.time;
      s.last = c;
      s.queue.push(c);
    }
    // More than the clock allows: they were cut off for a moment. Skip the stale part instead of lagging behind for good.
    if (s.queue.length > BURST + 10) s.ack = s.queue.splice(0, s.queue.length - 6).at(-1)!.seq;
  }

  /** Inputs to run for one seat this tick. Every input runs exactly once, in order, so what the player saw is what happens. */
  private inputs(s: Seat): InputCmd[] {
    s.credit = Math.min(BURST, s.credit + 1.03);
    const out: InputCmd[] = [];
    while (s.queue.length && s.credit >= 1) { const c = s.queue.shift()!; s.credit--; s.ack = c.seq; out.push(c); }
    if (out.length) { s.dry = 0; return out; }
    if (++s.dry <= BURST) return out; // probably on its way
    s.credit = Math.max(0, s.credit - 1);
    return this.still(s);
  }
  private still(s: Seat): InputCmd[] { const w = this.game.wizards[s.id]; return [{ yaw: w.yaw, pitch: w.pitch, fwd: 0, side: 0, jump: false, sprint: false, fire1: false, fire2: false }]; }

  step() {
    const g = this.game;
    for (const s of this.seats) {
      if (s.peer) { if (g.time - s.touched > IDLE_LIMIT) { const p = s.peer; p.send({ t: 'no', why: 'idle' }); this.drop(p, true); } }
      else if (s.held && (s.gone += TICK) > HOLD) { s.token = ''; this.seats[1 - s.id].peer?.send({ t: 'foe', foe: 'bot' }); }
      if (!s.peer && !s.bot && (!s.held || s.gone > BOT_AFTER)) s.bot = new Bot(g, s.id, 77 + g.tick, this.nav);
    }
    if (this.seats.every((s) => !s.bot)) this.nav.refresh(2);
    // The bot waits politely until the other player has touched a key
    g.step(this.seats.map((s, i) => (!s.bot ? this.inputs(s) : this.seats[1 - i].peer && !this.seats[1 - i].last ? this.still(s) : s.bot.update(TICK))));
    this.empty = this.seats.some((s) => s.peer) ? 0 : this.empty + TICK;
    if (g.tick % SEND_EVERY === 0) this.flush();
  }

  private flush() {
    const g = this.game, events = g.drain();
    for (const e of events) {
      if (e.t !== 'reset') { this.nav.observe(e); continue; }
      this.nav = this.stage.routes.clone();
      for (const s of this.seats) if (s.bot) s.bot = new Bot(g, s.id, 77 + g.tick, this.nav);
    }
    for (const s of this.seats) if (s.peer && s.peer.backlog > SLOW) s.fresh = true;
    const ready = this.seats.filter((s) => s.peer && s.peer.backlog <= SLOW), { changes, whole } = this.rec.take(events, ready.some((s) => s.fresh));
    for (const s of ready) {
      const w = new Writer();
      w.u32(g.tick); w.u32(s.ack);
      w.bytes(s.fresh ? whole! : changes);
      s.fresh = false;
      s.peer!.send(w.done());
    }
  }
}
