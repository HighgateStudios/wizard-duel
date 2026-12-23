// Where everything stands. x and z in meters, yaw in degrees.
//   +X is east, +Z is south. yaw 0 = the model's front faces south, 90 = east, 180 = north, -90 = west.
// Keep streets and the square in step with ROADS and PLAZA in assets/models/ground.py.
import type { Level } from '../sim/game';
import { v3 } from '../sim/math';

const D = Math.PI / 180;
type Row = [asset: string, x: number, z: number, yaw?: number, y?: number];

const WALL_Z = -30; // center line of the town wall: 2.2 m thick, walk at 3.6 m, village side faces south
const EDGE = 34;    // field walls around the other three sides

const run = (asset: string, from: number, to: number, pitch: number, at: (t: number) => [number, number, number]): Row[] => {
  const out: Row[] = [];
  for (let t = from + pitch / 2; t < to; t += pitch) out.push([asset, ...at(t)]);
  return out;
};

const rows: Row[] = [
  // ---- north: gate, wall with a walk on top, a tower at each end, two stairs up
  ['gate', 0, WALL_Z],
  ...run('wall_a', 4, 28, 4, (x) => [x, WALL_Z, 0]).map((r, i): Row => [i % 3 === 1 ? 'wall_b' : 'wall_a', r[1], r[2], 0]),
  ...run('wall_a', 4, 28, 4, (x) => [-x, WALL_Z, 0]).map((r, i): Row => [i % 3 === 1 ? 'wall_b' : 'wall_a', r[1], r[2], 0]),
  ['tower', 30.5, WALL_Z], ['tower', -30.5, WALL_Z],
  ['stairs', 13, WALL_Z + 1.92], ['stairs', -13, WALL_Z + 1.92, 180],
  // ---- field walls on the other sides
  ...run('fieldwall', -30.3, 33.8, 4, (z) => [EDGE, z, 90]), ...run('fieldwall', -30.3, 33.8, 4, (z) => [-EDGE, z, 90]), // from beside the towers to the south wall
  ...run('fieldwall', -34, 34, 4, (x) => [x, EDGE, 0]),

  // ---- houses around the square
  ['house_b', 11.2, -10.8, -32], ['house_a', -11.2, -10.6, 38], ['house_e', -17.2, -5.6, 84],
  ['house_d', -12.4, 9.8, 128], ['house_a', 11.6, 10.6, -138],
  // second row and the edges
  ['house_a', -9.6, -20.6, 4], ['house_e', 8.6, -20.8, -4], ['house_c', 23.6, 11.4, -84],
  ['house_a', -23.4, 13.6, 112], ['house_e', 21.5, -8.4, -92],

  // ---- the square
  ['well', 0.4, -1.2, 12],
  ['stall_a', -6.9, -2.6, 66], ['stall_b', 7.0, -3.4, -70], ['stall_c', 6.6, 5.2, -128], ['stall_a', -6.4, 5.4, 132],
  ['signpost', 2.9, 9.4, 20], ['lantern', -3.6, -9.4, 20], ['lantern', 3.7, -9.8, -15], ['lantern', -9.4, 3.2, 90], ['lantern', 10.2, 1.9, -90], ['lantern', 2.8, 17.6, 180],
  ['table', 5.0, -9.0, -24], ['barrel', 7.0, -7.4], ['barrel', 7.7, -6.9], ['barrel', -4.9, -7.7], ['barrel', -8.9, -4.9],
  ['sacks', -8.7, -0.4, 60], ['sacks', 8.7, 6.5, -120], ['crate', 8.6, -1.0, 14], ['crate', -4.9, 7.3, 30], ['barrel', 4.9, 7.0], ['cart', -4.2, 12.9, 152],

  // ---- ways up onto the roofs
  ['crates', -15.3, -11.9, 38], ['crates', 15.2, 7.4, -138], ['crates', -13.5, -18.7, 4], ['hay', -20.0, 10.6, 24], ['crates', 4.9, -18.3, -4],

  // ---- yards, alleys, and cover on the streets
  ['cart', 16.6, 2.6, 76], ['hay', 18.4, 17.2, 10], ['hay', 26.6, 18.4, 70], ['hay', 19.6, 5.8, -20], ['trough', -8.0, 13.6, 128], ['woodpile', -17.2, 13.4, 40],
  ['woodpile', -13.9, -24.0, 0], ['barrel', -5.9, -17.2], ['barrel', -5.4, -18.0], ['crate', 4.4, -14.2, 25], ['barrel', 3.9, -15.4], ['crate', -4.0, -24.8, 8], ['sacks', 4.4, -25.9, -30],
  ['crate', 23.8, -24.6, 40], ['crates', 25.8, -14.6, 12], ['barrel', 24.8, -4.4], ['barrel', 25.5, -3.6], ['crate', -25.6, -3.6, 20], ['cart', -25.2, -14.8, -62], ['hay', -20.6, -14.6, 14],
  ['barrel', -13.6, 1.0], ['barrel', 15.2, -2.8], ['crate', 17.5, -3.0, 30], ['trough', 5.4, 15.6, -80], ['crates', -2.6, 21.4, 10], ['barrel', 3.6, 23.6], ['sacks', 7.0, 21.2, 40],
  ['table', -9.6, 22.4, 24], ['woodpile', 14.4, 23.6, 170], ['cart', 25.8, 25.0, 34],
  // gardens
  ['fence', -14.4, 18.6, 0], ['fence', -11.4, 18.6, 0], ['fence', -15.9, 20.1, 90], ['fence', -15.9, 23.1, 90], ['fence', 9.8, 17.2, 0], ['fence', 12.8, 17.2, 0], ['fence', 8.3, 18.9, 90],
  ['fence', -27.0, -8.0, 90], ['fence', -27.0, -11.0, 90], ['fence', 26.6, -9.0, 90], ['fence', 26.6, -6.0, 90], ['fence', 18.6, -15.4, 0], ['fence', 21.6, -15.4, 0], ['fence', -20.0, -18.6, 0], ['fence', -23.0, -18.6, 0],
  ['bush', -17.4, 19.6], ['bush', -13.0, 26.4], ['bush', 10.6, 15.6], ['bush', 28.8, -10.6], ['bush', -28.4, -9.4], ['bush', 21.4, -17.6], ['bush', -22.4, -20.2], ['bush', 30.6, 3.8], ['bush', -30.8, 4.6], ['bush', -4.6, 30.8], ['bush', 7.0, 31.0],
  ['tree_a', 17.2, 28.2, 40], ['tree_a', -20.4, 26.6, 200], ['tree_a', 29.6, -18.8, 90], ['tree_a', -29.4, -20.0, 10], ['tree_a', 17.2, -18.0, 130],
  ['tree_b', 30.4, 28.4], ['tree_b', 27.8, 30.6, 70], ['tree_b', -30.2, 29.2, 50], ['tree_b', -30.0, 19.6, 120], ['tree_b', 30.6, 4.0 + 5, 20], ['tree_a', -30.0, -0.8, 160], ['tree_b', -6.4, 28.4, 10],
];

const spawn = (x: number, z: number) => ({ p: v3(x, 0.05, z), yaw: Math.atan2(x, z) }); // facing the well

export const LEVEL: Level = {
  half: 35,
  menu: { cam: { x: 0, y: 1.75, z: 12, yaw: 0, pitch: 0.03 }, blue: { x: -1.12, z: 7.4, yaw: Math.PI + 0.12 }, red: { x: 1.12, z: 7.4, yaw: Math.PI - 0.12 } },
  spawns: [spawn(0.5, 27), spawn(0.5, -23), spawn(-28, 5), spawn(29, 0.5), spawn(-25, -25.5), spawn(24, 21.5), spawn(26.5, -25.5), spawn(-26, 21)],
  placements: rows.map(([asset, x, z, yaw = 0, y = 0]) => ({ asset, x, y, z, yaw: yaw * D })),
};
