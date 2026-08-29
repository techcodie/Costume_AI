/**
 * Adversarial PDF renderers.
 *
 * The tidy renderer emits one text run per line with uniform advances, which
 * makes "133 lines in, 133 lines out" close to a tautology of the round trip.
 * It proves the pipeline is wired up; it does NOT exercise the word-joining
 * heuristic in layout/lines.ts, because nothing in its output is fragmented.
 *
 * Real exporters fragment constantly. These renderers reproduce that, and
 * because the fragmentation is authored here it is deterministic: the PASS
 * condition is that the fragmented PDF parses IDENTICALLY to its plain-text
 * twin.
 */
import { createWriteStream } from 'node:fs';
import PDFDocument from 'pdfkit';

import { baseDocOptions, CHAR_WIDTH, LEFT_MARGIN, LINE_HEIGHT, TOP_MARGIN } from './render-pdf.js';

/** Deterministic pseudo-random in [0,1). No Math.random: fixtures must be stable. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

interface Run {
  x: number;
  text: string;
}

/**
 * Chop a line into runs the way an exporter does.
 *
 * Splits mid-word, jitters each run's x by a fraction of a character, and
 * compresses some inter-word gaps toward the intra-word gap so the two
 * populations genuinely overlap near the 0.25-advance decision boundary.
 */
function fragmentLine(text: string, baseX: number, random: () => number): Run[] {
  const runs: Run[] = [];
  let i = 0;
  while (i < text.length) {
    // Runs of 2-7 characters, cutting through words as often as not.
    const size = 2 + Math.floor(random() * 6);
    const chunk = text.slice(i, i + size);
    if (chunk.trim() === '') {
      i += chunk.length;
      continue;
    }
    // Leading spaces inside a chunk are dropped and paid for in x, which is
    // what an exporter that positions every run absolutely actually does.
    const lead = chunk.length - chunk.trimStart().length;
    const trimmed = chunk.trimStart();
    // Jitter: +/- 0.35pt, under a twentieth of a character. Enough that no gap
    // is an exact multiple of the advance width.
    const jitter = (random() - 0.5) * 0.7;
    runs.push({ x: baseX + (i + lead) * CHAR_WIDTH + jitter, text: trimmed });
    i += chunk.length;
  }
  return runs;
}

export interface AdversarialOptions {
  /** Emit runs out of x order within each line. */
  shuffle?: boolean;
  /** Vary leading line to line, and change base leading on one page. */
  irregularLeading?: boolean;
  /**
   * Base leading in points, overriding the 12pt default at 12pt type.
   *
   * A CONDENSED EXPORT — "shrink to fit 110 pages" — sets the type solid or
   * tighter, and it is the case that breaks the `fontSize * 1.2` fallback for
   * blankBefore. At 12-on-12 the fallback of 14.4 still rounds a 24pt blank
   * gap to one blank line, so it looks correct; at 12-on-10 a 20pt blank gap
   * rounds to ZERO and every heading loses the separation its rule requires.
   * Jitter alone cannot produce that, which is why irregularLeading did not.
   */
  baseLeading?: number;
  /**
   * Collapse runs of blank lines to a single blank line.
   *
   * The other half of a condensed export. It matters for measurement, not
   * realism: a source that leaves TWO blank lines above each heading has a
   * whole blank line of slack, so a blankBefore of 2 can drift to 1 and every
   * rule still sees the separation it asked for. Only a single-blank document
   * can drift from 1 to 0, which is the failure the modal-leading derivation
   * exists to prevent.
   *
   * Parse-neutral by design: every rule tests `blankBefore >= 1`, so one blank
   * line and two are the same document as far as the parser is concerned —
   * which is what keeps identicalTo against the uncollapsed text twin honest.
   */
  collapseBlankRuns?: boolean;
}

export async function renderAdversarialPdf(
  source: string,
  outPath: string,
  options: AdversarialOptions = {},
): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);

  const random = rng(20260812);
  const body =
    options.collapseBlankRuns === true
      ? source.replace(/(?:[ \t]*\n){2,}/g, '\n\n')
      : source;
  const pages = body.includes('\f')
    ? body.split('\f').map((p) => p.replace(/^\n+|\n+$/g, '').split('\n'))
    : chunk(body.replace(/\n+$/, '').split('\n'), 55);

  pages.forEach((pageLines, pageIndex) => {
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.font('Courier').fontSize(12);

    // One page deliberately set at a different base leading entirely, as a
    // reflowed revision page would be.
    const defaultLeading = options.baseLeading ?? LINE_HEIGHT;
    const baseLeading =
      options.irregularLeading && pageIndex === 1 ? defaultLeading + 1 : defaultLeading;
    let y = TOP_MARGIN;

    for (const raw of pageLines) {
      const expanded = raw.replace(/\t/g, '        ');
      const trimmedEnd = expanded.replace(/\s+$/, '');
      const step = options.irregularLeading
        ? baseLeading + (random() - 0.5) * 1.5
        : defaultLeading;
      if (trimmedEnd.trim() === '') {
        y += step;
        continue;
      }
      const column = trimmedEnd.length - trimmedEnd.trimStart().length;
      const runs = fragmentLine(trimmedEnd.trimStart(), LEFT_MARGIN + column * CHAR_WIDTH, random);
      const order = options.shuffle !== false ? shuffle(runs, random) : runs;
      for (const run of order) {
        doc.text(run.text, run.x, y, { lineBreak: false });
      }
      y += step;
    }
  });

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

