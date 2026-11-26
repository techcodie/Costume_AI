'use client';

/**
 * THE DISCUSSION ROOM (preview36 layer 29 `renderRoom`): groups for one
 * production, each a thread of messages and shared pictures that can be
 * approved, rejected and commented on.
 *
 * ON THE SERVER since Update 5, Prompt 7 (`/v1/discussion`): a message reaches
 * the group — members with an account see it at once (live) and on their bell;
 * a member known only by email is mailed, and a reply comes back to the author.
 * A picture's decisions are a record of who and when, the newest its state.
 *
 * AS THE TEACHER DREW IT (26 November 2026). The room OPENS ON "Create New
 * Group" for whoever can make one: the group's name, the design's five group
 * types, Quick add, and the people as cards with a search and Select All.
 * Beside it, the groups, newest activity first, each with its type's picture,
 * its members, how long since anybody wrote there and how many messages the
 * reader has not read (0140; opening a group reads it). A guest, who cannot
 * make a group, opens on the list.
 *
 * The people a group can hold are the studio's members and this production's
 * guests (by account), the production's team as its setup keeps it, and the
 * studio's tailoring workshops (by email). Every row is keyed on its id; a
 * field is never keyed on what is typed in it.
 */
import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';

import { uploadFile } from '../lib/files';
import { GROUP_TYPES, QUICK_SETS, agoLabel, whenLabel, type GroupKind, type PersonKind } from '../lib/discussion';
import { useEvents } from '../lib/use-events';
import { KeptRoomsImport } from './KeptRoomsImport';
import { initials } from './Monogram';
import { RecordNote } from './RecordNote';
import { FluentIcon, type FluentName } from './FluentIcon';
import { ServerImage } from './ServerMedia';
import { hrefFor } from '../lib/entities';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

interface Member { id: string; userId: string | null; email: string | null; displayName: string; kind: string }
interface Group { id: string; name: string; kind: string; createdAt: string; members: Member[]; lastMessageAt: string | null; unread: number }
interface Person { key: string; userId: string | null; email: string | null; name: string; role: string; kind: PersonKind }
interface Decision { id: string; state: 'approved' | 'rejected' | 'cleared'; by: string; at: string }
interface Message { id: string; authorId: string; author: string; body: string; fileId: string; at: string; decisions: Decision[]; comments: { id: string; text: string; by: string; at: string }[] }
type View = { kind: 'none' } | { kind: 'new' } | { kind: 'group'; id: string };

/** Each group type's picture, in the list and on its tile in Create New Group. */
const KIND_ICON: Readonly<Record<string, FluentName>> = {
  scene: 'clapper-board', department: 'busts-in-silhouette', cast: 'star', costume: 'dress',
  director: 'movie-camera', producer: 'film-frames', tailors: 'thread', custom: 'speech-balloon',
};
/** Each Quick add chip's picture. */
const QUICK_ICON: Readonly<Record<PersonKind, FluentName>> = {
  costume: 'dress', direction: 'movie-camera', production: 'clapper-board', cast: 'star', tailors: 'scissors',
  team: 'busts-in-silhouette', you: 'busts-in-silhouette',
};

const memberKey = (m: { userId: string | null; email: string | null }): string => (m.userId !== null ? `user:${m.userId}` : `email:${m.email ?? ''}`);
const asMember = (p: Person) => ({ userId: p.userId, email: p.email, displayName: p.name, kind: p.kind });
/** When a group was last active: its newest message, else when it was made. */
const activeAt = (g: Group): string => g.lastMessageAt ?? g.createdAt;
/** A role as the design writes it: "owner" reads "Owner". */
const roleLabel = (role: string): string => `${role.slice(0, 1).toUpperCase()}${role.slice(1)}`;

/** One of the six tile tints, the same for the same person every time. */
function tintOf(key: string): string {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `var(--tile-${(h % 6) + 1})`;
}

async function api<T>(method: string, path: string, body?: unknown): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const r = await fetch(`/api/discussion/${path}`, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const answer = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: (answer as { error?: string }).error ?? `The studio answered ${r.status}.` };
    return { ok: true, value: answer as T };
  } catch {
    return { ok: false, error: 'The studio could not be reached.' };
  }
}

