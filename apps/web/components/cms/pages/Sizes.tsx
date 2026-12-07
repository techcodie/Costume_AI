'use client';

/**
 * SIR'S SIZE UNIVERSE, HIS LATER VERSION (the second `VIEWS.sizes`): a tab per
 * chart, + New chart, Rename chart, Delete chart (never the last one); the
 * unit and the how-to-measure note; every column title editable, × to remove
 * a column, + Column; every size label and cell editable, Remove a size, Add
 * size, Save chart.
 *
 * WHAT IS SAVED, AND WHEN. His file changes its charts in memory on every
 * edit and "Save chart" only says so. Here every edit is saved as it is made
 * — a structural one (a column, a size, the unit) at once, a typed one when
 * the field is left — each as the whole chart, one at a time and in order,
 * and each is one audit row. Save chart saves now and says so.
 *
 * Two departures, both about numbers nobody measured: a new chart's first
 * size and every added size or column start EMPTY (his file fills them with 0,
 * or the size before plus 2), and an empty cell stays empty for users.
 *
 * IDENTITY. A chart is its id. Each column and size gets an id minted here
 * when it is drawn, never its position and never its text — a title or label
 * being typed would otherwise remount its own input on every keystroke.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { getJson } from '../api';
import { Btn, Empty, Note } from '../bits';
import type { Cell, SizeChart } from '../content';
import { cx } from '../format';
import { Icon } from '../icons';
import { ConfirmBox, FormModal, useLayer } from '../layer';
import { PageBar } from '../PageBar';

interface Col { key: number; name: string }
interface Row { key: number; label: string; cells: string[] }
interface Draft { id: string; name: string; unit: 'cm' | 'in'; note: string; cols: Col[]; rows: Row[] }

let seq = 0;
const mint = (): number => { seq += 1; return seq; };
const cellText = (v: Cell): string => (v === null ? '' : String(v));
function draftOf(c: SizeChart): Draft {
  return {
    id: c.id, name: c.name, unit: c.unit, note: c.note,
    cols: c.cols.map((name) => ({ key: mint(), name })),
    rows: c.rows.map((r) => ({ key: mint(), label: cellText(r[0] ?? ''), cells: r.slice(1).map(cellText) })),
  };
}
/** The chart as the API keeps it: a typed cell is a number, an empty one nothing. Text that is no number is sent as typed, and refused. */
function bodyOf(d: Draft): { name: string; unit: string; note: string; cols: string[]; rows: Cell[][] } {
  return {
    name: d.name, unit: d.unit, note: d.note, cols: d.cols.map((c) => c.name),
    rows: d.rows.map((r) => [r.label, ...r.cells.map((v): Cell => {
      const t = v.trim();
      if (t === '') return null;
      const n = Number(t);
      return Number.isFinite(n) ? n : t;
    })]),
  };
}

