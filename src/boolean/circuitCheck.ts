// Reads the circuit on the canvas as a combinational function: tries every
// combination of the switches, reads the LEDs and every gate output, and traces the gates back to an
// expression.
import type { Circuit } from '../types/circuit';
import { componentTitle } from '../engine/componentDefs';
import { compile, initRuntime, settle, type CompiledCircuit } from '../engine/simulator';
import { bitsOf, flatten, sortVars, type Node } from './engine';

export const MAX_INPUTS = 6;
export type OutVal = '0' | '1' | 'Z' | 'X' | '~'; // ~ = never settles

export interface CircuitOutput {
  /** Component id: an LED or a gate. */
  id: string;
  kind: 'led' | 'gate';
  label: string;
  values: OutVal[];
  /** Expression read from the gates, or null (loop, transistors, open input…). */
  expr: Node | null;
}
export interface CircuitAnalysis {
  problem?: string;
  warnings: string[];
  /** First input = most significant bit. */
  inputs: { id: string; label: string }[];
  outputs: CircuitOutput[];
}

function traceExpr(circuit: Circuit, cc: CompiledCircuit, names: Map<string, string>, net: number): Node | null {
  const driver = new Map<number, (() => Node | null) | 'many'>();
  const add = (n: number, f: () => Node | null) => {
    if (n >= 0) driver.set(n, driver.has(n) ? 'many' : f);
  };
  for (const s of cc.switches) add(s.net, () => ({ t: 'var', name: names.get(s.id)! }));
  for (const n of new Set(cc.vccNets)) add(n, () => ({ t: 'const', v: 1 }));
  for (const n of new Set(cc.gndNets)) add(n, () => ({ t: 'const', v: 0 }));
  const busy = new Set<number>();
  let budget = 400;
  const walk = (n: number): Node | null => {
    const d = driver.get(n);
    if (!d || d === 'many' || busy.has(n) || --budget < 0) return null;
    busy.add(n);
    const r = d();
    busy.delete(n);
    return r;
  };
  for (const g of cc.gates)
    add(g.out, () => {
      const xs: Node[] = [];
      for (const i of g.ins) {
        const x = walk(i);
        if (!x) return null;
        xs.push(x);
      }
      if (g.type === 'NOT') return { t: 'not', a: xs[0] };
      const t = g.type === 'AND' || g.type === 'NAND' ? 'and' : g.type === 'OR' || g.type === 'NOR' ? 'or' : 'xor';
      const body: Node = { t, xs };
      return g.type === 'NAND' || g.type === 'NOR' || g.type === 'XNOR' ? { t: 'not', a: body } : body;
    });
  // anything analog on the board can drive nets behind the gates' back
  if (circuit.components.some((c) => ['npn', 'pnp', 'diode', 'resistor', 'capacitor', 'inductor'].includes(c.kind))) return null;
  const e = walk(net);
  return e && flatten(e);
}

export function analyzeCircuit(circuit: Circuit): CircuitAnalysis {
  const res: CircuitAnalysis = { warnings: [], inputs: [], outputs: [] };
  const cs = circuit.components;
  const switches = cs.filter((c) => c.kind === 'switch');
  // LEDs first, then the output of every gate (same U1, U2… names as on the canvas)
  const gates = cs.filter((c) => c.kind === 'gate');
  const points = [
    ...cs.filter((c) => c.kind === 'led').map((c, k) => ({ id: c.id, kind: 'led' as const, pin: 'in', label: c.label ?? `LED${k + 1}` })),
    ...gates.map((c, k) => ({ id: c.id, kind: 'gate' as const, pin: 'OUT', label: c.label ?? `U${k + 1}` })),
  ];
  if (cs.some((c) => c.kind === 'ff' || c.kind === 'clock')) {
    res.problem = 'Mạch đang mở có Flip-Flop hoặc CLK (mạch tuần tự) nên không lập được bảng chân trị. Hãy tạo mạch A B C ở phía trên.';
    return res;
  }
  if (!switches.length) res.problem = 'Chưa có công tắc nào làm ngõ vào A, B, C.';
  else if (switches.length > MAX_INPUTS) res.problem = `Có ${switches.length} công tắc, chỉ kiểm tra được tối đa ${MAX_INPUTS}.`;
  else if (!points.length) res.problem = 'Chưa có cổng hay đèn LED nào để kiểm tra.';
  const labels = switches.map((s, i) => s.label ?? `IN${i + 1}`);
  if (!res.problem && new Set(labels).size !== labels.length) res.problem = 'Có hai công tắc trùng tên. Bấm vào công tắc để đổi tên trong Inspector.';
  if (res.problem) return res;

  res.inputs = sortVars(labels).map((label) => ({ label, id: switches[labels.indexOf(label)].id }));
  const names = new Map(res.inputs.map((i) => [i.id, i.label]));
  const cc = compile(circuit);

  // gate inputs that nothing is wired to
  const uses = new Map<number, number>();
  for (const net of [...cc.netOfPin.values(), ...cc.netOfWire.values()]) uses.set(net, (uses.get(net) ?? 0) + 1);
  for (const g of cc.gates) {
    const open = g.ins.filter((n) => uses.get(n) === 1).length;
    if (open) res.warnings.push(`Cổng ${points.find((p) => p.id === g.id)!.label} (${componentTitle(cs.find((c) => c.id === g.id)!)}) còn ${open} chân vào chưa nối (đọc là 0).`);
  }

  const nets = points.map((p) => cc.netOfPin.get(`${p.id}:${p.pin}`) ?? -1);
  const values: OutVal[][] = points.map(() => []);
  for (let i = 0; i < 1 << res.inputs.length; i++) {
    const bits = bitsOf(i, res.inputs.length);
    const s = settle(cc, new Map(res.inputs.map((x, k) => [x.id, bits[k] === 1])), initRuntime(cc), 600);
    nets.forEach((net, k) => {
      const l = net < 0 ? 'Z' : s.states[net].level;
      values[k].push(!s.stable ? '~' : l === 'H' ? '1' : l === 'L' ? '0' : l);
    });
  }
  res.outputs = points.map((p, k) => ({
    id: p.id,
    kind: p.kind,
    label: p.label,
    values: values[k],
    expr: nets[k] < 0 ? null : traceExpr(circuit, cc, names, nets[k]),
  }));
  return res;
}
