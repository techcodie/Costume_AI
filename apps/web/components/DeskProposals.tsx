'use client';

/**
 * THE DESK'S PROPOSALS (Update 3, Prompt 4b; preview25 `tProposalHTML`, design
 * line 16510): quotes for a designer or a private client, with references from
 * the workshop's gallery. The list; the editor — title, client, production,
 * delivery, the styles with quantity and rate, terms, references — beside a
 * live preview; PDF; and Send.
 *
 * Saved with "Save draft", not on every keystroke: a proposal needs its title,
 * its client and its delivery before it exists, and nothing here fills those
 * in for the workshop. The design's default terms are a placeholder, not text
 * written into the proposal. "Send" saves first; a proposal for a production
 * goes onto that production's newest open request, and one for anybody else
 * is a PDF (routes/tailor-desk.ts).
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { deskJson, type DeskMe, type Production, type Proposal } from '../lib/desk';
import { money } from '../lib/money';
import type { RequestCard } from '../lib/tailor-requests';
import { Monogram } from './Monogram';
import { plural } from '../lib/sizes';

type Phase = 'loading' | 'ready' | 'failed';
interface LineDraft { rid: string; style: string; quantity: string; rate: string }
interface Draft { title: string; clientName: string; projectId: string; deliveryDays: string; terms: string; lines: LineDraft[]; refs: string[] }

let counter = 0;
const rid = (): string => { counter += 1; return `l${counter}`; };
const blankLine = (): LineDraft => ({ rid: rid(), style: '', quantity: '1', rate: '' });
const NEW: Draft = { title: '', clientName: '', projectId: '', deliveryDays: '', terms: '', lines: [blankLine()], refs: [] };

const draftOf = (p: Proposal): Draft => ({
  title: p.title, clientName: p.clientName, projectId: p.projectId ?? '', deliveryDays: String(p.deliveryDays), terms: p.terms ?? '',
  lines: p.lines.length === 0 ? [blankLine()] : p.lines.map((l) => ({ rid: rid(), style: l.style, quantity: String(l.quantity), rate: String(l.rateMinor / 100) })),
  refs: p.refs.map((r) => r.libraryItemId),
});

/** A line's quantity and its rate in minor units, or null where the cell does not hold one. */
const qtyOf = (l: LineDraft): number | null => { const n = Number(l.quantity); return Number.isInteger(n) && n >= 1 ? n : null; };
const rateOf = (l: LineDraft): number | null => { const n = Number(l.rate.replace(/,/g, '')); return l.rate.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };

