'use client';

/**
 * THE RAW MATERIAL TAB (preview25 `tpRaw`, design line 16389; Update 3, Prompt
 * 3b): two lists for this workshop in the Working-on production — what we are
 * SENDING, and what we need the workshop to ARRANGE — each row with its
 * quantity, unit, the vendor it comes from and notes.
 *
 * The lists are shared three ways: with the workshop (a request in its inbox,
 * the photos attached), with admin for the records, or with chosen members of
 * your team (both a note in the team thread, which the workshop never sees).
 * Every share is a row, and the lines under the table are read from them.
 *
 * Each row keeps its status from the earlier Material Requests tab (Open,
 * Approved, Ordered, Received) — the design's table has no such column; it is
 * kept because Designer Home counts open requests and nothing else could move
 * them. Removing a row cancels it: the record of having asked stays.
 */
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { dayText } from '../lib/tailor-requests';
import { breakdownNumbersScenes, sceneLabel, type TailorBreakdown } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { ConfirmAction } from './ConfirmAction';
import { TeamThread } from './TailorTeamThread';
import { hrefFor } from '../lib/entities';

interface Row {
  id: string; title: string; quantity: string | null; unit: string | null; supplierName: string | null; spec: string | null;
  direction: 'send' | 'arrange'; status: string; imageUrl: string | null; sceneKey: string | null;
}
interface Share { id: string; audience: 'tailor' | 'admin' | 'team'; members: string[]; requestId: string | null; createdAt: string; createdBy: string }
interface Member { id: string; displayName: string; role: string }
type Phase = 'loading' | 'ready' | 'failed';

const STATUS_LABEL: Record<string, string> = { open: 'Open', approved: 'Approved', ordered: 'Ordered', received: 'Received' };
const EMPTY = { title: '', quantity: '', unit: '', supplier: '', spec: '' };

