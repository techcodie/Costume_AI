'use client';

/**
 * ONE REQUEST, OPEN (preview25 `tdRequestView`, design line 15550; Update 3,
 * Prompt 3b): the production and subject, who sent it, its status and due
 * date, its figures, the conversation with the workshop, and what it is about.
 *
 * ── WHAT IT IS ABOUT IS READ, NOT COPIED ──
 *
 * Each item points at the row it is about — a costume by its change key, a
 * pattern, a budget line, a shipment — and is shown as that row is now. A
 * costume shows its garments and the budget plan's estimate where one exists.
 * An item whose row has gone says so, rather than quietly vanishing.
 *
 * Attachments: an image shows inline from a short-lived address; a PDF only
 * ever downloads.
 *
 * ── ONE VIEW, TWO SIDES ──
 *
 * The designer reads it at /tailor-requests/<id>; the workshop reads the same
 * request on its own desk (Prompt 4b), through its own routes: there it replies
 * "to team", can attach pieces from its gallery, moves the status, and cannot
 * change the due date — that is the designer's.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { money } from '../lib/money';
import {
  ITEM_KIND_LABEL, KIND_LABEL, STATUSES, STATUS_LABEL, dayText, dueLong, momentText, senderText,
  type RequestDetail, type ResolvedItem,
} from '../lib/tailor-requests';
import { DESK, uploadToDesk } from '../lib/desk';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { Monogram } from './Monogram';
import { MeasurementsSent } from './body/MeasurementsSent';
import { hrefFor } from '../lib/entities';

type Phase = 'loading' | 'ready' | 'failed' | 'missing';
const FILE_TYPES = [...IMAGE_TYPES, 'application/pdf'] as const;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

/**
 * The sentences each side writes most, a tap away. A tap puts the words in the
 * reply box — it never sends — so each can be finished or changed first.
 */
const SEND_MEASUREMENTS = 'Please send the measurements.';
const QUICK_REPLIES: Record<'member' | 'workshop', readonly string[]> = {
  workshop: ['Received — we start this week.', 'The quote is on its way.', 'Ready for the fitting.', 'Ready for pickup.', SEND_MEASUREMENTS],
  member: ['Approved — please go ahead.', 'Could you send a photo?', 'The fitting is confirmed.', 'Please send the quote.'],
};

function Item({ item }: { item: ResolvedItem }): React.ReactElement {
  const where = [item.scene ?? (item.sceneMissing ? 'a scene no longer in the breakdown' : null), item.characterName]
    .filter((x): x is string => x !== null).join(' · ');
  if (item.missing) {
    return <li className="trq__item is-missing" data-testid="request-item" data-kind={item.kind}>This {ITEM_KIND_LABEL[item.kind]?.toLowerCase() ?? 'item'} no longer exists.</li>;
  }
  return (
    <li className="trq__item" data-testid="request-item" data-kind={item.kind}>
      {item.image === undefined ? null : (
        <img className="trq__item-img" alt={item.image.title ?? ''}
          src={item.image.url ?? (item.image.costumeImageId === null ? '' : `/api/images/${item.image.costumeImageId}`)} />
      )}
      <div className="trq__item-text">
        {item.costume !== undefined ? (
          <>
            <b>{item.costume.label}</b>
            {item.costume.garments.length === 0
              ? <small>Not described yet — no garment list</small>
              : <ul className="trq__garments">{item.costume.garments.map((g, i) => <li key={`${g}-${String(i)}`}>{g}</li>)}</ul>}
            {item.costume.estimate.length === 0 ? null : (
              <small data-testid="item-estimate">Budget plan: {item.costume.estimate.map((e) => money(e.totalMinor, e.currency)).join(' + ')}</small>
            )}
          </>
        ) : item.pattern !== undefined ? (
          <>
            <b><span className="tsend__mono">{item.pattern.code}</span> · {item.pattern.name}</b>
            <small>{item.pattern.sizes === null ? 'Sizes not given' : `Sizes ${item.pattern.sizes}`} · <a href={`/api/pattern-file/${item.pattern.id}`} download>{item.pattern.fileName}</a></small>
          </>
        ) : item.inventory !== undefined ? (
          <>
            <b>{item.inventory.name}</b>
            <small>{item.inventory.quantity} {item.inventory.unit}{item.inventory.dispatchedAt === null ? '' : ` · sent ${dayText(item.inventory.dispatchedAt) ?? ''}`}</small>
          </>
        ) : item.material !== undefined ? (
          <>
            <b>{item.material.title}</b>
            <small>
              {item.material.direction === 'send' ? 'We are sending' : 'To arrange'}
              {item.material.quantity === null ? '' : ` · ${item.material.quantity}`}{item.material.unit === null ? '' : ` ${item.material.unit}`}
              {item.material.supplier === null ? '' : ` · ${item.material.supplier}`}
            </small>
          </>
        ) : item.budget !== undefined ? (
          <>
            <b>{where === '' ? 'A budget line' : where}</b>
            <small className="tsend__mono">{item.budget.garments} × {money(item.budget.perGarmentMinor, item.budget.currency)} = {money(item.budget.totalMinor, item.budget.currency)}</small>
          </>
        ) : item.shipment !== undefined ? (
          <>
            <b>{item.shipment.courierName ?? 'No courier'} · {item.shipment.trackingRef === null ? `AWB to be assigned by ${item.shipment.courierName ?? 'the courier'}` : `AWB ${item.shipment.trackingRef}`}</b>
            <small>
              {item.shipment.lengthCm === null ? '' : `${item.shipment.lengthCm}×${item.shipment.widthCm ?? ''}×${item.shipment.heightCm ?? ''} cm · `}
              {item.shipment.weightKg === null ? '' : `${item.shipment.weightKg} kg · `}
              Pickup {item.shipment.pickupOn === null ? 'date to be confirmed' : dayText(item.shipment.pickupOn)}{item.shipment.pickupSlot === null ? '' : ` · ${item.shipment.pickupSlot}`}
            </small>
          </>
        ) : item.guide !== undefined ? (
          <>
            <b>{item.scene ?? (item.sceneKey === null ? 'All scenes' : 'A scene no longer in the breakdown')}{item.guide.shot === null ? '' : ` · ${item.guide.shot}`}</b>
            <small>{item.guide.characters.join(', ')} · {item.guide.values} value{item.guide.values === 1 ? '' : 's'}</small>
          </>
        ) : item.image !== undefined ? (
          <>
            <b>{item.image.title ?? 'Image'}</b>
            {where === '' ? null : <small>{where}</small>}
          </>
        ) : (
          <b>{item.characterName ?? where}</b>
        )}
        {item.caption === null ? null : <small className="trq__caption">{item.caption}</small>}
      </div>
    </li>
  );
}

