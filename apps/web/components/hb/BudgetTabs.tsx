'use client';

/**
 * The teacher's Budgeting tabs ("Production Houses, Budget & Size Universe",
 * 2 December 2026): Overview, Costumes, Rate card, Team & salaries,
 * Miscellaneous and Monthly plan — his markup, every figure the server's.
 */
import { useState } from 'react';

import { printsAnySceneNumber, sceneLabel } from '../../lib/entities';
import { HeadingWithMark } from '../CorrectedMark';
import { AV_PAL, HB, PAL, inr, initials, monthLabel, pc, short } from '../../lib/hb';
import {
  CATEGORIES, CATEGORY_LABEL, GARMENT_KINDS, HEADS, LEVER_HEADS, MISC_CATEGORIES, OVERRUN_STATUSES, PRICE_TIERS, STANDING_LABEL,
  type Category, type Costume, type Garment, type Head, type MiscCategory, type OverrunStatus, type Workspace, wsPlaceText,
} from '../../lib/budget-workspace';
import { BarRow } from './HouseDirectory';
import { NumIn, SelectIn, TextIn } from './HbInputs';
import { plural } from '../../lib/sizes';

export type Act = (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown) => Promise<boolean>;

export interface Ctx {
  ws: Workspace;
  cur: string | null;
  locked: boolean;
  api: (path: string) => string;
  garmentsApi: (id?: string) => string;
  act: Act;
  s: (minor: number) => string;
  i: (minor: number) => string;
}

/** A scene's label as every other screen draws it: the script's number, or `#N` — our count, and the `#` says so. */
const scLabel = (ws: Workspace, key: string): string => {
  const sc = ws.scenes.find((x) => x.key === key);
  return sc === undefined ? '?' : sceneLabel({ displayNumber: sc.displayNumber, index: sc.index }, printsAnySceneNumber(ws.scenes));
};
const costumeName = (c: Costume): string => c.label ?? (c.startsIn !== null ? `From ${c.startsIn}` : 'Costume');
const isEst = (c: Costume): boolean => c.price.source !== 'lines';
const monthCount = (ws: Workspace): number => Math.max(ws.settings.months ?? 0, ...ws.team.map((t) => t.toMonth), ...ws.misc.map((m) => m.month), 1);
const monthName = (ws: Workspace, i: number): string => (ws.settings.startMonth === null ? `Month ${i + 1}` : monthLabel(addMonths(ws.settings.startMonth, i)));
function addMonths(ym: string, i: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const d = m - 1 + i;
  return `${y + Math.floor(d / 12)}-${String((d % 12) + 1).padStart(2, '0')}`;
}

// ── Overview ────────────────────────────────────────────────────────────────

export function OverviewTab({ c }: { c: Ctx }): React.ReactElement {
  const { ws, s } = c;
  const t = ws.computed.totals;
  const target = ws.target.minor;
  const over = target !== null && t.totalMinor > target;
  const goalBps = ws.settings.savingsGoalBps;
  const goal = target === null || goalBps === null ? null : Math.round(target * (1 - goalBps / 10000));
  const mx = Math.max(t.totalMinor, target ?? 0) * 1.05 || 1;
  const cats = [
    ...CATEGORIES.map((k, i) => ({ l: CATEGORY_LABEL[k], v: t.byCategory[k], col: PAL[i] })),
    ...(t.unsplitMinor > 0 ? [{ l: 'Rate card (not split)', v: t.unsplitMinor, col: HB.estimate }] : []),
    { l: 'Team & salaries', v: t.teamMinor, col: PAL[4] }, { l: 'Miscellaneous', v: t.miscMinor, col: PAL[5] },
    { l: 'Buffers', v: t.wastageMinor + t.contingencyMinor + t.taxMinor, col: HB.buffers },
  ];
  const maxCat = Math.max(1, ...cats.map((x) => x.v));
  const top = [...ws.costumes].filter((x) => x.price.totalMinor > 0).sort((a, b) => b.price.totalMinor - a.price.totalMinor || a.id.localeCompare(b.id)).slice(0, 6);
  const tm = Math.max(1, ...top.map((x) => x.price.totalMinor));
  const months = ws.settings.months;
  const eff: [string, string][] = [
    ['Cost per scene', ws.scenes.length > 0 ? s(t.costumesMinor / ws.scenes.length) : '—'],
    ['Cost per character', ws.characters.length > 0 ? s(t.costumesMinor / ws.characters.length) : '—'],
    ['Total garments', `${t.pieces} pcs`],
    ['Cost per garment', t.pieces > 0 ? s(t.costumesMinor / t.pieces) : '—'],
    ['Avg per month', months !== null ? s(t.totalMinor / months) : '—'],
    ['Team share', `${pc(t.teamMinor, t.totalMinor)}%`],
  ];
  const levers = [...ws.levers].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const leverBase = (h: string): number => (h === 'team' ? t.teamMinor : h === 'misc' ? t.miscMinor : t.byCategory[h as Category]);
  const aim = target === null || goalBps === null ? null : Math.round((target * goalBps) / 10000);
  return (
    <>
      {over && target !== null ? <OverPanel c={c} target={target} /> : null}
      <div className="hb-card hb-h" style={{ marginBottom: 14 }}>
        <div className="hb-row"><h3>Target vs projection</h3><span className="hb-sp" />
          {target === null ? <span className="hb-chip">No target set</span>
            : over ? <span className="hb-chip hb-bad" data-testid="hb-budget-verdict">Over target by {t.projectionComplete ? '' : 'at least '}{s(t.totalMinor - target)}</span>
              : !t.projectionComplete ? <span className="hb-chip hb-och" data-testid="hb-budget-verdict">{t.costumesUnpriced} costume{t.costumesUnpriced === 1 ? '' : 's'} not priced yet</span>
                : <span className="hb-chip hb-ok" data-testid="hb-budget-verdict">Within target · {s(target - t.totalMinor)} headroom</span>}
        </div>
        <div className="hb-bar hb-t" style={{ margin: '20px 0 8px', background: HB.track }}>
          <i style={{ width: `${(t.totalMinor / mx) * 100}%`, background: over ? 'var(--hb-bad)' : 'var(--hb-pri)' }} />
          {target !== null ? <span className="hb-mk" style={{ left: `${(target / mx) * 100}%` }} /> : null}
          {goal !== null ? <span className="hb-mk" style={{ left: `${(goal / mx) * 100}%`, background: 'var(--hb-och)' }} /> : null}
        </div>
        <div className="hb-row hb-mono" style={{ fontSize: 11, color: 'var(--hb-mut)', flexWrap: 'wrap' }}>
          <span>■ Projected {c.i(t.totalMinor)}</span>
          <span style={{ color: 'var(--hb-ink)' }}>| Target {target === null ? 'not set' : c.i(target)}</span>
          {goal !== null ? <span style={{ color: 'var(--hb-och)' }}>| Savings aim {c.i(goal)}</span> : null}
        </div>
      </div>
      <HeadsCard c={c} />
      <div className="hb-grid hb-g2" style={{ marginBottom: 14 }}>
        <div className="hb-card hb-h"><h3>Where the money goes</h3>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
            {cats.map((x) => <BarRow key={x.l} label={x.l} value={x.v} max={maxCat} colour={x.col} right={`${s(x.v)} · ${pc(x.v, t.totalMinor)}%`} />)}
          </div></div>
        <div className="hb-card hb-h"><h3>Efficiency</h3>
          <div className="hb-grid hb-g3" style={{ marginTop: 12, gap: 10 }}>
            {eff.map(([k, v]) => <div key={k} className="hb-kpi" style={{ background: '#fff' }}><div className="hb-l">{k}</div><div className="hb-v" style={{ fontSize: 20 }}>{v}</div></div>)}
          </div></div>
      </div>
      <div className="hb-grid hb-g2">
        <div className="hb-card hb-h"><h3>Most expensive costumes</h3>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
            {top.length === 0 ? <div className="hb-empty">No costume is priced yet.</div>
              : top.map((x) => <BarRow key={x.id} label={`${x.character} · ${costumeName(x)}`} value={x.price.totalMinor} max={tm} colour={isEst(x) ? HB.estimate : 'var(--hb-pri)'} right={s(x.price.totalMinor)} />)}
          </div>
          <div className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)', marginTop: 10 }}>Light bars use the rate card; dark bars are planned line by line.</div>
        </div>
        <div className="hb-card hb-h"><div className="hb-row"><h3>Savings planner</h3><span className="hb-sp" />
          <span className="hb-mono" style={{ fontSize: 12, color: aim !== null && t.savingsMinor >= aim ? 'var(--hb-ok)' : 'var(--hb-och)' }}>{s(t.savingsMinor)}{aim !== null ? ` of ${s(aim)} aim` : ''}</span></div>
          <div className="hb-sc"><table className="hb-tbl" style={{ marginTop: 8 }}><tbody>
            {levers.map((v) => (
              <tr key={v.id} data-testid="hb-lever" data-lever={v.id}>
                <td style={{ width: 26 }}><input type="checkbox" checked={v.enabled} disabled={c.locked} aria-label={`Use ${v.name}`}
                  onChange={(e) => { void c.act('PATCH', c.api(`levers/${v.id}`), { enabled: e.target.checked }); }} /></td>
                <td>{v.name}<div className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)' }}>on {LEVER_HEADS.find(([k]) => k === v.appliesTo)?.[1] ?? v.appliesTo} · {s(leverBase(v.appliesTo))}</div></td>
                <td style={{ width: 64 }}><NumIn label={`${v.name}: saving percent`} value={v.savingBps} scale={100} max={100} disabled={c.locked}
                  onCommit={(n) => { void c.act('PATCH', c.api(`levers/${v.id}`), { savingBps: n }); }} /></td>
                <td className="hb-r" style={{ width: 76, color: v.enabled ? 'var(--hb-ok)' : 'var(--hb-mut)' }}>{v.enabled ? `−${s(v.savingMinor)}` : 'off'}</td>
                <td style={{ width: 30 }}><button type="button" className="hb-btn hb-s hb-g" title="Remove" aria-label={`Remove ${v.name}`} disabled={c.locked}
                  onClick={() => { void c.act('DELETE', c.api(`levers/${v.id}`)); }}>✕</button></td>
              </tr>
            ))}
          </tbody></table></div>
          {levers.length === 0 ? <div className="hb-empty">No savings levers yet.</div> : null}
          <AddLever c={c} />
          <div className="hb-mono" style={{ fontSize: 11, color: 'var(--hb-mut)', marginTop: 8 }}>If all enabled levers hold, the projection falls to {s(t.totalMinor - t.savingsMinor)}.</div>
        </div>
      </div>
    </>
  );
}

