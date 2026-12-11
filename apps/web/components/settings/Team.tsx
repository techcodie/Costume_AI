'use client';

/**
 * TEAM — sir's Members, Invite someone and Roles (7 December 2026).
 *
 * For the studio's owners and admins, Members is the control room's People: each member with their
 * role (admin, designer or viewer, changed here) and Remove, which asks for the studio's name typed.
 * Pending invitations follow with Resend and Revoke, then the owner's hand-over, and the studio's
 * activity (the control room's Activity tab). Everyone else sees who is in the studio and their role.
 *
 * Invite someone sends the production invitation the app has: the person joins THIS production as a
 * guest, in the production role chosen, once they accept from the mail. His Admin and Viewer are studio
 * roles a member is given here after joining, so the invitation does not offer them. A guest is made a
 * team member here too (designer or viewer, never straight to admin), which is what takes a paid team
 * seat; the API refuses it, with the plan's sentence, when no seat is free.
 */
import { useCallback, useEffect, useState } from 'react';

import { dayWords } from '../../lib/plans';
import { initialOf } from '../../lib/settings-studio';
import { ActivityFeed } from '../ActivityFeed';
import { Card, Pill, Row, Said, Unread, getJson, send, useLoad, type Load } from './parts';

interface Person { userId: string; name: string | null; email: string; role: string; verified: boolean }
interface Invitation { id: string; email: string; projectRole: string; production: string | null; expiresAt: string; expired: boolean }
interface Member { id: string; displayName: string; role: string }

/** The production roles an invitation can carry, with the account kind each signs up as (routes/invitations.ts). Cast is invited from a character. */
const INVITE_AS: readonly { key: string; label: string; persona: string }[] = [
  { key: 'designer', label: 'Designer', persona: 'designer' },
  { key: 'assistant', label: 'Assistant designer', persona: 'designer' },
  { key: 'director', label: 'Director', persona: 'director' },
  { key: 'producer', label: 'Producer', persona: 'production' },
  { key: 'crew', label: 'Crew', persona: 'crew' },
  { key: 'production_house', label: 'Production house', persona: 'production' },
];

const ROLE_WORDS: Readonly<Record<string, string>> = { owner: 'Owner', admin: 'Admin', designer: 'Designer', viewer: 'Viewer', guest: 'Guest' };
const roleWord = (r: string): string => ROLE_WORDS[r] ?? r;

export function Team({ role, studio, production }: { role: string; studio: string; production: { id: string; title: string } | null }): React.ReactElement {
  const controls = role === 'owner' || role === 'admin';
  return (
    <div data-testid="s7set-team">
      {/* His order: Members, then Invite someone, then Roles; what the control room adds sits between and after. */}
      {controls ? <People role={role} studio={studio} invite={<Invite production={production} />} /> : <Members />}
      {!controls && role === 'designer' ? <Invite production={production} /> : null}
      <Card title="Roles" testid="s7set-roles">
        <Row label="Owner" desc="Everything an admin does, and hands the studio over or closes it" />
        <Row label="Admin" desc="Members and their roles, plan and billing, exports and the studio’s services" />
        <Row label="Designer" desc="Works on the productions: scripts, characters, looks and budgets; invites people to a production" />
        <Row label="Viewer" desc="Sees the studio’s work" />
        <Row label="Guest" desc="One production, from an invitation" />
      </Card>
      {controls ? (
        <>
          <h4 className="sv-st-h">Activity</h4>
          <div className="sv-st-card s7set-feed" data-testid="ops-activity"><ActivityFeed /></div>
        </>
      ) : null}
    </div>
  );
}

/** Who is in the studio, for a member who does not run it: names and roles, never e-mails. */
function Members(): React.ReactElement {
  const [load] = useLoad<Member[]>('/api/org/members');
  return (
    <Card title={load.state === 'ok' ? `Members · ${load.value.length}` : 'Members'} testid="s7set-members">
      {load.state !== 'ok' ? <div className="sv-st-row"><Unread load={load} /></div> : load.value.map((m) => (
        <div key={m.id} className="sv-st-row" data-testid="s7set-member" data-member={m.id}>
          <div className="sv-st-mem"><span className="sv-av">{initialOf(m.displayName, '')}</span><div><b>{m.displayName}</b></div></div>
          <div className="sv-st-c"><Pill>{roleWord(m.role)}</Pill></div>
        </div>
      ))}
    </Card>
  );
}

