// Destructible structures: damage, fragments, load-bearing support, fire spread, and water.
//
// A structure is a set of convex elements (posts, wall panels, roof slabs). Each element is
//   intact  -> one brush, one mesh
//   broken  -> some of its pre-cut cells still stand, each its own brush
//   gone    -> nothing left
// Pieces that lose their path to the ground, or most of what they rested on, fall.
import { brushDistance, hullShape, hullsTouch, placeHull, type Brush, type BrushWorld, type HullShape } from './brush';
import { add, clamp, dist, len, mad, norm, scale, sub, v3, type Rng, type V3 } from './math';
import { matOf } from './matprops';
import type { DebrisWorld } from './debris';
import type { GameEvent } from './events';

export interface CellDef { center: V3; hull: Float32Array; shape?: HullShape }
export interface ElementDef { mat: string; anchor: boolean; hp: number; center: V3; hull: Float32Array; cells: CellDef[]; shape?: HullShape }
export interface StructureDef { name: string; label: string; elements: ElementDef[]; meta: Record<string, unknown> }
export interface Placement { asset: string; x: number; y?: number; z: number; yaw: number }

export interface Placed { planes: Float32Array; min: V3; max: V3; points: Float32Array }
export interface Cell { idx: number; center: V3; hull: Placed | null; brush: Brush | null; alive: boolean; hp: number; touches: number[] }
export interface Element {
  gid: number; st: Structure; idx: number; def: ElementDef; center: V3; hull: Placed; brush: Brush | null;
  state: 0 | 1 | 2; // intact, broken, gone
  hp: number; heat: number; char: number; wet: number; burning: boolean; heated: number; fuel: number; fuel0: number; crackle: number;
  links: number[]; under: number[]; near: Element[]; cells: Cell[]; dirty: boolean; active: boolean;
}
export interface Structure { id: number; def: StructureDef; at: V3; yaw: number; els: Element[]; check: number; min: V3; max: V3 }

const isBig = (e: Element) => e.def.cells.length > 1;

export class StructureWorld {
  list: Structure[] = [];
  elements: Element[] = [];
  /** Elements whose look or state changed since the renderer last drained this. */
  dirty = new Set<Element>();
  burning = new Set<Element>();
  private active = new Set<Element>(); // heating, cooling, or drying
  private falls: { e: Element; cell: Cell | null; t: number; push: V3 }[] = [];
  private grid = new Map<string, Element[]>();
  time = 0;

  constructor(private world: BrushWorld, private debris: DebrisWorld, private emit: (e: GameEvent) => void, private rng: Rng) {}

  add(def: StructureDef, p: Placement): Structure {
    const at = v3(p.x, p.y ?? 0, p.z), c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const st: Structure = { id: this.list.length, def, at, yaw: p.yaw, els: [], check: 0, min: v3(1e9, 1e9, 1e9), max: v3(-1e9, -1e9, -1e9) };
    def.elements.forEach((d, idx) => {
      d.shape ??= hullShape(d.hull);
      const hull = placeHull(d.shape, p.yaw, at), m = matOf(d.mat);
      const vol = Math.max(0.02, (hull.max.x - hull.min.x) * (hull.max.y - hull.min.y) * (hull.max.z - hull.min.z));
      const fuel = m.burn * clamp(Math.cbrt(vol / 0.4), 0.55, 1.5);
      const el: Element = {
        gid: this.elements.length, st, idx, def: d, hull, brush: null, state: 0,
        center: { x: at.x + d.center.x * c + d.center.z * s, y: at.y + d.center.y, z: at.z - d.center.x * s + d.center.z * c },
        hp: 0, heat: 0, char: 0, wet: 0, burning: false, heated: -9, fuel, fuel0: fuel, crackle: 0, links: [], under: [], near: [], cells: [], dirty: true, active: false,
      };
      el.cells = d.cells.map((k, i) => ({
        idx: i, hull: null, brush: null, alive: false, hp: 0, touches: [],
        center: { x: at.x + k.center.x * c + k.center.z * s, y: at.y + k.center.y, z: at.z - k.center.x * s + k.center.z * c },
      }));
      st.els.push(el);
      this.elements.push(el);
      for (const a of ['x', 'y', 'z'] as const) { st.min[a] = Math.min(st.min[a], hull.min[a]); st.max[a] = Math.max(st.max[a], hull.max[a]); }
    });
    for (const a of st.els) for (const b of st.els) {
      if (b.idx <= a.idx || !near(a.hull, b.hull, 0.06) || !hullsTouch(a.hull, b.hull, 0.05)) continue;
      a.links.push(b.idx); b.links.push(a.idx);
    }
    // What holds this up: linked elements that are lower, or that start lower (posts beside a panel).
    for (const a of st.els) a.under = a.links.filter((i) => { const b = st.els[i]; return b.center.y < a.center.y - 0.08 || b.hull.min.y < a.hull.min.y - 0.25; });
    this.list.push(st);
    st.els.forEach((e) => this.reset(e));
    return st;
  }

