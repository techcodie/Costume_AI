'use client';

/**
 * The teacher's profile header controls: the photo's ✎, his ID card (front
 * and back, a card PDF, share), Share, Copy spec and the PDF. Each says what
 * happened in words beside it; nothing claims a copy or a save that did not
 * happen.
 */
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import type { CharacterMeasurements } from '../../lib/api';
import { PC_MEASURES, PC_OTHER, hue } from '../../lib/pc';
import type { PcProduction } from '../../lib/pc-character';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../../lib/upload';
import { hrefFor } from '../../lib/entities';

function useSay(): [string | null, (m: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  return [msg, (m: string) => { setMsg(m); window.setTimeout(() => setMsg(null), 2600); }];
}

export function AvatarEdit({ characterId, name, photoUrl, disabled }: { characterId: string; name: string; photoUrl: string | null; disabled: boolean }): React.ReactElement {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, say] = useSay();
  const pick = async (file: File | undefined): Promise<void> => {
    if (file === undefined) return;
    setBusy(true);
    const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
    if ('error' in up) { say(up.error); setBusy(false); return; }
    const r = await fetch(`/api/character-profile/${characterId}/profile`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(up) }).catch(() => null);
    setBusy(false);
    if (r === null || !r.ok) { say('The photo was not saved. Try again.'); return; }
    router.refresh();
  };
  return (
    <div style={{ position: 'relative' }}>
      <div className="pc-av pc-lg" aria-hidden="true" data-testid="pc-character-photo"
        style={photoUrl !== null ? { backgroundImage: `url(${photoUrl})`, backgroundSize: 'cover', backgroundPosition: 'center 30%' } : { background: hue(name) }}>
        {photoUrl === null ? name.slice(0, 2) : null}
      </div>
      {disabled ? null : (
        <label className="pc-avedit" title="Upload profile photo" aria-label="Upload profile photo">
          {busy ? '…' : '✎'}
          <input type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} data-testid="pc-photo-input" />
        </label>
      )}
      {msg === null ? null : <p role="status" className="pc-mut" style={{ fontSize: 11.5, maxWidth: 160 }}>{msg}</p>}
    </div>
  );
}

/** His barcode: bar widths from the ID's own characters, so the same ID always draws the same bars. */
function Bars({ of }: { of: string }): React.ReactElement {
  return <>{[...`${of}${of}`].map((ch, i) => { const n = ch.codePointAt(0) ?? 0; return <i key={i} style={{ width: 1 + (n % 3), marginRight: 1 + ((n >> 2) % 2) }} />; })}</>;
}

export function IdCard({ characterId, name, actor, photoUrl, standing, production, phone, email }: {
  characterId: string; name: string; actor: string | null; photoUrl: string | null; standing: string | null; production: PcProduction;
  phone: string | null; email: string | null;
}): React.ReactElement {
  const [flip, setFlip] = useState(false);
  const [msg, say] = useSay();
  /* His ID: the production's initials and a number. The number here is the character's own id, so it names one character, always. */
  const initials = production.title.replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 3) || 'PRJ';
  const id = `CAI-${initials}-${characterId.slice(0, 4).toUpperCase()}`;
  const house = production.houseName ?? 'the production';
  const printCard = (): void => {
    document.body.classList.add('pc-printing-card');
    const done = (): void => { document.body.classList.remove('pc-printing-card'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };
  const share = async (): Promise<void> => {
    try { await navigator.clipboard.writeText(`${window.location.origin}/characters/${characterId}`); say('Link copied'); } catch { say('Copy the address from the bar above'); }
  };
  return (
    <div data-testid="pc-id-card">
      <div className="pc-idw">
        <div className={`pc-idc${flip ? ' pc-fl' : ''}`} onClick={() => setFlip(!flip)} title="Click to flip" role="button" tabIndex={0}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFlip(!flip); } }} aria-label={`ID card, ${flip ? 'back' : 'front'}. Press to flip.`}>
          <div className="pc-idf">
            <div className="pc-ib"><b>Costume<em>AI</em></b><span>COSTUME DEPT · ON-LOCATION PASS</span></div>
            <div className="pc-ib2">
              <div className="pc-idp" style={photoUrl !== null ? { backgroundImage: `url(${photoUrl})` } : { background: hue(name) }}>{photoUrl === null ? name.slice(0, 1) : null}</div>
              <div className="pc-idn"><h4>{name}</h4><div className="pc-ids">{actor ?? 'Cast'}</div><div className="pc-idj" title={production.title}>{production.title}</div>
                <div className="pc-idt">{standing ?? 'Cast'}{production.contentLabel === null ? '' : ` · ${production.contentLabel}`}</div></div>
            </div>
            <div className="pc-idfo"><span className="pc-mono" data-testid="pc-id-number">ID {id}</span><span className="pc-mono">{production.shootStart === null ? 'Production pass' : `Shoot ${production.shootStart}`}</span></div>
          </div>
          <div className="pc-idb">
            <div className="pc-idm" />
            <div className="pc-idk">
              <div><small>Phone</small>{phone ?? production.contactPhone ?? '—'}</div>
              <div><small>Email</small>{email ?? production.contactEmail ?? '—'}</div>
              <div><small>Production</small>{house}</div>
              <div><small>Production contact</small>{production.contactPhone ?? '—'}</div>
            </div>
            <div className="pc-ibc"><Bars of={id} /></div>
            <div className="pc-idnote">Valid only with {production.title}. If found, please return to {house}.</div>
          </div>
        </div>
      </div>
      <div className="pc-idbar">
        <button type="button" onClick={() => setFlip(!flip)} data-testid="pc-id-flip">{flip ? 'Front' : 'Back'} view</button>
        <button type="button" onClick={printCard} data-testid="pc-id-pdf">⬇ Card PDF</button>
        <button type="button" onClick={() => { void share(); }}>Share</button>
      </div>
      {msg === null ? null : <p role="status" className="pc-mut" style={{ fontSize: 11.5 }}>{msg}</p>}
    </div>
  );
}

