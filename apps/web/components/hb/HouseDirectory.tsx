'use client';

/**
 * THE PRODUCTION HOUSE DIRECTORY — the teacher's design, copied from his
 * "Production Houses, Budget & Size Universe" (2 December 2026): his header,
 * KPIs, three analytics cards, category chips, search, sort, his three views
 * (cards, by category, table) and his Add / Edit form.
 *
 * Every figure is the API's. A house's money is its productions' budget
 * workspaces (GET /v1/budget/workspaces, computed by the same function as the
 * budget page it opens), summed in ONE currency: a house whose productions
 * budget in two is shown without a money figure rather than with a sum of
 * rupees and dollars. A production whose budget could not be read makes its
 * house's money unknown ("—"), never an undercount.
 *
 * His "Active / Prospect" and "working together since" come from the house's
 * productions. His reliability stars are the studio's own rating of the house,
 * typed in the form; a house nobody has rated says so ("★ —").
 */
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  HOUSE_CATEGORIES, HOUSE_TIERS, PAL, houseColour, houseStats, initials, pc, short, tierLabel,
  type DirectoryHouse, type HouseStats, type ProductionFigures,
} from '../../lib/hb';
import { hrefFor } from '../../lib/entities';
import { plural } from '../../lib/sizes';

type Load = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; houses: DirectoryHouse[]; figures: Map<string, ProductionFigures>; retired: number };
type View = 'grid' | 'cat' | 'table';
type Sort = 'name' | 'budget' | 'projects' | 'rating' | 'pay';

const catsOf = (h: DirectoryHouse): string[] => (h.formats.length > 0 ? h.formats : ['Uncategorised']);

export function Stars({ rating }: { rating: number | null }): React.ReactElement {
  return rating !== null
    ? <span className="hb-mono" title="Payment reliability — the studio's own rating">★ {rating.toFixed(1)}</span>
    : <span className="hb-mono" style={{ color: 'var(--hb-mut)' }} title="Payment reliability — not rated">★ —</span>;
}

