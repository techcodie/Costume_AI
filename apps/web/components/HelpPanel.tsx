/**
 * HELP, ON EVERY PAGE — a button in the page header that opens a side panel.
 *
 * What the page is for, how to do its main task in three steps, and the words
 * it uses. The words come from `lib/glossary.ts`, the same list the Students
 * glossary and the dotted-underline tooltips read, so a definition is spelled
 * once. On Sizes & Measurements the measurement glossary is the existing
 * `MeasurementGlossary`, not a copy.
 *
 * ── NOT A MODAL ──
 *
 * The panel sits beside the page and does not trap focus or dim anything: the
 * point of help is to read it while doing the thing. Escape or the close
 * button shuts it and focus goes back to the Help button.
 *
 * It also holds the two things a person may have dismissed and want back: the
 * getting-started checklist and the "Show me around" tour. Both are reopened
 * by events Home listens for, so this panel does not need to know how either
 * is drawn.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

import type { PanelHelp } from '../lib/help';
import { sidebarKeyFor } from '../lib/nav';
import { setGuideHidden } from '../lib/themes';
import { MeasurementGlossary } from './MeasurementGlossary';
import { NavIcon } from './NavIcon';

export const SHOW_CHECKLIST_EVENT = 'home:show-checklist';
export const START_TOUR_EVENT = 'tour:start';
/** Opens a page's Help without its own button: the teacher's Support panel, "Help centre" (components/studio/StudioPanels.tsx). */
export const OPEN_HELP_EVENT = 'help:open';
export const CHECKLIST_HIDDEN_KEY = 'costumeai.checklist.hidden';

export function HelpButton({ page, help, compact = false, trigger = 'button' }: {
  page: string;
  /** This page's help with its words looked up (lib/help.ts `panelHelpFor`), read where the page is drawn, so the
   *  browser is sent this page's help rather than every page's. None: no Help. */
  help: PanelHelp | undefined;
  /** The Menu bar draws Help as an icon button; its name stays "Help". */
  compact?: boolean;
  /** 'event': no button of its own; OPEN_HELP_EVENT opens it, and focus goes back to whatever opened it. */
  trigger?: 'button' | 'event';
}): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (trigger !== 'event') return undefined;
    const onOpen = (): void => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpen(true);
    };
    window.addEventListener(OPEN_HELP_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_HELP_EVENT, onOpen);
  }, [trigger]);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') { setOpen(false); (button.current ?? opener.current)?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (help === undefined) return null;
  const terms = help.terms;

  const close = (): void => { setOpen(false); (button.current ?? opener.current)?.focus(); };

  return (
    <>
{trigger === 'event' ? null : (
      <button
        ref={button}
        type="button"
        className={compact ? 'help__button help__button--compact' : 'button button--ghost help__button'}
        data-testid="help-button"
        aria-expanded={open}
        aria-controls="help-panel"
        /* Icon-only in the Menu bar: its name is its tooltip, word for word (Update 5, Prompt 17.8). */
        aria-label={compact ? 'Help on this page' : undefined}
        title={compact ? 'Help on this page' : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <NavIcon name="help" />
        {compact ? null : <span>Help</span>}
      </button>
      )}
      {open ? (
        <div
          ref={panel}
          id="help-panel"
          className="help__panel"
          role="dialog"
          aria-modal="false"
          aria-labelledby="help-panel-title"
          tabIndex={-1}
          data-testid="help-panel"
        >
          <div className="help__head">
            <h2 id="help-panel-title" className="help__title">Help</h2>
            <button type="button" className="help__close" onClick={close} data-testid="help-close">
              <NavIcon name="close" />
              <span className="visually-hidden">Close help</span>
            </button>
          </div>

          <section className="help__section">
            <h3 className="help__subtitle">What this page is for</h3>
            <p>{help.about}</p>
          </section>

          <section className="help__section">
            <h3 className="help__subtitle">How to do it</h3>
            <ol className="help__steps">
              {help.steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </section>

          {terms.length > 0 ? (
            <section className="help__section">
              <h3 className="help__subtitle">Words on this page</h3>
              <dl className="help__terms">
                {terms.map((t) => (
                  <div key={t.key} className="help__term">
                    <dt>{t.word}</dt>
                    <dd>{t.definition}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {page === 'sizes' ? (
            <section className="help__section">
              <h3 className="help__subtitle">Measurement terms</h3>
              <MeasurementGlossary />
            </section>
          ) : null}

          <section className="help__section help__again">
            <h3 className="help__subtitle">Getting started</h3>
            {/* Scene Studio and its tabs carry no guide (PageShell), so no button to bring one back. */}
            {sidebarKeyFor(page) === 'scene' ? null : (
              <button
                type="button"
                className="button button--ghost"
                data-testid="help-show-guide"
                onClick={() => setGuideHidden(page, false)}
              >
                Show this page’s guide
              </button>
            )}
            <a
              className="button button--ghost"
              href="/dashboard#getting-started"
              data-testid="help-show-checklist"
              onClick={() => {
                try { window.localStorage.removeItem(CHECKLIST_HIDDEN_KEY); } catch { /* private window */ }
                window.dispatchEvent(new Event(SHOW_CHECKLIST_EVENT));
              }}
            >
              Show the getting-started checklist
            </a>
            <a
              className="button button--ghost"
              href="/dashboard?tour=1"
              data-testid="help-start-tour"
              onClick={(e) => {
                if (window.location.pathname === '/dashboard') {
                  e.preventDefault();
                  setOpen(false);
                  window.dispatchEvent(new Event(START_TOUR_EVENT));
                }
              }}
            >
              Show me around
            </a>
          </section>

          <section className="help__section">
            <h3 className="help__subtitle">Still stuck?</h3>
            {/* preview36's "Costume AI" helper, as a page: answers from these same guides. */}
            {page === 'ask' ? null : (
              <a className="button button--ghost" href={`/ask?from=${encodeURIComponent(page)}`} data-testid="help-ask">
                Ask a question, or write to our team
              </a>
            )}
            {/* preview36's care strip, as a page: the team's addresses, hours and training videos (Update 5, Prompt 12). */}
            {page === 'care' ? null : (
              <a className="button button--ghost" href="/care" data-testid="help-care">Customer care</a>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}
