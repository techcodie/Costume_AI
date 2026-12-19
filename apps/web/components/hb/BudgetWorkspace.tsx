'use client';

/**
 * BUDGETING — the teacher's design, from "Production Houses, Budget & Size
 * Universe" (2 December 2026): his header with the production picker, his six
 * KPIs, his six tabs, and his side panel (live preview, buffers, export, lock).
 *
 * The page computes no totals. It reads the production's workspace
 * (GET /v1/projects/:id/budget-workspace), and every change is sent to the API,
 * which answers with the recomputed workspace; that answer is what is drawn.
 * A refusal (locked, no currency yet, a bad value) is said in his toast, with
 * the API's own words.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { printsAnySceneNumber, sceneLabel } from '../../lib/entities';
import { HB, PAL, inr, monthLabel, pc, short } from '../../lib/hb';
import { CATEGORIES, CATEGORY_LABEL, type Workspace } from '../../lib/budget-workspace';
import { CostumesTab, MiscTab, MonthTab, OverviewTab, RateTab, TeamTab, type Act, type Ctx } from './BudgetTabs';
import { NumIn } from './HbInputs';
import { plural } from '../../lib/sizes';

type Tab = 'overview' | 'costumes' | 'rate' | 'team' | 'misc' | 'month';
type By = 'category' | 'character' | 'scene' | 'location' | 'month';
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD'] as const;

export function BudgetWorkspace({ projects, projectId }: { projects: { id: string; title: string }[]; projectId: string }): React.ReactElement {
  const router = useRouter();
  const [ws, setWs] = useState<Workspace | 'loading' | 'failed' | 'missing'>('loading');
  const [tab, setTab] = useState<Tab>('overview');
  const [by, setBy] = useState<By>('category');
  const [focus, setFocus] = useState('');
  const [csv, setCsv] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [firstCurrency, setFirstCurrency] = useState<string>('INR');

  const say = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 2600);
  }, []);

  const read = useCallback(async (): Promise<void> => {
    try {
      const r = await fetch(`/api/projects/${projectId}/budget/workspace`, { cache: 'no-store' });
      if (r.status === 404) { setWs('missing'); return; }
      setWs(r.ok ? ((await r.json()) as Workspace) : 'failed');
    } catch {
      setWs('failed');
    }
  }, [projectId]);
  useEffect(() => { setWs('loading'); void read(); }, [read]);

  const act: Act = useCallback(async (method, url, body) => {
    try {
      const r = await fetch(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
      const answer = (await r.json().catch(() => ({}))) as Workspace & { error?: string; detail?: string; errors?: string[] };
      if (!r.ok) { say(answer.detail ?? answer.errors?.[0] ?? answer.error ?? 'That change could not be saved'); return false; }
      setWs(answer);
      return true;
    } catch {
      say('That change could not be saved — check the connection');
      return false;
    }
  }, [say]);

  if (ws === 'loading' || ws === 'failed' || ws === 'missing') {
    return (
      <div className="hb-root hb-own" data-testid="hb-budget" data-state={ws}>
        <div className="hb-wrap"><div className="hb-card"><div className="hb-empty">
          {ws === 'loading' ? 'Reading the budget…' : ws === 'missing' ? 'This production is not one of this studio’s.' : 'The budget could not be read just now.'}
        </div>{ws === 'failed' ? <button type="button" className="hb-btn" onClick={() => { setWs('loading'); void read(); }}>Try again</button> : null}</div></div>
      </div>
    );
  }

  const cur = ws.currency;
  const s = (minor: number): string => short(minor, cur);
  const i = (minor: number): string => inr(minor, cur);
  const locked = ws.lock !== null;
  const c: Ctx = {
    ws, cur, locked, act, s, i,
    api: (path) => `/api/projects/${ws.project.id}/budget/${path}`,
    garmentsApi: (id) => `/api/budget-garments${id === undefined ? '' : `/${id}`}?projectId=${ws.project.id}`,
  };
  const t = ws.computed.totals;
  const target = ws.target.minor;
  const over = target !== null && t.totalMinor > target;
  const tabs: [Tab, string, number | null][] = [
    ['overview', 'Overview', null], ['costumes', 'Costumes', ws.costumes.length], ['rate', 'Rate card', ws.garments.length],
    ['team', 'Team & salaries', ws.team.length], ['misc', 'Miscellaneous', ws.misc.length], ['month', 'Monthly plan', ws.settings.months],
  ];
  const goalBps = ws.settings.savingsGoalBps;
  const subline = [ws.project.house?.name ?? '—', ws.project.contentLabel ?? 'No format set', plural(ws.scenes.length, 'scene'), plural(ws.characters.length, 'character'),
    ws.project.status === null ? null : ws.project.status.replace(/_/g, '-').replace(/^./, (x) => x.toUpperCase())].filter((x): x is string => x !== null).join(' · ');

  return (
    <div className="hb-root hb-own" data-testid="hb-budget" data-state="ready" data-project={ws.project.id}>
      <div className="hb-wrap">
        <div className="hb-hdr">
          <div><h1 className="hb-ttl">Budgeting · {ws.project.title}</h1>
            <div className="hb-sub">{subline}{locked ? ' · 🔒 locked' : ''}</div></div>
          <span className="hb-sp" />
          <div style={{ width: 250 }}>
            <select className="hb-in" value={ws.project.id} aria-label="Production" data-testid="hb-budget-project"
              onChange={(e) => router.push(`/budget?project=${e.target.value}`)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            {/* His Budgeting is one production's; the menu opens it, so every production's figures and the plan are one link away. */}
            <Link href="/budget/overview" className="hb-sub" style={{ display: 'block', marginTop: 6, textAlign: 'right' }} data-testid="hb-budget-overview">Across productions and the plan →</Link>
          </div>
        </div>

        <div className="hb-kpis" data-testid="hb-budget-kpis">
          <div className="hb-kpi"><div className="hb-l">Target budget</div>
            {cur === null ? (
              <div className="hb-row" style={{ gap: 6 }}>
                <select className="hb-in" style={{ width: 70, padding: '2px 4px' }} value={firstCurrency} onChange={(e) => setFirstCurrency(e.target.value)} aria-label="Currency" data-testid="hb-target-currency">
                  {CURRENCIES.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                <NumIn label="Target budget" className="hb-in" value={null} scale={100} placeholder="Set the cap" testid="hb-target"
                  onCommit={(n) => { void act('PUT', c.api('target'), { targetMinor: n, currency: firstCurrency }); }} />
              </div>
            ) : (
              <NumIn label="Target budget" className="hb-in" value={target} scale={100} nullable disabled={locked} testid="hb-target"
                onCommit={(n) => { void act('PUT', c.api('target'), { targetMinor: n }); }} />
            )}
            <div className="hb-n">{target === null ? 'not set yet — the cap' : `${i(target)} · the cap`}</div></div>
          <div className="hb-kpi"><div className="hb-l">Projected total</div><div className="hb-v" style={{ color: over ? 'var(--hb-bad)' : 'inherit' }} data-testid="hb-projected">{s(t.totalMinor)}</div>
            <div className="hb-n">{target === null ? 'no target to compare' : `${pc(t.totalMinor, target)}% of target`}{t.costumesUnpriced > 0 ? ` · ${t.costumesUnpriced} costume${t.costumesUnpriced === 1 ? '' : 's'} not priced` : ''}</div></div>
          <div className="hb-kpi"><div className="hb-l">{over ? 'Over target' : 'Headroom'}</div>
            <div className="hb-v" style={{ color: over ? 'var(--hb-bad)' : 'var(--hb-ok)' }} data-testid="hb-headroom">{t.headroomMinor === null ? '—' : `${over && !t.projectionComplete ? '≥ ' : ''}${s(Math.abs(t.headroomMinor))}`}</div>
            <div className="hb-n">{target === null ? 'set a target first'
              : t.headroomMinor === null ? 'price every costume to know it'
                : over ? (t.projectionComplete ? 'needs savings or approval' : 'at least — and some costumes are not priced') : 'before the target'}</div></div>
          <div className="hb-kpi"><div className="hb-l">Savings goal</div>
            <div className="hb-row" style={{ gap: 4 }}><div style={{ width: 56 }}><NumIn label="Savings goal percent" value={goalBps} scale={100} max={100} nullable disabled={locked}
              onCommit={(n) => { void act('PUT', c.api('settings'), { savingsGoalBps: n }); }} testid="hb-savings-goal" /></div><span className="hb-mono">%</span></div>
            <div className="hb-n">{target !== null && goalBps !== null ? `aim ${s(Math.round(target * (1 - goalBps / 10000)))} · ` : ''}found {s(t.savingsMinor)}</div></div>
          <div className="hb-kpi"><div className="hb-l">Paid so far</div><div className="hb-v">{s(t.paidMinor)}</div>
            <div className="hb-n">{ws.invoices} invoice{ws.invoices === 1 ? '' : 's'} · {pc(t.paidMinor, t.totalMinor)}%</div></div>
          <div className="hb-kpi"><div className="hb-l">Total garments</div><div className="hb-v">{t.pieces}</div>
            <div className="hb-n">{plural(ws.costumes.length, 'costume')} · {plural(t.sets, 'set')}{t.pieces > 0 ? ` · ${s(t.costumesMinor / t.pieces)} / piece` : ''}</div></div>
        </div>

        <div className="hb-bgrid">
          <div style={{ minWidth: 0 }}>
            {over && target !== null && tab !== 'overview' ? (
              <div className="hb-card" style={{ marginBottom: 12, boxShadow: 'inset 4px 0 0 var(--hb-bad)', display: 'flex', alignItems: 'center', gap: 12 }}>
                <b style={{ color: 'var(--hb-bad)' }}>Over budget by {s(t.totalMinor - target)}</b>
                <span className="hb-sub" style={{ margin: 0 }}>{ws.settings.overrun.status === null ? 'Open' : ws.settings.overrun.status}</span><span className="hb-sp" />
                <button type="button" className="hb-btn hb-s" onClick={() => setTab('overview')}>See fix plan</button>
              </div>
            ) : null}
            {ws.staleCostumes > 0 ? (
              <div className="hb-card" style={{ marginBottom: 12, boxShadow: 'inset 4px 0 0 var(--hb-och)' }} data-testid="hb-stale">
                <b>{ws.staleCostumes} garment choice{ws.staleCostumes === 1 ? '' : 's'}</b> belong to costumes the script no longer has, and are in no total.
              </div>
            ) : null}
            {ws.orphanLines > 0 ? (
              <div className="hb-card" style={{ marginBottom: 12, boxShadow: 'inset 4px 0 0 var(--hb-och)' }} data-testid="hb-orphans">
                <b>{ws.orphanLines} planned line{ws.orphanLines === 1 ? '' : 's'}</b> belong to costumes the script no longer has, and are in no total. <Link href={`/budget/plan?project=${ws.project.id}`}>See them</Link>
              </div>
            ) : null}
            <div className="hb-tabs" role="tablist" aria-label="Budget">
              {tabs.map(([k, label, n]) => (
                <button key={k} type="button" className={`hb-tab${tab === k ? ' hb-on' : ''}`} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`hb-btab-${k}`}>
                  {label}{n !== null ? <small>{n}</small> : null}
                </button>
              ))}
            </div>
            {tab === 'overview' ? <OverviewTab c={c} /> : tab === 'costumes' ? <CostumesTab c={c} /> : tab === 'rate' ? <RateTab c={c} />
              : tab === 'team' ? <TeamTab c={c} /> : tab === 'misc' ? <MiscTab c={c} /> : <MonthTab c={c} />}
          </div>
          <aside className="hb-side">
            <SidePanel c={c} by={by} setBy={setBy} focus={focus} setFocus={setFocus} />
            <div className="hb-card"><div className="hb-cap" style={{ marginBottom: 10 }}>Buffers</div>
              {([['Wastage on materials', 'wastageBps'], ['Contingency on everything', 'contingencyBps'], ['GST / tax on all above', 'taxBps']] as const).map(([label, k]) => (
                <div key={k} className="hb-row" style={{ marginBottom: 8 }}><span style={{ flex: 1, fontSize: 12.5 }}>{label}</span>
                  <div style={{ width: 80, position: 'relative' }}><NumIn label={label} value={ws.buffers[k]} scale={100} max={50} disabled={locked || ws.script === null}
                    onCommit={(n) => { if (n !== null) void act('PUT', c.api('buffers'), { [k]: n }); }} testid={`hb-buffer-${k}`} /></div>
                  <span className="hb-mono" style={{ color: 'var(--hb-mut)' }}>%</span></div>
              ))}
              <div className="hb-row hb-mono" style={{ fontSize: 11, color: 'var(--hb-mut)' }}><span>Waste {s(t.wastageMinor)}</span><span>Cont. {s(t.contingencyMinor)}</span><span>Tax {s(t.taxMinor)}</span></div>
            </div>
            <div className="hb-card">
              <Link href={`/budget/report?project=${ws.project.id}`} className="hb-btn hb-p hb-a" style={{ width: '100%', marginBottom: 8 }} target="_blank" data-testid="hb-budget-pdf">Export PDF report</Link>
              <div className="hb-row">
                <button type="button" className={`hb-btn hb-sp${locked ? '' : ' hb-p'}`} disabled={ws.script === null} data-testid="hb-budget-lock"
                  onClick={() => { void act('POST', c.api('lock'), { locked: !locked }).then((ok) => { if (ok) say(locked ? 'Budget unlocked' : 'Budget locked'); }); }}>{locked ? '🔒 Unlock' : 'Lock budget'}</button>
                <button type="button" className="hb-btn hb-sp" onClick={() => setCsv(csvText(ws))} data-testid="hb-budget-csv">CSV</button>
              </div>
              {locked && ws.lock !== null ? <div className="hb-mono" style={{ fontSize: 10.5, color: 'var(--hb-mut)', marginTop: 8 }}>Locked by {ws.lock.lockedBy ?? 'someone'}</div> : null}
            </div>
          </aside>
        </div>
      </div>
      {csv !== null ? (
        <div className="hb-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) setCsv(null); }} data-testid="hb-csv">
          <div className="hb-mbox" role="dialog" aria-modal="true" aria-labelledby="hb-csv-title"><h2 id="hb-csv-title">Budget CSV</h2><div className="hb-sub">Select all and copy into Excel or Sheets.</div>
            <textarea className="hb-in hb-mono" style={{ height: 300, margin: '12px 0', fontSize: 11 }} readOnly value={csv} aria-label="Budget as CSV" />
            <div className="hb-row"><button type="button" className="hb-btn hb-p" onClick={() => { void navigator.clipboard.writeText(csv).then(() => say('Copied')).catch(() => say('Select the text and copy it')); }}>Copy</button>
              <button type="button" className="hb-btn" onClick={() => setCsv(null)}>Close</button></div></div>
        </div>
      ) : null}
      <div id="toast" className={toast === null ? '' : 'hb-on'} role="status" aria-live="polite" data-testid="hb-toast">{toast}</div>
    </div>
  );
}