export function DiscussionRoom({ projectId, projectTitle, me, initialGroup = null, canMakeGroups = true, otherProductions = 'menu-bar' }: {
  projectId: string;
  projectTitle: string;
  me: { userId: string; name: string };
  initialGroup?: string | null;
  /** False for a guest or a viewer, whom the API refuses a new group: "+ New Group" is then not offered (preview36 completion). */
  canMakeGroups?: boolean;
  /**
   * Where another production's groups are reached from, so the notice says what this person can actually do
   * (before the deploy, 23 November 2026): the Menu bar's production switch (a studio member — the default),
   * the row of their productions above the room (a guest on more than one), or nowhere here (a guest on one).
   */
  otherProductions?: 'menu-bar' | 'listed-above' | 'none';
}): React.ReactElement {
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [groups, setGroups] = useState<Group[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  // The teacher's design: the room opens on Create New Group for whoever can make one; a notification's link opens its group.
  const [view, setView] = useState<View>(initialGroup !== null ? { kind: 'group', id: initialGroup } : canMakeGroups ? { kind: 'new' } : { kind: 'none' });
  const [problem, setProblem] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [query, setQuery] = useState('');
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const r = await api<{ groups: Group[]; people: Person[] }>('GET', `projects/${encodeURIComponent(projectId)}`);
    if (!r.ok) { setState('unavailable'); return; }
    setGroups(r.value.groups); setPeople(r.value.people); setNow(Date.now()); setState('ready');
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);
  // "2h ago" stays true while the page is open.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  // Somebody else's change, at once: the group list and the open thread read again.
  useEvents(['discussion'], () => { void load(); setTick((t) => t + 1); });
  // The open thread read through its newest message: that group has nothing unread.
  const markRead = useCallback((id: string) => setGroups((gs) => gs.map((g) => (g.id === id ? { ...g, unread: 0 } : g))), []);

  const open = view.kind === 'group' ? groups.find((g) => g.id === view.id) : undefined;
  const meKey = `user:${me.userId}`;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .filter((g) => q === '' || g.name.toLowerCase().includes(q))
      .sort((a, b) => activeAt(b).localeCompare(activeAt(a)) || a.id.localeCompare(b.id));
  }, [groups, query]);

  return (
    <div className="room" data-testid="discussion">
      <RecordNote state={state} what="The groups" />
      <KeptRoomsImport projectId={projectId} onMoved={load} />
      {problem === null ? null : <p className="prj__note" role="alert" data-testid="room-problem">{problem}</p>}

      <div className="room__wrap">
        <aside className="room__side" aria-label="Groups">
          <div className="room__side-head">
            <h2 className="room__side-title"><FluentIcon name="busts-in-silhouette" size={24} /> Groups</h2>
            {canMakeGroups ? (
              <button type="button" className="button button--primary button--sm room__new" onClick={() => setView({ kind: 'new' })} disabled={state !== 'ready'} data-testid="room-new">
                + New Group
              </button>
            ) : null}
          </div>
          {state === 'ready' && groups.length > 0 ? (
            <label className="room__search">
              <SearchGlyph />
              <input type="search" className="room__search-input" aria-label="Search groups" placeholder="Search groups…" value={query}
                onChange={(e) => setQuery(e.target.value)} data-testid="room-search-groups" />
            </label>
          ) : null}
          {state === 'loading' ? <p className="room__hint" aria-live="polite">Reading the groups…</p> : state === 'unavailable' ? null : groups.length === 0 ? (
            <p className="room__hint" data-testid="room-no-groups">{canMakeGroups
              ? 'No groups yet. Start one for your costume team, the director, the cast or your tailors.'
              : 'No group includes you yet. The costume team adds you to the groups you are part of.'}</p>
          ) : shown.length === 0 ? (
            <p className="room__hint" data-testid="room-no-match">No group is called that.</p>
          ) : (
            <ul className="room__groups">
              {shown.map((g) => {
                const current = view.kind === 'group' && view.id === g.id;
                return (
                  <li key={g.id}>
                    <button type="button" className={`room__group${current ? ' is-on' : ''}`} aria-current={current ? 'true' : undefined}
                      onClick={() => setView({ kind: 'group', id: g.id })} data-testid="room-group" data-group={g.id} data-kind={g.kind}>
                      <span className="room__tile" aria-hidden="true"><FluentIcon name={KIND_ICON[g.kind] ?? 'speech-balloon'} size={30} /></span>
                      <span className="room__group-text">
                        <b>{g.name}</b>
                        <small><PersonGlyph /> {g.members.length} member{g.members.length === 1 ? '' : 's'}</small>
                      </span>
                      <span className="room__group-meta">
                        {current ? (
                          <span className="room__active" data-testid="room-group-active"><i aria-hidden="true" /> Active</span>
                        ) : (
                          <small className="room__when" data-testid="room-group-when">{g.lastMessageAt === null ? 'No messages yet' : agoLabel(g.lastMessageAt, now)}</small>
                        )}
                        {!current && g.unread > 0 ? (
                          <span className="room__unread" data-testid="room-group-unread">{g.unread}<span className="visually-hidden"> unread</span></span>
                        ) : null}
                      </span>
                      {current ? <span className="room__chev" aria-hidden="true">›</span> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className={`room__main${view.kind === 'new' ? ' room__main--new' : ''}`} aria-label={view.kind === 'new' ? 'Create New Group' : open?.name ?? 'Group'}>
          {view.kind === 'new' ? (
            state === 'loading' ? <p className="room__hint" aria-live="polite">Reading who can be added…</p> : state === 'unavailable' ? null : (
              <NewGroup people={people} meKey={meKey} onCancel={() => setView({ kind: 'none' })} onCreate={async (name, kind, picked) => {
                const r = await api<{ id: string }>('POST', `projects/${encodeURIComponent(projectId)}/groups`, { name, kind, members: picked.map(asMember) });
                if (!r.ok) { setProblem(r.error); return; }
                setProblem(null);
                await load();
                setView({ kind: 'group', id: r.value.id });
              }} />
            )
          ) : open === undefined ? (
            <p className="room__hint room__pick" data-testid="room-pick">{groups.length === 0 ? (canMakeGroups ? 'Start a group with + New Group.' : 'Nothing to show yet.') : 'Pick a group on the left.'}</p>
          ) : (
            <Thread key={open.id} group={open} people={people} meId={me.userId} tick={tick} onProblem={setProblem} onRead={markRead}
              onAddMember={async (p) => {
                const r = await api('PATCH', `groups/${open.id}`, { members: [...open.members.map((m) => ({ userId: m.userId, email: m.email, displayName: m.displayName, kind: m.kind })), asMember(p)] });
                if (!r.ok) setProblem(r.error); else { setProblem(null); await load(); }
              }} />
          )}
        </section>
      </div>
      {/* How a message reaches people, and whose groups these are — under the room, where preview36 keeps its screen clear. */}
      <p className="room__hint room__connected" data-testid="room-connected">
        A message reaches the group: members with an account see it here and on their bell, and anyone known only by
        email is mailed it. These are the groups for <b>{projectTitle}</b>
        {otherProductions === 'menu-bar' ? <>; switch production in the bar above for another&rsquo;s.</>
          : otherProductions === 'listed-above' ? <>; choose another of your productions above for its groups.</> : '.'}
      </p>
      {/* Who a group can include: for those who make groups — a guest's token cannot open the production's profile. */}
      {canMakeGroups ? <p className="room__hint">The team here is the one kept on <Link href={hrefFor('production', projectId)}>the production&rsquo;s profile</Link>, with its emails.</p> : null}
    </div>
  );
}

function NewGroup({ people, meKey, onCancel, onCreate }: {
  people: Person[]; meKey: string; onCancel: () => void; onCreate: (name: string, kind: GroupKind, picked: Person[]) => Promise<void>;
}): React.ReactElement {
  const [name, setName] = useState('');
  // The design opens with Project / Scene chosen.
  const [kind, setKind] = useState<GroupKind>('scene');
  const [picked, setPicked] = useState<string[]>([]);
  const [find, setFind] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = { type: useId(), quick: useId(), members: useId() };
  const others = people.filter((p) => p.key !== meKey);
  const reachable = (p: Person): boolean => p.userId !== null || (p.email !== null && p.email !== '');
  const ofKind = (k: PersonKind): string[] => others.filter((p) => p.kind === k && reachable(p)).map((p) => p.key);
  const toggleSet = (k: PersonKind): void => {
    const keys = ofKind(k);
    const all = keys.every((key) => picked.includes(key));
    setPicked(all ? picked.filter((key) => !keys.includes(key)) : [...new Set([...picked, ...keys])]);
  };
  const q = find.trim().toLowerCase();
  const visible = q === '' ? others : others.filter((p) => p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q));
  // Select All: everyone shown who could be reached, so a search narrows it.
  const selectable = visible.filter(reachable).map((p) => p.key);
  const allShown = selectable.length > 0 && selectable.every((key) => picked.includes(key));

  return (
    <div className="room__form" data-testid="room-new-form">
      <div className="room__form-body">
        <header className="room__form-head">
          <span className="room__form-icon" aria-hidden="true"><FluentIcon name="busts-in-silhouette" size={30} /></span>
          <div>
            <h3 className="room__title room__title--big">Create New Group</h3>
            <p className="room__hint">Pick the people this group is for. Anyone on the production can be added later too.</p>
          </div>
        </header>

        <div className="room__card room__setup">
          <label className="room__field">
            <span className="room__label">Group Name <span className="room__req" aria-hidden="true">*</span></span>
            <input className="phx__input" value={name} placeholder="e.g. Star Cast – Ball Sequence" aria-required="true"
              onChange={(e) => setName(e.target.value)} data-testid="room-new-name" />
          </label>
          <div className="room__types">
            <span className="room__label" id={ids.type}>Group Type</span>
            <div className="room__type-row" role="group" aria-labelledby={ids.type}>
              {GROUP_TYPES.map((t) => (
                <button key={t.kind} type="button" className={`room__type${kind === t.kind ? ' is-on' : ''}`} aria-pressed={kind === t.kind}
                  onClick={() => setKind(t.kind)} data-testid="room-new-type" data-kind={t.kind}>
                  {t.kind === 'custom' ? <span className="room__type-dots" aria-hidden="true">•••</span> : <FluentIcon name={KIND_ICON[t.kind] ?? 'speech-balloon'} size={26} />}
                  <span>{t.label}</span>
                  {kind === t.kind ? <span className="room__type-check" aria-hidden="true">✓</span> : null}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="room__quick" role="group" aria-labelledby={ids.quick}>
          <span className="room__label" id={ids.quick}>Quick Add</span>
          {QUICK_SETS.map((s) => {
            const keys = ofKind(s.kind);
            const all = keys.length > 0 && keys.every((key) => picked.includes(key));
            return (
              <button key={s.kind} type="button" className={`room__chip${all ? ' is-on' : ''}`} aria-pressed={all} disabled={keys.length === 0}
                title={keys.length === 0 ? `Nobody reachable on this production is in “${s.label}” yet` : undefined} onClick={() => toggleSet(s.kind)} data-testid={`room-quick-${s.kind}`}>
                <FluentIcon name={QUICK_ICON[s.kind]} size={18} />
                {s.label}
              </button>
            );
          })}
        </div>

        <div className="room__card">
          <div className="room__members-head">
            <h4 className="room__label room__label--big" id={ids.members}>Select Members</h4>
            {others.length === 0 ? null : (
              <>
                <label className="room__search room__search--people">
                  <SearchGlyph />
                  <input type="search" className="room__search-input" aria-label="Search people" placeholder="Search people…" value={find}
                    onChange={(e) => setFind(e.target.value)} data-testid="room-search-people" />
                </label>
                <label className="room__all">
                  <input type="checkbox" checked={allShown} disabled={selectable.length === 0} data-testid="room-select-all"
                    onChange={() => setPicked(allShown ? picked.filter((key) => !selectable.includes(key)) : [...new Set([...picked, ...selectable])])} />
                  Select All
                </label>
              </>
            )}
          </div>
          {others.length === 0 ? (
            <p className="room__hint" data-testid="room-nobody">Nobody else is on this production yet. Add its team, with their emails, in the setup.</p>
          ) : visible.length === 0 ? (
            <p className="room__hint" data-testid="room-no-person">Nobody here is called that.</p>
          ) : (
            <ul className="room__pick-list" aria-labelledby={ids.members}>
              {visible.map((p) => {
                const on = picked.includes(p.key);
                return (
                  <li key={p.key}>
                    <label className={`room__person${on ? ' is-on' : ''}${reachable(p) ? '' : ' is-off'}`}>
                      <input type="checkbox" checked={on} disabled={!reachable(p)}
                        onChange={(e) => setPicked(e.target.checked ? [...picked, p.key] : picked.filter((key) => key !== p.key))} data-testid="room-new-person" data-person={p.key} />
                      <span className="room__face" style={{ background: tintOf(p.key) }} aria-hidden="true">{initials(p.name)}</span>
                      <span className="room__person-text">
                        <b>{p.name}{p.role === 'owner' ? <Crown /> : null}</b>
                        <small>{roleLabel(p.role)}{reachable(p) ? '' : p.key.startsWith('vendor:')
                          ? ' — no email kept for this workshop, so nothing could reach them'
                          : ' — no email in the setup, so nothing could reach them'}</small>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
        <div className="room__form-acts">
          <button type="button" className="button button--primary room__create" disabled={busy} data-testid="room-create" onClick={() => {
            if (name.trim() === '') { setError('Name the group.'); return; }
            if (picked.length === 0) { setError('Pick at least one person.'); return; }
            setBusy(true);
            void onCreate(name.trim(), kind, others.filter((p) => picked.includes(p.key))).finally(() => setBusy(false));
          }}>
            <FluentIcon name="busts-in-silhouette" size={20} />
            Create Group ({picked.length + 1})
          </button>
          <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
        </div>
      </div>
      <RoomArt />
    </div>
  );
}

function Thread({ group, people, meId, tick, onAddMember, onProblem, onRead }: {
  group: Group; people: Person[]; meId: string; tick: number; onAddMember: (p: Person) => Promise<void>; onProblem: (p: string | null) => void;
  /** Told once the server has kept this group as read through the newest message shown. */
  onRead: (groupId: string) => void;
}): React.ReactElement {
  const [messages, setMessages] = useState<Message[] | null | 'unread'>(null);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState('');
  const [picture, setPicture] = useState<{ fileId: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const inGroup = new Set(group.members.map(memberKey));
  const addable = people.filter((p) => !inGroup.has(p.userId !== null ? `user:${p.userId}` : `email:${p.email ?? ''}`) && (p.userId !== null || (p.email ?? '') !== ''));

  const load = useCallback(async () => {
    const r = await api<{ messages: Message[] }>('GET', `groups/${group.id}/messages`);
    if (!r.ok) { setMessages('unread'); return; }
    setMessages([...r.value.messages].reverse());
    // What this screen now shows is read (0140), through the newest message it was sent — the route's first, as it
    // pages newest first by (created_at, id) — named by its id, so the server keeps that message's own time.
    const newest = r.value.messages[0];
    if (newest !== undefined) {
      const done = await api<{ unread: number }>('POST', `groups/${group.id}/read`, { messageId: newest.id });
      if (done.ok) onRead(group.id);
    }
  }, [group.id, onRead]);
  useEffect(() => { void load(); }, [load, tick]);

  const post = async (): Promise<void> => {
    if ((text.trim() === '' && picture === null) || sending) return;
    setSending(true);
    const r = await api('POST', `groups/${group.id}/messages`, { body: text.trim(), fileId: picture?.fileId ?? '' });
    setSending(false);
    if (!r.ok) { onProblem(`Not sent: ${r.error}`); return; }
    onProblem(null); setText(''); setPicture(null);
    await load();
  };

  return (
    <div className="room__thread" data-testid="room-thread" data-group={group.id}>
      <header className="room__head">
        <div className="room__head-text">
          <h3 className="room__title">{group.name}</h3>
          <ul className="room__members" aria-label="Members">
            {group.members.map((m) => (
              <li key={m.id} data-testid="room-member" data-person={memberKey(m)}>
                {m.userId === meId ? 'You' : m.displayName}{m.userId === null ? ' (by email)' : ''}
              </li>
            ))}
          </ul>
        </div>
        {addable.length === 0 ? null : (
          <div className="room__add">
            <select className="phx__input" aria-label="Add a member" value={adding} onChange={(e) => setAdding(e.target.value)} data-testid="room-add-member">
              <option value="">+ Add a member…</option>
              {addable.map((p) => <option key={p.key} value={p.key}>{p.name} — {p.role}</option>)}
            </select>
            <button type="button" className="button button--ghost button--sm" disabled={adding === ''} data-testid="room-add" onClick={() => {
              const p = people.find((x) => x.key === adding);
              if (p !== undefined) void onAddMember(p);
              setAdding('');
            }}>Add</button>
          </div>
        )}
      </header>

      {messages === null ? <p className="room__hint" aria-live="polite">Reading the messages…</p>
        : messages === 'unread' ? <p className="prj__note" role="alert" data-testid="room-messages-unread">The messages could not be read. Refresh to try again.</p>
          : messages.length === 0 ? <p className="room__hint" data-testid="room-empty">No messages yet.</p> : (
            <ol className="room__messages">
              {messages.map((m) => <MessageView key={m.id} m={m} mine={m.authorId === meId} onChanged={load} onProblem={onProblem} />)}
            </ol>
          )}

      <div className="room__compose">
        <label className="button button--ghost button--sm room__attach">
          {uploading ? 'Uploading…' : 'Attach a picture'}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" data-testid="room-attach" disabled={uploading} onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f === undefined) return;
            if (f.size > MAX_IMAGE_BYTES) { onProblem('That picture is over 10 MB; pictures are kept up to 10 MB.'); return; }
            setUploading(true);
            void uploadFile(f, { kind: 'picture' }).then((up) => {
              setUploading(false);
              if (!up.ok) onProblem(`The picture was not uploaded: ${up.error}`); else { onProblem(null); setPicture({ fileId: up.file.id, name: f.name }); }
            });
          }} />
        </label>
        <input className="phx__input" aria-label={`Message ${group.name}`} placeholder={picture === null ? `Message ${group.name}` : 'A caption for the picture'}
          value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void post(); }} data-testid="room-text" />
        <button type="button" className="button button--primary button--sm" onClick={() => { void post(); }} disabled={(text.trim() === '' && picture === null) || sending || uploading} data-testid="room-send">
          {sending ? 'Sending…' : 'Send'}
        </button>
      </div>
      {picture === null ? null : (
        <p className="room__hint" data-testid="room-picture-ready">Picture ready: {picture.name}. <button type="button" className="room__link" onClick={() => setPicture(null)}>Remove</button></p>
      )}
      <p className="room__hint" data-testid="room-send-note">Members with an account see it here and on their bell; anyone in the group by email is mailed it.</p>
    </div>
  );
}

function MessageView({ m, mine, onChanged, onProblem }: { m: Message; mine: boolean; onChanged: () => Promise<void>; onProblem: (p: string | null) => void }): React.ReactElement {
  const [comment, setComment] = useState('');
  const latest = m.decisions.at(-1);
  const state = latest === undefined || latest.state === 'cleared' ? 'awaiting' : latest.state;
  const act = async (path: string, body: unknown): Promise<void> => {
    const r = await api('POST', `messages/${m.id}/${path}`, body);
    if (!r.ok) onProblem(r.error); else { onProblem(null); await onChanged(); }
  };
  return (
    <li className={`room__msg${mine ? ' is-mine' : ''}`} data-testid="room-message" data-message={m.id}>
      <div className="room__bubble">
        <div className="room__who"><b>{mine ? 'You' : m.author}</b> <small>{whenLabel(m.at)}</small></div>
        {m.body === '' ? null : <p className="room__text">{m.body}</p>}
        {m.fileId === '' ? null : (
          <div className="room__picture">
            <ServerImage fileId={m.fileId} alt={m.body !== '' ? m.body : 'A shared picture'} className="room__img" />
            <div className="room__review">
              <span className={`room__state is-${state}`} data-testid="room-review-state">
                {state === 'awaiting' || latest === undefined ? 'Awaiting review' : `${state === 'approved' ? 'Approved' : 'Rejected'} by ${latest.by} · ${whenLabel(latest.at)}`}
              </span>
              <button type="button" className={`room__chip${state === 'approved' ? ' is-on' : ''}`} aria-pressed={state === 'approved'}
                onClick={() => { void act('decisions', { state: state === 'approved' ? 'cleared' : 'approved' }); }} data-testid="room-approve">Approve</button>
              <button type="button" className={`room__chip${state === 'rejected' ? ' is-on is-bad' : ''}`} aria-pressed={state === 'rejected'}
                onClick={() => { void act('decisions', { state: state === 'rejected' ? 'cleared' : 'rejected' }); }} data-testid="room-reject">Reject</button>
            </div>
            {m.decisions.length === 0 ? null : (
              <ol className="room__record" aria-label="Decisions" data-testid="room-decisions">
                {m.decisions.map((d) => <li key={d.id}>{d.by} {d.state === 'cleared' ? 'cleared the decision' : d.state} · {whenLabel(d.at)}</li>)}
              </ol>
            )}
            <ol className="room__comments" aria-label="Comments">
              {m.comments.map((c) => <li key={c.id} data-testid="room-comment" data-comment={c.id}><b>{c.by}</b> {c.text}</li>)}
            </ol>
            <div className="room__comment">
              <input className="phx__input" aria-label="Comment on this picture" placeholder="Comment on this picture" value={comment}
                onChange={(e) => setComment(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && comment.trim() !== '') { void act('comments', { body: comment.trim() }); setComment(''); } }} data-testid="room-comment-text" />
              <button type="button" className="button button--ghost button--sm" disabled={comment.trim() === ''} data-testid="room-comment-post"
                onClick={() => { void act('comments', { body: comment.trim() }); setComment(''); }}>Comment</button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

/* ── the design's small drawings: decoration only, so each is hidden from assistive technology ── */

function SearchGlyph(): React.ReactElement {
  return (
    <svg className="room__glyph" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
      <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10.4 10.4 L14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function PersonGlyph(): React.ReactElement {
  return (
    <svg className="room__glyph room__glyph--small" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false">
      <circle cx="8" cy="5" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M2.5 14.5 C3 10.8 5.2 9.4 8 9.4 C10.8 9.4 13 10.8 13.5 14.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

/** The owner's crown, beside the name; the role under it says "Owner" in words. */
function Crown(): React.ReactElement {
  return (
    <svg className="room__crown" viewBox="0 0 16 12" width="14" height="11" aria-hidden="true" focusable="false">
      <path d="M1 3.5 L4.5 6.5 L8 1 L11.5 6.5 L15 3.5 L13.5 11 H2.5 Z" fill="var(--brand-gold)" stroke="var(--pill-gold-ink)" strokeWidth=".8" strokeLinejoin="round" />
    </svg>
  );
}

/** The design's corner picture: a dress form with its tape, and a clapperboard. Drawn, not a photograph. */
function RoomArt(): React.ReactElement {
  const tape = 'M84 54 C92 92 82 130 90 168 C94 184 93 198 89 212';
  return (
    <svg className="room__art" viewBox="0 0 210 310" aria-hidden="true" focusable="false">
      <path d="M100 196 V276" stroke="var(--ink-muted)" strokeWidth="4" strokeLinecap="round" />
      <path d="M100 276 L68 298 M100 276 L132 298 M100 276 V300" stroke="var(--ink-muted)" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="100" cy="30" r="7" fill="var(--brand-gold)" />
      <rect x="95" y="36" width="10" height="14" rx="3" fill="var(--ink-muted)" />
      <path d="M72 52 C84 47 116 47 128 52 C142 58 146 80 140 100 C134 118 128 128 130 144 C132 162 142 178 138 198 L62 198 C58 178 68 162 70 144 C72 128 66 118 60 100 C54 80 58 58 72 52 Z"
        fill="var(--card)" stroke="var(--rule-strong)" strokeWidth="2" />
      <path d={tape} fill="none" stroke="var(--brand-gold)" strokeWidth="6" strokeLinecap="round" />
      <path d={tape} fill="none" stroke="var(--ink)" strokeWidth="6" strokeDasharray="1 7" opacity=".3" />
      <g transform="translate(100 222) rotate(-8)">
        <rect x="0" y="16" width="104" height="62" rx="4" fill="var(--ink)" />
        <g transform="rotate(-12 0 16)">
          <rect x="0" y="2" width="104" height="14" rx="2" fill="var(--ink)" />
          <path d="M12 2 L22 16 M36 2 L46 16 M60 2 L70 16 M84 2 L94 16" stroke="var(--card)" strokeWidth="7" />
        </g>
        <text x="52" y="42" textAnchor="middle" fill="var(--card)" fontSize="11" fontStyle="italic" letterSpacing="1">COSTUME</text>
        <text x="52" y="60" textAnchor="middle" fill="var(--card)" fontSize="11" fontStyle="italic" letterSpacing="1">DISCUSSION</text>
      </g>
    </svg>
  );
}
