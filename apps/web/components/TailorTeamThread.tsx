'use client';

/**
 * THE TEAM THREAD ABOUT A WORKSHOP (design 10164–10267, built by Prompt 4).
 *
 * Members of this organisation talking about the work, each message attributed,
 * polled every ten seconds while the page is visible. THE WORKSHOP NEVER SEES
 * IT — it is not the request conversation, which is at /tailor-requests. No
 * "Online" dot: nothing measures who is there.
 *
 * Since preview25 (Update 3, Prompt 3b) it sits in a fold on the Raw Material
 * tab, "Team notes about this workshop"; its content is unchanged.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';

/** A material request the thread can tag a message with. */
export interface ThreadRequest { id: string; title: string }

interface Message {
  id: string; body: string; createdAt: string; author: string; mine: boolean; imageUrl: string | null;
  request: { id: string; title: string; characterName: string | null; sceneKey: string | null } | null;
}

export function TeamThread({ vendorId, vendorName, requests, sceneLabel, version = 0 }: {
  vendorId: string; vendorName: string; requests: readonly ThreadRequest[]; sceneLabel: (key: string | null) => string | null;
  /** Changes when something outside wrote to this thread (a raw-material share), so it reads again at once. */
  version?: number;
}): React.ReactElement {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [body, setBody] = useState('');
  const [requestId, setRequestId] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/tailors/${vendorId}/thread`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setFailed(false);
    setMessages(((await r.json()) as { messages: Message[] }).messages);
  }, [vendorId]);

  useEffect(() => {
    void load();
    // Polled every ten seconds, and only while the page is visible.
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 10_000);
    if (window.location.hash === '#thread') composer.current?.focus();
    return () => window.clearInterval(timer);
  }, [load]);

  // A share from the Raw Material tab writes here: read again rather than wait for the poll.
  useEffect(() => { if (version > 0) void load(); }, [version, load]);

  useEffect(() => { listRef.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }); }, [messages]);

  const send = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (body.trim() === '') { setError('Write a message first.'); return; }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { body: body.trim(), requestId: requestId === '' ? null : requestId };
      if (image !== null) {
        const up = await uploadFile(image, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in up) { setError(up.error); return; }
        payload['sha256'] = up.sha256;
        payload['mediaType'] = up.mediaType;
      }
      const r = await fetch(`/api/tailors/${vendorId}/thread/messages`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not sent.'); return; }
      setBody(''); setImage(null); setRequestId('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="treq__thread" id="thread" data-testid="team-thread" aria-label={`Team thread about ${vendorName}`}>
      <h3 className="tprof__panel-title">Team thread about {vendorName}</h3>
      <p className="tprof__muted">Members of your team, talking about this workshop. The tailor does not see this.</p>
      {failed ? <p className="tprof__error" role="alert">The thread could not be read. It will try again in a moment.</p> : null}
      {messages !== null && messages.length === 0 ? <p className="tprof__muted" data-testid="thread-empty">No messages yet. Start the conversation below.</p> : null}
      <ol className="treq__messages" ref={listRef}>
        {(messages ?? []).map((m) => (
          <li key={m.id} className={`treq__message${m.mine ? ' is-mine' : ''}`} data-testid="message" data-message={m.id}>
            <span className="treq__author">{m.author}</span>
            <p>{m.body}</p>
            {m.imageUrl === null ? null : <img src={m.imageUrl} alt={`Attached by ${m.author}`} className="treq__image" />}
            {m.request === null ? null : (
              <span className="treq__tags" data-testid="message-tags">
                {m.request.title}
                {m.request.characterName === null ? '' : ` · ${m.request.characterName}`}
                {m.request.sceneKey === null ? '' : ` · ${sceneLabel(m.request.sceneKey) ?? ''}`}
              </span>
            )}
            <time className="tprof__who" dateTime={m.createdAt}>{new Date(m.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</time>
          </li>
        ))}
      </ol>
      <form className="treq__composer" onSubmit={(e) => { void send(e); }} data-testid="thread-composer">
        <label className="visually-hidden" htmlFor="thread-body">Message</label>
        <textarea id="thread-body" ref={composer} className="phx__input" rows={3} maxLength={4000} value={body}
          placeholder="Write to your team about this workshop…" data-testid="thread-body" onChange={(e) => setBody(e.target.value)} />
        {requests.length === 0 ? null : (
          <select className="pid__select" value={requestId} aria-label="About a request" onChange={(e) => setRequestId(e.target.value)}>
            <option value="">Not about a particular request</option>
            {requests.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
        )}
        <div className="treq__composer-row">
          <label className="treq__attach">
            <span>Attach image</span>
            <input type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
          </label>
          <button type="submit" className="button button--sm" disabled={busy} data-testid="thread-send">{busy ? 'Sending…' : 'Send'}</button>
        </div>
        {image === null ? null : <span className="tprof__who">{image.name}</span>}
        {error === null ? null : <p className="tprof__error" role="alert">{error}</p>}
      </form>
    </aside>
  );
}