/** Deterministic shuffle. Order within a line must not matter to lines.ts. */
function shuffle<T>(items: T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = out[i] as T;
    const b = out[j] as T;
    out[i] = b;
    out[j] = a;
  }
  return out;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Render with NDA watermarks, in the three forms that actually turn up.
 *
 * All three are TEXT in the PDF, not images, which is why they are dangerous:
 * left in, they cluster into body lines and corrupt them.
 */
export async function renderWatermarkedPdf(source: string, outPath: string): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);

  const pages = chunk(source.replace(/\n+$/, '').split('\n'), 55);
  const recipients = ['VIKTORIA SOKOLOVA', 'A. GRIGORENKO', 'M. PASHINA', 'S. DUBROV'];

  pages.forEach((pageLines, pageIndex) => {
    doc.addPage({ size: 'LETTER', margin: 0 });

    // 1. A faint centred DRAFT behind the text.
    doc.save().fillOpacity(0.08).font('Courier-Bold').fontSize(90);
    doc.text('DRAFT', 0, 340, { width: 612, align: 'center', lineBreak: false });
    doc.restore();

    // 2. A large diagonal CONFIDENTIAL across the body.
    doc.save().fillOpacity(0.12).font('Courier-Bold').fontSize(64);
    doc.rotate(-38, { origin: [306, 396] });
    doc.text('CONFIDENTIAL', 60, 380, { lineBreak: false });
    doc.restore();

    // Body.
    doc.save().font('Courier').fontSize(12).fillOpacity(1);
    pageLines.forEach((raw, i) => {
      const trimmedEnd = raw.replace(/\t/g, '        ').replace(/\s+$/, '');
      if (trimmedEnd.trim() === '') return;
      const column = trimmedEnd.length - trimmedEnd.trimStart().length;
      doc.text(
        trimmedEnd.trimStart(),
        LEFT_MARGIN + column * CHAR_WIDTH,
        TOP_MARGIN + i * LINE_HEIGHT,
        { lineBreak: false },
      );
    });
    doc.restore();

    // 3. A per-page recipient footer, DIFFERENT on every page so the
    //    repetition rule cannot catch it.
    const who = recipients[pageIndex % recipients.length] ?? 'UNKNOWN';
    doc.save().font('Courier').fontSize(9);
    doc.text(`Issued to ${who} - do not distribute`, LEFT_MARGIN, 740, { lineBreak: false });
    doc.restore();
  });

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

/**
 * Render a password-protected PDF.
 *
 * NOT DETERMINISTIC, unlike every other renderer here. PDF encryption mixes a
 * random document ID into the key derivation, and pdfkit binds
 * crypto.randomBytes at module load, so it cannot be replaced from outside.
 * Regenerating therefore produces a different binary with identical content.
 *
 * make-pdf-fixtures.ts consequently SKIPS this file when it already exists, so
 * a routine regeneration does not create a whole-file diff for no reason. Pass
 * --force to rewrite it deliberately.
 */
export async function renderEncryptedPdf(
  source: string,
  outPath: string,
  password: string,
): Promise<void> {
  return renderEncryptedInner(source, outPath, password);
}

