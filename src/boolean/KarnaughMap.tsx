// Interactive Karnaugh map (1–6 variables), textbook orientation, Gray-code
// headers, minterm index in each cell, coloured groups for the chosen terms.
import { covers, kmapLayout, type Val } from './engine';

export const GROUP_COLORS = ['#ffc94a', '#4de8ff', '#ff5fa2', '#5dff9b', '#8b7bff', '#ff8a4a', '#e0e46a', '#5aa9ff'];

interface Props {
  vars: string[];
  values: Val[];
  groups: { bits: string; label: string }[];
  highlight: number | null;
  onHighlight?: (i: number | null) => void;
  onCell?: (index: number) => void;
}

export default function KarnaughMap({ vars, values, groups, highlight, onHighlight, onCell }: Props) {
  const maps = kmapLayout(vars);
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
