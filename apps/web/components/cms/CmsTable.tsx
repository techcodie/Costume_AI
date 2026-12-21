'use client';

/**
 * THE TEACHER'S TABLE (`table(id, cfg)` in his CMS file): search, filter
 * selects, sortable headings, pages of N, a tick column for bulk actions,
 * Copy CSV, an action column, and a click on a row to open it.
 *
 * One change from his file, and it is a correction, not a taste: his rows are
 * addressed by their position on the visible page (`data-tr="id|i"`), so an
 * action taken while the list re-sorts lands on whichever row now sits there.
 * Here every row, tick and action is keyed by the row's `id`, never by where
 * it is drawn (CLAUDE.md: address a row by identity).
 *
 * The query, filters, sort and page survive leaving the page and coming back,
 * as his do, so the global search can open a page already filtered.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { Btn } from './bits';
import { cx, fmt } from './format';
import { Icon } from './icons';
import { useLayer } from './layer';

export interface Col<R> {
  k: string;
  l: string;
  a?: 'right' | 'center';
  w?: string;
  /** Sortable unless false. */
  s?: boolean;
  f?: (r: R) => ReactNode;
  /** The value searched, filtered, sorted and copied; the field itself by default. */
  v?: (r: R) => string | number | null | undefined;
}

export interface Action<R> {
  l: string;
  i?: string;
  c?: string;
  /** Icon only, the label as its tooltip. */
  ico?: boolean;
  if?: (r: R) => boolean;
  fn: (r: R) => void;
}

export interface Bulk { l: string; fn: (ids: string[]) => Promise<void> | void }
export interface Filter { k: string; l: string; o?: readonly string[] }

interface State { q: string; f: Record<string, string>; s: string | null; d: 1 | -1; p: number }

const STATES = new Map<string, State>();

/** Open a table already searched for `q` (the global search uses this). */
export function presetTableQuery(id: string, q: string): void {
  const s = STATES.get(id) ?? { q: '', f: {}, s: null, d: 1, p: 1 };
  STATES.set(id, { ...s, q, f: {}, p: 1 });
}

const raw = <R,>(r: R, c: Col<R> | string): string | number | null | undefined => {
  if (typeof c !== 'string' && c.v !== undefined) return c.v(r);
  const key = typeof c === 'string' ? c : c.k;
  const val = (r as unknown as Record<string, unknown>)[key];
  return typeof val === 'string' || typeof val === 'number' ? val : val === null || val === undefined ? val : String(val);
};

function colOf<R>(cols: readonly Col<R>[], k: string): Col<R> | string {
  return cols.find((c) => c.k === k) ?? k;
}