  /** Call once after every structure is placed: finds which elements fire can jump between. */
  finish() {
    const G = 2, k = (x: number, y: number, z: number) => `${x},${y},${z}`;
    for (const e of this.elements) this.cellsOf(e.hull, 0, G, (x, y, z) => { const id = k(x, y, z), l = this.grid.get(id); if (l) l.push(e); else this.grid.set(id, [e]); });
    for (const e of this.elements) {
      if (matOf(e.def.mat).flam <= 0) continue;
      const seen = new Set<Element>([e]), cand: [number, Element][] = [];
      this.cellsOf(e.hull, 0.8, G, (x, y, z) => {
        for (const o of this.grid.get(k(x, y, z)) ?? []) {
          if (seen.has(o)) continue;
          seen.add(o);
          if (matOf(o.def.mat).flam > 0 && near(e.hull, o.hull, 0.75) && hullsTouch(e.hull, o.hull, 0.7)) cand.push([dist(e.center, o.center) / (0.4 + matOf(o.def.mat).flam), o]);
        }
      });
      e.near = cand.sort((a, b) => a[0] - b[0]).slice(0, 24).map((c) => c[1]);
    }
  }

  private cellsOf(h: Placed, pad: number, G: number, f: (x: number, y: number, z: number) => void) {
    for (let x = Math.floor((h.min.x - pad) / G); x <= Math.floor((h.max.x + pad) / G); x++)
      for (let y = Math.floor((h.min.y - pad) / G); y <= Math.floor((h.max.y + pad) / G); y++)
        for (let z = Math.floor((h.min.z - pad) / G); z <= Math.floor((h.max.z + pad) / G); z++) f(x, y, z);
  }

  /** Elements with any part within r of p, with their distance. */
  within(p: V3, r: number, f: (e: Element, d: number) => void) {
    const seen = new Set<Element>(), G = 2;
    this.cellsOf({ min: p, max: p } as Placed, r, G, (x, y, z) => {
      for (const e of this.grid.get(`${x},${y},${z}`) ?? []) {
        if (seen.has(e) || e.state === 2) continue;
        seen.add(e);
        let d = 1e9;
        if (e.state === 0) d = brushDistance(e.hull.planes, p);
        else for (const c of e.cells) if (c.alive) d = Math.min(d, brushDistance(c.hull!.planes, p));
        if (d <= r) f(e, d);
      }
    });
  }

  private reset(e: Element) {
    for (const c of e.cells) { if (c.brush) this.unsolid(c); c.alive = false; }
    if (!e.brush) { e.brush = this.world.add(e.hull, e); this.debris.addStatic(e, e.hull.points); }
    const m = matOf(e.def.mat);
    e.state = 0; e.hp = m.hp * e.def.hp; e.heat = e.char = e.wet = 0; e.burning = false; e.fuel = e.fuel0; e.heated = -9;
    this.touch(e);
  }

  /** Rebuild the whole village. */
  resetAll() {
    this.falls = [];
    this.burning.clear();
    this.active.clear();
    this.elements.forEach((e) => { e.active = false; this.reset(e); });
  }

  private touch(e: Element) { this.dirty.add(e); }
  private wake(e: Element) { if (!e.active) { e.active = true; this.active.add(e); } }
  private unsolid(o: Element | Cell) { if (o.brush) { this.world.remove(o.brush); o.brush = null; this.debris.removeStatic(o); } }

  // ------------------------------------------------------------ damage

  /** Radial damage. `push` is how hard loose pieces are thrown. */
  blast(p: V3, radius: number, damage: number, push: number, dir: V3 = v3()) {
    const hit: [Element, number][] = [];
    this.within(p, radius, (e, d) => hit.push([e, d]));
    for (const [e, d] of hit) {
      const f = 1 - d / radius;
      this.damage(e, damage * (0.35 + 0.65 * f) * (d < 0.12 ? 1.25 : 1), p, radius * 0.72, push, dir);
    }
  }

