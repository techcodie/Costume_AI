'use client';

/**
 * SIZE UNIVERSE — the teacher's design, from "Production Houses, Budget & Size
 * Universe" (2 December 2026): his Size charts tab (countries, gender, size
 * range, categories, the chart's title, brand, colour and measurements, the
 * editable chart and its model preview) and his Knowledge base tab.
 *
 * A chart is the studio's own (routes/size-universe-charts.ts). One nobody has
 * filled is shown EMPTY, with his own way in: type the fit block's values, or
 * start from his starting values — which his file shows unasked, and which are
 * his Indian table times a factor per country, not that country's sizes. A
 * started cell is drawn as one (lighter, and its tooltip says so) until a
 * person types over it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { HB } from '../../lib/hb';
import { KB, KB_GROUPS, type KbDrawing } from '../../lib/size-universe-kb';
import { W, useWordOf } from '../site/Words';

type Gender = 'women' | 'men' | 'kids';
interface Vocabulary {
  countries: { code: string; name: string; mark: string }[];
  categories: Record<Gender, { name: string; icon: string; group: string; measures: string[] }[]>;
  measures: Record<Gender, { key: string; label: string }[]>;
  sizeLabels: Record<Gender, Record<string, string[]>>;
  themes: { name: string; hex: string }[];
  defaultTheme: string;
}
interface Chart {
  country: string; gender: Gender; category: string; saved: boolean; title: string | null; brand: string | null; theme: string;
  measures: string[]; sizeFrom: number; sizeTo: number; labels: string[];
  values: { measure: string; sizeIndex: number; valueCm: number; source: 'start' | 'typed' }[];
}

const GENDER_LABEL: Record<Gender, string> = { women: "Women's", men: "Men's", kids: 'Kids' };
const toUnit = (cm: number, unit: 'cm' | 'in'): number => (unit === 'in' ? Math.round((cm / 2.54) * 10) / 10 : cm);

export function SizeUniverse(): React.ReactElement {
  const word = useWordOf();
  const [tab, setTab] = useState<'charts' | 'kb'>('charts');
  const [voc, setVoc] = useState<Vocabulary | 'loading' | 'failed'>('loading');
  const [country, setCountry] = useState('IN');
  const [gender, setGender] = useState<Gender>('women');
  const [category, setCategory] = useState('Tops');
  const [group, setGroup] = useState('All');
  const [unit, setUnit] = useState<'cm' | 'in'>('cm');
  const [sel, setSel] = useState(2);
  const [chart, setChart] = useState<Chart | 'loading' | 'failed'>('loading');
  const [toast, setToast] = useState<string | null>(null);

  const say = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((c) => (c === t ? null : c)), 2400);
  }, []);

  useEffect(() => {
    void fetch('/api/size-universe/vocabulary', { cache: 'no-store' })
      .then(async (r) => (r.ok ? setVoc((await r.json()) as Vocabulary) : setVoc('failed')))
      .catch(() => setVoc('failed'));
  }, []);

  const kind = `country=${country}&gender=${gender}&category=${encodeURIComponent(category)}`;
  const read = useCallback(async (): Promise<void> => {
    try {
      const r = await fetch(`/api/size-universe/chart?${kind}`, { cache: 'no-store' });
      setChart(r.ok ? ((await r.json()) as Chart) : 'failed');
    } catch {
      setChart('failed');
    }
  }, [kind]);
  useEffect(() => { setChart('loading'); void read(); }, [read]);

  const send = useCallback(async (method: 'PUT' | 'POST', path: string, body: Record<string, unknown>): Promise<boolean> => {
    try {
      const r = await fetch(`/api/size-universe/${path}`, { method, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ country, gender, category, ...body }) });
      const answer = (await r.json().catch(() => ({}))) as Chart & { error?: string; errors?: string[]; filled?: number };
      if (!r.ok) { say(answer.errors?.[0] ?? answer.error ?? 'That change could not be saved'); return false; }
      setChart(answer);
      if (typeof answer.filled === 'number') say(answer.filled === 0 ? 'Every cell already has a value' : `${answer.filled} starting values added — check them against your fit block`);
      return true;
    } catch {
      say('That change could not be saved — check the connection');
      return false;
    }
  }, [country, gender, category, say]);

  const ready = voc !== 'loading' && voc !== 'failed';
  const cats = ready ? voc.categories[gender] : [];
  const cat = cats.find((c) => c.name === category) ?? cats[0];
  const countryName = ready ? voc.countries.find((c) => c.code === country)?.name ?? country : country;
  const countryMark = ready ? voc.countries.find((c) => c.code === country)?.mark ?? country : country;
  const labelOf = (k: string): string => (ready ? voc.measures[gender].find((m) => m.key === k)?.label ?? k : k);
  const c = chart !== 'loading' && chart !== 'failed' ? chart : null;
  const defaultTitle = `${GENDER_LABEL[gender]} ${(cat?.name ?? category).toLowerCase()} size chart · ${countryName}`;
  const value = (m: string, i: number): Chart['values'][number] | undefined => c?.values.find((v) => v.measure === m && v.sizeIndex === i);
  const rows = c === null ? [] : Array.from({ length: c.sizeTo - c.sizeFrom + 1 }, (_, j) => c.sizeFrom + j);
  const selRow = rows.includes(sel) ? sel : rows[0] ?? 0;

  const csv = (): string => {
    if (c === null) return '';
    const head = [countryMark, ...c.measures.map((m) => `${labelOf(m)} (${unit})`)];
    return [head, ...rows.map((i) => [c.labels[i] ?? '', ...c.measures.map((m) => { const v = value(m, i); return v === undefined ? '' : String(toUnit(v.valueCm, unit)); })])]
      .map((r) => r.join(',')).join('\n');
  };

  return (
    <div className="hb-root hb-own" data-testid="hb-size" data-state={typeof voc === 'string' ? voc : 'ready'}>
      <div className="hb-wrap">
        <div className="hb-hdr">
          <div><h1 className="hb-ttl"><W s="size-universe.head">Size Universe</W></h1><div className="hb-sub"><W s="size-universe.head">Country-wise size charts by gender and category — with a measurement guide.</W></div></div>
          <span className="hb-sp" />
          {tab === 'charts' ? (
            <>
              <div className="hb-seg" role="group" aria-label="Unit">{(['cm', 'in'] as const).map((u) => (
                <button key={u} type="button" className={unit === u ? 'hb-on' : ''} aria-pressed={unit === u} onClick={() => setUnit(u)} data-testid={`hb-unit-${u}`}>{u}</button>))}</div>
              <button type="button" className="hb-btn" disabled={c === null || c.values.length === 0} data-testid="hb-size-csv"
                onClick={() => { void navigator.clipboard.writeText(csv()).then(() => say('CSV copied')).catch(() => say('The CSV could not be copied')); }}><W s="size-universe.actions">Copy CSV</W></button>
              <a className="hb-btn hb-p hb-a" href={`/size-universe/print?${kind}&unit=${unit}`} target="_blank" rel="noreferrer" data-testid="hb-size-pdf"><W s="size-universe.actions">Download PDF</W></a>
            </>
          ) : null}
        </div>
        <div className="hb-tabs" style={{ marginTop: 14 }} role="tablist" aria-label={word('size-universe.head', 'Size Universe')}>
          <button data-w-view type="button" className={`hb-tab${tab === 'charts' ? ' hb-on' : ''}`} role="tab" aria-selected={tab === 'charts'} onClick={() => setTab('charts')} data-testid="hb-size-tab-charts"><W s="size-universe.tabs">Size charts</W></button>
          <button data-w-view type="button" className={`hb-tab${tab === 'kb' ? ' hb-on' : ''}`} role="tab" aria-selected={tab === 'kb'} onClick={() => setTab('kb')} data-testid="hb-size-tab-kb"><W s="size-universe.tabs">Knowledge base</W></button>
        </div>

        {tab === 'kb' ? <KnowledgeBase /> : voc === 'loading' ? <div className="hb-empty">Reading the size charts…</div>
          : voc === 'failed' ? <div className="hb-card"><div className="hb-empty">The size charts could not be read just now.</div></div> : (
            <>
              <div className="hb-row" style={{ flexWrap: 'wrap', margin: '14px 0 10px' }}>
                {voc.countries.map((x) => (
                  <button data-w-view key={x.code} type="button" className={`hb-chip hb-chipb${country === x.code ? ' hb-on' : ''}`} style={{ padding: '6px 12px', fontSize: 12 }}
                    aria-pressed={country === x.code} onClick={() => setCountry(x.code)} data-testid="hb-size-country" data-country={x.code}>
                    <b className="hb-mono" style={{ fontSize: 10, marginRight: 6, opacity: 0.7 }}>{x.mark}</b>{x.name}</button>
                ))}
              </div>
              <div className="hb-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
                <div className="hb-seg" role="group" aria-label="Gender">{(['women', 'men', 'kids'] as const).map((g) => (
                  <button data-w-view key={g} type="button" className={gender === g ? 'hb-on' : ''} aria-pressed={gender === g} data-testid={`hb-size-gender-${g}`}
                    onClick={() => { setGender(g); setCategory(voc.categories[g][0]?.name ?? ''); setGroup('All'); setSel(2); }}>{GENDER_LABEL[g]}</button>))}</div>
                <span className="hb-sp" />
                {c !== null ? (
                  <div className="hb-row" style={{ gap: 6 }}><span className="hb-cap">Size range</span>
                    <div style={{ width: 84 }}><select className="hb-in" value={c.sizeFrom} aria-label="From size" onChange={(e) => { void send('PUT', 'chart', { sizeFrom: Number(e.target.value) }); }}>
                      {c.labels.map((l, i) => <option key={l} value={i} disabled={i > c.sizeTo}>{l}</option>)}</select></div>
                    <span className="hb-mono">to</span>
                    <div style={{ width: 84 }}><select className="hb-in" value={c.sizeTo} aria-label="To size" onChange={(e) => { void send('PUT', 'chart', { sizeTo: Number(e.target.value) }); }}>
                      {c.labels.map((l, i) => <option key={l} value={i} disabled={i < c.sizeFrom}>{l}</option>)}</select></div>
                  </div>
                ) : null}
              </div>
              <div className="hb-card" style={{ marginBottom: 12 }}>
                <div className="hb-cap" style={{ marginBottom: 8 }}><W s="size-universe.category">Pick a category</W> · {cat?.group}</div>
                <div className="hb-row" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
                  {['All', ...new Set(cats.map((x) => x.group))].map((g) => (
                    <button data-w-view key={g} type="button" className={`hb-chip hb-chipb${group === g ? ' hb-on' : ''}`} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>))}
                </div>
                <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                  {cats.filter((x) => group === 'All' || x.group === group).map((x) => {
                    const on = category === x.name;
                    return (
                      <button data-w-view key={x.name} type="button" className={`hb-chipb${on ? ' hb-on' : ''}`} aria-pressed={on} onClick={() => setCategory(x.name)} data-testid="hb-size-category" data-category={x.name}
                        style={{ flex: 'none', minWidth: 84, border: 0, borderRadius: 9, padding: '10px 8px', textAlign: 'center', background: on ? 'var(--hb-pri)' : '#fff', color: on ? '#fff' : 'var(--hb-ink)', cursor: 'pointer' }}>
                        <div style={{ fontSize: 24 }} aria-hidden="true">{x.icon}</div><div style={{ fontSize: 11.5, fontWeight: 500, marginTop: 2 }}>{x.name}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              {c === null ? <div className="hb-card"><div className="hb-empty">{chart === 'failed' ? 'This chart could not be read just now.' : 'Reading the chart…'}</div></div> : (
                <ChartBody voc={voc} c={c} gender={gender} unit={unit} rows={rows} selRow={selRow} setSel={setSel} defaultTitle={defaultTitle} countryMark={countryMark}
                  labelOf={labelOf} value={value} send={send} catName={cat?.name ?? category} />
              )}
            </>
          )}
      </div>
      <div id="toast" className={toast === null ? '' : 'hb-on'} role="status" aria-live="polite" data-testid="hb-toast">{toast}</div>
    </div>
  );
}

function ChartBody({ voc, c, gender, unit, rows, selRow, setSel, defaultTitle, countryMark, labelOf, value, send, catName }: {
  voc: Vocabulary; c: Chart; gender: Gender; unit: 'cm' | 'in'; rows: number[]; selRow: number; setSel: (n: number) => void; defaultTitle: string; countryMark: string;
  labelOf: (k: string) => string; value: (m: string, i: number) => Chart['values'][number] | undefined;
  send: (method: 'PUT' | 'POST', path: string, body: Record<string, unknown>) => Promise<boolean>; catName: string;
}): React.ReactElement {
  const empty = c.values.length === 0;
  const started = c.values.some((v) => v.source === 'start');
  const toggle = (k: string): void => {
    const next = c.measures.includes(k) ? c.measures.filter((x) => x !== k) : [...c.measures, k];
    void send('PUT', 'chart', { measures: next });
  };
  const sel = rows.includes(selRow) ? selRow : rows[0] ?? 0;
  return (
    <>
      <div className="hb-card" style={{ marginBottom: 12 }}>
        <div className="hb-row" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div style={{ flex: 2, minWidth: 220 }}><SavedText label="Chart title" value={c.title} placeholder={defaultTitle} onSave={(v) => { void send('PUT', 'chart', { title: v }); }} testid="hb-size-title" /></div>
          <div style={{ flex: 1, minWidth: 140 }}><SavedText label="Brand name" value={c.brand} placeholder="Brand name" onSave={(v) => { void send('PUT', 'chart', { brand: v }); }} testid="hb-size-brand" /></div>
          <span className="hb-cap">Colour</span>
          {voc.themes.map((t) => (
            <button key={t.hex} type="button" title={t.name} aria-label={`${t.name} colour`} aria-pressed={c.theme === t.hex} onClick={() => { void send('PUT', 'chart', { theme: t.hex }); }}
              style={{ width: 22, height: 22, borderRadius: 6, border: c.theme === t.hex ? '2px solid var(--hb-ink)' : 0, background: t.hex, cursor: 'pointer' }} />
          ))}
        </div>
        <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 2 }}>
          {voc.measures[gender].map((m) => (
            <button key={m.key} type="button" className={`hb-chip hb-chipb${c.measures.includes(m.key) ? ' hb-on' : ''}`} aria-pressed={c.measures.includes(m.key)}
              onClick={() => toggle(m.key)} data-testid="hb-size-measure" data-measure={m.key}>{m.label}</button>
          ))}
        </div>
      </div>
      <div className="hb-grid hb-sz" id="szgrid">
        <div className="hb-card hb-sc" style={{ background: '#fff', padding: 0 }}>
          <div style={{ padding: '16px 18px 6px' }}>
            <div className="hb-row"><div><h2>{c.title ?? defaultTitle}</h2>
              <div className="hb-sub" style={{ marginTop: 3 }}>All measurements in {unit === 'cm' ? 'centimetres' : 'inches'} · body measurements · click a row to preview it on the model · every value is editable</div></div>
              <span className="hb-sp" />{c.brand !== null ? <b style={{ fontFamily: 'Antonio', fontSize: 18, letterSpacing: '.06em', color: c.theme }}>{c.brand}</b> : null}</div>
          </div>
          {empty ? (
            <div className="hb-row" style={{ margin: '6px 18px 10px', padding: '10px 12px', borderRadius: 8, background: 'var(--hb-shade)', flexWrap: 'wrap' }} data-testid="hb-size-empty">
              <span style={{ flex: '1 1 260px' }}>This chart is empty. Type your fit block&rsquo;s values, or start from the starting values and check them against it.</span>
              <button type="button" className="hb-btn hb-p" onClick={() => { void send('POST', 'chart/start', {}); }} data-testid="hb-size-start"><W s="size-universe.chart">Start from the starting values</W></button>
            </div>
          ) : null}
          <table className="hb-tbl" style={{ marginTop: 6 }} data-testid="hb-size-chart">
            <thead><tr style={{ background: c.theme }}><th style={{ color: '#fff', padding: '11px 14px' }}>{countryMark}</th>
              {c.measures.map((m) => <th key={m} className="hb-r" style={{ color: '#fff', textAlign: 'center', fontFamily: 'Inter', fontSize: 12, textTransform: 'none', letterSpacing: 0, fontWeight: 600 }}>{labelOf(m)}</th>)}</tr></thead>
            <tbody>{rows.map((i) => (
              <tr data-w-view key={i} onClick={() => setSel(i)} style={{ background: i === sel ? 'var(--hb-hov)' : undefined, cursor: 'pointer' }} data-size={i}>
                <td style={{ padding: '10px 14px' }}><b style={{ color: i === sel ? HB.chosen : 'inherit' }}>{c.labels[i]}</b></td>
                {c.measures.map((m) => <td key={m} style={{ textAlign: 'center' }}><Cell cell={value(m, i)} unit={unit} label={`${labelOf(m)} at ${c.labels[i] ?? ''}`}
                  onSave={(cm) => { void send('PUT', 'chart/values', { cells: [{ measure: m, sizeIndex: i, valueCm: cm }] }); }} /></td>)}
              </tr>
            ))}</tbody>
          </table>
          <div className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)', padding: '10px 18px 14px' }}>
            {started ? `Starting values for ${GENDER_LABEL[gender].toLowerCase()} ${catName.toLowerCase()}, adjusted per country. Check them against your own fit block before production.`
              : empty ? 'Nothing typed yet.' : 'Every value here was typed by your studio.'}
          </div>
        </div>
        <div className="hb-card" style={{ textAlign: 'center', position: 'sticky', top: 64 }}>
          <div className="hb-cap" style={{ marginBottom: 6 }}><W s="size-universe.chart">Model preview</W> · {c.labels[sel]}</div>
          <Mannequin gender={gender} theme={c.theme} unit={unit} size={c.labels[sel] ?? ''}
            vals={c.measures.map((m) => ({ k: m, l: labelOf(m), v: value(m, sel) })).filter((x): x is { k: string; l: string; v: Chart['values'][number] } => x.v !== undefined)} />
        </div>
      </div>
    </>
  );
}

/** A chart cell, saved when focus leaves: blank clears it; a value is typed in the unit shown and kept in centimetres. */
function Cell({ cell, unit, label, onSave }: { cell: Chart['values'][number] | undefined; unit: 'cm' | 'in'; label: string; onSave: (cm: number | null) => void }): React.ReactElement {
  const shown = cell === undefined ? '' : String(toUnit(cell.valueCm, unit));
  const [text, setText] = useState(shown);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(shown); }, [shown]);
  const commit = (): void => {
    const t = text.trim();
    if (t === shown) return;
    if (t === '') { if (cell !== undefined) onSave(null); return; }
    const n = Number(t);
    if (!Number.isFinite(n) || n <= 0) { setText(shown); return; }
    const cm = Math.round((unit === 'in' ? n * 2.54 : n) * 10) / 10;
    if (cm <= 0 || cm >= 300) { setText(shown); return; }
    onSave(cm);
  };
  const start = cell?.source === 'start';
  return (
    <input className="hb-in hb-n" inputMode="decimal" aria-label={label} value={text} data-source={cell?.source ?? 'empty'}
      title={start ? 'A starting value — check it against your fit block' : undefined}
      style={{ textAlign: 'center', borderColor: 'transparent', background: 'transparent', width: 80, ...(start ? { color: 'var(--hb-mut)', fontStyle: 'italic' } : {}) }}
      onClick={(e) => e.stopPropagation()}
      onFocus={() => { focused.current = true; }} onChange={(e) => setText(e.target.value)}
      onBlur={() => { focused.current = false; commit(); }} onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); }} />
  );
}

