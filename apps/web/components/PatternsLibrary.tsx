'use client';

/**
 * PATTERNS LIBRARY (design 10071–10161; Designer Home's Patterns, 6694–6781).
 *
 * Three-column cards: the preview image if one was uploaded, else the
 * garment's line drawing on a light grid; the name; "For <character> ·
 * v<version>"; "Updated <date>"; Download. Filter by character (and by
 * workshop when not already on one). + Upload Pattern takes a PDF, DXF, SVG,
 * PNG or JPEG up to 20 MB; the API checks the bytes against the extension.
 *
 * Download always goes through `/api/pattern-file/<id>`, which serves an
 * attachment with nosniff and a sandboxing policy — an SVG is never rendered
 * inline from here.
 *
 * Two layouts. `board` (the default, a workshop's Patterns tab) is the panel.
 * `p36` is the designer's Patterns as preview36 draws `dw-patterns` (design
 * 8291–8330): "Master Pattern Library" with its count and line, the tailor
 * filter and "+ Upload Pattern" at the right, and cards with the drawing on
 * grid paper, the name and its line, and a foot with the download.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { addedBy, downloadCsv } from '../lib/tailors';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadByExtension, uploadFile } from '../lib/upload';
import { ConfirmAction } from './ConfirmAction';
import { LineArt } from './LineArt';
import { TitleHead } from './TitleHead';

export interface Pattern {
  id: string; name: string; garment: string; versionLabel: string | null; vendorId: string | null;
  vendorName: string | null; characterId: string | null; characterName: string | null; fileName: string;
  fileMediaType: string; fileByteSize: number; previewUrl: string | null; note: string | null;
  updatedAt: string; createdAt: string; createdBy: string;
}

const GARMENTS = ['coat', 'jacket', 'shirt', 'trouser', 'skirt', 'dress', 'vest', 'cape', 'blouse', 'kurta', 'other'] as const;
const EXTENSIONS = ['pdf', 'dxf', 'svg', 'png', 'jpg', 'jpeg'] as const;

export function PatternsLibrary({ vendorId = null, testid = 'patterns', layout = 'board' }: {
  /** On a tailor's profile: only this workshop's patterns, and new ones are theirs. */
  vendorId?: string | null;
  testid?: string;
  /** `p36`: the designer's Master Pattern Library as preview36 draws it (see above). The default keeps the board. */
  layout?: 'board' | 'p36';
}): React.ReactElement {
  const router = useRouter();
  const [patterns, setPatterns] = useState<Pattern[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [characters, setCharacters] = useState<{ id: string; canonicalName: string }[]>([]);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [character, setCharacter] = useState('');
  const [tailor, setTailor] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', garment: 'coat', versionLabel: '', characterId: '', vendorId: '' });
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  const load = useCallback(async () => {
    const r = await fetch(vendorId === null ? '/api/patterns' : `/api/patterns?vendorId=${vendorId}`).catch(() => null);
    if (r === null || !r.ok) { setFailed(true); return; }
    setPatterns(((await r.json()) as { patterns: Pattern[] }).patterns);
  }, [vendorId]);
  useEffect(() => {
    void load();
    void fetch('/api/characters').then((r) => (r.ok ? r.json() : null)).then((b: { characters?: { id: string; canonicalName: string }[] } | null) => {
      setCharacters(b?.characters ?? []);
    }).catch(() => undefined);
    if (vendorId === null) {
      void fetch('/api/vendors').then((r) => (r.ok ? r.json() : null)).then((b: { vendors?: { id: string; name: string; retiredAt: string | null }[] } | null) => {
        setVendors((b?.vendors ?? []).filter((v) => v.retiredAt === null));
      }).catch(() => undefined);
    }
  }, [load, vendorId]);

  const shown = useMemo(() => (patterns ?? []).filter((p) =>
    (character === '' || p.characterId === character) && (tailor === '' || p.vendorId === tailor)), [patterns, character, tailor]);

  const upload = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError(null);
    if (form.name.trim() === '') { setError('Give the pattern a name.'); return; }
    if (file === null) { setError('Choose the pattern file — PDF, DXF, SVG, PNG or JPEG.'); return; }
    setBusy(true);
    try {
      const up = await uploadByExtension(file, EXTENSIONS, 20 * 1024 * 1024);
      if ('error' in up) { setError(up.error); return; }
      const payload: Record<string, unknown> = {
        name: form.name.trim(), garment: form.garment, fileName: file.name.slice(0, 200), sha256: up.sha256,
        versionLabel: form.versionLabel.trim() === '' ? null : form.versionLabel.trim(),
        characterId: form.characterId === '' ? null : form.characterId,
        vendorId: vendorId ?? (form.vendorId === '' ? null : form.vendorId),
      };
      if (preview !== null) {
        const pv = await uploadFile(preview, IMAGE_TYPES, MAX_IMAGE_BYTES);
        if ('error' in pv) { setError(pv.error); return; }
        payload['previewSha256'] = pv.sha256;
        payload['previewMediaType'] = pv.mediaType;
      }
      const r = await fetch('/api/patterns', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      if (!r.ok) { setError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Not saved.'); return; }
      setForm({ name: '', garment: 'coat', versionLabel: '', characterId: '', vendorId: '' });
      setFile(null); setPreview(null); setAdding(false);
      await load();
      router.refresh(); // the tab's count is server-rendered
    } finally {
      setBusy(false);
    }
  };

  const p36 = layout === 'p36';
  const controls = (
        <div className="tlib__actions">
          {characters.length === 0 ? null : (
            <select className="pid__select" value={character} aria-label="Filter by character" data-testid={`${testid}-filter-character`}
              onChange={(e) => setCharacter(e.target.value)}>
              <option value="">Every character</option>
              {characters.map((c) => <option key={c.id} value={c.id}>{c.canonicalName}</option>)}
            </select>
          )}
          {vendorId !== null || vendors.length === 0 ? null : (
            <select className="pid__select" value={tailor} aria-label="Filter by tailor" data-testid={`${testid}-filter-tailor`}
              onChange={(e) => setTailor(e.target.value)}>
              <option value="">{p36 ? 'All tailors' : 'Every workshop'}</option>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          )}
          <button type="button" className="button button--ghost button--sm" disabled={shown.length === 0}
            onClick={() => downloadCsv('patterns.csv', ['Name', 'Garment', 'Version', 'Character', 'Workshop', 'File', 'Updated'],
              shown.map((p) => [p.name, p.garment, p.versionLabel, p.characterName, p.vendorName, p.fileName, p.updatedAt]))}>
            Export CSV
          </button>
          <button type="button" className={`button button--sm${p36 ? ' button--primary' : ''}`} data-testid={`${testid}-add`} disabled={!hydrated}
            onClick={() => setAdding((v) => !v)}>{adding ? 'Close' : '+ Upload Pattern'}</button>
        </div>
  );

  const body = (
    <>
      {adding ? (
        <form className="libgrid__form" onSubmit={(e) => { void upload(e); }} data-testid={`${testid}-form`}>
          <label className="libgrid__field"><span className="phx__label">Name</span>
            <input className="phx__input" value={form.name} maxLength={120} data-testid={`${testid}-name`}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">Garment</span>
            <select className="pid__select" value={form.garment} data-testid={`${testid}-garment`}
              onChange={(e) => setForm((f) => ({ ...f, garment: e.target.value }))}>
              {GARMENTS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select></label>
          <label className="libgrid__field"><span className="phx__label">Version (optional)</span>
            <input className="phx__input" value={form.versionLabel} maxLength={20} data-testid={`${testid}-version`}
              onChange={(e) => setForm((f) => ({ ...f, versionLabel: e.target.value }))} /></label>
          <label className="libgrid__field"><span className="phx__label">For character (optional)</span>
            <select className="pid__select" value={form.characterId} onChange={(e) => setForm((f) => ({ ...f, characterId: e.target.value }))}>
              <option value="">Nobody in particular</option>
              {characters.map((c) => <option key={c.id} value={c.id}>{c.canonicalName}</option>)}
            </select></label>
          {vendorId !== null ? null : (
            <label className="libgrid__field"><span className="phx__label">Workshop (optional)</span>
              <select className="pid__select" value={form.vendorId} onChange={(e) => setForm((f) => ({ ...f, vendorId: e.target.value }))}>
                <option value="">None</option>
                {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select></label>
          )}
          <label className="libgrid__field"><span className="phx__label">Pattern file — PDF, DXF, SVG, PNG or JPEG</span>
            <input type="file" accept=".pdf,.dxf,.svg,.png,.jpg,.jpeg" disabled={!hydrated} data-testid={`${testid}-file`}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
          <label className="libgrid__field"><span className="phx__label">Preview image (optional)</span>
            <input type="file" accept={IMAGE_TYPES.join(',')} disabled={!hydrated} onChange={(e) => setPreview(e.target.files?.[0] ?? null)} /></label>
          <button type="submit" className="button button--sm" disabled={busy} data-testid={`${testid}-save`}>{busy ? 'Uploading…' : 'Upload'}</button>
        </form>
      ) : null}
      {error === null ? null : <p className="tprof__error" role="alert" data-testid={`${testid}-error`}>{error}</p>}
      {failed ? <p className="tprof__error" role="alert">The patterns could not be read. That is a failed request, not an empty library.</p> : null}
      {patterns !== null && patterns.length === 0 ? (
        <div className="libgrid__empty" data-testid={`${testid}-empty`}>
          <LineArt name="coat" />
          <p>Pattern files — blocks, markers and grading — go here, one card each.</p>
        </div>
      ) : null}
    </>
  );

  if (p36) {
    return (
      <section className="pvo-pat" data-testid={testid} data-hydrated={hydrated ? 'true' : 'false'}>
        <TitleHead
          title="Master Pattern Library"
          count={patterns === null ? null : `${patterns.length} pattern${patterns.length === 1 ? '' : 's'}`}
          line="Every pattern across all tailors — downloadable and reusable across productions."
          aside={controls}
          testid={`${testid}-head`}
        />
        {body}
        <ul className="pvo-pat__grid">
          {shown.map((p) => (
            <li key={p.id} className="pvo-pat__card" data-testid={`${testid}-card`} data-pattern={p.id}>
              <div className="pvo-pat__img">
                {p.previewUrl === null ? <LineArt name={p.garment} label={p.name} /> : <img src={p.previewUrl} alt={`${p.name} — preview`} />}
              </div>
              <div className="pvo-pat__body">
                <b>{p.name}</b>
                <small>
                  {[p.characterName === null ? null : `For ${p.characterName}`, p.vendorName, p.versionLabel === null ? null : `v${p.versionLabel}`]
                    .filter((x) => x !== null).join(' · ') || p.garment}
                </small>
              </div>
              <div className="pvo-pat__foot">
                <span>Updated {addedBy(p.createdBy, p.updatedAt)}</span>
                <span className="pvo-pat__acts">
                  <a className="pvo-pat__dl" href={`/api/pattern-file/${p.id}`} download data-testid={`${testid}-download-${p.id}`}>
                    ⇩ {p.fileName.split('.').pop()?.toUpperCase()}
                  </a>
                  <ConfirmAction label="Delete" confirmLabel="Delete pattern" consequence={`Remove “${p.name}” and its file? It cannot be undone.`}
                    onConfirm={() => { void fetch(`/api/patterns/${p.id}`, { method: 'DELETE' }).then(load).then(() => router.refresh()); }}
                    testid={`${testid}-delete-${p.id}`} className="button button--ghost button--small" />
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section className="tprof__panel" data-testid={testid} data-hydrated={hydrated ? 'true' : 'false'}>
      <div className="tprof__panel-head">
        {/* No heading: this layout is the Students workspace's Patterns page, whose head line already says Patterns (named
            once, the client, 20 December). The count stays, worded, since it says what the title does not. */}
        {patterns === null ? null : <p className="tprof__panel-title"><span className="tprof__pill" data-testid={`${testid}-count`}>{shown.length} pattern{shown.length === 1 ? '' : 's'}</span></p>}
        {controls}
      </div>
      {body}
      <ul className="tpat__grid">
        {shown.map((p) => (
          <li key={p.id} className="tpat__card" data-testid={`${testid}-card`} data-pattern={p.id}>
            <div className="tpat__preview">
              {p.previewUrl === null ? <LineArt name={p.garment} label={p.name} /> : <img src={p.previewUrl} alt={`${p.name} — preview`} />}
            </div>
            <b className="tpat__name">{p.name}</b>
            <span className="tpat__meta">
              {[p.characterName === null ? null : `For ${p.characterName}`, p.versionLabel === null ? null : `v${p.versionLabel}`,
                vendorId === null ? p.vendorName : null].filter((x) => x !== null).join(' · ') || p.garment}
            </span>
            <span className="tprof__who">Updated {addedBy(p.createdBy, p.updatedAt)}</span>
            <div className="tpat__actions">
              <a className="button button--sm" href={`/api/pattern-file/${p.id}`} download data-testid={`${testid}-download-${p.id}`}>
                Download {p.fileName.split('.').pop()?.toUpperCase()}
              </a>
              <ConfirmAction label="Delete" confirmLabel="Delete pattern" consequence={`Remove “${p.name}” and its file? It cannot be undone.`}
                onConfirm={() => { void fetch(`/api/patterns/${p.id}`, { method: 'DELETE' }).then(load).then(() => router.refresh()); }}
                testid={`${testid}-delete-${p.id}`} className="button button--ghost button--small" />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