/** His `barRow`. */
export function BarRow({ label, value, max, colour, right, testid }: {
  label: string; value: number; max: number; colour?: string; right: React.ReactNode; testid?: string;
}): React.ReactElement {
  return (
    <div className="hb-mr" style={{ gridTemplateColumns: '130px 1fr 92px' }} data-testid={testid}>
      <span style={{ color: 'var(--hb-ink)', fontFamily: 'Inter', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={label}>{label}</span>
      <div className="hb-bar"><i style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%`, background: colour ?? 'var(--hb-pri)' }} /></div>
      <span style={{ textAlign: 'right' }}>{right}</span>
    </div>
  );
}

/** A money figure for a house, or "—" when it is not one number in one currency. */
const money = (s: HouseStats, minor: number): string => (s.mixed || s.unreadable > 0 || s.currency === null ? '—' : short(minor, s.currency));

/** The directory as the page's server component read it: the first paint says what is there, or that it could not be read. */
export type DirectoryRead = { houses: DirectoryHouse[]; productions: ProductionFigures[]; retired: number } | 'failed';

function loadFrom(initial: DirectoryRead | undefined): Load {
  if (initial === undefined) return { state: 'loading' };
  if (initial === 'failed') return { state: 'failed' };
  return { state: 'ready', houses: initial.houses, figures: new Map(initial.productions.map((p) => [p.projectId, p])), retired: initial.retired };
}

export function HouseDirectory({ initial }: { initial?: DirectoryRead }): React.ReactElement {
  const [load, setLoad] = useState<Load>(() => loadFrom(initial));
  const [view, setView] = useState<View>('grid');
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('name');
  const [modal, setModal] = useState<{ type: 'add' } | { type: 'edit'; house: DirectoryHouse } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const say = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 2200);
  }, []);

  const read = useCallback(async (): Promise<void> => {
    try {
      // The directory first: a failed read is said at once, not after the budget figures have also been waited for.
      const d = await fetch('/api/production-houses/directory', { cache: 'no-store' });
      if (!d.ok) { setLoad({ state: 'failed' }); return; }
      const dir = (await d.json()) as { houses: DirectoryHouse[]; retired: number };
      const w = await fetch('/api/budget/workspaces', { cache: 'no-store' });
      if (!w.ok) { setLoad({ state: 'failed' }); return; }
      const ws = (await w.json()) as { productions: ProductionFigures[] };
      setLoad({ state: 'ready', houses: dir.houses, figures: new Map(ws.productions.map((p) => [p.projectId, p])), retired: dir.retired });
    } catch {
      setLoad({ state: 'failed' });
    }
  }, []);
  /* Read here only when the page did not: a read handed over is the first paint, and read() refreshes after an edit. */
  const handed = initial !== undefined;
  useEffect(() => { if (!handed) void read(); }, [read, handed]);

  const houses = load.state === 'ready' ? load.houses : [];
  const stats = useMemo(() => new Map(load.state === 'ready' ? load.houses.map((h) => [h.id, houseStats(h, load.figures)]) : []), [load]);
  const st = (h: DirectoryHouse): HouseStats => {
    const s = stats.get(h.id);
    if (s === undefined) throw new Error(`impossible: ${h.id} has no figures computed`);
    return s;
  };

  const count = (c: string): number => (c === 'All' ? houses.length : houses.filter((h) => catsOf(h).includes(c)).length);
  const cats = ['All', ...HOUSE_CATEGORIES, 'Uncategorised'].filter((c) => c === 'All' || count(c) > 0);
  const needle = q.trim().toLowerCase();
  const list = houses
    .filter((h) => cat === 'All' || catsOf(h).includes(cat))
    .filter((h) => needle === '' || `${h.name} ${h.city ?? ''} ${h.formats.join(' ')} ${h.tags.join(' ')} ${tierLabel(h.tier) ?? ''}`.toLowerCase().includes(needle))
    .sort((x, y) => {
      const byName = x.name.localeCompare(y.name) || x.id.localeCompare(y.id);
      if (sort === 'budget') return st(y).target - st(x).target || byName;
      if (sort === 'projects') return st(y).n - st(x).n || byName;
      if (sort === 'rating') return (y.rating ?? 0) - (x.rating ?? 0) || byName;
      if (sort === 'pay') return (x.payDays ?? 999) - (y.payDays ?? 999) || byName;
      return byName;
    });

  const card = (h: DirectoryHouse): React.ReactElement => {
    const s = st(h);
    const has = s.n > 0;
    const known = !s.mixed && s.unreadable === 0 && s.currency !== null;
    return (
      <div key={h.id} className="hb-card hb-h hb-hc" data-testid="hb-house-card" data-house={h.id}>
        <div className="hb-row" style={{ alignItems: 'flex-start', gap: 12 }}>
          <div className="hb-av" style={{ background: houseColour(h.name) }} aria-hidden="true">{initials(h.name)}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h2 style={{ fontSize: 19, lineHeight: 1.15 }}>{h.name}</h2>
            <div className="hb-sub" style={{ marginTop: 3 }}>{h.city !== null ? `${h.city}${h.foundedYear !== null ? ` · est. ${h.foundedYear}` : ''}` : 'City not recorded'}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className={`hb-chip ${h.status === 'active' ? 'hb-ok' : 'hb-och'}`} data-testid="hb-house-status">{h.status === 'active' ? 'Active' : 'Prospect'}</span><br /><Stars rating={h.rating} />
          </div>
        </div>
        <div>
          {h.formats.map((f) => <span key={f} className="hb-chip hb-pri">{f}</span>)}
          {tierLabel(h.tier) !== null ? <span className="hb-chip">{tierLabel(h.tier)}</span> : null}
          {h.tags.slice(0, 3).map((t) => <span key={t} className="hb-chip hb-tl">{t}</span>)}
          {h.tags.length > 3 ? <span className="hb-chip">+{h.tags.length - 3}</span> : null}
          {h.formats.length === 0 && h.tags.length === 0 ? <span className="hb-chip">No tags yet</span> : null}
        </div>
        <div className="hb-stats">
          <div className="hb-st"><b data-testid="hb-house-projects">{s.n}</b><span>Projects</span></div>
          <div className="hb-st"><b>{s.chars > 0 ? s.chars : '—'}</b><span>Characters</span></div>
          <div className="hb-st"><b>{s.scenes > 0 ? s.scenes : '—'}</b><span>Scenes</span></div>
          <div className="hb-st"><b data-testid="hb-house-target">{has && s.target > 0 ? money(s, s.target) : '—'}</b><span>Target</span></div>
        </div>
        {has ? (
          <>
            {known && s.target > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="hb-mr"><span>Planned</span><div className="hb-bar"><i style={{ width: `${Math.min(100, pc(s.plan, s.target))}%`, background: s.plan > s.target ? 'var(--hb-bad)' : 'var(--hb-pri)' }} /></div><span style={{ textAlign: 'right' }}>{pc(s.plan, s.target)}%</span></div>
                <div className="hb-mr"><span>Paid</span><div className="hb-bar"><i style={{ width: `${Math.min(100, pc(s.paid, s.plan))}%`, background: 'var(--hb-ok)' }} /></div><span style={{ textAlign: 'right' }}>{pc(s.paid, s.plan)}%</span></div>
                <div className="hb-mr"><span>Mix</span><div className="hb-bar" style={{ display: 'flex' }}>
                  <i style={{ width: `${pc(s.cost, s.plan)}%`, background: 'var(--hb-pri)', borderRadius: 0 }} />
                  <i style={{ width: `${pc(s.team, s.plan)}%`, background: 'var(--hb-och)', borderRadius: 0 }} />
                  <i style={{ width: `${pc(s.misc, s.plan)}%`, background: 'var(--hb-teal)', borderRadius: 0 }} />
                </div><span style={{ textAlign: 'right' }}>C/T/M</span></div>
              </div>
            ) : (
              <div className="hb-empty" style={{ padding: '2px 0' }}>{s.mixed ? 'Its productions budget in more than one currency.' : s.unreadable > 0 ? 'A budget could not be read just now.' : 'No target set yet — open the budget to set one.'}</div>
            )}
            <div className="hb-row hb-mono" style={{ fontSize: 11, color: 'var(--hb-mut)' }}>
              <span>{h.payDays !== null ? `Pays in ~${h.payDays} days` : 'Payment time unknown'}</span><span className="hb-sp" /><span>{plural(s.costumes, 'costume')}</span>
            </div>
          </>
        ) : <div className="hb-empty" style={{ padding: '2px 0' }}>No projects with you yet — add one to start a budget.</div>}
        <div className="hb-row" style={{ marginTop: 'auto' }}>
          <Link href={hrefFor('house', h.id)} className="hb-btn hb-sp hb-a" data-testid="hb-house-profile">Profile →</Link>
          {has
            ? <Link href={`/budget?project=${h.projects[0]?.id ?? ''}`} className="hb-btn hb-p hb-sp hb-a" data-testid="hb-house-budget">Open budget →</Link>
            : <Link href={`/projects/new?house=${h.id}`} className="hb-btn hb-p hb-sp hb-a" data-testid="hb-house-add-project">Add project</Link>}
        </div>
      </div>
    );
  };

  let body: React.ReactNode = null;
  if (load.state === 'ready') {
    const none = <div className="hb-empty" data-testid="hb-houses-none">{houses.length === 0 ? 'No production houses yet — add the first.' : 'No production houses match.'}</div>;
    if (view === 'grid') body = <div className="hb-grid hb-hgrid">{list.length === 0 ? none : list.map(card)}</div>;
    else if (view === 'cat') {
      const groups = (cat === 'All' ? [...HOUSE_CATEGORIES, 'Uncategorised'] : [cat])
        .map((c) => ({ c, l: list.filter((h) => catsOf(h).includes(c)) })).filter((g) => g.l.length > 0);
      body = groups.length === 0 ? none : groups.map((g) => {
        const targets = g.l.map(st);
        const cur = new Set(targets.filter((s) => s.currency !== null && !s.mixed && s.unreadable === 0).map((s) => s.currency));
        const total = targets.reduce((n, s) => n + s.target, 0);
        return (
          <div key={g.c} style={{ marginBottom: 26 }} data-testid="hb-houses-group" data-category={g.c}>
            <div className="hb-row" style={{ marginBottom: 10 }}>
              <h2>{g.c}</h2><span className="hb-chip">{g.l.length} {g.l.length > 1 ? 'houses' : 'house'}</span><span className="hb-sp" />
              <span className="hb-mono" style={{ fontSize: 12, color: 'var(--hb-mut)' }}>{total > 0 && cur.size === 1 ? `${short(total, [...cur][0] ?? null)} target` : total > 0 ? 'targets in more than one currency' : 'no budgets yet'}</span>
            </div>
            <div className="hb-grid hb-hgrid">{g.l.map(card)}</div>
          </div>
        );
      });
    } else {
      body = (
        <div className="hb-card hb-sc">
          <table className="hb-tbl" data-testid="hb-houses-table">
            <thead><tr><th>House</th><th>City</th><th>Categories</th><th className="hb-r">Projects</th><th className="hb-r">Chars</th><th className="hb-r">Scenes</th><th className="hb-r">Target</th><th className="hb-r">Paid</th><th className="hb-r">Pays in</th><th className="hb-r">Rating</th><th /></tr></thead>
            <tbody>{list.map((h) => {
              const s = st(h);
              return (
                <tr key={h.id} data-house={h.id}>
                  <td><b>{h.name}</b><br /><span className={`hb-chip ${h.status === 'active' ? 'hb-ok' : 'hb-och'}`} style={{ marginTop: 3 }}>{h.status === 'active' ? 'Active' : 'Prospect'}</span></td>
                  <td>{h.city ?? '—'}</td>
                  <td>{h.formats.length > 0 ? h.formats.map((f) => <span key={f} className="hb-chip hb-pri">{f}</span>) : '—'}</td>
                  <td className="hb-r">{s.n}</td><td className="hb-r">{s.chars}</td><td className="hb-r">{s.scenes}</td>
                  <td className="hb-r">{s.target > 0 ? money(s, s.target) : '—'}</td>
                  <td className="hb-r">{s.plan > 0 && !s.mixed && s.unreadable === 0 ? `${pc(s.paid, s.plan)}%` : '—'}</td>
                  <td className="hb-r">{h.payDays !== null ? `${h.payDays} d` : '—'}</td>
                  <td className="hb-r">{h.rating !== null ? h.rating.toFixed(1) : '—'}</td>
                  <td><Link href={hrefFor('house', h.id)} className="hb-btn hb-s hb-a">Profile</Link></td>
                </tr>
              );
            })}</tbody>
          </table>
          {list.length === 0 ? none : null}
        </div>
      );
    }
  }

  return (
    <div className="hb-root hb-own" data-testid="hb-houses">
      <div className="hb-wrap">
        <div className="hb-hdr">
          <div><h1 className="hb-ttl">Production House Directory</h1><div className="hb-sub">Studios and producers you work with — add once, link to any project.</div></div>
          <span className="hb-sp" />
          <button type="button" className="hb-btn hb-p" onClick={() => setModal({ type: 'add' })} disabled={load.state !== 'ready'} data-testid="hb-house-add">+ Add production house</button>
        </div>
        {load.state === 'loading' ? <div className="hb-empty" data-testid="hb-houses-loading">Reading the directory…</div> : null}
        {load.state === 'failed' ? (
          <div className="hb-card" data-testid="hb-houses-failed"><div className="hb-empty">The directory could not be read just now.</div>
            <button type="button" className="hb-btn" onClick={() => { setLoad({ state: 'loading' }); void read(); }}>Try again</button></div>
        ) : null}
        {load.state === 'ready' ? (
          <>
            <Kpis houses={houses} stats={stats} />
            <Analytics houses={houses} stats={stats} />
            <div className="hb-row" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap' }}>
                {cats.map((c) => (
                  <button key={c} type="button" className={`hb-chip hb-chipb${cat === c ? ' hb-on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(c)}
                    data-testid="hb-house-cat" data-category={c}>{c}<small>{count(c)}</small></button>
                ))}
              </div>
              <span className="hb-sp" />
              <input className="hb-in" style={{ width: 230 }} placeholder="Search name, city, tag…" value={q} onChange={(e) => setQ(e.target.value)}
                aria-label="Search production houses" data-testid="hb-house-search" />
              <select className="hb-in" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort production houses" data-testid="hb-house-sort">
                <option value="name">Sort: Name</option><option value="budget">Sort: Budget</option><option value="projects">Sort: Projects</option>
                <option value="rating">Sort: Rating</option><option value="pay">Sort: Pays fastest</option>
              </select>
              <div className="hb-seg" role="group" aria-label="View">
                {([['grid', 'Cards'], ['cat', 'By category'], ['table', 'Table']] as const).map(([v, label]) => (
                  <button key={v} type="button" className={view === v ? 'hb-on' : ''} aria-pressed={view === v} onClick={() => setView(v)} data-testid={`hb-house-view-${v}`}>{label}</button>
                ))}
              </div>
            </div>
            {body}
          </>
        ) : null}
      </div>
      {modal !== null ? (
        <HouseForm modal={modal} onClose={() => setModal(null)} onSaved={(message) => { setModal(null); say(message); void read(); }} onError={say} />
      ) : null}
      <div id="toast" className={toast === null ? '' : 'hb-on'} role="status" aria-live="polite" data-testid="hb-toast">{toast}</div>
    </div>
  );
}

