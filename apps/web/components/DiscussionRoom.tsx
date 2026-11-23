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
 * The people a group can hold are the studio's members (by account) and the
 * production's team as its setup keeps it (by email). Every row is keyed on
 * its id; a field is never keyed on what is typed in it.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { uploadFile } from '../lib/files';
import { QUICK_SETS, whenLabel, type PersonKind } from '../lib/discussion';
import { useEvents } from '../lib/use-events';
import { KeptRoomsImport } from './KeptRoomsImport';
import { initials } from './Monogram';
import { RecordNote } from './RecordNote';
import { SectionHead } from './SectionHead';
import { FluentIcon } from './FluentIcon';
import { ServerImage } from './ServerMedia';
import { hrefFor } from '../lib/entities';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

interface Member { id: string; userId: string | null; email: string | null; displayName: string; kind: string }
interface Group { id: string; name: string; kind: string; createdAt: string; members: Member[] }
interface Person { key: string; userId: string | null; email: string | null; name: string; role: string; kind: PersonKind }
interface Decision { id: string; state: 'approved' | 'rejected' | 'cleared'; by: string; at: string }
interface Message { id: string; authorId: string; author: string; body: string; fileId: string; at: string; decisions: Decision[]; comments: { id: string; text: string; by: string; at: string }[] }
type View = { kind: 'none' } | { kind: 'new' } | { kind: 'group'; id: string };

