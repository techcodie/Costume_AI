'use client';

/**
 * A STORED PICTURE OR VIDEO, by its `org_files` id — Update 5, Prompt 2a.
 *
 * Download URLs live 60 seconds. A picture resolves its URL once — asked
 * together with the rest of the page's pictures, and reused for a few seconds
 * (lib/files.ts) — so the only time it needs a new one is when loading fails
 * (the URL expired before the element used it): then it asks once more for a
 * fresh one, and says so if that fails too. A
 * video keeps its place across the refresh. Replaces `PreviewImage` and
 * `KeptVideo` in each screen Prompts 3–5 move to the server.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { fileUrl } from '../lib/files';

export function useFileUrl(fileId: string): { url: string | null; error: string | null; retry: () => void } {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tries = useRef(0);
  const load = useCallback(async (fresh: boolean) => {
    if (fileId === '') return; // nothing to show (a document with no preview)
    const r = await fileUrl(fileId, { fresh });
    if ('url' in r) { setUrl(r.url); setError(null); } else { setUrl(null); setError(r.error); }
  }, [fileId]);
  useEffect(() => { tries.current = 0; void load(false); }, [load]);
  const retry = useCallback(() => {
    // One fresh URL per failure burst; a file that fails twice is reported, not looped on.
    // Fresh, never a reused address: the one that just failed may be the reused one, expired.
    if (tries.current >= 1) { setError('The file could not be shown.'); return; }
    tries.current += 1;
    void load(true);
  }, [load]);
  return { url, error, retry };
}

export function ServerImage({ fileId, alt, className, quiet = false }: {
  fileId: string; alt: string; className?: string;
  /** A decorative picture says nothing when it cannot be shown; a content picture says so. */
  quiet?: boolean;
}): React.ReactElement | null {
  const { url, error, retry } = useFileUrl(fileId);
  if (error !== null) return quiet ? null : <span className="smedia__error" role="note" data-file={fileId}>{error}</span>;
  if (url === null) return <span className="smedia__loading" data-file={fileId} aria-busy="true">Loading…</span>;
  // eslint-disable-next-line @next/next/no-img-element -- a presigned URL from our own storage, not an optimisable asset
  return <img src={url} alt={alt} className={className} data-file={fileId} onError={retry} />;
}

export function ServerVideo({ fileId, title, className }: { fileId: string; title: string; className?: string }): React.ReactElement {
  const { url, error, retry } = useFileUrl(fileId);
  const ref = useRef<HTMLVideoElement>(null);
  const at = useRef(0);
  useEffect(() => {
    const v = ref.current;
    if (v !== null && at.current > 0) v.currentTime = at.current;
  }, [url]);
  if (error !== null) return <span className="smedia__error" role="note" data-file={fileId}>{error}</span>;
  if (url === null) return <span className="smedia__loading" data-file={fileId} aria-busy="true">Loading…</span>;
  return (
    <video ref={ref} src={url} controls preload="metadata" title={title} className={className} data-file={fileId}
      onError={() => { at.current = ref.current?.currentTime ?? 0; retry(); }} />
  );
}

export function ServerAudio({ fileId, name, className }: { fileId: string; name: string; className?: string }): React.ReactElement {
  const { url, error, retry } = useFileUrl(fileId);
  if (error !== null) return <span className="smedia__error" role="note" data-file={fileId}>{error}</span>;
  if (url === null) return <span className="smedia__loading" data-file={fileId} aria-busy="true">Loading…</span>;
  return <audio controls src={url} className={className} aria-label={name} data-file={fileId} onError={retry} />;
}

/** An uploaded document — an image or a PDF shown in place, anything else named (Update 5, Prompt 5). */
export function ServerDocument({ fileId, fileName, fileType, title }: { fileId: string; fileName: string; fileType: string; title: string }): React.ReactElement {
  const kind = fileType.startsWith('image/') ? 'image' : fileType === 'application/pdf' ? 'pdf' : 'none';
  const { url, error } = useFileUrl(kind === 'none' ? '' : fileId);
  // A file kept without a name read ": no preview…"; the name is said only when there is one.
  const named = fileName.trim() === '' ? null : fileName;
  if (kind === 'none') return <p className="bpv__file" data-testid="kept-file-named">{named === null ? 'No preview for this kind of file.' : `${named}: no preview for this kind of file.`}</p>;
  if (error !== null) return <p className="bpv__file" role="note" data-testid="kept-file-missing">{named === null ? error : `${named}: ${error}`}</p>;
  if (url === null) return <p className="bpv__file" aria-live="polite">Reading the file…</p>;
  return kind === 'image'
    // eslint-disable-next-line @next/next/no-img-element -- a signed, short-lived URL to the studio's own file.
    ? <img className="bpv__preview" src={url} alt={title} data-testid="kept-file-image" />
    : <iframe className="bpv__preview bpv__preview--pdf" src={url} title={title} data-testid="kept-file-pdf" />;
}
