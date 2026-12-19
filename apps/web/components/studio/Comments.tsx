/**
 * TEAM COMMENTS on a moodboard image and its back view.
 *
 * Threads on the image, a pin, a point or an AI version; replies, edits and
 * deletes; resolve and reopen; @mentions stored as `@[user:<uuid>]` so a
 * renamed teammate still resolves; unread counts per person. Used by the
 * Customize studio's Comments tab and by the detail panel.
 *
 * Freshness is a poll: every 5 seconds while the comments are on screen and
 * the browser tab is visible, paused while it is hidden. Nothing is pushed,
 * emailed or notified, and nothing on screen says otherwise. New comments
 * from others never move the scroll position; a "New comments" pill does.
 */
'use client';

import {
  useCallback, useEffect, useId, useMemo, useRef, useState,
} from 'react';

import type { CommentThread, OrgMember, ThreadComment, ThreadsResponse } from '../../lib/api';

export const POLL_MS = 5_000;
const MAX_BODY = 4000;
const TOKEN = /@\[user:([0-9a-f-]{36})\]/gi;

/** What starting a thread is about — chosen in the studio, posted here. */
export type NewAnchor =
  | { kind: 'image'; imageId: string; label: string }
  | { kind: 'pin'; imageId: string; annotationId: string; label: string }
  | { kind: 'point'; imageId: string; x: number; y: number; label: string }
  | { kind: 'edit'; imageId: string; editId: string; label: string };

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try { return await response.json() as Record<string, unknown>; } catch { return {}; }
}

/** Threads for an image pair, polled while `active`; marks them read once loaded. */
export function useThreads(boardId: string, imageId: string, active: boolean): {
  data: ThreadsResponse | null; failed: boolean; reload: () => Promise<void>;
} {
  const [data, setData] = useState<ThreadsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const marked = useRef(false);
  const reload = useCallback(async () => {
    try {
      const response = await fetch(`/api/moodboards/${boardId}/images/${imageId}/threads?status=all`);
      if (!response.ok) { setFailed(true); return; }
      setData(await response.json() as ThreadsResponse);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [boardId, imageId]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { marked.current = false; }, [imageId]);

  // Opening the comments marks them read — once the list has loaded.
  useEffect(() => {
    if (!active || data === null || marked.current) return;
    marked.current = true;
    void fetch(`/api/moodboards/${boardId}/images/${imageId}/threads/read`, { method: 'POST' });
  }, [active, data, boardId, imageId]);

  useEffect(() => {
    if (!active) return undefined;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = (): void => {
      if (timer === null && document.visibilityState === 'visible') timer = setInterval(() => { void reload(); }, POLL_MS);
    };
    const stop = (): void => { if (timer !== null) { clearInterval(timer); timer = null; } };
    const onVisibility = (): void => { if (document.visibilityState === 'visible') { void reload(); start(); } else stop(); };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }, [active, reload]);

  return { data, failed, reload };
}

export function useMembers(): OrgMember[] {
  const [members, setMembers] = useState<OrgMember[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/org/members')
      .then(async (r) => (r.ok ? await r.json() as OrgMember[] : []))
      .then((m) => { if (!cancelled) setMembers(m); })
      .catch(() => { /* mentions show as "former member" until members load */ });
    return () => { cancelled = true; };
  }, []);
  return members;
}

const ABSOLUTE = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function absolute(iso: string): string {
  return ABSOLUTE.format(new Date(iso));
}

function relative(iso: string, now: number): string {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function anchorLabel(thread: CommentThread): string {
  const a = thread.anchor;
  const side = thread.view === 'back' ? ' (back)' : '';
  if (a.kind === 'image') return `On the image${side}`;
  if (a.kind === 'point') return `On a point${side}`;
  if (a.kind === 'edit') return `On v${a.seq === null ? '?' : a.seq + 1}${side}`;
  return a.removed ? `Pin removed - ${a.snapshot ?? ''}` : `Pin ${a.pinNumber ?? '?'} - ${a.label}${side}`;
}

/** The body with mention tokens shown as names. */
export function renderBody(body: string, members: readonly OrgMember[]): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of body.matchAll(TOKEN)) {
    const index = m.index ?? 0;
    if (index > last) out.push(body.slice(last, index));
    const member = members.find((x) => x.id === m[1]);
    out.push(<span key={index} className="studio__mention">@{member?.displayName ?? 'former member'}</span>);
    last = index + m[0].length;
  }
  if (last < body.length) out.push(body.slice(last));
  return out;
}

