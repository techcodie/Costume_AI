/**
 * THE SCRIPT, READ AS A BOOK, WITH THE SPAN MARKED.
 *
 * ── THE PAGES ARE THE PARSER'S ──
 *
 * Every page number on screen is `bodyElements[].page`, computed by the parser
 * when it read the PDF. `lib/paginate.ts` groups by it and this file lays the
 * groups out; neither one decides where a page ends. That separation is the
 * point of the feature — see the header of `paginate.ts` for why a second page
 * model is worse than no book at all.
 *
 * So: no lines-per-page constant here, no height measurement, no `overflow`
 * deciding anything. If a page's content is taller than the leaf it scrolls,
 * because clipping it would delete script silently and a costume director
 * missing half a scene is exactly the failure the parser rule exists to stop.
 *
 * ── THE MARGINS ARE THE INDUSTRY'S ──
 *
 * US Letter, 12pt Courier: 1.5" left margin, 1" right, character cues at 3.7",
 * dialogue 2.5"–6.0", parentheticals 3.0". Those are real conventions and they
 * are what makes a page recognisable as a screenplay rather than as a
 * transcript. They live in `globals.css` as percentages of the text column, so
 * the whole book scales with the viewport and the ratios hold.
 *
 * ── THE FLIP IS PORTED, NOT COPIED ──
 *
 * The geometry comes from `~/attesta/components/flip-book.tsx`: a leaf at 50%
 * width with `transform-origin` on the spine, `backface-visibility:hidden` on
 * both faces, the back pre-rotated 180°, and the page underneath already
 * showing the face about to be revealed.
 *
 * What is NOT ported is how the faces are built. Attesta writes `innerHTML`
 * from a string. Doing that here would put screenplay text — which we do not
 * author and cannot trust to be free of angle brackets — through `innerHTML`,
 * and it would make the leaf a SECOND renderer of the same page that could
 * disagree with the first. The faces are React, rendered from the same
 * component the resting pages use.
 *
 * ── THE NUMBER ON A PAGE SAYS WHOSE IT IS (Update 5, Prompt 13c) ──
 *
 * The page a leaf shows is still the parser's page; only its LABEL changed. A
 * page prints the script's own printed number where the parser read one off
 * it, and our count, marked "(our count)", where it did not — in its corner
 * and in the line under the book alike (`lib/page-labels.ts`). It used to
 * print our count everywhere, unmarked, so an extract that starts on printed
 * page 22 read "1." on its first leaf. The same book is My Canvas's reader,
 * the costume sheet's script and the Scripts tab's viewer, so all three say it.
 */
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { MOOD, type MoodTag } from '../lib/tokens';
import type { BodyElement, Scene } from '../lib/api';
import { folio, indicator, labelOf, printedLabels, type PageLabel } from '../lib/page-labels';
import { paginate, spreads, type BookPage, type PageBlock } from '../lib/paginate';

/** How long the leaf takes to turn. Matches the CSS transition exactly. */
const FLIP_MS = 620;

/**
 * BELOW THIS MUCH ROOM, THE BOOK SHOWS ONE PAGE INSTEAD OF TWO.
 *
 * ── WHY A SPREAD CANNOT JUST BE MADE SMALLER ──
 *
 * The type size is not a style here, it is arithmetic: the column holds 60
 * characters of Courier, so the font is the leaf width / 36, and the leaf is
 * half the stage. A spread at a 1280 laptop measured **9.35px**, which is not
 * small, it is unreadable. Nothing can be tuned to fix that — two Letter-ratio
 * leaves side by side simply do not fit — so below a threshold the book shows
 * ONE page, which doubles the width per page and roughly doubles the type.
 *
 * ── WHERE THE NUMBER COMES FROM ──
 *
 * 12px Courier is true screenplay size at 96dpi, and a leaf needs to be
 * 12 / 0.01961 = 612px to reach it. Holding out for true size would drop the
 * spread on every laptop, so the floor is 11px — the point measured to still
 * read comfortably, against 9.35px which does not:
 *
 *     leaf  = 11 / 0.01961  = 561px
 *     stage = 561 x 2       = 1122px  ->  1120, rounded
 *
 * Measured spread type by viewport, from which this is derived:
 *
 *     1280 -> 9.35px    1366 -> 10.20px   1440 -> 10.92px
 *     1512 -> 11.63px   1680 -> 13.28px
 *
 * So a spread appears at about 1512 and up, and a single page below it. A
 * single leaf carries the same folio from the same parser page, so nothing
 * about the pagination claim changes — only how many pages are on screen.
 */
