/**
 * THE BODY'S TWO SWITCHES, and the one remembered choice behind the second.
 *
 * Front · Side · Back and Photo · Drawing, each ONE tab stop moved with the
 * arrow keys (the radio-group pattern). Shared by the Body view, the
 * character's Body card and the roster's thumbnails, so "Photo" means the same
 * thing on every surface: the stand-in photograph where there is one.
 *
 * Photo · Drawing is remembered per browser (`SHOW_KEY`). A save remounts a
 * Body view, and a choice that reset on every save would be a choice nobody
 * could keep. Two panels on one page hear each other's change, so the card
 * and the view below it never show one person as a photograph and a drawing.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { DrawnView } from '../../lib/body-figure';

export type Show = 'photo' | 'drawing';
const SHOWS: readonly Show[] = ['photo', 'drawing'];
const SHOW_LABEL: Record<Show, string> = { photo: 'Photo', drawing: 'Drawing' };
/** Where the Photo · Drawing choice is kept, per browser. */
export const SHOW_KEY = 'costume.body.show';
const SHOW_EVENT = 'costume:body-show';

/**
 * The kept choice. Photo first: a costume department reads bodies, not
 * diagrams. Read after hydration, so the server and the first paint agree.
 */
export function useBodyShow(): [Show, (s: Show) => void] {
  const [show, setShowState] = useState<Show>('photo');
  useEffect(() => {
    const read = (): void => {
      try {
        const kept = window.localStorage.getItem(SHOW_KEY);
        if (kept === 'photo' || kept === 'drawing') setShowState(kept);
      } catch { /* storage refused: the default stands */ }
    };
    read();
    window.addEventListener(SHOW_EVENT, read);
    return () => window.removeEventListener(SHOW_EVENT, read);
  }, []);
  const setShow = useCallback((s: Show): void => {
    setShowState(s);
    try {
      window.localStorage.setItem(SHOW_KEY, s);
      window.dispatchEvent(new Event(SHOW_EVENT));
    } catch { /* storage refused: this panel only */ }
  }, []);
  return [show, setShow];
}

/** Photo · Drawing — the stand-in photograph with the tapes on it, or the figure drawn from the numbers. */
export function ShowSwitch({ show, onShow, testIdPrefix = 'body' }: {
  show: Show; onShow: (s: Show) => void;
  /** Two of these can share a page (the character's Body card and the Body view): each names its own. */
  testIdPrefix?: string;
}): React.ReactElement {
  const refs = useRef<Partial<Record<Show, HTMLButtonElement | null>>>({});
  const other = (s: Show): Show => (s === 'photo' ? 'drawing' : 'photo');
  return (
    <div className="bodyv__views bodyv__shows" role="radiogroup" aria-label="Show the body as" data-testid={`${testIdPrefix}-shows`}>
      {SHOWS.map((s) => (
        <button
          key={s}
          ref={(el) => { refs.current[s] = el; }}
          type="button"
          role="radio"
          aria-checked={show === s}
          tabIndex={show === s ? 0 : -1}
          className={`bodyv__view${show === s ? ' is-on' : ''}`}
          data-testid={`${testIdPrefix}-show-${s}`}
          onClick={() => onShow(s)}
          onKeyDown={(e) => {
            if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
              e.preventDefault();
              const next = other(show);
              onShow(next);
              refs.current[next]?.focus();
            }
          }}
        >
          {SHOW_LABEL[s]}
        </button>
      ))}
    </div>
  );
}

const VIEWS: readonly DrawnView[] = ['front', 'side', 'back'];
const VIEW_LABEL: Record<DrawnView, string> = { front: 'Front', side: 'Side', back: 'Back' };

/** Front · Side · Back as ONE tab stop: the chosen view takes the focus, and the arrow keys move the choice. */
export function ViewSwitch({ view, onView, testIdPrefix = 'body' }: {
  view: DrawnView;
  onView: (v: DrawnView) => void;
  /** `body` for the Body view; another prefix where a second switch shares the page. */
  testIdPrefix?: string;
}): React.ReactElement {
  const refs = useRef<Partial<Record<DrawnView, HTMLButtonElement | null>>>({});
  const move = (step: number): void => {
    const next = VIEWS[(VIEWS.indexOf(view) + step + VIEWS.length) % VIEWS.length];
    if (next === undefined) return;
    onView(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="bodyv__views" role="radiogroup" aria-label="View" data-testid={`${testIdPrefix}-views`}>
      {VIEWS.map((v) => (
        <button
          key={v}
          ref={(el) => { refs.current[v] = el; }}
          type="button"
          role="radio"
          aria-checked={view === v}
          tabIndex={view === v ? 0 : -1}
          className={`bodyv__view${view === v ? ' is-on' : ''}`}
          data-testid={`${testIdPrefix}-view-${v}`}
          onClick={() => onView(v)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
          }}
        >
          {VIEW_LABEL[v]}
        </button>
      ))}
    </div>
  );
}
