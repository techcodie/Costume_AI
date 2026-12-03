'use client';

/**
 * THE PLATFORM CONSOLE'S OWN PAGES — Update 5, Prompt 16b (D58): Overview,
 * People, Care, Announcements, Features, Health, Backups and Audit. Every
 * figure is a count the server read on the request; every action carries a
 * reason, kept in the audit log. Anyone but a platform administrator reads
 * the server's sentence and nothing else. There is no "sign in as".
 */
import { useCallback, useEffect, useState } from 'react';

import { dayWords, sizeLine } from '../../lib/plans';
import { AdminReason, withReason } from './AdminReason';
import { consultMenuItem } from '../../lib/consult';

type Load<T> = { state: 'loading' } | { state: 'refused'; error: string } | { state: 'ok'; value: T };

async function getJson<T>(path: string): Promise<Load<T>> {
  const r = await fetch(path, { cache: 'no-store' }).catch(() => null);
  const body = await r?.json().catch(() => null) as (T & { error?: string }) | null;
  if (r === null || r === undefined || !r.ok || body === null) return { state: 'refused', error: body?.error ?? 'This could not be read. Refresh to try again.' };
  return { state: 'ok', value: body };
}

async function send(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<string | null> {
  const r = await fetch(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(() => null);
  if (r !== null && r.ok) return null;
  const answer = r === null ? null : await r.json().catch(() => null) as { error?: string } | null;
  return answer?.error ?? 'Nothing was changed.';
}

function Unread({ load }: { load: Load<unknown> }): React.ReactElement | null {
  if (load.state === 'loading') return <p className="know__hint" aria-busy="true">Reading…</p>;
  if (load.state === 'refused') return <p className="prj__note" role="alert" data-testid="admin-refused">{load.error}</p>;
  return null;
}

const when = (iso: string | null | undefined): string => (iso == null ? '—' : new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }));
const STATE_WORDS: Record<string, string> = { trialing: 'Trial', active: 'Active', past_due: 'Payment failed', cancelled: 'Cancelled', read_only: 'Read-only', closing: 'Closing' };

/* ── Overview ── */
interface Overview {
  orgs: { planName: string; state: string; count: number }[];
  people: { total: number; verified: number; disabled: number; activeLast7Days: number; signUpsLast7Days: number };
  paying: { byPlan: { planName: string; count: number }[]; monthlyTotal: { currency: string; amount: number; gst: string }[]; unpriced: number };
  open: { careMessages: number; callRequests: number; moderationReports: number; healthIncidents: number; closuresScheduled: number };
}

export function AdminOverview(): React.ReactElement {
  const [load, setLoad] = useState<Load<Overview>>({ state: 'loading' });
  useEffect(() => { void getJson<Overview>('/api/admin/overview').then(setLoad); }, []);
  if (load.state !== 'ok') return <Unread load={load} />;
  const o = load.value;
  const orgTotal = o.orgs.reduce((n, x) => n + x.count, 0);
  return (
    <div data-testid="admin-overview">
      <p className="know__hint">Every figure is counted now, from the records themselves.</p>
      <div className="ops__grid">
        <div className="ops__card"><h4>Organisations</h4><div className="ops__figure" data-testid="admin-overview-orgs">{orgTotal}</div></div>
        <div className="ops__card"><h4>People</h4><div className="ops__figure" data-testid="admin-overview-people">{o.people.total}</div>
          <p className="ops__muted">{o.people.verified} verified · {o.people.activeLast7Days} active in the last 7 days · {o.people.disabled} disabled</p></div>
        <div className="ops__card"><h4>Sign-ups, last 7 days</h4><div className="ops__figure" data-testid="admin-overview-signups">{o.people.signUpsLast7Days}</div></div>
        <div className="ops__card"><h4>Paying</h4><div className="ops__figure" data-testid="admin-overview-paying">{o.paying.byPlan.reduce((n, p) => n + p.count, 0)}</div>
          <p className="ops__muted">{o.paying.monthlyTotal.length === 0 ? 'Nothing a month yet' : o.paying.monthlyTotal.map((t) => `${t.currency} ${t.amount.toLocaleString('en-IN')} a month, ${t.gst}`).join(' · ')}
            {o.paying.unpriced > 0 ? ` · ${o.paying.unpriced} on agreed prices` : ''}</p></div>
      </div>
      <h3 className="iws__title">Organisations by plan and state</h3>
      <ul className="ops__list" data-testid="admin-overview-by-plan">
        {o.orgs.map((x) => <li key={`${x.planName}-${x.state}`}><span className="ops__grow">{x.planName} · {STATE_WORDS[x.state] ?? x.state}</span><span>{x.count}</span></li>)}
      </ul>
      <h3 className="iws__title">Open</h3>
      <ul className="ops__list" data-testid="admin-overview-open">
        <li><span className="ops__grow">Care messages</span><span data-testid="admin-open-care">{o.open.careMessages}</span></li>
        <li><span className="ops__grow">Call requests</span><span>{o.open.callRequests}</span></li>
        <li><span className="ops__grow">Moderation reports</span><span>{o.open.moderationReports}</span></li>
        <li><span className="ops__grow">Health incidents</span><span>{o.open.healthIncidents}</span></li>
        <li><span className="ops__grow">Studios closing</span><span>{o.open.closuresScheduled}</span></li>
      </ul>
    </div>
  );
}