export function ShareLink({ path }: { path: string }): React.ReactElement {
  const [msg, say] = useSay();
  return (
    <>
      <button type="button" data-testid="pc-share" onClick={() => {
        void navigator.clipboard.writeText(`${window.location.origin}${path}`).then(() => say('Link copied'), () => say('Copy the address from the bar above'));
      }}>Share</button>
      {msg === null ? null : <span role="status" className="pc-mut pc-mono" style={{ fontSize: 11.5 }}>{msg}</span>}
    </>
  );
}

/** His "Copy spec": the character, the actor, and every measurement as CSV, an empty cell where nobody has measured. */
export function specCsv(name: string, actor: string, m: CharacterMeasurements | null): string {
  const rec = (m ?? {}) as unknown as Record<string, number | string | null | undefined>;
  const rows: string[][] = [['Character', name], ['Actor', actor],
    ...PC_MEASURES.map((x) => [`${x.label} (${x.unit})`, rec[x.field] === null || rec[x.field] === undefined ? '' : String(rec[x.field])]),
    ...PC_OTHER.map((x) => [x.label, rec[x.field] === null || rec[x.field] === undefined ? '' : String(rec[x.field])])];
  return rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
}

export function CopySpec({ name, actor, measurements }: { name: string; actor: string; measurements: CharacterMeasurements | null }): React.ReactElement {
  const [msg, say] = useSay();
  return (
    <>
      <button type="button" data-testid="pc-copy-spec" onClick={() => {
        void navigator.clipboard.writeText(specCsv(name, actor, measurements)).then(() => say('Spec copied as CSV'), () => say('Copying is not allowed in this browser'));
      }}>Copy spec</button>
      {msg === null ? null : <span role="status" className="pc-mut pc-mono" style={{ fontSize: 11.5 }} data-testid="pc-copy-spec-said">{msg}</span>}
    </>
  );
}

/** His PDF: the full spec once all six sections are done; until then a draft, said to be one. */
export function PdfButton({ characterId, done, total }: { characterId: string; done: number; total: number }): React.ReactElement {
  if (done === total) return <a className="pc-pri pc-a" href={hrefFor('character', characterId, { view: 'spec' })} data-testid="pc-pdf">⬇ Download PDF</a>;
  return (
    <>
      <button type="button" className="pc-pri" disabled title="Fill every section to unlock" data-testid="pc-pdf-locked">⬇ PDF · {done} of {total} sections done</button>
      <a className="pc-btn pc-ghost pc-a" href={hrefFor('character', characterId, { view: 'spec', query: { draft: '1' } })} style={{ textDecoration: 'underline' }} data-testid="pc-pdf-draft">Download draft</a>
    </>
  );
}
