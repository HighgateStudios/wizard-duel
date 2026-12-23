// Quake-style collision: the world is a set of convex brushes, and movement is a swept axis-aligned box traced
// against their planes. This gives exact surface normals, which strafe jumping and wall sliding depend on.
import { Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import type { V3 } from './math';

const EPS = 0.004;

export interface Brush {
  id: number;
  planes: Float32Array; // nx, ny, nz, d per plane, outward normals
  min: V3; max: V3;
  owner: unknown;
  stamp: number;
}
/** Hull shape in its own space: face planes plus unique edge directions (needed for box traces). */
export interface HullShape { planes: number[]; edges: number[]; points: Float32Array }

export function hullShape(points: Float32Array): HullShape {
  const pts: Vector3[] = [];
  for (let i = 0; i < points.length; i += 3) pts.push(new Vector3(points[i], points[i + 1], points[i + 2]));
  const hull = new ConvexHull().setFromPoints(pts);
  const planes: number[] = [], edges: number[] = [];
  for (const f of hull.faces) {
    const n = f.normal, d = f.constant;
    let dup = false;
    for (let i = 0; i < planes.length && !dup; i += 4) dup = planes[i] * n.x + planes[i + 1] * n.y + planes[i + 2] * n.z > 0.9994 && Math.abs(planes[i + 3] - d) < 0.006;
    if (!dup) planes.push(n.x, n.y, n.z, d);
    let e = f.edge;
    do {
      const twin = e.twin;
      if (twin && twin.face.normal.dot(n) < 0.9994) {
        const a = e.tail()!.point, b = e.head().point, v = new Vector3().subVectors(b, a);
        if (v.lengthSq() > 1e-6) {
          v.normalize();
          let same = false;
          for (let i = 0; i < edges.length && !same; i += 3) same = Math.abs(edges[i] * v.x + edges[i + 1] * v.y + edges[i + 2] * v.z) > 0.998;
          if (!same) edges.push(v.x, v.y, v.z);
        }
      }
      e = e.next;
    } while (e !== f.edge);
  }
  return { planes, edges, points };
}

/** Place a hull (yaw, then translate) and add the axial and edge bevel planes that box traces need. */
export function placeHull(s: HullShape, yaw: number, at: V3): { planes: Float32Array; min: V3; max: V3; points: Float32Array } {
  const c = Math.cos(yaw), sn = Math.sin(yaw), n = s.points.length / 3;
  const points = new Float32Array(s.points.length), min = { x: 1e9, y: 1e9, z: 1e9 }, max = { x: -1e9, y: -1e9, z: -1e9 };
  for (let i = 0; i < n; i++) {
    const x = s.points[i * 3], y = s.points[i * 3 + 1], z = s.points[i * 3 + 2];
    const px = x * c + z * sn + at.x, py = y + at.y, pz = -x * sn + z * c + at.z;
    points[i * 3] = px; points[i * 3 + 1] = py; points[i * 3 + 2] = pz;
    min.x = Math.min(min.x, px); min.y = Math.min(min.y, py); min.z = Math.min(min.z, pz);
    max.x = Math.max(max.x, px); max.y = Math.max(max.y, py); max.z = Math.max(max.z, pz);
  }
  const out: number[] = [];
  const push = (nx: number, ny: number, nz: number) => {
    for (let i = 0; i < out.length; i += 4) if (out[i] * nx + out[i + 1] * ny + out[i + 2] * nz > 0.9999) return;
    let d = -1e9;
    for (let i = 0; i < n; i++) d = Math.max(d, points[i * 3] * nx + points[i * 3 + 1] * ny + points[i * 3 + 2] * nz);
    out.push(nx, ny, nz, d);
  };
  const p = s.planes, e = s.edges;
  for (let i = 0; i < p.length; i += 4) push(p[i] * c + p[i + 2] * sn, p[i + 1], -p[i] * sn + p[i + 2] * c);
  push(1, 0, 0); push(-1, 0, 0); push(0, 1, 0); push(0, -1, 0); push(0, 0, 1); push(0, 0, -1);
  for (let i = 0; i < e.length; i += 3) {
    const ex = e[i] * c + e[i + 2] * sn, ey = e[i + 1], ez = -e[i] * sn + e[i + 2] * c;
    for (const [cx, cy, cz] of [[0, ez, -ey], [-ez, 0, ex], [ey, -ex, 0]]) { // edge x axis
      const l = Math.hypot(cx, cy, cz);
      if (l > 0.08) { push(cx / l, cy / l, cz / l); push(-cx / l, -cy / l, -cz / l); }
    }
  }
  return { planes: Float32Array.from(out), min, max, points };
}

export interface Trace { frac: number; end: V3; normal: V3; brush: Brush | null; startSolid: boolean; allSolid: boolean }

const CELL = 2.5, OFF = 512;
const key = (x: number, z: number) => (x + OFF) * 1024 + (z + OFF);

export class BrushWorld {
  private grid = new Map<number, Brush[]>();
  private globals: Brush[] = [];
  private nextId = 1;
  private stamp = 0;
  count = 0;

  add(b: { planes: Float32Array; min: V3; max: V3 }, owner: unknown, global = false): Brush {
    const br: Brush = { id: this.nextId++, planes: b.planes, min: b.min, max: b.max, owner, stamp: 0 };
    this.count++;
    if (global) this.globals.push(br);
    else this.cells(b.min, b.max, (k) => { const l = this.grid.get(k); if (l) l.push(br); else this.grid.set(k, [br]); });
    return br;
  }

  /** Axis-aligned solid, for the ground and the arena limits. */
  addBox(min: V3, max: V3, owner: unknown, global = true) {
    return this.add({ planes: Float32Array.from([1, 0, 0, max.x, -1, 0, 0, -min.x, 0, 1, 0, max.y, 0, -1, 0, -min.y, 0, 0, 1, max.z, 0, 0, -1, -min.z]), min, max }, owner, global);
  }

  remove(b: Brush) {
    this.count--;
    this.cells(b.min, b.max, (k) => { const l = this.grid.get(k), i = l ? l.indexOf(b) : -1; if (i >= 0) { l![i] = l![l!.length - 1]; l!.pop(); } });
  }

  private cells(min: V3, max: V3, f: (k: number) => void) {
    for (let x = Math.floor(min.x / CELL); x <= Math.floor(max.x / CELL); x++)
      for (let z = Math.floor(min.z / CELL); z <= Math.floor(max.z / CELL); z++) f(key(x, z));
  }

  /** Every non-global brush whose bounds touch the box. */
  query(min: V3, max: V3, f: (b: Brush) => void) {
    const st = ++this.stamp;
    this.cells(min, max, (k) => {
      const l = this.grid.get(k);
      if (l) for (const b of l) {
        if (b.stamp === st) continue;
        b.stamp = st;
        if (b.min.x <= max.x && b.max.x >= min.x && b.min.y <= max.y && b.max.y >= min.y && b.min.z <= max.z && b.max.z >= min.z) f(b);
      }
    });
  }

  /** Sweep a box of half-size (hx, hy, hz) from a to b. Zero size is a ray. */
  trace(a: V3, b: V3, hx = 0, hy = 0, hz = 0, skip?: (b: Brush) => boolean): Trace {
    const tr: Trace = { frac: 1, end: { x: b.x, y: b.y, z: b.z }, normal: { x: 0, y: 0, z: 0 }, brush: null, startSolid: false, allSolid: false };
    const test = (br: Brush) => { if (!skip || !skip(br)) clip(tr, br, a, b, hx, hy, hz); };
    for (const g of this.globals) test(g);
    const m = 0.02, L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L > CELL * 3) { // long rays: walk in segments so far-away cells are only visited when needed
      const n = Math.ceil(L / (CELL * 2));
      const st = ++this.stamp;
      for (let i = 0; i < n && tr.frac * n > i - 0.01; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const x0 = a.x + (b.x - a.x) * t0, x1 = a.x + (b.x - a.x) * t1, z0 = a.z + (b.z - a.z) * t0, z1 = a.z + (b.z - a.z) * t1;
        this.cells({ x: Math.min(x0, x1) - hx - m, y: 0, z: Math.min(z0, z1) - hz - m }, { x: Math.max(x0, x1) + hx + m, y: 0, z: Math.max(z0, z1) + hz + m }, (k) => {
          const l = this.grid.get(k);
          if (l) for (const br of l) if (br.stamp !== st) { br.stamp = st; test(br); }
        });
      }
    } else {
      this.query({ x: Math.min(a.x, b.x) - hx - m, y: Math.min(a.y, b.y) - hy - m, z: Math.min(a.z, b.z) - hz - m },
        { x: Math.max(a.x, b.x) + hx + m, y: Math.max(a.y, b.y) + hy + m, z: Math.max(a.z, b.z) + hz + m }, test);
    }
    if (tr.frac < 1) { tr.end.x = a.x + (b.x - a.x) * tr.frac; tr.end.y = a.y + (b.y - a.y) * tr.frac; tr.end.z = a.z + (b.z - a.z) * tr.frac; }
    return tr;
  }

  /** True when nothing solid lies between two points. */
  clear(a: V3, b: V3, skip?: (b: Brush) => boolean) { const t = this.trace(a, b, 0, 0, 0, skip); return t.frac >= 0.999 && !t.startSolid; }
}