function plainBody(body: string, members: readonly OrgMember[]): string {
  return body.replace(TOKEN, (_whole, id: string) => `@${members.find((x) => x.id === id)?.displayName ?? 'former member'}`);
}

/**
 * A multi-line box: Ctrl or Cmd+Enter sends, Enter makes a new line. Typing @
 * opens a member list driven by the arrow keys and Enter; a chosen member is
 * shown as @Name and sent as a token. A failure keeps the text.
 */
export function Composer({ members, onSend, placeholder, testId, initial = '' }: {
  members: readonly OrgMember[];
  onSend: (body: string) => Promise<string | null>;
  placeholder: string;
  testId: string;
  initial?: string;
}): React.ReactElement {
  const [text, setText] = useState(initial);
  const [mentions, setMentions] = useState<{ id: string; name: string }[]>([]);
  const [query, setQuery] = useState<{ start: number; term: string } | null>(null);
  const [active, setActive] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLTextAreaElement | null>(null);
  const listId = useId();

  const matches = query === null ? [] : members.filter((m) => m.displayName.toLowerCase().includes(query.term.toLowerCase())).slice(0, 6);

  const readQuery = (value: string, caret: number): void => {
    const upto = value.slice(0, caret);
    const at = upto.lastIndexOf('@');
    if (at === -1 || /\s/.test(upto.slice(at + 1)) || (at > 0 && !/\s/.test(upto[at - 1] ?? ''))) { setQuery(null); return; }
    setQuery({ start: at, term: upto.slice(at + 1) });
    setActive(0);
  };

  const choose = (member: OrgMember): void => {
    if (query === null) return;
    const caret = boxRef.current?.selectionStart ?? text.length;
    const next = `${text.slice(0, query.start)}@${member.displayName} ${text.slice(caret)}`;
    setText(next);
    setMentions((m) => (m.some((x) => x.id === member.id) ? m : [...m, { id: member.id, name: member.displayName }]));
    setQuery(null);
    requestAnimationFrame(() => {
      const position = query.start + member.displayName.length + 2;
      boxRef.current?.focus();
      boxRef.current?.setSelectionRange(position, position);
    });
  };

  const send = async (): Promise<void> => {
    if (text.trim() === '' || sending) return;
    let body = text;
    for (const m of [...mentions].sort((a, b) => b.name.length - a.name.length)) {
      body = body.split(`@${m.name}`).join(`@[user:${m.id}]`);
    }
    setSending(true);
    setError(null);
    const problem = await onSend(body);
    setSending(false);
    if (problem === null) { setText(''); setMentions([]); } else setError(problem);
  };

  return (
    <div className="studio__composer" data-testid={testId}>
      <textarea
        ref={boxRef}
        className="field__input"
        data-testid={`${testId}-input`}
        value={text}
        placeholder={placeholder}
        aria-label={placeholder}
        rows={3}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={matches.length > 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => { setText(e.target.value); readQuery(e.target.value, e.target.selectionStart); }}
        onKeyDown={(e) => {
          if (matches.length > 0) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % matches.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + matches.length) % matches.length); return; }
            if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
              e.preventDefault();
              const pick = matches[active];
              if (pick !== undefined) choose(pick);
              return;
            }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQuery(null); return; }
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); }
        }}
      />
      {matches.length > 0 ? (
        <ul className="studio__mention-list" role="listbox" id={listId} aria-label="Mention a teammate" data-testid={`${testId}-mentions`}>
          {matches.map((m, i) => (
            <li
              key={m.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`studio__mention-option${i === active ? ' is-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); choose(m); }}
            >
              @{m.displayName}
            </li>
          ))}
        </ul>
      ) : null}
      {mentions.filter((m) => text.includes(`@${m.name}`)).length > 0 ? (
        <p className="studio__panel-note">
          Mentioning: {mentions.filter((m) => text.includes(`@${m.name}`)).map((m) => <span key={m.id} className="studio__mention">@{m.name}</span>)}
        </p>
      ) : null}
      <div className="studio__editor-actions">
        <button type="button" className="button" data-testid={`${testId}-send`} disabled={sending || text.trim() === ''} onClick={() => void send()}>
          {sending ? 'Sending…' : 'Send'}
        </button>
        <span className="studio__panel-note">Ctrl or Cmd+Enter sends</span>
      </div>
      {error !== null ? (
        <p className="field__problem" role="alert" data-testid={`${testId}-error`}>
          {error} <button type="button" className="button button--ghost" onClick={() => void send()}>Retry</button>
        </p>
      ) : null}
    </div>
  );
}

function CommentItem({ comment, members, mine, canModerate, onChanged, now }: {
  comment: ThreadComment;
  members: readonly OrgMember[];
  mine: boolean;
  canModerate: boolean;
  onChanged: () => Promise<void>;
  now: number;
}): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const when = absolute(comment.createdAt);
  if (comment.deleted) {
    return (
      <li className="studio__comment is-removed" data-testid="studio-comment" data-comment-id={comment.id}>
        <span className="studio__comment-meta">{comment.authorName} · <time dateTime={comment.createdAt} title={when} aria-label={when}>{relative(comment.createdAt, now)}</time></span>
        <p className="studio__comment-removed">Comment removed</p>
      </li>
    );
  }
  return (
    <li className="studio__comment" data-testid="studio-comment" data-comment-id={comment.id}>
      <span className="studio__comment-meta">
        <b>{comment.authorName}</b> · <time dateTime={comment.createdAt} title={when} aria-label={when}>{relative(comment.createdAt, now)}</time>
        {comment.editedAt !== null ? <span className="studio__comment-edited" data-testid="studio-comment-edited"> · edited</span> : null}
      </span>
      {editing ? (
        <Composer
          members={members}
          initial={plainBody(comment.body, members)}
          placeholder="Edit your comment"
          testId="studio-comment-edit"
          onSend={async (body) => {
            const response = await fetch(`/api/moodboard-comments/${comment.id}`, {
              method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body }),
            });
            if (!response.ok) { const b = await readJson(response); return typeof b['error'] === 'string' ? b['error'] : 'The edit was not saved.'; }
            setEditing(false);
            await onChanged();
            return null;
          }}
        />
      ) : (
        <p className="studio__comment-body" data-testid="studio-comment-body">{renderBody(comment.body, members)}</p>
      )}
      {(mine || canModerate) && !editing ? (
        <div className="studio__comment-actions">
          {mine ? <button type="button" className="button button--ghost" data-testid="studio-comment-edit-button" onClick={() => setEditing(true)}>Edit</button> : null}
          {confirming ? (
            <span role="group" aria-label="Delete this comment?">
              Delete this comment?{' '}
              <button
                type="button"
                className="button"
                data-testid="studio-comment-delete-yes"
                onClick={async () => {
                  const response = await fetch(`/api/moodboard-comments/${comment.id}`, { method: 'DELETE' });
                  if (!response.ok && response.status !== 204) { setProblem('The comment was not deleted. Try again.'); return; }
                  setConfirming(false);
                  await onChanged();
                }}
              >
                Delete
              </button>{' '}
              <button type="button" className="button button--ghost" onClick={() => setConfirming(false)}>Keep</button>
            </span>
          ) : (
            <button type="button" className="button button--ghost" data-testid="studio-comment-delete" onClick={() => setConfirming(true)}>Delete</button>
          )}
        </div>
      ) : null}
      {problem !== null ? <p className="field__problem" role="alert">{problem}</p> : null}
    </li>
  );
}

type Filter = 'all' | 'unread' | 'mentions';

export function CommentsPanel({
  boardId, data, failed, reload, members, newAnchor, onAnchorUsed, selectedThreadId, onSelectThread, startOptions,
}: {
  boardId: string;
  data: ThreadsResponse | null;
  failed: boolean;
  reload: () => Promise<void>;
  members: readonly OrgMember[];
  /** A thread being started from the studio (a point, a pin, a version). */
  newAnchor: NewAnchor | null;
  onAnchorUsed: () => void;
  selectedThreadId: string | null;
  onSelectThread: (threadId: string | null) => void;
  /** "Comment on the image" buttons this panel may offer. */
  startOptions: NewAnchor[];
}): React.ReactElement {
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const [filter, setFilter] = useState<Filter>('all');
  const [starting, setStarting] = useState<NewAnchor | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [seen, setSeen] = useState<Set<string> | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => { if (newAnchor !== null) { setStarting(newAnchor); setTab('open'); onAnchorUsed(); } }, [newAnchor, onAnchorUsed]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  // New comments from others since the list was first shown: offered by a
  // pill, never by moving the scroll position.
  useEffect(() => {
    if (data === null) return;
    const ids = data.threads.flatMap((t) => t.comments.map((c) => c.id));
    if (seen === null) { setSeen(new Set(ids)); return; }
    const added = data.threads.flatMap((t) => t.comments).filter((c) => !seen.has(c.id) && c.authorId !== data.me.id).map((c) => c.id);
    if (added.length > 0) setFresh((f) => [...new Set([...f, ...added])]);
    setSeen(new Set(ids));
  }, [data]); // seen is updated here on purpose

  const visible = useMemo(() => {
    if (data === null) return [];
    const mine = `@[user:${data.me.id}]`;
    return data.threads
      .filter((t) => t.status === tab)
      .filter((t) => filter === 'all' || (filter === 'unread' ? t.unread > 0 : t.comments.some((c) => !c.deleted && c.body.includes(mine))));
  }, [data, tab, filter]);

  if (data === null) {
    return failed
      ? <p className="field__problem" role="alert">The comments could not be loaded. <button type="button" className="button button--ghost" onClick={() => void reload()}>Retry</button></p>
      : <p className="studio__empty" role="status">Loading comments…</p>;
  }

  const inTab = data.threads.filter((t) => t.status === tab);
  const mineToken = `@[user:${data.me.id}]`;
  const counts: Record<Filter, number> = {
    all: inTab.length,
    unread: inTab.filter((t) => t.unread > 0).length,
    mentions: inTab.filter((t) => t.comments.some((c) => !c.deleted && c.body.includes(mineToken))).length,
  };
  const canModerate = data.me.role === 'owner' || data.me.role === 'admin';

  const copyNotes = async (): Promise<void> => {
    const open = data.threads.filter((t) => t.status === 'open');
    const text = open.length === 0 ? 'No open notes.' : open.map((t) => [
      anchorLabel(t),
      ...t.comments.map((c) => (c.deleted ? `${c.authorName}, ${absolute(c.createdAt)}: (comment removed)` : `${c.authorName}, ${absolute(c.createdAt)}: ${plainBody(c.body, members)}`)),
    ].join('\n')).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setNotes(null);
    } catch {
      setNotes(text);
    }
  };

  const post = async (url: string, payload: unknown): Promise<string | null> => {
    let response: Response;
    try {
      response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    } catch {
      return 'The connection dropped; your text is still here.';
    }
    if (!response.ok) {
      const body = await readJson(response);
      return typeof body['error'] === 'string' ? body['error'] : `Not sent (${response.status}).`;
    }
    await reload();
    return null;
  };

  return (
    <section className="studio__comments" data-testid="studio-comments" aria-label="Comments">
      <div className="studio__comments-head">
        <div className="studio__segmented" role="tablist" aria-label="Open or resolved">
          {(['open', 'resolved'] as const).map((s) => (
            <button key={s} type="button" role="tab" aria-selected={tab === s} className={`button button--ghost${tab === s ? ' is-active' : ''}`} data-testid={`studio-comments-${s}`} onClick={() => setTab(s)}>
              {s === 'open' ? `Open (${data.openCount})` : `Resolved (${data.resolvedCount})`}
            </button>
          ))}
        </div>
        <div className="studio__segmented" role="radiogroup" aria-label="Show">
          {([['all', 'All'], ['unread', 'Unread'], ['mentions', 'Mentions me']] as const).map(([key, text]) => (
            <button key={key} type="button" role="radio" aria-checked={filter === key} className={`button button--ghost${filter === key ? ' is-active' : ''}`} data-testid={`studio-comments-filter-${key}`} onClick={() => setFilter(key)}>
              {text} ({counts[key]})
            </button>
          ))}
        </div>
        <button type="button" className="button button--ghost" data-testid="studio-copy-notes" onClick={() => void copyNotes()}>Copy open notes</button>
        {copied ? <span className="studio__panel-note" role="status">Copied.</span> : null}
      </div>
      {notes !== null ? (
        <label className="field">
          <span className="field__label">Copying was not allowed here; select and copy the notes below</span>
          <textarea className="field__input" readOnly value={notes} rows={8} data-testid="studio-copy-notes-text" />
        </label>
      ) : null}

      {data.me.canWrite ? (
        starting !== null ? (
          <div className="studio__new-thread" data-testid="studio-new-thread">
            <p className="studio__pin-group-title">New comment · {starting.label}</p>
            <Composer
              members={members}
              placeholder="Write a comment; @ mentions a teammate"
              testId="studio-new-comment"
              onSend={async (body) => {
                const anchor = starting.kind === 'image' ? { kind: 'image' }
                  : starting.kind === 'pin' ? { kind: 'pin', annotationId: starting.annotationId }
                    : starting.kind === 'point' ? { kind: 'point', x: starting.x, y: starting.y }
                      : { kind: 'edit', editId: starting.editId };
                const problem = await post(`/api/moodboards/${boardId}/images/${starting.imageId}/threads`, { anchor, body });
                if (problem === null) setStarting(null);
                return problem;
              }}
            />
            <button type="button" className="button button--ghost" onClick={() => setStarting(null)}>Cancel</button>
          </div>
        ) : (
          <div className="studio__editor-actions">
            {startOptions.map((o) => (
              <button key={`${o.kind}-${o.imageId}`} type="button" className="button button--ghost" data-testid={`studio-comment-start-${o.kind}`} onClick={() => setStarting(o)}>
                Comment on {o.label}
              </button>
            ))}
          </div>
        )
      ) : (
        <p className="studio__panel-note" data-testid="studio-comments-read-only">You can read comments but not post. Ask an owner to change your role.</p>
      )}

      {fresh.length > 0 ? (
        <button
          type="button"
          className="studio__new-pill"
          data-testid="studio-new-comments-pill"
          onClick={() => {
            const first = fresh[0];
            if (first !== undefined) listRef.current?.querySelector(`[data-comment-id="${first}"]`)?.scrollIntoView({ block: 'center' });
            setFresh([]);
          }}
        >
          New comments
        </button>
      ) : null}

      <div ref={listRef} className="studio__thread-list" data-testid="studio-thread-list">
        {visible.length === 0 ? (
          <p className="studio__empty" data-testid="studio-comments-empty">
            {inTab.length === 0 ? (tab === 'open' ? 'No open comments yet.' : 'Nothing resolved yet.') : 'No comments match this filter.'}
          </p>
        ) : visible.map((thread) => {
          const selected = selectedThreadId === thread.id;
          return (
            <article
              key={thread.id}
              className={`studio__thread${selected ? ' is-selected' : ''}`}
              data-testid="studio-thread"
              data-thread-id={thread.id}
              aria-current={selected ? 'true' : undefined}
              aria-label={`Thread ${anchorLabel(thread)}, ${thread.status}`}
            >
              <header className="studio__thread-head">
                <button
                  type="button"
                  className="studio__thread-anchor"
                  data-testid="studio-thread-anchor"
                  aria-pressed={selected}
                  onClick={() => onSelectThread(selected ? null : thread.id)}
                >
                  {anchorLabel(thread)}
                </button>
                {thread.unread > 0 ? <span className="moodboards__badge" data-testid="studio-thread-unread">{thread.unread} unread</span> : null}
                {data.me.canWrite ? (
                  <button
                    type="button"
                    className="button button--ghost"
                    data-testid={thread.status === 'open' ? 'studio-thread-resolve' : 'studio-thread-reopen'}
                    onClick={() => { void post(`/api/moodboard-threads/${thread.id}/${thread.status === 'open' ? 'resolve' : 'reopen'}`, {}); }}
                  >
                    {thread.status === 'open' ? 'Resolve' : 'Reopen'}
                  </button>
                ) : null}
              </header>
              {thread.status === 'resolved' && thread.resolvedAt !== null ? (
                <p className="studio__panel-note">Resolved by {thread.resolvedByName} · {absolute(thread.resolvedAt)}</p>
              ) : null}
              <ol className="studio__comment-list">
                {thread.comments.map((c) => (
                  <CommentItem
                    key={c.id}
                    comment={c}
                    members={members}
                    mine={c.authorId === data.me.id}
                    canModerate={canModerate}
                    onChanged={reload}
                    now={now}
                  />
                ))}
              </ol>
              {data.me.canWrite && selected ? (
                <Composer
                  members={members}
                  placeholder="Reply; @ mentions a teammate"
                  testId="studio-reply"
                  onSend={(body) => post(`/api/moodboard-threads/${thread.id}/comments`, { body })}
                />
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Speech-bubble markers for point threads on one image.
 *
 * UNNUMBERED ON PURPOSE. They read `C1`, `C2`… counted along this list, and a
 * thread stores no number: the front and the back each had their own `C1`, and
 * any change to the order renamed every bubble after it. A label somebody says
 * out loud must name one thread, so there is none until a thread stores one.
 */
export function ThreadMarkers({ threads, imageId, selectedThreadId, onSelect }: {
  threads: readonly CommentThread[];
  imageId: string;
  selectedThreadId: string | null;
  onSelect: (threadId: string) => void;
}): React.ReactElement {
  const points = threads.filter((t) => t.imageId === imageId && t.anchor.kind === 'point');
  return (
    <>
      {points.map((thread) => {
        const a = thread.anchor as { kind: 'point'; x: number; y: number };
        const author = thread.comments[0]?.authorName ?? 'somebody';
        const replies = Math.max(0, thread.comments.length - 1);
        const selected = selectedThreadId === thread.id;
        return (
          <span key={thread.id} className="studio__marker-wrap" style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%` }}>
            <button
              type="button"
              className={`studio__bubble${selected ? ' is-selected' : ''}${thread.status === 'resolved' ? ' is-resolved' : ''}`}
              data-testid="studio-thread-marker"
              data-thread-id={thread.id}
              aria-haspopup="dialog"
              aria-expanded={selected}
              aria-label={`Comment by ${author}, ${thread.status}, ${replies} repl${replies === 1 ? 'y' : 'ies'}`}
              onClick={(e) => { e.stopPropagation(); onSelect(thread.id); }}
              onPointerDown={(e) => e.stopPropagation()}
            />
          </span>
        );
      })}
    </>
  );
}

export const MAX_COMMENT_CHARS = MAX_BODY;
