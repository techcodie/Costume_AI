'use client';

/**
 * MATERIAL REQUESTS AND THE TEAM THREAD (design 10164–10267).
 *
 * Left: the request form exactly as the design — title, tag a character, tag a
 * scene, quantity, urgency, specification, reference photos — and the requests
 * with their status pills and the actions that move them.
 *
 * Right: "Team thread about <tailor>". There is no tailor login (decision D5),
 * so this is members of this organisation talking about the work, each message
 * attributed, polled every ten seconds while the page is visible. No "Online"
 * dot: nothing measures who is there.
 *
 * ── A SCENE IS NAMED BY ITS DERIVED KEY ──
 *
 * The scene picker reads the breakdown and stores `p:<fingerprint>` (or the
 * `m:`/`a:` key of a merged or added scene) — the same rule as the API's
 * `breakdownKeyOf`. Never a scene row id; the API refuses one.
 */
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Scene } from '../lib/api';
import { fetchAllScenes } from '../lib/scene-listing';
import { addedBy } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';

interface MaterialRequest {
  id: string; title: string; characterId: string | null; characterName: string | null; sceneKey: string | null;
  quantity: string | null; urgency: string; spec: string | null; status: string; photoCount: number;
  createdAt: string; createdBy: string;
}
interface Message {
  id: string; body: string; createdAt: string; author: string; mine: boolean; imageUrl: string | null;
  request: { id: string; title: string; characterName: string | null; sceneKey: string | null } | null;
}

/** The API's `breakdownKeyOf`, applied to a scene the breakdown already returned. */
export function sceneKeyOf(scene: Pick<Scene, 'id' | 'fingerprint'>): string {
  return scene.id.startsWith('m:') || scene.id.startsWith('a:') ? scene.id : `p:${scene.fingerprint}`;
}

const STATUS_LABEL: Record<string, string> = {
  open: 'Open', approved: 'Approved', ordered: 'Ordered', received: 'Received', cancelled: 'Cancelled',
};
const NEXT: Record<string, { to: string; label: string } | null> = {
  open: { to: 'approved', label: 'Approve' }, approved: { to: 'ordered', label: 'Mark ordered' },
  ordered: { to: 'received', label: 'Mark received' }, received: null, cancelled: null,
};

