/**
 * THE BREAKDOWN SENT FOR APPROVAL, AS A PDF FILE — what goes on the pages (0233).
 *
 * Sir, 18 December 2026: the analysis comes out as a proper document, is saved,
 * and goes to the director for approval. The director opens it on a phone from
 * a chat app, where "print this page" is several taps away or not there at
 * all, so the version is also a real PDF file, made by the server
 * (lib/approval-pdf-render.ts) and downloaded from the document's own page.
 *
 * Pure: this turns the version the page reads (`OneVersion` and its frozen
 * document) into paragraphs and table cells. It decides no wording of its own
 * where the page already has one — every sentence comes from the helper the
 * HTML document prints (lib/breakdown-approval.ts, lib/format.ts,
 * lib/breakdown-export.tsx, lib/breakdown-sheet-words.ts), so the page and the
 * file cannot describe one version two ways.
 *
 * ── THE RULES THE PAGE KEEPS, KEPT HERE ──
 *
 *   - A scene or page number we counted is marked `(our count)` EVERYWHERE it
 *     is printed: the Scene cell, the Pages cell, "continues from scene", and
 *     the list of changes. A spec script prints none, so on one every label is.
 *   - Nothing the parser read is called a model's work. Only a costume brief
 *     and a garment list carry the language-model mark, on the row.
 *   - The decision is printed as recorded, WITH THE TIME OF THE DOWNLOAD: a
 *     file outlives the moment it was made, and "Waiting" on a copy saved last
 *     week says nothing about today.
 */
import { NO_NUMBER, OUR_COUNT_MARK, numbersAnyScene, paperSceneNumber, sceneOriginLabel, utcDateTime } from './format';
import { MODEL_BRIEF, MODEL_GARMENTS, eighthsLabel, garmentParts, storyDayLabel } from './breakdown-export';
import {
  LINK_ONLY_LISTED, NOBODY_RECORDED, changeLines, decisionLine, newestDecision, provenanceGroups, recipientEntries, stateWords,
  type ApprovalState, type FrozenBreakdown, type FrozenScene, type OneVersion,
} from './breakdown-approval';
import { LEGEND, LEGEND_ASSUMED, breakdownCaveats, headingFractionWords } from './breakdown-sheet-words';
import { correctedSentence, scriptTimeWords, shownIntExt, shownLocation, shownTime } from './heading-correction';
import { SAMPLE_NOTE } from '../components/SamplePrintNote';

/**
 * What a stretch of text is, never how it looks: the renderer decides the look.
 *   text     the body
 *   strong   the body, bold (a scene's label, a garment, a caveat's claim)
 *   name     a character on a costume, set in capitals
 *   small    secondary text (a brief, a question)
 *   mark     a provenance word: (our count), (script), the eighths, a carried time
 *   soft     a provenance word that is a guess: an assumed or person-set day, the model mark
 *   unset    an absence said in words: "no speaking cast", "not described", a dash
 */
export type PdfRole = 'text' | 'strong' | 'name' | 'small' | 'mark' | 'soft' | 'unset';
export interface PdfSpan { text: string; role: PdfRole }
/** A paragraph: spans laid out together. `bullet` hangs a bullet; `rule` sets it off with a rule on its left (a question). */
export interface PdfParagraph { spans: PdfSpan[]; bullet?: boolean; rule?: boolean }

export interface PdfColumn { key: string; title: string; mark: string | null; /** Its share of the table's width. */ weight: number }
export interface PdfRow {
  /** The scene's derived key: rows are told apart by identity, never by position. */
  key: string;
  /** How the row is named when it continues onto another page. */
  label: string;
  cells: PdfParagraph[][];
}

export interface ApprovalPdfModel {
  /** What the file is saved as: in full, and the ASCII form for old browsers (approvalPdfFileName). */
  fileName: { full: string; ascii: string };
  /** The PDF's own title (what a viewer shows instead of the file name). */
  title: string;
  author: string;
  /** Printed at the top of every page. */
  running: { left: string; right: string };
  /** Printed at the foot of every page, beside "Page x of y". */
  footer: string;
  cover: {
    letterhead: string;
    sample: PdfParagraph | null;
    heading: string;
    production: string;
    facts: { label: string; value: PdfParagraph }[];
    decision: { state: ApprovalState; headline: string; paragraphs: PdfParagraph[] };
    notes: PdfParagraph[];
  };
  sections: { key: string; title: string; paragraphs: PdfParagraph[] }[];
  table: { columns: PdfColumn[]; rows: PdfRow[] };
}

