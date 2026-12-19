'use client';

/**
 * A QUOTED NOTE'S PICTURES, UNDER THE ANSWER (sir's 19 December call: costume is visual; 0235).
 *
 * Each note's pictures as thumbnails, in the admin's order, each marked with the [n] of the source it belongs to.
 * A thumbnail is a button named by its caption, or "Picture from <the note's title>" when it has none, and by that
 * [n] — one string for the ear and the tooltip, so a screen reader hears which source a picture is from, as the eye
 * sees it on the badge. Pressing it opens the app's own lightbox
 * (the Made to Measure design's, components/MadeToMeasureStudio.tsx), loaded the first time it is needed; focus goes
 * into it, and back to the thumbnail when it closes.
 *
 * Every picture is found by its identity — its note and its sha256 — never by its place in the list. The admin's Try
 * it chat (components/cms/assistant/ChatTab.tsx) draws them with this too, so sir sees what a customer sees.
 */
import '../../app/studio-assistant-media.css';

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';

import { pictureGone, pictureKey, pictureLabel, pictureName, pictureUrl, sourceMark, type SourcePictures } from '../../lib/assistant-media';
import type { AssistantPicture } from '../../lib/assistant-contract';

interface LightboxProps {
  count: number; index: number; onIndex: (i: number) => void; onClose: () => void;
  media: (i: number) => React.ReactNode; info: (i: number) => React.ReactNode;
}

interface Shown { key: string; p: AssistantPicture; n: number; title: string; name: string }

export function AssistantPictures({ groups }: { groups: readonly SourcePictures[] }): React.ReactElement | null {
  const shown: Shown[] = groups.flatMap((g) => g.pictures.map((p) => ({ key: pictureKey(p), p, n: g.n, title: g.title, name: pictureName(p, g.title) })));
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [Box, setBox] = useState<ComponentType<LightboxProps> | null>(null);
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(false);
  /** The picture whose viewer would not load, by its identity: offered as a plain link instead. */
  const [noViewer, setNoViewer] = useState<string | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  /** A thumbnail to give focus back to once the thumbnails are enabled again (after the viewer failed to load). */
  const refocus = useRef<HTMLButtonElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);

  const open = shown.find((s) => s.key === openKey) ?? null;

  /* Focus into the lightbox when it opens — once, not again as its arrows move it — onto its own close button. */
  const isOpen = open !== null;
  useEffect(() => {
    if (!isOpen || Box === null) return undefined;
    const t = setTimeout(() => frame.current?.querySelector<HTMLButtonElement>('button')?.focus(), 0);
    return () => clearTimeout(t);
  }, [isOpen, Box]);

  /* After the drawn update that enables the thumbnails again: focus cannot go to one while it is disabled. Only if
     focus was lost with it — not if the person has moved on, to the chat box say, while the viewer was loading. */
  useEffect(() => {
    const back = refocus.current;
    if (loading || back === null) return;
    refocus.current = null;
    const now = document.activeElement;
    if (now === null || now === document.body || now === back) back.focus();
  }, [loading, noViewer]);

  if (shown.length === 0) return null;

  const show = async (key: string, button: HTMLButtonElement): Promise<void> => {
    opener.current = button;
    if (Box === null) {
      setLoading(true);
      try {
        const m = await import('../MadeToMeasureStudio');
        setBox(() => m.Lightbox);
      } catch {
        // The lightbox could not be fetched (a dropped connection). A tab opened now, after the wait, would be stopped
        // as a pop-up, so the picture's own address is offered as a link instead; focus goes back to the thumbnail,
        // which was disabled while the lightbox loaded, once it is enabled again.
        refocus.current = button;
        setNoViewer(key);
        return;
      } finally {
        setLoading(false);
      }
    }
    setNoViewer(null);
    setOpenKey(key);
  };
  const close = (): void => {
    setOpenKey(null);
    const back = opener.current;
    if (back !== null) setTimeout(() => back.focus(), 0);
  };
  const at = open === null ? -1 : shown.findIndex((s) => s.key === open.key);
  const unviewed = shown.find((s) => s.key === noViewer) ?? null;

  return (
    <>
      <div className="sv-asst-pics" data-testid="assistant-pictures">
        {shown.map((s) => (
          <Thumb key={s.key} s={s} gone={broken.has(s.key)} disabled={loading}
            onOpen={(button) => void show(s.key, button)}
            onBroken={() => setBroken((b) => new Set(b).add(s.key))} />
        ))}
        {open === null || Box === null || at < 0 ? null : createPortal(
          <div ref={frame} className="sv-asst-lbox" data-testid="assistant-lightbox" data-sha={open.p.sha256}>
            <Box count={shown.length} index={at}
              onIndex={(i) => { const next = shown[i]; if (next !== undefined) setOpenKey(next.key); }}
              onClose={close}
              media={(i) => { const s = shown[i]; return s === undefined ? null : <img src={pictureUrl(s.p.sha256)} alt={s.name} />; }}
              info={(i) => {
                const s = shown[i];
                if (s === undefined) return null;
                return (
                  <>
                    <h4>Quoted from {sourceMark(s.n)}</h4>
                    <p className="mtm__lb-cap">{s.name}</p>
                    <p>{s.title}</p>
                  </>
                );
              }} />
          </div>,
          document.body,
        )}
      </div>
      {/* There from the start, and empty until needed: a screen reader announces what is put in a live region, not
          one that arrives already holding its words. */}
      <p className="sv-asst-pics-note" role="status">
        {unviewed === null ? null : (
          <span data-testid="assistant-picture-noviewer" data-sha={unviewed.p.sha256}>
            The picture viewer could not be loaded.{' '}
            <a href={pictureUrl(unviewed.p.sha256)} target="_blank" rel="noopener noreferrer">Open {unviewed.name} in a new tab</a>
          </span>
        )}
      </p>
    </>
  );
}

/** One thumbnail: what it shows, and the same words with its [n] as its name and tooltip. */
function Thumb({ s, gone, disabled, onOpen, onBroken }: {
  s: Shown; gone: boolean; disabled: boolean; onOpen: (button: HTMLButtonElement) => void; onBroken: () => void;
}): React.ReactElement {
  const shows = gone ? pictureGone(s.name) : s.name;
  const label = pictureLabel(shows, s.n);
  return (
    <button type="button" className="sv-asst-pic" title={label} aria-label={label} disabled={disabled}
      onClick={(e) => onOpen(e.currentTarget)} data-testid="assistant-picture" data-sha={s.p.sha256} data-item={s.p.itemId} data-source={s.n}>
      {gone
        ? <span className="sv-asst-pic-gone">{shows}</span>
        : <img src={pictureUrl(s.p.sha256)} alt={shows} loading="lazy" decoding="async" onError={onBroken} />}
      <span className="sv-asst-pic-n" aria-hidden="true">{sourceMark(s.n)}</span>
    </button>
  );
}
