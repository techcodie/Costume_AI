/**
 * A STUDY BOARD, AS ONE PAGE TO HAND IN.
 *
 * The board a student built — what it is for, its keywords, its colours, every
 * pin with what they noticed on it, and where the images came from — laid out
 * as a sheet the browser can print or save as a PDF. No library: the same
 * `window.print()` export the breakdown and measurement sheets already use.
 *
 * Everything on the page is the student's own words or their own pins. A
 * field nobody has written says so in italics rather than disappearing, so a
 * sheet with no sources reads as "no sources listed yet", never as a board
 * that needed none.
 *
 * Marks are drawn on each image by the same normalised coordinates the study
 * view uses — the image is shown at its own aspect ratio inside a frame that
 * is exactly its box — and listed beneath it by number, so the printout still
 * reads correctly when photocopied in black and white.
 */
import {
  MOODBOARD_IMAGE_CATEGORY_LABEL as CATEGORY_LABEL, type StudyBoard,
} from '../../../../../lib/api';
import { apiFetch, readSession, unreadable } from '../../../../../lib/proxy';
import { NoSession, ApiUnreachable } from '../../../../../components/StatePanels';
import { PresentToolbar } from './PresentToolbar';
import { ReferencePictures } from '../../../../../components/ReferencePictures';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

type Load = { kind: 'ok'; board: StudyBoard } | { kind: 'missing' } | { kind: 'unreachable' };

async function loadBoard(id: string): Promise<Load | null> {
  const session = await readSession();
  if (session === null) return null;
  if (!UUID.test(id)) return { kind: 'missing' };
  try {
    const result = await apiFetch<StudyBoard>(session, `/v1/study-boards/${id}?projectId=${session.projectId}`);
    if (result.ok) return { kind: 'ok', board: result.body };
    return unreadable(result) ? { kind: 'unreachable' } : { kind: 'missing' };
  } catch {
    return { kind: 'unreachable' };
  }
}

export default async function PresentStudyBoard(
  { params }: { params: Promise<{ id: string }> },
): Promise<React.ReactElement> {
  const { id } = await params;
  const load = await loadBoard(id);
  const printedOn = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  if (load === null) {
    return <main className="print-sheet"><NoSession /></main>;
  }
  if (load.kind === 'unreachable') {
    return (
      <main className="print-sheet">
        <PresentToolbar boardId={null} />
        <ApiUnreachable what="a blank sheet here would look exactly like an empty board." />
      </main>
    );
  }
  if (load.kind === 'missing') {
    return (
      <main className="print-sheet" data-testid="study-sheet-missing">
        <PresentToolbar boardId={null} />
        <section className="panel panel--error">
          <div className="panel__eyebrow">BOARD NOT FOUND</div>
          <h2 className="panel__headline">There is no study board here</h2>
          <p className="panel__detail">It may have been deleted, or it belongs to a different production.</p>
        </section>
      </main>
    );
  }

  const { board } = load;
  const marks = board.images.reduce((n, image) => n + image.annotations.length, 0);

  return (
    // 0227 · a sheet to hand in: it prints its pictures, with the reference watermark on them.
    <ReferencePictures print="marked">
    <main className="print-sheet study-sheet" data-testid="study-sheet" data-board-id={board.id}>
      <PresentToolbar boardId={board.id} />

      <header className="print-sheet__header">
        <div className="print-sheet__org">Study board · {plural(board.imagesTotal, 'pin')} · {plural(marks, 'study mark')}</div>
        <h1 className="print-sheet__title" data-testid="study-sheet-title">{board.name}</h1>
        {board.brief !== null ? (
          <p className="study-sheet__brief" data-testid="study-sheet-brief">{board.brief}</p>
        ) : (
          <p className="study-sheet__brief study-sheet__unset" data-testid="study-sheet-brief-unset">No brief written yet.</p>
        )}
        {board.keywords.length > 0 ? (
          <ul className="study-sheet__keywords" data-testid="study-sheet-keywords" aria-label="Keywords">
            {board.keywords.map((word) => <li key={word.toLocaleLowerCase()}>{word}</li>)}
          </ul>
        ) : null}
      </header>

      <section className="study-sheet__section" aria-labelledby="study-sheet-palette-title">
        <h2 className="print-sheet__section-title" id="study-sheet-palette-title">Palette</h2>
        {board.palette.length === 0 ? (
          <p className="study-sheet__unset">No colours chosen yet.</p>
        ) : (
          <ul className="study-sheet__palette" data-testid="study-sheet-palette">
            {board.palette.map((hex) => (
              <li key={hex} data-testid="study-sheet-colour" data-hex={hex}>
                <span className="study-sheet__colour" style={{ background: hex }} aria-hidden="true" />
                <span className="study-sheet__hex">{hex}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="study-sheet__section" aria-labelledby="study-sheet-pins-title">
        <h2 className="print-sheet__section-title" id="study-sheet-pins-title">
          Pins ({board.imagesTotal})
        </h2>
        {board.images.length === 0 ? (
          <p className="study-sheet__unset">No pins on this board yet.</p>
        ) : (
          <ol className="study-sheet__pins" data-testid="study-sheet-pins">
            {board.images.map((image) => (
              <li key={image.id} className="study-sheet__pin" data-testid="study-sheet-pin" data-pin-id={image.id}>
                <figure className="study-sheet__figure">
                  {image.available && image.url !== null ? (
                    <span className="study-sheet__frame">
                      <img src={image.url} alt={image.note ?? `A ${CATEGORY_LABEL[image.category].toLowerCase()} reference`} />
                      {image.annotations.map((mark, i) => (
                        <span
                          key={mark.id}
                          className="moodboards__annotation-marker"
                          style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%` }}
                          aria-hidden="true"
                        >
                          {i + 1}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="moodboards__image-missing study-sheet__missing" role="img" aria-label="This image is no longer in storage">
                      missing from storage
                    </span>
                  )}
                  <figcaption className="study-sheet__caption">
                    <span className="study-sheet__category">{CATEGORY_LABEL[image.category]}</span>
                    {image.note !== null ? <span className="study-sheet__note"> — {image.note}</span> : null}
                    {image.annotations.length > 0 ? (
                      <ol className="study-sheet__marks">
                        {image.annotations.map((mark) => (
                          <li key={mark.id}><b>{mark.label}.</b> {mark.comment}</li>
                        ))}
                      </ol>
                    ) : null}
                  </figcaption>
                </figure>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="study-sheet__section" aria-labelledby="study-sheet-sources-title">
        <h2 className="print-sheet__section-title" id="study-sheet-sources-title">Sources &amp; credits</h2>
        {board.sources !== null ? (
          <p className="study-sheet__sources" data-testid="study-sheet-sources">{board.sources}</p>
        ) : (
          <p className="study-sheet__unset" data-testid="study-sheet-sources-unset">No sources listed yet.</p>
        )}
      </section>

      <footer className="print-sheet__footer">Printed from Costume AI on {printedOn}.</footer>
    </main>
    </ReferencePictures>
  );
}
