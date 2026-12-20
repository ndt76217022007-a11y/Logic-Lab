// 🧮 Đại số Boolean — giải & rút gọn hàm logic từng bước, có bìa Karnaugh.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  MAX_VARS,
  ParseError,
  bitsOf,
  derivation,
  flatten,
  impToProduct,
  impToSum,
  litCount,
  maxterm,
  minterm,
  parse,
  parseIndexList,
  productOf,
  solve,
  simplifyAlgebraically,
  sortVars,
  sumOf,
  toNNF,
  toText,
  truthValues,
  varsOf,
  defaultArrangement,
  type KArrangement,
  type LawStep,
  type Node,
  type Val,
} from '../boolean/engine';
import ExprView from '../boolean/ExprView';
import { buildLogicCircuit } from '../boolean/circuitGen';
import type { Circuit } from '../types/circuit';
import KarnaughMap, { GROUP_COLORS, KMapControls } from '../boolean/KarnaughMap';

type Mode = 'expr' | 'list' | 'table';

interface Example {
  label: string;
  group: string;
  mode: 'expr' | 'list';
  expr?: string;
  n?: number;
  names?: string;
  kind?: 'min' | 'max';
  terms?: string;
  dc?: string;
}

const EXAMPLES: Example[] = [
  { group: 'Ví dụ trong sách (Bài 2)', label: 'Tr.40 · Ví dụ 3: z = B(Ā + A + 1)', mode: 'expr', expr: "B(A' + A + 1)" },
  { group: 'Ví dụ trong sách (Bài 2)', label: 'Tr.42 · Hàm 3 biến có tùy định "X"', mode: 'list', n: 3, names: 'X3, X2, X1', kind: 'min', terms: '0, 5, 7', dc: '2, 3, 6' },
  { group: 'Ví dụ trong sách (Bài 2)', label: 'Tr.44 · f = Σ(2, 3, 7) — minterm', mode: 'list', n: 3, names: 'A, B, C', kind: 'min', terms: '2, 3, 7', dc: '' },
  { group: 'Ví dụ trong sách (Bài 2)', label: 'Tr.44 · f = Π(0, 2, 3) — maxterm', mode: 'list', n: 2, names: 'A, B', kind: 'max', terms: '0, 2, 3', dc: '' },
  { group: 'Ví dụ trong sách (Bài 2)', label: 'Tr.45 · f = Ā·B̄ + Ā·B (bìa 2 biến)', mode: 'expr', expr: "A'B' + A'B" },
  { group: 'Ví dụ trong sách (Bài 2)', label: 'Tr.46 · Hình 2.5: bảng sự thật 3 biến', mode: 'list', n: 3, names: 'A, B, C', kind: 'min', terms: '2, 3, 4, 6', dc: '' },
  { group: 'Ví dụ trong sách (Bài 2)', label: 'Tr.46 · f(a,b,c,d) = acd + āb + d̄', mode: 'expr', expr: "acd + a'b + d'" },
  { group: 'Luyện thêm', label: 'De Morgan: (A + B)‾ + Ā·B', mode: 'expr', expr: "(A + B)' + A'B" },
  { group: 'Luyện thêm', label: 'Đảo cả nhóm: ((A·B)‾ + C)‾', mode: 'expr', expr: "((AB)' + C)'" },
  { group: 'Luyện thêm', label: 'Định lý đồng thuận: AB + ĀC + BC', mode: 'expr', expr: "AB + A'C + BC" },
  { group: 'Luyện thêm', label: 'XOR 3 biến: A ⊕ B ⊕ C', mode: 'expr', expr: 'A ⊕ B ⊕ C' },
  { group: 'Luyện thêm', label: '4 biến: Σ(0,1,2,5,8,9,10)', mode: 'list', n: 4, names: 'A, B, C, D', kind: 'min', terms: '0, 1, 2, 5, 8, 9, 10', dc: '' },
  { group: 'Luyện thêm', label: '4 biến có X: Σ(1,3,7,11,15) + d(0,2,5)', mode: 'list', n: 4, names: 'A, B, C, D', kind: 'min', terms: '1, 3, 7, 11, 15', dc: '0, 2, 5' },
  { group: 'Luyện thêm', label: '5 biến: Σ(0,2,8,10,16,18,24,26,5,7,13,15)', mode: 'list', n: 5, names: 'A, B, C, D, E', kind: 'min', terms: '0,2,8,10,16,18,24,26,5,7,13,15', dc: '' },
];

const DEFAULT_NAMES = ['A', 'B', 'C', 'D', 'E', 'F'];

type Problem =
  | { ok: true; vars: string[]; values: Val[]; ast?: Node; nnf?: { node: Node; log: LawStep[] }; listInfo?: string }
  | { ok: false; error: string; pos?: number };

function cycle(v: Val): Val {
  return v === '0' ? '1' : v === '1' ? 'X' : '0';
}