const p = (...spans: PdfSpan[]): PdfParagraph => ({ spans });
const t = (text: string, role: PdfRole = 'text'): PdfSpan => ({ text, role });

/** Characters a file name may not hold on Windows, macOS or a phone, and control characters. */
const UNSAFE_IN_NAME = /[\\/:*?"<>|\u0000-\u001f\u007f]+/g;

/**
 * `<Production> - Costume breakdown v2 - 2026-12-20.pdf`: the production, the version and the day it was sent, which
 * together name one version and sort beside its siblings in a folder. The ASCII form is for the old `filename=`
 * parameter, which cannot carry Devanagari: a title with no Latin letters is left out of it rather than mangled.
 */
export function approvalPdfFileName(projectTitle: string, version: number, sentAt: string): { full: string; ascii: string } {
  const day = sentAt.slice(0, 10);
  const clean = (s: string): string => s.replace(UNSAFE_IN_NAME, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  let title = clean(projectTitle);
  const graphemes = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(title)].map((g) => g.segment);
  if (graphemes.length > 80) title = `${graphemes.slice(0, 80).join('').trim()}…`;
  const tail = `Costume breakdown v${version} - ${day}.pdf`;
  const full = title === '' ? tail : `${title} - ${tail}`;
  const asciiTitle = clean(title.replace(/[^\x20-\x7e]+/g, ' '));
  const ascii = /[A-Za-z0-9]/.test(asciiTitle) ? `${asciiTitle} - ${tail}` : tail;
  return { full, ascii };
}

/** `attachment; filename="…"; filename*=UTF-8''…` (RFC 6266 and RFC 5987): every browser gets a name it can show. */
export function contentDisposition(name: { full: string; ascii: string }, disposition: 'attachment' | 'inline' = 'attachment'): string {
  const ascii = name.ascii.replace(/["\\]/g, '');
  const encoded = encodeURIComponent(name.full).replace(/['()*]/g, (c) => `%${(c.codePointAt(0) ?? 0).toString(16).toUpperCase()}`);
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** The scene's own cell: its number (marked when it is ours), how it was made, OMITTED. */
function sceneCell(scene: FrozenScene, numbered: boolean): PdfParagraph[] {
  const paper = paperSceneNumber(scene, numbered);
  const out: PdfParagraph[] = [p(t(paper.text, paper.text === NO_NUMBER ? 'unset' : 'strong'))];
  if (paper.mark !== null) out.push(p(t(paper.mark, 'mark')));
  const origin = sceneOriginLabel(scene.key);
  if (origin !== null) out.push(p(t(`(${origin})`, 'mark')));
  if (scene.omitted) out.push(p(t('OMITTED', 'mark')));
  return out;
}

/** How the row is named when it runs onto a second page: the same label, mark included. */
function sceneLabel(scene: FrozenScene, numbered: boolean): string {
  const paper = paperSceneNumber(scene, numbered);
  return paper.mark === null ? `Scene ${paper.text}` : `Scene ${paper.text} ${paper.mark}`;
}

function costumeCell(scene: FrozenScene, numbered: boolean): PdfParagraph[] {
  const out: PdfParagraph[] = [];
  if (scene.costumes.length === 0) out.push(p(t('not described', 'unset')));
  for (const costume of scene.costumes) {
    out.push(p(t(costume.character.toUpperCase(), 'name'), t(`  costume ${costume.ordinal} of ${costume.ofTotal}`, 'mark')));
    if (costume.question !== null) {
      out.push({
        spans: [t(`worn from day ${costume.question.fromDay} to day ${costume.question.toDay} — check${costume.question.boundary === 'exposed' ? ', and the day boundary itself is unconfirmed' : ''}`, 'small')],
        rule: true,
      });
    }
    if (!costume.isFirstScene) {
      // MARKED, like the Scene cell on the same row: on a spec script this number is our count.
      const first = paperSceneNumber({ identifier: costume.firstSceneIdentifier, identifierFrom: costume.firstSceneFrom }, numbered);
      out.push(p(t(`continues from scene ${first.text}`, 'unset'), ...(first.mark === null ? [] : [t(` ${first.mark}`, 'mark')])));
    } else if (!costume.described) {
      out.push(p(t('no outfit recorded', 'unset')));
    } else {
      // One paragraph, garments run on with semicolons: on paper a list a line each made 117 scenes sixty pages.
      // The list opens with the model mark, as the page's does, so no copy of it can lose the mark.
      const spans: PdfSpan[] = [t(`(${MODEL_GARMENTS})`, 'soft')];
      costume.garments.forEach((garment, g) => {
        const parts = garmentParts(garment);
        spans.push(t(g === 0 ? ' ' : '; '), t(parts.item, 'strong'));
        for (const a of parts.attributes) spans.push(t(` ${a.word}`, a.from === 'script' ? 'strong' : 'text'), t(` (${a.from})`, 'mark'));
        for (const state of parts.states) spans.push(t(` ${state}`), t(' (state)', 'mark'));
      });
      out.push({ spans });
    }
  }
  if (scene.brief !== null) {
    // Marked on the row: a photocopied page 7 has no cover, and a brief is a model's text, not the script's.
    out.push(p(t(`${MODEL_BRIEF}:`, 'soft')), p(t(scene.brief, 'small')));
  } else if (!scene.analysed) {
    out.push(p(t('not analysed', 'unset')));
  }
  return out;
}

/** Tagged elements in one column: one paragraph per category the scene has, in the vocabulary's order; a dash for none. */
function elementsCell(scene: FrozenScene, categories: FrozenBreakdown['elementCategories']): PdfParagraph[] {
  const out: PdfParagraph[] = [];
  for (const c of categories) {
    const items = scene.elements.find((g) => g.category === c.key)?.items ?? [];
    if (items.length > 0) out.push(p(t(`${c.label}: `, 'strong'), t(items.map((i) => i.text).join('; '))));
  }
  return out.length === 0 ? [p(t('—', 'unset'))] : out;
}

function row(scene: FrozenScene, doc: FrozenBreakdown, numbered: boolean): PdfRow {
  const day = storyDayLabel(scene.storyDay);
  /* A heading fact a person corrected prints the corrected value and, beneath it, the mark in words with what the
     script says — paper has no tooltip. The frozen version carries the correction beside the script's fields. */
  const side = shownIntExt(scene);
  const place = shownLocation(scene);
  const when = shownTime(scene);
  const location: PdfParagraph[] = [p(place.value === null ? t('—', 'unset') : t(place.value))];
  if (place.corrected) location.push(p(t(correctedSentence(place.script), 'mark')));
  if (when.corrected) {
    location.push(p(t(when.value ?? '', 'small')));
    location.push(p(t(correctedSentence(scriptTimeWords(scene)), 'mark')));
  } else if (scene.timeOfDayRaw !== null) {
    location.push(p(t(scene.timeOfDayRaw, 'small')));
    if (scene.timeOfDayInherited) location.push(p(t('(carried forward)', 'mark')));
  }
  const storyDay: PdfParagraph[] = day === null
    ? [p(t('no time signal', 'unset'))]
    : [
      p(t(day.day)),
      p(t(day.provenance, scene.storyDay?.provenance === 'observed' ? 'mark' : 'soft')),
      ...((scene.storyDay?.openTransitions ?? 0) > 0 ? [{ spans: [t('night to night unexamined — may be more than one day', 'small')], rule: true }] : []),
    ];
  const pages: PdfParagraph[] = [p(t(scene.printedPageStart ?? String(scene.pageStart)))];
  if (scene.pageFrom === 'physical') pages.push(p(t(OUR_COUNT_MARK, 'mark')));
  pages.push(p(t(eighthsLabel(scene.eighths), 'mark')));
  const cells: PdfParagraph[][] = [
    sceneCell(scene, numbered),
    side.corrected
      ? [p(t(side.value ?? '')), p(t(correctedSentence(side.script), 'mark'))]
      : [p(scene.intExt === null ? t('—', 'unset') : t(scene.intExt))],
    location,
    storyDay,
    pages,
    [p(scene.cast.length === 0 ? t('no speaking cast', 'unset') : t(scene.cast.map((c) => c.name).join(', ')))],
  ];
  if (doc.elementCategories.length > 0) cells.push(elementsCell(scene, doc.elementCategories));
  cells.push(costumeCell(scene, numbered));
  return { key: scene.key, label: sceneLabel(scene, numbered), cells };
}

/** The table's columns: the HTML sheet's, with tagged elements gathered into one column so the page keeps its width. */
function columns(doc: FrozenBreakdown): PdfColumn[] {
  const tagged = doc.elementCategories.length > 0;
  // Widths in points on the 770-point line: the costume column, the one with most to say, takes what is left.
  return [
    { key: 'scene', title: 'Scene', mark: null, weight: 46 },
    { key: 'ie', title: 'I/E', mark: null, weight: 28 },
    { key: 'location', title: 'Location', mark: null, weight: tagged ? 104 : 118 },
    { key: 'day', title: 'Story day', mark: null, weight: 58 },
    { key: 'pages', title: 'Pages', mark: null, weight: 44 },
    { key: 'cast', title: 'Cast', mark: null, weight: tagged ? 100 : 112 },
    ...(tagged ? [{ key: 'elements', title: 'Elements', mark: '(tagged)', weight: 92 }] : []),
    { key: 'costume', title: 'Costume', mark: null, weight: tagged ? 298 : 364 },
  ];
}

/**
 * The whole document, from the version as the page reads it. `downloadedAt` is when this copy is made: the
 * decision is printed as it stood then, and says so.
 */
export function approvalPdfModel(one: OneVersion, doc: FrozenBreakdown, downloadedAt: string): ApprovalPdfModel {
  const { summary } = one;
  const numbered = numbersAnyScene(doc.scenes);
  const latest = newestDecision(summary.decisions);
  const state = stateWords(summary.state);
  const name = approvalPdfFileName(doc.projectTitle, summary.version, summary.sentAt);

  const recipients = recipientEntries(summary);
  const to = recipients.length === 0 ? NOBODY_RECORDED : recipients.map((r) => r.text).join('; ') + (one.viewer === 'link' ? LINK_ONLY_LISTED : '');
  const fraction = headingFractionWords(doc.headingsTimed);

  const decisionParagraphs: PdfParagraph[] = [];
  const ordered = [...summary.decisions].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (latest === null) decisionParagraphs.push(p(t('Nobody has decided on this version yet.')));
  for (const d of ordered) {
    decisionParagraphs.push({ spans: [t(decisionLine(d)), ...(d.comment === null ? [] : [t(`: “${d.comment}”`)])], bullet: ordered.length > 1 });
  }
  if (summary.newer !== null) {
    decisionParagraphs.push(p(t('A newer version has been sent: ', 'strong'), t(`version ${summary.newer.version}. This one is kept as it was and can no longer be decided.`)));
  } else {
    decisionParagraphs.push(p(t('The director decides on the approval page this file was downloaded from — Approve this breakdown, or Request changes with a comment saying what — and the decision is recorded there with their name and the time.', 'small')));
  }
  decisionParagraphs.push(p(t(`This copy shows the decision as it stood when it was downloaded, ${utcDateTime(downloadedAt)}.`, 'small')));

  const notes: PdfParagraph[] = [];
  if (summary.message !== null) notes.push(p(t(`Message from ${summary.sentBy.name}: `, 'strong'), t(`“${summary.message}”`)));

  const sections: ApprovalPdfModel['sections'] = [];
  const changes: PdfParagraph[] = [];
  if (one.previous === null) {
    changes.push(p(t('This is the first version of this production’s breakdown sent for approval.')));
  } else if (one.changesSincePrevious === null) {
    changes.push(p(t(`Version ${one.previous.version} was saved in another format, so the two are not compared here.`)));
  } else {
    const lines = changeLines(one.changesSincePrevious, numbered);
    changes.push(p(t(lines.length === 0
      ? `No scene changed: all ${one.changesSincePrevious.unchanged} scenes read as they did in version ${one.previous.version}.`
      : `${lines.length} of ${doc.scenes.length + one.changesSincePrevious.removed.length} scenes differ from version ${one.previous.version}; ${one.changesSincePrevious.unchanged} are as they were. Scenes are matched by their identity, never by their place in the list.`)));
    for (const l of lines) changes.push({ spans: [t(l.text)], bullet: true });
  }
  sections.push({ key: 'changes', title: one.previous === null ? 'The first version sent' : `Changes since version ${one.previous.version}`, paragraphs: changes });

  if (one.provenance !== null) {
    const made: PdfParagraph[] = [];
    for (const g of provenanceGroups(one.provenance)) {
      made.push(p(t(g.title, 'strong')));
      for (const line of g.lines) made.push({ spans: [t(line)], bullet: true });
    }
    sections.push({ key: 'made', title: 'How this breakdown was made', paragraphs: made });
  }
  sections.push({
    key: 'caveats', title: 'What this sheet does not carry',
    paragraphs: breakdownCaveats(doc, 'one column').map((c) => ({ spans: [t(c.strong, 'strong'), t(c.rest)], bullet: true })),
  });
  sections.push({
    key: 'legend', title: 'The marks on the rows',
    paragraphs: [
      ...LEGEND.map((l) => ({ spans: [t(l.example, l.kind === 'script' ? 'strong' : 'text'), t(` (${l.kind})`, 'mark'), t(` — ${l.meaning}`)], bullet: true })),
      // Only where a row carries the mark: a legend line for a mark nobody will meet is noise.
      ...(doc.scenes.some((s) => paperSceneNumber(s, numbered).mark !== null || s.pageFrom === 'physical'
        || s.costumes.some((c) => paperSceneNumber({ identifier: c.firstSceneIdentifier, identifierFrom: c.firstSceneFrom }, numbered).mark !== null))
        ? [{ spans: [t(OUR_COUNT_MARK, 'mark'), t(' — a scene or page number we counted, because the script prints none there')], bullet: true }]
        : []),
      ...(doc.scenes.some((s) => s.storyDay !== null) ? [{ spans: [t(LEGEND_ASSUMED.word, 'soft'), t(` — ${LEGEND_ASSUMED.meaning}`)], bullet: true }] : []),
    ],
  });

  return {
    fileName: name,
    title: `${doc.projectTitle} — costume breakdown, version ${summary.version}`,
    author: doc.studioName,
    running: { left: `${doc.studioName} · ${doc.projectTitle}`, right: `Costume breakdown · version ${summary.version} · ${state}` },
    footer: `Version ${summary.version}, as sent on ${utcDateTime(summary.sentAt)}. Later changes to the script or to Scene Studio do not change this version; a new one is sent instead.`,
    cover: {
      letterhead: doc.studioName,
      sample: doc.sample ? p(t(SAMPLE_NOTE.strong, 'strong'), t(SAMPLE_NOTE.rest)) : null,
      heading: 'Costume breakdown — for approval',
      production: doc.projectTitle,
      facts: [
        { label: 'Version', value: p(t(String(summary.version))) },
        { label: 'Sent', value: p(t(`${utcDateTime(summary.sentAt)} by ${summary.sentBy.name}`)) },
        { label: 'To', value: p(t(to)) },
        { label: 'Script', value: p(t(`${doc.scriptFilename ?? 'untitled script'}${summary.scriptDeleted ? ' — since deleted; this version keeps what was sent' : ''}`)) },
        { label: 'Scenes', value: p(t(String(doc.scenes.length))) },
        {
          label: 'Story days',
          value: p(
            t(doc.storyDayCount === null ? 'none — the script never stated a time' : String(doc.storyDayCount)),
            t(`${fraction.printed}${fraction.unresolved ?? ''}`, 'small'),
          ),
        },
        { label: 'Page count basis', value: p(t(doc.allEighthsMeasured ? 'eighths measured from the document' : 'eighths ESTIMATED from line counts on at least one scene')) },
        { label: 'Read', value: p(t(`${utcDateTime(doc.builtAt)} · parser ${doc.parserVersion ?? 'unknown'}`)) },
      ],
      decision: { state: summary.state, headline: state, paragraphs: decisionParagraphs },
      notes,
    },
    sections,
    table: { columns: columns(doc), rows: doc.scenes.map((s) => row(s, doc, numbered)) },
  };
}

/** Every word the model puts on paper, in order: what a test reads to check a claim is made, or never made. */
export function modelText(model: ApprovalPdfModel): string {
  const para = (x: PdfParagraph): string => x.spans.map((s) => s.text).join('');
  return [
    model.running.left, model.running.right, model.footer,
    model.cover.letterhead, model.cover.sample === null ? '' : para(model.cover.sample), model.cover.heading, model.cover.production,
    ...model.cover.facts.map((f) => `${f.label}: ${para(f.value)}`),
    model.cover.decision.headline, ...model.cover.decision.paragraphs.map(para), ...model.cover.notes.map(para),
    ...model.sections.flatMap((s) => [s.title, ...s.paragraphs.map(para)]),
    ...model.table.columns.map((c) => `${c.title}${c.mark === null ? '' : ` ${c.mark}`}`),
    ...model.table.rows.flatMap((r) => r.cells.flatMap((c) => c.map(para))),
  ].join('\n');
}
