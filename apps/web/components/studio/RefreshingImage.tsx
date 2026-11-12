/**
 * A STORED IMAGE THAT SURVIVES ITS OWN URL EXPIRING.
 *
 * Presigned download URLs live 60 seconds (`DOWNLOAD_URL_TTL_SECONDS`). A
 * studio open for longer, a reopened version, a back view: each would show a
 * broken image. So on the first load failure this asks its owner for a fresh
 * URL (re-reading the list route), and only if THAT fails too does it show an
 * error with Retry. Never a broken image.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

export function RefreshingImage({
  src, alt, onExpired, className, testId, imgRef, onLoad,
}: {
  src: string | null;
  alt: string;
  /** Re-read whatever list this URL came from. The new URL arrives as `src`. */
  onExpired: () => Promise<void>;
  className?: string;
  testId?: string;
  imgRef?: (el: HTMLImageElement | null) => void;
  onLoad?: () => void;
}): React.ReactElement {
  const [failed, setFailed] = useState(false);
  // ONE automatic refresh per failure streak; Retry starts a new streak.
  const refreshed = useRef(false);
  // The URL that failed, and whether the re-read has finished. Decided in an
  // effect, after React has applied whatever URL the re-read produced — never
  // by timing.
  const [pendingFrom, setPendingFrom] = useState<string | null>(null);
  const [refreshDone, setRefreshDone] = useState(false);

  useEffect(() => {
    if (pendingFrom === null || !refreshDone) return;
    // Same URL back from the list: the picture will not reload by itself.
    if (src === pendingFrom) setFailed(true);
    setPendingFrom(null);
  }, [pendingFrom, refreshDone, src]);

  if (src === null || failed) {
    return (
      <div className="studio__image-error" role="img" aria-label={`${alt} could not be loaded`} data-testid={testId === undefined ? undefined : `${testId}-error`}>
        <span>The picture could not be loaded.</span>
        <button
          type="button"
          className="button button--ghost"
          onClick={() => { refreshed.current = false; setFailed(false); }}
        >
          Retry
        </button>
      </div>
    );
  }
  return (
    <img
      ref={imgRef}
      src={src}
      alt={alt}
      className={className}
      data-testid={testId}
      draggable={false}
      onLoad={() => { refreshed.current = false; onLoad?.(); }}
      onError={() => {
        if (refreshed.current) { setFailed(true); return; }
        refreshed.current = true;
        setPendingFrom(src);
        setRefreshDone(false);
        void onExpired().finally(() => setRefreshDone(true));
      }}
    />
  );
}
