// Placeholder: replaced by the synthesized sound set.
import type { GameEvent } from '../sim/events';
import type { Game } from '../sim/game';
export interface Listener { x: number; y: number; z: number; yaw: number }
export class Sfx {
  muted = false;
  unlock() {}
  event(_e: GameEvent, _me: number, _g: Game) {}
  update(_dt: number, _l: Listener, _g: Game) {}
}