function SavedText({ label, value, placeholder, onSave, testid }: { label: string; value: string | null; placeholder: string; onSave: (v: string | null) => void; testid: string }): React.ReactElement {
  const [text, setText] = useState(value ?? '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value ?? ''); }, [value]);
  return (
    <input className="hb-in" aria-label={label} placeholder={placeholder} value={text} data-testid={testid}
      onFocus={() => { focused.current = true; }} onChange={(e) => setText(e.target.value)}
      onBlur={() => { focused.current = false; const t = text.trim(); if ((t === '' ? null : t) !== value) onSave(t === '' ? null : t); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); }} />
  );
}

/** His `mannequin`: the figure, with the selected size's values tagged where each is taken. */
function Mannequin({ vals, size, gender, theme, unit }: {
  vals: { k: string; l: string; v: Chart['values'][number] }[]; size: string; gender: Gender; theme: string; unit: 'cm' | 'in';
}): React.ReactElement {
  const tags: Record<string, [number, 'L' | 'R']> = {
    neck: [66, 'L'], shoulder: [96, 'L'], bust: [136, 'R'], chest: [136, 'R'], underbust: [150, 'L'], sleeve: [172, 'L'], waist: [190, 'R'], hip: [232, 'R'],
    rise: [214, 'L'], thigh: [268, 'R'], toplen: [252, 'L'], jacketlen: [252, 'L'], dresslen: [300, 'L'], kurtalen: [318, 'L'], skirtlen: [290, 'L'],
    lehlen: [330, 'L'], shortlen: [290, 'L'], inseam: [340, 'L'], outseam: [360, 'R'], height: [30, 'R'],
  };
  const used: Record<'L' | 'R', number[]> = { L: [], R: [] };
  const placed = vals.filter((v) => tags[v.k] !== undefined).map((v) => {
    const t = tags[v.k] as [number, 'L' | 'R'];
    let y = t[0];
    const s = t[1];
    while (used[s].some((u) => Math.abs(u - y) < 22)) y += 22;
    used[s].push(y);
    return { ...v, y, s };
  });
  const m = gender === 'men';
  return (
    <svg viewBox="0 0 260 420" style={{ width: '100%', maxWidth: 300 }} role="img" aria-label={`The ${size} size on a figure`}>
      <defs><linearGradient id="hb-sk" x1="0" x2="1"><stop offset="0" stopColor={HB.skin} /><stop offset=".5" stopColor={HB.skinLight} /><stop offset="1" stopColor={HB.skinShade} /></linearGradient></defs>
      <ellipse cx="130" cy="38" rx="19" ry="24" fill="url(#hb-sk)" /><rect x="122" y="58" width="16" height="16" fill="url(#hb-sk)" />
      <path d={`M${m ? 84 : 92} 84 Q130 70 ${m ? 176 : 168} 84 L${m ? 186 : 176} 150 L${m ? 170 : 164} 214 Q${m ? 168 : 176} 238 ${m ? 160 : 170} 252 L${m ? 100 : 90} 252 Q${m ? 92 : 84} 238 ${m ? 90 : 96} 214 L${m ? 74 : 84} 150 Z`} fill="url(#hb-sk)" />
      <path d={`M${m ? 84 : 92} 86 L${m ? 66 : 76} 190 L${m ? 74 : 82} 194 L${m ? 92 : 100} 120 Z M${m ? 176 : 168} 86 L${m ? 194 : 184} 190 L${m ? 186 : 178} 194 L${m ? 168 : 160} 120 Z`} fill="url(#hb-sk)" />
      <path d="M100 250 L96 400 L118 400 L130 270 L142 400 L164 400 L160 250 Z" fill="url(#hb-sk)" />
      <ellipse cx="130" cy={m ? 150 : 146} rx={m ? 36 : 32} ry="5" fill="none" stroke={theme} strokeDasharray="3 2" />
      <ellipse cx="130" cy="190" rx={m ? 30 : 25} ry="4.5" fill="none" stroke={theme} strokeDasharray="3 2" />
      <ellipse cx="130" cy="232" rx={m ? 32 : 34} ry="5" fill="none" stroke={theme} strokeDasharray="3 2" />
      {placed.map((p) => (
        <g key={p.k}>
          <line x1={p.s === 'L' ? 96 : 164} x2={p.s === 'L' ? 62 : 198} y1={p.y} y2={p.y} stroke={theme} strokeWidth="1" strokeDasharray="2 2" />
          <rect x={p.s === 'L' ? 4 : 198} y={p.y - 9} width="58" height="18" rx="9" fill={theme} />
          <text x={p.s === 'L' ? 33 : 227} y={p.y + 3.5} textAnchor="middle" style={{ font: "600 10px 'JetBrains Mono'", fill: '#fff' }}>{toUnit(p.v.valueCm, unit)}</text>
          <text x={p.s === 'L' ? 33 : 227} y={p.y + 21} textAnchor="middle" style={{ font: "400 7.5px 'JetBrains Mono'", fill: 'var(--hb-mut)' }}>{p.l.slice(0, 16)}</text>
        </g>
      ))}
      <rect x="100" y="404" width="60" height="16" rx="8" style={{ fill: 'var(--hb-ink)' }} />
      <text x="130" y="415" textAnchor="middle" style={{ font: "600 9px 'JetBrains Mono'", fill: '#fff' }}>{size} · {unit}</text>
    </svg>
  );
}

