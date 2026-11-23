/**
 * THE SCRIPT'S LINES, SET AS A SCREENPLAY IS SET (23 November 2026).
 *
 * One renderer for every place a script is read: My Canvas's book and its
 * printed sheets (through `ScriptBook`), and the production house's Script tab
 * and scene panel (`ScreenplayFlow`, below). Two renderers of one page drift;
 * the teacher's note that the script was "not properly aligned" was about
 * exactly the places that had their own.
 *
 * No hooks and no handlers, so a server component can render it too.
 *
 * ── WHAT IS THE PARSER'S AND WHAT IS OURS ──
 *
 * The lines, their types, their pages and the blank lines above them are the
 * parser's (`lib/screenplay.ts` says where each comes from). The margins are
 * the format's (globals.css, the book block). The only things this file adds
 * are a scene's heading where the scene begins, its printed number in BOTH
 * margins when the script prints one — never our position, which a spec
 * script would otherwise appear to carry — and, only when the reader asks, the
 * mood a model suggested for the scene, as a note above the heading rather
 * than a label on it.
 */
import { MOOD, type MoodTag } from '../lib/tokens';
import type { BodyElement } from '../lib/api';
import type { PageBlock } from '../lib/paginate';
import { blankBefore, blankBeforeHeading, gatherDual, roleOf, ruleBlank, setAsPrinted, type Previous, type Role } from '../lib/screenplay';

/**
 * THE SCREENPLAY FACE. Courier Prime is drawn for screenplays and is metric-
 * compatible with Courier: 10 characters to the inch at 12 point, which is the
 * arithmetic every margin here depends on. Fetched from the host the app's
 * other faces already come from, only on a page that renders a script; React
 * hoists and de-duplicates the link. Courier New and Courier stand in, with
 * the same metrics, where it cannot load.
 */
const FACE = 'https://fonts.googleapis.com/css2?family=Courier+Prime:ital,wght@0,400;0,700;1,400&display=swap';

export function ScreenplayFace(): React.ReactElement {
  return <link rel="stylesheet" href={FACE} precedence="default" />;
}

/** A line's class, by the margin it is set at. The class names predate the roles. */
const CLASS: Record<Role, string> = {
  action: 'book__action',
  cue: 'book__cue',
  super: 'book__super',
  paren: 'book__paren',
  dialogue: 'book__dialogue',
  transition: 'book__transition',
  shot: 'book__shot',
};

/** Blank lines as space above a line: one line of 12-point type each. */
const above = (n: number): React.CSSProperties | undefined => (n > 0 ? { marginTop: `${n}em` } : undefined);

function Line({ element, blank }: { element: BodyElement; blank: number }): React.ReactElement {
  const role = roleOf(element.type);
  return (
    // `data-line` marks one of the PARSER'S lines, so a test can count them
    // per page without reading their words; `data-blank` is the spacing claim.
    <p className={CLASS[role]} data-line="" data-role={role} data-blank={blank} style={above(blank)}>
      {element.text}
    </p>
  );
}

/** The mood a model suggested, as a quiet note above the heading. Only when asked for. */
function MoodNote({ block }: { block: Pick<PageBlock, 'moodLabel' | 'moodDeclined'> }): React.ReactElement {
  if (block.moodLabel !== null) {
    return (
      <span className="book__mood" data-testid="book-mood" data-mood="labelled" style={{ color: MOOD[block.moodLabel as MoodTag] ?? undefined }}>
        {block.moodLabel}
      </span>
    );
  }
  return (
    <span className="book__mood is-quiet" data-testid="book-mood" data-mood={block.moodDeclined ? 'declined' : 'none'}>
      {block.moodDeclined ? 'no mood — declined' : 'mood not analysed'}
    </span>
  );
}

/**
 * A scene's heading, where the scene begins: its printed number in both
 * margins when the script prints one, the slug at the action margin.
 *
 * The number is printed twice, as a shooting script prints it, and READ once:
 * the right-hand copy is hidden from a screen reader, so what is heard is what
 * the left margin and the slug say, in that order.
 */