/** Distance from a point to a convex brush (0 inside). A slight underestimate near corners. */
export function brushDistance(planes: Float32Array, p: V3) {
  let d = 0;
  for (let i = 0; i < planes.length; i += 4) d = Math.max(d, planes[i] * p.x + planes[i + 1] * p.y + planes[i + 2] * p.z - planes[i + 3]);
  return d;
}

/** Do two convex point sets come within `margin`? Separating test over both sets of planes. */
export function hullsTouch(a: { planes: Float32Array; points: Float32Array }, b: { planes: Float32Array; points: Float32Array }, margin: number) {
  const sep = (pl: Float32Array, pt: Float32Array) => {
    for (let i = 0; i < pl.length; i += 4) {
      let lo = 1e9;
      for (let k = 0; k < pt.length && lo > pl[i + 3] + margin; k += 3) lo = Math.min(lo, pl[i] * pt[k] + pl[i + 1] * pt[k + 1] + pl[i + 2] * pt[k + 2]);
      if (lo > pl[i + 3] + margin) return true;
    }
    return false;
  };
  return !sep(a.planes, b.points) && !sep(b.planes, a.points);
}

/** Port of Quake 3's CM_TraceThroughBrush. */
function clip(tr: Trace, br: Brush, a: V3, b: V3, hx: number, hy: number, hz: number) {
  let enter = -1, leave = 1, startOut = false, getOut = false, ci = -1;
  const p = br.planes;
  for (let i = 0; i < p.length; i += 4) {
    const nx = p[i], ny = p[i + 1], nz = p[i + 2];
    const d = p[i + 3] + Math.abs(nx) * hx + Math.abs(ny) * hy + Math.abs(nz) * hz;
    const d1 = a.x * nx + a.y * ny + a.z * nz - d, d2 = b.x * nx + b.y * ny + b.z * nz - d;
    if (d2 > 0) getOut = true;
    if (d1 > 0) startOut = true;
    if (d1 > 0 && (d2 >= EPS || d2 >= d1)) return;
    if (d1 <= 0 && d2 <= 0) continue;
    if (d1 > d2) { const f = Math.max(0, (d1 - EPS) / (d1 - d2)); if (f > enter) { enter = f; ci = i; } }
    else leave = Math.min(leave, Math.min(1, (d1 + EPS) / (d1 - d2)));
  }
  if (!startOut) { tr.startSolid = true; if (!getOut) { tr.allSolid = true; tr.frac = 0; tr.brush = br; } return; }
  if (enter < leave && enter > -1 && enter < tr.frac) {
    tr.frac = Math.max(0, enter);
    tr.normal.x = p[ci]; tr.normal.y = p[ci + 1]; tr.normal.z = p[ci + 2];
    tr.brush = br;
  }
}
