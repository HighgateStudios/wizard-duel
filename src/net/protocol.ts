// What browser and match server say to each other. Control messages are JSON text, the match itself is binary.
import type { Kind } from '../sim/game';

/** Raise this whenever a message or the codec changes, so an old page is told to reload. */
export const PROTOCOL = 1;
export const SEND_EVERY = 3; // ticks between snapshots: 40 a second

export type Foe = 'bot' | 'friend' | 'away';
export type ClientMsg =
  | { t: 'peek'; code: string }
  | { t: 'create'; kind: Kind; here?: boolean; v: number; n: number } // here: do not send me to the shared server
  | { t: 'join'; code: string; token?: string; v: number; n: number }
  | { t: 'leave' }
  | { t: 'ping'; at: number };
export type ServerMsg =
  | { t: 'info'; code: string; state: 'open' | 'full' | 'gone'; kind?: Kind } // kind: the wizard that is free
  | { t: 'joined'; code: string; seat: number; token: string; foe: Foe; link: string | null }
  | { t: 'foe'; foe: Foe }
  | { t: 'no'; why: 'full' | 'gone' | 'busy' | 'idle' | 'old' | 'replaced' }
  | { t: 'moved'; port: number } // friends can only reach the shared server, so play there
  | { t: 'pong'; at: number; line?: number }; // line: round trip in ms, answered by the browser itself even while the page is busy
