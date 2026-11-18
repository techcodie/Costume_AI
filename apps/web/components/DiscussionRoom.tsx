'use client';

/**
 * THE DISCUSSION ROOM (preview36 layer 29 `renderRoom`): groups for one
 * production, each a thread of messages and shared images that can be
 * approved, rejected and commented on.
 *
 * NOT CONNECTED YET. Groups, messages, pictures and decisions are kept in this
 * browser (`lib/discussion.ts`), and nothing reaches anybody: the page says so
 * at the top, and the composer says so under the box where a message is
 * written. The people a group can hold are you, the production's team as the
 * setup keeps it, the actors linked to its characters, and the workshops it
 * has sent work to — each by a stable key.
 *
 * Every row is keyed on an id minted when it is made: a group, a message, a
 * comment. A field is never keyed on what is typed in it.
 */
import Link from 'next/link';
import { useState } from 'react';

import {
  EMPTY_ROOMS, QUICK_SETS, ROOMS_COLLECTION, decide, reviewOf, roomPeople, whenLabel,
  type PersonKind, type RoomMessage, type RoomPerson, type RoomsDoc,
} from '../lib/discussion';
import { PROJECT_COLLECTIONS, type TeamMember } from '../lib/project-preview';
import { newId, projectKey, putFile } from '../lib/preview-store';
import { usePreviewDoc } from '../lib/use-preview-doc';
import { useRecord } from '../lib/use-record';
import { initials } from './Monogram';
import { PreviewImage, PreviewNote } from './Preview';

/** The largest picture kept: a browser's storage is shared by everything kept here. */
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

type View = { kind: 'none' } | { kind: 'new' } | { kind: 'group'; id: string };

