'use client';

/**
 * THE TWO PIECES EVERY PREVIEW SCREEN SHARES (Update 4, "frontend first").
 *
 * `PreviewNote` is the one line that says where a screen's data lives while
 * its tables do not exist yet. It is the same words everywhere, so a reader
 * learns them once: a screen that keeps nothing here carries no note, and a
 * screen that keeps some things here and saves others names which.
 *
 * `PreviewImage` shows a picture kept in this browser by its file id.
 */
import { useEffect, useState } from 'react';

import { readFile } from '../lib/preview-store';
import type { PreviewState } from '../lib/use-preview-doc';
import { TOAST_EVENT } from './Toast';

/**
 * A write to this browser is not a request, so the toast that confirms every
 * save (`Toast.tsx`, which watches requests) never sees it. Preview screens
 * confirm their own saves with this, in words that say where it went.
 */
export function toast(detail: string): void {
  window.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail }));
}

export function PreviewNote({ state, what }: {
  /** The collection's state; `unavailable` turns the note into the refusal. */
  state: PreviewState;
  /** What this screen keeps in the browser, when it also saves other things for the team. */
  what?: string;
}): React.ReactElement {
  if (state === 'unavailable') {
    return (
      <p className="pvw__note is-refused" role="alert" data-testid="preview-refused">
        This browser could not keep it — storage is blocked or full here, so nothing on this screen is saved.
      </p>
    );
  }
  return (
    <p className="pvw__note" data-testid="preview-note">
      <span className="pvw__tag">Preview</span>
      {what === undefined
        ? 'Kept in this browser until it can be saved for your team.'
        : `${what} are kept in this browser until they can be saved for your team.`}
    </p>
  );
}

export function PreviewImage({ fileId, alt, className, quiet = false }: {
  fileId: string;
  alt: string;
  className?: string;
  /** A decorative picture says nothing when it is missing; a content picture says it is not here. */
  quiet?: boolean;
}): React.ReactElement | null {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    void readFile(fileId).then((blob) => {
      if (!live) return;
      if (blob === null) { setMissing(true); return; }
      made = URL.createObjectURL(blob);
      setUrl(made);
    });
    return () => {
      live = false;
      if (made !== null) URL.revokeObjectURL(made);
    };
  }, [fileId]);
  if (missing) return quiet ? null : <span className={`pvw__img-missing ${className ?? ''}`}>Picture not in this browser</span>;
  if (url === null) return <span className={`pvw__img-wait ${className ?? ''}`} aria-hidden="true" />;
  return <img src={url} alt={alt} className={className} />;
}
