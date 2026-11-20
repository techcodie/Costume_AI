'use client';

/**
 * THE SETUP'S PARTS THAT ONLY EXIST ON THE SERVER — Update 5, Prompt 3.
 *
 *   TeamKyc              identity documents per team member (D12)
 *   PlannedScenes        scenes planned before the script exists (D10)
 *   ProjectImportBanners the offer to move what this browser kept (2d)
 *
 * ── KYC, AS THE DESIGN DRAWS IT, MADE SAFE ──
 *
 * Optional. Uploading needs a tick that the person agreed to share it, which
 * is stored with the document. The file is a `kyc` file: only the studio's
 * owners and admins can open it, and every opening is recorded (the API
 * refuses everyone else). The ID number itself is never typed or stored. A
 * member card shows only badges ("Aadhaar ✓"), as the design's `memberCard`.
 */
import { useCallback, useEffect, useState } from 'react';

import { uploadFile } from '../lib/files';
import { PROJECT_COLLECTIONS, type TeamMember } from '../lib/project-preview';
import { newId } from '../lib/preview-store';
import { recordUrl, saveRecord } from '../lib/use-record';
import { ImportBanner } from './ImportBanner';
import { toast } from './Preview';

export const KYC_LABEL: Record<string, string> = { aadhaar: 'Aadhaar', gst: 'GST certificate', other: 'PAN or other ID' };

type ServerMember = TeamMember & { kyc?: string[] };

