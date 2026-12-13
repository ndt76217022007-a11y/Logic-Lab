// ---------------------------------------------------------------------------
// Boolean algebra engine (Bài 2 · Đại số Boolean):
//   parse → (De Morgan / NNF with a log of the laws used) → truth table →
//   canonical Σ minterm / Π maxterm → Quine–McCluskey prime implicants →
//   exact minimum cover → minimal SOP and POS, plus a K-map layout helper.
// Variable order: the first variable is the MSB, as in the textbook
// (f(A,B,C): row index = A·2² + B·2¹ + C·2⁰).
// ---------------------------------------------------------------------------

export type Node =
  | { t: 'var'; name: string }
  | { t: 'const'; v: 0 | 1 }
  | { t: 'not'; a: Node }
  | { t: 'and' | 'or' | 'xor'; xs: Node[] };

export type Val = '0' | '1' | 'X';

export const MAX_VARS = 6;

export class ParseError extends Error {
  constructor(
    message: string,
    public pos: number,
  ) {
    super(message);
  }
}

// ------------------------------------------------------------------ tokenizer
type Tok =
  | { k: 'var'; v: string; p: number }
  | { k: 'num'; v: 0 | 1; p: number }
  | { k: 'op'; v: '+' | '*' | '^' | '!' | "'" | '(' | ')'; p: number };

const OPS: Record<string, '+' | '*' | '^' | '!' | "'" | '(' | ')'> = {
  '+': '+',
  '∨': '+',
  '|': '+',
  '·': '*',
  '⋅': '*',
  '*': '*',
  '.': '*',
  '&': '*',
  '∧': '*',
  '×': '*',
  '⊕': '^',
  '^': '^',
  '!': '!',
  '~': '!',
  '¬': '!',
  "'": "'",
  '’': "'",
  '´': "'",
  '`': "'",
  '(': '(',
  '[': '(',
  '{': '(',
  ')': ')',
  ']': ')',
  '}': ')',
};

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      let j = i + 1;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      out.push({ k: 'var', v: src.slice(i, j), p: i });
      // combining overline / macron after a variable = complement (Ā)
      while (j < src.length && (src[j] === '̄' || src[j] === '̅')) {
        out.push({ k: 'op', v: "'", p: j });
        j++;
      }
      i = j;
      continue;
    }
    if (ch === '0' || ch === '1') {
      out.push({ k: 'num', v: ch === '1' ? 1 : 0, p: i });
      i++;
      continue;
    }
    const op = OPS[ch];
    if (op) {
      out.push({ k: 'op', v: op, p: i });
      i++;
      continue;
    }
    throw new ParseError(`Ký tự không hợp lệ “${ch}”`, i);
  }
  return out;
}

