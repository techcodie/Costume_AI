'use client';

/**
 * SIR'S USAGE ANALYTICS (VIEWS.analytics) and LOGIN GEOGRAPHY (VIEWS.geo).
 *
 * Analytics reads what people did (pages opened, sign-ins, studio actions):
 * daily, weekly and monthly active people, the share of each role that opened
 * each feature, activity by hour (India time), devices, sign-up cohorts, and
 * sign-ins per person by role. Counting began when the page record did; his
 * cohort table says so through its numbers, not through a guess.
 *
 * Login geography reads every sign-in, failed or not. The PLACE is the one on
 * the person's own profile at that moment — the server has no address-to-place
 * database — and a sign-in with no place given is counted as "Not given".
 */
import { useMemo, useState } from 'react';

import { useRead } from '../api';
import { Btn, Chip, Empty, Nm } from '../bits';
import { CmsTable, type Col } from '../CmsTable';
import { Donut, HBars, Kpi, LineChart } from '../charts';
import { colAt, cx, fmt, pct, pctText, tS } from '../format';
import { Icon } from '../icons';

/**
 * His "Who uses what" cell: his violet over white, deeper with the share of the role that used the feature.
 *
 * He wrote white figures on the cells past half, but white on his violet is under 4.5:1 at every depth it was used
 * (1.9:1 at 55%, 4.3:1 at the deepest), so a mid-share figure was hard to read. The figures are now his ink at every
 * depth, and the deepest violet stops at 78% of his colour rather than 85% so his ink still passes 4.5:1 there.
 * unit/cms-heat-cell.test.ts checks every share from 0 to 100%.
 */
export function heatCell(share: number): { background: string; color: string } {
  const t = Math.max(0, Math.min(1, share)) * 0.78;
  const mix = (c: number): number => Math.round(c * t + 255 * (1 - t));
  // His violet, #6a4fd0, mixed with white by `t`.
  return { background: `rgb(${mix(0x6a)}, ${mix(0x4f)}, ${mix(0xd0)})`, color: share > 0.5 ? 'var(--cms-ink)' : '#4a463b' };
}

interface Analytics {
  users: number; dau: number; wau: number; mau: number;
  roles: { role: string; n: number }[]; heat: { f: string; role: string; n: number }[];
  byHour: number[]; devices: { l: string; v: number }[];
  cohorts: { month: string; joined: number; active: number }[];
  logins: { l: string; logins: number; people: number }[];
  features: string[];
}