  damage(e: Element, amount: number, p: V3, radius: number, push: number, dir: V3 = v3()) {
    if (e.state === 2) return;
    if (e.char > 0.4) amount *= 1 + e.char; // burned things are brittle
    if (e.state === 0) {
      e.hp -= amount;
      if (e.hp <= 0) this.shatter(e, p, radius + clamp(-e.hp / 60, 0, 1.2), push, dir);
      return;
    }
    for (const c of e.cells) {
      if (!c.alive || brushDistance(c.hull!.planes, p) > radius) continue;
      c.hp -= amount;
      if (c.hp <= 0) this.drop(e, c, this.throwFrom(c.center, p, push, dir));
    }
    e.st.check = Math.max(e.st.check, 0.02);
  }

  private throwFrom(c: V3, p: V3, push: number, dir: V3): V3 {
    const away = norm(add(sub(c, p), scale(dir, 1.5)));
    const s = push * this.rng.range(0.8, 1.4);
    return { x: away.x * s, y: away.y * s + push * this.rng.range(0.15, 0.5), z: away.z * s };
  }

  /** Swap an intact element for its cells and throw the ones inside the hit. */
  private shatter(e: Element, p: V3, radius: number, push: number, dir: V3) {
    this.unsolid(e);
    e.state = 1;
    this.touch(e);
    this.emit({ t: 'break', p: { ...e.center }, at: { ...p }, mat: e.def.mat, size: len(sub(e.hull.max, e.hull.min)), fire: e.burning });
    const loose: Cell[] = [], keep: Cell[] = [];
    for (const c of e.cells) {
      this.shape(e, c);
      c.alive = true;
      c.hp = matOf(e.def.mat).hp * e.def.hp * 0.32;
      (dist(c.center, p) < radius + 0.15 || brushDistance(c.hull!.planes, p) < radius * 0.45 ? loose : keep).push(c);
    }
    if (!loose.length && e.cells.length) { // always lose at least the closest piece
      keep.sort((a, b) => dist(a.center, p) - dist(b.center, p));
      loose.push(keep.shift()!);
    }
    if (!isBig(e) || keep.length < e.cells.length * 0.3) loose.push(...keep.splice(0));
    for (const c of keep) { c.brush = this.world.add(c.hull!, e); this.debris.addStatic(c, c.hull!.points); }
    for (const c of loose) this.drop(e, c, this.throwFrom(c.center, p, push, dir));
    this.linkCells(e);
    e.st.check = Math.max(e.st.check, 0.02);
    if (!e.cells.length) e.state = 2;
  }

  /** Collision shape of one pre-cut piece, made the first time it is needed. */
  private shape(e: Element, c: Cell): Placed { return (c.hull ??= placeHull((e.def.cells[c.idx].shape ??= hullShape(e.def.cells[c.idx].hull)), e.st.yaw, e.st.at)); }

  // ------------------------------------------------------------ mirroring a server

  /** Client side: make an element what the server says it is. `alive` has one bit per standing piece. */
  assume(e: Element, state: 0 | 1 | 2, burning: boolean, char: number, heat: number, wet: number, alive: number) {
    if (state === 0) { if (e.state !== 0) this.reset(e); } else {
      this.unsolid(e);
      e.state = state;
      for (const c of e.cells) {
        const up = state === 1 && ((alive >> c.idx) & 1) === 1;
        if (up && !c.brush) { c.brush = this.world.add(this.shape(e, c), e); this.debris.addStatic(c, c.hull!.points); } else if (!up) this.unsolid(c);
        c.alive = up;
      }
    }
    e.char = char; e.heat = heat; e.wet = wet; e.burning = burning;
    if (burning) { this.burning.add(e); e.fuel = e.fuel0 * (1 - char / 1.25); } else this.burning.delete(e);
    this.touch(e);
  }
  /** Client side: throw the piece the server threw. */
  throwPiece(e: Element, cell: number, vel: V3) {
    const c = e.cells[cell], density = matOf(e.def.mat).density;
    if (c) this.debris.spawn(e, cell, c.center, this.shape(e, c), vel, density); else this.debris.spawn(e, -1, e.center, e.hull, vel, density);
  }

  private linkCells(e: Element) {
    for (const c of e.cells) if (c.alive) c.touches = e.links.filter((i) => near(c.hull!, e.st.els[i].hull, 0.05) && hullsTouch(c.hull!, e.st.els[i].hull, 0.045));
  }

  /** Detach one cell as flying debris. */
  private drop(e: Element, c: Cell, vel: V3, ash = false) {
    this.unsolid(c);
    c.alive = false;
    if (!ash) this.debris.spawn(e, c.idx, c.center, c.hull!, vel, matOf(e.def.mat).density);
    if (!e.cells.some((k) => k.alive)) { e.state = 2; e.burning = false; this.burning.delete(e); }
    this.touch(e);
  }

