'use client';

/**
 * A PRODUCTION HOUSE'S PROFILE — the teacher's design, from "Production Houses,
 * Budget & Size Universe" (2 December 2026): back to the directory, his header
 * and six KPIs, and his five tabs — About, Projects, People, Costume stats,
 * Payments. Each tab is its own address (`?tab=`), as the app's tabs are.
 *
 * Every figure is the API's, read the way the directory reads it
 * (lib/hb.ts `houseStats`), so a card and the profile it opens agree.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { PROJECT_STATUS_LABEL } from '../../lib/project-status';
import {
  PAL, PROFILE_TABS, houseColour, houseStats, initials, inr, pc, short, tierLabel,
  type DirectoryHouse, type HouseStats, type ProductionFigures, type ProfileTab,
} from '../../lib/hb';
import { HbTop } from './HbTop';
import { hrefFor } from '../../lib/entities';
import { HousePeople } from '../HouseProfileKept';
import { BarRow, HouseForm } from './HouseDirectory';


interface Payment {
  id: string; date: string; projectId: string; project: string; description: string | null; amountMinor: number; currency: string;
  status: { kind: 'paid' | 'due' | 'recorded'; on: string | null };
}

type Load = { state: 'loading' } | { state: 'failed' } | { state: 'missing' } | { state: 'ready'; house: DirectoryHouse; figures: Map<string, ProductionFigures>; stats: HouseStats };

const fmtDate = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** The workshops a house's productions sent work to, read on the server (lib/house-profile.ts); null when unread. */
export type HouseWorkshops = { id: string; name: string; requests: number; productions: { id: string; title: string }[] }[] | null;