export function AnalyticsPage(): React.ReactElement {
  const [load] = useRead<Analytics>('/api/admin/cms/analytics');
  if (load.state === 'loading') return <Empty>Reading…</Empty>;
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  const a = load.value;
  const roles = a.roles.map((r) => r.role);
  const people = (role: string): number => a.roles.find((r) => r.role === role)?.n ?? 0;
  const cell = (f: string, role: string): number => a.heat.find((h) => h.f === f && h.role === role)?.n ?? 0;
  const rows = a.features.map((f) => ({ f, all: a.heat.filter((h) => h.f === f).reduce((s, h) => s + h.n, 0) })).sort((x, y) => y.all - x.all);
  return (
    <div className={cx('bento')}>
      <div className={cx('c3')}><Kpi l="Daily active" v={fmt(a.dau)} d={`${pct(a.dau, a.users)}% of users`} k="#8b6cf0" ico="users" /></div>
      <div className={cx('c3')}><Kpi l="Weekly active" v={fmt(a.wau)} d={`${pct(a.wau, a.users)}% of users`} k="#1f9a7b" ico="users" /></div>
      <div className={cx('c3')}><Kpi l="Monthly active" v={fmt(a.mau)} d={`${pct(a.mau, a.users)}% of users`} k="#d98a1d" ico="users" /></div>
      <div className={cx('c3')}><Kpi l="Stickiness (DAU/MAU)" v={pctText(a.dau, a.mau)} d="how often people return" k="#e0527a" ico="chart" /></div>
      <div className={cx('card c12')} data-card><h3>Who uses what<small>share of each role using a feature</small></h3>
        <div className={cx('tw')} style={{ maxHeight: 520 }} role="region" aria-label="Who uses what" tabIndex={0}>
          <table className={cx('hm')}>
            <thead><tr><th style={{ textAlign: 'left' }}>Feature</th>{roles.map((r) => <th key={r}>{r.replace('Production house', 'Prod. house').replace('Costume designer', 'Designer')}</th>)}<th>All</th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.f}><td style={{ textAlign: 'left', fontWeight: 600, whiteSpace: 'nowrap' }}>{x.f}</td>
                  {roles.map((r) => {
                    const n = cell(x.f, r), total = people(r), p = total > 0 ? n / total : 0;
                    return <td key={r} className={cx('c')} style={heatCell(p)} title={`${n} of ${total} users`}>{Math.round(p * 100)}%</td>;
                  })}
                  <td className={cx('c')} style={{ background: '#f1eee4' }}>{x.all}</td></tr>
              ))}
            </tbody>
          </table>
        </div></div>
      <div className={cx('card c6')} data-card><h3>Activity by hour<small>India time, from the activity log</small></h3>
        <LineChart series={[{ n: 'Events', c: '#8b6cf0', d: a.byHour }]} labels={a.byHour.map((_, i) => `${i}h`)} h={200} /></div>
      <div className={cx('card c6')} data-card><h3>Devices</h3>
        {a.devices.length === 0 ? <Empty>No devices recorded yet.</Empty> : <Donut items={a.devices} u="events" pctLegend />}</div>
      <div className={cx('card c6')} data-card><h3>Sign-up cohorts<small>still active in the last 30 days</small></h3>
        <div className={cx('tw')}><table><thead><tr><th>Month</th><th>Joined</th><th>Active now</th></tr></thead>
          <tbody>{a.cohorts.map((c) => {
            const p = pct(c.active, c.joined);
            return <tr key={c.month}><td>{c.month}</td><td>{c.joined}</td><td><div className={cx('row')}><div className={cx('bar')} style={{ flex: 1 }}><i style={{ width: `${p}%` }} /></div><span className={cx('mono sub')}>{p}%</span></div></td></tr>;
          })}</tbody></table></div></div>
      <div className={cx('card c6')} data-card><h3>Average logins per user<small>by role</small></h3>
        <HBars items={a.logins.map((x) => ({ l: x.l, v: x.people > 0 ? Math.round(x.logins / x.people) : 0 }))} /></div>
    </div>
  );
}

interface Login { id: string; ts: string; uid: string | null; name: string; role: string; country: string; state: string; city: string; dev: string; ip: string | null; ok: boolean }