function Heading(
  { block, blank, showMoods, carriesScene = true }: { block: PageBlock; blank: number; showMoods: boolean; carriesScene?: boolean },
): React.ReactElement {
  const number = block.displayNumber;
  return (
    <div className="book__heading" data-testid="book-heading" data-scene={carriesScene ? block.sceneId : undefined} data-blank={blank} style={above(blank)}>
      {number === null ? null : <span className="book__num book__num--left" data-testid="book-scene-number">{number}</span>}
      <p className="book__slug">{block.slug}</p>
      {number === null ? null : <span className="book__num book__num--right" aria-hidden="true">{number}</span>}
      {showMoods ? <MoodNote block={block} /> : null}
    </div>
  );
}

/** Two speeches at once, each column in its own order. */
function Dual({ left, right, group, blank }: { left: BodyElement[]; right: BodyElement[]; group: string; blank: number }): React.ReactElement {
  const column = (lines: BodyElement[], side: 'left' | 'right'): React.ReactElement => {
    let previous: Previous = null;
    return (
      <div className="book__dual-col" data-column={side}>
        {lines.map((element, i) => {
          const role = roleOf(element.type);
          const gap = ruleBlank(role, previous);
          previous = role;
          // Position within one column of one block, which nothing reorders.
          return <Line key={`${side}-${i}`} element={element} blank={gap} />;
        })}
      </div>
    );
  };
  return (
    <div className="book__dual" data-dual={group} data-blank={blank} style={above(blank)}>
      {column(left, 'left')}
      {column(right, 'right')}
    </div>
  );
}

/**
 * The blocks one page holds, in order, spaced as a screenplay is spaced.
 *
 * The spacing threads across blocks — a scene that ends with dialogue and the
 * next scene's heading below it are on one page — so it is worked out here,
 * top to bottom, rather than per block. Nothing above the page's first line.
 */
export function PageText(
  { blocks, marked, showMoods }: { blocks: readonly PageBlock[]; marked: ReadonlySet<string>; showMoods: boolean },
): React.ReactElement {
  let previous: Previous = null;
  let atTop = true;
  return (
    <>
      {blocks.map((block) => {
        let heading: React.ReactElement | null = null;
        if (block.isSceneStart) {
          heading = <Heading block={block} blank={blankBeforeHeading(previous, atTop)} showMoods={showMoods} />;
          previous = 'heading';
          atTop = false;
        }
        const lines = gatherDual(block.elements).map((item, i) => {
          if (item.kind === 'line') {
            const gap = blankBefore(item.element, previous, atTop);
            previous = roleOf(item.element.type);
            atTop = false;
            // Position within a block the parser produced, which nothing reorders.
            return <Line key={`l${i}`} element={item.element} blank={gap} />;
          }
          const gap = blankBefore(item.first, previous, atTop);
          previous = roleOf(item.last.type);
          atTop = false;
          return <Dual key={`d${i}`} left={item.left} right={item.right} group={item.group} blank={gap} />;
        });
        const inSpan = marked.has(block.sceneId);
        return (
          <div
            key={`${block.sceneId}-${block.isSceneStart ? 'start' : 'cont'}`}
            className={inSpan ? 'book__block is-span' : 'book__block'}
            data-testid="book-block"
            /* WHICH SCENE, ON WHICH PAGE — the pagination claim, in the DOM, so a
               test can compare it with the parser's answer without positions. */
            data-scene={block.sceneId}
            data-scene-start={block.isSceneStart ? 'true' : 'false'}
            data-in-span={inSpan ? 'true' : 'false'}
          >
            {heading}
            {/* The parser's lines, separable from the heading: the heading is ours. */}
            <div data-testid="book-lines">{lines}</div>
          </div>
        );
      })}
    </>
  );
}

/** A scene as the flow below takes it: the parser's lines and pages, and its printed number. */
export interface FlowScene {
  /** The scene's identity — a derived key, never a position. */
  key: string;
  displayNumber: string | null;
  slug: string;
  elements: readonly BodyElement[];
  /** The stored text, for a scene written with no classified lines. */
  body: string;
  /** Added in Scene Studio: on no page of the script, and marked as such. */
  added?: boolean;
  /** The page the parser says the scene begins on — its heading's page, which can precede its first line's. */
  pageStart?: number | null;
}