function Kpis({ houses, stats }: { houses: DirectoryHouse[]; stats: Map<string, HouseStats> }): React.ReactElement {
  const all = houses.map((h) => stats.get(h.id)).filter((s): s is HouseStats => s !== undefined);
  const active = houses.filter((h) => h.status === 'active').length;
  const paying = houses.filter((h) => h.payDays !== null);
  const avg = paying.length === 0 ? null : Math.round(paying.reduce((n, h) => n + (h.payDays ?? 0), 0) / paying.length);
  const known = all.filter((s) => !s.mixed && s.unreadable === 0 && s.currency !== null && s.n > 0);
  const currencies = new Set(known.map((s) => s.currency));
  const cur = currencies.size === 1 ? [...currencies][0] ?? null : null;
  const sum = (f: (s: HouseStats) => number): number => known.reduce((n, s) => n + f(s), 0);
  const target = sum((s) => s.target);
  const plan = sum((s) => s.plan);
  const paid = sum((s) => s.paid);
  const many = currencies.size > 1;
  return (
    <div className="hb-kpis" data-testid="hb-house-kpis">
      <div className="hb-kpi"><div className="hb-l">Production houses</div><div className="hb-v" data-testid="hb-kpi-houses">{houses.length}</div><div className="hb-n">{active} active · {houses.length - active} prospects</div></div>
      <div className="hb-kpi"><div className="hb-l">Projects</div><div className="hb-v">{all.reduce((n, s) => n + s.n, 0)}</div><div className="hb-n">{plural(all.reduce((n, s) => n + s.scenes, 0), 'scene')} · {plural(all.reduce((n, s) => n + s.chars, 0), 'character')}</div></div>
      <div className="hb-kpi"><div className="hb-l">Total target budget</div><div className="hb-v">{cur !== null && target > 0 ? short(target, cur) : '—'}</div>
        <div className="hb-n">{many ? 'in more than one currency' : cur !== null && plan > 0 ? `${short(plan, cur)} planned` : 'no targets set yet'}</div></div>
      <div className="hb-kpi"><div className="hb-l">Paid so far</div><div className="hb-v">{cur !== null ? short(paid, cur) : '—'}</div>
        <div className="hb-n">{cur !== null && plan > 0 ? `${pc(paid, plan)}% of planned` : many ? 'in more than one currency' : 'nothing planned yet'}</div></div>
      <div className="hb-kpi"><div className="hb-l">Avg payment time</div><div className="hb-v">{avg !== null ? `${avg} d` : '—'}</div><div className="hb-n">across {paying.length} houses</div></div>
    </div>
  );
}