function AddLever({ c }: { c: Ctx }): React.ReactElement {
  const [name, setName] = useState('');
  const [head, setHead] = useState<string>('material');
  const [pct, setPct] = useState('');
  const add = async (): Promise<void> => {
    const n = Number(pct);
    if (name.trim() === '' || !Number.isFinite(n) || n <= 0 || n > 100) return;
    if (await c.act('POST', c.api('levers'), { name: name.trim(), appliesTo: head, savingBps: Math.round(n * 100) })) { setName(''); setPct(''); }
  };
  return (
    <div className="hb-row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 6 }}>
      <input className="hb-in" style={{ flex: '1 1 160px', width: 'auto' }} placeholder="New lever, e.g. Bulk fabric purchase" value={name} disabled={c.locked}
        onChange={(e) => setName(e.target.value)} aria-label="New savings lever" data-testid="hb-lever-name" />
      <select className="hb-in" style={{ width: 120 }} value={head} disabled={c.locked} onChange={(e) => setHead(e.target.value)} aria-label="Saves on">
        {LEVER_HEADS.map(([k, l]) => <option key={k} value={k}>on {l}</option>)}
      </select>
      <input className="hb-in hb-n" style={{ width: 64 }} placeholder="%" inputMode="decimal" value={pct} disabled={c.locked} onChange={(e) => setPct(e.target.value)}
        aria-label="Saving percent" data-testid="hb-lever-pct" />
      <button type="button" className="hb-btn hb-s" disabled={c.locked} onClick={() => { void add(); }} data-testid="hb-lever-add">+ Add lever</button>
    </div>
  );
}

function HeadsCard({ c }: { c: Ctx }): React.ReactElement {
  const { ws, s } = c;
  const heads = ws.computed.heads;
  const mx = Math.max(1, ...heads.map((h) => Math.max(h.allocatedMinor ?? 0, h.projectedMinor)));
  const allocSum = heads.reduce((n, h) => n + (h.allocBps ?? 0), 0);
  const allSet = heads.every((h) => h.allocBps !== null);
  return (
    <div className="hb-card hb-h" style={{ marginBottom: 14 }}>
      <div className="hb-row"><h3>Allocation by head</h3><span className="hb-sp" /><span className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)' }}>allocation = % of target</span></div>
      <div className="hb-sc"><table className="hb-tbl" style={{ marginTop: 6 }} data-testid="hb-heads">
        <thead><tr><th>Head</th><th className="hb-r" style={{ width: 70 }}>Alloc %</th><th className="hb-r">Allocated</th><th className="hb-r">Projected</th><th className="hb-r">Variance</th><th style={{ width: 150 }} /></tr></thead>
        <tbody>{heads.map((h) => {
          const label = HEADS.find(([k]) => k === h.head)?.[1] ?? h.head;
          const overHead = h.allocatedMinor !== null && h.projectedMinor > h.allocatedMinor;
          return (
            <tr key={h.head}>
              <td>{label}</td>
              <td><NumIn label={`${label}: allocation percent`} value={h.allocBps} scale={100} max={100} nullable disabled={c.locked}
                onCommit={(n) => { void c.act('PUT', c.api('settings'), { alloc: { [h.head]: n } }); }} testid={`hb-alloc-${h.head}`} /></td>
              <td className="hb-r">{h.allocatedMinor === null ? '—' : s(h.allocatedMinor)}</td>
              <td className="hb-r">{s(h.projectedMinor)}</td>
              <td className="hb-r" style={{ color: overHead ? 'var(--hb-bad)' : 'var(--hb-ok)' }}>{h.allocatedMinor === null ? '—' : `${overHead ? '+' : '−'}${s(Math.abs(h.projectedMinor - h.allocatedMinor))}`}</td>
              <td><div className="hb-bar"><i style={{ width: `${(h.projectedMinor / mx) * 100}%`, background: overHead ? 'var(--hb-bad)' : 'var(--hb-pri)' }} />
                {h.allocatedMinor !== null ? <span className="hb-mk" style={{ left: `${(h.allocatedMinor / mx) * 100}%`, top: -5, height: 16 }} /> : null}</div></td>
            </tr>
          );
        })}</tbody>
        <tfoot><tr><td>Total</td><td className="hb-r hb-mono" style={{ color: allSet && allocSum === 10000 ? 'var(--hb-ok)' : 'var(--hb-bad)' }}>{allocSum / 100}%</td>
          <td className="hb-r">{heads.some((h) => h.allocatedMinor !== null) ? s(heads.reduce((n, h) => n + (h.allocatedMinor ?? 0), 0)) : '—'}</td>
          <td className="hb-r">{s(ws.computed.totals.totalMinor)}</td><td colSpan={2} /></tr></tfoot>
      </table></div>
    </div>
  );
}

