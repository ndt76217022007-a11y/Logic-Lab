// Selection of one or several parts, and the edits that act on all of them.
import type { Circuit, CircuitComponent, Point, Rotation, Wire } from '../types/circuit';
import { lRoute, onSegment, pinKey, pinsOf, ptKey, simplifyPath, worldBounds } from './componentDefs';
import { compile } from './simulator';

export type Selection =
  | { type: 'component' | 'wire'; id: string }
  | { type: 'multi'; components: string[]; wires: string[] }
  | null;

export interface SelectedIds {
  components: Set<string>;
  wires: Set<string>;
}

export function selectedIds(s: Selection): SelectedIds {
  if (!s) return { components: new Set(), wires: new Set() };
  if (s.type === 'multi') return { components: new Set(s.components), wires: new Set(s.wires) };
  return { components: new Set(s.type === 'component' ? [s.id] : []), wires: new Set(s.type === 'wire' ? [s.id] : []) };
}

/** null / single / multi, whichever fits the number of items. */
export function makeSelection(components: Iterable<string>, wires: Iterable<string>): Selection {
  const c = [...new Set(components)];
  const w = [...new Set(wires)];
  if (c.length + w.length === 0) return null;
  if (c.length + w.length === 1) return c.length ? { type: 'component', id: c[0] } : { type: 'wire', id: w[0] };
  return { type: 'multi', components: c, wires: w };
}

export function toggleSelected(s: Selection, type: 'component' | 'wire', id: string): Selection {
  const ids = selectedIds(s);
  const set = type === 'component' ? ids.components : ids.wires;
  if (!set.delete(id)) set.add(id);
  return makeSelection(ids.components, ids.wires);
}

/** Parts touched by the box, and wires lying completely inside it. */
export function selectInBox(circuit: Circuit, a: Point, b: Point, add: Selection = null): Selection {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  const ids = selectedIds(add);
  for (const c of circuit.components) {
    const r = worldBounds(c);
    if (r.x1 >= x0 && r.x0 <= x1 && r.y1 >= y0 && r.y0 <= y1) ids.components.add(c.id);
  }
  for (const w of circuit.wires) if (w.points.every((p) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1)) ids.wires.add(w.id);
  return makeSelection(ids.components, ids.wires);
}

function dragWireEnd(points: Point[], idx: number, dx: number, dy: number): Point[] {
  const pts = points.map((p) => ({ ...p }));
  const n = pts.length;
  if (n === 2) {
    const fixed = idx === 0 ? pts[1] : pts[0];
    const moved = { x: pts[idx].x + dx, y: pts[idx].y + dy };
    const wasVertical = pts[0].x === pts[1].x;
    const route = lRoute(fixed, moved, wasVertical);
    return idx === 0 ? route.reverse() : route;
  }
  const nbIdx = idx === 0 ? 1 : n - 2;
  const e = pts[idx];
  const nb = pts[nbIdx];
  const vertical = e.x === nb.x;
  e.x += dx;
  e.y += dy;
  if (vertical) nb.x = e.x;
  else nb.y = e.y;
  return simplifyPath(pts);
}

const onWire = (p: Point, w: Wire) => w.points.some((q, i) => i + 1 < w.points.length && onSegment(p, q, w.points[i + 1]));

/** How far each end of a wire travels (null = stays where it is). */
type EndShifts = [Point | null, Point | null];
const same = (a: Point | null, b: Point | null) => !!a && !!b && a.x === b.x && a.y === b.y;

/** Shift of the wire's body, i.e. of anything branching off it (null = body stays or deforms). */
function bodyShift(w: Wire, [a, b]: EndShifts): Point | null {
  if (!a || !b) return null;
  if (same(a, b)) return a;
  if (w.points.length !== 2) return null;
  const vertical = w.points[0].x === w.points[1].x;
  if (vertical) return a.x === b.x ? { x: a.x, y: 0 } : null;
  return a.y === b.y ? { x: 0, y: a.y } : null;
}

/**
 * Which wire ends travel with the selection: ends on a moving pin, free ends of
 * selected wires, and branches of wires whose body moves. Ends held by something
 * that stays put do not move, so the wire stretches. The loose tail of a straight
 * wire (an A, B, C input rail) only follows sideways: pulling a switch along its
 * rail stretches the rail and leaves the branches alone. `rigid` makes loose
 * tails follow completely (for rotation).
 */