const SPREAD_NEEDS_PX = 1120;

/** One classified line, at its screenplay margin. */
function Line({ element }: { element: BodyElement }): React.ReactElement {
  const cls =
    element.type === 'character' ? 'book__cue'
      : element.type === 'dialogue' ? 'book__dialogue'
        : element.type === 'parenthetical' ? 'book__paren'
          : element.type === 'transition' || element.type === 'super' ? 'book__transition'
            : 'book__action';
  return <p className={cls}>{element.text}</p>;
}

/** A scene's heading, printed where the scene begins. */
function Heading({ block }: { block: PageBlock }): React.ReactElement {
  const mood = block.moodLabel;
  return (
    <div className="book__heading" data-testid="book-heading" data-scene={block.sceneId}>
      <p className="book__slug">
        {block.displayNumber === null ? null : (
          <span className="book__number">{block.displayNumber}</span>
        )}
        {block.slug}
      </p>
      {/*
        The mood, kept from the quick-look. It is the ONE thing on this page
        the model produced, so it sits outside the text column in the margin
        rather than in the body — a note against the scene, not part of it.
      */}
      {mood !== null ? (
        <p className="book__mood" style={{ color: MOOD[mood as MoodTag] ?? undefined }}>
          {mood}
        </p>
      ) : block.moodDeclined ? (
        <p className="book__mood is-declined">no mood — declined</p>
      ) : null}
    </div>
  );
}

/**
 * One leaf's worth of script.
 *
 * `null` is the blank that pads an odd page count to an even spread. It renders
 * empty and carries NO page number, because a page number that is not the
 * parser's is an invented one.
 */
function Face(
  { page, marked, printed }: { page: BookPage | null; marked: ReadonlySet<string>; printed: ReadonlyMap<number, string> },
): React.ReactElement {
  if (page === null) {
    return <div className="book__face book__face--blank" aria-hidden="true" />;
  }
  const corner = folio(labelOf(page.page, printed));
  return (
    <div className="book__face" data-testid="book-face" data-page={page.page} data-printed={printed.get(page.page) ?? undefined}>
      <div className="book__column">
        {page.blocks.map((block) => (
          <div
            key={`${block.sceneId}-${block.isSceneStart ? 'start' : 'cont'}`}
            className={marked.has(block.sceneId) ? 'book__block is-span' : 'book__block'}
            data-testid="book-block"
            /* WHICH SCENE, ON WHICH PAGE — the pagination claim, in the DOM.
               A test can compare this against the parser's own answer without
               reading positions, which is the only way to catch a book that
               laid itself out by overflow and happened to look right. */
            data-scene={block.sceneId}
            data-scene-start={block.isSceneStart ? 'true' : 'false'}
            data-in-span={marked.has(block.sceneId) ? 'true' : 'false'}
          >
            {block.isSceneStart ? <Heading block={block} /> : null}
            {/* The parser's lines, separable from the heading — the heading is
                ours, these are the script's. */}
            <div data-testid="book-lines">
              {block.elements.map((element, i) => (
                // Position within a block the parser produced, which nothing
                // reorders — unlike the editable rows the identity rule is about.
                <Line key={`${i}-${element.text.slice(0, 16)}`} element={element} />
              ))}
            </div>
          </div>
        ))}
      </div>
      {/* The page's number, printed as a page number is printed: top right —
          the script's own where the parser read one, ours, marked, where not. */}
      <span className="book__folio" data-testid="book-folio" data-folio={corner.ours ? 'ours' : 'printed'}>
        {corner.number}{corner.ours ? <small className="book__folio-ours"> (our count)</small> : null}
      </span>
    </div>
  );
}

