'use client';

/**
 * THE PATTERNS LIBRARY TAB (preview25 `tpPatterns`, design line 16217; Update 3,
 * Prompt 3b): attach a pattern for this workshop and it is sent — a request
 * that asks for the pattern's code in every message about it.
 *
 * The code is `PT-` and the first eight characters of the pattern's id,
 * derived on every read: it cannot collide, cannot be edited, and is the same
 * on every screen and in every message. The design's `PT-TLW-001` was a counter
 * per workshop, which two people attaching at once would duplicate.
 *
 * The file rules are the Patterns page's: typed by extension AND by its first
 * bytes on the server, and only ever downloaded as an attachment.
 */
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import type { TailorBreakdown } from '../lib/tailors';
import { uploadByExtension } from '../lib/upload';
import { hrefFor } from '../lib/entities';

interface LinkedPattern {
  id: string; code: string; name: string; garment: string; sizes: string | null; projectTitle: string | null;
  characterName: string | null; fileName: string; requestId: string | null;
}
type Phase = 'loading' | 'ready' | 'failed';

/** The pattern library's garment kinds (0099); the free-text name above is what the design calls "Garment". */
const TYPES = ['coat', 'jacket', 'shirt', 'trouser', 'skirt', 'dress', 'vest', 'cape', 'blouse', 'kurta', 'other'] as const;
const EXTENSIONS = ['pdf', 'dxf', 'svg', 'png', 'jpg', 'jpeg'] as const;

export function TailorPatternsSend({ vendorId, vendorName, projectTitle }: {
  vendorId: string; vendorName: string; projectTitle: string | null;
}): React.ReactElement {
  const [phase, setPhase] = useState<Phase>('loading');
  const [patterns, setPatterns] = useState<LinkedPattern[]>([]);
  const [characters, setCharacters] = useState<TailorBreakdown['characters']>([]);
  const [form, setForm] = useState({ characterId: '', name: '', type: 'coat', sizes: '' });
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const [p, b] = await Promise.all([
      fetch(`/api/patterns?vendorId=${vendorId}`).catch(() => null),
      fetch('/api/tailor-breakdown').catch(() => null),
    ]);
    if (p === null || !p.ok) { setPhase('failed'); return; }
    setPatterns(((await p.json()) as { patterns: LinkedPattern[] }).patterns);
    if (b !== null && b.ok) setCharacters(((await b.json()) as TailorBreakdown).characters);
    setPhase('ready');
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const attach = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.name.trim() === '') { setError('Name the garment, e.g. Greatcoat.'); return; }
    if (file === null) { setError('Choose the pattern file.'); return; }
    setBusy(true);
    try {
      const up = await uploadByExtension(file, EXTENSIONS, 20 * 1024 * 1024);
      if ('error' in up) { setError(up.error); return; }
      const r = await fetch('/api/patterns', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(), garment: form.type, fileName: file.name.slice(0, 200), sha256: up.sha256, vendorId,
          ...(form.characterId === '' ? {} : { characterId: form.characterId }),
          ...(form.sizes.trim() === '' ? {} : { sizes: form.sizes.trim() }),
        }),
      });
      if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `Not attached (${r.status}).`); return; }
      setForm((f) => ({ ...f, name: '', sizes: '' }));
      setFile(null);
      setFileKey((k) => k + 1);
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (phase === 'failed') {
    return <section className="tsend" data-testid="patterns-failed"><p className="tsend__error" role="alert">The patterns could not be read. This is a failed request, not an empty library.</p></section>;
  }
  return (
    <>
      <section className="tsend" data-testid="patterns-send" data-phase={phase}>
        <div className="tsend__head">
          <div>
            <h3 className="tsend__title">Patterns library → {vendorName}</h3>
            <p className="tsend__lede">Attach your patterns — each gets a reference code. The workshop downloads the file and quotes the code in every message.</p>
          </div>
        </div>
        <form className="tsend__form" onSubmit={(e) => { void attach(e); }} data-testid="pattern-form">
          <div className="tsend__grid is-four">
            <div className="tsend__field"><span className="tsend__label">Project</span>
              <span className="tsend__readonly" data-testid="pattern-project">{projectTitle ?? 'This production'}</span></div>
            <label className="tsend__field"><span className="tsend__label">Character</span>
              <select className="phx__input" value={form.characterId} data-testid="pattern-character"
                onChange={(e) => setForm((f) => ({ ...f, characterId: e.target.value }))}>
                <option value="">—</option>
                {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select></label>
            <label className="tsend__field"><span className="tsend__label">Garment</span>
              <input className="phx__input" value={form.name} maxLength={120} placeholder="e.g. Greatcoat" data-testid="pattern-name"
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
            <label className="tsend__field"><span className="tsend__label">Sizes</span>
              <input className="phx__input" value={form.sizes} maxLength={40} placeholder="e.g. 38–42" data-testid="pattern-sizes"
                onChange={(e) => setForm((f) => ({ ...f, sizes: e.target.value }))} /></label>
            <label className="tsend__field"><span className="tsend__label">Type</span>
              <select className="phx__input" value={form.type} data-testid="pattern-type"
                onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
                {TYPES.map((t) => <option key={t} value={t}>{t[0]?.toUpperCase()}{t.slice(1)}</option>)}
              </select></label>
            <label className="tsend__field is-wide"><span className="tsend__label">Pattern file</span>
              <input key={fileKey} type="file" accept={EXTENSIONS.map((x) => `.${x}`).join(',')} disabled={!hydrated} data-testid="pattern-file"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <span className="tsend__hint">PDF, DXF, SVG, PNG or JPEG, up to 20 MB.</span></label>
          </div>
          {error === null ? null : <p className="tsend__error" role="alert" data-testid="pattern-error">{error}</p>}
          <div className="tsend__foot">
            <button type="submit" className="button" disabled={busy || !hydrated} data-testid="pattern-attach">{busy ? 'Attaching…' : '+ Attach pattern'}</button>
          </div>
        </form>
      </section>
      <section className="tsend" data-testid="patterns-linked">
        <h3 className="tsend__title">Linked patterns <span className="tsend__n" data-testid="patterns-linked-count">{patterns.length}</span></h3>
        {phase === 'ready' && patterns.length === 0 ? (
          <p className="tsend__empty" data-testid="patterns-empty">No patterns linked yet.</p>
        ) : (
          <div className="tsend__scroll">
            <table className="tsend__table">
              <thead><tr><th>Code</th><th>Garment</th><th>Project · character</th><th>Sizes</th><th>File</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {patterns.map((p) => (
                  <tr key={p.id} data-testid="pattern-row" data-pattern={p.id}>
                    <td><b className="tsend__mono" data-testid="pattern-code">{p.code}</b></td>
                    <td>{p.name}</td>
                    <td>{[p.projectTitle, p.characterName].filter((x): x is string => x !== null).join(' · ') || '—'}</td>
                    <td>{p.sizes ?? '—'}</td>
                    <td className="tsend__hint">{p.fileName}</td>
                    <td className="tsend__row-actions">
                      <a className="button button--ghost button--sm" href={`/api/pattern-file/${p.id}`} download data-testid="pattern-download">Download</a>
                      {p.requestId === null ? null : (
                        <Link className="button button--ghost button--sm" href={hrefFor('tailor-request', p.requestId)} data-testid="pattern-message">Message</Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
