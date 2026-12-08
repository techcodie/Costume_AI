'use client';

/**
 * ACCOUNT — sir's Sign-in, Active sessions, Your data and Danger zone (7 December 2026).
 *
 *   Sign-in      the account's e-mail and whether it is confirmed (with the link sent again), and the
 *                password: when it was last changed (0181) and a change that ends every other sign-in.
 *   Sessions     every place this account is signed in, by browser, each with Sign out, and all others at once.
 *   Your data    the studio's export (owners and admins: one zip, the link mailed), its data health,
 *                and what this browser still keeps — the control room's Data tab.
 *   Danger zone  closing the studio, for its owner: the control room's Close the studio.
 *
 * Not drawn, because the app does not have them: changing the e-mail, two-step verification and
 * signing in with Google. A button for any of them would do nothing.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { keptCounts } from '../../lib/import-bridge';
import { sizeLine } from '../../lib/plans';
import { deviceWords } from '../../lib/settings-studio';
import { healthName, linkFor } from '../ControlRoom';
import { Card, Pill, Row, Said, Unread, day, getJson, send, useLoad, type Load } from './parts';

interface Session { id: string; userAgent: string | null; lastSeenAt: string; current: boolean }

export function Account({ email, verified, role, studio }: { email: string; verified: boolean; role: string; studio: string }): React.ReactElement {
  const controls = role === 'owner' || role === 'admin';
  return (
    <div data-testid="s7set-account">
      <SignIn email={email} verified={verified} />
      <Sessions />
      <YourData controls={controls} />
      {role === 'owner' ? <DangerZone studio={studio} /> : null}
    </div>
  );
}

function SignIn({ email, verified }: { email: string; verified: boolean }): React.ReactElement {
  const [place, reload] = useLoad<{ passwordSetAt?: string | null }>('/api/me/place');
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [mail, setMail] = useState<{ ok: boolean; text: string } | null>(null);
  const setAt = place.state === 'ok' ? place.value.passwordSetAt ?? null : null;
  return (
    <Card title="Sign-in" extra={<><Said said={mail} testid="s7set-verify-said" /><Said said={said} testid="s7set-pw-said" /></>}>
      <Row label="E-mail" desc={email} testid="s7set-email">
        {verified ? <Pill ok testid="s7set-email-state">Confirmed</Pill> : (
          <>
            <Pill testid="s7set-email-state">Not confirmed</Pill>
            <button type="button" className="sv-btn sv-gh sv-sm" data-testid="s7set-verify-resend" onClick={() => {
              void send('/api/account/verify-resend', 'POST', {}).then((r) => setMail(r.ok ? { ok: true, text: `A new confirmation link is on its way to ${email}.` } : { ok: false, text: r.error ?? 'Not sent.' }));
            }}>Send the link again</button>
          </>
        )}
      </Row>
      <Row label="Password" testid="s7set-password"
        desc={place.state === 'loading' ? 'Reading…' : place.state === 'refused' ? 'When it was last changed could not be read.' : setAt === null ? 'No password is set for this account.' : `Last changed ${day(setAt)}`}>
        {open ? null : <button type="button" className="sv-btn sv-gh sv-sm" onClick={() => { setOpen(true); setSaid(null); }} data-testid="s7set-pw-open">Change password</button>}
      </Row>
      {open ? (
        <div className="sv-st-row s7set-pw">
          <div className="s7set-fields">
            <input className="sv-st-in" type="password" autoComplete="current-password" placeholder="Current password" aria-label="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} data-testid="s7set-pw-current" />
            <input className="sv-st-in" type="password" autoComplete="new-password" placeholder="New password, 10 characters or more" aria-label="New password" value={next} onChange={(e) => setNext(e.target.value)} data-testid="s7set-pw-next" />
          </div>
          <div className="sv-st-c">
            <button type="button" className="sv-btn sv-gh sv-sm" onClick={() => { setOpen(false); setCurrent(''); setNext(''); }}>Cancel</button>
            <button type="button" className="sv-btn sv-sm" data-testid="s7set-pw-save" onClick={() => {
              void send('/api/account/password', 'POST', { current, next }).then(async (r) => {
                setSaid(r.ok ? { ok: true, text: 'Changed. Every other sign-in has ended.' } : { ok: false, text: r.error ?? 'Not changed.' });
                if (r.ok) { setOpen(false); setCurrent(''); setNext(''); await reload(); }
              });
            }}>Save password</button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

function Sessions(): React.ReactElement {
  const [load, setLoad] = useState<Load<{ sessions: Session[] }>>({ state: 'loading' });
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const reload = useCallback(async () => setLoad(await getJson('/api/account/sessions')), []);
  useEffect(() => { void reload(); }, [reload]);
  const others = load.state === 'ok' ? load.value.sessions.filter((s) => !s.current) : [];
  const endAll = async (): Promise<void> => {
    let ended = 0;
    for (const s of others) if ((await send(`/api/account/sessions/${encodeURIComponent(s.id)}`, 'DELETE')).ok) ended += 1;
    setSaid(ended === others.length ? { ok: true, text: 'Signed out of every other session.' } : { ok: false, text: `${others.length - ended} of ${others.length} could not be signed out. Try again.` });
    await reload();
  };
  return (
    <div data-testid="s7set-sessions">
      <Card title="Active sessions" extra={(
        <>
          {others.length === 0 ? null : (
            <div className="sv-st-sv"><button type="button" className="sv-btn sv-gh sv-sm" onClick={() => { void endAll(); }} data-testid="s7set-sessions-end-all">Sign out of all other sessions</button></div>
          )}
          <Said said={said} testid="s7set-sessions-said" />
        </>
      )}>
        {load.state !== 'ok' ? <div className="sv-st-row"><Unread load={load} /></div> : load.value.sessions.map((s) => (
          <Row key={s.id} label={deviceWords(s.userAgent)} desc={`Last seen ${new Date(s.lastSeenAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`}
            testid="s7set-session" data={{ 'data-session': s.id }}>
            {s.current ? <Pill ok>This device</Pill> : (
              <button type="button" className="sv-btn sv-gh sv-sm" data-testid="s7set-session-end" onClick={() => {
                void send(`/api/account/sessions/${encodeURIComponent(s.id)}`, 'DELETE').then(async (r) => { setSaid(r.ok ? { ok: true, text: 'Signed out there.' } : { ok: false, text: r.error ?? 'Not signed out.' }); await reload(); });
              }}>Sign out</button>
            )}
          </Row>
        ))}
      </Card>
    </div>
  );
}

interface ExportRow { id: string; status: string; byteSize: number | null; expiresAt: string | null; linkWorks: boolean; counts: Record<string, number> | null; error: string | null; requestedAt: string }
interface HealthItem { kind: string; id: string; label: string; parent: string | null }
type HealthCheck =
  | { key: string; state: 'ok'; count: number; items: HealthItem[] }
  | { key: string; state: 'failed' }
  | { key: string; state: 'not-checked'; why: string };

function YourData({ controls }: { controls: boolean }): React.ReactElement {
  if (!controls) {
    return (
      <Card title="Your data">
        <Row label="Export all data" desc="The studio’s owner or an admin exports everything it keeps — every record and file — as one archive." testid="s7set-export-not-yours" />
      </Card>
    );
  }
  return <StudioData />;
}

function StudioData(): React.ReactElement {
  const [exports, setExports] = useState<Load<{ exports: ExportRow[]; linkHours: number }>>({ state: 'loading' });
  const [health] = useLoad<{ checks: HealthCheck[] }>('/api/org/data-health');
  const [kept, setKept] = useState<{ docs: number; files: number } | null | 'unread'>(null);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const reloadExports = useCallback(async () => setExports(await getJson('/api/org/exports')), []);
  useEffect(() => {
    void reloadExports();
    void keptCounts().then((k) => setKept(k ?? 'unread'));
  }, [reloadExports]);
  const busy = exports.state === 'ok' && exports.value.exports.some((e) => e.status === 'queued' || e.status === 'building');
  // While an export is being made, look again every few seconds.
  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(() => { void reloadExports(); }, 3000);
    return () => clearInterval(t);
  }, [busy, reloadExports]);
  const download = async (id: string): Promise<void> => {
    const r = await getJson<{ url: string }>(`/api/org/exports/${encodeURIComponent(id)}/download`);
    if (r.state === 'ok') window.location.assign(r.value.url); else if (r.state === 'refused') setSaid({ ok: false, text: r.error });
  };
  return (
    <div data-testid="ops-data">
      <Card title="Your data" extra={<Said said={said} testid="s7set-export-said" />}>
        <Row label="Export all data" desc="Every record and every file the studio keeps, in one zip with a manifest. The link is mailed to you and works for 24 hours, even while the studio is read-only.">
          <button type="button" className="sv-btn sv-gh sv-sm" data-testid="ops-export" disabled={busy} onClick={() => {
            void send('/api/org/export', 'POST', {}).then(async (r) => { setSaid(r.ok ? null : { ok: false, text: r.error ?? 'Not asked.' }); await reloadExports(); });
          }}>{busy ? 'Making the export…' : 'Request export'}</button>
        </Row>
        {exports.state !== 'ok' ? <div className="sv-st-row"><Unread load={exports} /></div> : exports.value.exports.map((e) => (
          <Row key={e.id} testid="ops-export-row" data={{ 'data-export': e.id, 'data-status': e.status }}
            label={<>Asked {day(e.requestedAt)} · <span data-testid="ops-export-status">{e.status === 'ready' && !e.linkWorks ? 'expired' : e.status}</span></>}
            desc={[
              e.counts === null ? null : `${e.counts['rows'] ?? 0} rows, ${e.counts['files'] ?? 0} files${(e.counts['missingFiles'] ?? 0) > 0 ? `, ${e.counts['missingFiles']} unreadable` : ''}`,
              e.byteSize === null ? null : sizeLine(e.byteSize),
              e.error,
            ].filter((x) => x !== null).join(' · ') || undefined}>
            {e.linkWorks ? <button type="button" className="sv-btn sv-gh sv-sm" data-testid="ops-export-download" onClick={() => { void download(e.id); }}>Download</button> : null}
          </Row>
        ))}
        <Row label="This browser" testid="ops-kept"
          desc={kept === null ? 'Reading what this browser keeps…'
            : kept === 'unread' ? 'What this browser keeps could not be read.'
              : kept.docs === 0 && kept.files === 0 ? 'This browser keeps nothing from before the move to the server.'
                : `This browser still keeps ${kept.docs} ${kept.docs === 1 ? 'record' : 'records'} and ${kept.files} ${kept.files === 1 ? 'file' : 'files'} from before the move to the server. Each page that held them offers to move them.`} />
      </Card>

      <div data-testid="ops-data-health">
        <Card title="Data health">
          {health.state !== 'ok' ? <div className="sv-st-row"><Unread load={health} /></div> : health.value.checks.map((c) => (
            <Row key={c.key} testid="ops-health-check" data={{ 'data-check': c.key, 'data-state': c.state }} label={healthName(c.key)}
              desc={c.state === 'not-checked' ? `Not checked: ${c.why}` : c.state === 'ok' && c.items.length > 0 ? (
                <>{c.items.map((i, n) => {
                  const href = linkFor({ kind: i.kind, id: i.id, parent: i.parent });
                  return <span key={`${i.kind}:${i.id}`}>{n === 0 ? '' : ', '}{href === null ? i.label : <Link href={href}>{i.label}</Link>}</span>;
                })}</>
              ) : undefined}>
              <Pill ok={c.state === 'ok' && c.count === 0} testid="ops-health-count">{c.state === 'ok' ? String(c.count) : c.state === 'failed' ? 'Could not be read' : 'Not checked'}</Pill>
            </Row>
          ))}
        </Card>
      </div>
    </div>
  );
}

interface Closure { requestedAt: string; scheduledFor: string; cancelledAt: string | null; completedAt: string | null; open: boolean }

/** The control room's Close the studio, in his Danger zone: the studio's name typed, then fourteen days to change one's mind. */
function DangerZone({ studio }: { studio: string }): React.ReactElement {
  const [load, reload] = useLoad<{ closure: Closure | null }>('/api/org/closure');
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState('');
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const c = load.state === 'ok' ? load.value.closure : null;
  return (
    <div data-testid="ops-close">
      <Card title="Danger zone" danger extra={<Said said={said} testid="ops-close-problem" />}>
        {load.state !== 'ok' ? <div className="sv-st-row"><Unread load={load} /></div> : c?.open === true ? (
          <Row label="This studio is closing" testid="ops-closing"
            desc={`It closes on ${day(c.scheduledFor)}. It is read-only until then, and everyone was mailed. On that day everything it holds is deleted.`}>
            <button type="button" className="sv-btn sv-sm" data-testid="ops-close-cancel" onClick={() => {
              void send('/api/org/closure', 'DELETE').then(async (r) => {
                setSaid(r.ok ? (typeof r.body?.['planNote'] === 'string' ? { ok: true, text: r.body['planNote'] } : null) : { ok: false, text: r.error ?? 'Not cancelled.' });
                await reload();
              });
            }}>Cancel the closure</button>
          </Row>
        ) : (
          <Row label="Close the studio" desc="Cancels any paid plan, makes the studio read-only for fourteen days and mails every member; you can cancel until the day. Then every production, record and file is deleted. Export everything first if you want a copy.">
            <div className="s7set-fields">
              <input className="sv-st-in" value={typed} placeholder={`Type “${studio}”`} aria-label={`Type “${studio}” to confirm`} onChange={(e) => setTyped(e.target.value)} data-testid="ops-close-confirm" />
              <input className="sv-st-in" value={reason} maxLength={1000} placeholder="Why are you closing it?" aria-label="Why are you closing it?" onChange={(e) => setReason(e.target.value)} data-testid="ops-close-reason" />
            </div>
            <button type="button" className="sv-btn sv-dgb sv-sm" disabled={typed.trim() !== studio.trim()} data-testid="ops-close-go" onClick={() => {
              void send('/api/org/closure', 'POST', { confirm: typed, reason }).then(async (r) => { setSaid(r.ok ? null : { ok: false, text: r.error ?? 'Not closed.' }); await reload(); });
            }}>Close</button>
          </Row>
        )}
      </Card>
    </div>
  );
}