// ------------------------------------------------------------------ parser
// or  := xor ('+' xor)*
// xor := and ('⊕' and)*
// and := unary (('·')? unary)*        (juxtaposition = AND: AB, a'b)
// unary := '!' unary | atom ("'")*
// atom := VAR | 0 | 1 | '(' or ')'
export function parse(src: string): Node {
  const toks = tokenize(src);
  if (!toks.length) throw new ParseError('Chưa nhập biểu thức', 0);
  let i = 0;
  const peek = () => toks[i];
  const isOp = (t: Tok | undefined, v: string) => !!t && t.k === 'op' && t.v === v;
  const startsOperand = (t: Tok | undefined) => !!t && (t.k === 'var' || t.k === 'num' || isOp(t, '(') || isOp(t, '!'));
  const endPos = () => (toks[i] ? toks[i].p : src.length);

  const parseOr = (): Node => {
    const xs = [parseXor()];
    while (isOp(peek(), '+')) {
      i++;
      xs.push(parseXor());
    }
    return xs.length > 1 ? { t: 'or', xs } : xs[0];
  };
  const parseXor = (): Node => {
    const xs = [parseAnd()];
    while (isOp(peek(), '^')) {
      i++;
      xs.push(parseAnd());
    }
    return xs.length > 1 ? { t: 'xor', xs } : xs[0];
  };
  const parseAnd = (): Node => {
    const xs = [parseUnary()];
    for (;;) {
      if (isOp(peek(), '*')) {
        i++;
        xs.push(parseUnary());
      } else if (startsOperand(peek())) xs.push(parseUnary());
      else break;
    }
    return xs.length > 1 ? { t: 'and', xs } : xs[0];
  };
  const parseUnary = (): Node => {
    if (isOp(peek(), '!')) {
      i++;
      return { t: 'not', a: parseUnary() };
    }
    let a = parseAtom();
    while (isOp(peek(), "'")) {
      i++;
      a = { t: 'not', a };
    }
    return a;
  };
  const parseAtom = (): Node => {
    const t = peek();
    if (!t) throw new ParseError('Biểu thức bị thiếu toán hạng ở cuối', src.length);
    if (t.k === 'var') {
      i++;
      return { t: 'var', name: t.v };
    }
    if (t.k === 'num') {
      i++;
      return { t: 'const', v: t.v };
    }
    if (isOp(t, '(')) {
      i++;
      const e = parseOr();
      if (!isOp(peek(), ')')) throw new ParseError('Thiếu dấu đóng ngoặc “)”', endPos());
      i++;
      return e;
    }
    throw new ParseError(`Không mong đợi “${src[t.p]}” ở đây`, t.p);
  };

  const node = parseOr();
  if (i < toks.length) {
    const t = toks[i];
    throw new ParseError(isOp(t, ')') ? 'Thừa dấu đóng ngoặc “)”' : `Không mong đợi “${src[t.p]}” ở đây`, t.p);
  }
  return node;
}

// ------------------------------------------------------------------ helpers
export function varsOf(n: Node, acc = new Set<string>()): Set<string> {
  if (n.t === 'var') acc.add(n.name);
  else if (n.t === 'not') varsOf(n.a, acc);
  else if (n.t !== 'const') n.xs.forEach((x) => varsOf(x, acc));
  return acc;
}

export const sortVars = (vs: Iterable<string>) => [...vs].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

export function evalNode(n: Node, env: Record<string, number>): number {
  switch (n.t) {
    case 'var':
      return env[n.name] ?? 0;
    case 'const':
      return n.v;
    case 'not':
      return 1 - evalNode(n.a, env);
    case 'and':
      return n.xs.every((x) => evalNode(x, env)) ? 1 : 0;
    case 'or':
      return n.xs.some((x) => evalNode(x, env)) ? 1 : 0;
    case 'xor':
      return n.xs.reduce((s, x) => s ^ evalNode(x, env), 0);
  }
}

export function bitsOf(index: number, n: number): number[] {
  return Array.from({ length: n }, (_, k) => (index >> (n - 1 - k)) & 1);
}

export function truthValues(node: Node, vars: string[]): Val[] {
  const n = vars.length;
  return Array.from({ length: 1 << n }, (_, i) => {
    const b = bitsOf(i, n);
    const env: Record<string, number> = {};
    vars.forEach((v, k) => (env[v] = b[k]));
    return evalNode(node, env) ? '1' : '0';
  });
}

/** Text form with ' for complement (for copying). */
export function toText(n: Node, parent: Node['t'] | 'top' = 'top'): string {
  switch (n.t) {
    case 'var':
      return n.name;
    case 'const':
      return String(n.v);
    case 'not':
      return n.a.t === 'var' || n.a.t === 'const' ? `${toText(n.a)}'` : `(${toText(n.a)})'`;
    case 'and': {
      const multi = n.xs.some((x) => x.t === 'var' && x.name.length > 1);
      const s = n.xs.map((x) => toText(x, 'and')).join(multi ? '·' : '');
      return s;
    }
    case 'or': {
      const s = n.xs.map((x) => toText(x, 'or')).join(' + ');
      return parent === 'and' || parent === 'xor' ? `(${s})` : s;
    }
    case 'xor': {
      const s = n.xs.map((x) => toText(x, 'xor')).join(' ⊕ ');
      return parent === 'and' ? `(${s})` : s;
    }
  }
}