/** The control room's People, in his member rows. */
function People({ role, studio, invite }: { role: string; studio: string; invite: React.ReactNode }): React.ReactElement {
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
  const list = people.state === 'ok' ? people.value.people : [];
  return (
    <div data-testid="ops-people">
      {problem === null ? null : <p className="s7set-said s7set-bad" role="alert" data-testid="ops-people-problem">{problem}</p>}
      {done === null ? null : <p className="s7set-said" role="status" data-testid="ops-people-done">{done}</p>}
      <Card title={people.state === 'ok' ? `Members · ${list.length}` : 'Members'}>
        {people.state !== 'ok' ? <div className="sv-st-row"><Unread load={people} /></div> : list.map((p) => {
          const you = people.state === 'ok' && p.userId === people.value.you;
          const fixed = p.role === 'owner' || you;
          return (
            <div key={p.userId} className="sv-st-row" data-testid="ops-person" data-person={p.userId}>
              <div className="sv-st-mem">
                <span className="sv-av">{initialOf(p.name, p.email)}</span>
                <div><b>{p.name ?? p.email}{you ? ' (you)' : ''}</b><small>{p.email}{p.verified ? '' : ' · e-mail not confirmed'}</small></div>
              </div>
              <div className="sv-st-c">
                {fixed ? <Pill testid="ops-person-role">{roleWord(p.role)}</Pill> : p.role === 'guest' ? (
                  <select className="sv-st-in sv-sm" value="guest" aria-label={`Make ${p.name ?? p.email} a team member`} data-testid="ops-person-make-member"
                    onChange={(e) => { void act(`/api/org/people/${encodeURIComponent(p.userId)}/role`, 'PUT', { role: e.target.value }, 'Made a team member. They now take a team seat.'); }}>
                    <option value="guest">{roleWord('guest')} · one production</option>
                    <option value="designer">Make a designer</option>
                    <option value="viewer">Make a viewer</option>
                  </select>
                ) : (
                  <select className="sv-st-in sv-sm" value={p.role} aria-label={`Role of ${p.name ?? p.email}`} data-testid="ops-person-role-select"
                    onChange={(e) => { void act(`/api/org/people/${encodeURIComponent(p.userId)}/role`, 'PUT', { role: e.target.value }, 'Role changed.'); }}>
                    {['admin', 'designer', 'viewer'].map((r) => <option key={r} value={r}>{roleWord(r)}</option>)}
                  </select>
                )}
                {p.role === 'owner' || you ? null : removing === p.userId ? (
                  <>
                    <input className="sv-st-in sv-sm" value={typed} placeholder={`Type “${studio}”`} aria-label={`Type “${studio}” to remove them`} onChange={(e) => setTyped(e.target.value)} data-testid="ops-remove-confirm" />
                    <button type="button" className="sv-btn sv-dgb sv-sm" data-testid="ops-remove-go" onClick={() => {
                      void act(`/api/org/people/${encodeURIComponent(p.userId)}?confirm=${encodeURIComponent(typed)}`, 'DELETE', undefined, 'Removed. Their sessions in this studio have ended.');
                      setRemoving(null); setTyped('');
                    }}>Remove</button>
                    <button type="button" className="sv-btn sv-gh sv-sm" onClick={() => { setRemoving(null); setTyped(''); }}>Keep</button>
                  </>
                ) : (
                  <button type="button" className="sv-st-a s7set-link" data-testid="ops-remove" onClick={() => { setRemoving(p.userId); setTyped(''); }}>Remove</button>
                )}
              </div>
            </div>
          );
        })}
      </Card>

      {invite}

      <Card title="Invitations waiting">
        {invites.state !== 'ok' ? <div className="sv-st-row"><Unread load={invites} /></div> : invites.value.invitations.length === 0 ? (
          <Row label="No invitation is waiting" testid="ops-invitations-none" />
        ) : invites.value.invitations.map((i) => (
          <Row key={i.id} label={i.email} testid="ops-invitation" data={{ 'data-invitation': i.id }}
            desc={`${i.projectRole}${i.production === null ? '' : ` on ${i.production}`} · ${i.expired ? 'expired' : `link works until ${dayWords(i.expiresAt)}`}`}>
            <button type="button" className="sv-btn sv-gh sv-sm" data-testid="ops-invitation-resend" onClick={() => { void act(`/api/org/invitations/${encodeURIComponent(i.id)}/resend`, 'POST', {}, 'Sent again, with a new link.'); }}>Resend</button>
            <button type="button" className="sv-st-a s7set-link" data-testid="ops-invitation-revoke" onClick={() => { void act(`/api/org/invitations/${encodeURIComponent(i.id)}`, 'DELETE', undefined, 'Revoked.'); }}>Revoke</button>
          </Row>
        ))}
      </Card>

      {role !== 'owner' || people.state !== 'ok' ? null : (
        <Card title="Hand the studio over">
          {pending !== null ? (
            <Row label={`Offered to ${pending.to}`} desc={`The link works until ${dayWords(pending.expiresAt)}.`} testid="ops-handover-pending">
              <button type="button" className="sv-btn sv-gh sv-sm" onClick={() => { void act('/api/org/ownership', 'DELETE', undefined, 'The hand-over was cancelled.'); }}>Cancel the offer</button>
            </Row>
          ) : (
            <Row label="New owner" desc="They become the owner when they accept from the mail, and you become an admin.">
              <select className="sv-st-in sv-sm" value={heir} aria-label="New owner" onChange={(e) => setHeir(e.target.value)} data-testid="ops-handover-to">
                <option value="">Choose a member</option>
                {list.filter((p) => p.role !== 'owner' && p.role !== 'guest').map((p) => <option key={p.userId} value={p.userId}>{p.name ?? p.email}</option>)}
              </select>
              <input className="sv-st-in sv-sm" value={heirTyped} placeholder={`Type “${studio}”`} aria-label={`Type “${studio}” to confirm`} onChange={(e) => setHeirTyped(e.target.value)} data-testid="ops-handover-confirm" />
              <button type="button" className="sv-btn sv-gh sv-sm" data-testid="ops-handover-go" disabled={heir === ''}
                onClick={() => { void act('/api/org/ownership', 'POST', { userId: heir, confirm: heirTyped }, 'Offered. They become the owner when they accept from the mail.'); setHeirTyped(''); }}>Offer the studio</button>
            </Row>
          )}
        </Card>
      )}
    </div>
  );
}

