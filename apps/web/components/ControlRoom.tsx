'use client';

/**
 * THE STUDIO'S CONTROL ROOM — Update 5, Prompt 16a (D57). Settings, for the
 * studio's owners and admins: Overview, People, Productions, Data,
 * Connections, Branding and Close the studio. Every figure is read from the
 * server (/api/org/…), and an unread one says so rather than showing a zero.
 *
 * The Activity tab is Prompt 15's feed for the whole studio, and the Data
 * tab shows Prompt 15's data health; every record link is built by the
 * registry (lib/entities.ts). Destructive actions ask for the studio's name,
 * typed. Services are named, never keyed.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { EntityIdentityError, hrefFor, isEntityKey } from '../lib/entities';
import { dayWords, gbUsed, meterPercent, sizeLine } from '../lib/plans';
import { keptCounts } from '../lib/import-bridge';
import { ActivityFeed } from './ActivityFeed';

const TABS = [
  { key: 'overview', name: 'Overview' },
  { key: 'people', name: 'People' },
  { key: 'productions', name: 'Productions' },
  { key: 'data', name: 'Data' },
  { key: 'connections', name: 'Connections' },
  { key: 'branding', name: 'Branding' },
  { key: 'activity', name: 'Activity' },
  { key: 'close', name: 'Close the studio' },
] as const;
type Tab = (typeof TABS)[number]['key'];

type Load<T> = { state: 'loading' } | { state: 'refused'; error: string } | { state: 'ok'; value: T };

async function getJson<T>(path: string): Promise<Load<T>> {
  const r = await fetch(path, { cache: 'no-store' }).catch(() => null);
  const body = await r?.json().catch(() => null) as (T & { error?: string }) | null;
  if (r === null || r === undefined || !r.ok || body === null) return { state: 'refused', error: body?.error ?? 'This could not be read. Refresh to try again.' };
  return { state: 'ok', value: body };
}

async function send(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<{ ok: boolean; error: string | null; body: Record<string, unknown> | null }> {
  const r = await fetch(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }).catch(() => null);
  const answer = r === null || r.status === 204 ? null : await r.json().catch(() => null) as Record<string, unknown> | null;
  if (r === null || !r.ok) return { ok: false, error: typeof answer?.['error'] === 'string' ? answer['error'] : 'Nothing was changed.', body: answer };
  return { ok: true, error: null, body: answer };
}

function Unread({ load }: { load: Load<unknown> }): React.ReactElement | null {
  if (load.state === 'loading') return <p className="know__hint" aria-busy="true">Reading…</p>;
  if (load.state === 'refused') return <p className="prj__note" role="alert" data-testid="ops-refused">{load.error}</p>;
  return null;
}

export function ControlRoom({ studio, role, initialTab }: { studio: string; role: string; initialTab: string | null }): React.ReactElement {
  const start = TABS.some((t) => t.key === initialTab) ? (initialTab as Tab) : 'overview';
  const [tab, setTab] = useState<Tab>(start);
  const choose = (t: Tab): void => {
    setTab(t);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', t);
    window.history.replaceState(null, '', url.toString());
  };
  return (
    <section className="plan" aria-label="The studio’s control room" data-testid="control-room">
      <div className="ops__tabs" role="tablist" aria-label="Control room">
        {TABS.filter((t) => t.key !== 'close' || role === 'owner').map((t) => (
          <button key={t.key} type="button" role="tab" className="ops__tab" aria-selected={tab === t.key} data-testid={`ops-tab-${t.key}`} onClick={() => choose(t.key)}>{t.name}</button>
        ))}
      </div>
      {tab === 'overview' ? <Overview /> : null}
      {tab === 'people' ? <People studio={studio} role={role} /> : null}
      {tab === 'productions' ? <Productions /> : null}
      {tab === 'data' ? <Data /> : null}
      {tab === 'connections' ? <Connections /> : null}
      {tab === 'branding' ? <Branding studio={studio} /> : null}
      {tab === 'activity' ? <div data-testid="ops-activity"><ActivityFeed /></div> : null}
      {tab === 'close' && role === 'owner' ? <Close studio={studio} /> : null}
    </section>
  );
}

/** A record link from the server's reference, through the registry; null when the reference is not one it can link. */
export function linkFor(ref: { kind: string; id: string; parent: string | null } | null): string | null {
  if (ref === null || !isEntityKey(ref.kind)) return null;
  try {
    return hrefFor(ref.kind, ref.id, ref.parent === null ? {} : { parent: ref.parent });
  } catch (error) {
    if (error instanceof EntityIdentityError) return null;
    throw error;
  }
}