const Step = ({ n, title, children, open = true }: { n: number; title: string; children: ReactNode; open?: boolean }) => (
  <details open={open} className="group mb-3 rounded border border-edge bg-[#12162a]">
    <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2">
      <span className="flex h-6 w-6 items-center justify-center rounded-full border border-glow-amber/60 font-pixel text-lg text-glow-amber">{n}</span>
      <span className="font-pixel text-lg tracking-wide text-slate-100">{title}</span>
      <span className="ml-auto text-[10px] text-slate-500 group-open:hidden">mở ▸</span>
    </summary>
    <div className="border-t border-edge px-3 py-2 text-[12px] leading-relaxed text-slate-300">{children}</div>
  </details>
);

const Big = ({ children }: { children: ReactNode }) => (
  <div className="my-1 rounded border border-glow-amber/40 bg-[#1a160a] px-3 py-2 font-mono text-[17px] text-glow-amber">{children}</div>
);

export default function BooleanSolver({ onClose, onBuild }: { onClose: () => void; onBuild: (c: Circuit) => void }) {
  const [mode, setMode] = useState<Mode>('expr');
  const [expr, setExpr] = useState("acd + a'b + d'");
  const [listN, setListN] = useState(3);
  const [listNames, setListNames] = useState('A, B, C');
  const [listKind, setListKind] = useState<'min' | 'max'>('min');
  const [listTerms, setListTerms] = useState('2, 3, 7');
  const [listDc, setListDc] = useState('');
  const [table, setTable] = useState<{ vars: string[]; values: Val[] }>({ vars: ['A', 'B', 'C'], values: Array(8).fill('0') as Val[] });
  const [highlight, setHighlight] = useState<number | null>(null);
  const [kmapSide, setKmapSide] = useState<'sop' | 'pos'>('sop');
  const [kLayout, setKLayout] = useState<{ key: string; arr: KArrangement; names: string[] } | null>(null);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // ------------------------------------------------------------ build the problem
  const problem: Problem = useMemo(() => {
    try {
      if (mode === 'expr') {
        const ast = flatten(parse(expr));
        const vars = sortVars(varsOf(ast));
        if (!vars.length) return { ok: false, error: `Biểu thức không có biến — luôn bằng ${truthValues(ast, [])[0]}` };
        if (vars.length > MAX_VARS) return { ok: false, error: `Tối đa ${MAX_VARS} biến (đang có ${vars.length}: ${vars.join(', ')})` };
        const log: LawStep[] = [];
        const nnf = flatten(toNNF(ast, log));
        return { ok: true, vars, values: truthValues(ast, vars), ast, nnf: { node: nnf, log } };
      }
      if (mode === 'list') {
        const given = listNames.split(/[\s,;]+/).filter(Boolean);
        const vars = Array.from({ length: listN }, (_, i) => given[i] ?? DEFAULT_NAMES[i]);
        if (new Set(vars).size !== vars.length) return { ok: false, error: 'Tên biến bị trùng' };
        const size = 1 << listN;
        const terms = parseIndexList(listTerms, size);
        const dcs = parseIndexList(listDc, size);
        const clash = terms.filter((t) => dcs.includes(t));
        if (clash.length) return { ok: false, error: `Ô ${clash.join(', ')} vừa nằm trong danh sách chính vừa là tùy định` };
        const base: Val = listKind === 'min' ? '0' : '1';
        const mark: Val = listKind === 'min' ? '1' : '0';
        const values = Array.from({ length: size }, (_, i): Val => (dcs.includes(i) ? 'X' : terms.includes(i) ? mark : base));
        return { ok: true, vars, values };
      }
      return { ok: true, vars: table.vars, values: table.values };
    } catch (e) {
      if (e instanceof ParseError) return { ok: false, error: e.message, pos: e.pos };
      return { ok: false, error: (e as Error).message };
    }
  }, [mode, expr, listN, listNames, listKind, listTerms, listDc, table]);

  const sol = useMemo(() => (problem.ok ? solve(problem.vars, problem.values) : null), [problem]);

  /** Step 2: simplify with the named laws, from the expression (or from the canonical Σ form). */
  const alg = useMemo(() => {
    if (!problem.ok || !sol) return null;
    if (problem.nnf) return { from: 'expr' as const, start: problem.nnf.node, ...simplifyAlgebraically(problem.nnf.node, problem.vars, sol.sop.expr) };
    if (sol.ones.length === 0 || sol.ones.length > 16) return null;
    const start = sumOf(sol.ones.map((i) => minterm(i, problem.vars)));
    return { from: 'canonical' as const, start, ...simplifyAlgebraically(start, problem.vars, sol.sop.expr) };
  }, [problem, sol]);

  // ------------------------------------------------------------ editing helpers
  const setCaret = (pos: number) =>
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  const insert = (s: string) => {
    const el = inputRef.current;
    const a = el?.selectionStart ?? expr.length;
    const z = el?.selectionEnd ?? expr.length;
    setExpr(expr.slice(0, a) + s + expr.slice(z));
    setCaret(a + s.length);
  };
  /** Đảo: complement the operand before the caret, or the selected part. */
  const invert = () => {
    const el = inputRef.current;
    const a = el?.selectionStart ?? expr.length;
    const z = el?.selectionEnd ?? expr.length;
    if (z > a) {
      const sel = expr.slice(a, z).trim();
      const wrapped = /^[A-Za-z][0-9]*$/.test(sel) ? `${sel}'` : `(${sel})'`;
      setExpr(expr.slice(0, a) + wrapped + expr.slice(z));
      setCaret(a + wrapped.length);
      return;
    }
    let p = a;
    while (p > 0 && expr[p - 1] === ' ') p--;
    if (p > 0 && expr[p - 1] === "'") {
      setExpr(expr.slice(0, p - 1) + expr.slice(p));
      setCaret(p - 1);
    } else if (p > 0 && /[A-Za-z0-9)]/.test(expr[p - 1])) {
      setExpr(expr.slice(0, p) + "'" + expr.slice(p));
      setCaret(p + 1);
    } else setNotice('Đặt con trỏ ngay sau một biến hoặc dấu “)”, hoặc bôi đen phần cần đảo.');
  };
  const backspace = () => {
    const el = inputRef.current;
    const a = el?.selectionStart ?? expr.length;
    const z = el?.selectionEnd ?? expr.length;
    if (z > a) {
      setExpr(expr.slice(0, a) + expr.slice(z));
      setCaret(a);
    } else if (a > 0) {
      setExpr(expr.slice(0, a - 1) + expr.slice(a));
      setCaret(a - 1);
    }
  };

  /** Clicking a K-map / truth-table cell switches to table input. */
  const toggleCell = (idx: number) => {
    if (!problem.ok) return;
    const values = [...problem.values];
    values[idx] = cycle(values[idx]);
    if (mode !== 'table') setNotice('Đã chuyển sang chế độ nhập bằng bảng/bìa — bấm ô để đổi 0 → 1 → X.');
    setTable({ vars: problem.vars, values });
    setMode('table');
  };

  const loadExample = (ex: Example) => {
    setNotice('');
    if (ex.mode === 'expr') {
      setMode('expr');
      setExpr(ex.expr!);
    } else {
      setMode('list');
      setListN(ex.n!);
      setListNames(ex.names!);
      setListKind(ex.kind!);
      setListTerms(ex.terms!);
      setListDc(ex.dc ?? '');
    }
  };

  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      setCopied('(không sao chép được)');
    }
  };

  const vars = problem.ok ? problem.vars : [];

  // K-map arrangement & display names; forgotten when the variables change.
  const varsKey = vars.join(',');
  const kOwn = kLayout && kLayout.key === varsKey ? kLayout : null;
  const kArr: KArrangement = kOwn?.arr ?? defaultArrangement(vars.length);
  const kLabels: string[] = kOwn?.names ?? vars;
  const kDisplay = vars.map((v, i) => kLabels[i]?.trim() || v);
  const fName = `f(${vars.join(',')})`;

  // ------------------------------------------------------------ render
  return (
    <aside className="flex w-[min(720px,56vw)] min-w-[420px] shrink-0 flex-col border-l border-edge bg-panel">
      <div className="flex items-center gap-2 border-b border-edge px-3 py-2">
        <span className="font-pixel text-xl tracking-widest text-glow-cyan">🧮 ĐẠI SỐ BOOLEAN</span>
        <select
          className="ml-auto max-w-[220px] rounded border border-edge bg-[#1c2140] px-2 py-1 text-[11px] text-slate-200"
          value=""
          onChange={(e) => {
            const ex = EXAMPLES[Number(e.target.value)];
            if (ex) loadExample(ex);
          }}
        >
          <option value="">Ví dụ…</option>
          {[...new Set(EXAMPLES.map((e) => e.group))].map((g) => (
            <optgroup key={g} label={g}>
              {EXAMPLES.map((e, i) =>
                e.group === g ? (
                  <option key={i} value={i}>
                    {e.label}
                  </option>
                ) : null,
              )}
            </optgroup>
          ))}
        </select>
        <button className="btn px-1.5" onClick={onClose} title="Đóng (K)">
          ✕
        </button>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3">
        {/* ---------------- input */}
        <div className="mb-3 rounded border border-edge bg-[#0f1221] p-3">
          <div className="mb-2 flex gap-1">
            {(
              [
                ['expr', 'Biểu thức'],
                ['list', 'Σ minterm / Π maxterm'],
                ['table', 'Bảng / bìa K'],
              ] as [Mode, string][]
            ).map(([m, l]) => (
              <button
                key={m}
                className={`btn ${mode === m ? 'btn-on' : ''}`}
                onClick={() => {
                  if (m === 'table' && problem.ok) setTable({ vars: problem.vars, values: problem.values });
                  setMode(m);
                  setNotice('');
                }}
              >
                {l}
              </button>
            ))}
          </div>

          {mode === 'expr' && (
            <>
              <div className="mb-2 flex min-h-[44px] items-end rounded border border-edge bg-ink px-3 py-2 text-[20px] text-glow-amber">
                {problem.ok && problem.ast ? (
                  <>
                    <span className="mr-2 font-mono text-[14px] text-slate-400">{fName} =</span>
                    <ExprView node={problem.ast} />
                  </>
                ) : (
                  <span className="text-[12px] text-glow-red">{problem.ok ? '' : problem.error}</span>
                )}
              </div>
              <input
                ref={inputRef}
                value={expr}
                onChange={(e) => {
                  setExpr(e.target.value);
                  setNotice('');
                }}
                spellCheck={false}
                className="w-full rounded border border-edge bg-ink px-2 py-1.5 font-mono text-[14px] text-slate-100 outline-none focus:border-glow-amber"
                placeholder="vd: A'B + (A + C)'·B"
              />
              {/* fixed-height row so the keypad never jumps */}
              <div className="h-4 overflow-hidden whitespace-pre font-mono text-[14px] leading-4 text-glow-red">
                {!problem.ok && problem.pos !== undefined && expr.trim() ? `${' '.repeat(problem.pos + 1)}▲` : ''}
              </div>
              <div className="mt-2 grid grid-cols-8 gap-1">
                {DEFAULT_NAMES.map((v) => (
                  <button key={v} className="btn py-1.5 font-mono text-[14px]" onClick={() => insert(v)}>
                    {v}
                  </button>
                ))}
                <button className="btn col-span-2 border-glow-cyan/60 py-1.5 text-glow-cyan" onClick={invert} title="Đảo (phủ định) biến/ngoặc ngay trước con trỏ, hoặc phần đang bôi đen. Bấm lần nữa để bỏ đảo.">
                  Đảo <span className="font-mono">x̄</span>
                </button>
                {[
                  ['+', ' + ', 'HOẶC (OR)'],
                  ['·', '·', 'VÀ (AND) — có thể viết liền AB'],
                  ['⊕', ' ⊕ ', 'XOR'],
                  ['(', '(', ''],
                  [')', ')', ''],
                  ['0', '0', 'hằng 0'],
                  ['1', '1', 'hằng 1'],
                ].map(([l, s, t]) => (
                  <button key={l} className="btn py-1.5 font-mono text-[14px]" onClick={() => insert(s)} title={t}>
                    {l}
                  </button>
                ))}
                <button className="btn py-1.5" onClick={backspace} title="Xóa ký tự">
                  ⌫
                </button>
                <button
                  className="btn col-span-2 py-1.5"
                  onClick={() => {
                    setExpr(expr.trim() ? `(${expr.trim()})'` : expr);
                    setCaret(expr.length + 3);
                  }}
                  title="Lấy phủ định của toàn bộ biểu thức"
                >
                  Đảo cả biểu thức
                </button>
                <button
                  className="btn col-span-2 py-1.5"
                  onClick={() => {
                    setExpr('');
                    setCaret(0);
                  }}
                >
                  Xóa hết
                </button>
              </div>
              <p className="mt-2 text-[10.5px] leading-snug text-slate-500">
                Gõ hoặc bấm nút. Phủ định: <span className="font-mono text-slate-300">A&apos;</span>, <span className="font-mono text-slate-300">(A+B)&apos;</span>,{' '}
                <span className="font-mono text-slate-300">!A</span> hoặc dán <span className="font-mono text-slate-300">Ā</span>. VÀ viết liền <span className="font-mono text-slate-300">AB</span> hoặc{' '}
                <span className="font-mono text-slate-300">A·B</span>, <span className="font-mono text-slate-300">A*B</span>. Tên biến dạng <span className="font-mono text-slate-300">x1, x2</span> cũng được.
                Biến được xếp theo thứ tự chữ cái (biến đầu là bit cao nhất).
              </p>
            </>
          )}

          {mode === 'list' && (
            <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5 text-[12px]">
              <span className="text-slate-400">Số biến</span>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5, 6].map((k) => (
                  <button
                    key={k}
                    className={`btn px-2 ${listN === k ? 'btn-on' : ''}`}
                    onClick={() => {
                      setListN(k);
                      setListNames(DEFAULT_NAMES.slice(0, k).join(', '));
                    }}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <span className="text-slate-400">Tên biến</span>
              <input value={listNames} onChange={(e) => setListNames(e.target.value)} className="rounded border border-edge bg-ink px-2 py-1 font-mono text-slate-100 outline-none focus:border-glow-amber" />
              <span className="text-slate-400">Dạng</span>
              <div className="flex gap-1">
                <button className={`btn ${listKind === 'min' ? 'btn-on' : ''}`} onClick={() => setListKind('min')}>
                  f = Σm (các ô = 1)
                </button>
                <button className={`btn ${listKind === 'max' ? 'btn-on' : ''}`} onClick={() => setListKind('max')}>
                  f = ΠM (các ô = 0)
                </button>
              </div>
              <span className="text-slate-400">{listKind === 'min' ? 'Σ(' : 'Π('}</span>
              <input value={listTerms} onChange={(e) => setListTerms(e.target.value)} placeholder="vd: 2, 3, 7 hoặc 0-3" className="rounded border border-edge bg-ink px-2 py-1 font-mono text-glow-amber outline-none focus:border-glow-amber" />
              <span className="text-slate-400">tùy định d(</span>
              <input value={listDc} onChange={(e) => setListDc(e.target.value)} placeholder="các ô “X” (không bắt buộc)" className="rounded border border-edge bg-ink px-2 py-1 font-mono text-glow-cyan outline-none focus:border-glow-cyan" />
              {!problem.ok && <span className="col-span-2 text-glow-red">{problem.error}</span>}
            </div>
          )}

          {mode === 'table' && (
            <div className="text-[12px] text-slate-400">
              <div className="mb-1.5 flex flex-wrap items-center gap-1">
                Số biến:
                {[1, 2, 3, 4, 5, 6].map((k) => (
                  <button
                    key={k}
                    className={`btn px-2 ${table.vars.length === k ? 'btn-on' : ''}`}
                    onClick={() => setTable({ vars: DEFAULT_NAMES.slice(0, k), values: Array(1 << k).fill('0') as Val[] })}
                  >
                    {k}
                  </button>
                ))}
                <button className="btn ml-2" onClick={() => setTable({ vars: table.vars, values: table.values.map(() => '0') })}>
                  Tất cả = 0
                </button>
              </div>
              Bấm vào ô của <b className="text-slate-200">bìa Karnaugh</b> (bước 5) hoặc cột <b className="text-slate-200">f</b> của bảng chân trị (bước 3) để đổi giá trị 0 → 1 → X.
            </div>
          )}
          {notice && <p className="mt-2 text-[11px] text-glow-cyan">{notice}</p>}
        </div>

        {problem.ok && sol && (
          <>
            {/* ---------------- 1 */}
            <Step n={1} title="Phân tích đề bài">
              {problem.ast ? (
                <>
                  <div>
                    Hàm có <b className="text-slate-100">{vars.length}</b> biến, thứ tự <span className="font-mono text-glow-cyan">{vars.join(', ')}</span> ({vars[0]} là bit có trọng số lớn nhất):
                  </div>
                  <Big>
                    {fName} = <ExprView node={problem.ast} />
                  </Big>
                  {problem.nnf && problem.nnf.log.length > 0 ? (
                    <>
                      <div className="mt-2 text-slate-400">Đưa dấu đảo vào sát từng biến (định lý De Morgan, phủ định kép…):</div>
                      <ol className="mt-1 space-y-1">
                        {problem.nnf.log.map((s, i) => (
                          <li key={i} className="rounded bg-[#0f1221] px-2 py-1">
                            <span className="text-[10.5px] text-glow-cyan">{s.law}</span>
                            <div className="font-mono text-[14px] text-slate-100">
                              <ExprView node={s.from} /> <span className="mx-1 text-slate-500">=</span> <ExprView node={s.to} />
                            </div>
                          </li>
                        ))}
                      </ol>
                      <div className="mt-2">Biểu thức tương đương (dấu đảo chỉ còn trên biến):</div>
                      <Big>
                        {fName} = <ExprView node={problem.nnf.node} />
                      </Big>
                    </>
                  ) : (
                    <div className="text-slate-500">Dấu đảo đã nằm sát biến — không cần dùng De Morgan.</div>
                  )}
                </>
              ) : (
                <Big>
                  {fName} = {sol.ones.length ? `Σ(${sol.ones.join(', ')})` : 'Σ()'}
                  {sol.dcs.length ? ` + d(${sol.dcs.join(', ')})` : ''}
                </Big>
              )}
            </Step>

            {/* ---------------- 2 · khai triển rút gọn bằng định luật */}
            <Step n={2} title="Rút gọn bằng các định luật (biến đổi đại số)">
              {!alg ? (
                <div className="text-slate-500">
                  {sol.ones.length === 0 ? 'Không có ô nào bằng 1 → f = 0.' : 'Hàm có quá nhiều minterm để biến đổi tay từng bước — xem lời giải bằng bìa Karnaugh (bước 5–7).'}
                </div>
              ) : (
                <>
                  <div className="text-slate-400">
                    {alg.from === 'expr'
                      ? 'Áp dụng lần lượt các định luật: trong từng ngoặc trước, khai triển (phân phối) nếu cần, rồi gom các số hạng.'
                      : `Xuất phát từ dạng tổng chuẩn (bước 4), gom dần các số hạng bằng định luật${sol.dcs.length ? ' (biến đổi đại số không dùng được ô tùy định X)' : ''}.`}
                  </div>
                  <div className="mt-1.5 space-y-0.5 rounded bg-[#0f1221] px-2 py-1.5">
                    <div className="flex flex-wrap items-end gap-2 font-mono text-[15px] text-slate-100">
                      <span className="text-slate-400">{fName} =</span>
                      <ExprView node={alg.start} />
                    </div>
                    {alg.lines.map((l, i) => (
                      <div key={i} className="flex flex-wrap items-end gap-x-3 gap-y-0.5 border-t border-edge/40 pt-0.5">
                        <span className="flex items-end gap-2 font-mono text-[15px] text-slate-100">
                          <span className="w-4 text-slate-500">=</span>
                          <ExprView node={l.expr} />
                        </span>
                        <span className="text-[10.5px] text-glow-cyan">{l.law}</span>
                      </div>
                    ))}
                  </div>
                  {alg.lines.length === 0 && <div className="mt-1 text-slate-500">Không áp dụng thêm được định luật nào — biểu thức đã ở dạng gọn.</div>}
                  <Big>
                    <div className="flex flex-wrap items-end gap-2">
                      <span>{fName} =</span>
                      <ExprView node={alg.final} />
                    </div>
                  </Big>
                  {alg.stopped && <div className="text-[11px] text-glow-amber">{alg.stopped}</div>}
                  {alg.minimal ? (
                    <div className="text-[11px] text-emerald-300">✓ Trùng với kết quả tối giản tìm bằng bìa Karnaugh (bước 8).</div>
                  ) : (
                    <div className="text-[11px] text-glow-amber">
                      Các định luật dừng ở đây; bìa Karnaugh {sol.dcs.length ? '(có dùng ô X) ' : ''}cho kết quả gọn hơn:{' '}
                      <ExprView node={sol.sop.expr} className="text-[13px] text-glow-amber" /> — xem bước 5–8.
                    </div>
                  )}
                </>
              )}
            </Step>

            {/* ---------------- 3 */}
            <Step n={3} title="Bảng chân trị (bảng sự thật)">
              <div className="scroll-thin max-h-[340px] overflow-auto">
                <table className="w-full border-collapse text-center font-mono text-[12px]">
                  <thead className="sticky top-0 bg-[#12162a]">
                    <tr>
                      <th className="border border-edge px-1 text-slate-500">Thứ tự</th>
                      {vars.map((v) => (
                        <th key={v} className="border border-edge px-1 text-glow-cyan">
                          {v}
                        </th>
                      ))}
                      <th className="border border-edge px-1 text-glow-amber">f</th>
                      <th className="border border-edge px-1 text-slate-400">Minterm (f = 1) / Maxterm (f = 0)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sol.values.map((v, i) => (
                      <tr key={i} className={v === '1' ? 'bg-[#1a160a]' : ''}>
                        <td className="border border-edge text-slate-500">{i}</td>
                        {bitsOf(i, vars.length).map((b, k) => (
                          <td key={k} className="border border-edge">
                            {b}
                          </td>
                        ))}
                        <td className="border border-edge p-0">
                          <button className={`w-full py-0.5 font-bold ${v === '1' ? 'text-glow-amber' : v === 'X' ? 'text-glow-cyan' : 'text-slate-500'}`} onClick={() => toggleCell(i)} title="Bấm để đổi 0 → 1 → X">
                            {v}
                          </button>
                        </td>
                        <td className="border border-edge px-2 text-left text-[13px]">
                          {v === '1' ? (
                            <span className="text-glow-amber">
                              m{i} = <ExprView node={minterm(i, vars)} />
                            </span>
                          ) : v === '0' ? (
                            <span className="text-slate-400">
                              M{i} = <ExprView node={maxterm(i, vars)} />
                            </span>
                          ) : (
                            <span className="text-glow-cyan">“X” tùy định</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Step>

            {/* ---------------- 3 */}
            <Step n={4} title="Dạng chuẩn đầy đủ (minterm Σ / maxterm Π)">
              <div className="text-slate-400">Tổng chuẩn: lấy các tổ hợp có f = 1; biến bằng 1 giữ nguyên, biến bằng 0 lấy đảo.</div>
              <Big>
                f = Σ<sub className="text-[10px]">{vars.join('')}</sub>({sol.ones.join(', ')}){sol.dcs.length ? ` + d(${sol.dcs.join(', ')})` : ''}
                {sol.ones.length > 0 && sol.ones.length <= 8 && (
                  <>
                    {' '}
                    = <ExprView node={sumOf(sol.ones.map((i) => minterm(i, vars)))} />
                  </>
                )}
              </Big>
              <div className="mt-2 text-slate-400">Tích chuẩn: lấy các tổ hợp có f = 0; biến bằng 0 giữ nguyên, biến bằng 1 lấy đảo.</div>
              <Big>
                f = Π<sub className="text-[10px]">{vars.join('')}</sub>({sol.zeros.join(', ')}){sol.dcs.length ? ` · d(${sol.dcs.join(', ')})` : ''}
                {sol.zeros.length > 0 && sol.zeros.length <= 8 && (
                  <>
                    {' '}
                    = <ExprView node={productOf(sol.zeros.map((i) => maxterm(i, vars)))} />
                  </>
                )}
              </Big>
            </Step>

            {/* ---------------- 4 */}
            <Step n={5} title="Bìa Karnaugh & gom nhóm">
              <div className="mb-2 flex flex-wrap items-center gap-1">
                <button className={`btn ${kmapSide === 'sop' ? 'btn-on' : ''}`} onClick={() => setKmapSide('sop')}>
                  Gom ô 1 → tổng các tích (SOP)
                </button>
                <button className={`btn ${kmapSide === 'pos' ? 'btn-on' : ''}`} onClick={() => setKmapSide('pos')}>
                  Gom ô 0 → tích các tổng (POS)
                </button>
              </div>
              <KMapControls
                vars={vars}
                labels={kLabels}
                arrangement={kArr}
                onArrangement={(a) => setKLayout({ key: varsKey, arr: a, names: kLabels })}
                onRename={(i, label) => setKLayout({ key: varsKey, arr: kArr, names: kLabels.map((l, k) => (k === i ? label : l)) })}
                onReset={() => setKLayout(null)}
              />
              <KarnaughMap
                vars={kDisplay}
                values={sol.values}
                arrangement={kArr}
                groups={(kmapSide === 'sop' ? sol.sop.terms : sol.pos.terms).map((t) => ({
                  bits: t.bits,
                  label: toText(kmapSide === 'sop' ? impToProduct(t.bits, kDisplay) : impToSum(t.bits, kDisplay)),
                }))}
                highlight={highlight}
                onHighlight={setHighlight}
                onCell={toggleCell}
              />
              <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-slate-400">
                <li>Hàng/cột ghi theo mã Gray: hai ô cạnh nhau hoặc đối xứng (kể cả mép trái–phải, trên–dưới) chỉ khác nhau một biến.</li>
                <li>Mỗi nhóm có 2ᵏ ô (1, 2, 4, 8…) hình chữ nhật; nhóm càng lớn càng loại được nhiều biến (k biến).</li>
                <li>Ô “X” được coi là 1 (hoặc 0) nếu giúp nhóm lớn hơn; không bắt buộc phải phủ.</li>
                {vars.length === 5 && <li>5 biến: hai bìa 4 biến đặt cạnh nhau; ô cùng vị trí ở hai bìa cũng là “kề nhau” (chỉ khác biến {vars[0]}).</li>}
                <li>Rê chuột lên một nhóm để làm nổi bật; bấm ô để sửa giá trị.</li>
              </ul>
            </Step>

            {/* ---------------- 5 */}
            <Step n={6} title="Tìm các nhóm nguyên tố (Quine–McCluskey)" open={false}>
              <div className="mb-2 text-slate-400">
                Ghép từng cặp tổ hợp chỉ khác nhau đúng 1 bit (bit đó thay bằng “–”). Lặp lại tới khi không ghép được nữa. Những mục không ghép tiếp được (không có ✓) là{' '}
                <b className="text-slate-200">nhóm nguyên tố</b>. Ô tùy định được dùng để ghép nhưng không bắt buộc phủ.
              </div>
              {sol.sop.qm.rounds.map((r, ri) => (
                <div key={ri} className="mb-2">
                  <div className="mb-0.5 text-[11px] text-glow-cyan">
                    Vòng {ri + 1} · {ri === 0 ? 'các tổ hợp ban đầu' : `nhóm ${1 << ri} ô`}
                  </div>
                  <table className="w-full border-collapse font-mono text-[11.5px]">
                    <tbody>
                      {r.groups.map((g) =>
                        g.items.map((it, k) => (
                          <tr key={`${g.ones}-${it.imp.bits}`} className={k === 0 ? 'border-t-2 border-edge' : ''}>
                            {k === 0 && (
                              <td rowSpan={g.items.length} className="w-16 border border-edge text-center text-[10px] text-slate-500">
                                {g.ones} bit 1
                              </td>
                            )}
                            <td className="border border-edge px-1.5 text-slate-400">m({it.imp.ms.map((m) => (sol.dcs.includes(m) ? `(${m})` : m)).join(',')})</td>
                            <td className="border border-edge px-1.5 tracking-[0.2em] text-slate-100">{it.imp.bits}</td>
                            <td className="border border-edge px-1.5 text-[13px]">
                              <ExprView node={impToProduct(it.imp.bits, vars)} />
                            </td>
                            <td className={`w-6 border border-edge text-center ${it.used ? 'text-emerald-300' : 'text-glow-amber'}`}>{it.used ? '✓' : '★'}</td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </div>
              ))}
              {sol.ones.length > 0 && (
                <>
                  <div className="mb-1 mt-3 text-[11px] text-glow-cyan">Bảng phủ nhóm nguyên tố (★ = nhóm nguyên tố, ◆ = nhóm cốt yếu: là nhóm duy nhất phủ một ô)</div>
                  <div className="scroll-thin overflow-x-auto">
                    <table className="border-collapse text-center font-mono text-[11.5px]">
                      <thead>
                        <tr>
                          <th className="border border-edge px-1.5 text-left text-slate-500">Nhóm</th>
                          {sol.ones.map((m) => (
                            <th key={m} className="border border-edge px-1 text-glow-amber">
                              {m}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sol.sop.qm.primes.map((p, pi) => {
                          const chosen = sol.sop.cover.chosen.includes(pi);
                          const ess = sol.sop.cover.essentials.includes(pi);
                          return (
                            <tr key={p.bits} className={chosen ? 'bg-[#1a160a]' : 'opacity-60'}>
                              <td className="whitespace-nowrap border border-edge px-1.5 text-left text-[13px]">
                                {ess ? '◆ ' : chosen ? '● ' : '○ '}
                                <ExprView node={impToProduct(p.bits, vars)} />
                              </td>
                              {sol.ones.map((m) => {
                                const only = sol.sop.cover.chart.get(m)?.length === 1;
                                return (
                                  <td key={m} className={`border border-edge ${p.ms.includes(m) && only ? 'text-glow-red' : 'text-slate-200'}`}>
                                    {p.ms.includes(m) ? '✕' : ''}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    ◆ cốt yếu (bắt buộc chọn) · ● chọn thêm để phủ hết các ô còn lại với ít nhóm và ít biến nhất · ○ không cần. Dấu ✕ đỏ: ô chỉ có một nhóm phủ.
                  </div>
                </>
              )}
            </Step>

            {/* ---------------- 6 */}
            <Step n={7} title="Biến đổi đại số cho từng nhóm">
              {sol.ones.length === 0 ? (
                <div>Không có ô nào bằng 1 → f = 0.</div>
              ) : sol.zeros.length === 0 ? (
                <div>Mọi ô đều bằng 1 (hoặc X) → f = 1.</div>
              ) : (
                sol.sop.terms.map((t, gi) => {
                  const lines = derivation(t, vars);
                  const color = GROUP_COLORS[gi % GROUP_COLORS.length];
                  return (
                    <div
                      key={t.bits}
                      className="mb-2 rounded border-l-4 bg-[#0f1221] px-2 py-1.5"
                      style={{ borderColor: color }}
                      onMouseEnter={() => setHighlight(gi)}
                      onMouseLeave={() => setHighlight(null)}
                    >
                      <div className="text-[11px]" style={{ color }}>
                        Nhóm {gi + 1}: m({t.ms.join(', ')}) · {t.ms.length} ô → loại {vars.length - litCount(t.bits)} biến
                        {sol.sop.cover.essentials.some((e) => sol.sop.qm.primes[e].bits === t.bits) ? ' · cốt yếu' : ''}
                      </div>
                      {lines.length === 0 ? (
                        <div className="font-mono text-[14px] text-slate-100">
                          Ô đơn lẻ m{t.ms[0]} = <ExprView node={impToProduct(t.bits, vars)} /> (không gom được với ô nào)
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          {lines.map((l, i) => (
                            <div key={i} className="flex flex-wrap items-end gap-2 font-mono text-[14px] text-slate-100">
                              <span className="w-4 text-slate-500">{i === 0 ? '' : '='}</span>
                              <ExprView node={l.expr} />
                              <span className="font-sans text-[10.5px] text-slate-500">{i === 0 ? l.note : `(${l.note})`}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </Step>

            {/* ---------------- 7 */}
            <Step n={8} title="Kết quả rút gọn hoàn toàn">
              <div className="text-slate-400">Dạng tổng các tích tối giản (gom ô 1):</div>
              <Big>
                <div className="flex flex-wrap items-end gap-2">
                  <span>{fName} =</span>
                  <ExprView node={sol.sop.expr} className="text-[22px]" />
                </div>
              </Big>
              <div className="mt-2 text-slate-400">Dạng tích các tổng tối giản (gom ô 0):</div>
              <Big>
                <div className="flex flex-wrap items-end gap-2">
                  <span>{fName} =</span>
                  <ExprView node={sol.pos.expr} className="text-[22px]" />
                </div>
              </Big>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                {(['sop', 'pos'] as const).map((side) => {
                  const terms = sol[side].terms;
                  const lits = terms.reduce((s, t) => s + litCount(t.bits), 0);
                  const multi = terms.filter((t) => litCount(t.bits) > 1).length;
                  const nots = new Set(
                    terms.flatMap((t) => [...t.bits].flatMap((c, k) => ((side === 'sop' ? c === '0' : c === '1') ? [k] : []))),
                  ).size;
                  return (
                    <div key={side} className="rounded border border-edge bg-[#0f1221] px-2 py-1">
                      <div className="text-glow-cyan">{side === 'sop' ? 'SOP' : 'POS'}</div>
                      {terms.length} số hạng · {lits} biến (literal)
                      <br />
                      Cổng: {multi} {side === 'sop' ? 'AND' : 'OR'}
                      {terms.length > 1 ? ` + 1 ${side === 'sop' ? 'OR' : 'AND'}` : ''}
                      {nots ? ` + ${nots} NOT` : ''}
                      <button className="btn mt-1 block px-1.5 py-0 text-[10px]" onClick={() => copy(side, toText(sol[side].expr))}>
                        {copied === side ? '✓ đã sao chép' : 'Sao chép'}
                      </button>
                      {sol[side].expr.t !== 'const' && (
                        <button
                          className="btn mt-1 block px-1.5 py-0 text-[10px]"
                          onClick={() => onBuild(buildLogicCircuit(sol[side].expr, vars, `F = ${toText(sol[side].expr)}`))}
                          title="Vẽ mạch cổng logic của kết quả này (thay mạch đang mở, Ctrl+Z để lấy lại)"
                        >
                          🔌 Vẽ mạch
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className={`mt-2 rounded px-2 py-1 text-[11.5px] ${sol.verified ? 'bg-[#0d1f18] text-emerald-300' : 'bg-[#2a0f16] text-glow-red'}`}>
                {sol.verified
                  ? `✓ Đã kiểm chứng: cả hai biểu thức cho đúng giá trị f ở mọi ${sol.ones.length + sol.zeros.length} tổ hợp xác định${sol.dcs.length ? ` (bỏ qua ${sol.dcs.length} ô tùy định)` : ''}.`
                  : '✗ Kết quả chưa khớp bảng chân trị — vui lòng báo lỗi.'}
              </div>
              <p className="mt-1 text-[10.5px] text-slate-500">
                Có thể tồn tại cách gom khác cho kết quả cùng độ dài. Phần tối giản dùng phương pháp Quine–McCluskey và tìm phủ tối thiểu chính xác (ít số hạng, rồi ít biến).
              </p>
            </Step>
          </>
        )}
      </div>
    </aside>
  );
}
