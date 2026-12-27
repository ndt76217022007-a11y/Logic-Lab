// 🔌 Mạch A B C — build a gate circuit fed by vertical A, B, C wires (by hand or
// from an expression) and check it: truth table, expression, minimal form.
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { Circuit } from '../types/circuit';
import { componentTitle } from '../engine/componentDefs';
import type { Selection } from '../engine/selection';
import ExprView from '../boolean/ExprView';
import { analyzeCircuit, type OutVal } from '../boolean/circuitCheck';
import { blankBoard, buildLogicCircuit } from '../boolean/circuitGen';
import { MAX_VARS, bitsOf, evalNode, flatten, parse, solve, sortVars, toText, varsOf, type Node, type Val } from '../boolean/engine';

interface Props {
  circuit: Circuit;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onChange: (next: Circuit, pushHistory: boolean) => void;
  onLoadCircuit: (c: Circuit) => void;
  onClose: () => void;
}

const SAMPLES = ["A'B + BC'", "(AB)' + C", 'AB + BC + AC', 'A ⊕ B ⊕ C', "(A + B)(A' + C)"];

type Parsed = { node: Node; vars: string[] } | { error: string };
function read(src: string): Parsed {
  try {
    const node = flatten(parse(src));
    const vars = sortVars(varsOf(node));
    if (!vars.length) return { error: 'Biểu thức phải có ít nhất một biến' };
    if (vars.length > MAX_VARS) return { error: `Tối đa ${MAX_VARS} biến` };
    return { node, vars };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

const COLOR: Record<OutVal, string> = {
  '1': 'text-glow-amber',
  '0': 'text-slate-500',
  Z: 'text-glow-cyan',
  X: 'text-glow-red',
  '~': 'text-glow-red',
};

export default function LogicCircuitPanel({ circuit, selection, onSelect, onChange, onLoadCircuit, onClose }: Props) {
  const [expr, setExpr] = useState("A'B + BC'");
  const [target, setTarget] = useState('');
  const [pick, setPick] = useState('');
  const parsed = read(expr);

  const deferred = useDeferredValue(circuit);
  const a = useMemo(() => analyzeCircuit(deferred), [deferred]);
  // clicking a gate or LED on the canvas makes it the output under test
  const clicked = selection?.type === 'component' ? selection.id : '';
  useEffect(() => {
    const own = a.outputs.filter((o) => o.compId === clicked);
    if (own.length) setPick((p) => (own.some((o) => o.id === p) ? p : own[0].id));
  }, [clicked, a]);
  const out = a.outputs.find((o) => o.id === pick) ?? a.outputs[0];
  const gateName = (id: string) => componentTitle(circuit.components.find((c) => c.id === id) ?? { kind: 'gate' });
  const vars = a.inputs.map((i) => i.label);
  const sol = useMemo(() => (out && out.values.every((v) => v === '0' || v === '1') ? solve(vars, out.values as Val[]) : null), [out]); // eslint-disable-line react-hooks/exhaustive-deps

  // row matching the switches as they are right now
  const live = a.inputs.reduce((s, i) => s * 2 + (circuit.components.find((c) => c.id === i.id)?.on ? 1 : 0), 0);
  const setInputs = (row: number) => {
    const bits = new Map(a.inputs.map((i, k) => [i.id, bitsOf(row, vars.length)[k] === 1]));
    onChange({ ...circuit, components: circuit.components.map((c) => (bits.has(c.id) ? { ...c, on: bits.get(c.id) } : c)) }, true);
  };

  // optional comparison with the function the exercise asks for (case-insensitive names)
  const goal = target.trim() && out ? read(target) : null;
  let goalError = goal && 'error' in goal ? goal.error : '';
  let want: string[] | null = null;
  if (goal && 'node' in goal) {
    const at = goal.vars.map((v) => {
      const exact = vars.indexOf(v);
      return exact >= 0 ? exact : vars.findIndex((l) => l.toUpperCase() === v.toUpperCase());
    });
    const miss = goal.vars.filter((_, i) => at[i] < 0);
    if (miss.length) goalError = `Mạch không có ngõ vào ${miss.join(', ')}`;
    else
      want = Array.from({ length: 1 << vars.length }, (_, r) => {
        const b = bitsOf(r, vars.length);
        return String(evalNode(goal.node, Object.fromEntries(goal.vars.map((v, i) => [v, b[at[i]]]))));
      });
  }
  const wrong = want && out ? want.filter((w, r) => w !== out.values[r]).length : 0;

  const head = 'mb-2 font-pixel text-lg tracking-widest text-slate-300';
  return (
    <aside className="flex w-[min(460px,42vw)] min-w-[340px] shrink-0 flex-col border-l border-edge bg-panel">
      <div className="flex items-center justify-between border-b border-edge px-3 py-2">
        <span className="font-pixel text-xl tracking-widest text-glow-cyan">🔌 MẠCH A B C</span>
        <button className="btn px-1.5" onClick={onClose} title="Đóng (M)">
          ✕
        </button>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3 text-[12px] text-slate-300">
        <section className="mb-3 rounded border border-edge bg-[#12162a] p-3">
          <h3 className={head}>1 · TẠO MẠCH</h3>
          <div className="mb-1 text-slate-400">Tự nối: bảng trống có sẵn các dây ngõ vào và đèn F</div>
          <div className="mb-3 flex flex-wrap gap-1">
            {[2, 3, 4].map((n) => {
              const v = ['A', 'B', 'C', 'D'].slice(0, n);
              return (
                <button key={n} className="btn" onClick={() => onLoadCircuit(blankBoard(v))}>
                  Dây {v.join(' ')}
                </button>
              );
            })}
          </div>
          <div className="mb-1 text-slate-400">Hoặc gõ biểu thức để web vẽ mạch</div>
          <input
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            spellCheck={false}
            aria-label="Biểu thức"
            className="w-full rounded border border-edge bg-ink px-2 py-1.5 font-mono text-[14px] text-slate-100 outline-none focus:border-glow-amber"
          />
          <div className="mt-1 flex min-h-[30px] items-center text-[17px] text-glow-amber">
            {'error' in parsed ? (
              <span className="text-[11.5px] text-glow-red">{parsed.error}</span>
            ) : (
              <>
                <span className="mr-2 font-mono text-[14px] text-slate-400">F =</span>
                <ExprView node={parsed.node} />
              </>
            )}
          </div>
          <button
            className="btn-primary text-base disabled:opacity-40"
            disabled={'error' in parsed}
            onClick={() => 'node' in parsed && onLoadCircuit(buildLogicCircuit(parsed.node, parsed.vars, `F = ${toText(parsed.node)}`))}
          >
            Vẽ mạch
          </button>
          <div className="mt-2 flex flex-wrap gap-1">
            {SAMPLES.map((s) => (
              <button key={s} className="btn px-1.5 text-[10.5px]" onClick={() => setExpr(s)}>
                {s}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10.5px] leading-snug text-slate-500">
            Tạo mạch sẽ thay mạch đang mở (Ctrl+Z để lấy lại). Cách nối: chọn cổng ở hộp CỔNG LOGIC, đặt lên lưới, rồi kéo từ chân cổng tới dây A, B, C. Nơi dây nối
            với nhau có chấm tròn; hai dây chỉ cắt ngang thì không nối.
          </p>
        </section>

        <section className="rounded border border-edge bg-[#12162a] p-3">
          <h3 className={head}>2 · KIỂM TRA MẠCH</h3>
          {a.problem || !out ? (
            <p className="text-slate-400">{a.problem}</p>
          ) : (
            <>
              <div className="mb-1 text-slate-400">Ngõ ra cần kiểm tra: bấm vào cổng hoặc IC trên mạch, hoặc chọn ở đây</div>
              <div className="mb-2 flex flex-wrap gap-1">
                {a.outputs.map((o) => (
                  <button
                    key={o.id}
                    className={`btn px-2 ${o.id === out.id ? 'btn-on' : ''}`}
                    onClick={() => {
                      setPick(o.id);
                      onSelect({ type: 'component', id: o.compId });
                    }}
                  >
                    {o.label}
                    <span className="ml-1 text-[10px] text-slate-500">{o.kind === 'led' ? 'đèn' : gateName(o.compId)}</span>
                  </button>
                ))}
              </div>
              <div className="mb-2 rounded border border-edge bg-ink px-2 py-1 font-mono text-[14px]">
                {a.inputs.map((i, k) => `${i.label}=${bitsOf(live, vars.length)[k]}`).join(' ')} →{' '}
                <b className={COLOR[out.values[live]]}>
                  {out.label} = {out.values[live]}
                </b>
              </div>
              {a.warnings.map((w, i) => (
                <p key={i} className="mb-1 text-glow-amber">
                  ⚠ {w}
                </p>
              ))}
              {out.expr && (
                <div className="mb-1 text-[16px] text-glow-amber">
                  <div className="text-[11px] text-slate-400">Biểu thức đọc từ các cổng</div>
                  <span className="mr-2 font-mono text-[14px] text-slate-400">{out.label} =</span>
                  <ExprView node={out.expr} />
                </div>
              )}
              {sol ? (
                <div className="mb-2 text-[16px] text-emerald-300">
                  <div className="text-[11px] text-slate-400">Rút gọn</div>
                  <span className="mr-2 font-mono text-[14px] text-slate-400">{out.label} =</span>
                  <ExprView node={sol.sop.expr} />
                </div>
              ) : out.values.every((v) => v === 'Z') ? (
                <p className="mb-2 text-slate-400">Đèn {out.label} chưa được nối. Kéo dây từ ngõ ra của cổng tới đèn, hoặc bấm vào một cổng để kiểm tra riêng cổng đó.</p>
              ) : (
                <p className="mb-2 text-glow-red">
                  Ngõ ra có giá trị không xác định: Z = chưa nối tới nguồn nào, X = hai ngõ ra nối chung bị chập, ~ = mạch dao động không ổn định.
                </p>
              )}

              <label className="mb-1 block text-slate-400" htmlFor="goal">
                So với đề bài (không bắt buộc)
              </label>
              <input
                id="goal"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                spellCheck={false}
                placeholder="vd: AB + C'"
                className="w-full rounded border border-edge bg-ink px-2 py-1 font-mono text-[13px] text-slate-100 outline-none focus:border-glow-amber"
              />
              <div className="mt-1 min-h-[18px]">
                {goalError ? (
                  <span className="text-glow-red">{goalError}</span>
                ) : want ? (
                  wrong ? (
                    <span className="text-glow-red">✗ Sai {wrong} dòng (tô đỏ trong bảng)</span>
                  ) : (
                    <span className="text-emerald-300">✓ Mạch đúng với đề bài ở mọi tổ hợp</span>
                  )
                ) : null}
              </div>

              <table className="mt-1 w-full border-collapse text-center font-mono text-[12.5px]">
                <thead>
                  <tr>
                    {vars.map((v) => (
                      <th key={v} className="border border-edge px-1 py-0.5 text-glow-cyan">
                        {v}
                      </th>
                    ))}
                    <th className="border border-edge px-1 py-0.5 text-glow-amber">{out.label}</th>
                    {want && <th className="border border-edge px-1 py-0.5 text-slate-300">Đề</th>}
                  </tr>
                </thead>
                <tbody>
                  {out.values.map((v, r) => (
                    <tr
                      key={r}
                      onClick={() => setInputs(r)}
                      title="Bấm để đặt các công tắc theo dòng này"
                      className={`cursor-pointer hover:bg-[#1b1f38] ${want && want[r] !== v ? 'bg-[#2a0f16]' : r === live ? 'bg-[#2a2410]' : ''}`}
                    >
                      {bitsOf(r, vars.length).map((b, k) => (
                        <td key={k} className="border border-edge py-0.5">
                          {k === 0 && r === live ? '▸ ' : ''}
                          {b}
                        </td>
                      ))}
                      <td className={`border border-edge font-bold ${COLOR[v]}`}>{v}</td>
                      {want && <td className="border border-edge">{want[r]}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-[10.5px] text-slate-500">▸ là dòng ứng với công tắc hiện tại. Bấm một dòng để đặt A, B, C theo dòng đó và xem dây sáng trên mạch.</p>
            </>
          )}
        </section>
      </div>
    </aside>
  );
}
