// Where everything stands. x and z in meters, yaw in degrees (0 = the model's front faces +Z).
import type { Level } from '../sim/game';
import { v3 } from '../sim/math';

const D = Math.PI / 180;
type Row = [asset: string, x: number, z: number, yaw?: number, y?: number];

const rows: Row[] = [
  ['house_a', -10, -8, 0], ['house_a', 9, -10, -20], ['house_a', 14, 8, -95],
  ['barrel', -5, -4], ['barrel', -4.2, -4.4], ['barrel', 5, 3], ['barrel', 5.9, 3.2],
];

export const LEVEL: Level = {
  half: 36,
  menu: { cam: { x: 0, y: 1.75, z: 12, yaw: 0, pitch: 0.03 }, blue: { x: -1.7, z: 7.4, yaw: Math.PI + 0.25 }, red: { x: 1.7, z: 7.4, yaw: Math.PI - 0.25 } },
  spawns: [
    { p: v3(0, 0.05, 20), yaw: 0 }, { p: v3(0, 0.05, -24), yaw: Math.PI }, { p: v3(-24, 0.05, 6), yaw: -Math.PI / 2 }, { p: v3(26, 0.05, -6), yaw: Math.PI / 2 },
  ],
  placements: rows.map(([asset, x, z, yaw = 0, y = 0]) => ({ asset, x, y, z, yaw: yaw * D })),
};
