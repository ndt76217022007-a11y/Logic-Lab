// Renders a Boolean expression with real overbars (nested bars stack).
import type { ReactNode } from 'react';
import type { Node } from './engine';

export function Bar({ children }: { children: ReactNode }) {
  return (
    // Side margins keep the bars of neighbouring letters apart: ĀC̄ must not read as (AC)‾.
    <span className="mx-[2px] inline-block border-t-[1.5px] border-current pt-[1px] leading-[1.05]" style={{ marginTop: 2 }}>
      {children}
    </span>
  );
}

const simple = (n: Node) => n.t === 'var' || n.t === 'const' || (n.t === 'not' && (n.a.t === 'var' || n.a.t === 'const'));

function render(n: Node, parent: Node['t'] | 'top'): ReactNode {
  switch (n.t) {
    case 'var':
      return <span>{n.name}</span>;
    case 'const':
      return <span>{n.v}</span>;
    case 'not':
      return <Bar>{render(n.a, 'top')}</Bar>;
    case 'and': {
      const multi = n.xs.some((x) => (x.t === 'var' && x.name.length > 1) || (x.t === 'not' && x.a.t === 'var' && x.a.name.length > 1));
      // B·1 must not read as "B1": always show the dot next to a constant
      const dot = multi || !n.xs.every(simple) || n.xs.some((x) => x.t === 'const');
      return (
        <>
          {n.xs.map((x, i) => (
            <span key={i}>
              {i > 0 && dot && <span className="mx-[1px] text-slate-400">·</span>}
              {render(x, 'and')}
            </span>
          ))}
        </>
      );
    }
    case 'or': {
      const body = n.xs.map((x, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1 text-slate-400">+</span>}
          {render(x, 'or')}
        </span>
      ));
      return parent === 'and' || parent === 'xor' ? (
        <>
          <span className="text-slate-400">(</span>
          {body}
          <span className="text-slate-400">)</span>
        </>
      ) : (
        <>{body}</>
      );
    }
    case 'xor': {
      const body = n.xs.map((x, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1 text-slate-400">⊕</span>}
          {render(x, 'xor')}
        </span>
      ));
      return parent === 'and' ? (
        <>
          <span className="text-slate-400">(</span>
          {body}
          <span className="text-slate-400">)</span>
        </>
      ) : (
        <>{body}</>
      );
    }
  }
}

export default function ExprView({ node, className = '' }: { node: Node; className?: string }) {
  return <span className={`inline-flex flex-wrap items-end font-mono ${className}`}>{render(node, 'top')}</span>;
}