function OverPanel({ c, target }: { c: Ctx; target: number }): React.ReactElement {
  const { ws, s } = c;
  const t = ws.computed.totals;
  const gap = t.totalMinor - target;
  const fp = ws.computed.suggestions;
  const ident = fp.reduce((n, f) => n + f.savingMinor, 0);
  const o = ws.settings.overrun;
  const cap = target + (o.status === 'approved' ? o.approvedMinor ?? 0 : 0);
  return (
    <div className="hb-card" style={{ marginBottom: 14, boxShadow: 'inset 4px 0 0 var(--hb-bad)' }} data-testid="hb-over-panel">
      <div className="hb-row" style={{ flexWrap: 'wrap' }}>
        <div><h3 style={{ color: 'var(--hb-bad)' }}>Over budget</h3>
          <div style={{ font: '600 26px Antonio', marginTop: 2 }}>{c.i(gap)} above target <span className="hb-mono" style={{ fontSize: 12, color: 'var(--hb-mut)', fontWeight: 400 }}>({Math.round((t.totalMinor / target - 1) * 100)}% over {s(target)})</span></div></div>
        <span className="hb-sp" />
        <span className={`hb-chip ${o.status === 'approved' ? 'hb-ok' : 'hb-bad'}`} style={{ fontSize: 12 }}>{o.status === 'approved' ? `Approved · cap ${s(cap)}` : OVERRUN_STATUSES.find(([k]) => k === (o.status ?? 'open'))?.[1]}</span>
      </div>
      <div className="hb-grid hb-g2" style={{ marginTop: 14 }}>
        <div><div className="hb-cap" style={{ marginBottom: 6 }}>Ways to close the gap</div>
          {fp.length === 0 ? <div className="hb-empty">No automatic savings found.</div> : (
            <>
              <div className="hb-sc"><table className="hb-tbl"><tbody>{fp.map((f) => (
                <tr key={f.key}><td><b>{f.title}</b><div className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)' }}>{f.detail}</div></td>
                  <td className="hb-r" style={{ color: 'var(--hb-ok)', whiteSpace: 'nowrap' }}>−{s(f.savingMinor)}</td>
                  <td style={{ width: 64 }}>{f.apply !== null
                    ? <button type="button" className="hb-btn hb-s" disabled={c.locked} onClick={() => { void c.act('POST', c.api('apply'), { key: f.key }); }} data-testid="hb-fix-apply" data-fix={f.key}>Apply</button>
                    : <span className="hb-chip">advice</span>}</td></tr>
              ))}</tbody>
                <tfoot><tr><td>Identified</td><td className="hb-r" style={{ color: 'var(--hb-ok)' }}>−{s(ident)}</td><td /></tr></tfoot></table></div>
              <div className="hb-mono" style={{ fontSize: 11, marginTop: 6, color: ident >= gap ? 'var(--hb-ok)' : 'var(--hb-bad)' }}>
                {ident >= gap ? `These cover the gap with ${s(ident - gap)} to spare.` : `Still ${s(gap - ident)} short after all of these — ask for an approved overrun or cut scope.`}</div>
            </>
          )}
        </div>
        <div><div className="hb-cap" style={{ marginBottom: 6 }}>Overrun record</div>
          <div className="hb-grid hb-g2" style={{ gap: 10 }}>
            <div className="hb-fld" style={{ margin: 0 }}><label>Status</label>
              <SelectIn<OverrunStatus> label="Overrun status" value={o.status ?? 'open'} options={OVERRUN_STATUSES}
                onCommit={(v) => { void c.act('PUT', c.api('settings'), { overrun: { status: v } }); }} testid="hb-overrun-status" /></div>
            <div className="hb-fld" style={{ margin: 0 }}><label>Approved extra{c.cur === 'INR' ? ' ₹' : ''}</label>
              <NumIn label="Approved extra" value={o.approvedMinor} scale={100} nullable onCommit={(n) => { void c.act('PUT', c.api('settings'), { overrun: { approvedMinor: n } }); }} /></div>
          </div>
          <div className="hb-fld" style={{ margin: '10px 0 0' }}><label>Approver</label>
            <TextIn label="Approver" value={o.approver} nullable max={120} placeholder="Name of producer / line producer"
              onCommit={(v) => { void c.act('PUT', c.api('settings'), { overrun: { approver: v } }); }} /></div>
          <div className="hb-fld" style={{ margin: '10px 0 0' }}><label>Reason for the overrun</label>
            <ReasonBox c={c} value={o.reason} /></div>
        </div>
      </div>
    </div>
  );
}

function ReasonBox({ c, value }: { c: Ctx; value: string | null }): React.ReactElement {
  const [text, setText] = useState(value ?? '');
  return (
    <textarea className="hb-in" rows={3} placeholder="e.g. extra period costumes added in one scene" value={text} aria-label="Reason for the overrun"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { const t = text.trim(); if ((t === '' ? null : t) !== value) void c.act('PUT', c.api('settings'), { overrun: { reason: t === '' ? null : t.slice(0, 2000) } }); }} />
  );
}

// ── Costumes ────────────────────────────────────────────────────────────────

