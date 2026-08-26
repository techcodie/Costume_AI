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
 */
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { MOOD, type MoodTag } from '../lib/tokens';
import type { BodyElement, Scene } from '../lib/api';
import { paginate, spreads, type BookPage, type PageBlock } from '../lib/paginate';

/** How long the leaf takes to turn. Matches the CSS transition exactly. */
const FLIP_MS = 620;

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
  { page, marked }: { page: BookPage | null; marked: ReadonlySet<string> },
): React.ReactElement {
  if (page === null) {
    return <div className="book__face book__face--blank" aria-hidden="true" />;
  }
  return (
    <div className="book__face" data-testid="book-face" data-page={page.page}>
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
      {/* The parser's number, printed as a page number is printed: top right. */}
      <span className="book__folio" data-testid="book-folio">{page.page}.</span>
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
  const pagination = useMemo(() => paginate(scenes), [scenes]);
  const pages = useMemo(
    () => (pagination.kind === 'paginated' ? spreads(pagination.pages) : []),
    [pagination],
  );

  const [spread, setSpread] = useState(0);
  /** The leaf currently turning: its direction, or null when at rest. */
  const [turning, setTurning] = useState<-1 | 1 | null>(null);
  /** Set one frame after the leaf mounts, so the transition has a start state. */
  const [turned, setTurned] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const maxSpread = Math.max(0, Math.ceil(pages.length / 2) - 1);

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
    if (at >= 0) setSpread(Math.floor(at / 2));
  }, [openAtSceneId, pagination]);

  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);

  const canFlip = (dir: -1 | 1): boolean =>
    turning === null && spread + dir >= 0 && spread + dir <= maxSpread;

  const flip = (dir: -1 | 1): void => {
    if (!canFlip(dir)) return;
    /*
     * Reduced motion turns the page without turning it. The book still works;
     * it just does not move, which is what somebody who asked for that wants.
     */
    const reduced = typeof window !== 'undefined'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { setSpread((s) => s + dir); return; }

    setTurning(dir);
    setTurned(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setTurned(true)));
    timer.current = setTimeout(() => {
      setSpread((s) => s + dir);
      setTurning(null);
      setTurned(false);
    }, FLIP_MS);
  };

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

  const L = pages[2 * spread] ?? null;
  const R = pages[2 * spread + 1] ?? null;
  /*
   * The face underneath the turning leaf is ALREADY the destination's, so it
   * is revealed rather than appearing after. Straight from the port.
   */
  const under = turning === 1 ? (pages[2 * spread + 3] ?? null) : (pages[2 * spread - 2] ?? null);
  const leafFront = turning === 1 ? R : L;
  const leafBack = turning === 1 ? (pages[2 * spread + 2] ?? null) : (pages[2 * spread - 1] ?? null);

  const first = pages[2 * spread]?.page ?? null;
  const second = pages[2 * spread + 1]?.page ?? null;

  return (
    <div className="book" data-testid="book">
      <div
        className="book__stage"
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
          <Face page={turning === -1 ? under : L} marked={marked} />
        </div>
        <div className="book__leaf book__leaf--right">
          <Face page={turning === 1 ? under : R} marked={marked} />
        </div>
        <div className="book__gutter" aria-hidden="true" />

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
            <div className="book__turning-front"><Face page={leafFront} marked={marked} /></div>
            <div className="book__turning-back"><Face page={leafBack} marked={marked} /></div>
          </div>
        )}
      </div>

      <div className="book__controls">
        <button
          type="button" className="book__nav" data-testid="book-prev"
          onClick={() => flip(-1)} disabled={!canFlip(-1)}
        >
          ‹ Back
        </button>
        <span className="book__indicator" data-testid="book-indicator">
          {/* The PARSER'S page numbers, not "spread 3 of 9". A costume director
              saying "page 41" means the script's page 41. */}
          {first === null ? '—'
            : second === null ? `Page ${first}`
              : `Pages ${first}–${second}`}
          {' '}of {pagination.pages.length}
        </span>
        <button
          type="button" className="book__nav" data-testid="book-next"
          onClick={() => flip(1)} disabled={!canFlip(1)}
        >
          Next ›
        </button>
      </div>
    </div>
  );
}