function Analytics({ houses, stats }: { houses: DirectoryHouse[]; stats: Map<string, HouseStats> }): React.ReactElement {
  const withTarget = houses.map((h) => ({ h, s: stats.get(h.id) }))
    .filter((x): x is { h: DirectoryHouse; s: HouseStats } => x.s !== undefined && x.s.target > 0 && !x.s.mixed && x.s.unreadable === 0)
    .sort((a, b) => b.s.target - a.s.target || a.h.name.localeCompare(b.h.name));
  const cur = new Set(withTarget.map((x) => x.s.currency));
  const comparable = cur.size <= 1;
  const maxTarget = Math.max(1, ...withTarget.map((x) => x.s.target));
  const byCat = HOUSE_CATEGORIES.map((c) => ({ c, n: houses.filter((h) => h.formats.includes(c)).length })).filter((x) => x.n > 0);
  const maxCat = Math.max(1, ...byCat.map((x) => x.n));
  const pay = houses.filter((h) => h.payDays !== null).sort((a, b) => (a.payDays ?? 0) - (b.payDays ?? 0) || a.name.localeCompare(b.name));
  return (
    <div className="hb-grid hb-g3" style={{ marginBottom: 18 }} data-testid="hb-house-analytics">
      <div className="hb-card hb-h"><h3>Target budget by house</h3>
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
          {withTarget.length === 0 ? <div className="hb-empty">No budgets yet.</div>
            : !comparable ? <div className="hb-empty">Targets are in more than one currency, so they are not drawn against each other.</div>
              : withTarget.map((x, i) => <BarRow key={x.h.id} label={x.h.name} value={x.s.target} max={maxTarget} colour={PAL[i % PAL.length]} right={short(x.s.target, x.s.currency)} />)}
        </div>
      </div>
      <div className="hb-card hb-h"><h3>Houses by category</h3>
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
          {byCat.length === 0 ? <div className="hb-empty">No categories chosen yet.</div>
            : byCat.map((x, i) => <BarRow key={x.c} label={x.c} value={x.n} max={maxCat} colour={PAL[(i + 2) % PAL.length]} right={x.n} />)}
        </div>
      </div>
      <div className="hb-card hb-h"><h3>Payment speed</h3>
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
          {pay.length === 0 ? <div className="hb-empty">No payment times recorded yet.</div>
            : pay.map((h) => {
              const d = h.payDays ?? 0;
              return <BarRow key={h.id} label={h.name} value={d} max={50} colour={d <= 30 ? 'var(--hb-ok)' : d <= 40 ? 'var(--hb-och)' : 'var(--hb-bad)'} right={`${d} d`} />;
            })}
        </div>
      </div>
    </div>
  );
}