export function flatten(n: Node): Node {
  if (n.t === 'not') return { t: 'not', a: flatten(n.a) };
  if (n.t === 'and' || n.t === 'or' || n.t === 'xor') {
    const xs: Node[] = [];
    for (const x of n.xs.map(flatten)) {
      if (x.t === n.t) xs.push(...x.xs);
      else xs.push(x);
    }
    return { t: n.t, xs };
  }
  return n;
}

// ------------------------------------------------------------------ De Morgan / NNF with a law log
export interface LawStep {
  law: string;
  from: Node;
  to: Node;
}

function expandXor(xs: Node[]): Node {
  return xs.reduce((a, b) => ({
    t: 'or',
    xs: [
      { t: 'and', xs: [a, { t: 'not', a: b }] },
      { t: 'and', xs: [{ t: 'not', a }, b] },
    ],
  }));
}

/** Push every NOT down onto the variables, logging each law applied. */
export function toNNF(n: Node, log: LawStep[]): Node {
  switch (n.t) {
    case 'var':
    case 'const':
      return n;
    case 'and':
    case 'or':
      return { t: n.t, xs: n.xs.map((x) => toNNF(x, log)) };
    case 'xor': {
      const e = expandXor(n.xs);
      log.push({ law: 'Khai triển XOR: A ⊕ B = A·B̄ + Ā·B', from: n, to: e });
      return toNNF(e, log);
    }
    case 'not': {
      const a = n.a;
      if (a.t === 'var') return n;
      if (a.t === 'const') {
        const to: Node = { t: 'const', v: a.v ? 0 : 1 };
        log.push({ law: 'Phủ định hằng: 0̄ = 1, 1̄ = 0', from: n, to });
        return to;
      }
      if (a.t === 'not') {
        log.push({ law: 'Phủ định kép: (Ā)‾ = A', from: n, to: a.a });
        return toNNF(a.a, log);
      }
      if (a.t === 'and') {
        const to: Node = { t: 'or', xs: a.xs.map((x) => ({ t: 'not', a: x })) };
        log.push({ law: 'De Morgan: (A·B)‾ = Ā + B̄', from: n, to });
        return toNNF(to, log);
      }
      if (a.t === 'or') {
        const to: Node = { t: 'and', xs: a.xs.map((x) => ({ t: 'not', a: x })) };
        log.push({ law: 'De Morgan: (A + B)‾ = Ā·B̄', from: n, to });
        return toNNF(to, log);
      }
      // ¬(A ⊕ B)
      const e = expandXor(a.xs);
      log.push({ law: 'Khai triển XOR: A ⊕ B = A·B̄ + Ā·B', from: a, to: e });
      return toNNF({ t: 'not', a: e }, log);
    }
  }
}

// ------------------------------------------------------------------ implicants & terms
/** An implicant: one char per variable, '0' / '1' / '-' (eliminated). */
export interface Imp {
  bits: string;
  ms: number[];
}

export const litCount = (bits: string) => [...bits].filter((c) => c !== '-').length;

/** Product term for an implicant (SOP): '1' → x, '0' → x̄. Empty = 1. */
export function impToProduct(bits: string, vars: string[]): Node {
  const lits: Node[] = [];
  [...bits].forEach((c, k) => {
    if (c === '1') lits.push({ t: 'var', name: vars[k] });
    if (c === '0') lits.push({ t: 'not', a: { t: 'var', name: vars[k] } });
  });
  if (!lits.length) return { t: 'const', v: 1 };
  return lits.length === 1 ? lits[0] : { t: 'and', xs: lits };
}

/** Sum term for an implicant of f̄ (POS): '1' → x̄, '0' → x. Empty = 0. */
export function impToSum(bits: string, vars: string[]): Node {
  const lits: Node[] = [];
  [...bits].forEach((c, k) => {
    if (c === '0') lits.push({ t: 'var', name: vars[k] });
    if (c === '1') lits.push({ t: 'not', a: { t: 'var', name: vars[k] } });
  });
  if (!lits.length) return { t: 'const', v: 0 };
  return lits.length === 1 ? lits[0] : { t: 'or', xs: lits };
}

