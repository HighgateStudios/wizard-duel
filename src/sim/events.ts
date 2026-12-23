// Everything the simulation tells the outside world (rendering, sound, HUD, or a network layer).
import type { V3 } from './math';
export type Spell = 'bolt' | 'wave' | 'fireball' | 'flame';
export type GameEvent =
  | { t: 'cast'; who: number; spell: Spell; p: V3; dir: V3 }
  | { t: 'impact'; spell: Spell; p: V3; n: V3; surf: string | null; who: number }
  | { t: 'flame'; who: number; from: V3; to: V3; hit: boolean }
  | { t: 'wave'; id: number; p: V3; dir: V3; end: boolean }
  | { t: 'break'; p: V3; at: V3; mat: string; size: number; fire: boolean }
  | { t: 'collapse'; p: V3; mat: string; size: number }
  | { t: 'thud'; p: V3; mat: string; speed: number; size: number }
  | { t: 'ignite'; p: V3; mat: string }
  | { t: 'burnout'; p: V3; mat: string; size: number }
  | { t: 'steam'; p: V3; amount: number }
  | { t: 'groundfire'; p: V3; out: boolean }
  | { t: 'jump'; who: number; p: V3 }
  | { t: 'respawn'; who: number; p: V3; yaw: number }
  | { t: 'land'; who: number; p: V3; speed: number }
  | { t: 'step'; who: number; p: V3 }
  | { t: 'hurt'; who: number; by: number; amount: number; p: V3; kind: Spell | 'burn' | 'debris'; dir: V3 }
  | { t: 'die'; who: number; by: number; p: V3; kind: Spell | 'burn' | 'debris'; vel: V3 }
  | { t: 'empty'; who: number }
  | { t: 'match'; winner: number }
  | { t: 'reset' };