function Editor({ me, existing, productions, clients, gallery, onSaved, onBack }: {
  me: DeskMe; existing: Proposal | null; productions: Production[]; clients: string[];
  gallery: { id: string; title: string; imageUrl: string | null }[];
  onSaved: (p: Proposal) => void; onBack: () => void;
}): React.ReactElement {
  const [draft, setDraft] = useState<Draft>(existing === null ? NEW : draftOf(existing));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(existing?.requestId ?? null);
  /*
   * WHERE IT WENT, READ FROM THE PROPOSAL AS WELL AS FROM THE SEND. The first
   * save of a new proposal changes this editor's key ('new' → its id), so the
   * editor that pressed Send is unmounted before the send answers and its
   * `setSentTo` is lost; the editor that replaces it started from the draft,
   * which had no request. The proposal the send returns names its request, so
   * the link reads it from there too (Appendix J, J.4 step 2).
   */
  const wentTo = sentTo ?? existing?.requestId ?? null;
  const sent = existing?.status === 'sent';
  const set = (patch: Partial<Draft>): void => setDraft((d) => ({ ...d, ...patch }));
  const setLine = (id: string, patch: Partial<LineDraft>): void =>
    setDraft((d) => ({ ...d, lines: d.lines.map((l) => (l.rid === id ? { ...l, ...patch } : l)) }));

  const total = draft.lines.reduce((n, l) => n + (qtyOf(l) ?? 0) * (rateOf(l) ?? 0), 0);
  const production = productions.find((p) => p.id === draft.projectId);

  const save = async (): Promise<Proposal | null> => {
    setError(null);
    const days = Number(draft.deliveryDays);
    if (draft.title.trim() === '' || draft.clientName.trim() === '') { setError('A proposal needs a title and a client.'); return null; }
    if (!Number.isInteger(days) || days < 1) { setError('Delivery is a whole number of days, from 1.'); return null; }
    const lines = draft.lines.filter((l) => l.style.trim() !== '' || l.rate.trim() !== '');
    for (const l of lines) {
      if (l.style.trim() === '' || qtyOf(l) === null || rateOf(l) === null) { setError('Each style needs a name, a quantity from 1 and a rate.'); return null; }
    }
    const body = {
      title: draft.title.trim(), clientName: draft.clientName.trim(), projectId: draft.projectId === '' ? null : draft.projectId,
      deliveryDays: days, terms: draft.terms.trim() === '' ? null : draft.terms.trim(), currency: 'INR',
      lines: lines.map((l) => ({ style: l.style.trim(), quantity: qtyOf(l), rateMinor: rateOf(l) })), refs: draft.refs,
    };
    setBusy(true);
    try {
      const r = existing === null
        ? await deskJson<{ proposal: Proposal }>('/proposals', { method: 'POST', body: JSON.stringify(body) })
        : await deskJson<{ proposal: Proposal }>(`/proposals/${existing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      if (!r.ok) { setError(r.error); return null; }
      onSaved(r.body.proposal);
      return r.body.proposal;
    } finally {
      setBusy(false);
    }
  };
  const send = async (): Promise<void> => {
    const saved = await save();
    if (saved === null) return;
    setBusy(true);
    try {
      const r = await deskJson<{ proposal: Proposal; requestId: string }>(`/proposals/${saved.id}/send`, { method: 'POST' });
      if (!r.ok) { setError(r.error); return; }
      onSaved(r.body.proposal);
      setSentTo(r.body.requestId);
    } finally {
      setBusy(false);
    }
  };

  const where = me.workshop.address ?? me.workshop.city;
  return (
    <div data-testid="desk-proposal-editor" data-proposal={existing?.id ?? 'new'}>
      <p className="trq__crumbs"><button type="button" className="desk__crumb-btn" onClick={onBack}>Proposals</button> <span aria-hidden="true">›</span> <b>{draft.title === '' ? 'New proposal' : draft.title}</b></p>
      <div className="desk__two">
        <section className="tsend">
          <div className="tsend__grid">
            <label className="tsend__field"><span className="tsend__label">Title</span>
              <input className="phx__input" value={draft.title} disabled={sent} maxLength={200} data-testid="desk-proposal-title" onChange={(e) => set({ title: e.target.value })} /></label>
            <label className="tsend__field"><span className="tsend__label">Client</span>
              <input className="phx__input" value={draft.clientName} disabled={sent} maxLength={120} list="desk-proposal-clients" data-testid="desk-proposal-client"
                onChange={(e) => set({ clientName: e.target.value })} />
              <datalist id="desk-proposal-clients">{clients.map((c) => <option key={c} value={c} />)}</datalist></label>
            <label className="tsend__field"><span className="tsend__label">Project</span>
              <select className="phx__input" value={draft.projectId} disabled={sent} data-testid="desk-proposal-project" onChange={(e) => set({ projectId: e.target.value })}>
                <option value="">— None —</option>
                {productions.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select></label>
            <label className="tsend__field"><span className="tsend__label">Delivery (days)</span>
              <input className="phx__input" value={draft.deliveryDays} disabled={sent} inputMode="numeric" placeholder="e.g. 14" data-testid="desk-proposal-days" onChange={(e) => set({ deliveryDays: e.target.value })} /></label>
          </div>
          <div className="tsend__scroll">
            <table className="tsend__table">
              <thead><tr><th>Style</th><th>Qty</th><th>Rate (₹)</th><th className="tsend__num">Amount</th><th><span className="visually-hidden">Remove</span></th></tr></thead>
              <tbody>
                {draft.lines.map((l) => {
                  const q = qtyOf(l); const rate = rateOf(l);
                  return (
                    <tr key={l.rid} data-testid="desk-proposal-line" data-line={l.rid}>
                      <td><input className="phx__input" value={l.style} disabled={sent} maxLength={200} aria-label="Style" data-testid="desk-proposal-style" onChange={(e) => setLine(l.rid, { style: e.target.value })} /></td>
                      <td><input className="phx__input tbud__num" value={l.quantity} disabled={sent} inputMode="numeric" aria-label="Quantity" data-testid="desk-proposal-qty" onChange={(e) => setLine(l.rid, { quantity: e.target.value })} /></td>
                      <td><input className="phx__input tbud__num" value={l.rate} disabled={sent} inputMode="decimal" aria-label="Rate in rupees" data-testid="desk-proposal-rate" onChange={(e) => setLine(l.rid, { rate: e.target.value })} /></td>
                      <td className="tsend__mono tsend__num">{q === null || rate === null ? '—' : money(q * rate, 'INR')}</td>
                      <td>{sent ? null : (
                        <button type="button" className="tsend__rm" onClick={() => setDraft((d) => ({ ...d, lines: d.lines.filter((x) => x.rid !== l.rid) }))}>
                          <span aria-hidden="true">×</span><span className="visually-hidden">Remove this style</span>
                        </button>
                      )}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>{sent ? null : <button type="button" className="button button--ghost button--sm" data-testid="desk-proposal-add-line"
                    onClick={() => setDraft((d) => ({ ...d, lines: [...d.lines, blankLine()] }))}>+ Add style</button>}</td>
                  <td className="tsend__mono tsend__num"><b data-testid="desk-proposal-total">{money(total, 'INR')}</b></td><td />
                </tr>
              </tfoot>
            </table>
          </div>
          <label className="tsend__field"><span className="tsend__label">Terms</span>
            <textarea className="phx__input" rows={3} value={draft.terms} disabled={sent} maxLength={2000} placeholder="e.g. 50% advance, balance on delivery."
              data-testid="desk-proposal-terms" onChange={(e) => set({ terms: e.target.value })} /></label>
          <span className="tsend__label">References from My Gallery</span>
          {gallery.length === 0 ? <p className="tsend__hint">Add products to My Gallery to use them as references.</p> : (
            <div className="desk__pick-strip" role="group" aria-label="References from My Gallery">
              {gallery.map((g) => {
                const on = draft.refs.includes(g.id);
                return (
                  <button key={g.id} type="button" className={`desk__pick${on ? ' is-on' : ''}`} aria-pressed={on} disabled={sent} title={g.title}
                    data-testid="desk-proposal-ref" data-piece={g.id}
                    onClick={() => set({ refs: on ? draft.refs.filter((x) => x !== g.id) : [...draft.refs, g.id] })}>
                    {g.imageUrl === null ? <Monogram name={g.title} size="fill" /> : <img src={g.imageUrl} alt={g.title} />}
                  </button>
                );
              })}
            </div>
          )}
        </section>
        <section className="tsend">
          <h4 className="tsend__title">Preview</h4>
          <div className="desk__doc" data-testid="desk-proposal-preview">
            <div className="desk__doc-head">
              <Monogram name={me.workshop.name} size="md" />
              <div><b>{me.workshop.name}</b>{where === null ? null : <small>{where}</small>}</div>
            </div>
            <p><b>{draft.title === '' ? 'Untitled proposal' : draft.title}</b></p>
            <p className="tsend__hint">
              For {draft.clientName === '' ? '—' : draft.clientName}{production === undefined ? '' : ` · ${production.title}`} · delivery in {draft.deliveryDays === '' ? '—' : draft.deliveryDays} days
            </p>
            {draft.lines.filter((l) => l.style.trim() !== '').map((l) => (
              <p key={l.rid} className="desk__doc-line"><span>{l.style} × {qtyOf(l) ?? '—'}</span><span>{qtyOf(l) === null || rateOf(l) === null ? '—' : money((qtyOf(l) ?? 0) * (rateOf(l) ?? 0), 'INR')}</span></p>
            ))}
            <p className="desk__doc-line is-total"><b>Total</b><b>{money(total, 'INR')}</b></p>
            {draft.refs.length === 0 ? null : (
              <div className="desk__doc-refs" data-testid="desk-proposal-preview-refs">
                {draft.refs.map((ref) => {
                  const g = gallery.find((x) => x.id === ref) ?? existing?.refs.map((r) => ({ id: r.libraryItemId, title: r.title, imageUrl: r.imageUrl })).find((x) => x.id === ref);
                  if (g === undefined) return <span key={ref} className="tsend__hint">A piece no longer in My Gallery</span>;
                  return g.imageUrl === null
                    ? <span key={ref} className="desk__doc-ref" title={g.title}><Monogram name={g.title} size="fill" /></span>
                    : <img key={ref} className="desk__doc-ref" src={g.imageUrl} alt={g.title} />;
                })}
              </div>
            )}
            {draft.terms.trim() === '' ? null : <p className="desk__doc-terms">{draft.terms}</p>}
          </div>
          {error === null ? null : <p className="tsend__error" role="alert" data-testid="desk-proposal-error">{error}</p>}
          <div className="tsend__foot">
            <span className={`tsend__badge${sent ? ' is-ok' : ' is-ochre'}`} data-testid="desk-proposal-status">{sent ? 'Sent' : 'Draft'}</span>
            {existing === null ? null : <Link className="button button--ghost" href={`/tailor/proposals/${existing.id}/print`} target="_blank" data-testid="desk-proposal-pdf">PDF</Link>}
            {sent ? null : (
              <>
                <button type="button" className="button button--ghost" disabled={busy} data-testid="desk-proposal-save" onClick={() => { void save(); }}>Save draft</button>
                <button type="button" className="button" disabled={busy} data-testid="desk-proposal-send" onClick={() => { void send(); }}>
                  Send to {draft.clientName.trim() === '' ? 'the client' : draft.clientName.trim()}
                </button>
              </>
            )}
          </div>
          {wentTo === null ? null : (
            <p className="tsend__done" role="status" data-testid="desk-proposal-sent">Sent. <Link href={`/tailor/requests/${wentTo}`}>Open the request it went to</Link></p>
          )}
        </section>
      </div>
    </div>
  );
}

export function DeskProposals({ me }: { me: DeskMe }): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [productions, setProductions] = useState<Production[]>([]);
  const [clients, setClients] = useState<string[]>([]);
  const [gallery, setGallery] = useState<{ id: string; title: string; imageUrl: string | null }[]>([]);
  const [open, setOpen] = useState<string | 'new' | null>(null);

  const load = useCallback(async () => {
    const [p, prods, inbox, priv, gal] = await Promise.all([
      deskJson<{ proposals: Proposal[] }>('/proposals'), deskJson<{ productions: Production[] }>('/productions'),
      deskJson<{ requests: RequestCard[] }>('/inbox'), deskJson<{ items: { name: string }[] }>('/private-clients'),
      deskJson<{ products: { id: string; title: string; imageUrl: string | null }[] }>('/gallery'),
    ]);
    if (!p.ok || !prods.ok || !inbox.ok || !priv.ok || !gal.ok) { setPhase('failed'); return; }
    setProposals(p.body.proposals);
    setProductions(prods.body.productions);
    // The designers who have sent requests, then the workshop's private clients — the design's client list.
    const designers = inbox.body.requests.filter((r) => r.sender.kind === 'member').map((r) => r.sender.name);
    setClients([...new Set([...designers, ...priv.body.items.map((c) => c.name)])]);
    setGallery(gal.body.products);
    setPhase('ready');
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (phase === 'failed') {
    return <section className="tsend" data-testid="desk-proposals-failed"><p className="tsend__error" role="alert">Your proposals could not be read. This is a failed request, not an empty list.</p></section>;
  }
  if (open !== null) {
    const existing = open === 'new' ? null : proposals.find((p) => p.id === open) ?? null;
    return (
      <Editor key={open} me={me} existing={existing} productions={productions} clients={clients} gallery={gallery}
        onSaved={(p) => { setProposals((list) => [p, ...list.filter((x) => x.id !== p.id)]); setOpen(p.id); }}
        onBack={() => setOpen(null)} />
    );
  }
  return (
    <div data-testid="desk-proposals" data-phase={phase}>
      <div className="desk__gen-row">
        <button type="button" className="button" data-testid="desk-proposal-new" onClick={() => setOpen('new')}>+ New proposal</button>
        <span className="tsend__hint">Quote a designer or a private client — with references from your gallery.</span>
      </div>
      {phase === 'ready' && proposals.length === 0 ? <p className="tsend__empty" data-testid="desk-proposals-empty">No proposals yet.</p> : (
        <div className="desk__cards">
          {proposals.map((p) => (
            <button key={p.id} type="button" className="desk__card" data-testid="desk-proposal" data-proposal={p.id} onClick={() => setOpen(p.id)}>
              <span className="desk__card-head">
                <span className={`tsend__badge${p.status === 'sent' ? ' is-ok' : ' is-ochre'}`}>{p.status === 'sent' ? 'Sent' : 'Draft'}</span>
                <small>{plural(p.deliveryDays, 'day')}</small>
              </span>
              <b className="desk__card-title">{p.title}</b>
              <small>{p.clientName}{p.production === null ? '' : ` · ${p.production}`}</small>
              <span className="desk__card-figures">
                <span>Styles <b>{p.lines.length}</b></span>
                <span>Total <b data-testid="desk-proposal-card-total">{p.total === null ? '—' : money(p.total.minor, p.total.currency)}</b></span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