export function CostumesTab({ c }: { c: Ctx }): React.ReactElement {
  const { ws, s } = c;
  const [view, setView] = useState<'char' | 'scene' | 'loc'>('char');
  const [filter, setFilter] = useState<'all' | 'plan' | 'est'>('all');
  const [openCh, setOpenCh] = useState<Record<string, boolean>>(() => (ws.characters[0] === undefined ? {} : { [ws.characters[0].name]: true }));
  const [openCo, setOpenCo] = useState<string | null>(null);
  const [group, setGroup] = useState('');
  const keep = (x: Costume): boolean => filter === 'all' || (filter === 'plan' ? !isEst(x) : isEst(x));
  const total = ws.computed.totals.costumesMinor;
  const seg = (
    <div className="hb-row" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
      <div className="hb-seg" role="group" aria-label="Group costumes">{([['char', 'By character'], ['scene', 'By scene'], ['loc', 'By location']] as const).map(([v, l]) => (
        <button key={v} type="button" className={view === v ? 'hb-on' : ''} aria-pressed={view === v} onClick={() => setView(v)} data-testid={`hb-cview-${v}`}>{l}</button>))}</div>
      <span className="hb-sp" />
      <div className="hb-seg" role="group" aria-label="Show">{([['all', 'All'], ['plan', 'Planned'], ['est', 'Rate card']] as const).map(([v, l]) => (
        <button key={v} type="button" className={filter === v ? 'hb-on' : ''} aria-pressed={filter === v} onClick={() => setFilter(v)}>{l}</button>))}</div>
    </div>
  );
  if (ws.script === null) return <div className="hb-card"><div className="hb-empty">Costumes come from the script. Upload a script to this production to plan them.</div></div>;
  const share = (x: Costume): number => x.price.totalMinor / Math.max(x.sceneKeys.length, 1);
  if (view === 'scene') {
    const rows = ws.scenes.map((sc) => { const l = ws.costumes.filter((x) => x.sceneKeys.includes(sc.key)); return { sc, l, v: l.reduce((n, x) => n + share(x), 0) }; });
    const mx = Math.max(1, ...rows.map((r) => r.v));
    return (<>{seg}
      <div className="hb-card hb-sc"><table className="hb-tbl" data-testid="hb-costumes-by-scene">
        <thead><tr><th>Sc</th><th>Location</th><th>Characters</th><th>Costumes in scene</th><th style={{ width: 170 }}>Cost share</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.sc.key} data-scene={r.sc.key}><td className="hb-mono"><b>{sceneLabel({ displayNumber: r.sc.displayNumber, index: r.sc.index }, printsAnySceneNumber(ws.scenes))}</b></td>
            <td>{r.sc.slug === null ? wsPlaceText(r.sc) : <HeadingWithMark scene={{ slug: r.sc.slug, headingCorrection: r.sc.headingCorrection }} empty="—" />}</td>
            <td>{[...new Set(r.l.map((x) => x.character))].map((n) => <span key={n} className="hb-chip">{n}</span>)}</td>
            <td style={{ fontSize: 11.5, color: 'var(--hb-mut)' }}>{r.l.length} · {r.l.slice(0, 3).map(costumeName).join(', ')}{r.l.length > 3 ? '…' : ''}</td>
            <td><div className="hb-row"><div className="hb-bar hb-sp"><i style={{ width: `${(r.v / mx) * 100}%` }} /></div><span className="hb-mono" style={{ minWidth: 60, textAlign: 'right' }}>{s(r.v)}</span></div></td></tr>
        ))}</tbody></table>
        <div className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)', marginTop: 8 }}>A costume&rsquo;s cost is shared equally across the scenes it appears in. Edit costumes under &ldquo;By character&rdquo;.</div>
      </div></>);
  }
  if (view === 'loc') {
    const locs = new Map<string, { loc: string; sc: string[]; ch: Set<string>; v: number; g: Map<string, number> }>();
    for (const sc of ws.scenes) {
      const name = wsPlaceText(sc);
      const o = locs.get(name) ?? { loc: name, sc: [], ch: new Set<string>(), v: 0, g: new Map<string, number>() };
      o.sc.push(sceneLabel({ displayNumber: sc.displayNumber, index: sc.index }, printsAnySceneNumber(ws.scenes)));
      for (const x of ws.costumes.filter((y) => y.sceneKeys.includes(sc.key))) { o.ch.add(x.character); o.v += share(x); o.g.set(costumeName(x), (o.g.get(costumeName(x)) ?? 0) + share(x)); }
      locs.set(name, o);
    }
    const list = [...locs.values()].sort((a, b) => b.v - a.v || a.loc.localeCompare(b.loc));
    const mx = Math.max(1, ...list.map((l) => l.v));
    return (<>{seg}
      <div className="hb-grid hb-g3" data-testid="hb-costumes-by-location">{list.map((l, i) => (
        <div key={l.loc} className="hb-card hb-h"><div className="hb-cap">Location {i + 1} · {l.sc.length} scene{l.sc.length > 1 ? 's' : ''}</div>
          <h2 style={{ fontSize: 17, margin: '4px 0 8px' }}>{l.loc}</h2>
          <div className="hb-row"><div className="hb-bar hb-sp"><i style={{ width: `${(l.v / mx) * 100}%`, background: PAL[i % 8] }} /></div><b className="hb-mono">{s(l.v)}</b></div>
          <div className="hb-mono" style={{ fontSize: 11, color: 'var(--hb-mut)', margin: '8px 0' }}>Sc {l.sc.join(', ')}</div>
          <div>{[...l.ch].map((n) => <span key={n} className="hb-chip">{n}</span>)}</div>
          <div style={{ fontSize: 11.5, color: 'var(--hb-mut)' }}>Top: {[...l.g.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map((e) => e[0]).join(' · ')}</div>
        </div>))}</div></>);
  }
  const addGroup = async (): Promise<void> => {
    const n = group.trim();
    if (n === '') return;
    if (await c.act('POST', c.api('costumes'), { character: n.toUpperCase(), label: 'New costume', quantity: 1, sceneKeys: [] })) {
      setOpenCh((o) => ({ ...o, [n.toUpperCase()]: true }));
      setGroup('');
    }
  };
  return (<>{seg}
    {ws.characters.map((ch, ci) => {
      const l = ws.costumes.filter((x) => x.character === ch.name);
      const tot = l.reduce((n, x) => n + x.price.totalMinor, 0);
      const open = openCh[ch.name] === true;
      const col = PAL[ci % 8];
      return (
        <div key={ch.name} className="hb-acc" data-testid="hb-character" data-character={ch.name}>
          <div className="hb-hd" role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpenCh((o) => ({ ...o, [ch.name]: !open }))}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenCh((o) => ({ ...o, [ch.name]: !open })); } }}>
            <span className={`hb-caret${open ? ' hb-o' : ''}`}>▶</span>
            <div className="hb-av" style={{ width: 34, height: 34, fontSize: 14, background: AV_PAL[ci % 8] }} aria-hidden="true">{initials(ch.name)}</div>
            <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontFamily: 'Antonio', fontSize: 16, letterSpacing: '.04em' }}>{ch.name}</b> <span className="hb-chip">{STANDING_LABEL[ch.standing] ?? ch.standing}</span>
              <div className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)' }}>{plural(l.length, 'costume')} · {l.filter((x) => !isEst(x)).length} planned line by line</div></div>
            <div style={{ width: 120 }}><div className="hb-bar"><i style={{ width: `${pc(tot, total)}%`, background: col }} /></div></div>
            <span className="hb-mono" style={{ minWidth: 84, textAlign: 'right' }}>{s(tot)}</span>
          </div>
          {open ? (
            <div className="hb-cb">
              {l.filter(keep).length === 0 ? <div className="hb-empty">Nothing in this filter.</div>
                : l.filter(keep).map((x) => <CostumeBlock key={x.id} c={c} x={x} open={openCo === x.id} onToggle={() => setOpenCo(openCo === x.id ? null : x.id)} />)}
              <div style={{ marginTop: 10 }}><button type="button" className="hb-btn hb-s" disabled={c.locked} data-testid="hb-costume-add"
                onClick={() => { void c.act('POST', c.api('costumes'), { character: ch.name, label: 'New costume', quantity: 1, sceneKeys: [] }); }}>+ Costume for {ch.name}</button></div>
            </div>
          ) : null}
        </div>
      );
    })}
    <div className="hb-row" style={{ marginTop: 10, gap: 6 }}>
      <input className="hb-in" style={{ width: 260 }} placeholder="A group or background, e.g. SOLDIERS" value={group} disabled={c.locked}
        onChange={(e) => setGroup(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addGroup(); }} aria-label="Add a group or background" data-testid="hb-group-name" />
      <button type="button" className="hb-btn hb-s" disabled={c.locked} onClick={() => { void addGroup(); }} data-testid="hb-group-add">+ Group</button>
      <span className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)' }}>Groups and extras are added by hand: the script names only who speaks.</span>
    </div>
  </>);
}