/* ── People ── */
interface PersonRow { userId: string; email: string; name: string | null; verified: boolean; disabledAt: string | null; platformAdmin: boolean; orgs: number; lastSeenAt: string | null }
interface Person {
  userId: string; email: string; name: string | null; verified: boolean; disabledAt: string | null; disabledReason: string | null; platformAdmin: boolean;
  sessions: { sessionId: string; org: string | null; lastSeenAt: string; userAgent: string | null }[]; orgs: { orgId: string; name: string; role: string }[];
}

export function AdminPeople(): React.ReactElement {
  const [q, setQ] = useState('');
  const [list, setList] = useState<Load<{ people: PersonRow[] }>>({ state: 'loading' });
  const [open, setOpen] = useState<Load<{ person: Person }> | null>(null);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const search = useCallback(async (text: string) => setList(await getJson(`/api/admin/people?q=${encodeURIComponent(text)}`)), []);
  useEffect(() => { void search(''); }, [search]);
  const show = async (userId: string): Promise<void> => setOpen(await getJson(`/api/admin/people/${encodeURIComponent(userId)}`));
  const act = async (path: string, method: 'POST' | 'DELETE', userId: string): Promise<void> => {
    const error = await send(method === 'DELETE' ? withReason(path, reason) : path, method, method === 'POST' ? { reason } : undefined);
    setProblem(error);
    if (error === null) setReason('');
    await show(userId);
    await search(q);
  };
  return (
    <div data-testid="admin-people">
      <div className="ops__form">
        <label>Search by name or email
          <input className="phx__input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void search(q); }} data-testid="admin-people-q" />
        </label>
        <button type="button" className="button button--ghost button--sm" data-testid="admin-people-search" onClick={() => { void search(q); }}>Search</button>
      </div>
      {list.state !== 'ok' ? <Unread load={list} /> : list.value.people.length === 0 ? <p className="know__hint">Nobody matches.</p> : (
        <ul className="ops__list">
          {list.value.people.map((p) => (
            <li key={p.userId} data-testid="admin-person" data-person={p.userId}>
              <span className="ops__grow">{p.name ?? p.email}<span className="ops__muted"> · {p.email} · {p.verified ? 'verified' : 'not verified'} · {p.orgs} {p.orgs === 1 ? 'studio' : 'studios'}{p.platformAdmin ? ' · platform admin' : ''}{p.disabledAt === null ? '' : ' · DISABLED'}</span></span>
              <button type="button" className="button button--ghost button--sm" data-testid="admin-person-open" onClick={() => { void show(p.userId); }}>Open</button>
            </li>
          ))}
        </ul>
      )}
      {open === null ? null : open.state !== 'ok' ? <Unread load={open} /> : (
        <section className="ops__card" aria-label={`About ${open.value.person.name ?? open.value.person.email}`} data-testid="admin-person-detail">
          <h3 className="iws__title">{open.value.person.name ?? open.value.person.email}</h3>
          <p className="ops__muted">{open.value.person.email} · {open.value.person.verified ? 'email confirmed' : 'email not confirmed'}{open.value.person.disabledAt === null ? '' : ` · disabled ${when(open.value.person.disabledAt)}: ${open.value.person.disabledReason ?? ''}`}</p>
          <h4>Studios</h4>
          <ul className="ops__list">{open.value.person.orgs.map((o) => <li key={o.orgId}><span className="ops__grow">{o.name}</span><span className="ops__muted">{o.role}</span></li>)}</ul>
          <h4>Signed in</h4>
          {open.value.person.sessions.length === 0 ? <p className="know__hint">No live session.</p> : (
            <ul className="ops__list">
              {open.value.person.sessions.map((s) => (
                <li key={s.sessionId} data-session={s.sessionId}>
                  <span className="ops__grow">{s.org ?? '—'} · last seen {when(s.lastSeenAt)}<span className="ops__muted"> · {s.userAgent ?? 'unknown browser'}</span></span>
                  <button type="button" className="button button--ghost button--sm" data-testid="admin-session-revoke"
                    onClick={() => { void act(`/api/admin/people/${encodeURIComponent(open.value.person.userId)}/sessions/${encodeURIComponent(s.sessionId)}`, 'DELETE', open.value.person.userId); }}>End this session</button>
                </li>
              ))}
            </ul>
          )}
          <AdminReason value={reason} onChange={setReason} />
          {open.value.person.disabledAt === null ? (
            <button type="button" className="button button--ghost button--sm ops__danger" data-testid="admin-person-disable"
              onClick={() => { void act(`/api/admin/people/${encodeURIComponent(open.value.person.userId)}/disable`, 'POST', open.value.person.userId); }}>Disable — they cannot sign in</button>
          ) : (
            <button type="button" className="button button--ghost button--sm" data-testid="admin-person-enable"
              onClick={() => { void act(`/api/admin/people/${encodeURIComponent(open.value.person.userId)}/enable`, 'POST', open.value.person.userId); }}>Enable</button>
          )}
          {problem === null ? null : <p className="tlib__error" role="alert" data-testid="admin-people-problem">{problem}</p>}
        </section>
      )}
    </div>
  );
}