export function CmsTable<R extends { id: string }>({
  id, name, rows, cols, filters = [], search, size = 10, add, onAdd, actions, bulk, onRow, total,
}: {
  id: string; name: string; rows: readonly R[]; cols: Col<R>[]; filters?: Filter[]; search?: string[]; size?: number;
  add?: string; onAdd?: () => void; actions?: Action<R>[]; bulk?: Bulk[]; onRow?: (r: R) => void;
  /** How many rows exist when `rows` is a capped read: printed as "of N". */
  total?: number;
}): React.ReactElement {
  const { toast } = useLayer();
  const [st, setSt] = useState<State>(() => STATES.get(id) ?? { q: '', f: {}, s: null, d: 1, p: 1 });
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  useEffect(() => { STATES.set(id, st); }, [id, st]);

  const colFor = (k: string): Col<R> | string => colOf(cols, k);
  const shown = useMemo(() => {
    let r = rows.slice();
    if (st.q !== '') {
      const q = st.q.toLowerCase();
      const keys = search ?? cols.map((c) => c.k);
      r = r.filter((x) => keys.some((k) => String(raw(x, colOf(cols, k)) ?? '').toLowerCase().includes(q)));
    }
    for (const [k, v] of Object.entries(st.f)) if (v !== '') r = r.filter((x) => String(raw(x, colOf(cols, k)) ?? '') === v);
    if (st.s !== null) {
      const c = colOf(cols, st.s);
      r.sort((a, b) => {
        const x = raw(a, c), y = raw(b, c);
        const n = typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true });
        return n * st.d;
      });
    }
    return r;
  }, [rows, st.q, st.f, st.s, st.d, search, cols]);

  const pages = Math.max(1, Math.ceil(shown.length / size));
  const p = Math.min(st.p, pages);
  const vis = shown.slice((p - 1) * size, p * size);
  const set = (o: Partial<State>): void => setSt((s) => ({ ...s, ...o }));

  const options = (f: Filter): string[] => {
    if (f.o !== undefined) return [...f.o];
    return [...new Set(rows.map((r) => String(raw(r, colFor(f.k)) ?? '')).filter((v) => v !== ''))].sort();
  };

  const copyCsv = (): void => {
    const keys = cols.filter((c) => c.k !== '_');
    const q = (v: unknown): string => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const text = [keys.map((c) => q(c.l)).join(',')].concat(shown.map((r) => keys.map((c) => q(raw(r, c))).join(','))).join('\n');
    navigator.clipboard.writeText(text).then(() => toast('CSV copied to clipboard'), () => toast('Copy blocked by the browser'));
  };

  const ids = vis.map((r) => r.id);
  const allOn = ids.length > 0 && ids.every((i) => sel.has(i));
  const span = cols.length + (bulk ? 1 : 0) + (actions ? 1 : 0);

  return (
    <div data-tb={id} data-testid={`cms-table-${id}`}>
      <div className={cx('tbar')}>
        <div className={cx('q')}><Icon n="search" s={14} /><input className={cx('in')} aria-label={`Search ${name}`} placeholder={`Search ${name}`} value={st.q} onChange={(e) => set({ q: e.target.value, p: 1 })} data-testid={`cms-search-${id}`} /></div>
        {filters.map((f) => (
          <select key={f.k} aria-label={f.l} value={st.f[f.k] ?? ''} onChange={(e) => set({ f: { ...st.f, [f.k]: e.target.value }, p: 1 })} data-testid={`cms-filter-${id}-${f.k}`}>
            <option value="">{f.l}: all</option>
            {options(f).map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ))}
        {add !== undefined && onAdd !== undefined ? <Btn c="vi" i="plus" onClick={onAdd} testId={`cms-add-${id}`}>{add}</Btn> : null}
        {(bulk ?? []).map((b) => (
          <button key={b.l} type="button" className={cx('btn g sm')} disabled={sel.size === 0} style={sel.size === 0 ? { opacity: 0.5 } : undefined}
            onClick={() => { const chosen = [...sel]; void Promise.resolve(b.fn(chosen)).then(() => setSel(new Set())); }}>
            {b.l}{sel.size > 0 ? ` (${sel.size})` : ''}
          </button>
        ))}
        <Btn c="g sm" i="copy" onClick={copyCsv}>Copy CSV</Btn>
        <span className={cx('n')} data-testid={`cms-count-${id}`}>{fmt(shown.length)} of {fmt(total ?? rows.length)}</span>
      </div>
      <div className={cx('tw')}>
        <table>
          <thead>
            <tr>
              {bulk ? <th style={{ width: 34 }}><input type="checkbox" className={cx('ck')} aria-label="Select every row on this page" checked={allOn}
                onChange={(e) => setSel((s) => { const n = new Set(s); for (const i of ids) { if (e.target.checked) n.add(i); else n.delete(i); } return n; })} /></th> : null}
              {cols.map((c) => (
                <th key={c.k} data-ts={c.s === false ? undefined : `${id}|${c.k}`} style={c.w !== undefined ? { width: c.w } : undefined}
                  aria-sort={st.s === c.k ? (st.d > 0 ? 'ascending' : 'descending') : undefined}
                  onClick={c.s === false ? undefined : () => set(st.s === c.k ? { d: st.d > 0 ? -1 : 1 } : { s: c.k, d: 1 })}>
                  {c.l}{st.s === c.k ? (st.d > 0 ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
              {actions ? <th /> : null}
            </tr>
          </thead>
          <tbody>
            {vis.length > 0 ? vis.map((r) => (
              <tr key={r.id} data-row={r.id} data-tr={onRow ? r.id : undefined}
                onClick={onRow ? (e) => { if ((e.target as HTMLElement).closest('input,button,a,select,label')) return; onRow(r); } : undefined}>
                {bulk ? <td><input type="checkbox" className={cx('ck')} aria-label="Select row" checked={sel.has(r.id)}
                  onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} /></td> : null}
                {cols.map((c) => <td key={c.k} style={c.a !== undefined ? { textAlign: c.a } : undefined}>{c.f ? c.f(r) : String(raw(r, c) ?? '')}</td>)}
                {actions ? (
                  <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                    {actions.filter((a) => a.if === undefined || a.if(r)).map((a) => (
                      <span key={a.l}>{' '}<button type="button" className={cx(`btn ${a.c ?? 'g'} sm`)} title={a.l} aria-label={a.ico ? a.l : undefined} data-action={a.l}
                        onClick={(e) => { e.stopPropagation(); a.fn(r); }}>
                        {a.i !== undefined ? <Icon n={a.i} s={13} /> : null}{a.ico ? null : ` ${a.l}`}
                      </button></span>
                    ))}
                  </td>
                ) : null}
              </tr>
            )) : <tr><td colSpan={span} className={cx('empty')}><span className={cx('empty-t')}>{rows.length === 0 ? 'Nothing here yet.' : 'Nothing matches these filters.'}</span></td></tr>}
          </tbody>
        </table>
      </div>
      <div className={cx('pg')}>
        <span className={cx('sub')} style={{ marginRight: 'auto' }}>Page {p} of {pages}</span>
        <button type="button" aria-label="Previous page" disabled={p < 2} onClick={() => set({ p: p - 1 })}>‹</button>
        {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => Math.abs(n - p) < 3 || n === 1 || n === pages).map((n) => (
          <button key={n} type="button" className={n === p ? cx('on') : ''} aria-current={n === p ? 'page' : undefined} onClick={() => set({ p: n })}>{n}</button>
        ))}
        <button type="button" aria-label="Next page" disabled={p >= pages} onClick={() => set({ p: p + 1 })}>›</button>
      </div>
    </div>
  );
}