export function HouseProfile({ houseId, tab, workshops }: { houseId: string; tab: ProfileTab; workshops: HouseWorkshops }): React.ReactElement {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [payments, setPayments] = useState<Payment[] | 'loading' | 'failed'>('loading');
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const say = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((cur) => (cur === t ? null : cur)), 2200);
  }, []);

  const read = useCallback(async (): Promise<void> => {
    try {
      const [d, w] = await Promise.all([fetch('/api/production-houses/directory', { cache: 'no-store' }), fetch('/api/budget/workspaces', { cache: 'no-store' })]);
      if (!d.ok || !w.ok) { setLoad({ state: 'failed' }); return; }
      const dir = (await d.json()) as { houses: DirectoryHouse[] };
      const ws = (await w.json()) as { productions: ProductionFigures[] };
      const house = dir.houses.find((h) => h.id === houseId);
      if (house === undefined) { setLoad({ state: 'missing' }); return; }
      const figures = new Map(ws.productions.map((p) => [p.projectId, p]));
      setLoad({ state: 'ready', house, figures, stats: houseStats(house, figures) });
    } catch {
      setLoad({ state: 'failed' });
    }
  }, [houseId]);
  useEffect(() => { void read(); }, [read]);

  useEffect(() => {
    if (tab !== 'payments') return;
    let live = true;
    void fetch(`/api/production-houses/${houseId}/payments`, { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json()) as { payments: Payment[] }).payments : 'failed' as const))
      .catch(() => 'failed' as const)
      .then((p) => { if (live) setPayments(p); });
    return () => { live = false; };
  }, [houseId, tab]);

  if (load.state !== 'ready') {
    return (
      <div className="hb-root hb-own" data-testid="hb-house-profile" data-state={load.state}>
        <HbTop mod="houses" />
        <div className="hb-wrap">
          <Link href="/houses" className="hb-btn hb-g hb-a">← Directory</Link>
          <div className="hb-card" style={{ marginTop: 14 }} data-testid={load.state === 'missing' ? 'house-not-found' : undefined}><div className="hb-empty">
            {load.state === 'loading' ? 'Reading the production house…'
              : load.state === 'missing' ? 'No production house in the directory has that address. It may have been retired — Manage the directory restores it.'
                : 'The production house could not be read just now.'}
          </div></div>
        </div>
      </div>
    );
  }

  const { house: h, stats: s, figures } = load;
  const cur = s.mixed || s.unreadable > 0 ? null : s.currency;
  const m = (minor: number): string => (cur === null ? '—' : short(minor, cur));
  const base = hrefFor('house', h.id);

  let body: React.ReactNode;
  if (tab === 'about') {
    const facts: [string, string][] = [
      ['City', h.city ?? 'Not recorded'], ['Founded', h.foundedYear === null ? 'Not recorded' : String(h.foundedYear)],
      ['Tier', tierLabel(h.tier) ?? 'Not recorded'], ['Working together since', h.since === null ? '—' : String(h.since)],
      ['Pays in', h.payDays === null ? 'Unknown' : `~${h.payDays} days`], ['Reliability', h.rating === null ? 'Unrated' : `${h.rating.toFixed(1)} / 5`],
    ];
    body = (
      <div className="hb-grid hb-g2">
        <div className="hb-card hb-h"><h3>About</h3>
          <p style={{ margin: '10px 0 14px', lineHeight: 1.6 }}>{h.about ?? <span className="hb-empty">No description yet.</span>}</p>
          <div className="hb-grid hb-g3">{facts.map(([k, v]) => <div key={k}><div className="hb-cap">{k}</div><div style={{ marginTop: 2 }}>{v}</div></div>)}</div>
          <div style={{ marginTop: 14 }}><div className="hb-cap" style={{ marginBottom: 6 }}>Tags</div>
            {h.formats.map((f) => <span key={f} className="hb-chip hb-pri">{f}</span>)}{h.tags.map((t) => <span key={t} className="hb-chip hb-tl">{t}</span>)}
            {h.formats.length === 0 && h.tags.length === 0 ? <span className="hb-empty">None yet.</span> : null}</div>
          <div style={{ marginTop: 8 }}><button type="button" className="hb-btn" onClick={() => setEditing(true)} data-testid="hb-house-edit">Edit profile</button></div>
        </div>
        <div className="hb-card hb-h"><h3>Contact</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
            {([['Contact person', h.contact.person], ['Email', h.contact.email], ['Phone', h.contact.phone], ['Website', h.contact.website]] as const).map(([k, v]) => (
              <div key={k}><div className="hb-cap">{k}</div><div style={{ marginTop: 2 }}>{v ?? <span style={{ color: 'var(--hb-mut)' }}>Not recorded</span>}</div></div>
            ))}
          </div>
        </div>
      </div>
    );
  } else if (tab === 'projects') {
    body = h.projects.length === 0 ? <div className="hb-card"><div className="hb-empty">No projects with this house yet.</div></div> : (
      <div className="hb-card hb-sc">
        <table className="hb-tbl" data-testid="hb-house-projects-table">
          <thead><tr><th>Project</th><th>Format</th><th>Status</th><th className="hb-r">Scenes</th><th className="hb-r">Chars</th><th className="hb-r">Target</th><th className="hb-r">Planned</th><th className="hb-r">Paid</th><th /></tr></thead>
          <tbody>{h.projects.map((p) => {
            const f = figures.get(p.id);
            const c = f?.readable === true ? f.currency ?? null : null;
            const over = f?.readable === true && f.targetMinor !== null && f.targetMinor !== undefined && (f.totalMinor ?? 0) > f.targetMinor;
            return (
              <tr key={p.id} data-project={p.id}>
                <td><b>{p.title}</b></td><td>{p.contentLabel ?? '—'}</td>
                <td>{p.status === null ? '—' : <span className="hb-chip hb-och">{PROJECT_STATUS_LABEL[p.status] ?? p.status}</span>}</td>
                <td className="hb-r">{p.scenes ?? '—'}</td>
                <td className="hb-r">{p.characters}</td>
                <td className="hb-r">{f?.targetMinor !== null && f?.targetMinor !== undefined ? short(f.targetMinor, c) : '—'}</td>
                <td className="hb-r" style={{ color: over ? 'var(--hb-bad)' : 'inherit' }}>{f?.readable === true ? short(f.totalMinor ?? 0, c) : '—'}</td>
                <td className="hb-r">{f?.readable === true ? short(f.paidMinor ?? 0, c) : '—'}</td>
                <td><Link href={`/budget?project=${p.id}`} className="hb-btn hb-s hb-p hb-a">Budget →</Link></td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    );
  } else if (tab === 'people') {
    body = (
      <>
      <div className="hb-grid hb-g3">
        {h.contact.person !== null ? (
          <div className="hb-card hb-h"><div className="hb-row"><div className="hb-av" style={{ background: houseColour(h.name) }} aria-hidden="true">{initials(h.contact.person)}</div>
            <div><b>{h.contact.person}</b><div className="hb-sub" style={{ margin: 0 }}>Primary contact</div></div></div>
            <div style={{ marginTop: 10 }} className="hb-mono">{h.contact.email}{h.contact.email !== null && h.contact.phone !== null ? <br /> : null}{h.contact.phone}</div></div>
        ) : <div className="hb-card"><div className="hb-empty">No people recorded. Add a contact via Edit profile.</div></div>}
        </div>
        {/* Beyond his primary contact: the people the house's productions keep — directors, producers, the
            costume team, and the workshops they send work to — as the profile showed them before his design. */}
        <div className="hb-card" style={{ marginTop: 14 }}>
          <HousePeople productions={h.projects.map((p) => ({ id: p.id, title: p.title, director: p.director }))} workshops={workshops} />
        </div>
      </>
    );
  } else if (tab === 'stats') {
    const kinds = [...s.byGarmentKind.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const max = Math.max(1, ...kinds.map((k) => k[1]));
    const headline: [string, string][] = [
      ['Costumes', String(s.costumes)], ['Characters', String(s.chars)], ['Scenes', String(s.scenes)],
      ['Avg per costume', s.costumes > 0 ? m(s.cost / s.costumes) : '—'], ['Cost per scene', s.scenes > 0 ? m(s.cost / s.scenes) : '—'],
      ['Team share', s.plan > 0 && cur !== null ? `${pc(s.team, s.plan)}%` : '—'],
    ];
    body = s.costumes === 0 ? <div className="hb-card"><div className="hb-empty">Costume stats appear once a project has a script.</div></div> : (
      <div className="hb-grid hb-g2">
        <div className="hb-card hb-h"><h3>Costume spend by garment type</h3>
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
            {kinds.length === 0 || cur === null ? <div className="hb-empty">No costume is priced from a rate-card garment yet.</div>
              : kinds.map(([k, v], i) => <BarRow key={k} label={k} value={v} max={max} colour={PAL[i % 9]} right={short(v, cur)} />)}
          </div></div>
        <div className="hb-card hb-h"><h3>Headline numbers</h3>
          <div className="hb-grid hb-g2" style={{ marginTop: 12 }}>
            {headline.map(([k, v]) => <div key={k} className="hb-kpi" style={{ background: '#fff' }}><div className="hb-l">{k}</div><div className="hb-v">{v}</div></div>)}
          </div></div>
      </div>
    );
  } else {
    body = payments === 'loading' ? <div className="hb-card"><div className="hb-empty">Reading the invoices…</div></div>
      : payments === 'failed' ? <div className="hb-card"><div className="hb-empty">The invoices could not be read just now.</div></div>
        : payments.length === 0 ? <div className="hb-card"><div className="hb-empty">No invoices recorded.</div></div> : (
          <div className="hb-card hb-sc">
            <table className="hb-tbl" data-testid="hb-house-payments">
              <thead><tr><th>Date</th><th>Project</th><th>Description</th><th className="hb-r">Amount</th><th>Status</th></tr></thead>
              <tbody>{payments.map((p) => (
                <tr key={p.id}>
                  <td className="hb-mono">{fmtDate(p.date)}</td><td>{p.project}</td><td>{p.description ?? '—'}</td>
                  <td className="hb-r">{inr(p.amountMinor, p.currency)}</td>
                  <td><span className={`hb-chip ${p.status.kind === 'paid' ? 'hb-ok' : p.status.kind === 'due' ? 'hb-och' : ''}`}>
                    {p.status.kind === 'paid' ? 'Paid' : p.status.kind === 'due' ? `Due ${fmtDate(p.status.on ?? p.date)}` : 'Recorded'}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        );
  }

  return (
    <div className="hb-root hb-own" data-testid="hb-house-profile" data-state="ready" data-house={h.id}>
      <HbTop mod="houses" />
      <div className="hb-wrap">
        <Link href="/houses" className="hb-btn hb-g hb-a">← Directory</Link>
        <div className="hb-hdr" style={{ marginTop: 10 }}>
          <div className="hb-av" style={{ width: 64, height: 64, fontSize: 24, background: houseColour(h.name) }} aria-hidden="true">{initials(h.name)}</div>
          <div><h1 className="hb-ttl">{h.name}</h1>
            <div className="hb-sub">{h.city !== null ? `${h.city}${h.foundedYear !== null ? ` · est. ${h.foundedYear}` : ''}` : 'City and founding year not recorded'} · {h.status === 'active' ? 'Active' : 'Prospect'}</div></div>
          <span className="hb-sp" />
          {s.n > 0 ? <Link href={`/budget?project=${h.projects[0]?.id ?? ''}`} className="hb-btn hb-p hb-a" data-testid="hb-profile-budget">Open budget →</Link> : null}
        </div>
        <div className="hb-kpis">
          <div className="hb-kpi"><div className="hb-l">Projects</div><div className="hb-v">{s.n}</div></div>
          <div className="hb-kpi"><div className="hb-l">Target budget</div><div className="hb-v">{s.n > 0 && s.target > 0 ? m(s.target) : '—'}</div></div>
          <div className="hb-kpi"><div className="hb-l">Planned</div><div className="hb-v">{s.n > 0 ? m(s.plan) : '—'}</div><div className="hb-n">{s.n > 0 && s.target > 0 && cur !== null ? `${pc(s.plan, s.target)}% of target` : ''}</div></div>
          <div className="hb-kpi"><div className="hb-l">Paid</div><div className="hb-v">{s.n > 0 ? m(s.paid) : '—'}</div></div>
          <div className="hb-kpi"><div className="hb-l">Pays in</div><div className="hb-v">{h.payDays !== null ? `${h.payDays} d` : '—'}</div></div>
          <div className="hb-kpi"><div className="hb-l">Reliability</div><div className="hb-v">{h.rating !== null ? `★ ${h.rating.toFixed(1)}` : '—'}</div></div>
        </div>
        <div className="hb-tabs" role="tablist" aria-label={`${h.name}: parts`}>
          {PROFILE_TABS.map(([k, label]) => (
            <Link key={k} href={k === 'about' ? base : `${base}?tab=${k}`} className={`hb-tab hb-a${tab === k ? ' hb-on' : ''}`} role="tab" aria-selected={tab === k}
              data-testid={`hb-profile-tab-${k}`} scroll={false}>{label}{k === 'projects' ? <small>{s.n}</small> : null}</Link>
          ))}
        </div>
        {body}
      </div>
      {editing ? <HouseForm modal={{ type: 'edit', house: h }} onClose={() => setEditing(false)} onSaved={(t) => { setEditing(false); say(t); void read(); }} onError={say} /> : null}
      <div id="toast" className={toast === null ? '' : 'hb-on'} role="status" aria-live="polite" data-testid="hb-toast">{toast}</div>
    </div>
  );
}
