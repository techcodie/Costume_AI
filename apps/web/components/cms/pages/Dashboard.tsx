'use client';

/**
 * SIR'S DASHBOARD (VIEWS.dash). His file opens with a note: "Every number on
 * this page is computed from the generated sample dataset … When the backend
 * is connected, the same tiles read live data." This is that page, connected:
 * every tile, chart and list is read now from the database, and the feed is
 * what people really did, refreshed every few seconds rather than invented.
 *
 * Where a tile's figure belongs to a page another part of the panel builds
 * (shop, leads), it reads the sidebar's own count, the same number the
 * sidebar shows.
 */
import { useEffect } from 'react';
import Link from 'next/link';

import { useRead } from '../api';
import { Av, Chip, Empty, Note } from '../bits';
import { Donut, HBars, Kpi, LineChart } from '../charts';
import { ago, colAt, cx, fmt, gb, mbOf } from '../format';
import { Icon } from '../icons';

interface Dash {
  users: number; signupsWeekly: number[]; activeWeekly: number[]; activeThisWeek: number;
  houses: number; housesVerified: number; housesWeekly: number[];
  freelancers: number; freelancersLive: number; freelancersWeekly: number[];
  characters: number; projects: number; charsRecent: number[];
  listings: number; listingsLive: number; listingsWeekly: number[];
  images: number; bytes: number; notes: number; notePeople: number;
  aiRequests30: number; aiCostUsd30: number; aiDaily: number[];
  openGigs: number; applications: number;
  roles: { l: string; v: number }[]; features: { l: string; v: number }[]; imagesByModule: { l: string; v: number }[];
  attention: { signups: number; kyc: number; reports: number; failedMessages: number; overStorage: number };
  health: { key: string; state: 'ok' | 'failing' | 'not_set_up'; uptime: number | null; at: string }[];
  feed: { id: string; user: string; act: string; mod: string; role: string; at: string }[];
  counts: Record<string, number>;
}

const CHECK_WORDS: Record<string, string> = {
  database: 'Database', redis: 'Background jobs store', storage: 'Image storage', smtp: 'Email (SMTP)', anthropic: 'Claude API',
  openai: 'OpenAI API', llm_compat: 'OpenAI-compatible AI API', razorpay: 'Razorpay payments', mail_outbox: 'Mail queue', jobs: 'Background jobs', backups: 'Backups',
};
const STATE_WORDS: Record<string, string> = { ok: 'Healthy', failing: 'Error', not_set_up: 'Not set up' };

