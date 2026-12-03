'use client';

/**
 * ADD A PICTURE OF ONE OF HIS TYPES. His note says "The images you upload will
 * replace them"; this is that upload, in his modal's look. The bytes go
 * straight to storage (lib/upload.ts), then the API records which type the
 * picture shows, with the caption and tags typed here — never any of his
 * sample captions or tags.
 */
import { useEffect, useState } from 'react';

import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../../lib/upload';
import type { CmCategory, CmPicture, CmSubject, CmTab } from '../../lib/components-taxonomy';

export function UploadModal({ subject, category, tab, type, onClose, onUploaded }: {
  subject: CmSubject;
  category: CmCategory;
  tab: CmTab;
  /** The type it is for, or null to choose one of the tab's. */
  type: string | null;
  onClose: () => void;
  onUploaded: (picture: CmPicture, created: boolean) => void;
}): React.ReactElement {
  const [chosen, setChosen] = useState(type ?? tab.types[0] ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (): Promise<void> => {
    if (file === null) { setError('Choose a picture first.'); return; }
    setBusy(true);
    setError(null);
    try {
      const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if ('error' in up) { setError(up.error); return; }
      const list = tags.split(',').map((t) => t.trim()).filter((t) => t !== '');
      const r = await fetch(`/api/components/${encodeURIComponent(subject.slug)}/pictures`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          category: category.name, tab: tab.name, type: chosen,
          ...(caption.trim() === '' ? {} : { caption: caption.trim() }), tags: list, sha256: up.sha256, mediaType: up.mediaType,
        }),
      });
      const b = await r.json().catch(() => ({})) as { picture?: CmPicture; created?: boolean; error?: string };
      if (!r.ok || b.picture === undefined) { setError(b.error ?? `The server answered ${r.status}. Nothing was saved.`); return; }
      onUploaded(b.picture, b.created === true);
    } catch {
      setError('The picture could not be sent. Nothing was saved — try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sv-cm-ov" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sv-cm-md" role="dialog" aria-modal="true" aria-label="Add a picture" data-testid="cm-upload-modal">
        <button type="button" className="sv-cm-x" aria-label="Close" onClick={onClose}>✕</button>
        <div className="sv-cm-mh">
          <div><h4>Add a picture</h4><b>{chosen}</b><small>{subject.name} · {category.name} · {tab.name}</small></div>
        </div>
        <div className="sv-cm-mb">
          {type === null ? (
            <div className="sv-cm-f">
              <label htmlFor="cm-up-type">Type</label>
              <select id="cm-up-type" value={chosen} onChange={(e) => setChosen(e.target.value)} data-testid="cm-upload-type-select">
                {tab.types.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          ) : null}
          <div className="sv-cm-f">
            <label htmlFor="cm-up-file">Picture <em>PNG, JPEG, WebP or GIF, up to {Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB</em></label>
            <input id="cm-up-file" type="file" accept={IMAGE_TYPES.join(',')} onChange={(e) => setFile(e.target.files?.[0] ?? null)} data-testid="cm-upload-file" />
          </div>
          <div className="sv-cm-f">
            <label htmlFor="cm-up-caption">Caption <em>optional</em></label>
            <textarea id="cm-up-caption" rows={2} value={caption} maxLength={200} onChange={(e) => setCaption(e.target.value)}
              placeholder="What this picture shows" data-testid="cm-upload-caption" />
          </div>
          <div className="sv-cm-f">
            <label htmlFor="cm-up-tags">Tags <em>separated by commas, up to 12</em></label>
            <textarea id="cm-up-tags" rows={1} value={tags} onChange={(e) => setTags(e.target.value)} placeholder="silk, festive" data-testid="cm-upload-tags" />
          </div>
          {error === null ? null : <p className="sv-cm-err" role="alert" data-testid="cm-upload-error">{error}</p>}
        </div>
        <div className="sv-cm-mf">
          <span />
          <button type="button" className="sv-cm-g" onClick={onClose}>Cancel</button>
          <button type="button" className="sv-cm-p" onClick={() => void submit()} disabled={busy} data-testid="cm-upload-submit">{busy ? 'Adding…' : 'Add picture'}</button>
        </div>
      </div>
    </div>
  );
}
