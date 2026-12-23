// Walkable-surface grid for the bot. Each column can hold several levels (ground, wall walk, rooftops).
import type { BrushWorld } from './brush';
import type { GameEvent } from './events';
import { v3, type V3 } from './math';
import { MOVE } from './pmove';

export interface NavNode { x: number; z: number; y: number; id: number; out: { to: number; cost: number; jump: boolean }[] }
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class NavGrid {
  nodes: NavNode[] = [];
  private cols: number[][] = [];
  private n: number;
  private dirty = new Set<number>();
  constructor(private w: BrushWorld, private half: number, private size = 1) {
    this.n = Math.floor((half * 2 - 1) / size);
    for (let i = 0; i < this.n * this.n; i++) this.cols.push([]);
    for (let i = 0; i < this.n * this.n; i++) this.surfaces(i);
    for (let i = 0; i < this.n * this.n; i++) this.link(i);
  }
  /** A separate copy, much quicker than surveying the village again. */
  clone(): NavGrid {
    const g: NavGrid = Object.create(NavGrid.prototype);
    return Object.assign(g, this, { nodes: this.nodes.map((n) => ({ ...n, out: [...n.out] })), cols: this.cols.map((c) => [...c]), dirty: new Set(this.dirty) });
  }
  private pos(i: number): [number, number] { return [((i % this.n) + 0.5) * this.size - this.half + 0.5, (Math.floor(i / this.n) + 0.5) * this.size - this.half + 0.5]; }
  private col(x: number, z: number) {
    const cx = Math.floor((x + this.half - 0.5) / this.size), cz = Math.floor((z + this.half - 0.5) / this.size);
    return cx < 0 || cz < 0 || cx >= this.n || cz >= this.n ? -1 : cz * this.n + cx;
  }

  /** Find every height in a column where a wizard can stand. */
  private surfaces(i: number) {
    const [x, z] = this.pos(i), tops = [0], H = MOVE.half;
    this.w.query(v3(x - 0.05, -1, z - 0.05), v3(x + 0.05, 14, z + 0.05), (b) => {
      let top = 1e9, ny = 0;
      for (let k = 0; k < b.planes.length; k += 4) if (b.planes[k + 1] > 0.05) {
        const y = (b.planes[k + 3] - b.planes[k] * x - b.planes[k + 2] * z) / b.planes[k + 1];
        if (y < top) { top = y; ny = b.planes[k + 1]; }
      }
      if (ny > MOVE.walkNormal && top < 13 && top > 0.05) tops.push(top);
    });
    const list: number[] = [];
    tops.sort((a, b) => a - b);
    for (const y of tops) {
      const t = this.w.trace(v3(x, y + H.y + 0.5, z), v3(x, y + H.y - 0.15, z), H.x, H.y, H.z);
      if (t.startSolid || t.frac === 1 || t.normal.y < MOVE.walkNormal) continue;
      const fy = t.end.y - H.y;
      if (list.some((id) => Math.abs(this.nodes[id].y - fy) < 0.3)) continue;
      const node: NavNode = { x, z, y: fy, id: this.nodes.length, out: [] };
      this.nodes.push(node);
      list.push(node.id);
    }
    this.cols[i] = list;
  }

  private link(i: number) {
    const cx = i % this.n, cz = Math.floor(i / this.n), H = MOVE.half;
    for (const id of this.cols[i]) {
      const a = this.nodes[id];
      a.out = [];
      for (const [dx, dz] of DIRS) {
        if (cx + dx < 0 || cz + dz < 0 || cx + dx >= this.n || cz + dz >= this.n) continue;
        for (const bid of this.cols[(cz + dz) * this.n + cx + dx]) {
          const b = this.nodes[bid], dh = b.y - a.y, L = Math.hypot(dx, dz) * this.size;
          if (dh > 1.0 || dh < -7) continue;
          const jump = dh > 0.62, lift = Math.max(a.y, b.y) + H.y + (jump ? 0.08 : 0.34);
          if (this.w.trace(v3(a.x, lift, a.z), v3(b.x, lift, b.z), H.x * 0.85, H.y * 0.78, H.z * 0.85).frac < 1) continue;
          a.out.push({ to: bid, cost: L + (jump ? 2.5 : 0) + Math.max(0, -dh - 0.6) * 0.5 + Math.max(0, dh) * 0.4, jump });
        }
      }
    }
  }

  observe(e: GameEvent) {
    if (e.t === 'break' || e.t === 'collapse' || e.t === 'burnout') this.invalidate({ x: e.p.x - e.size / 2, y: 0, z: e.p.z - e.size / 2 }, { x: e.p.x + e.size / 2, y: 0, z: e.p.z + e.size / 2 });
  }
  /** The world changed inside this box: refresh those columns a few at a time. */
  invalidate(min: V3, max: V3) {
    for (let x = min.x - 0.8; x <= max.x + 0.8; x += this.size) for (let z = min.z - 0.8; z <= max.z + 0.8; z += this.size) { const c = this.col(x, z); if (c >= 0) this.dirty.add(c); }
  }
  refresh(budget = 6) {
    const done: number[] = [];
    for (const c of this.dirty) { if (done.length >= budget) break; done.push(c); this.dirty.delete(c); }
    for (const c of done) this.surfaces(c);
    const relink = new Set<number>();
    for (const c of done) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const x = (c % this.n) + dx, z = Math.floor(c / this.n) + dz; if (x >= 0 && z >= 0 && x < this.n && z < this.n) relink.add(z * this.n + x); }
    for (const c of relink) this.link(c);
  }

  nearest(p: V3): NavNode | null {
    let best: NavNode | null = null, bd = 1e9;
    for (let r = 0; r <= 3 && !best; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const c = this.col(p.x + dx * this.size, p.z + dz * this.size);
      if (c < 0) continue;
      for (const id of this.cols[c]) { const n = this.nodes[id], d = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * 1.5; if (d < bd) { bd = d; best = n; } }
    }
    return best;
  }

  /** A*. Returns the route, or the route to the closest point it could reach. */
  path(from: V3, to: V3): NavNode[] {
    const a = this.nearest(from), b = this.nearest(to);
    if (!a || !b) return [];
    const g = new Map<number, number>([[a.id, 0]]), prev = new Map<number, number>(), closed = new Set<number>();
    const h = (n: NavNode) => Math.hypot(n.x - b.x, n.z - b.z) + Math.abs(n.y - b.y) * 0.6;
    const heap: [number, number][] = [[h(a), a.id]];
    const push = (e: [number, number]) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) { heap[0] = last; let i = 0; for (;;) { let m = i; const l = i * 2 + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
      return top;
    };
    let best = a, bh = h(a), steps = 0;
    while (heap.length && steps++ < 5000) {
      const id = pop()[1];
      if (closed.has(id)) continue;
      closed.add(id);
      const n = this.nodes[id], hn = h(n);
      if (hn < bh) { bh = hn; best = n; }
      if (id === b.id) { best = n; break; }
      for (const e of n.out) {
        const c = g.get(id)! + e.cost;
        if (c < (g.get(e.to) ?? 1e9)) { g.set(e.to, c); prev.set(e.to, id); push([c + h(this.nodes[e.to]), e.to]); }
      }
    }
    const out: NavNode[] = [];
    for (let id: number | undefined = best.id; id !== undefined; id = prev.get(id)) out.push(this.nodes[id]);
    return out.reverse();
  }
}