export function DashboardPage(): React.ReactElement {
  const [load, reload] = useRead<Dash>('/api/admin/cms/dashboard');
  // His lead funnel is the Leads page's own stages (commerce group, 0168).
  const [leads] = useRead<{ leads: { stage: string }[] }>('/api/admin/cms/leads');
  // His feed is live: the page reads again every ten seconds while it is open.
  useEffect(() => { const t = window.setInterval(reload, 10_000); return () => window.clearInterval(t); }, [reload]);
  if (load.state === 'loading') return <Empty>Reading…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  const d = load.value;
  const now = Date.now();
  const weeks = Array.from({ length: 12 }, (_, i) => `W${i + 1}`);
  const attention: [string, string, string][] = [
    [`${d.attention.signups} sign-ups waiting for approval`, '/admin/approvals', 'shield'],
    [`${d.attention.kyc} KYC documents to check`, '/admin/approvals', 'lock'],
    [`${d.attention.reports} reports from users`, '/admin/approvals', 'flag'],
    [`${d.attention.failedMessages} messages not delivered`, '/admin/messaging', 'mail'],
    [`${d.attention.overStorage} studios above 90% of their storage`, '/admin/storage', 'db'],
  ];
  return (
    <>
      <Note>Every number on this page is counted now from the platform's own records. Nothing on it is sample data.</Note>
      <div className={cx('bento')}>
        <div className={cx('c3')}><Kpi l="Registered users" v={fmt(d.users)} d={`+${d.signupsWeekly[11] ?? 0} this week`} k="#8b6cf0" ico="users" sp={d.signupsWeekly} testId="kpi-users" /></div>
        <div className={cx('c3')}><Kpi l="Production houses" v={fmt(d.houses)} d={`${d.housesVerified} verified`} k="#e0527a" ico="building" sp={d.housesWeekly} /></div>
        <div className={cx('c3')}><Kpi l="Freelancers" v={fmt(d.freelancers)} d={`${d.freelancersLive} live profiles`} k="#1f9a7b" ico="briefcase" sp={d.freelancersWeekly} /></div>
        <div className={cx('c3')}><Kpi l="Characters created" v={fmt(d.characters)} d={`across ${d.projects} projects`} k="#d98a1d" ico="film" sp={d.charsRecent.length > 1 ? d.charsRecent : undefined} /></div>
        <div className={cx('c3')}><Kpi l="Marketplace products" v={fmt(d.counts['market'] ?? d.listings)} d={`${d.listingsLive} live now`} k="#3b7bdc" ico="box" sp={d.listingsWeekly} /></div>
        <div className={cx('c3')}><Kpi l="Shop products" v={fmt(d.counts['shop'] ?? 0)} d="in the shop catalogue" k="#b24fc4" ico="cart" /></div>
        <div className={cx('c3')}><Kpi l="Open leads" v={fmt(d.counts['leads'] ?? 0)} d="in the pipeline" k="#d2603a" ico="target" /></div>
        <div className={cx('c3')}><Kpi l="Images stored" v={fmt(d.images)} d={`${gb(mbOf(d.bytes))} on disk`} k="#2c9bb5" ico="image" /></div>
        <div className={cx('c3')}><Kpi l="Notes saved" v={fmt(d.notes)} d={`${d.notePeople} people use Notepad`} k="#8b6cf0" ico="note" /></div>
        <div className={cx('c3')}><Kpi l="AI requests (30 days)" v={fmt(d.aiRequests30)} d={`cost $${d.aiCostUsd30.toFixed(2)}`} k="#e0527a" ico="cpu" sp={d.aiDaily} /></div>
        <div className={cx('c3')}><Kpi l="Open gigs" v={fmt(d.openGigs)} d={`${fmt(d.applications)} applications`} k="#1f9a7b" ico="briefcase" /></div>
        <div className={cx('c3')}><Kpi l="Active this week" v={fmt(d.activeThisWeek)} d={`${d.users > 0 ? Math.round((d.activeThisWeek / d.users) * 100) : 0}% of users`} k="#d98a1d" ico="users" sp={d.activeWeekly} /></div>

        <div className={cx('card c8')} data-card><h3>Sign-ups and active users<small>last 12 weeks</small></h3>
          <LineChart series={[{ n: 'New sign-ups', c: '#8b6cf0', d: d.signupsWeekly }, { n: 'Active users', c: '#1f9a7b', d: d.activeWeekly }]} labels={weeks} /></div>
        <div className={cx('card c4')} data-card><h3>Users by role</h3>
          {d.roles.length === 0 ? <Empty>No accounts yet.</Empty> : <Donut items={d.roles.map((r, i) => ({ ...r, c: colAt(i) }))} u="users" s={128} />}</div>
        <div className={cx('card c6')} data-card><h3>Most used features<small>unique users</small></h3>
          {d.features.length === 0 ? <Empty>No pages opened yet.</Empty> : <HBars items={d.features} />}</div>
        <div className={cx('card c6')} data-card><h3>Images by module<small>{fmt(d.images)} images · {gb(mbOf(d.bytes))}</small></h3>
          {d.imagesByModule.length === 0 ? <Empty>No images yet.</Empty> : <Donut items={d.imagesByModule} u="images" s={128} />}</div>
        <div className={cx('card c4')} data-card><h3>Lead funnel</h3>
          {leads.state === 'ok'
            ? <HBars items={(['New', 'Contacted', 'Proposal', 'Negotiation', 'Won', 'Lost'] as const).map((st, i) => ({ l: st, v: leads.value.leads.filter((x) => x.stage === st).length, c: ['#3b7bdc', '#8b6cf0', '#d98a1d', '#d2603a', '#1f9a7b', '#c33'][i] }))} />
            : <Empty>{leads.state === 'refused' ? leads.error : 'Reading…'}</Empty>}</div>
        <div className={cx('card c4')} data-card><h3>Needs attention</h3>
          <div className={cx('lst')}>
            {attention.map(([t, href, i]) => (
              <Link key={t} className={cx('li')} style={{ border: 0, textAlign: 'left', width: '100%', textDecoration: 'none', color: 'inherit' }} href={href}>
                <span style={{ color: '#8b6cf0' }}><Icon n={i} s={16} /></span><b style={{ fontWeight: 600 }}>{t}</b><span className={cx('sp')} /><Icon n="arrow" s={13} />
              </Link>
            ))}
          </div></div>
        <div className={cx('card c4')} data-card><h3>System health</h3>
          {d.health.length === 0 ? <Empty>No checks have run yet.</Empty> : (
            <div className={cx('lst')}>
              {d.health.map((h) => (
                <div key={h.key} className={cx('li')}>
                  <span className={cx('live')} style={h.state === 'ok' ? undefined : { background: h.state === 'failing' ? '#c33' : '#bbb', animation: 'none' }} />
                  <b>{CHECK_WORDS[h.key] ?? h.key}</b><span className={cx('sp')} />
                  <span className={cx('mono sub')}>{h.uptime === null ? '-' : `${h.uptime}%`}</span><Chip t={STATE_WORDS[h.state] ?? h.state} />
                </div>
              ))}
            </div>
          )}</div>
        <div className={cx('card c12')} data-card><h3>Latest activity<small><span className={cx('live')} /> live</small></h3>
          {d.feed.length === 0 ? <Empty>Nothing recorded yet.</Empty> : (
            <div className={cx('lst')} style={{ gridTemplateColumns: '1fr 1fr', gap: '8px 14px' }} data-testid="cms-feed">
              {d.feed.map((l) => (
                <div key={l.id} className={cx('li')}><Av n={l.user} sz={30} />
                  <div style={{ minWidth: 0 }}><b>{l.user}</b> <span className={cx('mut')} style={{ fontWeight: 500 }}>{l.act}</span><small>{l.mod} · {l.role}</small></div>
                  <span className={cx('sp')} /><span className={cx('sub')}>{ago(l.at, now)}</span></div>
              ))}
            </div>
          )}</div>
      </div>
    </>
  );
}