const memberKey = (m: { userId: string | null; email: string | null }): string => (m.userId !== null ? `user:${m.userId}` : `email:${m.email ?? ''}`);
const asMember = (p: Person) => ({ userId: p.userId, email: p.email, displayName: p.name, kind: p.kind });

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
  /** False for a guest or a viewer, whom the API refuses a new group: "+ New" is then not offered (preview36 completion). */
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
  const [view, setView] = useState<View>(initialGroup === null ? { kind: 'none' } : { kind: 'group', id: initialGroup });
  const [problem, setProblem] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    const r = await api<{ groups: Group[]; people: Person[] }>('GET', `projects/${encodeURIComponent(projectId)}`);
    if (!r.ok) { setState('unavailable'); return; }
    setGroups(r.value.groups); setPeople(r.value.people); setState('ready');
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);
  // Somebody else's change, at once: the group list and the open thread read again.
  useEvents(['discussion'], () => { void load(); setTick((t) => t + 1); });

  const open = view.kind === 'group' ? groups.find((g) => g.id === view.id) : undefined;
  const meKey = `user:${me.userId}`;

  return (
    <div className="room" data-testid="discussion">
      <RecordNote state={state} what="The groups" />
      <KeptRoomsImport projectId={projectId} onMoved={load} />
      <SectionHead title="Discussion room" testid="room-head" icon={<FluentIcon name="speech-balloon" size={22} />}
        line="Make groups with your team, director, producer or star cast. Share images — everyone can comment, approve or reject." />
      {problem === null ? null : <p className="prj__note" role="alert" data-testid="room-problem">{problem}</p>}

      <div className="room__wrap">
        <aside className="room__side" aria-label="Groups">
          <div className="room__side-head">
            <b>Groups</b>
            {canMakeGroups ? (
              <button type="button" className="button button--primary button--sm" onClick={() => setView({ kind: 'new' })} disabled={state !== 'ready'} data-testid="room-new">
                + New
              </button>
            ) : null}
          </div>
          {state === 'loading' ? <p className="room__hint" aria-live="polite">Reading the groups…</p> : state === 'unavailable' ? null : groups.length === 0 ? (
            <p className="room__hint" data-testid="room-no-groups">{canMakeGroups
              ? 'No groups yet. Start one for your costume team, the director, the cast or your tailors.'
              : 'No group includes you yet. The costume team adds you to the groups you are part of.'}</p>
          ) : (
            <ul className="room__groups">
              {groups.map((g) => {
                const current = view.kind === 'group' && view.id === g.id;
                return (
                  <li key={g.id}>
                    <button type="button" className={`room__group${current ? ' is-on' : ''}`} aria-current={current ? 'true' : undefined}
                      onClick={() => setView({ kind: 'group', id: g.id })} data-testid="room-group" data-group={g.id}>
                      <span className="room__av" aria-hidden="true">{initials(g.name)}</span>
                      <span className="room__group-text"><b>{g.name}</b><small>{g.members.length} member{g.members.length === 1 ? '' : 's'}</small></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className="room__main" aria-label={view.kind === 'new' ? 'New group' : open?.name ?? 'Group'}>
          {view.kind === 'new' ? (
            <NewGroup people={people} meKey={meKey} onCancel={() => setView({ kind: 'none' })} onCreate={async (name, picked) => {
              const r = await api<{ id: string }>('POST', `projects/${encodeURIComponent(projectId)}/groups`, { name, kind: 'custom', members: picked.map(asMember) });
              if (!r.ok) { setProblem(r.error); return; }
              setProblem(null);
              await load();
              setView({ kind: 'group', id: r.value.id });
            }} />
          ) : open === undefined ? (
            <p className="room__hint room__pick" data-testid="room-pick">{groups.length === 0 ? (canMakeGroups ? 'Start a group with + New.' : 'Nothing to show yet.') : 'Pick a group on the left.'}</p>
          ) : (
            <Thread key={open.id} group={open} people={people} meId={me.userId} tick={tick} onProblem={setProblem}
              onAddMember={async (p) => {
                const r = await api('PATCH', `groups/${open.id}`, { members: [...open.members.map((m) => ({ userId: m.userId, email: m.email, displayName: m.displayName, kind: m.kind })), asMember(p)] });
                if (!r.ok) setProblem(r.error); else { setProblem(null); await load(); }
              }} />
          )}
        </section>
      </div>
      {/* Who a group can include: for those who make groups — a guest's token cannot open the production's profile. */}
      {/* How a message reaches people, and whose groups these are — under the room, where preview36 keeps its screen clear. */}
      <p className="room__hint room__connected" data-testid="room-connected">
        A message reaches the group: members with an account see it here and on their bell, and anyone known only by
        email is mailed it. These are the groups for <b>{projectTitle}</b>
        {otherProductions === 'menu-bar' ? <>; switch production in the bar above for another&rsquo;s.</>
          : otherProductions === 'listed-above' ? <>; choose another of your productions above for its groups.</> : '.'}
      </p>
      {canMakeGroups ? <p className="room__hint">The team here is the one kept on <Link href={hrefFor('production', projectId)}>the production&rsquo;s profile</Link>, with its emails.</p> : null}
    </div>
  );
}

function NewGroup({ people, meKey, onCancel, onCreate }: {
  people: Person[]; meKey: string; onCancel: () => void; onCreate: (name: string, picked: Person[]) => Promise<void>;
}): React.ReactElement {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const others = people.filter((p) => p.key !== meKey);
  const reachable = (p: Person): boolean => p.userId !== null || (p.email !== null && p.email !== '');
  const ofKind = (kind: PersonKind): string[] => others.filter((p) => p.kind === kind && reachable(p)).map((p) => p.key);
  const toggleSet = (kind: PersonKind): void => {
    const keys = ofKind(kind);
    const all = keys.every((k) => picked.includes(k));
    setPicked(all ? picked.filter((k) => !keys.includes(k)) : [...new Set([...picked, ...keys])]);
  };
  return (
    <div className="room__form" data-testid="room-new-form">
      <h3 className="room__title">New group</h3>
      <p className="room__hint">Pick the people this group is for. Anyone on the production can be added later too.</p>
      <label className="room__field"><span>Group name</span>
        <input className="phx__input" value={name} placeholder="Star cast — ball sequence" onChange={(e) => setName(e.target.value)} data-testid="room-new-name" /></label>
      <div className="room__quick" role="group" aria-label="Quick add">
        <span className="room__hint">Quick add:</span>
        {QUICK_SETS.map((s) => {
          const keys = ofKind(s.kind);
          const all = keys.length > 0 && keys.every((k) => picked.includes(k));
          return (
            <button key={s.kind} type="button" className={`room__chip${all ? ' is-on' : ''}`} aria-pressed={all} disabled={keys.length === 0}
              title={keys.length === 0 ? `Nobody reachable on this production is in “${s.label}” yet` : undefined} onClick={() => toggleSet(s.kind)} data-testid={`room-quick-${s.kind}`}>
              {s.label}
            </button>
          );
        })}
      </div>
      {others.length === 0 ? (
        <p className="room__hint" data-testid="room-nobody">Nobody else is on this production yet. Add its team, with their emails, in the setup.</p>
      ) : (
        <ul className="room__pick-list">
          {others.map((p) => (
            <li key={p.key}>
              <label className={`room__person${picked.includes(p.key) ? ' is-on' : ''}`}>
                <input type="checkbox" checked={picked.includes(p.key)} disabled={!reachable(p)}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, p.key] : picked.filter((k) => k !== p.key))} data-testid="room-new-person" data-person={p.key} />
                <b>{p.name}</b>
                <small>{p.role}{reachable(p) ? '' : ' — no email in the setup, so nothing could reach them'}</small>
              </label>
            </li>
          ))}
        </ul>
      )}
      {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
      <div className="room__form-acts">
        <button type="button" className="button button--primary" disabled={busy} data-testid="room-create" onClick={() => {
          if (name.trim() === '') { setError('Name the group.'); return; }
          if (picked.length === 0) { setError('Pick at least one person.'); return; }
          setBusy(true);
          void onCreate(name.trim(), others.filter((p) => picked.includes(p.key))).finally(() => setBusy(false));
        }}>
          Create group ({picked.length + 1})
        </button>
        <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function Thread({ group, people, meId, tick, onAddMember, onProblem }: {
  group: Group; people: Person[]; meId: string; tick: number; onAddMember: (p: Person) => Promise<void>; onProblem: (p: string | null) => void;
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
    setMessages(r.ok ? [...r.value.messages].reverse() : 'unread');
  }, [group.id]);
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
