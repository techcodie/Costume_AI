'use client';

/**
 * HIS TWO DIALOGS THAT EVERY COMMERCE PAGE OPENS (sir's 7 December file, the
 * "share to team DM / WhatsApp" and "Save to My Library" blocks), on real rows.
 *
 *   ShareDialog — "Share with your team": the studio's other members (GET
 *   /api/share/team), a note, Send DM (a notification to each one chosen,
 *   POST /api/share), WhatsApp (opens WhatsApp with the note and the page's
 *   address; nothing is sent by the studio) and Copy link.
 *
 *   SaveDialog — "Save to My Library": the folders the studio has named in
 *   that area (GET /api/library/saves?area=), or a new one; Save files the
 *   thing there (POST /api/library/saves), Remove takes it out. A folder is a
 *   name the studio gave; his three starting names are offered until the
 *   studio has folders of its own, and become folders only when something is
 *   saved in one.
 */
import { useEffect, useState } from 'react';

import { StudioIcon } from '../studio/StudioIcon';
import { TOAST_EVENT } from '../Toast';

export const say = (detail: string): void => { window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail })); };

/** His paper-plane share glyph (`SHI`). */
export function ShareGlyph({ s = 18 }: { s?: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width={s} height={s} aria-hidden="true">
      <path fill="currentColor" d="M21.5 2.6 2.7 9.2c-.8.3-.8 1.4 0 1.7l7.4 3 3 7.4c.3.8 1.4.8 1.7 0l6.6-18.8c.3-.8-.5-1.6-1.3-1.9z" />
      <path d="M10.2 13.9 21 3.1" stroke="rgba(0,0,0,.3)" strokeWidth={1.3} strokeLinecap="round" fill="none" />
    </svg>
  );
}

export interface ShareTarget { title: string; subtitle?: string | undefined; kind: string; link: string; image?: string | null | undefined }
interface Member { id: string; displayName: string; role: string }