function endShifts(base: Circuit, sel: SelectedIds, d: Point, rigid = false): EndShifts[] {
  const moving = new Set<string>();
  const still = new Set<string>();
  for (const c of base.components) for (const p of pinsOf(c)) (sel.components.has(c.id) ? moving : still).add(ptKey(p.x, p.y));
  const ends = base.wires.map((w): [Point, Point] => [w.points[0], w.points[w.points.length - 1]]);
  const held = (p: Point, w: Wire) => still.has(ptKey(p.x, p.y)) || base.wires.some((o) => o !== w && !sel.wires.has(o.id) && onWire(p, o));
  const shifts = base.wires.map((w, i) =>
    ends[i].map((p) => (moving.has(ptKey(p.x, p.y)) || (sel.wires.has(w.id) && !held(p, w)) ? d : null)),
  ) as EndShifts[];
  const loose = base.wires.map((w, i) =>
    ends[i].map((p) => {
      const k = ptKey(p.x, p.y);
      return !moving.has(k) && !still.has(k) && !base.wires.some((o) => o !== w && onWire(p, o));
    }),
  );
  // Every branch of the wire ends on a moving part → the whole wire goes along.
  const carried = base.wires.map((w, i) =>
    base.wires.every((_, j) =>
      i === j ? true : ([0, 1] as const).every((e) => !onWire(ends[j][e], w) || moving.has(ptKey(ends[j][1 - e].x, ends[j][1 - e].y))),
    ),
  );
  for (let again = true; again; ) {
    again = false;
    base.wires.forEach((w, i) => {
      for (const e of [0, 1] as const) {
        const other = shifts[i][1 - e];
        const whole = rigid || carried[i];
        if (!other || shifts[i][e] || !loose[i][e] || (!whole && w.points.length !== 2)) continue;
        const vertical = w.points[0].x === w.points[1].x;
        shifts[i][e] = whole ? other : vertical ? { x: other.x, y: 0 } : { x: 0, y: other.y };
        again = true;
      }
      const body = bodyShift(w, shifts[i]);
      if (!body) return;
      base.wires.forEach((_, j) => {
        if (i === j) return;
        for (const e of [0, 1] as const) {
          const p = ends[j][e];
          if (shifts[j][e] || still.has(ptKey(p.x, p.y)) || !onWire(p, w)) continue;
          shifts[j][e] = body;
          again = true;
        }
      });
    });
  }
  return shifts;
}

/**
 * After a move, wires that had to bend may run over somebody else's pin (which
 * would connect them), along another wire, or through a part. Give those a
 * clean route; wires that are fine keep the shape the user drew.
 */
function reroute(base: Circuit, next: Circuit, bent: number[]): Circuit {
  if (!bent.length) return next;
  const cc = compile(base);
  const net = base.wires.map((w) => cc.netOfWire.get(w.id));
  const pins = next.components.flatMap((c) => pinsOf(c).map((p) => ({ x: p.x, y: p.y, net: cc.netOfPin.get(pinKey(c.id, p.id)) })));
  const bodies = next.components.map(worldBounds);
  const wires = [...next.wires];
  const endsOf = (w: Wire) => [w.points[0], w.points[w.points.length - 1]];
  const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.min(Math.max(a0, a1), Math.max(b0, b1)) - Math.max(Math.min(a0, a1), Math.min(b0, b1));

  const score = (pts: Point[], i: number, joined: Point[]) => {
    let bad = 0;
    let soft = pts.length * 0.5;
    const on = (p: Point) => pts.some((q, k) => k + 1 < pts.length && onSegment(p, q, pts[k + 1]));
    for (const p of pins) if (p.net !== net[i] && on(p)) bad += 100;
    for (const p of joined) if (!on(p)) bad += 100;
    wires.forEach((o, j) => {
      if (j === i) return;
      if (net[j] !== net[i]) for (const p of endsOf(o)) if (on(p)) bad += 100;
      for (let k = 0; k + 1 < pts.length; k++)
        for (let m = 0; m + 1 < o.points.length; m++) {
          const [a, b, c, d] = [pts[k], pts[k + 1], o.points[m], o.points[m + 1]];
          const va = a.x === b.x;
          const vc = c.x === d.x;
          if (va && vc) bad += a.x === c.x && overlap(a.y, b.y, c.y, d.y) > 0 ? 10 : 0;
          else if (!va && !vc) bad += a.y === c.y && overlap(a.x, b.x, c.x, d.x) > 0 ? 10 : 0;
          else if (overlap(a.x, b.x, c.x, d.x) >= 0 && overlap(a.y, b.y, c.y, d.y) >= 0) soft += 0.2;
        }
    });
    for (let k = 0; k + 1 < pts.length; k++) {
      const [a, b] = [pts[k], pts[k + 1]];
      soft += (Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) * 0.1;
      for (const r of bodies) if (overlap(a.x, b.x, r.x0 + 0.3, r.x1 - 0.3) > 0 || (a.x === b.x && a.x > r.x0 + 0.3 && a.x < r.x1 - 0.3))
        if (overlap(a.y, b.y, r.y0 + 0.2, r.y1 - 0.2) > 0 || (a.y === b.y && a.y > r.y0 + 0.2 && a.y < r.y1 - 0.2)) bad += 5;
    }
    return { bad, total: bad * 1000 + soft };
  };

  for (let pass = 0; pass < 2; pass++)
    for (const i of bent) {
      // branches of this wire that did not move must stay attached
      const joined = wires.flatMap((o, j) => (j !== i && net[j] === net[i] ? endsOf(o).filter((p) => onWire(p, next.wires[i])) : []));
      let best = wires[i].points;
      let top = score(best, i, joined);
      if (top.bad === 0) continue;
      const [a, b] = endsOf(wires[i]);
      const tries: Point[][] = [lRoute(a, b), lRoute(a, b, true)];
      for (let x = Math.min(a.x, b.x) - 4; x <= Math.max(a.x, b.x) + 4; x++) tries.push([a, { x, y: a.y }, { x, y: b.y }, b]);
      for (let y = Math.min(a.y, b.y) - 4; y <= Math.max(a.y, b.y) + 4; y++) tries.push([a, { x: a.x, y }, { x: b.x, y }, b]);
      for (const t of tries) {
        const pts = simplifyPath(t);
        if (pts.length < 2) continue;
        const r = score(pts, i, joined);
        if (r.total < top.total) {
          top = r;
          best = pts;
        }
      }
      wires[i] = { ...wires[i], points: best };
    }
  return { ...next, wires };
}

