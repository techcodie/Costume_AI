'use client';

/**
 * THE CARE STRIP (preview36 `#utilBar`, layers 34–36) — Update 5, Prompt 12.
 *
 * Right-aligned under the Menu bar, as the design's final layer draws it: the
 * round care button, "Post a lead", and the Library. The care button opens
 * the popover (`#carePop`): "We're here to help", Software help and Costume
 * designer help as mail links, Customer care · <hours> with the phone link —
 * that row only once the platform's team has set a phone — and Training
 * videos, which open the training pane.
 *
 * The details are the platform settings PageShell read for this page
 * (`useCare`). A read that failed says so in the popover; it never shows an
 * empty popover as if there were no way to reach anyone.
 *
 * The sidebar's care button and the Library's Training videos folder open
 * this popover and this pane by window event (lib/care.ts), so a page has one
 * of each.
 *
 * ── WHERE THE DESIGN AND THE PACK DIFFER ──
 *
 * The pack lists "▶ Training videos" on the strip. preview36's last layer
 * (`ensure36`) turns that button into "📁 Library", and the HTML is final, so
 * the strip shows the Library; training videos open from the popover and the
 * Library's folder, as the design has them. Drawn in the theme's tokens and
 * the product's line icons, as the rest of the shell is (the new look is
 * Prompt 17's).
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { OPEN_CARE_EVENT, OPEN_TRAINING_EVENT, telHref } from '../lib/care';
import { visibleNavKeys } from '../lib/role-nav';
import { useCare } from './CareContext';
import { FluentIcon } from './FluentIcon';
import { NavIcon } from './NavIcon';
import { TrainingVideos } from './TrainingVideos';

export function CareStrip({ persona, role }: {
  persona: string | null;
  /** The account's role in this studio: a guest is offered only what a guest's token can use (lib/role-nav.ts). */
  role?: string | null;
}): React.ReactElement | null {
  const care = useCare();
  const [open, setOpen] = useState(false);
  const [training, setTraining] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDialogElement>(null);
  /* Whoever opened the popover gets focus back: the strip's button, or the sidebar's. */
  const opener = useRef<HTMLElement | null>(null);

  const show = useCallback(() => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);
  const close = useCallback((restore: boolean) => {
    setOpen(false);
    if (restore) (opener.current ?? button.current)?.focus();
  }, []);
  const openPane = useCallback(() => {
    setOpen(false);
    setTraining(true);
    if (pane.current?.open !== true) pane.current?.showModal();
  }, []);

  useEffect(() => {
    const onCare = (): void => show();
    const onTraining = (): void => openPane();
    window.addEventListener(OPEN_CARE_EVENT, onCare);
    window.addEventListener(OPEN_TRAINING_EVENT, onTraining);
    return () => {
      window.removeEventListener(OPEN_CARE_EVENT, onCare);
      window.removeEventListener(OPEN_TRAINING_EVENT, onTraining);
    };
  }, [show, openPane]);

  useEffect(() => {
    if (!open) return undefined;
    // Opened from the sidebar with the page scrolled: bring it into view, then into focus.
    pop.current?.scrollIntoView({ block: 'nearest' });
    pop.current?.focus();
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') close(true); };
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node;
      if (pop.current?.contains(t) === true || button.current?.contains(t) === true) return;
      close(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open, close]);

  if (care.status === 'off') return null;
  const visible = visibleNavKeys(persona, role);
  const contacts = care.status === 'ready' ? care.contacts : null;

  return (
    <div className="care-strip" data-testid="care-strip">
      <button
        ref={button}
        type="button"
        className="care-strip__care"
        aria-label="Customer care"
        title="Customer care"
        aria-expanded={open}
        aria-controls="care-pop"
        data-testid="care-strip-care"
        onClick={() => { if (open) close(false); else show(); }}
      >
        <NavIcon name="care" size={20} />
      </button>
      {/* Posting a lead is for the roles that see Freelance gigs (lib/role-nav.ts): hidden, not forbidden. */}
      {visible === null || visible.has('gigs') ? (
        <Link href="/gigs?tab=leads&post=1" className="care-strip__pill" data-testid="care-strip-post">
          <FluentIcon name="plus" size={14} />
          <span>Post a lead</span>
        </Link>
      ) : null}
      {/* The Library is the studio's: hidden where a role does not see it — a guest, whose token cannot read it. */}
      {visible === null || visible.has('my-library') ? (
        <Link href="/library" className="care-strip__pill care-strip__pill--lib" data-testid="care-strip-library">
          <FluentIcon name="file-folder" size={14} />
          <span>Library</span>
        </Link>
      ) : null}

      {open ? (
        <div ref={pop} id="care-pop" className="care-pop" role="dialog" aria-labelledby="care-pop-title" tabIndex={-1} data-testid="care-pop">
          <h4 id="care-pop-title" className="care-pop__title">
            <NavIcon name="care" />
            <span>We&rsquo;re here to help</span>
          </h4>
          {contacts === null ? (
            <p className="care-pop__unread" role="alert" data-testid="care-pop-unread">The help addresses could not be read. Refresh to try again.</p>
          ) : (
            <>
              <div className="care-pop__row" data-testid="care-pop-row" data-row="software">
                <span className="care-pop__icon" aria-hidden="true"><NavIcon name="mail" /></span>
                <div>
                  <small>Software help</small>
                  <a href={`mailto:${contacts.emailSoftware}`} data-testid="care-pop-software">{contacts.emailSoftware}</a>
                </div>
              </div>
              <div className="care-pop__row" data-testid="care-pop-row" data-row="designer">
                <span className="care-pop__icon" aria-hidden="true"><NavIcon name="mail" /></span>
                <div>
                  <small>Costume designer help</small>
                  <a href={`mailto:${contacts.emailDesigner}`} data-testid="care-pop-designer">{contacts.emailDesigner}</a>
                </div>
              </div>
              {/* The design's +91 98200 00000 was a placeholder (D19): no phone row until one is set. */}
              {contacts.phone === null ? null : (
                <div className="care-pop__row" data-testid="care-pop-row" data-row="phone">
                  <span className="care-pop__icon" aria-hidden="true"><NavIcon name="phone" /></span>
                  <div>
                    <small>Customer care · {contacts.hours}</small>
                    <a href={telHref(contacts.phone)} data-testid="care-pop-phone">{contacts.phone}</a>
                  </div>
                </div>
              )}
            </>
          )}
          <button type="button" className="button button--primary care-pop__train" data-testid="care-pop-training" onClick={openPane}>
            <span>Training videos</span>
            <NavIcon name="play" />
          </button>
        </div>
      ) : null}

      <dialog
        ref={pane}
        className="care-train"
        aria-labelledby="care-train-title"
        data-testid="care-train"
        onClose={() => setTraining(false)}
        onClick={(e) => { if (e.target === pane.current) pane.current?.close(); }}
      >
        {/* Mounted only while open, so each opening reads the list afresh and a closed pane adds nothing to the page. */}
        {training ? (
          <div className="care-train__body">
            <div className="care-train__head">
              <h2 id="care-train-title" className="care-train__title"><NavIcon name="play" /> Training videos</h2>
              <button type="button" className="care-train__close" onClick={() => pane.current?.close()} data-testid="care-train-close">
                <NavIcon name="close" />
                <span className="visually-hidden">Close training videos</span>
              </button>
            </div>
            <p className="know__hint">Short walkthroughs for the whole platform.</p>
            <TrainingVideos />
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