export const minterm = (i: number, vars: string[]) => impToProduct(bitsOf(i, vars.length).join(''), vars);
export const maxterm = (i: number, vars: string[]) => impToSum(bitsOf(i, vars.length).join(''), vars);

export function sumOf(terms: Node[]): Node {
  if (!terms.length) return { t: 'const', v: 0 };
  return terms.length === 1 ? terms[0] : { t: 'or', xs: terms };
}
export function productOf(terms: Node[]): Node {
  if (!terms.length) return { t: 'const', v: 1 };
  return terms.length === 1 ? terms[0] : { t: 'and', xs: terms };
}

// ------------------------------------------------------------------ Quine–McCluskey
export interface QMItem {
  imp: Imp;
  used: boolean;
}
export interface QMRound {
  /** Groups by number of 1s. */
  groups: { ones: number; items: QMItem[] }[];
}

export function quineMcCluskey(n: number, ones: number[], dcs: number[]): { rounds: QMRound[]; primes: Imp[] } {
  const all = [...new Set([...ones, ...dcs])].sort((a, b) => a - b);
  const rounds: QMRound[] = [];
  const onesSet = new Set(ones);
  let current: Imp[] = all.map((m) => ({ bits: bitsOf(m, n).join(''), ms: [m] }));
  const primes = new Map<string, Imp>();
  let guard = 0;
  while (current.length && guard++ < 16) {
    const byOnes = new Map<number, QMItem[]>();
    for (const imp of current) {
      const k = [...imp.bits].filter((c) => c === '1').length;
      const list = byOnes.get(k) ?? [];
      list.push({ imp, used: false });
      byOnes.set(k, list);
    }
    const keys = [...byOnes.keys()].sort((a, b) => a - b);
    const next = new Map<string, Imp>();
    for (const k of keys) {
      const A = byOnes.get(k)!;
      const B = byOnes.get(k + 1);
      if (!B) continue;
      for (const a of A)
        for (const b of B) {
          let diff = -1;
          let count = 0;
          for (let p = 0; p < n; p++) {
            if (a.imp.bits[p] === b.imp.bits[p]) continue;
            if (a.imp.bits[p] === '-' || b.imp.bits[p] === '-') {
              count = 99;
              break;
            }
            diff = p;
            count++;
          }
          if (count !== 1) continue;
          a.used = true;
          b.used = true;
          const bits = a.imp.bits.slice(0, diff) + '-' + a.imp.bits.slice(diff + 1);
          if (!next.has(bits)) next.set(bits, { bits, ms: [...new Set([...a.imp.ms, ...b.imp.ms])].sort((x, y) => x - y) });
        }
    }
    rounds.push({ groups: keys.map((k) => ({ ones: k, items: byOnes.get(k)! })) });
    for (const k of keys) for (const it of byOnes.get(k)!) if (!it.used && it.imp.ms.some((m) => onesSet.has(m))) primes.set(it.imp.bits, it.imp);
    current = [...next.values()];
  }
  return { rounds, primes: [...primes.values()].sort((a, b) => a.ms[0] - b.ms[0] || litCount(a.bits) - litCount(b.bits)) };
}

export interface CoverResult {
  /** minterm → indices of primes covering it */
  chart: Map<number, number[]>;
  essentials: number[];
  chosen: number[];
  exact: boolean;
}

