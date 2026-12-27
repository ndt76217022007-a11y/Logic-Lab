// Catalogue of integrated circuits. Adding a chip = adding one entry here.
// Power pins are assumed connected, as for the plain gates.

export interface IcPin {
  id: string;
  /** Package pin number. */
  num: number;
  /** Row offset from the body centre. */
  dy: number;
  activeLow?: boolean;
}
export interface IcDef {
  id: string;
  title: string;
  hint: string;
  inputs: IcPin[];
  outputs: IcPin[];
  /** Half height of the body. */
  half: number;
  /** Output levels for the given input levels (same order as `inputs` / `outputs`). */
  eval: (v: boolean[]) => boolean[];
  /**
   * Each output as NOT(AND of input literals): input index → required level.
   * Lets the circuit checker write the output as an expression.
   */
  nandTerm?: (output: number) => { input: number; level: 0 | 1 }[];
}

/** Input order: A, B, C, G1, G2A, G2B. C is the most significant select bit. */
const LS138: IcDef = {
  id: '74LS138',
  title: '74LS138',
  hint: 'Giải mã 3 sang 8, ngõ ra tích cực mức THẤP. Chạy khi G1 = 1, G2A = G2B = 0; C là bit cao nhất. Chân VCC (16) và GND (8) coi như đã nối nguồn.',
  inputs: [
    { id: 'A', num: 1, dy: -6 },
    { id: 'B', num: 2, dy: -4 },
    { id: 'C', num: 3, dy: -2 },
    { id: 'G1', num: 6, dy: 2 },
    { id: 'G2A', num: 4, dy: 4, activeLow: true },
    { id: 'G2B', num: 5, dy: 6, activeLow: true },
  ],
  outputs: [15, 14, 13, 12, 11, 10, 9, 7].map((num, i) => ({ id: `Y${i}`, num, dy: -7 + 2 * i, activeLow: true })),
  half: 8,
  eval: ([a, b, c, g1, g2a, g2b]) => {
    const n = g1 && !g2a && !g2b ? (c ? 4 : 0) + (b ? 2 : 0) + (a ? 1 : 0) : -1;
    return Array.from({ length: 8 }, (_, i) => i !== n);
  },
  nandTerm: (i) => [
    { input: 3, level: 1 },
    { input: 4, level: 0 },
    { input: 5, level: 0 },
    { input: 2, level: i & 4 ? 1 : 0 },
    { input: 1, level: i & 2 ? 1 : 0 },
    { input: 0, level: i & 1 ? 1 : 0 },
  ],
};

export const ICS: Record<string, IcDef> = { [LS138.id]: LS138 };
export const icDef = (id: string | undefined): IcDef => ICS[id ?? ''] ?? LS138;

/** Function table of the 74LS138, as in the datasheet. */
export function table138(live: boolean[] | null) {
  const [a, b, c, g1, g2a, g2b] = live ?? [];
  const on = !!live && g1 && !g2a && !g2b;
  const n = (c ? 4 : 0) + (b ? 2 : 0) + (a ? 1 : 0);
  return {
    headers: ['G1', 'G2A', 'G2B', 'C', 'B', 'A', 'Y0…Y7'],
    rows: [
      { cells: ['0', 'x', 'x', 'x', 'x', 'x'], next: '11111111', note: '', match: !!live && !g1 },
      { cells: ['x', '1', 'x', 'x', 'x', 'x'], next: '11111111', note: '', match: !!live && g1 && g2a },
      { cells: ['x', 'x', '1', 'x', 'x', 'x'], next: '11111111', note: '', match: !!live && g1 && !g2a && g2b },
      ...Array.from({ length: 8 }, (_, i) => ({
        cells: ['1', '0', '0', String((i >> 2) & 1), String((i >> 1) & 1), String(i & 1)],
        next: '1'.repeat(i) + '0' + '1'.repeat(7 - i),
        note: '',
        match: on && n === i,
      })),
    ],
  };
}
