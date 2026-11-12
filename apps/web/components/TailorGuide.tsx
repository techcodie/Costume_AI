'use client';

/**
 * THE MEASUREMENT GUIDE TAB (design 9930–10054).
 *
 * Left: the measurement glossary — the drawings redrawn from the design in
 * token colours, and the library's own definitions (`MeasurementGlossary`,
 * which reads `pom_definitions`). Right: study materials — a link or an
 * uploaded PDF, each with who added it and when. A PDF downloads as an
 * attachment; it is never opened inline.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { addedBy } from '../lib/tailors';
import { uploadFile } from '../lib/upload';
import { ConfirmAction } from './ConfirmAction';
import { LineArt } from './LineArt';
import { MeasurementGlossary } from './MeasurementGlossary';

const DRAWN: readonly { key: string; term: string; how: string }[] = [
  { key: 'chest', term: 'Chest', how: 'Around the fullest part of the chest, under the arms, tape level with the ground.' },
  { key: 'waist', term: 'Waist', how: 'Around the natural waist — the narrowest point above the navel.' },
  { key: 'sleeve', term: 'Sleeve', how: 'From the shoulder seam to the wrist bone, the arm slightly bent.' },
  { key: 'inseam', term: 'Inseam', how: 'From the crotch to the ankle along the inside of the leg.' },
  { key: 'shoulder', term: 'Shoulder', how: 'Seam point to seam point across the back.' },
  { key: 'hip', term: 'Hip', how: 'Around the fullest part of the hips.' },
];

interface Doc {
  id: string; title: string; url: string | null; appPath: string | null; isFile: boolean; filename: string | null;
  byteSize: number | null; note: string | null; createdBy: string; createdAt: string;
}

function StudyMaterials({ vendorId }: { vendorId: string }): React.ReactElement {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const r = await fetch(`/api/tailors/${vendorId}/documents`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setDocs(((await r.json()) as { documents: Doc[] }).documents);
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const add = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (title.trim() === '') { setError('Give the material a title.'); return; }
    if ((url.trim() === '') === (file === null)) { setError('Give either a link or a PDF — one of them.'); return; }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = { title: title.trim(), note: note.trim() === '' ? null : note.trim() };
      if (file !== null) {
        const up = await uploadFile(file, ['application/pdf'], 20 * 1024 * 1024);
        if ('error' in up) { setError(up.error); return; }
        payload['sha256'] = up.sha256;
        payload['filename'] = file.name.slice(0, 200);
      } else {
        payload['url'] = url.trim();
      }
      const r = await fetch(`/api/tailors/${vendorId}/documents`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
      });
      if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
      setTitle(''); setUrl(''); setNote(''); setFile(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="tprof__panel" data-testid="study-materials" data-hydrated={hydrated ? 'true' : 'false'}>
      <div className="tprof__panel-head"><h3 className="tprof__panel-title">Study materials</h3></div>
      <p className="tprof__muted">Guides and references for this workshop: a link, or a PDF your team uploads.</p>
      <form className="tprof__doc-form" onSubmit={(e) => { void add(e); }} data-testid="doc-form">
        <input className="phx__input" placeholder="Title" value={title} maxLength={200} aria-label="Title"
          data-testid="doc-title" onChange={(e) => setTitle(e.target.value)} />
        <input className="phx__input" placeholder="Link (https://) — or choose a PDF below" value={url} maxLength={500}
          aria-label="Link" data-testid="doc-url" onChange={(e) => setUrl(e.target.value)} />
        <input type="file" accept="application/pdf" aria-label="PDF" disabled={!hydrated} data-testid="doc-file"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <input className="phx__input" placeholder="Note (optional)" value={note} maxLength={1000} aria-label="Note"
          onChange={(e) => setNote(e.target.value)} />
        <button type="submit" className="button button--sm" disabled={busy || !hydrated} data-testid="doc-save">
          {busy ? 'Saving…' : '+ Add material'}
        </button>
      </form>
      {error === null ? null : <p className="tprof__error" role="alert" data-testid="doc-error">{error}</p>}
      {failed ? <p className="tprof__error" role="alert">The materials could not be read.</p> : null}
      {docs !== null && docs.length === 0 ? (
        <div className="libgrid__empty" data-testid="docs-empty"><LineArt name="document" /><p>No study materials yet.</p></div>
      ) : null}
      <ul className="tprof__docs">
        {(docs ?? []).map((d) => (
          <li key={d.id} className="tprof__doc" data-testid="doc" data-doc={d.id}>
            <b>{d.title}</b>
            {d.isFile
              ? <a href={`/api/vendor-document-file/${d.id}`} download data-testid="doc-download">Download PDF{d.byteSize === null ? '' : ` · ${Math.max(1, Math.round(d.byteSize / 1024))} KB`}</a>
              : d.appPath !== null
                ? <Link href={d.appPath} data-testid="doc-sheet">Open measurement sheet</Link>
                : <a href={d.url ?? '#'} target="_blank" rel="noopener noreferrer">Open link ↗</a>}
            {d.note === null ? null : <p>{d.note}</p>}
            <span className="tprof__who">{addedBy(d.createdBy, d.createdAt)}</span>
            <ConfirmAction label="Delete" confirmLabel="Delete material" consequence={`Remove “${d.title}”? It cannot be undone.`}
              onConfirm={() => { void fetch(`/api/vendor-documents/${d.id}`, { method: 'DELETE' }).then(load); }}
              testid={`doc-delete-${d.id}`} className="button button--ghost button--small" />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TailorGuide({ vendorId }: { vendorId: string }): React.ReactElement {
  return (
    <div className="tprof__two">
      <section className="tprof__panel" data-testid="measurement-guide">
        <div className="tprof__panel-head"><h3 className="tprof__panel-title">Measurement glossary</h3></div>
        <p className="tprof__muted">A drawing for every term, so the costume team and the workshop measure the same way.</p>
        <ul className="tprof__glossary">
          {DRAWN.map((d) => (
            <li key={d.key} className="tprof__gloss" data-testid="gloss" data-term={d.key}>
              <LineArt name={d.key} />
              <b>{d.term}</b>
              <p>{d.how}</p>
            </li>
          ))}
        </ul>
        <MeasurementGlossary />
      </section>
      <StudyMaterials vendorId={vendorId} />
    </div>
  );
}
