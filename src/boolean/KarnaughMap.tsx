// Interactive Karnaugh map (1–6 variables), textbook orientation, Gray-code
// headers, minterm index in each cell, coloured groups for the chosen terms.
import { covers, defaultArrangement, kmapLayout, type KArrangement, type Val } from './engine';

export const GROUP_COLORS = ['#ffc94a', '#4de8ff', '#ff5fa2', '#5dff9b', '#8b7bff', '#ff8a4a', '#e0e46a', '#5aa9ff'];

interface Props {
  vars: string[];
  values: Val[];
  groups: { bits: string; label: string }[];
  arrangement?: KArrangement;
  highlight: number | null;
  onHighlight?: (i: number | null) => void;
  onCell?: (index: number) => void;
}

export default function KarnaughMap({ vars, values, groups, arrangement, highlight, onHighlight, onCell }: Props) {
  const maps = kmapLayout(vars, arrangement);
  const big = vars.length >= 6;
  const cell = big ? 'h-8 w-9' : 'h-11 w-12';
  return (
    <div>
      <div className="flex flex-wrap gap-4">
        {maps.map((m, mi) => (
          <div key={mi}>
            {m.title && <div className="mb-1 text-center font-mono text-[11px] text-glow-cyan">{m.title}</div>}
            <table className="border-collapse font-mono text-[11px]">
              <thead>
                <tr>
                  <th className="relative h-8 w-14 border-b border-r border-edge text-[10px] text-slate-400">
                    <span className="absolute right-1 top-0.5 text-glow-amber">{m.colVars.join('') || ' '}</span>
                    <span className="absolute bottom-0.5 left-1 text-glow-cyan">{m.rowVars.join('') || ' '}</span>
                  </th>
                  {m.cols.map((c) => (
                    <th key={c} className="border-b border-edge px-1 text-glow-amber">
                      {c || '—'}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m.rows.map((r, ri) => (
                  <tr key={r || 'only'}>
                    <th className="border-r border-edge pr-1.5 text-right text-glow-cyan">{r || '—'}</th>
                    {m.cols.map((c, ci) => {
                      const idx = m.index(ri, ci);
                      const v = values[idx] ?? '0';
                      const inGroups = groups.flatMap((g, gi) => (covers(g.bits, idx) ? [gi] : []));
                      const hot = highlight !== null && inGroups.includes(highlight);
                      const ring = inGroups.length ? GROUP_COLORS[inGroups[0] % GROUP_COLORS.length] : undefined;
                      return (
                        <td key={c} className="p-0.5">
                          <button
                            onClick={() => onCell?.(idx)}
                            onMouseEnter={() => inGroups.length && onHighlight?.(inGroups[0])}
                            onMouseLeave={() => onHighlight?.(null)}
                            title={`m${idx} · ${vars.map((x, k) => `${x}=${(idx >> (vars.length - 1 - k)) & 1}`).join(', ')} · bấm để đổi 0 → 1 → X`}
                            className={`relative ${cell} rounded border text-center transition-colors ${
                              hot ? 'scale-105' : ''
                            } ${v === '1' ? 'bg-[#2a2410] text-glow-amber' : v === 'X' ? 'bg-[#16243a] text-glow-cyan' : 'bg-[#0f1221] text-slate-500'}`}
                            style={{
                              borderColor: ring ?? '#262c4a',
                              boxShadow: hot && ring ? `0 0 0 2px ${ring}, 0 0 12px ${ring}` : ring ? `inset 0 0 0 1px ${ring}` : undefined,
                            }}
                          >
                            <span className={`font-pixel ${big ? 'text-lg' : 'text-2xl'} leading-none`}>{v}</span>
                            <span className="absolute left-0.5 top-0 text-[8px] text-slate-500">{idx}</span>
                            {inGroups.length > 0 && (
                              <span className="absolute bottom-0.5 left-0 right-0 flex justify-center gap-[2px]">
                                {inGroups.map((g) => (
                                  <span key={g} className="h-[3px] w-[6px] rounded-sm" style={{ background: GROUP_COLORS[g % GROUP_COLORS.length] }} />
                                ))}
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      {groups.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {groups.map((g, i) => (
            <span
              key={g.bits}
              onMouseEnter={() => onHighlight?.(i)}
              onMouseLeave={() => onHighlight?.(null)}
              className={`cursor-default rounded border px-1.5 py-0.5 font-mono text-[11px] ${highlight === i ? 'bg-[#1b1f38]' : ''}`}
              style={{ borderColor: GROUP_COLORS[i % GROUP_COLORS.length], color: GROUP_COLORS[i % GROUP_COLORS.length] }}
            >
              ■ {g.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ arrangement & rename controls
interface ControlsProps {
  /** Original variable names (from the problem). */
  vars: string[];
  /** Display names (renamed). */
  labels: string[];
  arrangement: KArrangement;
  onArrangement: (a: KArrangement) => void;
  onRename: (index: number, label: string) => void;
  onReset: () => void;
}

export function KMapControls({ vars, labels, arrangement, onArrangement, onRename, onReset }: ControlsProps) {
  const n = vars.length;
  const a = arrangement;
  const flat = [...a.split, ...a.cols, ...a.rows];
  const s = a.split.length;
  const c = a.cols.length;
  const r = a.rows.length;
  const build = (order: number[], nCol: number): KArrangement => ({
    split: order.slice(0, s),
    cols: order.slice(s, s + nCol),
    rows: order.slice(s + nCol),
  });
  const move = (pos: number, d: -1 | 1) => {
    const q = pos + d;
    if (q < 0 || q >= flat.length) return;
    const order = [...flat];
    [order[pos], order[q]] = [order[q], order[pos]];
    onArrangement(build(order, c));
  };
  const canMore = c < 3 && r - 1 >= (n >= 2 ? 1 : 0);
  const canLess = c > 1 && r + 1 <= 3;
  const canSwap = r >= 1 && r <= 3;
  const isDefault = JSON.stringify(a) === JSON.stringify(defaultArrangement(n)) && labels.every((l, i) => l === vars[i]);

  const chip = (v: number, pos: number) => (
    <span key={v} className="inline-flex items-center rounded border border-edge bg-ink">
      <button className="px-1 text-slate-500 hover:text-white disabled:opacity-30" disabled={pos === 0} onClick={() => move(pos, -1)} title="Dời sang trái / lên nhóm trước">
        ◂
      </button>
      <input
        value={labels[v]}
        onChange={(e) => onRename(v, e.target.value)}
        title={`Đổi tên biến ${vars[v]}`}
        className="w-9 bg-transparent text-center font-mono text-[12px] text-slate-100 outline-none focus:text-glow-amber"
        style={{ width: `${Math.max(2, labels[v].length) + 1.2}ch` }}
      />
      <button className="px-1 text-slate-500 hover:text-white disabled:opacity-30" disabled={pos === flat.length - 1} onClick={() => move(pos, 1)} title="Dời sang phải / xuống nhóm sau">
        ▸
      </button>
    </span>
  );
  const group = (title: string, color: string, ids: number[], offset: number) => (
    <span className="inline-flex items-center gap-1">
      <span className={`text-[10.5px] ${color}`}>{title}</span>
      {ids.length ? ids.map((v, k) => chip(v, offset + k)) : <span className="text-[10.5px] text-slate-600">—</span>}
    </span>
  );

  return (
    <div className="mb-2 rounded border border-edge bg-[#0f1221] p-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {s > 0 && group('Tách bìa:', 'text-slate-300', a.split, 0)}
        {group('Cột:', 'text-glow-amber', a.cols, s)}
        {group('Hàng:', 'text-glow-cyan', a.rows, s + c)}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <button className="btn px-1.5 py-0.5 text-[10.5px]" disabled={!canSwap} onClick={() => onArrangement({ split: a.split, cols: a.rows, rows: a.cols })} title="Hoán đổi biến trên hàng và trên cột">
          ⇄ Đổi hàng ↔ cột
        </button>
        <span className="ml-1 text-[10.5px] text-slate-500">Số biến trên cột:</span>
        <button className="btn px-1.5 py-0.5 text-[10.5px]" disabled={!canLess} onClick={() => onArrangement(build(flat, c - 1))}>
          −
        </button>
        <span className="w-3 text-center font-mono text-[11px] text-slate-300">{c}</span>
        <button className="btn px-1.5 py-0.5 text-[10.5px]" disabled={!canMore} onClick={() => onArrangement(build(flat, c + 1))}>
          +
        </button>
        <button className="btn ml-auto px-1.5 py-0.5 text-[10.5px]" disabled={isDefault} onClick={onReset} title="Trở về cách xếp và tên biến như sách">
          ↺ Như sách
        </button>
      </div>
      <p className="mt-1 text-[10px] leading-snug text-slate-500">
        ◂ ▸ đổi thứ tự hoặc chuyển biến giữa cột và hàng · gõ vào ô để đổi tên biến (chỉ đổi cách hiển thị trên bìa) · mỗi phía tối đa 3 biến. Đổi cách xếp chỉ làm các ô dịch chỗ — kết quả rút gọn không đổi.
      </p>
    </div>
  );
}