export function GeoPage(): React.ReactElement {
  const [days, setDays] = useState(30);
  const [country, setCountry] = useState<string | null>(null);
  const [state, setState] = useState<string | null>(null);
  const [load] = useRead<{ logins: Login[] }>(`/api/admin/cms/logins?days=${days}`);
  const all = useMemo(() => (load.state === 'ok' ? load.value.logins : []), [load]);
  const ev = useMemo(() => all.filter((e) => (country === null || e.country === country) && (state === null || e.state === state)), [all, country, state]);
  const lvl = country === null ? 'country' : country === 'India' && state === null ? 'state' : 'city';
  const key = (e: Login): string => (lvl === 'country' ? e.country : lvl === 'state' ? e.state : e.city);
  const groups = new Map<string, { n: number; users: Set<string>; failed: number }>();
  for (const e of ev) {
    const g = groups.get(key(e)) ?? { n: 0, users: new Set<string>(), failed: 0 };
    g.n += 1; if (e.uid !== null) g.users.add(e.uid); if (!e.ok) g.failed += 1;
    groups.set(key(e), g);
  }
  const rows = [...groups.entries()].sort((x, y) => y[1].n - x[1].n);
  const mx = rows[0]?.[1].n ?? 1, tot = ev.length || 1;
  const span = Math.min(days, 30);
  const perDay = Array.from({ length: span }, () => 0);
  const today = Date.now();
  for (const e of ev) { const dd = Math.floor((today - Date.parse(e.ts)) / 86_400_000); if (dd < span) perDay[span - 1 - dd] = (perDay[span - 1 - dd] ?? 0) + 1; }
  const title = lvl === 'country' ? 'Logins by country' : lvl === 'state' ? 'Indian states' : `Cities in ${state ?? country ?? ''}`;
  const india = all.filter((e) => e.country === 'India');
  const failed = ev.filter((e) => !e.ok).length;
  const cols: Col<Login>[] = [
    { k: 'ts', l: 'Time', f: (r) => tS(r.ts), v: (r) => Date.parse(r.ts) }, { k: 'name', l: 'User', f: (r) => <Nm n={r.name} s={r.role} /> },
    { k: 'country', l: 'Country' }, { k: 'state', l: 'State or region' }, { k: 'city', l: 'City' }, { k: 'dev', l: 'Device' },
    { k: 'ip', l: 'IP', f: (r) => r.ip ?? '-' }, { k: 'ok', l: 'Result', f: (r) => (r.ok ? <Chip t="Signed in" tone="g" /> : <Chip t="Failed" tone="r" />), v: (r) => (r.ok ? 'Signed in' : 'Failed') },
  ];
  if (load.state === 'refused') return <div className={cx('card')} data-card><Empty>{load.error}</Empty></div>;
  return (
    <>
      <div className={cx('row')} style={{ marginBottom: 12, gap: 6 }}>
        <Btn c={country === null ? 'vi sm' : 'g sm'} onClick={() => { setCountry(null); setState(null); }}><Icon n="globe" s={13} /> World</Btn>
        {country !== null ? <><span className={cx('sub')}>/</span><Btn c={state === null ? 'vi sm' : 'g sm'} onClick={() => setState(null)}>{country}</Btn></> : null}
        {state !== null ? <><span className={cx('sub')}>/</span><Btn c="vi sm">{state}</Btn></> : null}
        <span className={cx('sp')} />
        <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: 'auto' }}>
          <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
        </select>
      </div>
      <p className={cx('note')}>A sign-in&apos;s place is the one on the person&apos;s profile when they signed in. The server does not look addresses up.</p>
      <div className={cx('bento')}>
        <div className={cx('c3')}><Kpi l="Logins" v={fmt(ev.length)} d="in this view" k="#8b6cf0" ico="key" sp={perDay.slice(-12)} /></div>
        <div className={cx('c3')}><Kpi l="Countries" v={fmt(new Set(all.map((e) => e.country).filter((c) => c !== 'Not given')).size)} d="logging in (all)" k="#1f9a7b" ico="globe" /></div>
        <div className={cx('c3')}><Kpi l="From India" v={pctText(india.length, all.length)} d={`${new Set(india.map((e) => e.state).filter((s) => s !== 'Not given')).size} states`} k="#d98a1d" ico="pin" /></div>
        <div className={cx('c3')}><Kpi l="Failed logins" v={pctText(failed, ev.length)} d={`${failed} attempts`} k="#c33" ico="alert" /></div>
        <div className={cx('card c7')} data-card><h3>{title}<small>{lvl === 'city' ? '' : 'click a row to drill down'}</small></h3>
          <div style={{ maxHeight: 430, overflow: 'auto' }}>
            {rows.length === 0 ? <Empty>No logins in this view.</Empty> : rows.map(([k, v], i) => (
              <button key={k} type="button" className={cx('gr')} disabled={lvl === 'city' || k === 'Not given'}
                onClick={() => { if (lvl === 'country') { setCountry(k); setState(null); } else if (lvl === 'state') setState(k); }}>
                <b>{k}</b><div className={cx('bar')}><i style={{ width: `${(v.n / mx) * 100}%`, background: colAt(i) }} /></div>
                <span className={cx('mono')}>{fmt(v.n)}</span><span className={cx('mono sub')}>{Math.round((v.n / tot) * 100)}%</span>
                <span className={cx('mono sub')} style={{ width: 80 }}>{v.users.size} users</span>
              </button>
            ))}
          </div></div>
        <div className={cx('card c5')} data-card><h3>Share<small>{title}</small></h3>
          {rows.length === 0 ? <Empty>No logins in this view.</Empty> : <Donut items={rows.slice(0, 8).map(([l, v], i) => ({ l, v: v.n, c: colAt(i) }))} u="logins" s={120} />}</div>
        <div className={cx('card c12')} data-card><h3>Logins per day<small>last {span} days{country !== null ? ` · ${state ?? country}` : ''}</small></h3>
          <LineChart series={[{ n: 'Logins', c: '#8b6cf0', d: perDay }]} labels={perDay.map((_, i) => i + 1)} h={190} /></div>
        <div className={cx('card c12')} data-card><h3>Login log<small>filter by country, state or city</small></h3>
          <CmsTable<Login> id="gl" name="logins" rows={ev} cols={cols} size={10} search={['name', 'uid', 'ip', 'city']}
            filters={[{ k: 'country', l: 'Country' }, { k: 'state', l: 'State or region' }, { k: 'city', l: 'City' }, { k: 'dev', l: 'Device' }, { k: 'role', l: 'Role' }]} /></div>
      </div>
    </>
  );
}