export function moveSelection(base: Circuit, s: Selection, dx: number, dy: number): Circuit {
  const sel = selectedIds(s);
  const shifts = endShifts(base, sel, { x: dx, y: dy });
  const bent: number[] = [];
  const next: Circuit = {
    ...base,
    components: base.components.map((c) => (sel.components.has(c.id) ? { ...c, x: c.x + dx, y: c.y + dy } : c)),
    wires: base.wires.map((w, i) => {
      const [a, b] = shifts[i];
      if (w.points.length < 2 || (!a && !b)) return w;
      if (a && b && same(a, b)) return { ...w, points: w.points.map((p) => ({ x: p.x + a.x, y: p.y + a.y })) };
      const straight = w.points.length === 2 && a && b && bodyShift(w, [a, b]);
      if (straight) return { ...w, points: w.points.map((p, k) => ({ x: p.x + [a, b][k]!.x, y: p.y + [a, b][k]!.y })) };
      bent.push(i);
      let pts = w.points;
      if (a) pts = dragWireEnd(pts, 0, a.x, a.y);
      if (b && pts.length > 1) pts = dragWireEnd(pts, pts.length - 1, b.x, b.y);
      return { ...w, points: pts.length > 1 ? pts : [pts[0], pts[0]] };
    }),
  };
  return reroute(base, next, bent);
}

export function removeSelection(circuit: Circuit, s: Selection): Circuit {
  const sel = selectedIds(s);
  return {
    ...circuit,
    components: circuit.components.filter((c) => !sel.components.has(c.id)),
    wires: circuit.wires.filter((w) => !sel.wires.has(w.id)),
    probes: (circuit.probes ?? []).filter((p) => !(p.target.type === 'pin' ? sel.components.has(p.target.componentId) : sel.wires.has(p.target.wireId))),
  };
}

/** Quarter turn clockwise: one part about itself, a group about its centre (with its inner wires). */
export function rotateSelection(circuit: Circuit, s: Selection): Circuit {
  const sel = selectedIds(s);
  if (!sel.components.size) return circuit;
  const turn = (c: CircuitComponent) => ({ ...c, rot: ((c.rot + 1) % 4) as Rotation });
  if (s?.type !== 'multi') return { ...circuit, components: circuit.components.map((c) => (sel.components.has(c.id) ? turn(c) : c)) };
  const parts = circuit.components.filter((c) => sel.components.has(c.id));
  const mid = (v: number[]) => Math.round((Math.min(...v) + Math.max(...v)) / 2);
  const cx = mid(parts.map((c) => c.x));
  const cy = mid(parts.map((c) => c.y));
  const spin = (p: Point) => ({ x: cx - (p.y - cy), y: cy + (p.x - cx) });
  const shifts = endShifts(circuit, sel, { x: 1, y: 1 }, true);
  return {
    ...circuit,
    components: circuit.components.map((c) => (sel.components.has(c.id) ? { ...turn(c), ...spin(c) } : c)),
    wires: circuit.wires.map((w, i) => (same(...shifts[i]) ? { ...w, points: w.points.map(spin) } : w)),
  };
}