export function TailorRequestView({ id, side = 'member' }: {
  id: string;
  /** 'workshop' on the Tailor Desk: its routes, its words, and no due date to change. */
  side?: 'member' | 'workshop';
}): React.ReactElement {
  const desk = side === 'workshop';
  const base = desk ? `${DESK}/requests/${id}` : `/api/tailor-requests/${id}`;
  const listHref = desk ? '/tailor' : '/tailor-requests';
  const fileHref = (fileId: string): string => (desk ? `${DESK}/files/${fileId}` : `/api/tailor-request-files/${fileId}`);
  const [phase, setPhase] = useState<Phase>('loading');
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  /* The desk's "from gallery:" — the workshop's newest pieces with a photo, four of them as the design shows. */
  const [gallery, setGallery] = useState<{ id: string; title: string }[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const replyBox = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setHydrated(true); }, []);

  const quick = (words: string): void => {
    setBody((b) => (b.trim() === '' ? words : `${b.trimEnd()} ${words}`));
    const box = replyBox.current;
    if (box === null) return;
    box.focus();
    // The caret after the words, so typing carries straight on.
    requestAnimationFrame(() => { box.setSelectionRange(box.value.length, box.value.length); });
  };

  const load = useCallback(async () => {
    const r = await fetch(base).catch(() => null);
    if (r !== null && r.status === 404) { setPhase('missing'); return; }
    if (r === null || !r.ok) { setPhase('failed'); return; }
    setDetail(await r.json() as RequestDetail);
    setPhase('ready');
  }, [base]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!desk) return;
    void fetch(`${DESK}/gallery`).then(async (r) => {
      if (!r.ok) return;
      const body = await r.json() as { products: { id: string; title: string; imageUrl: string | null }[] };
      setGallery(body.products.filter((p) => p.imageUrl !== null).slice(0, 4).map((p) => ({ id: p.id, title: p.title })));
    }).catch(() => undefined);
  }, [desk]);

  const patch = async (change: Record<string, unknown>): Promise<void> => {
    setError(null);
    const r = await fetch(base, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change),
    });
    const next = await r.json().catch(() => ({})) as RequestDetail & { error?: string };
    if (!r.ok) { setError(next.error ?? `Not changed (${r.status}).`); return; }
    // The desk's PATCH answers with the card alone; the conversation is read again.
    if (desk) { await load(); return; }
    setDetail(next);
  };

  const reply = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (body.trim() === '' && files.length === 0 && picked.length === 0) { setError('Write a reply first.'); return; }
    if (!desk && body.trim() === '') { setError('Write a reply first.'); return; }
    setBusy(true);
    try {
      const attached = [];
      for (const f of files) {
        const max = f.type === 'application/pdf' ? MAX_FILE_BYTES : Math.min(MAX_IMAGE_BYTES, MAX_FILE_BYTES);
        const up = desk ? await uploadToDesk(f, FILE_TYPES, max, id) : await uploadFile(f, FILE_TYPES, max);
        if ('error' in up) { setError(`${f.name}: ${up.error}`); return; }
        attached.push({ sha256: up.sha256, mediaType: up.mediaType, fileName: f.name.slice(0, 200) });
      }
      const r = await fetch(`${base}/messages`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          body: body.trim(),
          ...(attached.length === 0 ? {} : { files: attached }),
          ...(desk && picked.length > 0 ? { galleryItemIds: picked } : {}),
        }),
      });
      const next = await r.json().catch(() => ({})) as RequestDetail & { error?: string };
      if (!r.ok) { setError(next.error ?? `Not sent (${r.status}).`); return; }
      setDetail(next);
      setBody(''); setFiles([]); setFileKey((k) => k + 1); setPicked([]);
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'missing') {
    return (
      <section className="tsend" data-testid="trq-missing">
        <p>{desk ? 'That request is not on your desk.' : 'That request is not in this organisation.'} <Link href={listHref}>Back to {desk ? 'the Tailor Desk' : 'Tailor requests'}</Link></p>
      </section>
    );
  }
  if (phase === 'failed') {
    return <section className="tsend" data-testid="trq-failed"><p className="tsend__error" role="alert">The request could not be read. This is a failed request, not a missing one.</p></section>;
  }
  if (detail === null) return <section className="tsend" data-testid="trq-loading" aria-busy="true"><p className="tsend__hint">Reading the request…</p></section>;
  const r = detail.request;
  const due = dueLong(r.dueOn, r.status);
  // The request's own first picture, in its own item order; else the production's monogram, its colour the same everywhere.
  const poster = detail.items.find((it) => !it.missing && (it.image?.url ?? null) !== null)?.image?.url ?? null;
  return (
    <div className="trq trq--open" data-testid="request-view" data-request={r.id}>
      <p className="trq__crumbs"><Link href={listHref}>{desk ? 'Inbox' : 'Tailor requests'}</Link> <span aria-hidden="true">›</span> <b>{r.subject}</b></p>
      <section className="trq__hero">
        <div className="trq__poster" aria-hidden="true" data-testid="request-poster" data-poster={poster === null ? 'monogram' : 'image'}>
          {poster === null ? <Monogram name={r.project.title} size="fill" /> : <img src={poster} alt="" />}
        </div>
        <div className="trq__hero-text">
          <span className="trq__kicker">{r.project.type ?? 'Production'}{r.project.house === null ? '' : ` · ${r.project.house}`}</span>
          <h3>{r.project.title}</h3>
          <p data-testid="request-view-subject">{r.subject}</p>
          <div className="trq__badges">
            <span className="tsend__badge" data-testid="request-view-sender">Sent by {senderText(r)}</span>
            {desk ? null : <span className="tsend__badge">To {r.vendor.name}</span>}
            <span className={`tsend__badge trq__due-badge is-${due.tone}`} data-testid="request-view-due" data-tone={due.tone}>{due.text}</span>
            <span className="tsend__badge">{KIND_LABEL[r.kind] ?? r.kind}</span>
          </div>
        </div>
        <div className="trq__hero-acts">
          <Link className="button button--ghost" href={listHref}>← Back</Link>
          <Link className="button button--ghost" href={desk ? `/tailor/requests/${r.id}/print` : hrefFor('tailor-request', r.id, { view: 'print' })}
            data-testid="request-print">Print job card</Link>
          <label className="visually-hidden" htmlFor="request-status">Status</label>
          <select id="request-status" className="trq__status" value={r.status} disabled={!hydrated} data-testid="request-view-status"
            onChange={(e) => { void patch({ status: e.target.value }); }}>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          {desk ? null : (
            <label className="trq__due">
              <span className="tsend__label">Due</span>
              <input type="date" className="phx__input" value={r.dueOn ?? ''} disabled={!hydrated} data-testid="request-view-due-input"
                onChange={(e) => { void patch({ dueOn: e.target.value === '' ? null : e.target.value }); }} />
            </label>
          )}
        </div>
      </section>
      <dl className="trq__kpis">
        <div className="trq__kpi is-new"><dt>Characters</dt><dd>{r.characters ?? '—'}</dd></div>
        <div className="trq__kpi is-in_progress"><dt>Garments</dt><dd>{r.garments ?? '—'}</dd></div>
        <div className="trq__kpi is-quoted"><dt>Quantity</dt><dd>{r.quantity === null ? '—' : `×${r.quantity}`}</dd></div>
        <div className="trq__kpi is-done"><dt>Budget</dt><dd>{r.budget === null ? '—' : money(r.budget.minor, r.budget.currency)}</dd></div>
      </dl>
      <div className="trq__open-grid">
        <div>
          <section className="tsend" data-testid="conversation">
            <h3 className="tsend__title">Conversation</h3>
            <ol className="trq__thread">
              {detail.messages.map((m) => (
                <li key={m.id} className={`trq__msg${(desk ? m.author.kind === 'workshop' : m.author.kind === 'member' && m.author.mine) ? ' is-mine' : ''}${m.author.kind === 'workshop' ? ' is-workshop' : ''}`}
                  data-testid="request-message" data-message={m.id} data-author={m.author.kind}>
                  <p className="trq__msg-head">
                    <b>{m.author.name}</b> · {m.author.kind === 'workshop' ? 'Workshop' : (m.author.role ?? 'Member')} · <time dateTime={m.createdAt ?? undefined}>{momentText(m.createdAt)}</time>
                  </p>
                  <p className="trq__msg-body">{m.body}</p>
                  {m.files.length === 0 ? null : (
                    <div className="trq__files">
                      {m.files.map((f) => (f.url !== null
                        ? <a key={f.id} href={f.url} target="_blank" rel="noopener noreferrer" data-testid="message-image"><img src={f.url} alt={f.fileName} /></a>
                        : <a key={f.id} href={fileHref(f.id)} download data-testid="message-file">{f.fileName}</a>))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
          <form className="trq__reply" onSubmit={(e) => { void reply(e); }} data-testid="reply-form">
            <div className="trq__quick" role="group" aria-label="Quick replies" data-testid="quick-replies">
              {/* "Please send the measurements." stays for a request that
                  names nobody; one that names a character already carries
                  their card (Update 5, Prompt 14f). */}
              {QUICK_REPLIES[side]
                .filter((words) => !(desk && words === SEND_MEASUREMENTS && (detail.measurements?.length ?? 0) > 0))
                .map((words) => (
                <button key={words} type="button" className="tsend__chip" disabled={!hydrated} data-testid="quick-reply" onClick={() => quick(words)}>
                  {words}
                </button>
              ))}
            </div>
            <label className="visually-hidden" htmlFor="reply-body">Reply</label>
            <textarea id="reply-body" ref={replyBox} className="phx__input" rows={4} maxLength={4000} value={body} placeholder={desk ? 'Reply to the team…' : 'Reply to the tailor…'}
              data-testid="reply-body" onChange={(e) => setBody(e.target.value)} />
            <div className="trq__reply-tools">
              <label className="button button--ghost button--sm">
                Attach images
                <input key={fileKey} type="file" multiple className="visually-hidden" accept={FILE_TYPES.join(',')} data-testid="reply-files"
                  onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 6))} />
              </label>
              <span className="tsend__hint">{files.length === 0 ? 'Images or PDFs, up to six.' : files.map((f) => f.name).join(', ')}</span>
              <button type="submit" className="button" disabled={busy || !hydrated} data-testid="reply-send">
                {busy ? 'Sending…' : desk ? 'Reply to team →' : 'Reply to the tailor →'}
              </button>
            </div>
            {desk && gallery.length > 0 ? (
              <div className="trq__from-gallery" data-testid="reply-gallery">
                <span className="tsend__hint">from gallery:</span>
                {gallery.map((g) => (
                  <button key={g.id} type="button" className={`tsend__chip${picked.includes(g.id) ? ' is-on' : ''}`} aria-pressed={picked.includes(g.id)}
                    data-testid="reply-gallery-piece" data-piece={g.id}
                    onClick={() => setPicked((p) => (p.includes(g.id) ? p.filter((x) => x !== g.id) : [...p, g.id]))}>
                    {g.title}
                  </button>
                ))}
              </div>
            ) : null}
            {error === null ? null : <p className="tsend__error" role="alert" data-testid="reply-error">{error}</p>}
          </form>
        </div>
        <section className="tsend" data-testid="request-items">
          {detail.items.length === 0 ? (
            <>
              <h3 className="tsend__title">Job details</h3>
              <p className="trq__note">{r.note ?? 'No note.'}</p>
            </>
          ) : (
            <>
              <h3 className="tsend__title">Items in this request <span className="tsend__n">{detail.items.length}</span></h3>
              {r.note === null ? null : <p className="trq__note">{r.note}</p>}
              <ul className="trq__items">{detail.items.map((it) => <Item key={it.id} item={it} />)}</ul>
            </>
          )}
          {/* The measurements a workshop cuts from, as they were sent (14f). */}
          <MeasurementsSent
            requestId={r.id}
            side={side}
            {...(detail.measurements === undefined ? {} : { deskChains: detail.measurements })}
            onUpdated={() => { void load(); }}
          />
        </section>
      </div>
    </div>
  );
}
