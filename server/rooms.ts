// Every running match, and who is allowed into which. Speaks over any WebSocket from the `ws` library.
import type { WebSocket } from 'ws';
import { readInputs } from '../src/net/codec';
import { PROTOCOL, type ClientMsg, type ServerMsg } from '../src/net/protocol';
import { DebrisWorld } from '../src/sim/debris';
import { TICK } from '../src/sim/game';
import type { StructureDef } from '../src/sim/structures';
import { AssetLib } from '../src/world/assets';
import { LEVEL } from '../src/world/layout';
import { Match, Stage, type Peer } from './match';

const MAX_MATCHES = 4;       // each costs about 7% of a processor core
const MAX_SOCKETS = 40;
const LINGER = 90;           // seconds an empty match is kept, so a reload or a dropped connection is no loss
const MAX_PER_SECOND = 400;  // messages from one connection. A player sends about 60, or 240 on a very fast screen

export interface RoomsOptions {
  read: (path: string) => Promise<ArrayBuffer>;
  /** Address friends can use, when the game is shared on the internet. */
  link?: () => string | null;
  /** How many matches can run at once. */
  matches?: number;
  /** Port of the shared server, when this one cannot be reached by friends. */
  moved?: () => number | null;
}

export class Rooms {
  matches = new Map<string, Match>();
  sockets = new Set<WebSocket>();
  /** Longest single tick of all matches together in ms, and how many ticks were given up because of overload. */
  stats = { worst: 0, skipped: 0 };
  private stages: Stage[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private next = 0;
  private elements: number;

  private constructor(private defs: Map<string, StructureDef>, private opt: RoomsOptions) {
    for (let i = 0; i < (opt.matches ?? MAX_MATCHES); i++) this.stages.push(new Stage(defs));
    this.elements = this.stages[0].game.structures.elements.length;
  }
  static async open(opt: RoomsOptions) {
    const lib = new AssetLib(opt.read);
    await Promise.all([lib.loadAll([...new Set(LEVEL.placements.map((p) => p.asset))]), DebrisWorld.ready()]);
    const rooms = new Rooms(new Map([...lib.structures].map(([k, v]) => [k, v.def])), opt);
    // Let two bots play for ten seconds, so that Node has compiled the rules before the first players arrive
    const stage = rooms.stages[0], m = new Match(stage);
    for (let i = 0; i < 10 / TICK; i++) m.step();
    stage.game.restart();
    return rooms;
  }
  close() { if (this.timer) clearTimeout(this.timer); this.timer = null; this.sockets.forEach((s) => s.close(1001)); this.matches.clear(); }

  accept(ws: WebSocket) {
    if (this.sockets.size >= MAX_SOCKETS) { ws.close(1013); return; }
    this.sockets.add(ws);
    let match: Match | null = null, count = 0, since = performance.now(), asked = 0, line: number | undefined;
    const say = (m: ServerMsg) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    const peer: Peer = { get backlog() { return ws.bufferedAmount; }, send(m) { if (ws.readyState === 1) { if (m instanceof Uint8Array) ws.send(m, { binary: true }); else say(m); } if ('t' in m && m.t === 'no') match = null; } };
    const leave = (left: boolean) => { match?.drop(peer, left); match = null; };
    ws.on('close', () => { this.sockets.delete(ws); leave(false); });
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => { if (asked) line = Math.round((performance.now() - asked) * 10) / 10; asked = 0; });
    ws.on('message', (data: Buffer, binary: boolean) => {
      const now = performance.now();
      if (now - since > 1000) { since = now; count = 0; }
      if (++count > MAX_PER_SECOND) { ws.close(1008); return; }
      if (binary) { const cmds = readInputs(data); if (cmds) match?.input(peer, cmds); else ws.close(1008); return; }
      let m: ClientMsg;
      try { m = JSON.parse(data.toString()); } catch { ws.close(1008); return; }
      switch (m?.t) {
        case 'ping': say({ t: 'pong', at: Number(m.at), line }); if (!asked || now - asked > 10000) { asked = now; ws.ping(); } break;
        case 'peek': { const r = this.matches.get(String(m.code)), s = r?.free(); say({ t: 'info', code: String(m.code).slice(0, 20), state: !r ? 'gone' : s ? 'open' : 'full', kind: s?.kind }); break; }
        case 'leave': leave(true); break;
        case 'create': {
          const port = (!m.here && this.opt.moved?.()) || null;
          if (port) { say({ t: 'moved', port }); break; }
          if (m.v !== PROTOCOL || m.n !== this.elements) { say({ t: 'no', why: 'old' }); break; }
          leave(true);
          if (!this.stages.length) this.sweep(0); // nobody is in those
          const stage = this.stages.pop();
          if (!stage) { say({ t: 'no', why: 'busy' }); break; }
          match = new Match(stage);
          this.matches.set(match.code, match);
          match.sit(match.seats[m.kind === 'red' ? 1 : 0], peer, this.opt.link?.() ?? null);
          this.run();
          break;
        }
        case 'join': {
          if (m.v !== PROTOCOL || m.n !== this.elements) { say({ t: 'no', why: 'old' }); break; }
          const r = this.matches.get(String(m.code)), seat = r && ((m.token && r.seats.find((s) => s.held && s.token === m.token)) || r.free());
          leave(true);
          if (!r || !seat) { say({ t: 'no', why: r ? 'full' : 'gone' }); break; }
          match = r;
          r.sit(seat, peer, this.opt.link?.() ?? null);
          break;
        }
        default: ws.close(1008);
      }
    });
  }

  /** One tick. If a match breaks, it ends, and the others go on. */
  private step(m: Match) {
    try { m.step(); } catch (e) {
      console.error('A match failed and was ended:', e);
      for (const s of m.seats) s.peer?.send({ t: 'no', why: 'gone' });
      this.matches.delete(m.code);
      this.stages.push(new Stage(this.defs)); // the old village may be half changed
    }
  }

  /** Close matches nobody has been in for `after` seconds. */
  private sweep(after: number) { for (const [code, m] of this.matches) if (m.empty > after) { this.matches.delete(code); this.stages.push(m.stage); } }

  private run() {
    if (this.timer) return;
    this.next = performance.now();
    const turn = () => {
      const t0 = performance.now();
      let n = 0;
      while (this.next <= t0 && n < 30) { const t = performance.now(); for (const m of this.matches.values()) this.step(m); this.stats.worst = Math.max(this.stats.worst, performance.now() - t); this.next += TICK * 1000; n++; }
      if (this.next <= t0) { this.stats.skipped += Math.ceil((t0 - this.next) / (TICK * 1000)); this.next = t0; } // too far behind to make up
      this.sweep(LINGER);
      if (!this.matches.size) { this.timer = null; return; }
      this.timer = setTimeout(turn, 3);
    };
    turn();
  }
}