/* ── Care (Prompt 7's messages and call requests) ── */
interface CareQueue {
  messages: { id: string; subject: string; body: string; contact: string | null; page: string | null; org: string; from: string; createdAt: string; handledAt: string | null }[];
  calls: {
    id: string; topic: string; name: string; email: string; onDate: string; atTime: string; timeZone: string; minutes: number; org: string; createdAt: string; handledAt: string | null;
    /** 0152: the team's answer, which the person reads on Customer care. */
    decision: 'confirmed' | 'declined' | null; decidedAt: string | null;
  }[];
}

export function AdminCareQueue(): React.ReactElement {
  const [load, setLoad] = useState<Load<CareQueue>>({ state: 'loading' });
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const reload = useCallback(async () => setLoad(await getJson('/api/admin/care-queue')), []);
  useEffect(() => { void reload(); }, [reload]);
  if (load.state !== 'ok') return <Unread load={load} />;
  const handled = async (kind: string, id: string): Promise<void> => {
    const error = await send(`/api/admin/care-queue/${kind}/${encodeURIComponent(id)}/handled`, 'POST', { reason });
    setProblem(error);
    await reload();
  };
  const decide = async (id: string, decision: 'confirmed' | 'declined'): Promise<void> => {
    const error = await send(`/api/admin/care-queue/call_request/${encodeURIComponent(id)}/decision`, 'POST', { decision, reason });
    setProblem(error);
    await reload();
  };
  return (
    <div data-testid="admin-care-queue">
      <p className="know__hint">What people sent to customer care, and the calls they asked for. Mark one handled once it is answered.</p>
      <AdminReason value={reason} onChange={setReason} />
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
      <h3 className="iws__title">Messages</h3>
      {load.value.messages.length === 0 ? <p className="know__hint">No care message yet.</p> : (
        <ul className="ops__list">
          {load.value.messages.map((m) => (
            <li key={m.id} data-testid="admin-care-message" data-message={m.id}>
              <span className="ops__grow"><b>{m.subject}</b> — {m.from}, {m.org}, {when(m.createdAt)}<br />{m.body}{m.contact === null ? '' : <span className="ops__muted"> · reply to {m.contact}</span>}</span>
              {m.handledAt === null
                ? <button type="button" className="button button--ghost button--sm" data-testid="admin-care-handled" onClick={() => { void handled('care_message', m.id); }}>Mark handled</button>
                : <span className="ops__state">handled {when(m.handledAt)}</span>}
            </li>
          ))}
        </ul>
      )}
      <h3 className="iws__title">Call requests</h3>
      {load.value.calls.length === 0 ? <p className="know__hint">No call requested yet.</p> : (
        <ul className="ops__list">
          {load.value.calls.map((c) => (
            <li key={c.id} data-call={c.id} data-testid="admin-call" data-decision={c.decision ?? ''}>
              <span className="ops__grow"><b>{c.topic}</b> — {c.name} ({c.email}), {c.org} · {c.onDate} at {c.atTime} {c.timeZone}, {c.minutes} minutes</span>
              {c.decision !== null
                ? <span className="ops__state">{c.decision === 'confirmed' ? 'confirmed' : 'declined'} {when(c.decidedAt)}</span>
                : (
                  <>
                    {/* The person reads the decision on Customer care; the meeting link still goes by email. */}
                    <button type="button" className="button button--ghost button--sm" data-testid="admin-call-confirm" onClick={() => { void decide(c.id, 'confirmed'); }}>Confirm</button>
                    <button type="button" className="button button--ghost button--sm" data-testid="admin-call-decline" onClick={() => { void decide(c.id, 'declined'); }}>Decline</button>
                    {c.handledAt === null
                      ? <button type="button" className="button button--ghost button--sm" onClick={() => { void handled('call_request', c.id); }}>Mark handled</button>
                      : <span className="ops__state">handled {when(c.handledAt)}</span>}
                  </>
                )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── Consult us (0152): the requests studios sent through the teacher's five services ── */
interface ConsultQueueRow {
  id: string; service: string; productionName: string | null; contentType: string | null; startOn: string | null; budget: string | null;
  message: string; details: Record<string, unknown>; contactName: string; contactEmail: string; contactPhone: string | null;
  status: 'new' | 'in_progress' | 'answered' | 'closed'; statusChangedAt: string | null; org: string; from: string; createdAt: string;
}
const CONSULT_STATUS_WORDS: Record<ConsultQueueRow['status'], string> = { new: 'New', in_progress: 'In progress', answered: 'Answered', closed: 'Closed' };

export function AdminConsultQueue(): React.ReactElement {
  const [load, setLoad] = useState<Load<{ requests: ConsultQueueRow[] }>>({ state: 'loading' });
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const reload = useCallback(async () => setLoad(await getJson('/api/admin/consult-queue')), []);
  useEffect(() => { void reload(); }, [reload]);
  if (load.state !== 'ok') return <Unread load={load} />;
  const move = async (id: string, status: ConsultQueueRow['status']): Promise<void> => {
    const error = await send(`/api/admin/consult-queue/${encodeURIComponent(id)}/status`, 'POST', { status, reason });
    setProblem(error);
    await reload();
  };
  return (
    <div data-testid="admin-consult-queue" style={{ marginTop: 28 }}>
      <h3 className="iws__title">Consult us</h3>
      <p className="know__hint">Requests sent through the five Consult us services. Reply by email, then move the request on; the studio sees where it has got to.</p>
      <AdminReason value={reason} onChange={setReason} id="admin-consult-reason" />
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
      {load.value.requests.length === 0 ? <p className="know__hint">No consult request yet.</p> : (
        <ul className="ops__list">
          {load.value.requests.map((r) => (
            <li key={r.id} data-testid="admin-consult" data-request={r.id} data-status={r.status}>
              <span className="ops__grow">
                <b>{consultMenuItem(r.service)?.label ?? r.service}</b>{r.productionName === null ? '' : ` · ${r.productionName}`} — {r.from}, {r.org}, {when(r.createdAt)}<br />
                {r.message}<br />
                <span className="ops__muted">Reply to {r.contactName} · {r.contactEmail}{r.contactPhone === null ? '' : ` · ${r.contactPhone}`}{r.budget === null ? '' : ` · budget ${r.budget}`}</span>
              </span>
              <span className="ops__state" data-testid="admin-consult-status">{CONSULT_STATUS_WORDS[r.status]}</span>
              {(Object.keys(CONSULT_STATUS_WORDS) as ConsultQueueRow['status'][]).filter((s) => s !== r.status).map((s) => (
                <button key={s} type="button" className="button button--ghost button--sm" data-testid="admin-consult-move" data-to={s}
                  onClick={() => { void move(r.id, s); }}>{CONSULT_STATUS_WORDS[s]}</button>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── Announcements ── */
export function AdminAnnouncements(): React.ReactElement {
  const [load, setLoad] = useState<Load<{ announcement: { text: string; level: string; from: string; until: string } | null; max: number }>>({ state: 'loading' });
  const [text, setText] = useState('');
  const [level, setLevel] = useState<'info' | 'warning'>('info');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const l = await getJson<{ announcement: { text: string; level: 'info' | 'warning'; from: string; until: string } | null; max: number }>('/api/admin/announcement');
    setLoad(l);
    if (l.state === 'ok' && l.value.announcement !== null) {
      setText(l.value.announcement.text); setLevel(l.value.announcement.level); setFrom(l.value.announcement.from); setUntil(l.value.announcement.until);
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  if (load.state !== 'ok') return <Unread load={load} />;
  return (
    <div data-testid="admin-announcements">
      <p className="know__hint">One banner for everyone, under the Menu bar, between two dates (India’s calendar). Each person can dismiss it; a changed announcement shows again.</p>
      <p data-testid="admin-announcement-now">{load.value.announcement === null ? 'No announcement is set.' : `Set: “${load.value.announcement.text}”, ${load.value.announcement.from} to ${load.value.announcement.until}.`}</p>
      <div className="ops__form">
        <label>Text ({text.length}/{load.value.max})
          <input className="phx__input" value={text} maxLength={load.value.max} onChange={(e) => setText(e.target.value)} data-testid="admin-announcement-text" />
        </label>
        <label>Level
          <select className="phx__input" value={level} onChange={(e) => setLevel(e.target.value === 'warning' ? 'warning' : 'info')} data-testid="admin-announcement-level">
            <option value="info">Info</option><option value="warning">Warning</option>
          </select>
        </label>
        <label>From<input type="date" className="phx__input" value={from} onChange={(e) => setFrom(e.target.value)} data-testid="admin-announcement-from" /></label>
        <label>Until<input type="date" className="phx__input" value={until} onChange={(e) => setUntil(e.target.value)} data-testid="admin-announcement-until" /></label>
      </div>
      <AdminReason value={reason} onChange={setReason} />
      <div className="ops__form">
        <button type="button" className="button button--primary button--sm" data-testid="admin-announcement-save" onClick={() => {
          void send('/api/admin/announcement', 'PUT', { text, level, from, until, reason }).then(async (e) => { setProblem(e); await reload(); });
        }}>Show it</button>
        {load.value.announcement === null ? null : (
          <button type="button" className="button button--ghost button--sm" data-testid="admin-announcement-clear" onClick={() => {
            void send(withReason('/api/admin/announcement', reason), 'DELETE').then(async (e) => { setProblem(e); if (e === null) { setText(''); setFrom(''); setUntil(''); } await reload(); });
          }}>Take it down</button>
        )}
      </div>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="admin-announcement-problem">{problem}</p>}
    </div>
  );
}

/* ── Features (16e) ── */
export function AdminFeatures(): React.ReactElement {
  const [load, setLoad] = useState<Load<{ features: { key: string; name: string; on: boolean; updatedAt: string }[] }>>({ state: 'loading' });
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const reload = useCallback(async () => setLoad(await getJson('/api/admin/features')), []);
  useEffect(() => { void reload(); }, [reload]);
  if (load.state !== 'ok') return <Unread load={load} />;
  return (
    <div data-testid="admin-features">
      <p className="know__hint">Every switch is on unless the team turns it off. The server refuses a switched-off feature with “This is turned off for now by the CostumeAI team — your work is safe.”, and screens say the same where the feature lives.</p>
      <AdminReason value={reason} onChange={setReason} />
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="admin-features-problem">{problem}</p>}
      <ul className="ops__list">
        {load.value.features.map((f) => (
          <li key={f.key} data-testid="admin-feature" data-feature={f.key} data-on={String(f.on)}>
            <span className="ops__grow">{f.name}<span className="ops__muted"> · changed {when(f.updatedAt)}</span></span>
            <span className={`ops__state ops__state--${f.on ? 'ok' : 'off'}`}>{f.on ? 'On' : 'Off'}</span>
            <button type="button" className="button button--ghost button--sm" data-testid="admin-feature-flip" onClick={() => {
              void send(`/api/admin/features/${f.key}`, 'PUT', { on: !f.on, reason }).then(async (e) => { setProblem(e); await reload(); });
            }}>{f.on ? 'Turn off' : 'Turn on'}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Health (16f) ── */
interface Health {
  latest: { check: string; state: string; latencyMs: number | null; detail: string | null; checkedAt: string }[];
  days: { check: string; day: string; ok: number; failing: number; notSetUp: number }[];
  incidents: { id: string; check: string; openedAt: string; closedAt: string | null; detail: string | null }[];
}
const HEALTH_WORDS: Record<string, string> = { ok: 'OK', failing: 'Failing', not_set_up: 'Not set up' };

export function AdminHealth(): React.ReactElement {
  const [load, setLoad] = useState<Load<Health>>({ state: 'loading' });
  useEffect(() => { void getJson<Health>('/api/admin/health').then(setLoad); }, []);
  if (load.state !== 'ok') return <Unread load={load} />;
  const h = load.value;
  // The last seven days, oldest first, as UTC days (the server groups them so).
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86_400_000).toISOString().slice(0, 10));
  const open = h.incidents.filter((i) => i.closedAt === null);
  return (
    <div data-testid="admin-health">
      {open.length === 0 ? <p className="know__hint" data-testid="admin-health-calm">No incident is open.</p> : (
        <ul className="ops__list" data-testid="admin-health-open">
          {open.map((i) => <li key={i.id} data-incident={i.id}><span className="ops__grow"><b>{i.check}</b> failing since {when(i.openedAt)}</span><span className="ops__muted">{i.detail ?? ''}</span></li>)}
        </ul>
      )}
      {h.latest.length === 0 ? <p className="know__hint" data-testid="admin-health-none">No check has run yet. The checks run every five minutes.</p> : (
        <table className="tlib__table" data-testid="admin-health-checks">
          <thead><tr><th scope="col">Check</th><th scope="col">State</th><th scope="col">Latency</th><th scope="col">Last checked</th><th scope="col">Seven days</th></tr></thead>
          <tbody>
            {h.latest.map((c) => (
              <tr key={c.check} data-testid="admin-health-check" data-check={c.check} data-state={c.state}>
                <th scope="row">{c.check}</th>
                <td><span className={`ops__state ops__state--${c.state}`}>{HEALTH_WORDS[c.state] ?? c.state}</span>{c.detail === null ? null : <span className="ops__muted"> · {c.detail}</span>}</td>
                <td>{c.latencyMs === null ? '—' : `${c.latencyMs} ms`}</td>
                <td>{when(c.checkedAt)}</td>
                <td>
                  <span className="ops__strip" aria-label={`${c.check}, the last seven days`}>
                    {days.map((d) => {
                      const row = h.days.find((x) => x.check === c.check && x.day === d);
                      const state = row === undefined ? 'none' : row.failing > 0 ? 'failing' : row.ok > 0 ? 'ok' : 'not_set_up';
                      return <span key={d} className={`ops__day--${state}`} title={row === undefined ? `${d}: not checked` : `${d}: ${row.ok} ok, ${row.failing} failing, ${row.notSetUp} not set up`} />;
                    })}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {h.incidents.length - open.length === 0 ? null : (
        <>
          <h3 className="iws__title">Earlier incidents</h3>
          <ul className="ops__list">
            {h.incidents.filter((i) => i.closedAt !== null).map((i) => <li key={i.id}><span className="ops__grow">{i.check}: {when(i.openedAt)} to {when(i.closedAt)}</span><span className="ops__muted">{i.detail ?? ''}</span></li>)}
          </ul>
        </>
      )}
    </div>
  );
}

/* ── Backups ── */
export function AdminBackups(): React.ReactElement {
  const [load, setLoad] = useState<Load<{ backups: { id: string; startedAt: string; finishedAt: string | null; ok: boolean | null; byteSize: number | null; detail: string | null }[] }>>({ state: 'loading' });
  useEffect(() => { void getJson<{ backups: { id: string; startedAt: string; finishedAt: string | null; ok: boolean | null; byteSize: number | null; detail: string | null }[] }>('/api/admin/backups').then(setLoad); }, []);
  if (load.state !== 'ok') return <Unread load={load} />;
  return (
    <div data-testid="admin-backups">
      {load.value.backups.length === 0 ? <p className="know__hint" data-testid="admin-backups-none">No backup has run yet. The nightly backup records each run here.</p> : (
        <ul className="ops__list">
          {load.value.backups.map((b) => (
            <li key={b.id} data-backup={b.id}>
              <span className="ops__grow">{when(b.startedAt)}{b.byteSize === null ? '' : ` · ${sizeLine(b.byteSize)}`}{b.detail === null ? '' : ` · ${b.detail}`}</span>
              <span className={`ops__state ops__state--${b.ok === null ? 'none' : b.ok ? 'ok' : 'failing'}`}>{b.ok === null ? 'Running' : b.ok ? 'OK' : 'Failed'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── Audit ── */
interface AuditEntry { id: string; at: string; action: string; targetKind: string; targetId: string; reason: string; actor: string; before: unknown; after: unknown }

export function AdminAudit(): React.ReactElement {
  const [action, setAction] = useState('');
  const [load, setLoad] = useState<Load<{ entries: AuditEntry[] }>>({ state: 'loading' });
  const reload = useCallback(async (a: string) => setLoad(await getJson(`/api/admin/audit${a.trim() === '' ? '' : `?action=${encodeURIComponent(a.trim())}`}`)), []);
  useEffect(() => { void reload(''); }, [reload]);
  return (
    <div data-testid="admin-audit">
      <div className="ops__form">
        <label>Action (or its start, like <code>org</code>)
          <input className="phx__input" value={action} onChange={(e) => setAction(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void reload(action); }} data-testid="admin-audit-action" />
        </label>
        <button type="button" className="button button--ghost button--sm" data-testid="admin-audit-filter" onClick={() => { void reload(action); }}>Filter</button>
      </div>
      {load.state !== 'ok' ? <Unread load={load} /> : load.value.entries.length === 0 ? <p className="know__hint" data-testid="admin-audit-none">Nothing recorded{action.trim() === '' ? ' yet' : ' for that action'}.</p> : (
        <ul className="ops__list">
          {load.value.entries.map((e) => (
            <li key={e.id} data-testid="admin-audit-entry" data-action={e.action}>
              <span className="ops__grow"><b>{e.action}</b> on {e.targetKind} {e.targetId} — {e.actor}, {when(e.at)}<br /><span data-testid="admin-audit-reason">“{e.reason}”</span></span>
              <span className="ops__muted">{dayWords(e.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