function KbSvg({ spec, men }: { spec: KbDrawing; men: boolean }): React.ReactElement {
  const col = HB.kbMark;
  if (spec[0] === 'txt') {
    return (<svg viewBox="0 0 200 130" style={{ width: '100%', display: 'block' }} aria-hidden="true"><rect width="200" height="130" fill={HB.kbPaper} />
      <text x="100" y="82" textAnchor="middle" style={{ font: '600 52px Antonio', fill: col }}>{spec[1]}</text></svg>);
  }
  const last = spec[spec.length - 1];
  const view = typeof last === 'string' ? last : 'up';
  const bg = view === 'up' ? (
    <><ellipse cx="100" cy="36" rx="18" ry="22" fill={HB.skin} /><rect x="92" y="54" width="16" height="14" fill={HB.skin} />
      <path d={`M${men ? 36 : 46} 130 L${men ? 40 : 50} 74 Q100 62 ${men ? 160 : 150} 74 L${men ? 164 : 154} 130 Z`} fill={HB.skin} />
      <circle cx="82" cy="102" r="5" fill={HB.skinShade} /><circle cx="118" cy="102" r="5" fill={HB.skinShade} /></>
  ) : view === 'mid' ? (
    <><path d="M56 0 L70 40 L64 88 Q60 110 56 130 L144 130 Q140 110 136 88 L130 40 L144 0 Z" fill={HB.skin} />
      <path d="M56 0 L44 60 L50 64 L68 20 Z M144 0 L156 60 L150 64 L132 20 Z" fill={HB.skinShade} /></>
  ) : <path d="M62 0 L138 0 L146 50 L134 130 L108 130 L100 56 L92 130 L66 130 L54 50 Z" fill={HB.skin} />;
  const ln = { stroke: col, strokeWidth: 2.4, fill: 'none' } as const;
  let o: React.ReactNode = null;
  if (spec[0] === 'ring') {
    const [, y, r] = spec;
    o = <><ellipse cx="100" cy={y} rx={r} ry={Math.max(5, r / 6)} {...ln} strokeDasharray="4 3" /><circle cx={100 + r} cy={y} r="3.5" fill={col} /></>;
  } else if (spec[0] === 'h') {
    const [, y, x1, x2] = spec;
    o = <><line x1={x1} x2={x2} y1={y} y2={y} {...ln} /><path d={`M${x1 + 8} ${y - 5} L${x1} ${y} L${x1 + 8} ${y + 5} M${x2 - 8} ${y - 5} L${x2} ${y} L${x2 - 8} ${y + 5}`} {...ln} /></>;
  } else if (spec[0] === 'v') {
    const [, x, y1, y2] = spec;
    o = <><line x1={x} x2={x} y1={y1} y2={y2} {...ln} /><path d={`M${x - 5} ${y1 + 8} L${x} ${y1} L${x + 5} ${y1 + 8} M${x - 5} ${y2 - 8} L${x} ${y2} L${x + 5} ${y2 - 8}`} {...ln} /></>;
  } else {
    const [, x1, y1, x2, y2] = spec;
    o = <><line x1={x1} y1={y1} x2={x2} y2={y2} {...ln} /><circle cx={x1} cy={y1} r="3.5" fill={col} /><circle cx={x2} cy={y2} r="3.5" fill={col} /></>;
  }
  return <svg viewBox="0 0 200 130" style={{ width: '100%', display: 'block' }} aria-hidden="true"><rect width="200" height="130" fill={HB.kbPaper} />{bg}{o}</svg>;
}