/** Essential primes first, then an exact minimum cover (fewest terms, then fewest literals). */
export function minimumCover(primes: Imp[], ones: number[]): CoverResult {
  const chart = new Map<number, number[]>();
  for (const m of ones) chart.set(m, primes.flatMap((p, i) => (p.ms.includes(m) ? [i] : [])));
  const essentials = [...new Set([...chart.values()].filter((l) => l.length === 1).map((l) => l[0]))];
  const covered = new Set<number>();
  for (const e of essentials) primes[e].ms.forEach((m) => covered.add(m));
  const rest = ones.filter((m) => !covered.has(m));
  let best: number[] | null = null;
  let bestLits = Infinity;
  let budget = 200000;
  const lits = (set: number[]) => set.reduce((s, i) => s + litCount(primes[i].bits), 0);
  const dfs = (chosen: number[], remaining: number[]) => {
    if (--budget < 0) return;
    if (!remaining.length) {
      const l = lits(chosen);
      if (!best || chosen.length < best.length || (chosen.length === best.length && l < bestLits)) {
        best = [...chosen];
        bestLits = l;
      }
      return;
    }
    if (best && chosen.length >= (best as number[]).length) {
      if (chosen.length > (best as number[]).length || lits(chosen) >= bestLits) return;
    }
    // branch on the minterm with the fewest options
    let pick = remaining[0];
    for (const m of remaining) if (chart.get(m)!.length < chart.get(pick)!.length) pick = m;
    for (const p of chart.get(pick)!) {
      const left = remaining.filter((m) => !primes[p].ms.includes(m));
      dfs([...chosen, p], left);
    }
  };
  dfs([], rest);
  const extra: number[] = best ?? [];
  return { chart, essentials, chosen: [...essentials, ...extra.filter((i) => !essentials.includes(i))], exact: budget >= 0 };
}

// ------------------------------------------------------------------ algebraic derivation of one group
export interface DerivLine {
  /** Expression on this line. */
  expr: Node;
  /** Law used to get here (empty for the first line). */
  note: string;
}

/**
 * Show how a prime implicant comes from its minterms, one variable at a time:
 *   Σm = X·v̄ + X·v = X·(v̄ + v) = X
 */
export function derivation(imp: Imp, vars: string[]): DerivLine[] {
  const dash = [...imp.bits].flatMap((c, k) => (c === '-' ? [k] : []));
  if (!dash.length) return [];
  const lines: DerivLine[] = [];
  // level j: positions dash[dash.length - j ..] are already eliminated
  const termsAt = (j: number) => {
    const fixed = dash.slice(0, dash.length - j); // still to be resolved into 0/1
    const out: string[] = [];
    for (let m = 0; m < 1 << fixed.length; m++) {
      const b = [...imp.bits];
      fixed.forEach((p, k) => (b[p] = String((m >> (fixed.length - 1 - k)) & 1)));
      out.push(b.join(''));
    }
    return out;
  };
  const start = termsAt(0);
  lines.push({ expr: sumOf(start.map((b) => impToProduct(b, vars))), note: `Σm(${imp.ms.join(', ')})` });
  for (let j = 1; j <= dash.length; j++) {
    const p = dash[dash.length - j];
    const v = vars[p];
    const merged = termsAt(j);
    // factored form: T·(v̄ + v)
    const factored = sumOf(
      merged.map((b) => {
        const base = impToProduct(b, vars);
        const pair: Node = { t: 'or', xs: [{ t: 'not', a: { t: 'var', name: v } }, { t: 'var', name: v }] };
        return base.t === 'const' ? pair : { t: 'and', xs: [...(base.t === 'and' ? base.xs : [base]), pair] };
      }),
    );
    lines.push({ expr: factored, note: `Đặt thừa số chung (luật phân phối), nhóm theo biến ${v}` });
    lines.push({ expr: sumOf(merged.map((b) => impToProduct(b, vars))), note: `${v}̄ + ${v} = 1 → loại biến ${v}` });
  }
  return lines;
}

// ------------------------------------------------------------------ full solve
export interface Solution {
  vars: string[];
  values: Val[];
  ones: number[];
  zeros: number[];
  dcs: number[];
  sop: { qm: ReturnType<typeof quineMcCluskey>; cover: CoverResult; terms: Imp[]; expr: Node };
  pos: { qm: ReturnType<typeof quineMcCluskey>; cover: CoverResult; terms: Imp[]; expr: Node };
  verified: boolean;
}