function CostumeBlock({ c, x, open, onToggle }: { c: Ctx; x: Costume; open: boolean; onToggle: () => void }): React.ReactElement {
  const { ws, s } = c;
  const g = ws.garments.find((y) => y.id === x.garmentId);
  const url = c.api(`costumes/${encodeURIComponent(x.id)}`);
  const sc = x.sceneKeys.map((k) => scLabel(ws, k));
  // His badge: planned (green) or rate card (amber); and, which his file never needs, not priced at all (red).
  const badge = x.price.source === 'lines' ? { label: 'Planned', bg: HB.okBg, fg: HB.okFg }
    : x.price.source === 'unpriced' ? { label: 'Not priced', bg: HB.badBg, fg: HB.badFg } : { label: 'Rate card', bg: HB.ochBg, fg: HB.ochFg };
  return (
    <div className="hb-co" data-testid="hb-costume" data-costume={x.id} data-source={x.price.source}>
      <div className="hb-hd" role="button" tabIndex={0} aria-expanded={open} onClick={onToggle} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); } }}>
        <span className={`hb-caret${open ? ' hb-o' : ''}`}>▶</span>
        <div style={{ flex: 1, minWidth: 0 }}><b>{costumeName(x)}</b>
          <div className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)' }}>{sc.length > 0 ? `Sc ${sc.join(', ')}` : 'No scenes'} · {g?.name ?? '—'}{x.quantity > 1 ? ` × ${x.quantity}` : ''}</div></div>
        <span className="hb-pnl" style={{ background: badge.bg, color: badge.fg }}>{badge.label}</span>
        <span className="hb-mono" style={{ minWidth: 78, textAlign: 'right' }}>{x.price.source === 'unpriced' ? '—' : s(x.price.totalMinor)}</span>
      </div>
      {open ? (
        <div className="hb-lines">
          <div className="hb-grid hb-g4" style={{ gap: 10, margin: '6px 0 12px' }}>
            <div className="hb-fld" style={{ margin: 0 }}><label>Costume</label>
              <TextIn label="Costume name" value={x.label} nullable disabled={c.locked} placeholder={costumeName(x)}
                onCommit={(v) => { void c.act('PATCH', url, { label: v }); }} testid="hb-costume-name" /></div>
            <div className="hb-fld" style={{ margin: 0 }}><label>Typical garment</label>
              <select className="hb-in" value={x.garmentId ?? ''} disabled={c.locked} aria-label="Typical garment" data-testid="hb-costume-garment"
                onChange={(e) => { void c.act('PATCH', url, { garmentId: e.target.value === '' ? null : e.target.value }); }}>
                <option value="">—</option>{ws.garments.map((y) => <option key={y.id} value={y.id} disabled={y.currency !== ws.currency}>{y.name}</option>)}
              </select></div>
            <div className="hb-fld" style={{ margin: 0 }}><label>Sets / quantity</label>
              <NumIn label="Sets" value={x.quantity} min={1} max={10000} step={1} disabled={c.locked} onCommit={(n) => { if (n !== null) void c.act('PATCH', url, { quantity: n }); }} testid="hb-costume-qty" /></div>
            <div className="hb-fld" style={{ margin: 0 }}><label>Appears in scenes</label>
              <div>{x.kind === 'script'
                ? sc.map((label, i) => <span key={x.sceneKeys[i]} className="hb-chip hb-on" title="From the script">{label}</span>)
                : ws.scenes.map((y) => {
                  const on = x.sceneKeys.includes(y.key);
                  return <button key={y.key} type="button" className={`hb-chip hb-chipb${on ? ' hb-on' : ''}`} aria-pressed={on} disabled={c.locked}
                    onClick={() => { void c.act('PATCH', url, { sceneKeys: on ? x.sceneKeys.filter((k) => k !== y.key) : [...x.sceneKeys, y.key] }); }}>{sceneLabel({ displayNumber: y.displayNumber, index: y.index }, printsAnySceneNumber(ws.scenes))}</button>;
                })}</div></div>
          </div>
          {x.lines.length > 0 ? <LineRows c={c} x={x} /> : (
            <div className="hb-empty">{x.price.source === 'unpriced'
              ? 'No lines and no price yet — choose a typical garment from the rate card, or add lines.'
              : `No lines yet — the projection uses the rate card's ${c.i(x.price.totalMinor)} for this costume until you add some.`}</div>
          )}
          <div className="hb-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
            {CATEGORIES.map((k) => (
              <button key={k} type="button" className="hb-btn hb-s" disabled={c.locked} data-testid={`hb-line-add-${k}`}
                onClick={() => { void c.act('POST', c.api('lines'), { costume: x.id, category: k, description: CATEGORY_LABEL[k], quantity: 1, unit: 'pc', unitRateMinor: 0 }); }}>+ {CATEGORY_LABEL[k]}</button>
            ))}
            <span className="hb-sp" />
            <button type="button" className="hb-btn hb-s" disabled={c.locked || g === undefined} title="Create lines from the garment card"
              onClick={() => { void c.act('POST', c.api('lines/fill'), { costume: x.id }); }} data-testid="hb-costume-fill">Fill from garment card</button>
            {x.lines.length > 0 ? <button type="button" className="hb-btn hb-s" disabled={c.locked} onClick={() => { void c.act('POST', c.api('lines/reset'), { costume: x.id }); }}>Back to rate card</button> : null}
            <button type="button" className="hb-btn hb-s hb-g" disabled={c.locked} onClick={() => { void c.act('DELETE', url); }} data-testid="hb-costume-delete">
              {x.kind === 'added' ? 'Delete costume' : 'Clear its budget'}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LineRows({ c, x }: { c: Ctx; x: Costume }): React.ReactElement {
  return (
    <div className="hb-sc"><table className="hb-tbl" data-testid="hb-lines">
      <thead><tr><th>Category</th><th>Description</th><th className="hb-r" style={{ width: 80 }}>Qty</th><th className="hb-r" style={{ width: 100 }}>Rate{c.cur === 'INR' ? ' ₹' : ''}</th><th className="hb-r" style={{ width: 96 }}>Total</th><th style={{ width: 30 }} /></tr></thead>
      <tbody>{x.lines.map((l) => {
        const url = c.api(`lines/${l.id}`);
        return (
          <tr key={l.id} data-line={l.id}>
            <td style={{ width: 140 }}><SelectIn<Category> label="Category" value={l.category} options={CATEGORIES.map((k) => [k, CATEGORY_LABEL[k]] as const)} disabled={c.locked}
              onCommit={(v) => { void c.act('PATCH', url, { category: v }); }} /></td>
            <td><TextIn label="Description" value={l.description} disabled={c.locked} onCommit={(v) => { if (v !== null) void c.act('PATCH', url, { description: v }); }} testid="hb-line-desc" /></td>
            <td><NumIn label="Quantity" value={l.quantity} disabled={c.locked} step={0.01} onCommit={(n) => { if (n !== null && n > 0) void c.act('PATCH', url, { quantity: n }); }} testid="hb-line-qty" /></td>
            <td><NumIn label="Rate" value={l.unitRateMinor} scale={100} disabled={c.locked} onCommit={(n) => { if (n !== null) void c.act('PATCH', url, { unitRateMinor: n }); }} testid="hb-line-rate" /></td>
            <td className="hb-r">{c.i(l.totalMinor)}</td>
            <td><button type="button" className="hb-btn hb-s hb-g" title="Remove" aria-label="Remove line" disabled={c.locked} onClick={() => { void c.act('DELETE', url); }}>✕</button></td>
          </tr>
        );
      })}</tbody>
    </table></div>
  );
}

// ── Rate card ───────────────────────────────────────────────────────────────

export function RateTab({ c }: { c: Ctx }): React.ReactElement {
  const { ws } = c;
  const [view, setView] = useState<'cards' | 'list'>('cards');
  const tier = ws.settings.priceTier ?? 'standard';
  const tierName = PRICE_TIERS.find(([k]) => k === tier)?.[1] ?? 'Standard';
  const used = (g: Garment): number => ws.costumes.filter((x) => x.garmentId === g.id).reduce((n, x) => n + x.quantity * g.pieces, 0);
  const inUse = (g: Garment): boolean => ws.costumes.some((x) => x.garmentId === g.id);
  const base = (g: Garment): number => g.materialMinor + g.tailoringMinor + g.sourcingMinor + g.overheadMinor;
  const patch = (g: Garment, body: Record<string, unknown>): void => { void c.act('PATCH', c.garmentsApi(g.id), body); };
  const add = (): void => {
    let n = ws.garments.length + 1;
    while (ws.garments.some((g) => g.name.toLowerCase() === `new garment ${n}`)) n += 1;
    void c.act('POST', c.garmentsApi(), { name: `New garment ${n}`, kind: 'Upper', materialMinor: 0, tailoringMinor: 0, sourcingMinor: 0, overheadMinor: 0 });
  };
  const parts = [['materialMinor', 'Materials', PAL[0]], ['tailoringMinor', 'Tailoring', PAL[1]], ['sourcingMinor', 'Sourcing', PAL[2]], ['overheadMinor', 'Overhead', PAL[3]]] as const;
  const head = (
    <div className="hb-card" style={{ marginBottom: 14 }}><div className="hb-row" style={{ flexWrap: 'wrap' }}>
      <div><h3>Rate card · typical garment card</h3><div className="hb-sub">Base prices per unit. Costumes without lines use these × the tier. Pieces = garments in one set.</div></div>
      <span className="hb-sp" />
      <div className="hb-seg" role="group" aria-label="Rate card view">{([['cards', 'Cards'], ['list', 'List']] as const).map(([v, l]) => (
        <button key={v} type="button" className={view === v ? 'hb-on' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{l}</button>))}</div>
      <div className="hb-seg" role="group" aria-label="Price tier">{PRICE_TIERS.map(([k, l, f]) => (
        <button key={k} type="button" className={ws.settings.priceTier === k ? 'hb-on' : ''} aria-pressed={ws.settings.priceTier === k} disabled={c.locked}
          onClick={() => { void c.act('PUT', c.api('settings'), { priceTier: k }); }} data-testid={`hb-tier-${k}`}>{l} ×{f}</button>))}</div>
    </div>
      {ws.settings.priceTier === null ? <div className="hb-mono" style={{ fontSize: 11, color: 'var(--hb-mut)', marginTop: 6 }}>No tier chosen: the card&rsquo;s own (Standard) prices are used.</div> : null}
      {ws.computed.totals.otherCurrency.garments > 0 ? <div className="hb-mono" style={{ fontSize: 11, color: 'var(--hb-bad)', marginTop: 6 }}>{ws.computed.totals.otherCurrency.garments} garment{ws.computed.totals.otherCurrency.garments === 1 ? ' is' : 's are'} priced in another currency and cannot price this production.</div> : null}
    </div>
  );
  const kinds = GARMENT_KINDS.map(([k]) => [k, k] as const);
  if (view === 'cards') {
    return (<>{head}
      <div className="hb-grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(270px,1fr))' }} data-testid="hb-rate-cards">
        {ws.garments.map((g) => {
          const b = base(g);
          const u = used(g);
          return (
            <div key={g.id} className="hb-card hb-h" data-testid="hb-garment" data-garment={g.id}>
              <div className="hb-row" style={{ alignItems: 'flex-start' }}>
                <div style={{ fontSize: 30, lineHeight: 1 }} aria-hidden="true">{GARMENT_KINDS.find(([k]) => k === g.kind)?.[1] ?? '👗'}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <TextIn label="Garment name" value={g.name} max={120} className="hb-kname" onCommit={(v) => { if (v !== null) patch(g, { name: v }); }} testid="hb-garment-name" />
                  <div className="hb-row" style={{ marginTop: 6, gap: 6 }}>
                    <SelectIn label="Kind" value={GARMENT_KINDS.some(([k]) => k === g.kind) ? g.kind : 'Upper'} options={kinds} onCommit={(v) => patch(g, { kind: v })} />
                    <div style={{ width: 62, flex: 'none' }}><NumIn label="Pieces in a set" value={g.pieces} min={1} max={100} step={1} onCommit={(n) => { if (n !== null) patch(g, { pieces: n }); }} /></div>
                    <span className="hb-mono" style={{ fontSize: 10, color: 'var(--hb-mut)' }}>pcs</span>
                  </div>
                </div>
              </div>
              <div style={{ margin: '14px 0 4px' }}>
                <div className="hb-row"><div><div className="hb-cap">{tierName} / unit</div><div style={{ font: '600 24px Antonio' }}>{c.i(g.tierUnitMinor)}</div></div><span className="hb-sp" />
                  <div style={{ textAlign: 'right' }}><div className="hb-cap">Base</div><div className="hb-mono">{c.i(b)}</div></div></div>
                <div className="hb-bar hb-t" style={{ display: 'flex', marginTop: 8, borderRadius: 5 }}>
                  {parts.map(([k, , col]) => <i key={k} style={{ width: `${pc(g[k], b)}%`, background: col, borderRadius: 0 }} />)}
                </div>
              </div>
              <div className="hb-grid hb-g2" style={{ gap: 8, marginTop: 10 }}>
                {parts.map(([k, l, col]) => (
                  <div key={k}><div className="hb-mono" style={{ fontSize: 10, color: 'var(--hb-mut)' }}><b style={{ color: col }}>■</b> {l}</div>
                    <NumIn label={`${g.name}: ${l}`} value={g[k]} scale={100} onCommit={(n) => { if (n !== null) patch(g, { [k]: n }); }} /></div>
                ))}
              </div>
              <div className="hb-row hb-mono" style={{ fontSize: 11, color: 'var(--hb-mut)', marginTop: 12 }}>
                <span>{u > 0 ? `${u} ${u === 1 ? 'piece' : 'pieces'} in this project` : 'Not used yet'}</span><span className="hb-sp" />
                <button type="button" className="hb-btn hb-s hb-g" disabled={inUse(g)} title={inUse(g) ? 'In use' : undefined} onClick={() => { void c.act('DELETE', c.garmentsApi(g.id)); }}>Remove</button>
              </div>
            </div>
          );
        })}
        <button type="button" className="hb-card hb-h" style={{ border: 0, cursor: 'pointer', minHeight: 260, color: 'var(--hb-pri)', font: '500 14px Inter' }} onClick={add}
          disabled={ws.currency === null} data-testid="hb-garment-add">{ws.currency === null ? 'Set the target budget first — it fixes the currency' : '+ Add garment'}</button>
      </div></>);
  }
  return (<>{head}
    <div className="hb-card hb-sc"><table className="hb-tbl" data-testid="hb-rate-list">
      <thead><tr><th>Garment</th><th>Type</th><th className="hb-r">Pcs</th><th className="hb-r">Materials</th><th className="hb-r">Tailoring</th><th className="hb-r">Sourcing</th><th className="hb-r">Overhead</th><th className="hb-r">Base / unit</th><th className="hb-r">{tierName} / unit</th><th className="hb-r">Pieces used</th><th /></tr></thead>
      <tbody>{ws.garments.map((g) => (
        <tr key={g.id} data-garment={g.id}>
          <td style={{ minWidth: 150 }}><TextIn label="Garment name" value={g.name} max={120} onCommit={(v) => { if (v !== null) patch(g, { name: v }); }} /></td>
          <td style={{ width: 110 }}><SelectIn label="Kind" value={GARMENT_KINDS.some(([k]) => k === g.kind) ? g.kind : 'Upper'} options={kinds} onCommit={(v) => patch(g, { kind: v })} /></td>
          <td style={{ width: 60 }}><NumIn label="Pieces" value={g.pieces} min={1} max={100} step={1} onCommit={(n) => { if (n !== null) patch(g, { pieces: n }); }} /></td>
          {parts.map(([k, l]) => <td key={k} style={{ width: 96 }}><NumIn label={`${g.name}: ${l}`} value={g[k]} scale={100} onCommit={(n) => { if (n !== null) patch(g, { [k]: n }); }} /></td>)}
          <td className="hb-r">{c.i(base(g))}</td><td className="hb-r"><b>{c.i(g.tierUnitMinor)}</b></td><td className="hb-r">{used(g)}</td>
          <td><button type="button" className="hb-btn hb-s hb-g" disabled={inUse(g)} title={inUse(g) ? 'In use' : 'Remove'} aria-label={`Remove ${g.name}`} onClick={() => { void c.act('DELETE', c.garmentsApi(g.id)); }}>✕</button></td>
        </tr>
      ))}</tbody></table>
      {ws.garments.length === 0 ? <div className="hb-empty">The rate card is empty — add the garments this studio prices.</div> : null}
      <div style={{ marginTop: 10 }}><button type="button" className="hb-btn hb-s" onClick={add} disabled={ws.currency === null}>+ Add garment</button></div>
    </div></>);
}

// ── Team & salaries ─────────────────────────────────────────────────────────

export function TeamTab({ c }: { c: Ctx }): React.ReactElement {
  const { ws, s } = c;
  const t = ws.computed.totals;
  const cost = (r: Workspace['team'][number]): number => r.costMinor;
  const mx = Math.max(1, ...ws.team.map(cost));
  const n = monthCount(ws);
  const mopts = Array.from({ length: Math.max(n, 12) }, (_, i) => [String(i + 1), monthName(ws, i)] as const);
  const peak = ws.computed.months === null ? null : Math.max(0, ...ws.computed.months.map((m) => m.teamMinor));
  const patch = (id: string, body: Record<string, unknown>): void => { void c.act('PATCH', c.api(`team/${id}`), body); };
  return (<>
    <div className="hb-grid hb-g3" style={{ marginBottom: 14 }}>
      <div className="hb-kpi"><div className="hb-l">Team cost</div><div className="hb-v">{s(t.teamMinor)}</div><div className="hb-n">{pc(t.teamMinor, t.totalMinor)}% of projected</div></div>
      <div className="hb-kpi"><div className="hb-l">Headcount</div><div className="hb-v">{ws.team.reduce((x, r) => x + r.headCount, 0)}</div><div className="hb-n">{ws.team.length} roles</div></div>
      <div className="hb-kpi"><div className="hb-l">Peak monthly payroll</div><div className="hb-v">{peak === null ? '—' : s(peak)}</div><div className="hb-n">{peak === null ? 'set the plan’s months to see it' : 'before contingency'}</div></div>
    </div>
    <div className="hb-card hb-sc">
      <div className="hb-row" style={{ marginBottom: 6 }}><h3>Team &amp; salary structure</h3><span className="hb-sp" /><span className="hb-sub" style={{ margin: 0 }}>Monthly roles: rate × people × allocation × months. Daily roles: rate × days × people.</span></div>
      <table className="hb-tbl" data-testid="hb-team">
        <thead><tr><th>Role</th><th className="hb-r" style={{ width: 64 }}>People</th><th style={{ width: 96 }}>Basis</th><th className="hb-r" style={{ width: 96 }}>Rate{c.cur === 'INR' ? ' ₹' : ''}</th><th className="hb-r" style={{ width: 72 }}>Days</th><th className="hb-r" style={{ width: 68 }}>Alloc %</th><th style={{ width: 88 }}>From</th><th style={{ width: 88 }}>To</th><th className="hb-r" style={{ width: 96 }}>Total</th><th style={{ width: 150 }} /><th style={{ width: 30 }} /></tr></thead>
        <tbody>{ws.team.map((r) => (
          <tr key={r.id} data-role={r.id}>
            <td><TextIn label="Role" value={r.role} max={120} disabled={c.locked} onCommit={(v) => { if (v !== null) patch(r.id, { role: v }); }} /></td>
            <td><NumIn label={`${r.role}: people`} value={r.headCount} min={1} max={1000} step={1} disabled={c.locked} onCommit={(v) => { if (v !== null) patch(r.id, { headCount: v }); }} /></td>
            <td><SelectIn<'month' | 'day'> label={`${r.role}: basis`} value={r.pay} options={[['month', 'Monthly'], ['day', 'Daily']]} disabled={c.locked}
              onCommit={(v) => patch(r.id, v === 'day' ? { pay: 'day', days: r.days ?? 0 } : { pay: 'month' })} /></td>
            <td><NumIn label={`${r.role}: rate`} value={r.rateMinor} scale={100} disabled={c.locked} onCommit={(v) => { if (v !== null) patch(r.id, { rateMinor: v }); }} /></td>
            <td>{r.pay === 'day'
              ? <NumIn label={`${r.role}: days`} value={r.days} max={3650} step={0.1} disabled={c.locked} onCommit={(v) => { if (v !== null) patch(r.id, { days: v }); }} />
              : <span className="hb-mono" style={{ color: 'var(--hb-mut)', display: 'block', textAlign: 'right' }}>{Math.max(r.toMonth - r.fromMonth + 1, 0)} mo</span>}</td>
            <td><NumIn label={`${r.role}: allocation`} value={r.allocationBps} scale={100} max={100} disabled={c.locked} onCommit={(v) => { if (v !== null) patch(r.id, { allocationBps: v }); }} /></td>
            <td><SelectIn label={`${r.role}: from`} value={String(r.fromMonth)} options={mopts} disabled={c.locked} onCommit={(v) => patch(r.id, { fromMonth: Number(v), ...(Number(v) > r.toMonth ? { toMonth: Number(v) } : {}) })} /></td>
            <td><SelectIn label={`${r.role}: to`} value={String(r.toMonth)} options={mopts.filter(([k]) => Number(k) >= r.fromMonth)} disabled={c.locked} onCommit={(v) => patch(r.id, { toMonth: Number(v) })} /></td>
            <td className="hb-r"><b>{r.currency === ws.currency ? c.i(cost(r)) : `${r.currency} —`}</b></td>
            <td><div className="hb-bar"><i style={{ width: `${(cost(r) / mx) * 100}%`, background: 'var(--hb-och)' }} /></div></td>
            <td><button type="button" className="hb-btn hb-s hb-g" aria-label={`Remove ${r.role}`} disabled={c.locked} onClick={() => { void c.act('DELETE', c.api(`team/${r.id}`)); }}>✕</button></td>
          </tr>
        ))}</tbody>
        <tfoot><tr><td colSpan={8}>Total team cost</td><td className="hb-r">{c.i(t.teamMinor)}</td><td colSpan={2} /></tr></tfoot>
      </table>
      <div style={{ marginTop: 10 }}><button type="button" className="hb-btn hb-s" disabled={c.locked || ws.currency === null} data-testid="hb-role-add"
        onClick={() => { void c.act('POST', c.api('team'), { role: 'New role', pay: 'month', rateMinor: 0, headCount: 1, fromMonth: 1, toMonth: Math.max(1, ws.settings.months ?? 1) }); }}>+ Add role</button></div>
    </div>
  </>);
}

// ── Miscellaneous ───────────────────────────────────────────────────────────

export function MiscTab({ c }: { c: Ctx }): React.ReactElement {
  const { ws, s } = c;
  const n = monthCount(ws);
  const mopts = Array.from({ length: Math.max(n, 12) }, (_, i) => [String(i + 1), monthName(ws, i)] as const);
  const by = new Map<string, number>();
  for (const m of ws.misc.filter((x) => x.currency === ws.currency)) by.set(m.category, (by.get(m.category) ?? 0) + m.amountMinor);
  const rows = [...by.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const mx = Math.max(1, ...rows.map((r) => r[1]));
  const patch = (id: string, body: Record<string, unknown>): void => { void c.act('PATCH', c.api(`misc/${id}`), body); };
  return (
    <div className="hb-grid" style={{ gridTemplateColumns: 'minmax(0,1.9fr) minmax(0,1fr)', gap: 14 }}>
      <div className="hb-card hb-sc"><h3>Miscellaneous costs · transport, courier, logistics</h3>
        <table className="hb-tbl" style={{ marginTop: 8 }} data-testid="hb-misc">
          <thead><tr><th style={{ width: 90 }}>Month</th><th style={{ width: 170 }}>Category</th><th>Description</th><th>Vendor</th><th className="hb-r" style={{ width: 100 }}>Amount{c.cur === 'INR' ? ' ₹' : ''}</th><th style={{ width: 30 }} /></tr></thead>
          <tbody>{ws.misc.map((m) => (
            <tr key={m.id} data-misc={m.id}>
              <td><SelectIn label="Month" value={String(m.month)} options={mopts} disabled={c.locked} onCommit={(v) => patch(m.id, { month: Number(v) })} /></td>
              <td><SelectIn<MiscCategory> label="Category" value={m.category} options={MISC_CATEGORIES} disabled={c.locked} onCommit={(v) => patch(m.id, { category: v })} /></td>
              <td><TextIn label="Description" value={m.description} disabled={c.locked} onCommit={(v) => { if (v !== null) patch(m.id, { description: v }); }} /></td>
              <td><TextIn label="Vendor" value={m.vendor} nullable disabled={c.locked} onCommit={(v) => patch(m.id, { vendor: v })} /></td>
              <td><NumIn label="Amount" value={m.amountMinor} scale={100} disabled={c.locked} onCommit={(v) => { if (v !== null) patch(m.id, { amountMinor: v }); }} /></td>
              <td><button type="button" className="hb-btn hb-s hb-g" aria-label="Remove cost" disabled={c.locked} onClick={() => { void c.act('DELETE', c.api(`misc/${m.id}`)); }}>✕</button></td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td colSpan={4}>Total miscellaneous</td><td className="hb-r">{c.i(ws.computed.totals.miscMinor)}</td><td /></tr></tfoot>
        </table>
        {ws.computed.totals.otherCurrency.misc > 0 ? <div className="hb-mono" style={{ fontSize: 11, color: 'var(--hb-bad)', marginTop: 6 }}>{ws.computed.totals.otherCurrency.misc} cost{ws.computed.totals.otherCurrency.misc === 1 ? ' is' : 's are'} in another currency and not in this total.</div> : null}
        <div style={{ marginTop: 10 }}><button type="button" className="hb-btn hb-s" disabled={c.locked || ws.currency === null} data-testid="hb-misc-add"
          onClick={() => { void c.act('POST', c.api('misc'), { month: 1, category: 'transport', description: 'New cost', amountMinor: 0 }); }}>+ Add cost</button></div>
      </div>
      <div className="hb-card hb-h"><h3>By category</h3>
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
          {rows.length === 0 ? <div className="hb-empty">No costs yet.</div>
            : rows.map(([k, v], i) => <BarRow key={k} label={MISC_CATEGORIES.find(([x]) => x === k)?.[1] ?? k} value={v} max={mx} colour={PAL[i % 8]} right={s(v)} />)}
        </div></div>
    </div>
  );
}

// ── Monthly plan ────────────────────────────────────────────────────────────

export function MonthTab({ c }: { c: Ctx }): React.ReactElement {
  const { ws, s } = c;
  const set = (body: Record<string, unknown>): void => { void c.act('PUT', c.api('settings'), body); };
  const N = ws.settings.months;
  const controls = (
    <div className="hb-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}><h3>Monthly budget</h3><span className="hb-sp" />
      <span className="hb-mono" style={{ fontSize: 12 }}>Start</span>
      <div style={{ width: 140 }}><input type="month" className="hb-in" value={ws.settings.startMonth ?? ''} disabled={c.locked} aria-label="Start month" data-testid="hb-month-start"
        onChange={(e) => { if (e.target.value !== '') set({ startMonth: e.target.value }); }} /></div>
      <span className="hb-mono" style={{ fontSize: 12 }}>Duration</span>
      <div className="hb-seg">
        <button type="button" disabled={c.locked || (N ?? 1) <= 1} onClick={() => set({ months: Math.max(1, (N ?? 2) - 1) })} aria-label="One month fewer">−</button>
        <button type="button" className="hb-on" style={{ cursor: 'default' }} data-testid="hb-month-count">{N === null ? '— mo' : `${N} mo`}</button>
        <button type="button" disabled={c.locked || (N ?? 0) >= 36} onClick={() => set({ months: Math.min(36, (N ?? 0) + 1) })} aria-label="One month more" data-testid="hb-month-more">+</button>
      </div>
    </div>
  );
  const R = ws.computed.months;
  if (R === null || N === null) {
    return (<>{controls}<div className="hb-card"><div className="hb-empty">Set the start month and the duration to phase the plan by month.</div></div></>);
  }
  const target = ws.target.minor;
  const phaseSum = ws.settings.phaseBps.slice(0, N).reduce((n, x) => n + x, 0);
  const W = 640; const Hh = 210; const pl = 34; const pb = 26; const pt = 14; const bw = (W - pl - 10) / N;
  const mx = Math.max(1, ...R.map((r) => r.totalMinor)) * 1.12;
  const segs = [['costumesMinor', 'var(--hb-pri)'], ['teamMinor', 'var(--hb-och)'], ['miscMinor', 'var(--hb-teal)'], ['buffersMinor', HB.bufferBar]] as const;
  const last = R[R.length - 1];
  const cm = Math.max(last?.cumulativeMinor ?? 0, target ?? 0) * 1.08 || 1;
  const py = (v: number): number => Hh - pb - (v / cm) * (Hh - pb - pt);
  const px = (i: number): number => pl + i * bw + bw / 2;
  const sum = (k: 'costumesMinor' | 'teamMinor' | 'miscMinor' | 'buffersMinor' | 'totalMinor'): number => R.reduce((n, r) => n + r[k], 0);
  const phase = (i: number): number => ws.settings.phaseBps[i] ?? 0;
  const setPhase = (i: number, v: number): void => {
    const next = Array.from({ length: N }, (_, j) => (j === i ? v : phase(j)));
    set({ phaseBps: next });
  };
  return (<>{controls}
    <div className="hb-grid hb-g2" style={{ marginBottom: 14 }}>
      <div className="hb-card hb-h"><div className="hb-row"><h3>Spend by month</h3><span className="hb-sp" />
        <span className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)' }}><b style={{ color: 'var(--hb-pri)' }}>■</b> costumes <b style={{ color: 'var(--hb-och)' }}>■</b> team <b style={{ color: 'var(--hb-teal)' }}>■</b> misc <b style={{ color: HB.bufferBar }}>■</b> buffers</span></div>
        <svg className="hb-chart" viewBox={`0 0 ${W} ${Hh}`} style={{ width: '100%', marginTop: 6 }} role="img" aria-label="Spend by month">
          {R.map((r, i) => {
            let y = Hh - pb;
            const x = pl + i * bw + bw * 0.2;
            return (
              <g key={r.month}>
                {segs.map(([k, col]) => { const h = (r[k] / mx) * (Hh - pb - pt); y -= h; return <rect key={k} x={x} y={y} width={bw * 0.6} height={Math.max(h, 0)} fill={col} rx={2} />; })}
                <text x={x + bw * 0.3} y={y - 4} textAnchor="middle">{s(r.totalMinor)}</text>
                <text x={x + bw * 0.3} y={Hh - 8} textAnchor="middle">{monthLabel(r.month)}</text>
              </g>
            );
          })}
        </svg></div>
      <div className="hb-card hb-h"><h3>Cumulative vs target</h3>
        <svg className="hb-chart" viewBox={`0 0 ${W} ${Hh}`} style={{ width: '100%' }} role="img" aria-label="Cumulative spend against the target">
          {target !== null ? <><line x1={pl} x2={W - 6} y1={py(target)} y2={py(target)} style={{ stroke: 'var(--hb-bad)' }} strokeDasharray="4 4" />
            <text x={W - 8} y={py(target) - 4} textAnchor="end" style={{ fill: 'var(--hb-bad)' }}>Target {s(target)}</text></> : null}
          <polyline points={R.map((r, i) => `${px(i)},${py(r.cumulativeMinor)}`).join(' ')} fill="none" style={{ stroke: 'var(--hb-pri)' }} strokeWidth={2.5} />
          {R.map((r, i) => <g key={r.month}><circle cx={px(i)} cy={py(r.cumulativeMinor)} r={3.5} style={{ fill: 'var(--hb-pri)' }} /><text x={px(i)} y={Hh - 8} textAnchor="middle">{monthLabel(r.month)}</text></g>)}
          {last !== undefined ? <text x={px(N - 1)} y={py(last.cumulativeMinor) - 9} textAnchor="end">{s(last.cumulativeMinor)}</text> : null}
        </svg></div>
    </div>
    <div className="hb-card hb-sc"><table className="hb-tbl" data-testid="hb-months">
      <thead><tr><th>Month</th><th className="hb-r" style={{ width: 96 }}>Costume phasing %</th><th className="hb-r">Costumes</th><th className="hb-r">Team</th><th className="hb-r">Misc</th><th className="hb-r">Contingency &amp; tax</th><th className="hb-r">Month total</th><th className="hb-r">Cumulative</th><th className="hb-r">% of target</th></tr></thead>
      <tbody>{R.map((r, i) => (
        <tr key={r.month}><td><b>{monthLabel(r.month)}</b></td>
          <td><NumIn label={`${monthLabel(r.month)}: costume phasing percent`} value={phase(i)} scale={100} max={100} disabled={c.locked} onCommit={(v) => setPhase(i, v ?? 0)} /></td>
          <td className="hb-r">{c.i(r.costumesMinor)}</td><td className="hb-r">{c.i(r.teamMinor)}</td><td className="hb-r">{c.i(r.miscMinor)}</td><td className="hb-r">{c.i(r.buffersMinor)}</td>
          <td className="hb-r"><b>{c.i(r.totalMinor)}</b></td><td className="hb-r">{c.i(r.cumulativeMinor)}</td><td className="hb-r">{target === null ? '—' : `${pc(r.cumulativeMinor, target)}%`}</td></tr>
      ))}</tbody>
      <tfoot><tr><td>Total</td><td className="hb-r hb-mono" style={{ color: Math.round(phaseSum / 100) === 100 ? 'var(--hb-ok)' : 'var(--hb-bad)' }}>{Math.round(phaseSum / 100)}%</td>
        <td className="hb-r">{c.i(sum('costumesMinor'))}</td><td className="hb-r">{c.i(sum('teamMinor'))}</td><td className="hb-r">{c.i(sum('miscMinor'))}</td><td className="hb-r">{c.i(sum('buffersMinor'))}</td><td className="hb-r">{c.i(sum('totalMinor'))}</td><td /><td /></tr></tfoot>
    </table>
      {ws.computed.unplaced !== null && ws.computed.unplaced.minor !== 0 ? (
        <div className="hb-mono" style={{ fontSize: 11.5, color: 'var(--hb-bad)', marginTop: 8 }} data-testid="hb-unplaced">
          {c.i(ws.computed.unplaced.minor)} of the projection is in no month:
          {ws.computed.unplaced.teamOutsideMinor > 0 ? ` ${c.i(ws.computed.unplaced.teamOutsideMinor)} of team pay falls in months past the plan's ${N}` : ''}
          {ws.computed.unplaced.teamOutsideMinor > 0 && ws.computed.unplaced.unphasedCostumes ? ';' : ''}
          {ws.computed.unplaced.unphasedCostumes ? ' the costumes are not phased yet' : ''}
          {ws.computed.unplaced.teamOutsideMinor === 0 && !ws.computed.unplaced.unphasedCostumes ? ' rounding across the months' : ''}.
        </div>
      ) : null}
      <div className="hb-row" style={{ marginTop: 10 }}>
        <button type="button" className="hb-btn hb-s" disabled={c.locked} data-testid="hb-phase-even"
          onClick={() => { const even = Math.floor(10000 / N); set({ phaseBps: Array.from({ length: N }, (_, i) => (i === N - 1 ? 10000 - even * (N - 1) : even)) }); }}>Spread costumes evenly</button>
        <span className="hb-mono" style={{ fontSize: 11, color: Math.round(phaseSum / 100) === 100 ? 'var(--hb-mut)' : 'var(--hb-bad)' }}>
          {Math.round(phaseSum / 100) === 100 ? 'Phasing adds to 100%.' : phaseSum === 0 ? 'No phasing yet — costumes are not spread over the months until it is set.' : `Phasing adds to ${Math.round(phaseSum / 100)}% — totals are normalised so the budget still reconciles.`}</span>
      </div>
    </div>
  </>);
}
