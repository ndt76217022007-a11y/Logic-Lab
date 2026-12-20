// Boolean expression → gate circuit in the textbook style: the inputs A, B, C…
// run down as vertical wires on the left and every gate taps the wire it needs.
//
// Layout: each input pin of the expression tree owns its own band of rows, gates
// sit in columns by depth, and each gate input turns in its own vertical channel
// (outermost input = nearest to the gate), so wires never overlap each other.
import type { Circuit, CircuitComponent, ComponentKind, GateType, Point, Probe, Wire } from '../types/circuit';
import { gateGeometry, newId } from '../engine/componentDefs';
import { flatten, type Node } from './engine';

const RAIL_PITCH = 4;
const COL_W = 10;
const TOP = 5;

const comp = (kind: ComponentKind, x: number, y: number, extra: Partial<CircuitComponent> = {}): CircuitComponent => ({
  id: newId(kind),
  kind,
  x,
  y,
  rot: 0,
  ...extra,
});
const wire = (...pts: [number, number][]): Wire => {
  // drop zero-length steps
  const points: Point[] = [];
  for (const [x, y] of pts) {
    const l = points[points.length - 1];
    if (!l || l.x !== x || l.y !== y) points.push({ x, y });
  }
  return { id: newId('w'), points };
};
const pinProbe = (label: string, c: CircuitComponent, pinId: string): Probe => ({
  id: newId('p'),
  label,
  target: { type: 'pin', componentId: c.id, pinId },
});

// ------------------------------------------------------------------ expression → gate tree
type Plan = { k: 'in'; name: string } | { k: 'const'; v: 0 | 1 } | { k: 'gate'; type: GateType; kids: Plan[] };

const BASE = { and: 'AND', or: 'OR', xor: 'XOR' } as const;
const INVERTED = { and: 'NAND', or: 'NOR', xor: 'XNOR' } as const;

/** Gates have at most 4 inputs: wider operations become a tree of the same gate. */
function group(type: 'AND' | 'OR' | 'XOR', kids: Plan[]): Plan[] {
  let cur = kids;
  while (cur.length > 4) {
    const next: Plan[] = [];
    for (let i = 0; i < cur.length; i += 4) {
      const part = cur.slice(i, i + 4);
      next.push(part.length === 1 ? part[0] : { k: 'gate', type, kids: part });
    }
    cur = next;
  }
  return cur;
}

function plan(n: Node): Plan {
  if (n.t === 'var') return { k: 'in', name: n.name };
  if (n.t === 'const') return { k: 'const', v: n.v };
  if (n.t !== 'not') return { k: 'gate', type: BASE[n.t], kids: group(BASE[n.t], n.xs.map(plan)) };
  const a = n.a;
  if (a.t === 'and' || a.t === 'or' || a.t === 'xor') return { k: 'gate', type: INVERTED[a.t], kids: group(BASE[a.t], a.xs.map(plan)) };
  return { k: 'gate', type: 'NOT', kids: [plan(a)] };
}

// ------------------------------------------------------------------ rails
function rails(vars: string[], bottom: number) {
  const switches = vars.map((v, i) => comp('switch', 2 + i * RAIL_PITCH, 2, { rot: 1, label: v, on: false }));
  const x = new Map(vars.map((v, i) => [v, 2 + i * RAIL_PITCH]));
  const wires = vars.map((v) => wire([x.get(v)!, 3], [x.get(v)!, bottom]));
  return { switches, x, wires, right: 2 + (vars.length - 1) * RAIL_PITCH };
}

/** Empty board: labelled input wires + an output LED, ready for hand wiring. */
export function blankBoard(vars: string[]): Circuit {
  const r = rails(vars, 24);
  const led = comp('led', r.right + 28, 12, { label: 'F' });
  return {
    name: `MẠCH ${vars.join(' ')}`,
    components: [...r.switches, led],
    wires: r.wires,
    probes: [...r.switches.map((s) => pinProbe(s.label!, s, 'out')), pinProbe('F', led, 'in')],
  };
}

export function buildLogicCircuit(expr: Node, vars: string[], name = 'MẠCH LOGIC'): Circuit {
  const root = plan(flatten(expr));
  const x0 = 2 + (vars.length - 1) * RAIL_PITCH;
  const components: CircuitComponent[] = [];
  const wires: Wire[] = [];
  let cursor = TOP;

  /** Places the subtree; returns where its signal leaves (x, y) and its column. */
  const place = (p: Plan, pad: boolean): { x: number; y: number; col: number } => {
    if (p.k === 'in') {
      const h = pad ? 3 : 2;
      const y = cursor + 1;
      cursor += h;
      return { x: 2 + vars.indexOf(p.name) * RAIL_PITCH, y, col: 0 };
    }
    if (p.k === 'const') {
      const y = cursor + (p.v ? 3 : 1);
      cursor += 4;
      components.push(comp(p.v ? 'vcc' : 'gnd', x0 + 2, y));
      return { x: x0 + 2, y, col: 0 };
    }
    const top = cursor;
    const kids = p.kids.map((k) => place(k, p.type === 'NOT'));
    const n = kids.length;
    const { ys, half, outX } = gateGeometry(n);
    const y = Math.round((kids[0].y + kids[n - 1].y) / 2);
    cursor = Math.max(cursor, top + Math.ceil(half * 2));
    const col = 1 + Math.max(...kids.map((k) => k.col));
    const gx = x0 + 8 + (col - 1) * COL_W;
    components.push(comp('gate', gx, y, { gateType: p.type, inputs: n }));
    // outermost input turns closest to the gate → no overlaps
    const above = kids.map((_, i) => i).filter((i) => kids[i].y < y + ys[i]);
    const below = kids.map((_, i) => i).filter((i) => kids[i].y > y + ys[i]).reverse();
    kids.forEach((k, i) => {
      const py = y + ys[i];
      const rank = Math.max(above.indexOf(i), below.indexOf(i));
      if (rank < 0) wires.push(wire([k.x, k.y], [gx - 2, py]));
      else wires.push(wire([k.x, k.y], [gx - 3 - rank, k.y], [gx - 3 - rank, py], [gx - 2, py]));
    });
    return { x: gx + outX, y, col };
  };

  const out = place(root, false);
  const ledX = Math.max(out.x, x0) + 5;
  const led = comp('led', ledX, out.y, { label: 'F' });
  wires.push(wire([out.x, out.y], [ledX - 1, out.y]));
  const r = rails(vars, cursor + 1);
  return {
    name,
    components: [...r.switches, ...components, led],
    wires: [...r.wires, ...wires],
    probes: [...r.switches.map((s) => pinProbe(s.label!, s, 'out')), pinProbe('F', led, 'in')],
  };
}