function ShareWithTeam({ onShare, disabled }: { onShare: (memberIds: string[]) => Promise<void>; disabled: boolean }): React.ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const open = async (): Promise<void> => {
    setError(null);
    dialog.current?.showModal();
    if (members === null) {
      const r = await fetch('/api/org/members').catch(() => null);
      if (r === null || !r.ok) { setError('The members could not be read.'); return; }
      const body = await r.json() as Member[] | { members?: Member[] };
      setMembers(Array.isArray(body) ? body : (body.members ?? []));
    }
  };
  return (
    <>
      <button type="button" className="button button--ghost" disabled={disabled} data-testid="raw-share-team" onClick={() => { void open(); }}>
        Share with team…
      </button>
      <dialog ref={dialog} className="tsend__dialog" data-testid="raw-team-dialog">
        <div className="tsend__form">
          <h4 className="tsend__dialog-title">Share with team</h4>
          <p className="tsend__lede">Choose who gets the raw-material list. It is posted to the team notes about this workshop.</p>
          <div className="tsend__chips" role="group" aria-label="Members">
            {(members ?? []).map((m) => (
              <button key={m.id} type="button" className={`tsend__chip${picked.includes(m.id) ? ' is-on' : ''}`} aria-pressed={picked.includes(m.id)}
                data-testid="raw-team-member" onClick={() => setPicked((p) => (p.includes(m.id) ? p.filter((x) => x !== m.id) : [...p, m.id]))}>
                {m.displayName}
              </button>
            ))}
          </div>
          {error === null ? null : <p className="tsend__error" role="alert">{error}</p>}
          <div className="tsend__foot">
            <button type="button" className="button button--ghost" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="button" className="button" disabled={picked.length === 0} data-testid="raw-team-share"
              onClick={() => { void onShare(picked).then(() => { setPicked([]); dialog.current?.close(); }); }}>
              Share
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

export function TailorRawMaterial({ vendorId, vendorName }: { vendorId: string; vendorName: string }): React.ReactElement {
  /* Inventory's low-stock link opens this tab with `?restock=<item>`: the workshop is asked to arrange more. */
  const restock = useSearchParams().get('restock');
  const [phase, setPhase] = useState<Phase>('loading');
  const [rows, setRows] = useState<Row[]>([]);
  const [shares, setShares] = useState<Share[]>([]);
  const [vendors, setVendors] = useState<string[]>([]);
  const [breakdown, setBreakdown] = useState<TailorBreakdown | null>(null);
  const [tab, setTab] = useState<'send' | 'arrange'>(restock === null ? 'send' : 'arrange');
  const [form, setForm] = useState(restock === null ? EMPTY : { ...EMPTY, title: `Restock: ${restock}`.slice(0, 200) });
  const [image, setImage] = useState<File | null>(null);
  const [imageKey, setImageKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; requestId: string | null } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([
      fetch(`/api/project-material-requests?vendorId=${vendorId}`).catch(() => null),
      fetch(`/api/tailors/${vendorId}/raw-material-shares`).catch(() => null),
    ]);
    if (r === null || !r.ok) { setPhase('failed'); return; }
    setRows(((await r.json()) as { requests: Row[] }).requests.filter((x) => x.status !== 'cancelled'));
    if (s !== null && s.ok) setShares(((await s.json()) as { shares: Share[] }).shares);
    setPhase('ready');
  }, [vendorId]);

  useEffect(() => {
    void load();
    void fetch('/api/vendors').then((r) => (r.ok ? r.json() : null))
      .then((b: { vendors?: { name: string; retiredAt: string | null }[] } | null) =>
        setVendors((b?.vendors ?? []).filter((v) => v.retiredAt === null).map((v) => v.name)))
      .catch(() => undefined);
    void fetch('/api/tailor-breakdown').then((r) => (r.ok ? r.json() : null))
      .then((b: TailorBreakdown | null) => setBreakdown(b)).catch(() => undefined);
  }, [load]);

  const list = rows.filter((r) => r.direction === tab);
  const count = (d: 'send' | 'arrange'): number => rows.filter((r) => r.direction === d).length;

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.title.trim() === '') { setError('Name the material.'); return; }
    setBusy(true);
    try {
      const text = (v: string): string | undefined => (v.trim() === '' ? undefined : v.trim());
      const r = await fetch('/api/project-material-requests', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          vendorId, title: form.title.trim(), direction: tab, quantity: text(form.quantity), unit: text(form.unit),
          supplierName: text(form.supplier), spec: text(form.spec),
        }),
      });
      const body = await r.json().catch(() => ({})) as { request?: { id: string }; error?: string };
      if (!r.ok || body.request === undefined) { setError(body.error ?? `Not added (${r.status}).`); return; }
      if (image !== null) {
        const up = await uploadFile(image, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in up) { setError(`The row was added; the image was not: ${up.error}`); }
        else {
          const p = await fetch(`/api/material-requests/${body.request.id}/photos`, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: form.title.trim().slice(0, 120), ...up }),
          });
          if (!p.ok) setError('The row was added; the image was not saved. Try attaching it again.');
        }
      }
      setForm(EMPTY); setImage(null); setImageKey((k) => k + 1);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (id: string, status: string): Promise<void> => {
    const r = await fetch(`/api/material-requests/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status }),
    });
    if (!r.ok) setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not changed (${r.status}).`);
    await load();
  };

  const share = async (to: 'tailor' | 'admin' | 'team', memberIds: string[] = []): Promise<void> => {
    setBusy(true); setError(null); setDone(null);
    try {
      const r = await fetch(`/api/tailors/${vendorId}/raw-material-sends`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(to === 'team' ? { to, memberIds } : { to }),
      });
      const body = await r.json().catch(() => ({})) as { requestId?: string; error?: string };
      if (!r.ok) { setError(body.error ?? `Not shared (${r.status}).`); return; }
      setDone({ text: to === 'tailor' ? `Shared with ${vendorName}.` : to === 'admin' ? 'Shared with admin, for the records.' : 'Shared with your team.', requestId: body.requestId ?? null });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const labelOf = (key: string | null): string | null => {
    if (key === null) return null;
    const s = breakdown?.scenes.find((x) => x.key === key);
    return s === undefined ? 'a scene no longer in the breakdown' : sceneLabel(s, breakdownNumbersScenes(breakdown));
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="raw-failed"><p className="tsend__error" role="alert">The raw-material lists could not be read. This is a failed request, not an empty list.</p></section>;
  }
  return (
    <>
      <section className="tsend" data-testid="raw" data-phase={phase}>
        <div className="tsend__head">
          <div>
            <h3 className="tsend__title">Raw material</h3>
            <p className="tsend__lede">What we are sending to {vendorName}, and what we need them to arrange.</p>
          </div>
        </div>
        <div className="tsend__subtabs" role="tablist" aria-label="Lists">
          {([['send', 'We are sending'], ['arrange', 'Tailor to arrange']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tsend__subtab${tab === k ? ' is-on' : ''}`}
              data-testid={`raw-tab-${k}`} onClick={() => setTab(k)}>
              {l} <span className="tsend__n" data-testid={`raw-count-${k}`}>{count(k)}</span>
            </button>
          ))}
        </div>
        <form onSubmit={(e) => { void add(e); }} data-testid="raw-form">
          <div className="tsend__scroll">
            <table className="tsend__table traw__table">
              <thead><tr><th><span className="visually-hidden">Image</span></th><th>Material</th><th>Qty</th><th>Unit</th><th>Vendor</th><th>Notes</th><th>Status</th><th><span className="visually-hidden">Remove</span></th></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} data-testid="raw-row" data-request={r.id}>
                    <td>{r.imageUrl === null ? <span className="tsend__hint">—</span> : <img src={r.imageUrl} alt="" className="traw__thumb" />}</td>
                    <td><b>{r.title}</b>{r.sceneKey === null ? null : <span className="tsend__hint"> · {labelOf(r.sceneKey)}</span>}</td>
                    <td>{r.quantity ?? '—'}</td>
                    <td>{r.unit ?? '—'}</td>
                    <td>{r.supplierName ?? '—'}</td>
                    <td>{r.spec ?? ''}</td>
                    <td>
                      <select className="traw__status" value={r.status} aria-label={`Status of ${r.title}`} data-testid="raw-status"
                        onChange={(e) => { void setStatus(r.id, e.target.value); }}>
                        {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    </td>
                    <td>
                      <ConfirmAction label={<><span aria-hidden="true">×</span><span className="visually-hidden">Remove {r.title}</span></>}
                        confirmLabel="Remove from the list" consequence={`Take “${r.title}” off the list? It is kept as cancelled, so the record of having asked stays.`}
                        onConfirm={() => { void setStatus(r.id, 'cancelled'); }} testid={`raw-remove-${r.id}`} className="tsend__rm" />
                    </td>
                  </tr>
                ))}
                {phase === 'ready' && list.length === 0 ? (
                  <tr><td colSpan={8} className="tsend__hint" data-testid="raw-empty">No items yet — add one below.</td></tr>
                ) : null}
                <tr className="traw__add">
                  <td>
                    <label className="traw__pick" title="Reference image">
                      <span className="visually-hidden">Reference image</span>
                      <span aria-hidden="true">{image === null ? '+' : '✓'}</span>
                      <input key={imageKey} type="file" className="visually-hidden" accept={IMAGE_TYPES.join(',')} data-testid="raw-image"
                        onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
                    </label>
                  </td>
                  <td><input className="phx__input" value={form.title} maxLength={200} placeholder="+ Add item — e.g. Charcoal wool"
                    aria-label="Material" data-testid="raw-title" onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></td>
                  <td><input className="phx__input traw__narrow" value={form.quantity} maxLength={60} placeholder="12" aria-label="Quantity"
                    data-testid="raw-qty" onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></td>
                  <td><input className="phx__input traw__narrow" value={form.unit} maxLength={20} placeholder="m" aria-label="Unit"
                    data-testid="raw-unit" onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} /></td>
                  <td><input className="phx__input" value={form.supplier} maxLength={120} placeholder="Vendor name" list="raw-vendors" aria-label="Vendor"
                    data-testid="raw-vendor" onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))} />
                    <datalist id="raw-vendors">{vendors.map((v) => <option key={v} value={v} />)}</datalist></td>
                  <td><input className="phx__input" value={form.spec} maxLength={2000} placeholder="Colour, GSM, notes" aria-label="Notes"
                    data-testid="raw-notes" onChange={(e) => setForm((f) => ({ ...f, spec: e.target.value }))} /></td>
                  <td colSpan={2}><button type="submit" className="button button--sm" disabled={busy || !hydrated} data-testid="raw-add">Add</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </form>
        {error === null ? null : <p className="tsend__error" role="alert" data-testid="raw-error">{error}</p>}
        <div className="tsend__share">
          <span className="tsend__hint">Share this list:</span>
          <button type="button" className="button" disabled={busy || !hydrated || rows.length === 0} data-testid="raw-share-tailor"
            onClick={() => { void share('tailor'); }}>Share with {vendorName}</button>
          <button type="button" className="button button--ghost" disabled={busy || !hydrated || rows.length === 0} data-testid="raw-share-admin"
            onClick={() => { void share('admin'); }}>Share with admin (records)</button>
          <ShareWithTeam disabled={busy || !hydrated || rows.length === 0} onShare={(ids) => share('team', ids)} />
        </div>
        {done === null ? null : (
          <p className="tsend__done" role="status" data-testid="raw-shared">
            {done.text}{done.requestId === null ? null : <> <Link href={hrefFor('tailor-request', done.requestId)}>Open the request</Link></>}
          </p>
        )}
        {shares.length === 0 ? null : (
          <ul className="tsend__log" data-testid="raw-shares">
            {shares.map((s) => (
              <li key={s.id} data-testid="raw-share-line">
                {dayText(s.createdAt)} · shared with {s.audience === 'tailor' ? vendorName : s.audience === 'admin' ? 'admin (records)' : s.members.join(', ')}
                <span className="tsend__hint"> · by {s.createdBy}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <details className="tsend__fold" data-testid="team-notes-fold">
        <summary>Team notes about this workshop</summary>
        <p className="tsend__hint">Members of your team only. {vendorName} never sees these notes.</p>
        <TeamThread vendorId={vendorId} vendorName={vendorName} requests={rows.map((r) => ({ id: r.id, title: r.title }))} sceneLabel={labelOf}
          version={shares.length} />
      </details>
    </>
  );
}