/** His Knowledge base tab: every measurement, how it is taken, drawn. */
function KnowledgeBase(): React.ReactElement {
  const [men, setMen] = useState(false);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('All');
  const needle = q.trim().toLowerCase();
  const list = KB.filter((x) => (group === 'All' || x[0] === group) && (needle === '' || `${x[2]} ${x[3]} ${x[0]}`.toLowerCase().includes(needle)));
  const tone = (t: string): string => (t === 'BODY' ? 'hb-bad' : t === 'GARMENT' ? 'hb-pri' : 'hb-ok');
  const groups = group === 'All' ? KB_GROUPS : KB_GROUPS.filter((g) => g === group);
  const shown = groups.map((g) => ({ g, items: list.filter((x) => x[0] === g) })).filter((x) => x.items.length > 0);
  return (
    <div data-testid="hb-kb">
      <div className="hb-row" style={{ flexWrap: 'wrap', margin: '14px 0' }}>
        <div className="hb-seg" role="group" aria-label="Figure">
          <button data-w-view type="button" className={!men ? 'hb-on' : ''} aria-pressed={!men} onClick={() => setMen(false)}><W s="size-universe.kb">Women</W></button>
          <button data-w-view type="button" className={men ? 'hb-on' : ''} aria-pressed={men} onClick={() => setMen(true)}><W s="size-universe.kb">Men</W></button>
        </div>
        <span className="hb-sp" />
        <div style={{ width: 280 }}><input className="hb-in" placeholder="Search measurements, e.g. bicep" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search measurements" data-testid="hb-kb-search" /></div>
      </div>
      <div className="hb-card" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {['All', ...KB_GROUPS].map((g) => <button data-w-view key={g} type="button" className={`hb-chip hb-chipb${group === g ? ' hb-on' : ''}`} style={{ padding: '5px 12px', fontSize: 12 }} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
        </div>
      </div>
      {shown.length === 0 ? <div className="hb-empty">No measurements match.</div> : shown.map(({ g, items }) => (
        <div key={g} style={{ marginBottom: 22 }}>
          <div className="hb-row" style={{ marginBottom: 10 }}><h2>{g}</h2><span className="hb-sp" /><span className="hb-mono" style={{ fontSize: 11, color: 'var(--hb-mut)' }}>{items.length} cards</span></div>
          <div className="hb-grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))' }}>
            {items.map((x) => (
              <div key={x[2]} className="hb-card hb-h" style={{ padding: 0, overflow: 'hidden', background: '#fff', boxShadow: '0 0 0 1px var(--hb-line)' }} data-testid="hb-kb-card">
                <KbSvg spec={x[4]} men={men} />
                <div style={{ padding: 12 }}><span className={`hb-chip ${tone(x[1])}`} style={{ fontSize: 9.5, letterSpacing: '.05em' }}>{x[1]}</span>
                  <div style={{ fontWeight: 600, margin: '4px 0 2px' }}>{x[2]}</div><div style={{ fontSize: 12, color: 'var(--hb-mut)' }}>{x[3]}</div></div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