export function TailorRequests({ vendorId, vendorName }: { vendorId: string; vendorName: string }): React.ReactElement {
  const params = useSearchParams();
  const router = useRouter();
  const [requests, setRequests] = useState<MaterialRequest[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [characters, setCharacters] = useState<{ id: string; canonicalName: string }[]>([]);
  const [scenes, setScenes] = useState<{ key: string; label: string }[]>([]);
  const restock = params.get('restock');
  const [form, setForm] = useState({
    title: restock === null ? '' : `Restock: ${restock}`.slice(0, 200), characterId: '', sceneKey: '',
    quantity: '', urgency: 'standard', spec: '',
  });
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const r = await fetch(`/api/project-material-requests?vendorId=${vendorId}`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setRequests(((await r.json()) as { requests: MaterialRequest[] }).requests);
  }, [vendorId]);

  useEffect(() => {
    void load();
    void fetch('/api/characters').then((r) => (r.ok ? r.json() : null))
      .then((b: { characters?: { id: string; canonicalName: string }[] } | null) => setCharacters(b?.characters ?? []))
      .catch(() => undefined);
    void fetch('/api/drafts').then((r) => (r.ok ? r.json() : null)).then(async (b: { scripts?: { id: string; uploadedAt: string }[] } | null) => {
      const drafts = b?.scripts ?? [];
      const newest = drafts.reduce<{ id: string; uploadedAt: string } | undefined>(
        (best, d) => (best === undefined || Date.parse(d.uploadedAt) > Date.parse(best.uploadedAt) ? d : best), undefined);
      if (newest === undefined) return;
      const list = await fetchAllScenes(newest.id);
      setScenes(list.map((s) => ({ key: sceneKeyOf(s), label: `${s.displayNumber ?? `#${s.index + 1}`}  ${s.slug}` })));
    }).catch(() => undefined);
  }, [load]);

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.title.trim() === '') { setError('Give the request a title.'); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/project-material-requests', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          vendorId, title: form.title.trim(), urgency: form.urgency,
          characterId: form.characterId === '' ? null : form.characterId,
          sceneKey: form.sceneKey === '' ? null : form.sceneKey,
          quantity: form.quantity.trim() === '' ? null : form.quantity.trim(),
          spec: form.spec.trim() === '' ? null : form.spec.trim(),
        }),
      });
      const body = await r.json().catch(() => ({})) as { request?: { id: string }; error?: string };
      if (!r.ok || body.request === undefined) { setError(body.error ?? 'Not saved.'); return; }
      for (const photo of photos) {
        const up = await uploadFile(photo, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in up) { setError(`The request was saved; a photo was not: ${up.error}`); continue; }
        await fetch(`/api/material-requests/${body.request.id}/photos`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: photo.name.slice(0, 120), sha256: up.sha256, mediaType: up.mediaType }),
        });
      }
      setForm({ title: '', characterId: '', sceneKey: '', quantity: '', urgency: 'standard', spec: '' });
      setPhotos([]);
      await load();
      router.refresh(); // the tab's open count is server-rendered
    } finally {
      setBusy(false);
    }
  };

  const move = async (id: string, status: string): Promise<void> => {
    const r = await fetch(`/api/material-requests/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }),
    });
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not changed.');
    await load();
    router.refresh();
  };

  const sceneLabel = (key: string | null): string | null => (key === null ? null : scenes.find((s) => s.key === key)?.label ?? key);

  return (
    <div className="treq" data-hydrated={hydrated ? 'true' : 'false'} data-testid="material-requests">
      <div className="treq__main">
        <section className="tprof__panel">
          <div className="tprof__panel-head"><h3 className="tprof__panel-title">New material request</h3></div>
          <form className="treq__form" onSubmit={(e) => { void submit(e); }} data-testid="request-form">
            <label className="tprof__field is-wide"><span className="phx__label">Title</span>
              <input className="phx__input" value={form.title} maxLength={200} data-testid="request-title"
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></label>
            <label className="tprof__field"><span className="phx__label">Tag character</span>
              <select className="pid__select" value={form.characterId} data-testid="request-character"
                onChange={(e) => setForm((f) => ({ ...f, characterId: e.target.value }))}>
                <option value="">None</option>
                {characters.map((c) => <option key={c.id} value={c.id}>{c.canonicalName}</option>)}
              </select></label>
            <label className="tprof__field"><span className="phx__label">Tag scene</span>
              <select className="pid__select" value={form.sceneKey} data-testid="request-scene"
                onChange={(e) => setForm((f) => ({ ...f, sceneKey: e.target.value }))}>
                <option value="">None</option>
                {scenes.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select></label>
            <label className="tprof__field"><span className="phx__label">Quantity</span>
              <input className="phx__input" value={form.quantity} maxLength={60} placeholder="e.g. 6 metres"
                data-testid="request-quantity" onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></label>
            <label className="tprof__field"><span className="phx__label">Urgency</span>
              <select className="pid__select" value={form.urgency} data-testid="request-urgency"
                onChange={(e) => setForm((f) => ({ ...f, urgency: e.target.value }))}>
                <option value="standard">Standard</option><option value="priority">Priority</option><option value="urgent">Urgent</option>
              </select></label>
            <label className="tprof__field is-wide"><span className="phx__label">Specification</span>
              <textarea className="phx__input" rows={3} value={form.spec} maxLength={2000} data-testid="request-spec"
                onChange={(e) => setForm((f) => ({ ...f, spec: e.target.value }))} /></label>
            <label className="tprof__field is-wide"><span className="phx__label">Reference photos (optional)</span>
              <input type="file" multiple accept={IMAGE_TYPES.join(',')} disabled={!hydrated} data-testid="request-photos"
                onChange={(e) => setPhotos(Array.from(e.target.files ?? []))} /></label>
            {photos.length === 0 ? null : (
              <ul className="treq__photos">
                {photos.map((p) => (
                  <li key={`${p.name}:${p.size}:${p.lastModified}`}>
                    {p.name}
                    <button type="button" className="tprof__chip-x" aria-label={`Remove ${p.name}`}
                      onClick={() => setPhotos((list) => list.filter((x) => x !== p))}>×</button>
                  </li>
                ))}
              </ul>
            )}
            <button type="submit" className="button button--sm" disabled={busy} data-testid="request-save">
              {busy ? 'Sending…' : 'Send request'}
            </button>
          </form>
          {error === null ? null : <p className="tprof__error" role="alert" data-testid="request-error">{error}</p>}
        </section>

        <section className="tprof__panel" data-testid="requests-list">
          <div className="tprof__panel-head">
            <h3 className="tprof__panel-title">Requests {requests === null ? null : <span className="tprof__pill">{requests.length}</span>}</h3>
          </div>
          {failed ? <p className="tprof__error" role="alert">The requests could not be read. That is a failed request, not an empty list.</p> : null}
          {requests !== null && requests.length === 0 ? <p className="tprof__muted" data-testid="requests-empty">No requests to this workshop in this production yet.</p> : null}
          <ul className="tprof__orders">
            {(requests ?? []).map((r) => {
              const next = NEXT[r.status] ?? null;
              const scene = sceneLabel(r.sceneKey);
              return (
                <li key={r.id} className="tprof__order" data-testid="request" data-request={r.id} data-status={r.status}>
                  <div className="tprof__order-main">
                    <b>{r.title}</b>
                    <span className={`tprof__status is-${r.status}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
                    {r.urgency === 'standard' ? null : <span className="tprof__due is-late">{r.urgency === 'urgent' ? 'Urgent' : 'Priority'}</span>}
                  </div>
                  <div className="tprof__order-meta">
                    {r.characterName === null ? null : <span>{r.characterName}</span>}
                    {scene === null ? null : <span className="tprof__mono">{scene}</span>}
                    {r.quantity === null ? null : <span>{r.quantity}</span>}
                    {r.photoCount === 0 ? null : <span>{r.photoCount} photo{r.photoCount === 1 ? '' : 's'}</span>}
                    <span className="tprof__who">{addedBy(r.createdBy, r.createdAt)}</span>
                  </div>
                  {r.spec === null ? null : <p className="treq__spec">{r.spec}</p>}
                  {next === null && r.status !== 'open' ? null : (
                    <div className="tprof__order-actions">
                      {next === null ? null : (
                        <button type="button" className="button button--ghost button--small" data-testid={`request-advance-${r.id}`}
                          onClick={() => { void move(r.id, next.to); }}>{next.label}</button>
                      )}
                      {r.status === 'received' || r.status === 'cancelled' ? null : (
                        <button type="button" className="button button--ghost button--small" data-testid={`request-cancel-${r.id}`}
                          onClick={() => { void move(r.id, 'cancelled'); }}>Cancel</button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <TeamThread vendorId={vendorId} vendorName={vendorName} requests={requests ?? []} sceneLabel={sceneLabel} />
    </div>
  );
}

function TeamThread({ vendorId, vendorName, requests, sceneLabel }: {
  vendorId: string; vendorName: string; requests: MaterialRequest[]; sceneLabel: (key: string | null) => string | null;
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