/** His "Invite someone": the e-mail and the role, sent as an invitation to the production in hand. */
function Invite({ production }: { production: { id: string; title: string } | null }): React.ReactElement {
  const [email, setEmail] = useState('');
  const [as, setAs] = useState(INVITE_AS[0]?.key ?? 'designer');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  if (production === null) {
    return <Card title="Invite someone"><Row label="E-mail and role" desc="Open a production first: an invitation is to one production." testid="s7set-invite-none" /></Card>;
  }
  const send_ = async (): Promise<void> => {
    const role = INVITE_AS.find((r) => r.key === as);
    if (role === undefined) return;
    setBusy(true);
    const r = await send(`/api/project-records/${encodeURIComponent(production.id)}/invitations`, 'POST', { email: email.trim(), persona: role.persona, projectRole: role.key });
    setBusy(false);
    setSaid(r.ok ? { ok: true, text: `Invitation sent to ${email.trim()}. The link works for fourteen days.` } : { ok: false, text: r.error ?? 'Not sent.' });
    if (r.ok) setEmail('');
  };
  return (
    <div data-testid="s7set-invite">
      <Card title="Invite someone" extra={<Said said={said} testid="s7set-invite-said" />}>
        <Row label="E-mail and role" desc={`They join ${production.title} once they accept`}>
          <input className="sv-st-in s7set-w200" type="email" value={email} placeholder="name@company.com" aria-label="E-mail to invite" onChange={(e) => { setEmail(e.target.value); setSaid(null); }} data-testid="s7set-invite-email" />
          <select className="sv-st-in sv-sm" value={as} aria-label="Their role on the production" onChange={(e) => setAs(e.target.value)} data-testid="s7set-invite-role">
            {INVITE_AS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
          <button type="button" className="sv-btn sv-sm" disabled={busy || email.trim() === ''} onClick={() => { void send_(); }} data-testid="s7set-invite-send">{busy ? 'Sending…' : 'Send invite'}</button>
        </Row>
      </Card>
    </div>
  );
}