/* ── Overview ── */
interface OverviewAnswer {
  members: number; guests: number; productions: { active: number; archived: number };
  storage: { usedBytes: number; limitBytes: number };
  /** Images this month and the plan's allowance, and both in credits, as every screen states them (0192). */
  generations: { used: number; limit: number; creditsUsed: number; credits: number };
  aiSpend: { spentUsd: number; capUsd: number; unpriced: number; renewsOn: string };
  plan: { key: string; name: string; status: string; readOnly: boolean; trialDaysLeft: number | null };
  needsAttention: { kind: string; text: string; href: string | null }[];
  failedMail: { id: string; to: string; subject: string; error: string | null; at: string }[];
}

function Overview(): React.ReactElement {
  const [load, setLoad] = useState<Load<OverviewAnswer>>({ state: 'loading' });
  const [health, setHealth] = useState<Load<{ checks: HealthCheck[] }>>({ state: 'loading' });
  useEffect(() => {
    void getJson<OverviewAnswer>('/api/org/overview').then(setLoad);
    void getJson<{ checks: HealthCheck[] }>('/api/org/data-health').then(setHealth);
  }, []);
  if (load.state !== 'ok') return <Unread load={load} />;
  const o = load.value;
  // Data health's findings need attention too (15i); a check that could not run says so rather than reading as fine.
  const findings = health.state === 'ok'
    ? health.value.checks.flatMap((c) => (c.state === 'ok' && c.count > 0
      ? [{ key: c.key, text: `${healthName(c.key)}: ${c.count}` }]
      : c.state === 'failed' ? [{ key: c.key, text: `${healthName(c.key)}: could not be read` }] : []))
    : [];
  return (
    <div data-testid="ops-overview">
      <div className="ops__grid">
        <div className="ops__card"><h4>Members</h4><div className="ops__figure" data-testid="ops-members">{o.members}</div>
          <p className="ops__muted">{o.guests === 0 ? 'No guests' : `${o.guests} ${o.guests === 1 ? 'guest' : 'guests'} on productions`}</p></div>
        <div className="ops__card"><h4>Productions</h4><div className="ops__figure" data-testid="ops-productions">{o.productions.active}</div>
          <p className="ops__muted">{o.productions.archived} archived</p></div>
        <div className="ops__card"><h4>Storage</h4><div className="ops__figure">{gbUsed(o.storage.usedBytes)}</div>
          <p className="ops__muted" data-testid="ops-storage">of {gbUsed(o.storage.limitBytes)} on your plan</p>
          <div className="ops__meter" aria-hidden="true"><span style={{ width: `${meterPercent(o.storage.usedBytes, o.storage.limitBytes)}%` }} /></div></div>
        <div className="ops__card"><h4>Image credits</h4><div className="ops__figure" data-testid="ops-credits">{o.generations.creditsUsed.toLocaleString('en-IN')}</div>
          <p className="ops__muted">of {o.generations.credits.toLocaleString('en-IN')} on your plan this month</p>
          <div className="ops__meter" aria-hidden="true"><span style={{ width: `${meterPercent(o.generations.creditsUsed, o.generations.credits)}%` }} /></div></div>
        <div className="ops__card"><h4>AI this month</h4><div className="ops__figure" data-testid="ops-ai-spend">US${o.aiSpend.spentUsd.toFixed(2)}</div>
          <p className="ops__muted">of a US${o.aiSpend.capUsd.toFixed(2)} cap · renews {dayWords(o.aiSpend.renewsOn)}{o.aiSpend.unpriced > 0 ? ` · ${o.aiSpend.unpriced} not priced` : ''}</p>
          <div className="ops__meter" aria-hidden="true"><span style={{ width: `${meterPercent(o.aiSpend.spentUsd, o.aiSpend.capUsd)}%` }} /></div></div>
        <div className="ops__card"><h4>Plan</h4><div className="ops__figure" data-testid="ops-plan">{o.plan.name}</div>
          <p className="ops__muted">{o.plan.readOnly ? 'Read-only' : o.plan.key === 'starter' ? 'Free' : o.plan.trialDaysLeft !== null ? `Trial, ${o.plan.trialDaysLeft} ${o.plan.trialDaysLeft === 1 ? 'day' : 'days'} left` : 'Active'} · <Link href="/plans">Plans &amp; pricing</Link></p></div>
      </div>
      <h3 className="iws__title">Needs attention</h3>
      {o.needsAttention.length === 0 && findings.length === 0 && health.state === 'ok'
        ? <p className="know__hint" data-testid="ops-attention-none">Nothing needs attention: no failed mail, storage and AI spend are within the plan, the records point at nothing missing, and the studio is open.</p>
        : (
          <ul className="ops__list" data-testid="ops-attention">
            {o.needsAttention.map((n) => (
              <li key={n.kind} data-kind={n.kind}><span className="ops__grow">{n.text}</span>{n.href === null ? null : <Link href={n.href}>Open</Link>}</li>
            ))}
            {findings.map((f) => (
              <li key={`health-${f.key}`} data-kind="data-health" data-check={f.key}><span className="ops__grow">{f.text}</span><Link href="/settings?tab=data">Open</Link></li>
            ))}
            {health.state === 'refused' ? <li data-kind="data-health"><span className="ops__grow">Data health could not be read.</span></li> : null}
          </ul>
        )}
      {o.failedMail.length === 0 ? null : (
        <ul className="ops__list" aria-label="Mail that could not be sent">
          {o.failedMail.map((m) => <li key={m.id} data-mail={m.id}><span className="ops__grow">{m.subject} — to {m.to}</span><span className="ops__muted">{m.error ?? 'refused'}</span></li>)}
        </ul>
      )}
    </div>
  );
}

