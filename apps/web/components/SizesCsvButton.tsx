/**
 * EXPORT CSV — the cast's measurements as the table shows them.
 *
 * Built in the browser from the rows the server already rendered, so the file
 * and the screen cannot disagree. Lengths are exported in CENTIMETRES, the
 * unit they are stored in, whatever the on-screen switch says, and the column
 * names say so (`chest_cm`): a spreadsheet that silently mixed units by row
 * would be worse than none. A value nobody recorded is an empty cell, never 0.
 */
'use client';

export interface CsvRow {
  name: string;
  scenes: number;
  measured: boolean;
  /** Column key → stored value (cm, or kg for weight), or null. */
  values: Record<string, number | null>;
  bodyType: string | null;
  shoeSize: string | null;
}

function cell(v: string | number | null): string {
  if (v === null) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function SizesCsvButton({ rows, columns, filename }: {
  rows: CsvRow[];
  /** Ordered: [key, header] — e.g. ['chestCm', 'chest_cm']. */
  columns: readonly (readonly [string, string])[];
  filename: string;
}): React.ReactElement {
  const download = (): void => {
    const header = ['character', 'scenes', 'measured', ...columns.map(([, h]) => h), 'body_type', 'shoe_size'];
    const lines = [header.join(',')].concat(rows.map((r) => [
      cell(r.name), cell(r.scenes), r.measured ? 'yes' : 'no',
      ...columns.map(([k]) => cell(r.values[k] ?? null)),
      cell(r.bodyType), cell(r.shoeSize),
    ].join(',')));
    const url = URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <button type="button" className="button button--ghost" onClick={download} data-testid="sizes-export-csv">
      Export CSV
    </button>
  );
}