export function ShareDialog({ target, onClose }: { target: ShareTarget; onClose: () => void }): React.ReactElement {
  const [members, setMembers] = useState<Member[] | null | 'unread'>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [note, setNote] = useState(`Have a look at "${target.title}"${target.subtitle === undefined ? '' : ` (${target.subtitle})`} on CostumeAI Studio.`);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string>('Copy link');
  const [error, setError] = useState<string | null>(null);
  const address = typeof window === 'undefined' ? target.link : new URL(target.link, window.location.origin).toString();
  useEffect(() => {
    let live = true;
    void fetch('/api/share/team', { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json()) as { members: Member[] }).members : null))
      .catch(() => null)
      .then((m) => { if (live) setMembers(m ?? 'unread'); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const team = members === null || members === 'unread' ? [] : members;
  const send = async (): Promise<void> => {
    if (picked.size === 0) { setError('Pick at least one team member.'); return; }
    setBusy(true);
    const r = await fetch('/api/share', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: [...picked], title: target.title, subtitle: target.subtitle ?? null, note, link: target.link }) }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) { setError(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The message was not sent.'); return; }
    const names = team.filter((m) => picked.has(m.id)).map((m) => m.displayName);
    say(`DM sent to ${names.join(', ')}`);
    onClose();
  };
  return (
    <div className="sv-shr-ov" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="share-dialog">
      <div className="sv-shr-m" role="dialog" aria-label="Share">
        <button type="button" className="sv-shr-x" onClick={onClose} aria-label="Close">×</button>
        <h4>Share with your team</h4>
        <div className="sv-shr-pv">
          {/* eslint-disable-next-line @next/next/no-img-element -- a presigned picture of the thing shared */}
          {target.image == null ? <span><ShareGlyph /></span> : <span><img src={target.image} alt="" /></span>}
          <div><b>{target.title}</b><small>{target.subtitle ?? target.kind}</small></div>
        </div>
        <div className="sv-shr-lb">Send as a DM to</div>
        <div className="sv-shr-tm" data-testid="share-members">
          {members === null ? <small>Reading your team…</small>
            : members === 'unread' ? <small role="alert">Your team could not be read just now.</small>
            : team.length === 0 ? <small>Nobody else is in your studio yet. Invite your team from Settings.</small>
            : team.map((m) => (
              <label key={m.id} className="sv-shr-p" data-member={m.id}>
                <input type="checkbox" checked={picked.has(m.id)} onChange={(e) => {
                  const next = new Set(picked);
                  if (e.currentTarget.checked) next.add(m.id); else next.delete(m.id);
                  setPicked(next); setError(null);
                }} />
                <span><i>{m.displayName.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase()}</i><b>{m.displayName}</b><small>{m.role}</small></span>
              </label>
            ))}
        </div>
        <label className="sv-shr-lb">Add a note
          <textarea rows={2} value={note} maxLength={1500} onChange={(e) => setNote(e.currentTarget.value)} data-testid="share-note" />
        </label>
        {error === null ? null : <p className="sv-mk-err" role="alert">{error}</p>}
        <div className="sv-shr-a">
          <button type="button" className="sv-shr-dm" disabled={busy || team.length === 0} onClick={() => { void send(); }} data-testid="share-dm"><ShareGlyph /> Send DM</button>
          <button type="button" className="sv-shr-wa" onClick={() => { window.open(`https://wa.me/?text=${encodeURIComponent(`${note}\n${address}`)}`, '_blank', 'noopener'); }}>WhatsApp</button>
          <button type="button" onClick={() => {
            void (navigator.clipboard?.writeText(address) ?? Promise.reject(new Error('no clipboard'))).then(() => setCopied('Copied ✓'), () => setCopied('Copy failed'));
            setTimeout(() => setCopied('Copy link'), 1800);
          }}>{copied}</button>
        </div>
      </div>
    </div>
  );
}

export type SaveKind = 'listing' | 'public_listing' | 'shop_product' | 'collection_look' | 'collection_version' | 'board';
export type SaveArea = 'products' | 'plan' | 'mood';
export interface SaveTarget { kind: SaveKind; refId: string; area: SaveArea; name: string; what: string; image?: string | null | undefined }

/** His three starting folder names for saved products, offered until the studio names its own. */
const STARTING: Record<SaveArea, readonly string[]> = {
  products: ['Wishlist', 'Fabric ideas', 'Costume references'],
  plan: ['Collection plans'],
  mood: ['Mood boards'],
};
const AREA_NAME: Record<SaveArea, string> = { products: 'Saved products', plan: 'Movie collection planner', mood: 'Mood boards' };

export function SaveDialog({ target, onClose, onSaved }: { target: SaveTarget; onClose: () => void; onSaved: (saved: boolean) => void }): React.ReactElement {
  const [read, setRead] = useState<{ folders: { name: string; items: number }[]; current: string | null } | null | 'unread'>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [fresh, setFresh] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void fetch(`/api/library/saves?area=${target.area}`, { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json()) as { saves: { kind: string; refId: string; folder: string }[]; folders: { name: string; items: number }[] }) : null))
      .catch(() => null)
      .then((b) => {
        if (!live) return;
        if (b === null) { setRead('unread'); return; }
        const current = b.saves.find((s) => s.kind === target.kind && s.refId === target.refId)?.folder ?? null;
        setRead({ folders: b.folders, current });
        setChoice(current ?? b.folders[0]?.name ?? STARTING[target.area][0] ?? null);
      });
    return () => { live = false; };
  }, [target.area, target.kind, target.refId]);
  const folders = read === null || read === 'unread' ? [] : read.folders.length > 0 ? read.folders
    : STARTING[target.area].map((name) => ({ name, items: 0 }));
  const save = async (): Promise<void> => {
    const folder = fresh.trim() !== '' ? fresh.trim() : choice;
    if (folder === null) { setError('Choose a folder or name a new one.'); return; }
    setBusy(true);
    const r = await fetch('/api/library/saves', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: target.kind, refId: target.refId, folder }) }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) { setError(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'It was not saved.'); return; }
    say(`Saved to My Library › ${AREA_NAME[target.area]} › ${folder}`);
    onSaved(true);
    onClose();
  };
  const remove = async (): Promise<void> => {
    setBusy(true);
    const r = await fetch(`/api/library/saves/${target.kind}/${target.refId}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) { setError('It was not removed.'); return; }
    say('Removed from My Library');
    onSaved(false);
    onClose();
  };
  return (
    <div className="sv-shr-ov" role="presentation" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="save-dialog">
      <div className="sv-shr-m" role="dialog" aria-label="Save to My Library">
        <button type="button" className="sv-shr-x" onClick={onClose} aria-label="Close">×</button>
        <h4>Save to My Library</h4>
        <div className="sv-shr-pv">
          {/* eslint-disable-next-line @next/next/no-img-element -- a presigned picture of the thing saved */}
          {target.image == null ? <span /> : <span><img src={target.image} alt="" /></span>}
          <div><b>{target.name}</b><small>{target.what}</small></div>
        </div>
        <div className="sv-shr-lb">Choose a folder (category)</div>
        <div className="sv-shr-tm" data-testid="save-folders">
          {read === null ? <small>Reading your folders…</small> : read === 'unread' ? <small role="alert">Your folders could not be read just now.</small>
            : folders.map((f) => (
              <label key={f.name} className="sv-shr-p" data-folder={f.name}>
                <input type="radio" name="lbf" checked={choice === f.name && fresh.trim() === ''} onChange={() => { setChoice(f.name); setFresh(''); }} />
                <span><i>{f.name.slice(0, 1).toUpperCase()}</i><b>{f.name}</b><small>{f.items} saved</small></span>
              </label>
            ))}
        </div>
        <label className="sv-shr-lb">Or create a new folder
          <input className="sv-shr-in" maxLength={40} placeholder="e.g. Rajwada fabrics, Bridal ideas" value={fresh} onChange={(e) => setFresh(e.currentTarget.value)} data-testid="save-new-folder" />
        </label>
        <p className="sv-shr-hint">Saved items appear in My Library, under <b>{AREA_NAME[target.area]}</b>, grouped by folder.</p>
        {error === null ? null : <p className="sv-mk-err" role="alert">{error}</p>}
        <div className="sv-shr-a">
          {read !== null && read !== 'unread' && read.current !== null
            ? <button type="button" onClick={() => { void remove(); }} disabled={busy} data-testid="save-remove">Remove</button> : null}
          <button type="button" className="sv-shr-dm" onClick={() => { void save(); }} disabled={busy || read === null || read === 'unread'} data-testid="save-confirm">Save</button>
        </div>
      </div>
    </div>
  );
}