export function DiscussionRoom({ projectId, projectTitle, me, actors, workshops }: {
  projectId: string;
  projectTitle: string;
  me: { userId: string; name: string };
  actors: { id: string; name: string; plays: string[] }[] | null;
  workshops: { id: string; name: string }[] | null;
}): React.ReactElement {
  const rooms = usePreviewDoc<RoomsDoc>(projectKey(projectId, ROOMS_COLLECTION), EMPTY_ROOMS);
  const team = useRecord<TeamMember[]>(projectId, PROJECT_COLLECTIONS.team, []);
  const [view, setView] = useState<View>({ kind: 'none' });
  const doc = rooms.value;
  const people = roomPeople(me, team.value, actors ?? [], workshops ?? []);
  const byKey = new Map(people.map((p) => [p.key, p]));
  const meKey = `user:${me.userId}`;
  const save = (next: RoomsDoc): void => { void rooms.save(next); };
  const open = view.kind === 'group' ? doc.groups.find((g) => g.id === view.id) : undefined;

  return (
    <div className="room" data-testid="discussion">
      <div className="prj__row-head">
        <PreviewNote state={rooms.state} what="Groups, messages, pictures and decisions" />
      </div>
      <p className="room__notice" data-testid="room-not-connected">
        <b>Not connected yet.</b> Nothing here reaches anyone: a message stays in this browser, and the people in a
        group do not receive it. These are the groups for <b>{projectTitle}</b>; switch production in the bar above
        for another&rsquo;s.
      </p>
      {actors === null || workshops === null ? (
        <p className="prj__note" role="alert" data-testid="room-people-unread">
          {actors === null ? 'The cast could not be read' : 'The workshops could not be read'}, so they cannot be added to a group now.
        </p>
      ) : null}
      {team.state === 'unavailable' ? (
        <p className="prj__note" role="alert" data-testid="room-team-unread">
          This browser could not read the production&rsquo;s team, so its members cannot be added to a group now.
        </p>
      ) : null}

      <div className="room__wrap">
        <aside className="room__side" aria-label="Groups">
          <div className="room__side-head">
            <b>Groups</b>
            <button type="button" className="button button--primary button--sm" onClick={() => setView({ kind: 'new' })} disabled={rooms.state !== 'ready'} data-testid="room-new">
              + New
            </button>
          </div>
          {rooms.state === 'loading' ? <p className="room__hint" aria-live="polite">Reading what this browser keeps…</p> : doc.groups.length === 0 ? (
            <p className="room__hint" data-testid="room-no-groups">No groups yet. Start one for your costume team, the director, the cast or your tailors.</p>
          ) : (
            <ul className="room__groups">
              {doc.groups.map((g) => {
                const thread = doc.messages.filter((m) => m.groupId === g.id);
                const last = thread.length === 0 ? null : thread[thread.length - 1] ?? null;
                const current = view.kind === 'group' && view.id === g.id;
                return (
                  <li key={g.id}>
                    <button
                      type="button"
                      className={`room__group${current ? ' is-on' : ''}`}
                      aria-current={current ? 'true' : undefined}
                      onClick={() => setView({ kind: 'group', id: g.id })}
                      data-testid="room-group"
                      data-group={g.id}
                    >
                      <span className="room__av" aria-hidden="true">{initials(g.name)}</span>
                      <span className="room__group-text">
                        <b>{g.name}</b>
                        <small>
                          {g.members.length} member{g.members.length === 1 ? '' : 's'}
                          {last === null ? '' : ` · ${last.text !== '' ? last.text : 'A picture'}`}
                        </small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className="room__main" aria-label={view.kind === 'new' ? 'New group' : open?.name ?? 'Group'}>
          {view.kind === 'new' ? (
            <NewGroup
              people={people}
              meKey={meKey}
              onCancel={() => setView({ kind: 'none' })}
              onCreate={(name, members) => {
                const id = newId();
                const at = new Date().toISOString();
                save({ ...doc, groups: [...doc.groups, { id, name, members: [meKey, ...members], createdAt: at }] });
                setView({ kind: 'group', id });
              }}
            />
          ) : open === undefined ? (
            <p className="room__hint room__pick" data-testid="room-pick">
              {doc.groups.length === 0 ? 'Start a group with + New.' : 'Pick a group on the left.'}
            </p>
          ) : (
            <Thread
              key={open.id}
              group={open}
              messages={doc.messages.filter((m) => m.groupId === open.id)}
              people={people}
              byKey={byKey}
              meKey={meKey}
              onAddMember={(key) => save({ ...doc, groups: doc.groups.map((g) => (g.id === open.id ? { ...g, members: [...g.members, key] } : g)) })}
              onPost={(m) => save({ ...doc, messages: [...doc.messages, m] })}
              onChange={(m) => save({ ...doc, messages: doc.messages.map((x) => (x.id === m.id ? m : x)) })}
            />
          )}
        </section>
      </div>
      <p className="room__hint">
        Directors, producers and actors will see these groups once they have their own accounts. Until then the team
        is the one kept on <Link href={`/projects/${projectId}`}>the production&rsquo;s profile</Link>.
      </p>
    </div>
  );
}

function NewGroup({ people, meKey, onCancel, onCreate }: {
  people: RoomPerson[];
  meKey: string;
  onCancel: () => void;
  onCreate: (name: string, members: string[]) => void;
}): React.ReactElement {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const others = people.filter((p) => p.key !== meKey);
  const ofKind = (kind: PersonKind): string[] => others.filter((p) => p.kind === kind).map((p) => p.key);
  const toggleSet = (kind: PersonKind): void => {
    const keys = ofKind(kind);
    const all = keys.every((k) => picked.includes(k));
    setPicked(all ? picked.filter((k) => !keys.includes(k)) : [...new Set([...picked, ...keys])]);
  };
  return (
    <div className="room__form" data-testid="room-new-form">
      <h3 className="room__title">New group</h3>
      <p className="room__hint">Pick the people this group is for. Anyone on the production can be added later too.</p>
      <label className="room__field">
        <span>Group name</span>
        <input className="phx__input" value={name} placeholder="Star cast — ball sequence" onChange={(e) => setName(e.target.value)} data-testid="room-new-name" />
      </label>
      <div className="room__quick" role="group" aria-label="Quick add">
        <span className="room__hint">Quick add:</span>
        {QUICK_SETS.map((s) => {
          const keys = ofKind(s.kind);
          const all = keys.length > 0 && keys.every((k) => picked.includes(k));
          return (
            <button
              key={s.kind}
              type="button"
              className={`room__chip${all ? ' is-on' : ''}`}
              aria-pressed={all}
              disabled={keys.length === 0}
              title={keys.length === 0 ? `Nobody on this production is in “${s.label}” yet` : undefined}
              onClick={() => toggleSet(s.kind)}
              data-testid={`room-quick-${s.kind}`}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      {others.length === 0 ? (
        <p className="room__hint" data-testid="room-nobody">
          Nobody else is on this production yet. Add its team in the setup, link actors to its characters, or send work to a workshop.
        </p>
      ) : (
        <ul className="room__pick-list">
          {others.map((p) => (
            <li key={p.key}>
              <label className={`room__person${picked.includes(p.key) ? ' is-on' : ''}`}>
                <input
                  type="checkbox"
                  checked={picked.includes(p.key)}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, p.key] : picked.filter((k) => k !== p.key))}
                  data-testid="room-new-person"
                  data-person={p.key}
                />
                <b>{p.name}</b>
                <small>{p.role}</small>
              </label>
            </li>
          ))}
        </ul>
      )}
      {error === null ? null : <p className="prj__note" role="alert">{error}</p>}
      <div className="room__form-acts">
        <button
          type="button"
          className="button button--primary"
          onClick={() => {
            if (name.trim() === '') { setError('Name the group.'); return; }
            if (picked.length === 0) { setError('Pick at least one person.'); return; }
            onCreate(name.trim(), picked);
          }}
          data-testid="room-create"
        >
          Create group ({picked.length + 1})
        </button>
        <button type="button" className="button button--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function Thread({ group, messages, people, byKey, meKey, onAddMember, onPost, onChange }: {
  group: { id: string; name: string; members: string[] };
  messages: RoomMessage[];
  people: RoomPerson[];
  byKey: Map<string, RoomPerson>;
  meKey: string;
  onAddMember: (key: string) => void;
  onPost: (m: RoomMessage) => void;
  onChange: (m: RoomMessage) => void;
}): React.ReactElement {
  const [text, setText] = useState('');
  const [adding, setAdding] = useState('');
  const [picture, setPicture] = useState<{ fileId: string; name: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const nameOf = (key: string): string => (key === meKey ? 'You' : byKey.get(key)?.name ?? 'Someone no longer on this production');
  const addable = people.filter((p) => !group.members.includes(p.key));

  const post = (): void => {
    if (text.trim() === '' && picture === null) return;
    onPost({
      id: newId(), groupId: group.id, by: meKey, at: new Date().toISOString(), text: text.trim(),
      imageFileId: picture?.fileId ?? '', imageName: picture?.name ?? '', decisions: [], comments: [],
    });
    setText('');
    setPicture(null);
  };

  return (
    <div className="room__thread" data-testid="room-thread" data-group={group.id}>
      <header className="room__head">
        <div className="room__head-text">
          <h3 className="room__title">{group.name}</h3>
          <ul className="room__members" aria-label="Members">
            {group.members.map((k) => <li key={k} data-testid="room-member" data-person={k}>{nameOf(k)}</li>)}
          </ul>
        </div>
        {addable.length === 0 ? null : (
          <div className="room__add">
            <select className="phx__input" aria-label="Add a member" value={adding} onChange={(e) => setAdding(e.target.value)} data-testid="room-add-member">
              <option value="">+ Add a member…</option>
              {addable.map((p) => <option key={p.key} value={p.key}>{p.name} — {p.role}</option>)}
            </select>
            <button type="button" className="button button--ghost button--sm" disabled={adding === ''} onClick={() => { onAddMember(adding); setAdding(''); }} data-testid="room-add">
              Add
            </button>
          </div>
        )}
      </header>

      {messages.length === 0 ? <p className="room__hint" data-testid="room-empty">No messages yet.</p> : (
        <ol className="room__messages">
          {messages.map((m) => (
            <Message key={m.id} m={m} mine={m.by === meKey} nameOf={nameOf} meKey={meKey} onChange={onChange} />
          ))}
        </ol>
      )}

      <div className="room__compose">
        <label className="button button--ghost button--sm room__attach">
          Attach a picture
          <input
            type="file"
            accept="image/*"
            className="visually-hidden"
            data-testid="room-attach"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f === undefined) return;
              if (f.size > MAX_IMAGE_BYTES) { setProblem('That picture is over 10 MB; this browser keeps pictures up to 10 MB.'); return; }
              setProblem(null);
              void putFile(f).then((id) => {
                if (id === null) setProblem('This browser could not keep the picture.');
                else setPicture({ fileId: id, name: f.name });
              });
            }}
          />
        </label>
        <input
          className="phx__input"
          aria-label={`Message ${group.name}`}
          placeholder={picture === null ? `Message ${group.name}` : 'A caption for the picture'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') post(); }}
          data-testid="room-text"
        />
        <button type="button" className="button button--primary button--sm" onClick={post} disabled={text.trim() === '' && picture === null} data-testid="room-send">
          Send
        </button>
      </div>
      {picture === null ? null : (
        <p className="room__hint" data-testid="room-picture-ready">
          Picture ready: {picture.name}. <button type="button" className="room__link" onClick={() => setPicture(null)}>Remove</button>
        </p>
      )}
      {problem === null ? null : <p className="prj__note" role="alert">{problem}</p>}
      <p className="room__hint" data-testid="room-send-note">Not connected yet: what you send stays in this browser, and nobody in the group receives it.</p>
    </div>
  );
}

function Message({ m, mine, nameOf, meKey, onChange }: {
  m: RoomMessage;
  mine: boolean;
  nameOf: (key: string) => string;
  meKey: string;
  onChange: (m: RoomMessage) => void;
}): React.ReactElement {
  const [comment, setComment] = useState('');
  const review = reviewOf(m);
  const post = (): void => {
    if (comment.trim() === '') return;
    onChange({ ...m, comments: [...m.comments, { id: newId(), by: meKey, at: new Date().toISOString(), text: comment.trim() }] });
    setComment('');
  };
  const choose = (choice: 'approved' | 'rejected'): void => onChange(decide(m, choice, meKey, new Date().toISOString()));
  return (
    <li className={`room__msg${mine ? ' is-mine' : ''}`} data-testid="room-message" data-message={m.id}>
      <div className="room__bubble">
        <div className="room__who"><b>{nameOf(m.by)}</b> <small>{whenLabel(m.at)}</small></div>
        {m.text === '' ? null : <p className="room__text">{m.text}</p>}
        {m.imageFileId === '' ? null : (
          <div className="room__picture">
            <PreviewImage fileId={m.imageFileId} alt={m.text !== '' ? m.text : m.imageName} className="room__img" />
            <div className="room__review">
              <span className={`room__state is-${review.state}`} data-testid="room-review-state">
                {review.state === 'awaiting' ? 'Awaiting review'
                  : `${review.state === 'approved' ? 'Approved' : 'Rejected'} by ${nameOf(review.decision?.by ?? '')} · ${whenLabel(review.decision?.at ?? '')}`}
              </span>
              <button type="button" className={`room__chip${review.state === 'approved' ? ' is-on' : ''}`} aria-pressed={review.state === 'approved'} onClick={() => choose('approved')} data-testid="room-approve">
                Approve
              </button>
              <button type="button" className={`room__chip${review.state === 'rejected' ? ' is-on is-bad' : ''}`} aria-pressed={review.state === 'rejected'} onClick={() => choose('rejected')} data-testid="room-reject">
                Reject
              </button>
            </div>
            {m.decisions.length === 0 ? null : (
              <ol className="room__record" aria-label="Decisions" data-testid="room-decisions">
                {m.decisions.map((d) => (
                  <li key={d.id}>
                    {nameOf(d.by)} {d.state === 'cleared' ? 'cleared the decision' : d.state} · {whenLabel(d.at)}
                  </li>
                ))}
              </ol>
            )}
            <ol className="room__comments" aria-label="Comments">
              {m.comments.map((c) => (
                <li key={c.id} data-testid="room-comment" data-comment={c.id}><b>{nameOf(c.by)}</b> {c.text}</li>
              ))}
            </ol>
            <div className="room__comment">
              <input
                className="phx__input"
                aria-label="Comment on this picture"
                placeholder="Comment on this picture"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') post(); }}
                data-testid="room-comment-text"
              />
              <button type="button" className="button button--ghost button--sm" onClick={post} disabled={comment.trim() === ''} data-testid="room-comment-post">
                Comment
              </button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