  /** Detach a whole element as one piece (collapses). */
  private dropWhole(e: Element, vel: V3) {
    this.unsolid(e);
    e.state = 2;
    this.touch(e);
    this.debris.spawn(e, -1, e.center, e.hull, vel, matOf(e.def.mat).density);
    this.burning.delete(e);
    e.burning = false;
    this.emit({ t: 'collapse', p: { ...e.center }, mat: e.def.mat, size: len(sub(e.hull.max, e.hull.min)) });
  }

  // ------------------------------------------------------------ support

  /** Find everything that no longer has a path to the ground, or that lost most of what it rested on. */
  private support(st: Structure) {
    const N = st.els.length, reach = new Uint8Array(N), cellReach = new Map<Cell, boolean>(), q: (Element | [Element, Cell])[] = [];
    const visitE = (e: Element) => { if (e.state === 0 && !reach[e.idx]) { reach[e.idx] = 1; q.push(e); } };
    const visitC = (e: Element, c: Cell) => { if (c.alive && !cellReach.get(c)) { cellReach.set(c, true); q.push([e, c]); } };
    for (const e of st.els) if (e.def.anchor) {
      if (e.state === 0) visitE(e);
      else if (e.state === 1) for (const c of e.cells) if (c.alive && c.hull!.min.y < e.hull.min.y + 0.35) visitC(e, c);
    }
    while (q.length) {
      const n = q.pop()!;
      if (Array.isArray(n)) {
        const [e, c] = n;
        for (const o of e.cells) if (o.alive && o !== c && hullsTouch(o.hull!, c.hull!, 0.02)) visitC(e, o);
        for (const i of c.touches) {
          const o = st.els[i];
          if (o.state === 0) visitE(o);
          else if (o.state === 1) for (const oc of o.cells) if (oc.alive && oc.touches.includes(e.idx) && hullsTouch(oc.hull!, c.hull!, 0.05)) visitC(o, oc);
        }
      } else for (const i of n.links) {
        const o = st.els[i];
        if (o.state === 0) visitE(o);
        else if (o.state === 1) for (const oc of o.cells) if (oc.alive && oc.touches.includes(n.idx)) visitC(o, oc);
      }
    }
    const pending = new Set(this.falls.map((f) => f.cell ?? f.e));
    for (const e of st.els) {
      if (e.state === 0) {
        let fall = !reach[e.idx];
        if (!fall && !e.def.anchor && e.under.length) {
          let have = 0;
          for (const i of e.under) { const u = st.els[i]; have += u.state === 0 ? 1 - u.char * 0.35 : u.state === 1 ? 0.6 * (u.cells.filter((c) => c.alive).length / u.cells.length) : 0; }
          fall = have / e.under.length < 0.36;
        }
        if (fall && !pending.has(e)) this.falls.push({ e, cell: null, t: this.time + this.rng.range(0.06, 0.42), push: v3(this.rng.range(-0.6, 0.6), 0, this.rng.range(-0.6, 0.6)) });
      } else if (e.state === 1) {
        for (const c of e.cells) if (c.alive && !cellReach.get(c) && !pending.has(c)) this.falls.push({ e, cell: c, t: this.time + this.rng.range(0.03, 0.3), push: v3(this.rng.range(-0.5, 0.5), 0, this.rng.range(-0.5, 0.5)) });
      }
    }
  }

  // ------------------------------------------------------------ fire and water

  /** Add heat. Ignites at 1. */
  heat(e: Element, amount: number) {
    const m = matOf(e.def.mat);
    if (e.state === 2) return;
    if (e.wet > 0.02) { // heat boils water off first
      e.wet = Math.max(0, e.wet - amount * 0.4);
      this.wake(e); this.touch(e);
      return;
    }
    e.char = Math.min(0.55, e.char + amount * (m.flam > 0 ? 0.10 : 0.16));
    if (m.flam > 0 && !e.burning && e.fuel > 0) {
      e.heat = Math.min(1.2, e.heat + amount * m.flam);
      e.heated = this.time;
      if (e.heat >= 1) { e.burning = true; this.burning.add(e); this.emit({ t: 'ignite', p: { ...e.center }, mat: e.def.mat }); }
    } else if (m.flam <= 0) e.heat = Math.min(0.5, e.heat + amount * 0.3);
    this.wake(e); this.touch(e);
  }

  heatAround(p: V3, r: number, amount: number) { this.within(p, r, (e, d) => this.heat(e, amount * (1 - (d / r) * 0.6))); }

