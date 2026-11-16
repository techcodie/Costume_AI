/**
 * "SHOW ME AROUND" — an optional tour of at most five steps, on Home.
 *
 * NEVER OFFERED ON LOAD (Update 2, Prompt 2b, C.7): a card asking on the first
 * visit was one more thing on a page the teacher found cluttered. The tour
 * starts only from Help → "Show me around" (`help-start-tour`), or from the
 * `?tour=1` link a page may give.
 *
 * It never blocks the page. There is no overlay, nothing is dimmed and focus
 * is not trapped; each step is a card in the corner that outlines the thing it
 * talks about, and every step can be skipped. A step whose target is not on
 * screen (the checklist after it was hidden, say) is passed over rather than
 * pointing at nothing.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';

import { START_TOUR_EVENT } from './HelpPanel';

interface Step { target: string; title: string; body: string }

/** Selectors are test ids and `data-tour` hooks — identities, not positions. */
const STEPS: readonly Step[] = [
  { target: '[data-testid="sidebar"]', title: 'Where things are', body: 'The sidebar holds Designer House, its operations and this production\'s pages. The Menu bar above the page holds your people, your library and what you create.' },
  { target: '[data-testid="sidebar-search"]', title: 'Jump anywhere', body: 'Search pages, scenes by number or heading, characters and costumes. Press ⌘K or Ctrl+K from any page.' },
  { target: '[data-tour="checklist"]', title: 'What is next', body: 'The checklist shows which steps this production has done, and links each one to the page where it is done.' },
  { target: '[data-testid="help-button"]', title: 'Help on every page', body: 'What the page is for, how to do its main task, and the words it uses. Dotted-underlined words explain themselves when you hover or tab to them.' },
];

function present(selector: string): boolean {
  const el = document.querySelector<HTMLElement>(selector);
  return el !== null && el.offsetParent !== null;
}

export function Tour({ autostart = false }: { autostart?: boolean }): React.ReactElement | null {
  const [step, setStep] = useState<number | null>(null);
  const steps = STEPS.slice(0, 5);

  const start = useCallback(() => {
    const first = steps.findIndex((s) => present(s.target));
    setStep(first < 0 ? null : first);
  }, [steps]);

  useEffect(() => {
    if (autostart) { start(); return undefined; }
    window.addEventListener(START_TOUR_EVENT, start);
    return () => window.removeEventListener(START_TOUR_EVENT, start);
  }, [autostart, start]);

  // Outline the current target; clear it on every change.
  useEffect(() => {
    if (step === null) return undefined;
    const target = steps[step];
    const el = target === undefined ? null : document.querySelector<HTMLElement>(target.target);
    el?.setAttribute('data-tour-active', 'true');
    el?.scrollIntoView({ block: 'nearest' });
    return () => el?.removeAttribute('data-tour-active');
  }, [step, steps]);

  const next = (): void => {
    if (step === null) return;
    const after = steps.findIndex((s, i) => i > step && present(s.target));
    setStep(after < 0 ? null : after);
  };

  if (step === null) return null;
  const current = steps[step];
  if (current === undefined) return null;
  const shownIndex = steps.filter((s, i) => i <= step).length;
  return (
    <aside className="tour__card" aria-live="polite" aria-label="Tour" data-testid="tour-step">
      <p className="tour__count">Step {shownIndex} of {steps.length}</p>
      <p className="tour__title">{current.title}</p>
      <p className="tour__body">{current.body}</p>
      <div className="tour__actions">
        <button type="button" className="button button--small" onClick={next} data-testid="tour-next">
          {steps.some((s, i) => i > step && present(s.target)) ? 'Next' : 'Done'}
        </button>
        <button type="button" className="button button--ghost button--small" onClick={() => setStep(null)} data-testid="tour-skip">Skip tour</button>
      </div>
    </aside>
  );
}