function SidePanel({ c, by, setBy, focus, setFocus }: { c: Ctx; by: By; setBy: (b: By) => void; focus: string; setFocus: (f: string) => void }): React.ReactElement {
  const { ws, s } = c;
  const t = ws.computed.totals;
  const f = ws.characters.some((x) => x.name === focus) ? focus : '';
  const list = f === '' ? ws.costumes : ws.costumes.filter((x) => x.character === f);
  const costumeTotal = ws.costumes.reduce((n, x) => n + x.price.totalMinor, 0);
  const rest = Math.max(t.totalMinor - costumeTotal, 0);
  const share = (x: Workspace['costumes'][number]): number => x.price.totalMinor / Math.max(x.sceneKeys.length, 1);
  let sl: { l: string; v: number; grey?: boolean }[] = [];
  if (by === 'category') {
    sl = f !== ''
      ? CATEGORIES.map((k) => ({ l: CATEGORY_LABEL[k], v: list.reduce((n, x) => n + (x.price.byCategory?.[k] ?? 0), 0) }))
      : [...CATEGORIES.map((k) => ({ l: CATEGORY_LABEL[k], v: t.byCategory[k] })), { l: 'Rate card (not split)', v: t.unsplitMinor },
        { l: 'Team & salaries', v: t.teamMinor }, { l: 'Miscellaneous', v: t.miscMinor }, { l: 'Buffers (waste, cont., tax)', v: t.wastageMinor + t.contingencyMinor + t.taxMinor }];
  } else if (by === 'character') {
    sl = f !== '' ? list.map((x) => ({ l: x.label ?? x.startsIn ?? 'Costume', v: x.price.totalMinor }))
      : ws.characters.map((ch) => ({ l: ch.name, v: ws.costumes.filter((x) => x.character === ch.name).reduce((n, x) => n + x.price.totalMinor, 0) }));
  } else if (by === 'scene') {
    sl = ws.scenes.map((sc) => ({ l: `Sc ${sceneLabel({ displayNumber: sc.displayNumber, index: sc.index }, printsAnySceneNumber(ws.scenes))} · ${(sc.slug ?? sc.location ?? '').replace(/^(INT|EXT)\.\s*/, '')}`, v: list.filter((x) => x.sceneKeys.includes(sc.key)).reduce((n, x) => n + share(x), 0) }));
  } else if (by === 'location') {
    const m = new Map<string, number>();
    for (const sc of ws.scenes) {
      const k = sc.location ?? sc.slug ?? 'Location not read';
      m.set(k, (m.get(k) ?? 0) + list.filter((x) => x.sceneKeys.includes(sc.key)).reduce((n, x) => n + share(x), 0));
    }
    sl = [...m.entries()].map(([l, v]) => ({ l, v }));
  } else {
    sl = (ws.computed.months ?? []).map((r) => ({ l: monthLabel(r.month), v: r.totalMinor }));
  }
  sl = sl.filter((x) => x.v > 0);
  if (by !== 'month') sl.sort((a, b) => b.v - a.v || a.l.localeCompare(b.l));
  if (sl.length > 8) { const tail = sl.slice(7); sl = [...sl.slice(0, 7), { l: `Others (${tail.length})`, v: tail.reduce((n, x) => n + x.v, 0) }]; }
  if (f === '' && (by === 'character' || by === 'scene' || by === 'location') && rest > 0) sl.push({ l: 'Team, misc & buffers', v: rest, grey: true });
  const coloured = sl.map((x, k) => ({ ...x, col: x.grey === true ? HB.rest : PAL[k % 8] ?? PAL[0] }));
  const tot = coloured.reduce((n, x) => n + x.v, 0);
  const top = by === 'category' && f === '' ? s(t.totalMinor) : s(tot);
  const subl = f !== '' ? f : by === 'category' ? (ws.target.minor === null ? 'NO TARGET SET' : `${pc(t.totalMinor, ws.target.minor)}% OF TARGET`) : 'COSTUMES + REST';
  const R = 72; const C = 2 * Math.PI * R; const T = tot || 1;
  let off = 0;
  const modes: [By, string][] = [['category', 'Category'], ['character', 'Character'], ['scene', 'Scene'], ['location', 'Location'], ['month', 'Month']];
  return (
    <div className="hb-card" data-testid="hb-side-preview">
      <div className="hb-row"><div style={{ minWidth: 0 }}><div className="hb-cap">Live preview</div>
        <h2 style={{ fontSize: 18, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ws.project.title}</h2></div>
        <span className="hb-sp" /><span className="hb-chip hb-och">{f === '' ? 'All characters' : f}</span></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '12px 0' }}>
        {modes.map(([k, l]) => <button key={k} type="button" className={`hb-chip hb-chipb${by === k ? ' hb-on' : ''}`} aria-pressed={by === k} onClick={() => setBy(k)}>{l}</button>)}
      </div>
      <div className="hb-dw">
        <svg viewBox="0 0 200 200" style={{ width: '100%', maxWidth: 230, display: 'block', margin: '0 auto' }} role="img" aria-label={`${top}, ${subl.toLowerCase()}`}>
          {coloured.length > 0 ? coloured.map((x, k) => {
            const len = (x.v / T) * C;
            const arc = <circle key={x.l} className="hb-arc" data-sl={k} r={R} cx={100} cy={100} fill="none" stroke={x.col} strokeWidth={24}
              strokeDasharray={`${Math.max(len - 2, 0.1)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 100 100)" />;
            off += len;
            return arc;
          }) : <circle r={R} cx={100} cy={100} fill="none" style={{ stroke: 'var(--hb-line)' }} strokeWidth={24} />}
          <text x={100} y={94} textAnchor="middle" style={{ font: '600 22px Antonio', fill: 'var(--hb-ink)' }}>{top}</text>
          <text x={100} y={112} textAnchor="middle" style={{ font: "400 9.5px 'JetBrains Mono'", fill: 'var(--hb-mut)' }}>{subl}</text>
        </svg>
      </div>
      <div style={{ marginTop: 10 }}>
        <select className="hb-in" value={f} onChange={(e) => setFocus(e.target.value)} aria-label="Focus on a character">
          <option value="">Focus: all characters</option>{ws.characters.map((ch) => <option key={ch.name} value={ch.name}>Focus: {ch.name}</option>)}
        </select>
      </div>
      <div className="hb-legend">
        {coloured.length === 0 ? <div className="hb-empty">Nothing planned yet.</div> : coloured.map((x, k) => (
          <div key={x.l} className="hb-lg" data-hl={k}><i style={{ background: x.col }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={x.l}>{x.l}</span>
            <span className="hb-m">{s(x.v)}</span><span className="hb-p">{pc(x.v, tot)}%</span></div>
        ))}
      </div>
    </div>
  );
}

/** His CSV: the same figures the page shows, as rows. */
function csvText(ws: Workspace): string {
  const q = (v: string | number): string => `"${String(v).replace(/"/g, '""')}"`;
  const major = (minor: number): string => (minor / 100).toFixed(2);
  const rows: (string | number)[][] = [['Section', 'Item', 'Detail', 'Qty', 'Rate', 'Amount', 'Currency']];
  for (const x of ws.costumes) {
    const name = `${x.character} · ${x.label ?? x.startsIn ?? 'Costume'}`;
    if (x.lines.length > 0) for (const l of x.lines) rows.push(['Costume', name, `${CATEGORY_LABEL[l.category]} — ${l.description}`, l.quantity, major(l.unitRateMinor), major(l.totalMinor), l.currency]);
    else rows.push(['Costume', name, x.price.source === 'unpriced' ? 'Not priced' : 'Rate card estimate', x.quantity, '', x.price.source === 'unpriced' ? '' : major(x.price.totalMinor), ws.currency ?? '']);
  }
  for (const r of ws.team) rows.push(['Team', r.role, `${r.pay} × ${r.headCount}`, r.pay === 'day' ? r.days ?? 0 : r.toMonth - r.fromMonth + 1, major(r.rateMinor), major(r.costMinor), r.currency]);
  for (const m of ws.misc) rows.push(['Misc', m.category, `${m.description}${m.vendor === null ? '' : ` (${m.vendor})`}`, '', '', major(m.amountMinor), m.currency]);
  const t = ws.computed.totals;
  for (const [k, v] of [['Wastage', t.wastageMinor], ['Contingency', t.contingencyMinor], ['Tax', t.taxMinor], ['Projected total', t.totalMinor]] as const) rows.push(['Total', k, '', '', '', major(v), ws.currency ?? '']);
  if (ws.target.minor !== null) rows.push(['Total', 'Target', '', '', '', major(ws.target.minor), ws.currency ?? '']);
  return rows.map((r) => r.map(q).join(',')).join('\n');
}