  /** Soak everything near p. Returns how much fire was put out, for steam. */
  douse(p: V3, r: number, amount: number): number {
    let steam = 0;
    this.within(p, r, (e, d) => {
      const k = amount * (1 - (d / r) * 0.5);
      if (e.burning || e.heat > 0.25) {
        steam += e.burning ? 1 : 0.4;
        this.emit({ t: 'steam', p: nearestPoint(e, p), amount: e.burning ? 1 : 0.45 });
      }
      if (e.burning && k > 0.3) { e.burning = false; this.burning.delete(e); }
      e.heat = Math.max(0, e.heat - k * 2);
      e.wet = Math.min(1, e.wet + k);
      this.wake(e); this.touch(e);
    });
    return steam;
  }

  /** Runs at the physics rate. Fire itself ticks slower. */
  private fireT = 0;
  step(dt: number) {
    this.time += dt;
    for (const st of this.list) if (st.check > 0 && (st.check -= dt) <= 0) { st.check = 0; this.support(st); }
    if (this.falls.length) {
      const due = this.falls.filter((f) => f.t <= this.time);
      if (due.length) {
        this.falls = this.falls.filter((f) => f.t > this.time);
        for (const f of due) {
          if (f.cell) { if (f.cell.alive) this.drop(f.e, f.cell, f.push); }
          else if (f.e.state === 0) this.dropWhole(f.e, f.push);
          f.e.st.check = Math.max(f.e.st.check, 0.05);
        }
      }
    }
    if ((this.fireT += dt) < 0.2) return;
    const T = this.fireT;
    this.fireT = 0;
    for (const e of [...this.burning]) {
      e.fuel -= T;
      const life = clamp(1 - e.fuel / e.fuel0, 0, 1);
      e.heat = Math.min(1.2, e.heat + T * 0.5);
      e.char = Math.max(e.char, Math.min(1, life * 1.25));
      const strength = matOf(e.def.mat).flam > 1 ? 0.24 : 0.17;
      for (const o of e.near) {
        if (o.burning || o.state === 2 || o.fuel <= 0) continue;
        const up = o.center.y > e.center.y + 0.3 ? 1.5 : o.center.y < e.center.y - 0.6 ? 0.55 : 1;
        const gap = o.st === e.st ? 1 : 0.12; // across to the next building it takes a while, so there is time to act
        this.heat(o, T * strength * up * gap * this.rng.range(0.5, 1.5));
      }
      this.touch(e);
      if (e.fuel <= 0) this.burnThrough(e);
    }
    for (const e of [...this.active]) {
      if (e.wet > 0) e.wet = Math.max(0, e.wet - T * 0.028);
      // Cool down only once nothing nearby is feeding it, so lone beams beside a fire do catch in the end
      if (!e.burning && e.heat > 0 && this.time - e.heated > 0.7) e.heat = Math.max(0, e.heat - T * 0.11);
      this.touch(e);
      if (!e.burning && e.wet <= 0 && e.heat <= 0) { e.active = false; this.active.delete(e); }
    }
  }

  /** Fuel is gone: most of it turns to ash, a few charred pieces fall. */
  private burnThrough(e: Element) {
    this.burning.delete(e);
    e.burning = false; e.char = 1; e.fuel = 0;
    if (e.state === 0) {
      this.unsolid(e);
      e.state = 1;
      for (const c of e.cells) { this.shape(e, c); c.alive = true; }
    }
    for (const o of e.near) if (o.state !== 2 && near(o.hull, e.hull, 0.1)) this.heat(o, 0.45);
    this.emit({ t: 'burnout', p: { ...e.center }, mat: e.def.mat, size: len(sub(e.hull.max, e.hull.min)) });
    for (const c of e.cells) if (c.alive) this.drop(e, c, v3(this.rng.range(-0.8, 0.8), 0, this.rng.range(-0.8, 0.8)), this.rng.next() < 0.62);
    e.state = 2;
    e.st.check = Math.max(e.st.check, 0.05);
    this.touch(e);
  }
}

const near = (a: { min: V3; max: V3 }, b: { min: V3; max: V3 }, m: number) =>
  a.min.x <= b.max.x + m && a.max.x >= b.min.x - m && a.min.y <= b.max.y + m && a.max.y >= b.min.y - m && a.min.z <= b.max.z + m && a.max.z >= b.min.z - m;

/** Point on the element's bounds closest to p, pulled slightly toward the center. */
function nearestPoint(e: Element, p: V3): V3 {
  const q = { x: clamp(p.x, e.hull.min.x, e.hull.max.x), y: clamp(p.y, e.hull.min.y, e.hull.max.y), z: clamp(p.z, e.hull.min.z, e.hull.max.z) };
  return mad(q, sub(e.center, q), 0.25);
}