export function solve(vars: string[], values: Val[]): Solution {
  const n = vars.length;
  const ones: number[] = [];
  const zeros: number[] = [];
  const dcs: number[] = [];
  values.forEach((v, i) => (v === '1' ? ones : v === '0' ? zeros : dcs).push(i));

  const side = (on: number[]) => {
    const qm = quineMcCluskey(n, on, dcs);
    const cover = minimumCover(qm.primes, on);
    // Textbook order: by variable position (A before B…), complemented literal first.
    const key = (b: string) => b.replace(/-/g, '2');
    const terms = cover.chosen.map((i) => qm.primes[i]).sort((a, b) => key(a.bits).localeCompare(key(b.bits)));
    return { qm, cover, terms };
  };
  const s = side(ones);
  const p = side(zeros);
  const sopExpr = sumOf(s.terms.map((t) => impToProduct(t.bits, vars)));
  const posExpr = productOf(p.terms.map((t) => impToSum(t.bits, vars)));

  // verify both forms on every specified row
  let verified = true;
  for (let i = 0; i < values.length; i++) {
    if (values[i] === 'X') continue;
    const env: Record<string, number> = {};
    bitsOf(i, n).forEach((b, k) => (env[vars[k]] = b));
    const want = values[i] === '1' ? 1 : 0;
    if (evalNode(sopExpr, env) !== want || evalNode(posExpr, env) !== want) verified = false;
  }
  return {
    vars,
    values,
    ones,
    zeros,
    dcs,
    sop: { ...s, expr: sopExpr },
    pos: { ...p, expr: posExpr },
    verified,
  };
}

// ------------------------------------------------------------------ Karnaugh layout (textbook orientation)
export const GRAY: Record<number, string[]> = {
  0: [''],
  1: ['0', '1'],
  2: ['00', '01', '11', '10'],
  3: ['000', '001', '011', '010', '110', '111', '101', '100'],
};

export interface KMapSpec {
  title?: string;
  /** Fixed leading variables (5-var maps): prefix bits. */
  prefix: string;
  colVars: string[];
  rowVars: string[];
  cols: string[];
  rows: string[];
  index: (r: number, c: number) => number;
}

/**
 * Same orientation as the book: columns carry the first variable(s), rows the rest.
 *   2 biến: A | B        3 biến: A | BC        4 biến: AB | CD
 *   5 biến: hai bìa 4 biến theo A = 0 / A = 1    6 biến: ABC | DEF
 */
export function kmapLayout(vars: string[]): KMapSpec[] {
  const n = vars.length;
  const make = (prefixVars: string[], prefix: string, colVars: string[], rowVars: string[]): KMapSpec => {
    const cols = GRAY[colVars.length];
    const rows = GRAY[rowVars.length];
    return {
      title: prefixVars.length ? `${prefixVars.join('')} = ${prefix}` : undefined,
      prefix,
      colVars,
      rowVars,
      cols,
      rows,
      index: (r, c) => parseInt(prefix + cols[c] + rows[r], 2),
    };
  };
  if (n <= 1) return [make([], '', vars, [])];
  if (n === 2) return [make([], '', [vars[0]], [vars[1]])];
  if (n === 3) return [make([], '', [vars[0]], vars.slice(1))];
  if (n === 4) return [make([], '', vars.slice(0, 2), vars.slice(2))];
  if (n === 5) return ['0', '1'].map((b) => make([vars[0]], b, vars.slice(1, 3), vars.slice(3)));
  return [make([], '', vars.slice(0, 3), vars.slice(3))];
}

/** Does implicant `bits` cover minterm index i? */
export function covers(bits: string, i: number): boolean {
  const b = bitsOf(i, bits.length);
  return [...bits].every((c, k) => c === '-' || Number(c) === b[k]);
}

// ------------------------------------------------------------------ list input: "2, 3, 7" / "0-3"
export function parseIndexList(src: string, max: number): number[] {
  const out = new Set<number>();
  for (const part of src.split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) throw new Error(`Không hiểu “${part}” (ví dụ hợp lệ: 2, 3, 7 hoặc 0-3)`);
    const a = Number(m[1]);
    const z = m[2] !== undefined ? Number(m[2]) : a;
    for (let i = Math.min(a, z); i <= Math.max(a, z); i++) {
      if (i >= max) throw new Error(`Chỉ số ${i} vượt quá ${max - 1} (với ${Math.log2(max)} biến)`);
      out.add(i);
    }
  }
  return [...out].sort((x, y) => x - y);
}