export function SizesPage(): React.ReactElement {
  const { open, toast } = useLayer();
  const [charts, setCharts] = useState<SizeChart[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const latest = useRef<Draft | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  /* Reads and edits are counted, so an answer that arrives late never undoes newer work: a read
     overtaken by a later read is dropped, and one overtaken by an edit to its chart keeps the edit. */
  const reads = useRef(0);
  const edits = useRef(0);

  const read = useCallback(async (pick?: string | null): Promise<void> => {
    reads.current += 1;
    const mine = reads.current;
    const editedAt = edits.current;
    const l = await getJson<{ charts: SizeChart[] }>('/api/admin/cms/size-charts');
    if (mine !== reads.current) return;
    if (l.state !== 'ok') { setError(l.state === 'refused' ? l.error : null); return; }
    setError(null);
    setCharts(l.value.charts);
    const want = pick ?? cur;
    const chosen = l.value.charts.find((c) => c.id === want) ?? l.value.charts[0] ?? null;
    setCur(chosen?.id ?? null);
    if (edits.current !== editedAt && chosen !== null && latest.current?.id === chosen.id) return;
    const d = chosen === null ? null : draftOf(chosen);
    latest.current = d;
    setDraft(d);
  }, [cur]);
  useEffect(() => { void read(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the first read only; later reads name their chart

  /** Save the chart as it now stands, after every save before it. */
  const save = useCallback((said?: string): Promise<void> => {
    const d = latest.current;
    if (d === null) return Promise.resolve();
    const body = bodyOf(d);
    const next = queue.current.then(async () => {
      const r = await fetch(`/api/admin/cms/size-charts/${d.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
      const answer = r === null ? null : ((await r.json().catch(() => null)) as { error?: string } | null);
      if (r === null || !r.ok) { toast(answer?.error ?? 'Nothing was changed.'); return; }
      if (said !== undefined) toast(said);
    });
    queue.current = next;
    return next;
  }, [toast]);

  /** Change the draft; `now` saves at once (a structural change), otherwise the field's blur will. */
  const change = (f: (d: Draft) => Draft, now: boolean): void => {
    const d = latest.current;
    if (d === null) return;
    const n = f(d);
    edits.current += 1;
    latest.current = n;
    setDraft(n);
    if (now) void save();
  };

  const newChart = (): void => open(
    <FormModal title="New size chart" label="Create" testId="cms-size-new"
      fields={[{ k: 'n', l: 'Chart name' }, { k: 'u', l: 'Unit', t: 'select', o: ['cm', 'in'], half: true },
        { k: 'c', l: 'Columns, separated by commas', ph: 'Chest, Waist, Hip', half: true }]}
      vals={{ u: 'cm', c: 'Chest, Waist, Hip' }}
      save={async (o) => {
        const r = await fetch('/api/admin/cms/size-charts', { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: String(o['n'] ?? '').trim(), unit: o['u'], columns: o['c'] }) }).catch(() => null);
        const answer = r === null ? null : ((await r.json().catch(() => null)) as { id?: string; error?: string } | null);
        if (r === null || !r.ok || typeof answer?.id !== 'string') return answer?.error ?? 'Nothing was changed.';
        await queue.current;
        await read(answer.id);
        return null;
      }} />,
  );

  if (error !== null) return <><PageBar title="Size Universe" /><Note>{error}</Note></>;
  if (charts === null) return <><PageBar title="Size Universe" /><div className={cx('card')}><Empty>Reading the size charts…</Empty></div></>;
  if (draft === null) {
    return (
      <div data-testid="cms-page-sizes">
        <PageBar title="Size Universe" />
        <div className={cx('card')} data-card>
          <Empty>No size chart yet. Users see a chart on Size Universe once it is made here.</Empty>
          <div className={cx('row')} style={{ justifyContent: 'center' }}><Btn c="vi" i="plus" onClick={newChart} testId="cms-size-new-open">New chart</Btn></div>
        </div>
      </div>
    );
  }

  const switchTo = async (id: string): Promise<void> => {
    // The chart already open: nothing to switch, and a re-read would race whatever is being typed.
    if (latest.current?.id === id) return;
    await queue.current;
    await read(id);
  };
  const rename = (): void => open(
    <FormModal title="Rename chart" fields={[{ k: 'n', l: 'Name' }]} vals={{ n: draft.name }} testId="cms-size-rename"
      save={async (o) => {
        const name = String(o['n'] ?? '').trim();
        if (name === '' || (name !== draft.name && charts.some((c) => c.id !== draft.id && c.name.toLowerCase() === name.toLowerCase()))) return 'Give it a new name';
        change((d) => ({ ...d, name }), false);
        await save();
        await read(draft.id);
        return null;
      }} />,
  );
  const remove = (): void => {
    if (charts.length < 2) { toast('Keep at least one chart'); return; }
    open(<ConfirmBox msg={`Delete the "${draft.name}" chart?`} label="Delete" onYes={async () => {
      await queue.current;
      const r = await fetch(`/api/admin/cms/size-charts/${draft.id}`, { method: 'DELETE' }).catch(() => null);
      const answer = r === null ? null : ((await r.json().catch(() => null)) as { error?: string } | null);
      if (r === null || !r.ok) return answer?.error ?? 'Nothing was changed.';
      await read(charts.find((c) => c.id !== draft.id)?.id ?? null);
      return null;
    }} />);
  };
  const addColumn = (): void => open(
    <FormModal title="Add column" fields={[{ k: 'n', l: 'Measurement name' }]} testId="cms-size-col"
      save={async (o) => {
        const name = String(o['n'] ?? '').trim();
        if (name === '') return 'Name the measurement.';
        change((d) => ({ ...d, cols: [...d.cols, { key: mint(), name }], rows: d.rows.map((r) => ({ ...r, cells: [...r.cells, ''] })) }), true);
        return null;
      }} />,
  );
  const addSize = (): void => open(
    <FormModal title="Add size" fields={[{ k: 'l', l: 'Size label' }]} testId="cms-size-row"
      save={async (o) => {
        const label = String(o['l'] ?? '').trim();
        if (label === '') return 'Name the size.';
        change((d) => ({ ...d, rows: [...d.rows, { key: mint(), label, cells: d.cols.slice(1).map(() => '') }] }), true);
        return null;
      }} />,
  );

  return (
    <div data-testid="cms-page-sizes" data-chart={draft.id}>
      <PageBar title="Size Universe" />
      <div className={cx('card')} data-card>
        <div className={cx('row')} style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          <div className={cx('tabs')} role="tablist" style={{ margin: 0 }}>
            {charts.map((c) => (
              <button key={c.id} type="button" role="tab" aria-selected={c.id === draft.id} className={c.id === draft.id ? cx('on') : ''}
                onClick={() => void switchTo(c.id)} data-sut={c.id} data-testid="cms-size-tab">{c.id === draft.id ? draft.name : c.name}</button>
            ))}
          </div>
          <Btn c="g sm" onClick={newChart} testId="cms-size-new-open">+ New chart</Btn>
          <span className={cx('sp')} />
          <Btn c="g sm" onClick={rename} testId="cms-size-rename-open">Rename chart</Btn>
          <Btn c="no sm" onClick={remove} testId="cms-size-delete">Delete chart</Btn>
        </div>
        <div className={cx('g2')} style={{ marginBottom: 12 }}>
          <div><label className={cx('fl')} htmlFor="su-unit">Unit</label>
            <select id="su-unit" style={{ width: 140 }} value={draft.unit} data-testid="cms-size-unit"
              onChange={(e) => change((d) => ({ ...d, unit: e.target.value === 'in' ? 'in' : 'cm' }), true)}>
              <option>cm</option><option>in</option>
            </select></div>
          <div style={{ gridColumn: '1/-1' }}><label className={cx('fl')} htmlFor="su-note">How to measure (shown above the chart)</label>
            <textarea id="su-note" rows={2} value={draft.note} maxLength={1000} data-testid="cms-size-note"
              onChange={(e) => change((d) => ({ ...d, note: e.target.value }), false)} onBlur={() => void save()} /></div>
        </div>
        <div className={cx('tw')}>
          <table data-testid="cms-size-table">
            <thead>
              <tr>
                {draft.cols.map((c, j) => (
                  <th key={c.key}>
                    <div className={cx('row')} style={{ gap: 4 }}>
                      <input type="text" style={{ width: j === 0 ? 70 : 90, textAlign: 'center' }} value={c.name} aria-label={`Column ${j + 1} title`} data-testid="cms-size-head"
                        onChange={(e) => change((d) => ({ ...d, cols: d.cols.map((x) => (x.key === c.key ? { ...x, name: e.target.value } : x)) }), false)}
                        onBlur={() => void save()} />
                      {j > 0 ? <button type="button" className={cx('btn g sm')} title="Remove column" aria-label={`Remove the ${c.name} column`}
                        onClick={() => change((d) => {
                          const at = d.cols.findIndex((x) => x.key === c.key);
                          return { ...d, cols: d.cols.filter((x) => x.key !== c.key), rows: d.rows.map((r) => ({ ...r, cells: r.cells.filter((_, i) => i !== at - 1) })) };
                        }, true)}>×</button> : null}
                    </div>
                  </th>
                ))}
                <th><Btn c="g sm" onClick={addColumn} testId="cms-size-add-col">+ Column</Btn></th>
              </tr>
            </thead>
            <tbody>
              {draft.rows.map((r) => (
                <tr key={r.key} data-testid="cms-size-row" data-size={r.label}>
                  <td><input type="text" className={cx('cell')} value={r.label} aria-label="Size label" data-testid="cms-size-label"
                    onChange={(e) => change((d) => ({ ...d, rows: d.rows.map((x) => (x.key === r.key ? { ...x, label: e.target.value } : x)) }), false)}
                    onBlur={() => void save()} /></td>
                  {r.cells.map((v, i) => {
                    const col = draft.cols[i + 1];
                    return (
                      <td key={col?.key ?? `c${i}`}>
                        <input type="number" className={cx('cell')} value={v} step="any" min={0} max={999} aria-label={`${r.label} ${col?.name ?? ''}`} data-testid="cms-size-cell"
                          onChange={(e) => change((d) => ({ ...d, rows: d.rows.map((x) => (x.key === r.key ? { ...x, cells: x.cells.map((y, k) => (k === i ? e.target.value : y)) } : x)) }), false)}
                          onBlur={() => void save()} />
                      </td>
                    );
                  })}
                  <td><button type="button" className={cx('btn g sm')} onClick={() => change((d) => ({ ...d, rows: d.rows.filter((x) => x.key !== r.key) }), true)}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={cx('row')} style={{ marginTop: 12 }}>
          <Btn c="vi" onClick={addSize} testId="cms-size-add-row"><Icon n="plus" s={13} /> Add size</Btn>
          <Btn c="g" onClick={() => void save(`${draft.name} saved`)} testId="cms-size-save">Save chart</Btn>
          <span className={cx('sp')} />
          <span className={cx('sub')}>Users see this chart on Size Universe.</span>
        </div>
      </div>
    </div>
  );
}
