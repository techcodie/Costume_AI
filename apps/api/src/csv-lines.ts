/**
 * A CSV READER THAT REMEMBERS WHERE EACH RECORD BEGAN.
 *
 * An import refuses rows by the line a person sees in their editor, so every
 * record carries the 1-based line it starts on. A quoted cell may run over
 * several lines; the record keeps the line it started on. RFC 4180: cells in
 * double quotes may hold commas, newlines and doubled quotes. A record whose
 * cells are all blank is a blank line, not a record. A byte-order mark is
 * dropped. No dependency.
 */
export interface CsvRecord { line: number; cells: string[] }

export function readCsv(input: string): CsvRecord[] {
  const text = input.startsWith('﻿') ? input.slice(1) : input;
  const out: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let startedOn = 1;
  const finish = (): void => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== '')) out.push({ line: startedOn, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else {
        if (ch === '\n') line += 1;
        cell += ch;
      }
      continue;
    }
    if (ch === '"') { quoted = true; continue; }
    if (ch === ',') { cells.push(cell); cell = ''; continue; }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      finish();
      line += 1;
      startedOn = line;
      continue;
    }
    cell += ch;
  }
  finish();
  return out;
}

/**
 * A number as a person writes it in a sheet: "1,200", "₹1,200.50", " 84 ".
 * Undefined when the cell is not a number at all; null when it is empty.
 */
export function readNumberCell(raw: string): number | null | undefined {
  const t = raw.trim().replace(/^₹\s*/, '').replace(/,/g, '');
  if (t === '') return null;
  if (!/^-?[0-9]+(\.[0-9]+)?$/.test(t)) return undefined;
  return Number(t);
}