/** His Add production house / Edit profile form, saved whole. */
export function HouseForm({ modal, onClose, onSaved, onError }: {
  modal: { type: 'add' } | { type: 'edit'; house: DirectoryHouse };
  onClose: () => void; onSaved: (message: string) => void; onError: (message: string) => void;
}): React.ReactElement {
  const h = modal.type === 'edit' ? modal.house : null;
  const [name, setName] = useState(h?.name ?? '');
  const [city, setCity] = useState(h?.city ?? '');
  const [est, setEst] = useState(h?.foundedYear === null || h?.foundedYear === undefined ? '' : String(h.foundedYear));
  const [tier, setTier] = useState(h?.tier ?? '');
  const [formats, setFormats] = useState<string[]>(h?.formats ?? []);
  const [tags, setTags] = useState(h?.tags.join(', ') ?? '');
  const [about, setAbout] = useState(h?.about ?? '');
  const [person, setPerson] = useState(h?.contact.person ?? '');
  const [email, setEmail] = useState(h?.contact.email ?? '');
  const [phone, setPhone] = useState(h?.contact.phone ?? '');
  const [web, setWeb] = useState(h?.contact.website ?? '');
  const [payDays, setPayDays] = useState(h?.payDays === null || h?.payDays === undefined ? '' : String(h.payDays));
  const [rating, setRating] = useState(h?.rating === null || h?.rating === undefined ? '' : String(h.rating));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = async (): Promise<void> => {
    if (name.trim() === '') { onError('Name is required'); return; }
    const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));
    const payload = {
      name, city, foundedYear: num(est), tier: tier === '' ? null : tier, formats,
      tags: tags.split(',').map((t) => t.trim()).filter((t) => t !== ''), about,
      payDays: num(payDays), rating: num(rating), contact: { person, email, phone, website: web },
    };
    setBusy(true);
    try {
      const r = await fetch(h === null ? '/api/production-houses/directory' : `/api/production-houses/${h.id}/directory`, {
        method: h === null ? 'POST' : 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      });
      const body = (await r.json().catch(() => ({}))) as { error?: string; detail?: string; errors?: string[] };
      if (!r.ok) { onError(body.detail ?? body.errors?.[0] ?? body.error ?? 'The house could not be saved'); return; }
      onSaved(h === null ? `Added ${name.trim()}` : 'Profile saved');
    } catch {
      onError('The house could not be saved — check the connection');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hb-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="hb-house-form">
      <div className="hb-mbox" role="dialog" aria-modal="true" aria-labelledby="hb-house-form-title">
        <h2 id="hb-house-form-title">{h === null ? 'Add production house' : 'Edit profile'}</h2>
        <div className="hb-grid hb-g2" style={{ marginTop: 14 }}>
          <div className="hb-fld"><label htmlFor="hb-f-name">Name</label><input id="hb-f-name" className="hb-in" value={name} onChange={(e) => setName(e.target.value)} data-testid="hb-f-name" /></div>
          <div className="hb-fld"><label htmlFor="hb-f-city">City</label><input id="hb-f-city" className="hb-in" value={city} onChange={(e) => setCity(e.target.value)} data-testid="hb-f-city" /></div>
          <div className="hb-fld"><label htmlFor="hb-f-est">Founded</label><input id="hb-f-est" className="hb-in hb-n" inputMode="numeric" value={est} onChange={(e) => setEst(e.target.value)} data-testid="hb-f-est" /></div>
          <div className="hb-fld"><label htmlFor="hb-f-tier">Tier</label>
            <select id="hb-f-tier" className="hb-in" value={tier} onChange={(e) => setTier(e.target.value)} data-testid="hb-f-tier">
              <option value="">—</option>{HOUSE_TIERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></div>
        </div>
        <div className="hb-fld"><label>Categories</label><div>
          {HOUSE_CATEGORIES.map((c) => (
            <button key={c} type="button" className={`hb-chip hb-chipb${formats.includes(c) ? ' hb-on' : ''}`} aria-pressed={formats.includes(c)}
              onClick={() => setFormats((f) => (f.includes(c) ? f.filter((x) => x !== c) : [...f, c]))} data-testid="hb-f-category" data-category={c}>{c}</button>
          ))}
        </div></div>
        <div className="hb-fld"><label htmlFor="hb-f-tags">Tags (comma separated)</label><input id="hb-f-tags" className="hb-in" placeholder="Period drama, Repeat client" value={tags} onChange={(e) => setTags(e.target.value)} data-testid="hb-f-tags" /></div>
        <div className="hb-fld"><label htmlFor="hb-f-about">About</label><textarea id="hb-f-about" className="hb-in" rows={3} value={about} onChange={(e) => setAbout(e.target.value)} data-testid="hb-f-about" /></div>
        <div className="hb-grid hb-g2">
          <div className="hb-fld"><label htmlFor="hb-f-person">Contact person</label><input id="hb-f-person" className="hb-in" value={person} onChange={(e) => setPerson(e.target.value)} data-testid="hb-f-person" /></div>
          <div className="hb-fld"><label htmlFor="hb-f-email">Email</label><input id="hb-f-email" className="hb-in" type="email" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="hb-f-email" /></div>
          <div className="hb-fld"><label htmlFor="hb-f-phone">Phone</label><input id="hb-f-phone" className="hb-in" value={phone} onChange={(e) => setPhone(e.target.value)} data-testid="hb-f-phone" /></div>
          <div className="hb-fld"><label htmlFor="hb-f-pay">Pays in (days)</label><input id="hb-f-pay" className="hb-in hb-n" inputMode="numeric" value={payDays} onChange={(e) => setPayDays(e.target.value)} data-testid="hb-f-pay" /></div>
          <div className="hb-fld"><label htmlFor="hb-f-web">Website</label><input id="hb-f-web" className="hb-in" value={web} placeholder="studio.example" onChange={(e) => setWeb(e.target.value)} data-testid="hb-f-web" /></div>
          <div className="hb-fld"><label htmlFor="hb-f-rating">Reliability (your rating)</label>
            <select id="hb-f-rating" className="hb-in" value={rating} onChange={(e) => setRating(e.target.value)} data-testid="hb-f-rating">
              <option value="">Unrated</option>{[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((r) => <option key={r} value={String(r)}>★ {r.toFixed(1)}</option>)}
            </select></div>
        </div>
        <div className="hb-row" style={{ marginTop: 6 }}>
          <button type="button" className="hb-btn hb-p" onClick={() => { void save(); }} disabled={busy} data-testid="hb-f-save">Save</button>
          <button type="button" className="hb-btn" onClick={onClose} data-testid="hb-f-cancel">Cancel</button>
        </div>
      </div>
    </div>
  );
}