function KycRow({ projectId, member }: { projectId: string; member: ServerMember }): React.ReactElement {
  const [kinds, setKinds] = useState<string[]>(member.kyc ?? []);
  const [kind, setKind] = useState('aadhaar');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const docs = `/api/project-records/${encodeURIComponent(projectId)}/team/${encodeURIComponent(member.id)}/documents`;

  const add = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    if (!consent) { toast('Tick that this person agreed to share the document first.'); return; }
    setBusy(true);
    try {
      const up = await uploadFile(file, { kind: 'kyc' });
      if (!up.ok) { toast(up.error); return; }
      const r = await fetch(docs, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, fileId: up.file.id, consent: true }) });
      if (!r.ok) { toast(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'The document was not saved.'); return; }
      setKinds((k) => [...new Set([...k, kind])].sort());
      setConsent(false);
      toast(`${KYC_LABEL[kind] ?? kind} saved for ${member.name || 'this member'}`);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (k: string): Promise<void> => {
    const r = await fetch(`${docs}/${k}`, { method: 'DELETE' });
    if (!r.ok && r.status !== 404) { toast('The document was not removed.'); return; }
    setKinds((list) => list.filter((x) => x !== k));
    toast('Removed');
  };

  return (
    <li className="psu__kyc" data-testid="kyc-member" data-member={member.id}>
      <b>{member.name || 'Unnamed member'}</b>
      <span className="psu__kyc-badges">
        {kinds.length === 0 ? <span className="psu__hint">No documents</span> : kinds.map((k) => (
          <span key={k} className="psu__kyc-badge" data-testid="kyc-badge" data-kind={k}>
            {KYC_LABEL[k] ?? k} ✓
            <button type="button" className="psu__kyc-remove" aria-label={`Remove ${KYC_LABEL[k] ?? k}`} onClick={() => { void remove(k); }}>×</button>
          </span>
        ))}
      </span>
      <select className="phx__input" aria-label={`Document for ${member.name || 'this member'}`} value={kind} onChange={(e) => setKind(e.target.value)} data-testid="kyc-kind">
        {Object.entries(KYC_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
      <label className="psu__kyc-consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="kyc-consent" />
        This person agreed to share this document with the production
      </label>
      <label className={`button button--ghost button--sm${consent && !busy ? '' : ' is-disabled'}`}>
        {busy ? 'Uploading…' : 'Upload (PDF, PNG or JPEG)'}
        <input type="file" accept="application/pdf,image/png,image/jpeg" className="visually-hidden" disabled={!consent || busy}
          data-testid="kyc-file" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
    </li>
  );
}

export function TeamKyc({ projectId, team }: { projectId: string | null; team: ServerMember[] }): React.ReactElement {
  const saved = team.filter((m) => Array.isArray(m.kyc));
  return (
    <section className="psu__stack" data-testid="setup-kyc" aria-labelledby="kyc-heading">
      <h3 id="kyc-heading" className="psu__h3">Identity documents</h3>
      <p className="psu__hint">
        Optional: Aadhaar, a GST certificate, or PAN or another ID. Only the studio&apos;s owners and admins can open them, every opening is
        recorded, and they never appear on a print or an export. The ID number itself is never typed in.
      </p>
      {projectId === null ? <p className="psu__hint">Create the production first; documents are added to saved team members.</p>
        : saved.length === 0 ? <p className="psu__hint">Save the team first; documents are added to saved team members.</p>
          : <ul className="psu__list">{saved.map((m) => <KycRow key={m.id} projectId={projectId} member={m} />)}</ul>}
    </section>
  );
}

interface Planned { id: string; number: string; title: string; characters: string[] }

/** D10: scenes planned before a script exists. Never the parser's scenes, never a breakdown key. */
export function PlannedScenes({ projectId }: { projectId: string | null }): React.ReactElement | null {
  const [items, setItems] = useState<Planned[] | null>(null);
  const [locked, setLocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const [title, setTitle] = useState('');
  const [number, setNumber] = useState('');
  const [who, setWho] = useState('');

  const load = useCallback(async () => {
    if (projectId === null) return;
    try {
      const r = await fetch(recordUrl(projectId, 'planned-scenes'), { cache: 'no-store' });
      if (!r.ok) { setFailed(true); return; }
      const body = await r.json() as { items: Planned[]; locked: boolean };
      setItems(body.items);
      setLocked(body.locked);
    } catch { setFailed(true); }
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);

  if (projectId === null) return <p className="psu__hint">Create the production first to plan its scenes.</p>;
  if (failed) return <p className="pvw__note is-refused" role="alert">The planned scenes could not be read — refresh to try again.</p>;
  if (items === null) return <p className="psu__hint" aria-live="polite">Reading the planned scenes…</p>;
  if (locked && items.length === 0) return null;

  const write = async (next: Planned[]): Promise<void> => {
    const r = await saveRecord(projectId, 'planned-scenes', next, items);
    if (!r.ok) { toast(r.error); return; }
    setItems(r.value as Planned[]);
  };
  const add = async (): Promise<void> => {
    if (title.trim() === '') { toast('Give the scene a title.'); return; }
    await write([...items, { id: newId(), number: number.trim(), title: title.trim(), characters: who.split(',').map((x) => x.trim()).filter((x) => x !== '') }]);
    setTitle(''); setNumber(''); setWho('');
  };

  return (
    <section className="psu__stack" data-testid="planned-scenes" aria-labelledby="planned-heading">
      <h3 id="planned-heading" className="psu__h3">{locked ? 'Planned before the script' : 'Planned scenes'}</h3>
      <p className="psu__hint">
        {locked
          ? 'Written before the script was parsed. The scenes above are the script’s; these stay as they were, and can be removed.'
          : 'Plan scenes before the script arrives. Once a script is parsed its scenes take over, and these are kept apart, never merged into them.'}
      </p>
      {items.length === 0 ? <p className="psu__hint">No scenes planned yet.</p> : (
        <ol className="psu__scenes">
          {items.map((s) => (
            <li key={s.id} data-testid="planned-scene" data-planned={s.id}>
              {s.number === '' ? null : <span className="psu__mono">{s.number} · </span>}{s.title}
              {s.characters.length === 0 ? null : <span className="psu__hint"> — {s.characters.join(', ')}</span>}
              <button type="button" className="button button--ghost button--sm" onClick={() => { void write(items.filter((x) => x.id !== s.id)); }}>Remove</button>
            </li>
          ))}
        </ol>
      )}
      {locked ? null : (
        <div className="psu__row">
          <input className="phx__input" aria-label="Scene number" placeholder="No." value={number} onChange={(e) => setNumber(e.target.value)} data-testid="planned-number" />
          <input className="phx__input" aria-label="Scene title" placeholder="What happens" value={title} onChange={(e) => setTitle(e.target.value)} data-testid="planned-title" />
          <input className="phx__input" aria-label="Characters" placeholder="Characters, comma-separated" value={who} onChange={(e) => setWho(e.target.value)} data-testid="planned-characters" />
          <button type="button" className="button button--ghost" onClick={() => { void add(); }} data-testid="planned-add">+ Plan a scene</button>
        </div>
      )}
    </section>
  );
}

/** The offer to move what this browser kept for this production to the team, one banner per collection. */
export function ProjectImportBanners({ projectId }: { projectId: string }): React.ReactElement {
  const list = (collection: string, fileFields?: { field: string; kind: 'picture' | 'audio' }[]) => ({
    storeKey: `project:${projectId}:${collection}`, collection, projectId,
    itemsOf: (doc: unknown) => (Array.isArray(doc) ? doc as Record<string, unknown>[] : []),
    ...(fileFields === undefined ? {} : { fileFields }),
  });
  const single = (collection: string, fileFields?: { field: string; kind: 'picture' | 'audio' }[]) => ({
    storeKey: `project:${projectId}:${collection}`, collection, projectId,
    itemsOf: (doc: unknown) => (doc === null || typeof doc !== 'object' ? [] : [{ ...(doc as Record<string, unknown>), id: collection }]),
    ...(fileFields === undefined ? {} : { fileFields }),
  });
  const specs = [
    single(PROJECT_COLLECTIONS.details, [{ field: 'bannerFileId', kind: 'picture' }]),
    list(PROJECT_COLLECTIONS.team),
    list(PROJECT_COLLECTIONS.locations),
    list(PROJECT_COLLECTIONS.songs, [{ field: 'audioFileId', kind: 'audio' }]),
    list(PROJECT_COLLECTIONS.merch, [{ field: 'imageFileId', kind: 'picture' }]),
    list(PROJECT_COLLECTIONS.brands, [{ field: 'imageFileId', kind: 'picture' }]),
    list(PROJECT_COLLECTIONS.terms),
    single(PROJECT_COLLECTIONS.proposal),
  ];
  return <>{specs.map((s) => <ImportBanner key={s.collection} spec={s} />)}</>;
}