async function renderEncryptedInner(
  source: string,
  outPath: string,
  password: string,
): Promise<void> {
  const doc = new PDFDocument({
    ...baseDocOptions(),
    userPassword: password,
    ownerPassword: `${password}-owner`,
    pdfVersion: '1.7',
  });
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  for (const pageLines of chunk(source.replace(/\n+$/, '').split('\n'), 55)) {
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.font('Courier').fontSize(12);
    pageLines.forEach((raw, i) => {
      const trimmedEnd = raw.replace(/\t/g, '        ').replace(/\s+$/, '');
      if (trimmedEnd.trim() === '') return;
      const column = trimmedEnd.length - trimmedEnd.trimStart().length;
      doc.text(trimmedEnd.trimStart(), LEFT_MARGIN + column * CHAR_WIDTH, TOP_MARGIN + i * LINE_HEIGHT, {
        lineBreak: false,
      });
    });
  }
  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

/**
 * Render two genuine side-by-side dialogue columns.
 *
 * There is no text fixture for this and it is the hardest layout case: two
 * speeches occupying the SAME vertical band at different x, which is the only
 * thing that distinguishes dual dialogue from two consecutive speeches. fdx
 * declares it structurally; here it has to be inferred from geometry alone.
 */
export async function renderDualDialoguePdf(outPath: string): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  doc.addPage({ size: 'LETTER', margin: 0 });
  doc.font('Courier').fontSize(12);

  let row = 0;
  const at = (text: string, col: number, r = row): void => {
    doc.text(text, LEFT_MARGIN + col * CHAR_WIDTH, TOP_MARGIN + r * LINE_HEIGHT, {
      lineBreak: false,
    });
  };
  const line = (text: string, col = 0): void => {
    at(text, col);
    row += 1;
  };
  const blank = (n = 1): void => {
    row += n;
  };
  const speech = (who: string, said: string[]): void => {
    line(who, 22);
    for (const l of said) line(l, 10);
    blank();
  };
  /** One dual baseline: two columns, same row. */
  const dual = (left: string, right: string): void => {
    at(left, 8);
    at(right, 38);
    row += 1;
  };

  // Ordinary single-column material FIRST and throughout. The margin
  // histogram needs volume at the real action, dialogue and character columns;
  // an earlier version of this fixture was 25 lines of which half were dual,
  // and once the dual columns were correctly excluded there was not enough
  // left to find a character margin at all. Real scripts that use dual
  // dialogue are not made of it.
  line('INT. WAR ROOM - NIGHT');
  blank();
  line('Everyone has been awake for nineteen hours and has stopped');
  line('pretending otherwise. The telephone on the map table has');
  line('been ringing for some time.');
  blank();
  speech('ALEXEI', ['Somebody is going to have to', 'answer that.']);
  speech('MARIA', ['It has rung for six minutes.', 'Whoever it is, they are patient.']);
  speech('DUBROV', ['Patience is not a virtue at this', 'hour. It is a tactic.']);

  dual('ALEXEI', 'DUBROV');
  dual('Somebody answer that', 'Nobody touch it. It is');
  dual('before I throw it at', 'Leningrad and I know');
  dual('the wall.', 'what they want.');
  blank();

  line('MARIA answers it. The room watches her not react, which is');
  line('worse than reacting.');
  blank();
  speech('MARIA', ['It is Murmansk. The Svetlana', 'has stopped transmitting.']);
  speech('ALEXEI', ['When.']);
  speech('MARIA', ['Four hours ago. They have been', 'ringing for six minutes.']);
  blank();

  line('EXT. ROCK BANK - NIGHT');
  blank();
  line('The trawler is dark and low and has taken on a list she');
  line('will not come back from. OSIPOV and PETYA are shouting at');
  line('each other across four metres of deck.');
  blank();

  dual('OSIPOV', 'PETYA');
  dual('Cut it loose and get', 'It is bolted through');
  dual('to the rail.', 'the frames. I cannot');
  dual('Now, Petya.', 'cut a bolt with a knife.');
  blank();

  line('The sea takes the argument away from both of them.');
  blank();
  speech('OSIPOV', ['Petya.']);
  blank();
  line('Nobody answers him.');

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

/**
 * Render a locked shooting script with scene numbers in BOTH margins.
 *
 * The numbers are emitted as SEPARATE text objects from the heading, which is
 * what a real production exporter does — and is the entire point. Emitted as
 * part of the line run they would arrive as one string and the case would
 * never be tested. As three objects on one baseline they arrive as three
 * fragments, which is the defect the column model exists to handle:
 * `47  INT. WAR ROOM - NIGHT  47` otherwise becomes one line no rule matches.
 */
export async function renderShootingScriptPdf(outPath: string): Promise<void> {
  const doc = new PDFDocument(baseDocOptions());
  const stream = createWriteStream(outPath);
  doc.pipe(stream);
  doc.addPage({ size: 'LETTER', margin: 0 });
  doc.font('Courier').fontSize(12);

  let row = 0;
  const LINES = 55;
  /** Break to a new page rather than drawing off the foot of this one. */
  const ensureRoom = (needed: number): void => {
    if (row + needed <= LINES) return;
    doc.addPage({ size: 'LETTER', margin: 0 });
    doc.font('Courier').fontSize(12);
    row = 0;
  };
  const at = (text: string, col: number, r: number): void => {
    doc.text(text, LEFT_MARGIN + col * CHAR_WIDTH, TOP_MARGIN + r * LINE_HEIGHT, {
      lineBreak: false,
    });
  };
  /** Heading plus a number in each margin: three separate text objects. */
  // Real margins: the numbers sit OUTSIDE the 1.5in text block, at 0.75in and
  // 7.5in, which is where a production office prints them. An earlier version
  // put them four characters from the heading and the column split — correctly
  // — did not fire, because four advances is within the range a wide word gap
  // can reach.
  const NUM_LEFT = -10; // columns relative to the 1.5in margin => 0.5in
  const NUM_RIGHT = 60;
  const MARK = 63;
  const heading = (num: string, text: string, revised = false): void => {
    ensureRoom(5);
    row += 1;
    at(num, NUM_LEFT, row);
    at(text, 0, row);
    at(num, NUM_RIGHT, row);
    if (revised) at('*', MARK, row);
    row += 2;
  };
  const action = (text: string, revised = false): void => {
    ensureRoom(1);
    at(text, 0, row);
    if (revised) at('*', MARK, row);
    row += 1;
  };
  const speech = (who: string, said: string[], revised = false): void => {
    ensureRoom(said.length + 2);
    row += 1;
    at(who, 22, row);
    row += 1;
    for (const l of said) {
      at(l, 10, row);
      if (revised) at('*', MARK, row);
      row += 1;
    }
  };

  heading('10', 'INT. TRAWLER SVETLANA - WHEELHOUSE - NIGHT');
  action('Rain on glass, the wipers losing. OSIPOV keeps one hand');
  action('on the wheel and the other flat on the chart.');
  speech('OSIPOV', ['Sixteen miles and we turn for home.']);
  speech('PETYA', ['You said fourteen this morning.']);

  heading('11', 'EXT. TRAWLER SVETLANA - DECK - CONTINUOUS');
  action('PETYA works the winch in weather that has stopped being');
  action('weather and become a policy.');

  heading('12', 'INT. WAR ROOM - NIGHT');
  action('ALEXEI has the position pinned and does not like it.');
  speech('ALEXEI', ['A fishing boat does not fish there.']);

  heading('12A', 'INT. WAR ROOM - MAP ALCOVE - NIGHT', true);
  action('DUBROV has the alcove and the only working lamp.', true);
  speech('DUBROV', ['Whoever put a trawler on that bank', 'did it knowing we would count.'], true);

  heading('12B', 'INT. RADIO ROOM - NIGHT', true);
  action('SERGEI writes down a bearing, then writes it again.', true);

  heading('13', 'EXT. ROCK BANK - DAWN');
  action('Grey on grey. The trawler sits at anchor over water far');
  action('too deep for the nets she is carrying.');

  heading('46', 'INT. SUBMARINE B-59 - CONTROL ROOM - DAY');
  action('VIKTORIA reads the intercept twice and hands it back.');
  speech('YEVGENI', ['The trawler is directly above us.']);

  // The interesting one: three fragments whose centre is a single WORD, not a
  // heading. The scene-number rule must not require the middle fragment to
  // look like a slugline.
  heading('47', 'OMITTED');

  heading('48', 'INT. TRAWLER SVETLANA - HOLD - DAY', true);
  action('Ice, empty crates, and a steel case bolted to the frames.', true);
  speech('PETYA', ['Kapitan. What are we carrying.']);
  speech('OSIPOV', ['Fish.'], true);

  heading('49', 'EXT. ROCK BANK - DAY');
  action('The sea lifts once, from underneath.');

  // --- ABUTTING REVISION MARKS ----------------------------------------------
  // Everything above sets the mark in its own column, three characters clear
  // of the number, so it splits into its own fragment and the number parses
  // strictly. Plenty of templates do not: the mark is set hard against the
  // number and `50A*` arrives as ONE text run.
  //
  // Under a strict parse that fragment matches nothing, so the baseline is not
  // recognised as carrying a scene number at all — the scene loses its locked
  // number, and in a shooting script that is the number the whole schedule
  // hangs off. Hence the lenient parse, which keeps the residue.
  //
  // Its own page so the case is legible in --dump-lines, and because a revised
  // page is how these actually arrive: a coloured page dropped into a locked
  // script.
  doc.addPage({ size: 'LETTER', margin: 0 });
  doc.font('Courier').fontSize(12);
  row = 0;

  /** Number and mark as a SINGLE run in the right margin: `50A*`. */
  const headingAbuttingMark = (num: string, text: string, mark: string): void => {
    ensureRoom(5);
    row += 1;
    at(num, NUM_LEFT, row);
    at(text, 0, row);
    at(`${num}${mark}`, NUM_RIGHT, row);
    row += 2;
  };

  headingAbuttingMark('50', 'INT. SUBMARINE B-59 - TORPEDO ROOM - DAY', '*');
  action('The steel case from the trawler, open. Nobody touches it.');
  speech('YEVGENI', ['It is not fish.']);

  // Same case, different house style: a change bar rather than an asterisk.
  headingAbuttingMark('50A', 'INT. SUBMARINE B-59 - CONTROL ROOM - DAY', '|');
  action('VIKTORIA signs for it because somebody has to.');

  // A revised page still contains unrevised scenes. Without one the fixture
  // would prove only that we can find a mark, not that we can tell where it
  // stops.
  heading('51', 'EXT. ROCK BANK - DUSK');
  action('The trawler is gone. The water has closed over it.');

  // DISAGREEING MARGIN NUMBERS — a production-office typo on a revised page,
  // and the case that makes lines:dual-content-only load-bearing.
  //
  // Reconstruction refuses to read a scene number off a baseline whose two
  // margins disagree, and keeps all three fragments so the oddity stays
  // visible. What it must NOT do is conclude that three fragments on one
  // baseline means DUAL DIALOGUE: with the baseline grouped as three columns,
  // classification reads it positionally, the left number becomes the cue,
  // the heading becomes dialogue, and the scene disappears. Counting only
  // CONTENT fragments is what prevents that, and nothing tested it.
  //
  // The scene is reported with NO displayNumber. One of the two numbers is
  // wrong and we cannot tell which; inventing an answer here would put a wrong
  // locked number on a strip board.
  ensureRoom(4);
  row += 1;
  at('52', NUM_LEFT, row);
  at('INT. SUBMARINE B-59 - WARDROOM - NIGHT', 0, row);
  at('53', NUM_RIGHT, row);
  row += 2;
  action('The envelope is on the table and nobody has sat down.');

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

/**
 * An exporter that orphans the last word of every wrapped line.
 *
 * ANONYMISED FROM A REAL 124-PAGE SCRIPT. Every character and location is
 * invented; the GEOMETRY is copied exactly, because the geometry is the bug:
 *
 *   - A4, 595.92 x 842.88pt, not US Letter
 *   - 9.75pt type on 17.25pt leading, not Courier 12
 *   - body/action margin at x 189.3, dialogue 249, parenthetical 276,
 *     character 318 — nothing near the 1.5in a US template uses
 *   - THE QUIRK: the last word of each wrapped body line is emitted on the
 *     NEXT baseline at x 101.2, the frame's left edge, ~88pt left of the body
 *     margin. Real body text at a fake position.
 *   - orphans to body lines ~0.43, matching the source
 *   - `CUT TO:` split across two baselines: `CUT` flush right at x 500.4, then
 *     `TO:` alone at x 101.2 on the line below
 *
 * What it cost: the orphan column, being LEFTMOST, took the action role
 * unopposed, and all 84 scene headings then failed atActionMargin. The parser
 * returned ONE scene for 124 pages.
 */
export async function renderOrphanedWrapPdf(outPath: string): Promise<void> {
  const A4_WIDTH = 595.92;
  const A4_HEIGHT = 842.88;
  const LEADING = 17.25;
  const SIZE = 9.75;
  const FRAME_LEFT = 101.2;
  const BODY = 189.3;
  const DIALOGUE = 249.0;
  const PAREN = 276.0;
  const CHARACTER = 318.0;
  const CUT_RIGHT = 500.4;
  const TOP = 68.2;
  const LINES_PER_PAGE = 42;

  const doc = new PDFDocument({ ...baseDocOptions(), size: [A4_WIDTH, A4_HEIGHT] });
  const stream = createWriteStream(outPath);
  doc.pipe(stream);

  let row = 0;
  const newPage = (): void => {
    doc.addPage({ size: [A4_WIDTH, A4_HEIGHT], margin: 0 });
    doc.font('Courier').fontSize(SIZE);
    row = 0;
  };
  newPage();
  const at = (text: string, x: number): void => {
    doc.text(text, x, TOP + row * LEADING, { lineBreak: false });
    row += 1;
    if (row >= LINES_PER_PAGE) newPage();
  };
  const blank = (): void => {
    row += 1;
    if (row >= LINES_PER_PAGE) newPage();
  };

  /**
   * Body prose with the exporter's quirk: the final word of each line is
   * emitted alone on the following baseline at the frame's left edge.
   */
  const prose = (lines: [string, string][]): void => {
    for (const [head, orphan] of lines) {
      at(head, BODY);
      at(orphan, FRAME_LEFT);
    }
  };
  const heading = (text: string): void => {
    blank();
    at(text, BODY);
    blank();
  };
  const speech = (who: string, said: string[], paren?: string): void => {
    at(who, CHARACTER);
    if (paren !== undefined) at(paren, PAREN);
    for (const l of said) at(l, DIALOGUE);
    blank();
  };
  /** `CUT TO:` as the exporter emits it — two words, two baselines. */
  const cutTo = (): void => {
    at('CUT', CUT_RIGHT);
    at('TO:', FRAME_LEFT);
    blank();
  };

  heading('EXT. HARBOUR ROAD - NIGHT');
  prose([
    ['Rain comes off the water in sheets and the road has given up', 'pretending'],
    ['to drain. MARLOWE walks the centre line because the verges are', 'gone'],
  ]);
  at('under an inch of standing water.', BODY);
  blank();
  speech('MARLOWE', ['Sixteen years and it has never come up this far.']);
  cutTo();

  heading('INT. HARBOUR OFFICE - NIGHT');
  prose([
    ['A counter, a ledger, and a lamp that has been left on since the', 'morning'],
    ['shift. TEALE has the tide tables open at a page nobody has', 'needed'],
  ]);
  at('in eleven years.', BODY);
  blank();
  speech('TEALE', ['It is not the rain doing this.'], '(not looking up)');
  speech('MARLOWE', ['Then what is.']);
  cutTo();

  heading('EXT. SEA WALL - DAWN');
  prose([
    ['Grey light on grey water. The wall holds, which surprises', 'everybody'],
    ['who has been awake to watch it, and TEALE has been awake to', 'watch'],
  ]);
  at('all of it.', BODY);
  blank();
  speech('TEALE', ['Somebody built this properly once.']);
  cutTo();

  heading('INT. HARBOUR OFFICE - DAY');
  prose([
    ['The lamp is off. The ledger is closed. MARLOWE signs the page', 'because'],
    ['somebody has to sign it and the somebody is never the one who', 'wanted'],
  ]);
  at('the job.', BODY);
  blank();
  speech('MARLOWE', ['Put the date on it as well.']);

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

/**
 * A LOCKED SHOOTING SCRIPT whose exporter flattens the scene number and the
 * heading into ONE run beginning at the number's position.
 *
 * ANONYMISED FROM A REAL 85-PAGE SCRIPT. Every character and location is
 * invented; the GEOMETRY is copied exactly, because the geometry is the bug:
 *
 *   - US Letter, 612 x 792pt, Courier 12 on 12pt leading
 *   - action margin x 108, dialogue 180, character 252 — an ordinary template
 *   - THE QUIRK: every numbered heading is a SINGLE text run starting at
 *     x 54 — the scene number's column, 54pt LEFT of the action margin —
 *     rather than a number object at 54 and a heading object at 108. The
 *     parser already handles the two-object form; this is the same standard
 *     layout in its other common shape.
 *   - a handful of headings emitted the ordinary way, at x 108, because real
 *     scripts are not consistent
 *
 * What it cost: 104 of 113 headings sat at x 54 and failed the candidacy
 * predicate, which was phrased as "at the action margin". intext counted 9
 * candidates instead of 113, the density gate then rejected the style, no
 * style survived profiling, and an 85-page feature came back as ONE scene —
 * while the histogram showed a 105-line peak at x 54 labelled 'mixed' with no
 * role and no reason.
 *
 * This fixture guards BOTH halves of the fix: the candidacy predicate stated
 * as "outside the body text block", and the heading-column role assignment
 * that stops the peak being discarded.
 */
export async function renderLeftMarginNumberedPdf(outPath: string): Promise<void> {
  const WIDTH = 612;
  const HEIGHT = 792;
  const LEADING = 12;
  const SIZE = 12;
  /** The scene number's column. Headings start HERE, not at the body margin. */
  const NUMBER_X = 54;
  const ACTION = 108;
  const DIALOGUE = 180;
  const CHARACTER = 252;
  const TOP = 72;
  const LINES_PER_PAGE = 55;

  const doc = new PDFDocument({ ...baseDocOptions(), size: [WIDTH, HEIGHT] });
  const stream = createWriteStream(outPath);
  doc.pipe(stream);

  let row = 0;
  const newPage = (): void => {
    doc.addPage({ size: [WIDTH, HEIGHT], margin: 0 });
    doc.font('Courier').fontSize(SIZE);
    row = 0;
  };
  newPage();
  const at = (text: string, x: number): void => {
    doc.text(text, x, TOP + row * LEADING, { lineBreak: false });
    row += 1;
    if (row >= LINES_PER_PAGE) newPage();
  };
  const blank = (): void => {
    row += 1;
    if (row >= LINES_PER_PAGE) newPage();
  };

  /** Number and heading as ONE run, starting in the number's column. */
  const numbered = (n: number, text: string): void => {
    blank();
    at(`${n} ${text}`, NUMBER_X);
    blank();
  };
  /** The ordinary shape, at the body margin. Real scripts mix the two. */
  const plain = (text: string): void => {
    blank();
    at(text, ACTION);
    blank();
  };
  const action = (lines: string[]): void => {
    for (const l of lines) at(l, ACTION);
    blank();
  };
  const speech = (who: string, said: string[]): void => {
    at(who, CHARACTER);
    for (const l of said) at(l, DIALOGUE);
    blank();
  };

  /**
   * PROPORTIONS COPIED FROM THE SOURCE, not invented.
   *
   * The real document runs 105 heading lines against 847 action and 1470
   * dialogue — the heading column is 3% of measured lines. A fixture with five
   * headings and two lines of prose each inverts that: the heading column wins
   * the action role on character mass, `heading` never resolves, and the guard
   * this fixture exists for is not exercised at all. First draft did exactly
   * that. The ratio is part of the geometry.
   */
  const PROSE = [
    'Rain against the glass. MARGUERITE reads a manifest she has read twice',
    'already and sets it down without turning the page. The radiator knocks',
    'twice and gives up. Outside, a gull walks the length of the sill and',
    'looks in at her with an expression she decides not to interpret.',
    'She writes a number in the margin, crosses it out, writes it again.',
    'The clock over the door has been eleven minutes slow since the spring.',
  ];
  const MORE = [
    'The lamp turns. Salt has got into the hinges and into the paint and',
    'into the pages of the log, which swell and will not lie flat.',
    'A bicycle leans against the wall where nobody leaves a bicycle.',
    'Somewhere below, water moves against stone in no particular hurry.',
  ];

  const scene = (n: number | null, heading: string, who: string, said: string[]) => {
    if (n === null) plain(heading);
    else numbered(n, heading);
    action(PROSE);
    speech(who, said);
    action(MORE);
  };

  // One ordinary heading at the body margin, because real scripts are not
  // consistent — and because the fix must not depend on every heading being
  // in the number column.
  scene(null, 'INT. HARBOUR OFFICE - DAY', 'MARGUERITE',
    ['The barge was never logged out.', 'Not on any night I worked.']);
  scene(2, 'EXT. QUAY - DAY', 'OSIPOV',
    ['Then somebody logged it back in.', 'That is worse.']);
  scene(3, 'INT. HARBOUR OFFICE - LATER', 'MARGUERITE',
    ['I want the night book.', 'All of it, not the pages you like.']);
  scene(4, 'EXT. LIGHTHOUSE ROAD - DUSK', 'OSIPOV',
    ['Nobody rides out here after dark.']);
  scene(5, 'INT. LIGHTHOUSE - NIGHT', 'MARGUERITE',
    ['Somebody did.', 'And they came back without the bicycle.']);
  scene(6, 'EXT. LIGHTHOUSE - NIGHT', 'OSIPOV',
    ['The lamp was off for nineteen minutes.']);
  scene(7, 'INT. HARBOUR OFFICE - DAWN', 'MARGUERITE',
    ['Nineteen minutes is a crossing.']);

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });
}

/**
 * A4 AT 17.25pt LEADING, WITH SCENES LONG ENOUGH TO MEASURE.
 *
 * ANONYMISED. Every character and location is invented; the GEOMETRY is copied
 * from a real A4 export, because the geometry is the whole point:
 *
 *   - A4, 595.92 x 842.88pt, not US Letter
 *   - 9.75pt type on 17.25pt leading — 42 lines to a page, not 55
 *
 * ── WHY THIS EXISTS WHEN pdf-orphaned-wraps ALREADY HAS THIS PAPER ──
 *
 * Because that one cannot test what this one tests. Eighths are compared with
 * a tolerance of +/- 1, and on a scene of one or two eighths a 31% error in
 * the denominator rounds away entirely. Measured: forcing the wrong page size
 * across the whole corpus failed exactly ONE fixture, the only one whose
 * scenes run to 9, 5 and 6 eighths. `pdf-standard`'s run 2, 1, 1, 2 and it
 * passed while being measured against a page it was never printed on.
 *
 * A short-scene fixture cannot catch a denominator error however carefully its
 * expectation is written. So the scenes here are authored long — 45 printed
 * lines is the floor at which the two denominators differ by more than the
 * tolerance, and these run well past it.
 *
 * ── AND WHY IT REPORTS ITS OWN GEOMETRY ──
 *
 * The expected eighths for this fixture are derived from what was RENDERED —
 * the page height, the leading, and the rows each scene was authored to
 * occupy — never from what the parser reads back. An expectation taken from
 * the code under test asserts only that the code agrees with itself.
 *
 * So this returns the occupied-row spans it drew, and the generator prints
 * them. The number in `expected/` comes from that side of the round trip.
 */
export interface RenderedSceneExtent {
  slug: string;
  /** Per page touched: the first and last row index this scene drew on it. */
  spans: { page: number; firstRow: number; lastRow: number }[];
}

export async function renderA4LongScenesPdf(
  outPath: string,
): Promise<{ scenes: RenderedSceneExtent[]; pageCount: number }> {
  const A4_WIDTH = 595.92;
  const A4_HEIGHT = 842.88;
  const LEADING = 17.25;
  const SIZE = 9.75;
  const BODY = 189.3;
  const DIALOGUE = 249.0;
  const CHARACTER = 318.0;
  const TOP = 68.2;
  const LINES_PER_PAGE = 42;

  const doc = new PDFDocument({ ...baseDocOptions(), size: [A4_WIDTH, A4_HEIGHT] });
  const stream = createWriteStream(outPath);
  doc.pipe(stream);

  let page = 0;
  let row = 0;
  const newPage = (): void => {
    doc.addPage({ size: [A4_WIDTH, A4_HEIGHT], margin: 0 });
    doc.font('Courier').fontSize(SIZE);
    page += 1;
    row = 0;
  };
  newPage();

  /** Rows actually DRAWN on, per page, for the scene being written. */
  let current: RenderedSceneExtent | null = null;
  const extents: RenderedSceneExtent[] = [];

  const note = (): void => {
    if (current === null) return;
    const last = current.spans[current.spans.length - 1];
    if (last !== undefined && last.page === page) last.lastRow = row;
    else current.spans.push({ page, firstRow: row, lastRow: row });
  };

  const at = (text: string, x: number): void => {
    doc.text(text, x, TOP + row * LEADING, { lineBreak: false });
    note();
    row += 1;
    if (row >= LINES_PER_PAGE) newPage();
  };
  const blank = (): void => {
    row += 1;
    if (row >= LINES_PER_PAGE) newPage();
  };

  const heading = (slug: string): void => {
    blank();
    current = { slug, spans: [] };
    extents.push(current);
    at(slug, BODY);
    blank();
  };
  const action = (lines: string[]): void => {
    for (const line of lines) at(line, BODY);
    blank();
  };
  const speech = (cue: string, lines: string[]): void => {
    at(cue, CHARACTER);
    for (const line of lines) at(line, DIALOGUE);
    blank();
  };

  /** Filler that reads like blocking, so the fixture is a screenplay. */
  const beat = (n: number, seed: string): string[] =>
    Array.from({ length: n }, (_, i) => `${seed} The line holds for a count of ${i + 1}.`);

  heading('INT. TELEGRAPH OFFICE - NIGHT');
  action(beat(9, 'VESNA sets the key down.'));
  speech('VESNA', ['Nothing has come through since the second watch.']);
  action(beat(9, 'She checks the tape.'));
  speech('DRAGUTIN MILOSAVLJEVIC', ['Then we wait until it does.']);
  action(beat(10, 'The room settles.'));
  speech('VESNA', ['We waited last night as well.']);
  action(beat(9, 'The lamp gutters and steadies.'));

  heading('EXT. RAIL YARD - DAWN');
  action(beat(11, 'Frost on the couplings.'));
  speech('DRAGUTIN MILOSAVLJEVIC', ['Count them again.']);
  action(beat(12, 'A whistle somewhere behind the sheds.'));
  speech('VESNA', ['Eleven, the same as before.']);
  action(beat(11, 'Nobody moves to the platform.'));

  // MORNING, not LATER: a relative time is unresolvable by design and would
  // add a warning this fixture is not about.
  heading('INT. TELEGRAPH OFFICE - MORNING');
  action(beat(12, 'The tape has run out.'));
  speech('VESNA', ['It stopped at the fourth line.']);
  action(beat(12, 'She threads a fresh reel.'));
  speech('DRAGUTIN MILOSAVLJEVIC', ['Read me the fourth line.']);
  action(beat(11, 'The key stays silent.'));

  heading('EXT. RIVER ROAD - DAY');
  action(beat(14, 'The road runs flat beside the water.'));
  speech('VESNA', ['They will have gone by the bridge.']);
  action(beat(15, 'A cart track, and nothing on it.'));

  doc.end();
  await new Promise<void>((resolve, reject) => {
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });

  // pageCount is a property of the ARTEFACT, not of the parse — the corpus
  // rules name it as the one figure legitimately authored from this side.
  return { scenes: extents, pageCount: page };
}