/**
 * THE SCRIPT AS ONE CONTINUOUS SHEET, for a screen that shows it whole: the
 * production house's raw script and its scene panel.
 *
 * Same lines, same margins, same spacing as a page of the book. Where the
 * parser's page changes, a rule with the page's number marks the break — its
 * printed number where `pageLabel` knows one, our count, marked, where not —
 * and the first line after it starts at the top, as on a new page.
 *
 * A scene with no classified lines (written before they were stored, or by
 * hand) still shows its stored text, at the action margin, rather than
 * nothing; nothing is claimed about which lines are dialogue.
 */
export function ScreenplayFlow(
  { scenes, pageLabel, testId, headings = true }: {
    scenes: readonly FlowScene[];
    /** Physical page → what its break says ("12." printed, or "3. (our count)"). Absent: no breaks drawn. */
    pageLabel?: (page: number) => { number: string; ours: boolean };
    testId?: string;
    /** False where the screen already titles the scene with its heading, so it is not printed twice. */
    headings?: boolean;
  },
): React.ReactElement {
  let previous: Previous = null;
  let atTop = true;
  let page: number | null = null;
  return (
    <div className="book__flow" data-testid={testId}>
      <ScreenplayFace />
      {/* The card is the page's width; this box holds the page's margins. Printed
          lines are set as printed; unwrapped paragraphs wrap (lib/screenplay.ts). */}
      <div className={setAsPrinted(scenes.flatMap((x) => x.elements)) ? 'book__flow-text is-printed' : 'book__flow-text'}>
      {scenes.map((scene) => {
        const out: React.ReactElement[] = [];
        const breakAt = (next: number | null | undefined): void => {
          if (pageLabel === undefined || typeof next !== 'number') return;
          if (next !== page) {
            // The first page's number heads the sheet; every later one marks a turn.
            const label = pageLabel(next);
            out.push(
              <div
                key={`p${next}-${out.length}`}
                className={page === null ? 'book__flow-break book__flow-break--first' : 'book__flow-break'}
                data-testid="book-flow-break" data-page={next} role="separator"
              >
                <span className="book__folio-text">
                  {label.number}{label.ours ? <small className="book__folio-ours"> (our count)</small> : null}
                </span>
              </div>,
            );
            atTop = true;
          }
          page = next;
        };
        const breakBefore = (element: BodyElement | undefined): void => { breakAt(element?.page); };
        // The heading turns the page where the parser says the scene begins.
        breakAt(typeof scene.pageStart === 'number' ? scene.pageStart : scene.elements[0]?.page);
        const block: PageBlock = {
          sceneId: scene.key, displayNumber: scene.displayNumber, slug: scene.slug,
          moodLabel: null, moodDeclined: false, isSceneStart: true, elements: [],
        };
        if (scene.added === true) {
          // Not the parser's: somebody typed it into the breakdown. Said where it sits.
          out.push(<p key="added" className="book__added" data-testid="book-flow-added" style={above(previous === null || atTop ? 0 : 2)}>Added in Scene Studio — not in the script</p>);
          previous = 'heading';
          atTop = true;
        }
        if (headings) {
          // The section below carries the scene's key; the heading does not repeat it.
          out.push(<Heading key="h" block={block} blank={blankBeforeHeading(previous, atTop)} showMoods={false} carriesScene={false} />);
          previous = 'heading';
          atTop = false;
        }
        if (scene.elements.length === 0) {
          const text = scene.body.trim();
          if (text !== '') {
            const gap = previous === null || atTop ? 0 : 1;
            out.push(<p key="raw" className="book__action book__raw" data-blank={gap} style={above(gap)}>{text}</p>);
            previous = 'action';
            atTop = false;
          }
        }
        gatherDual(scene.elements).forEach((item, i) => {
          if (item.kind === 'line') {
            breakBefore(item.element);
            const gap = blankBefore(item.element, previous, atTop);
            previous = roleOf(item.element.type);
            atTop = false;
            out.push(<Line key={`l${i}`} element={item.element} blank={gap} />);
            return;
          }
          breakBefore(item.first);
          const gap = blankBefore(item.first, previous, atTop);
          previous = roleOf(item.last.type);
          atTop = false;
          out.push(<Dual key={`d${i}`} left={item.left} right={item.right} group={item.group} blank={gap} />);
        });
        return (
          <section key={scene.key} className="book__flow-scene" data-scene={scene.key}>
            {out}
          </section>
        );
      })}
      </div>
    </div>
  );
}
