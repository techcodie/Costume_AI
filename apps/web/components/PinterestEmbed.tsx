'use client';

/**
 * ONE PINTEREST PIN, BOARD OR PROFILE, DRAWN BY PINTEREST (0227).
 *
 * An iframe of /api/pinterest-embed, sandboxed WITHOUT allow-same-origin: Pinterest's script runs in an opaque origin
 * and can reach nothing of the studio's. allow-popups lets a click open the pin on Pinterest in a new tab, as the
 * widget intends; allow-popups-to-escape-sandbox lets that tab be an ordinary Pinterest page.
 *
 * Its height comes from the frame by postMessage, accepted only from THIS frame's window — the identity of the
 * sender, not anything it says about itself.
 *
 * Never covered by the reference watermark: Pinterest's rules forbid marking a pin.
 */
/* 0227 · reference pictures: the consent form, the watermark, saving turned off, Pinterest shown by Pinterest. Loaded with these. */
import '../app/reference-pictures.css';

import { useEffect, useRef, useState } from 'react';

export type PinterestKind = 'pin' | 'board' | 'profile';

export function PinterestEmbed({ url, kind, title }: { url: string; kind: PinterestKind; title: string }): React.ReactElement {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  // Measured once: a new width is a new address, and reloading the widget on every resize would flicker.
  const [width, setWidth] = useState<number | null>(null);
  const [height, setHeight] = useState(kind === 'pin' ? 480 : 560);
  useEffect(() => {
    const w = box.current?.getBoundingClientRect().width ?? 0;
    setWidth(Math.max(236, Math.min(1100, Math.round(w))));
  }, []);
  useEffect(() => {
    const onMessage = (e: MessageEvent): void => {
      if (frame.current === null || e.source !== frame.current.contentWindow) return;
      const data = e.data as { type?: unknown; height?: unknown } | null;
      if (data === null || typeof data !== 'object' || data.type !== 'pinterest-embed-height' || typeof data.height !== 'number' || !Number.isFinite(data.height)) return;
      setHeight(Math.max(60, Math.min(4000, Math.round(data.height))));
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  return (
    <div ref={box} className={`pin-embed pin-embed--${kind}`} data-pinterest-embed={kind} data-url={url}>
      {width === null ? null : (
        <iframe
          ref={frame}
          title={title}
          src={`/api/pinterest-embed?url=${encodeURIComponent(url)}&w=${width}`}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="strict-origin"
          loading="lazy"
          style={{ height }}
          data-testid="pinterest-embed-frame"
        />
      )}
    </div>
  );
}