/* ── People ── */
interface Person { userId: string; name: string | null; email: string; role: string; verified: boolean }
interface Invitation { id: string; email: string; projectRole: string; production: string | null; expiresAt: string; expired: boolean }

function People({ studio, role }: { studio: string; role: string }): React.ReactElement {
  const [people, setPeople] = useState<Load<{ you: string; people: Person[] }>>({ state: 'loading' });
  const [invites, setInvites] = useState<Load<{ invitations: Invitation[] }>>({ state: 'loading' });
  const [pending, setPending] = useState<{ to: string; expiresAt: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [heir, setHeir] = useState('');
  const [heirTyped, setHeirTyped] = useState('');
  const load = useCallback(async () => {
    setPeople(await getJson('/api/org/people'));
    setInvites(await getJson('/api/org/invitations'));
    const o = await getJson<{ pending: { to: string; expiresAt: string } | null }>('/api/org/ownership');
    setPending(o.state === 'ok' ? o.value.pending : null);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown, ok?: string): Promise<void> => {
    const r = await send(path, method, body);
    setProblem(r.ok ? null : r.error);
    setDone(r.ok ? ok ?? null : null);
    await load();
  };
  return (
    <div data-testid="ops-people">
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="ops-people-problem">{problem}</p>}
      {done === null ? null : <p className="know__hint" role="status" data-testid="ops-people-done">{done}</p>}
      <h3 className="iws__title">Members</h3>
      {people.state !== 'ok' ? <Unread load={people} /> : (
        <ul className="ops__list">
          {people.value.people.map((p) => (
            <li key={p.userId} data-testid="ops-person" data-person={p.userId}>
              <span className="ops__grow">{p.name ?? p.email}<span className="ops__muted"> · {p.email}{p.verified ? '' : ' · email not confirmed'}</span></span>
              {p.role === 'owner' || p.role === 'guest' || p.userId === people.value.you ? <span className="ops__state" data-testid="ops-person-role">{p.role}</span> : (
                <select className="phx__input" value={p.role} aria-label={`Role of ${p.name ?? p.email}`} data-testid="ops-person-role-select"
                  onChange={(e) => { void act(`/api/org/people/${encodeURIComponent(p.userId)}/role`, 'PUT', { role: e.target.value }, 'Role changed.'); }}>
                  {['admin', 'designer', 'viewer'].map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              )}
              {p.role === 'owner' || p.userId === people.value.you ? null : removing === p.userId ? (
                <span className="ops__form">
                  <label>Type “{studio}” to remove them
                    <input className="phx__input" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="ops-remove-confirm" />
                  </label>
                  <button type="button" className="button button--primary button--sm" data-testid="ops-remove-go"
                    onClick={() => { void act(`/api/org/people/${encodeURIComponent(p.userId)}?confirm=${encodeURIComponent(typed)}`, 'DELETE', undefined, 'Removed. Their sessions in this studio have ended.'); setRemoving(null); setTyped(''); }}>Remove</button>
                  <button type="button" className="button button--ghost button--sm" onClick={() => { setRemoving(null); setTyped(''); }}>Keep</button>
                </span>
              ) : (
                <button type="button" className="button button--ghost button--sm" data-testid="ops-remove" onClick={() => { setRemoving(p.userId); setTyped(''); }}>Remove…</button>
              )}
            </li>
          ))}
        </ul>
      )}
      <h3 className="iws__title">Invitations</h3>
      {invites.state !== 'ok' ? <Unread load={invites} /> : invites.value.invitations.length === 0
        ? <p className="know__hint" data-testid="ops-invitations-none">No invitation is waiting. Invite people from a production’s team.</p>
        : (
          <ul className="ops__list">
            {invites.value.invitations.map((i) => (
              <li key={i.id} data-testid="ops-invitation" data-invitation={i.id}>
                <span className="ops__grow">{i.email}<span className="ops__muted"> · {i.projectRole}{i.production === null ? '' : ` on ${i.production}`} · {i.expired ? 'expired' : `link works until ${dayWords(i.expiresAt)}`}</span></span>
                <button type="button" className="button button--ghost button--sm" data-testid="ops-invitation-resend" onClick={() => { void act(`/api/org/invitations/${encodeURIComponent(i.id)}/resend`, 'POST', {}, 'Sent again, with a new link.'); }}>Resend</button>
                <button type="button" className="button button--ghost button--sm" data-testid="ops-invitation-revoke" onClick={() => { void act(`/api/org/invitations/${encodeURIComponent(i.id)}`, 'DELETE', undefined, 'Revoked.'); }}>Revoke</button>
              </li>
            ))}
          </ul>
        )}
      {role !== 'owner' || people.state !== 'ok' ? null : (
        <>
          <h3 className="iws__title">Hand the studio over</h3>
          {pending !== null ? (
            <p className="know__hint" data-testid="ops-handover-pending">Offered to {pending.to}; the link works until {dayWords(pending.expiresAt)}.{' '}
              <button type="button" className="button button--ghost button--sm" onClick={() => { void act('/api/org/ownership', 'DELETE', undefined, 'The hand-over was cancelled.'); }}>Cancel the offer</button></p>
          ) : (
            <div className="ops__form">
              <label>New owner
                <select className="phx__input" value={heir} onChange={(e) => setHeir(e.target.value)} data-testid="ops-handover-to">
                  <option value="">Choose a member</option>
                  {people.value.people.filter((p) => p.role !== 'owner' && p.role !== 'guest').map((p) => <option key={p.userId} value={p.userId}>{p.name ?? p.email}</option>)}
                </select>
              </label>
              <label>Type “{studio}” to confirm
                <input className="phx__input" value={heirTyped} onChange={(e) => setHeirTyped(e.target.value)} data-testid="ops-handover-confirm" />
              </label>
              <button type="button" className="button button--ghost button--sm" data-testid="ops-handover-go" disabled={heir === ''}
                onClick={() => { void act('/api/org/ownership', 'POST', { userId: heir, confirm: heirTyped }, 'Offered. They become the owner when they accept from the mail.'); setHeirTyped(''); }}>Offer the studio</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ── Productions ── */
interface Production { id: string; title: string; status: string; createdAt: string; archivedAt: string | null }

function Productions(): React.ReactElement {
  const [load, setLoad] = useState<Load<{ productions: Production[] }>>({ state: 'loading' });
  const [problem, setProblem] = useState<string | null>(null);
  const reload = useCallback(async () => setLoad(await getJson('/api/org/productions')), []);
  useEffect(() => { void reload(); }, [reload]);
  if (load.state !== 'ok') return <Unread load={load} />;
  const active = load.value.productions.filter((p) => p.archivedAt === null);
  const archived = load.value.productions.filter((p) => p.archivedAt !== null);
  const flip = async (p: Production, verb: 'archive' | 'restore'): Promise<void> => {
    const r = await send(`/api/projects/${encodeURIComponent(p.id)}/${verb}`, 'POST');
    setProblem(r.ok ? null : r.error);
    // The switcher reads the server's list; a reload shows what it now holds.
    if (r.ok) window.location.reload(); else await reload();
  };
  return (
    <div data-testid="ops-productions">
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="ops-productions-problem">{problem}</p>}
      <p className="know__hint">Archiving makes a production read-only and takes it out of the switcher and every picker. It is kept, whole, under Archived, and Restore brings it back. Nothing is deleted from here.</p>
      <h3 className="iws__title">Active</h3>
      <ul className="ops__list">
        {active.map((p) => (
          <li key={p.id} data-testid="ops-production" data-project={p.id}>
            <span className="ops__grow"><Link href={hrefFor('production', p.id)}>{p.title}</Link><span className="ops__muted"> · since {dayWords(p.createdAt)}</span></span>
            <button type="button" className="button button--ghost button--sm" data-testid="ops-archive" onClick={() => { void flip(p, 'archive'); }}>Archive</button>
          </li>
        ))}
      </ul>
      <h3 className="iws__title">Archived</h3>
      {archived.length === 0 ? <p className="know__hint" data-testid="ops-archived-none">No production is archived.</p> : (
        <ul className="ops__list">
          {archived.map((p) => (
            <li key={p.id} data-testid="ops-archived" data-project={p.id}>
              <span className="ops__grow"><Link href={hrefFor('production', p.id)}>{p.title}</Link><span className="ops__muted"> · archived {dayWords(p.archivedAt ?? p.createdAt)}</span></span>
              <button type="button" className="button button--ghost button--sm" data-testid="ops-restore" onClick={() => { void flip(p, 'restore'); }}>Restore</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── Data ── */
interface Storage {
  totalBytes: number; files: number; byKind: { kind: string; files: number; bytes: number }[];
  largest: { id: string; kind: string; name: string | null; bytes: number; link: { kind: string; id: string; parent: string | null } | null; section: string | null }[];
}
interface ExportRow { id: string; status: string; byteSize: number | null; expiresAt: string | null; linkWorks: boolean; counts: Record<string, number> | null; error: string | null; requestedAt: string }

function Data(): React.ReactElement {
  const [storage, setStorage] = useState<Load<Storage>>({ state: 'loading' });
  const [exports, setExports] = useState<Load<{ exports: ExportRow[]; linkHours: number }>>({ state: 'loading' });
  const [kept, setKept] = useState<{ docs: number; files: number } | null | 'unread'>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const reloadExports = useCallback(async () => setExports(await getJson('/api/org/exports')), []);
  useEffect(() => {
    void getJson<Storage>('/api/org/storage').then(setStorage);
    void reloadExports();
    void keptCounts().then((k) => setKept(k ?? 'unread'));
  }, [reloadExports]);
  // While an export is being made, look again every few seconds.
  const busy = exports.state === 'ok' && exports.value.exports.some((e) => e.status === 'queued' || e.status === 'building');
  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(() => { void reloadExports(); }, 3000);
    return () => clearInterval(t);
  }, [busy, reloadExports]);
  const download = async (id: string): Promise<void> => {
    const r = await getJson<{ url: string }>(`/api/org/exports/${encodeURIComponent(id)}/download`);
    if (r.state === 'ok') window.location.assign(r.value.url); else if (r.state === 'refused') setProblem(r.error);
  };
  return (
    <div data-testid="ops-data">
      {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
      <h3 className="iws__title">Storage by kind</h3>
      {storage.state !== 'ok' ? <Unread load={storage} /> : storage.value.files === 0 ? <p className="know__hint" data-testid="ops-storage-none">This studio stores no files yet.</p> : (
        <>
          <ul className="ops__list" data-testid="ops-storage-kinds">
            {storage.value.byKind.map((k) => <li key={k.kind}><span className="ops__grow">{k.kind}</span><span className="ops__muted">{k.files} {k.files === 1 ? 'file' : 'files'} · {sizeLine(k.bytes)}</span></li>)}
          </ul>
          <h3 className="iws__title">The ten largest files</h3>
          <ul className="ops__list" data-testid="ops-storage-largest">
            {storage.value.largest.map((f) => {
              const href = linkFor(f.link) ?? f.section;
              return (
              <li key={f.id} data-file={f.id}>
                <span className="ops__grow">{href === null ? (f.name ?? f.kind) : <Link href={href} data-testid="ops-file-link">{f.name ?? f.kind}</Link>}<span className="ops__muted"> · {f.kind}</span></span>
                <span className="ops__muted">{sizeLine(f.bytes)}</span>
              </li>
              );
            })}
          </ul>
        </>
      )}
      <DataHealth />
      <h3 className="iws__title">Export everything</h3>
      <p className="know__hint">One zip of every record and every file the studio keeps, with a manifest. The link is mailed to you and works for 24 hours. It works when the studio is read-only too.</p>
      <button type="button" className="button button--primary button--sm" data-testid="ops-export" disabled={busy} onClick={() => {
        void send('/api/org/export', 'POST', {}).then(async (r) => { setProblem(r.ok ? null : r.error); await reloadExports(); });
      }}>{busy ? 'Making the export…' : 'Export everything'}</button>
      {exports.state !== 'ok' ? <Unread load={exports} /> : exports.value.exports.length === 0 ? null : (
        <ul className="ops__list" data-testid="ops-exports">
          {exports.value.exports.map((e) => (
            <li key={e.id} data-testid="ops-export-row" data-export={e.id} data-status={e.status}>
              <span className="ops__grow">Asked {dayWords(e.requestedAt)} · <span data-testid="ops-export-status">{e.status === 'ready' && !e.linkWorks ? 'expired' : e.status}</span>
                {e.counts === null ? '' : ` · ${e.counts['rows'] ?? 0} rows, ${e.counts['files'] ?? 0} files${(e.counts['missingFiles'] ?? 0) > 0 ? `, ${e.counts['missingFiles']} unreadable` : ''}`}
                {e.byteSize === null ? '' : ` · ${sizeLine(e.byteSize)}`}{e.error === null ? '' : ` · ${e.error}`}</span>
              {e.linkWorks ? <button type="button" className="button button--ghost button--sm" data-testid="ops-export-download" onClick={() => { void download(e.id); }}>Download</button> : null}
            </li>
          ))}
        </ul>
      )}
      <h3 className="iws__title">This browser</h3>
      <p className="know__hint" data-testid="ops-kept">
        {kept === null ? 'Reading what this browser keeps…'
          : kept === 'unread' ? 'What this browser keeps could not be read.'
            : kept.docs === 0 && kept.files === 0 ? 'This browser keeps nothing from before the move to the server.'
              : `This browser still keeps ${kept.docs} ${kept.docs === 1 ? 'record' : 'records'} and ${kept.files} ${kept.files === 1 ? 'file' : 'files'} from before the move to the server. Each page that held them offers to move them.`}
      </p>
    </div>
  );
}

/* ── Connections ── */
function Connections(): React.ReactElement {
  const [load, setLoad] = useState<Load<{ services: { key: string; name: string; state: string; words: string; lastSentAt?: string | null }[] }>>({ state: 'loading' });
  useEffect(() => { void getJson<{ services: { key: string; name: string; state: string; words: string }[] }>('/api/org/connections').then(setLoad); }, []);
  if (load.state !== 'ok') return <Unread load={load} />;
  return (
    <div data-testid="ops-connections">
      <p className="know__hint">The services this studio can use, by name. The platform team sets them up; no key, and no part of one, is ever shown.</p>
      <ul className="ops__list">
        {load.value.services.map((s) => (
          <li key={s.key} data-testid="ops-service" data-service={s.key} data-state={s.state}>
            <span className="ops__grow">{s.name}{s.key === 'email' && s.lastSentAt !== undefined ? <span className="ops__muted"> · {s.lastSentAt === null ? 'nothing sent yet' : `last sent ${dayWords(s.lastSentAt)}`}</span> : null}</span>
            <span className={`ops__state ops__state--${s.state}`} data-testid="ops-service-state">{s.words}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Branding ── */
function Branding({ studio }: { studio: string }): React.ReactElement {
  const [load, setLoad] = useState<Load<{ printedName: string | null; logoFileId: string | null }>>({ state: 'loading' });
  const [name, setName] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    void getJson<{ printedName: string | null; logoFileId: string | null }>('/api/org/branding').then((l) => {
      setLoad(l);
      if (l.state === 'ok') setName(l.value.printedName ?? '');
    });
  }, []);
  if (load.state !== 'ok') return <Unread load={load} />;
  return (
    <div data-testid="ops-branding">
      <p className="know__hint">The name to print on sheets, fit cards, proposals and invoices. The printed pages do not use it yet: they print the studio’s name, “{studio}”.</p>
      <div className="ops__form">
        <label>Printed name
          <input className="phx__input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} data-testid="ops-printed-name" />
        </label>
        <button type="button" className="button button--primary button--sm" data-testid="ops-branding-save" onClick={() => {
          void send('/api/org/branding', 'PUT', { printedName: name.trim() === '' ? null : name, logoFileId: load.value.logoFileId }).then((r) => setSaved(r.ok ? 'Saved.' : r.error));
        }}>Save</button>
      </div>
      {saved === null ? null : <p className="know__hint" role="status" data-testid="ops-branding-saved">{saved}</p>}
    </div>
  );
}

/* ── Close the studio (owners only) ── */
interface Closure { requestedAt: string; scheduledFor: string; cancelledAt: string | null; completedAt: string | null; open: boolean }

function Close({ studio }: { studio: string }): React.ReactElement {
  const [load, setLoad] = useState<Load<{ closure: Closure | null }>>({ state: 'loading' });
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const reload = useCallback(async () => setLoad(await getJson('/api/org/closure')), []);
  useEffect(() => { void reload(); }, [reload]);
  if (load.state !== 'ok') return <Unread load={load} />;
  const c = load.value.closure;
  if (c?.open === true) {
    return (
      <div data-testid="ops-close">
        <p className="prj__note" role="status" data-testid="ops-closing">This studio closes on {dayWords(c.scheduledFor)}. It is read-only until then, and everyone was mailed. On that day everything it holds is deleted.</p>
        <button type="button" className="button button--primary button--sm" data-testid="ops-close-cancel" onClick={() => {
          void send('/api/org/closure', 'DELETE').then(async (r) => {
            setProblem(r.ok ? null : r.error);
            setNote(r.ok && typeof r.body?.['planNote'] === 'string' ? r.body['planNote'] : null);
            await reload();
          });
        }}>Cancel the closure</button>
        {problem === null ? null : <p className="tlib__error" role="alert">{problem}</p>}
      </div>
    );
  }
  return (
    <div data-testid="ops-close">
      {note === null ? null : <p className="know__hint" role="status" data-testid="ops-close-note">{note}</p>}
      <p className="know__hint">Closing cancels any paid plan first, then makes the studio read-only for fourteen days and mails every member. You can cancel until the day. On the day, every production, record and file is deleted and you are mailed what was removed. Export everything first if you want a copy.</p>
      <div className="ops__form">
        <label>Type “{studio}” to confirm
          <input className="phx__input" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="ops-close-confirm" />
        </label>
        <label>Why are you closing it?
          <input className="phx__input" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} data-testid="ops-close-reason" />
        </label>
        <button type="button" className="button button--ghost button--sm ops__danger" data-testid="ops-close-go" onClick={() => {
          void send('/api/org/closure', 'POST', { confirm: typed, reason }).then(async (r) => { setProblem(r.ok ? null : r.error); await reload(); });
        }}>Close the studio</button>
      </div>
      {problem === null ? null : <p className="tlib__error" role="alert" data-testid="ops-close-problem">{problem}</p>}
    </div>
  );
}

/**
 * THE NEW OWNER ACCEPTS, from the mailed link (/settings?accept=<token>). A
 * member of any role may be offered the studio, so this stands on its own,
 * outside the control room they cannot see until they own it.
 */
export function HandOverAccept({ token }: { token: string }): React.ReactElement {
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <section className="ops__card" aria-label="Take over the studio" data-testid="ops-accept">
      {said === null ? (
        <>
          <p>You were offered this studio. If you accept, you become its owner and the person who offered it becomes an admin.</p>
          <button type="button" className="button button--primary button--sm" data-testid="ops-accept-go" onClick={() => {
            void send('/api/org/ownership/accept', 'POST', { token }).then((r) => {
              setSaid(r.ok ? { ok: true, text: 'You are now the studio’s owner. Reload to open its control room.' } : { ok: false, text: r.error ?? 'Nothing was changed.' });
            });
          }}>Accept and become the owner</button>
        </>
      ) : <p className={said.ok ? 'know__hint' : 'tlib__error'} role={said.ok ? 'status' : 'alert'} data-testid="ops-accept-said">{said.text}</p>}
    </section>
  );
}

/* ── Data health (Prompt 15i): what in the studio's records points at something no longer there ── */
interface HealthItem { kind: string; id: string; label: string; parent: string | null }
type HealthCheck =
  | { key: string; state: 'ok'; count: number; items: HealthItem[] }
  | { key: string; state: 'failed' }
  | { key: string; state: 'not-checked'; why: string };

const HEALTH_NAMES: Readonly<Record<string, string>> = {
  'scene-keys-unresolved': 'Costumes and specifications whose scene no longer exists',
  'request-character-removed': 'Fit cards sent to a workshop for a character removed afterwards',
  'costume-character-missing': 'Costumes whose character no longer exists',
  'specification-character-removed': 'Specifications whose character was removed',
  'file-rows-without-files': 'File records whose stored file is missing',
  'files-without-rows': 'Stored files no record names',
};

export function healthName(key: string): string { return HEALTH_NAMES[key] ?? key; }

function DataHealth(): React.ReactElement {
  const [load, setLoad] = useState<Load<{ checks: HealthCheck[] }>>({ state: 'loading' });
  useEffect(() => { void getJson<{ checks: HealthCheck[] }>('/api/org/data-health').then(setLoad); }, []);
  return (
    <section aria-label="Data health" data-testid="ops-data-health">
      <h3 className="iws__title">Data health</h3>
      {load.state !== 'ok' ? <Unread load={load} /> : (
        <ul className="ops__list">
          {load.value.checks.map((c) => (
            <li key={c.key} data-testid="ops-health-check" data-check={c.key} data-state={c.state}>
              <span className="ops__grow">{healthName(c.key)}
                {c.state === 'ok' && c.items.length > 0 ? (
                  <span className="ops__muted"> · {c.items.map((i, n) => {
                    const href = linkFor({ kind: i.kind, id: i.id, parent: i.parent });
                    return <span key={`${i.kind}:${i.id}`}>{n === 0 ? '' : ', '}{href === null ? i.label : <Link href={href}>{i.label}</Link>}</span>;
                  })}</span>
                ) : null}
                {c.state === 'not-checked' ? <span className="ops__muted"> · not checked: {c.why}</span> : null}
              </span>
              <span className={`ops__state ops__state--${c.state === 'ok' ? (c.count === 0 ? 'ok' : 'failing') : c.state === 'failed' ? 'failing' : 'none'}`} data-testid="ops-health-count">
                {c.state === 'ok' ? String(c.count) : c.state === 'failed' ? 'Could not be read' : 'Not checked'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