export interface ScriptBookProps {
  /**
   * THE WHOLE SCRIPT, not the span.
   *
   * ── WHY A FILTERED BOOK WAS WRONG ──
   *
   * The first build of this passed only the costume's own scenes. It rendered
   * cleanly and it was lying: a leaf headed `2.` held a third of a page,
   * because the rest of the script's page 2 belongs to scenes outside the span.
   * A folio is a CLAIM about the parser's data — "this is page 2" — and a page
   * showing a third of page 2 makes that claim falsely, which is the exact
   * failure the pagination rule exists to prevent, arriving through the
   * content instead of through the breaks.
   *
   * So the book is the script. The span is MARKED rather than isolated, which
   * also gives a costume director the thing a filtered view removes: what is
   * happening on the page around their character.
   */
  scenes: readonly Scene[];
  /** The span's scenes, marked in the margin. Everything else reads as context. */
  highlight?: readonly string[];
  /** Open at the page this scene starts on. Null opens at the first page. */
  openAtSceneId?: string | null;
}

export function ScriptBook(
  { scenes, highlight = [], openAtSceneId = null }: ScriptBookProps,
): React.ReactElement {
  const marked = useMemo(() => new Set(highlight), [highlight]);

  /*
   * MEASURED ON THE BOOK, NOT ON THE VIEWPORT. The book sits inside a panel
   * inside a main column beside a sidebar, so a viewport media query would be
   * a guess about all three. What decides whether two pages fit is how much
   * room this element actually has.
   */
  const bookRef = useRef<HTMLDivElement | null>(null);
  const [leaves, setLeaves] = useState<1 | 2>(2);
  useEffect(() => {
    const el = bookRef.current;
    if (el === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0;
      if (width > 0) setLeaves(width >= SPREAD_NEEDS_PX ? 2 : 1);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const pagination = useMemo(() => paginate(scenes), [scenes]);
  /** Physical page → the label the script prints on it, where the parser read one. */
  const printed = useMemo(() => printedLabels(scenes), [scenes]);
  const pages = useMemo(
    () => (pagination.kind === 'paginated' ? spreads(pagination.pages, leaves) : []),
    [pagination, leaves],
  );

  /*
   * ── WHAT IS STORED IS THE PAGE, NOT THE SPREAD ──
   *
   * A spread index means a different page depending on whether a spread holds
   * one page or two, so storing it means the book jumps somewhere the reader
   * did not ask for the moment the window resizes across the threshold. It
   * also put two effects — "open at this scene" and "remap after a resize" —
   * both writing the same value on the same transition, racing.
   *
   * The page a reader is on does not depend on the layout. So that is the
   * state, and the spread is derived from it. Both problems disappear rather
   * than being handled.
   */
  const [pageIndex, setPageIndex] = useState(0);
  /** The leaf currently turning: its direction, or null when at rest. */
  const [turning, setTurning] = useState<-1 | 1 | null>(null);
  /** Set one frame after the leaf mounts, so the transition has a start state. */
  const [turned, setTurned] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const maxSpread = Math.max(0, Math.ceil(pages.length / leaves) - 1);
  /** Which spread that page falls on, and the first page OF that spread. */
  const spread = Math.min(Math.floor(pageIndex / leaves), maxSpread);
  const setSpread = (next: number | ((s: number) => number)): void => {
    setPageIndex((i) => {
      const from = Math.min(Math.floor(i / leaves), maxSpread);
      const to = typeof next === 'function' ? next(from) : next;
      return Math.min(Math.max(to, 0), maxSpread) * leaves;
    });
  };

  /*
   * OPEN WHERE THE READER IS. Clicking a scene in the list below turns the
   * book to it, and the page is found by the SCENE'S OWN ID rather than by a
   * position — the pages array is sorted by page number and a scene's index in
   * the span is not its index in the book.
   */
  useEffect(() => {
    if (openAtSceneId === null || pagination.kind !== 'paginated') return;
    const at = pagination.pages.findIndex(
      (p) => p.blocks.some((b) => b.sceneId === openAtSceneId && b.isSceneStart),
    );
    // The PAGE, not a spread index — so this says the same thing whichever
    // layout is in force, and needs no `leaves` in its dependencies.
    if (at >= 0) setPageIndex(at);
  }, [openAtSceneId, pagination]);

  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);

  /**
   * ── A CLICK DURING THE TURN IS QUEUED, NOT DROPPED ──
   *
   * This used to read `if (turning !== null) return`, and the button was
   * disabled for the same window. Clicking faster than the 620ms transition —
   * which is what anybody paging through a script does — silently discarded
   * every press that landed mid-turn. Nothing reported it: the book simply
   * did not move as far as you asked, and the only symptom is a reader who
   * thinks they are on a page they are not.
   *
   * Re-entry still has to be prevented, because two leaves turning at once is
   * incoherent. The fix is to remember the INTENT and act on it when the
   * animation frees up, rather than to throw the intent away — and not to
   * shorten the animation, which would only narrow the window in which
   * presses vanish.
   */
  const [queued, setQueued] = useState(0);
  /*
   * THE GUARD IS A REF, NOT THE STATE BESIDE IT.
   *
   * `turning` drives rendering, so it only changes when React re-renders. Two
   * clicks in the same task therefore BOTH read `turning === null` from the
   * same closure, both start an animation, and two leaves turn at once with
   * two timers racing to set the spread. A state guard cannot see a press that
   * has not been rendered yet.
   *
   * The ref updates synchronously, so it is what the re-entry check reads. The
   * state is what the markup reads. They say the same thing at different
   * times, and the difference is the entire bug.
   */
  const turningRef = useRef<-1 | 1 | null>(null);

  /** Where the book will be once everything already asked for has happened. */
  const destination = Math.min(Math.max(spread + queued, 0), maxSpread);
  const canGo = (dir: -1 | 1): boolean =>
    destination + dir >= 0 && destination + dir <= maxSpread;

  const startFlip = (dir: -1 | 1): void => {
    /*
     * Reduced motion turns the page without turning it. The book still works;
     * it just does not move, which is what somebody who asked for that wants.
     */
    const reduced = typeof window !== 'undefined'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { setSpread((s) => Math.min(Math.max(s + dir, 0), maxSpread)); return; }

    turningRef.current = dir;
    setTurning(dir);
    setTurned(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setTurned(true)));
    timer.current = setTimeout(() => {
      setSpread((s) => Math.min(Math.max(s + dir, 0), maxSpread));
      turningRef.current = null;
      setTurning(null);
      setTurned(false);
    }, FLIP_MS);
  };

  const flip = (dir: -1 | 1): void => {
    if (!canGo(dir)) return;
    // Mid-turn: bank the intent. The drain below plays it out. Read from the
    // REF, so a press React has not rendered yet still counts as mid-turn.
    if (turningRef.current !== null) { setQueued((q) => q + dir); return; }
    startFlip(dir);
  };

  /*
   * THE DRAIN. Runs when the leaf comes to rest and something is still owed.
   * Bounds are re-checked here rather than trusted from when the click
   * happened, because the book can be re-paginated underneath a queue.
   */
  useEffect(() => {
    if (turning !== null || turningRef.current !== null || queued === 0) return;
    const dir: -1 | 1 = queued > 0 ? 1 : -1;
    if (spread + dir < 0 || spread + dir > maxSpread) { setQueued(0); return; }
    setQueued((q) => q - dir);
    startFlip(dir);
    // startFlip is re-created each render; depending on it would re-run this
    // on every render rather than on the transitions that matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turning, queued, spread, maxSpread]);

  if (pagination.kind === 'unpaginated') {
    /*
     * THE HONEST EMPTY STATE. These rows were written before the parser's page
     * number was carried through persist, so there is no page model for them.
     * Rendering the text in one long column would be a book whose pages are
     * this component's opinion, which is the thing the whole file refuses to
     * be. Say what is missing and what fixes it.
     */
    return (
      <div className="book book--unpaginated" data-testid="book-unpaginated">
        <p className="panel__detail panel__detail--warn">
          This script has no page numbers on {pagination.elementsWithoutPage} of{' '}
          {pagination.elementsTotal} lines, so it cannot be laid out as pages.
          Re-parse the script and the book will show the parser&rsquo;s own
          pagination. Nothing here is guessed.
        </p>
      </div>
    );
  }

  /*
   * ── ONE LEAF OR TWO, AND THE FACES EITHER WAY ──
   *
   * At `leaves === 1` there is no right-hand page and the turning leaf covers
   * the whole stage, hinged on its left edge. The page revealed underneath is
   * the destination, exactly as in the two-up case — the geometry is the same
   * port, applied to one leaf instead of two.
   */
  const base = leaves * spread;   // aligned: pageIndex may sit mid-spread
  const L = pages[base] ?? null;
  const R = leaves === 2 ? (pages[base + 1] ?? null) : null;
  /*
   * The face underneath the turning leaf is ALREADY the destination's, so it
   * is revealed rather than appearing after. Straight from the port.
   */
  const under = turning === 1
    ? (pages[base + leaves + (leaves === 2 ? 1 : 0)] ?? null)
    : (pages[base - leaves] ?? null);
  const leafFront = leaves === 2 ? (turning === 1 ? R : L) : L;
  const leafBack = turning === 1
    ? (pages[base + leaves] ?? null)
    : (pages[base - (leaves === 2 ? 1 : leaves)] ?? null);

  const shownLabels: PageLabel[] = [pages[base], leaves === 2 ? pages[base + 1] : undefined]
    .flatMap((p) => (p === undefined || p === null ? [] : [labelOf(p.page, printed)]));

  return (
    <div className={leaves === 1 ? 'book book--single' : 'book'} data-testid="book" ref={bookRef}>
      <div
        className="book__stage"
        data-leaves={leaves}
        /* WHICH SPREAD IS OPEN. Exposed so a test can assert that N rapid
           clicks advanced the book by N — the queueing claim — without
           inferring it from rendered text. */
        data-spread={spread}
        data-max-spread={maxSpread}
        data-queued={queued}
        data-testid="book-stage"
        tabIndex={0}
        role="group"
        aria-label="The script, as a book. Left and right arrows turn the page."
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); flip(1); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); flip(-1); }
        }}
      >
        <div className="book__leaf book__leaf--left">
          <Face
            page={leaves === 2
              ? (turning === -1 ? under : L)
              : (turning === null ? L : under)}
            marked={marked}
            printed={printed}
          />
        </div>
        {leaves === 2 ? (
          <>
            <div className="book__leaf book__leaf--right">
              <Face page={turning === 1 ? under : R} marked={marked} printed={printed} />
            </div>
            <div className="book__gutter" aria-hidden="true" />
          </>
        ) : null}

        {turning === null ? null : (
          <div
            className={`book__turning book__turning--${turning === 1 ? 'fwd' : 'back'}`}
            data-testid="book-turning"
            aria-hidden="true"
            style={{
              transform: turned
                ? `rotateY(${turning === 1 ? -180 : 180}deg)`
                : 'rotateY(0deg)',
            }}
          >
            <div className="book__turning-front"><Face page={leafFront} marked={marked} printed={printed} /></div>
            <div className="book__turning-back"><Face page={leafBack} marked={marked} printed={printed} /></div>
          </div>
        )}
      </div>

      <div className="book__controls">
        <button
          type="button" className="book__nav" data-testid="book-prev"
          onClick={() => flip(-1)} disabled={!canGo(-1)}
        >
          ‹ Back
        </button>
        <span className="book__indicator" data-testid="book-indicator">
          {/* The SCRIPT'S page numbers, not "spread 3 of 9": a costume director
              saying "page 41" means the script's page 41. Where the script
              prints none, our count, said to be ours (lib/page-labels.ts). */}
          {indicator(shownLabels, pagination.pages.length)}
        </span>
        <button
          type="button" className="book__nav" data-testid="book-next"
          onClick={() => flip(1)} disabled={!canGo(1)}
        >
          Next ›
        </button>
      </div>
    </div>
  );
}
