/**
 * TEXT INTO LINES FOR A SERVER-MADE PDF — which typeface each stretch of text
 * prints in, and where the lines break. Pure: the widths come from a `measure`
 * the caller passes, so this is tested without a PDF library.
 *
 * ── A TYPEFACE PER SCRIPT, CHOSEN PER CLUSTER ──
 *
 * One cue can hold two scripts (a Bengali name with `(V.O.)` after it). Each
 * GRAPHEME CLUSTER — a letter with its vowel signs and joiners, never a lone
 * code point — goes to the family its script asks for (lib/pdf-fonts.ts), so
 * a vowel sign is never separated from its consonant into another font, which
 * would print it as a dotted circle. Punctuation, spaces and digits stay in
 * the run they are in when that family has them, so "সুস্মিতা, রীনা" is one run
 * and not three.
 *
 * A cluster no family holds is still placed (it prints as the font's empty
 * box) and COUNTED: the document says how many characters it could not print,
 * rather than leaving boxes nobody explains.
 *
 * ── LINES BREAK AT SPACES, THEN AFTER A HYPHEN OR SLASH, THEN ANYWHERE ──
 *
 * The order a reader expects. A word wider than the whole column (a long
 * hyphenated location, a pasted address) breaks after its own hyphens and
 * slashes first, and only a single unbroken string wider than the column is
 * cut between clusters. Nothing is ever cut off: every character of the input
 * is on some line, which `lineText` lets a test check.
 */

/** A family's coverage, as lib/pdf-fonts.ts `cmapCoverage` reads it from the font. */
export interface FamilyCoverage { key: string; covers: (cp: number) => boolean }

/** How text picks a typeface: the families in order (the first is the body face), and the script each code point asks for. */
export interface FontChooser {
  families: readonly FamilyCoverage[];
  scriptFamilyOf: (cp: number) => string | null;
}

export interface FontRun { text: string; family: string }

/** Joiners and selectors: they belong to the cluster they sit in and never choose a typeface. */
const IGNORABLE = /[\u200b-\u200d\u2060\ufe00-\ufe0f\u00ad]/u;
/** Clusters that carry no script of their own: spaces, punctuation, digits, symbols. */
const NEUTRAL = /^[\p{Z}\p{P}\p{N}\p{S}\s]+$/u;

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

export function clusters(text: string): string[] {
  return [...graphemes.segment(text)].map((s) => s.segment);
}

/**
 * Split text into runs, one typeface each, and list the code points no family holds (`missing`, in order, repeats kept).
 */
export function fontRuns(text: string, chooser: FontChooser): { runs: FontRun[]; missing: number[] } {
  const body = chooser.families[0];
  if (body === undefined) throw new Error('impossible: a PDF with no body font');
  const byKey = new Map(chooser.families.map((f) => [f.key, f]));
  const runs: FontRun[] = [];
  const missing: number[] = [];
  let current: FamilyCoverage | null = null;
  for (const cluster of clusters(text)) {
    const cps = [...cluster].filter((ch) => !IGNORABLE.test(ch)).map((ch) => ch.codePointAt(0) ?? 0);
    const holds = (f: FamilyCoverage): boolean => cps.every((cp) => f.covers(cp));
    let chosen: FamilyCoverage | null = null;
    if (cps.length === 0) chosen = current ?? body;
    else if (NEUTRAL.test(cluster) && current !== null && holds(current)) chosen = current;
    else {
      const scriptKey = cps.map((cp) => chooser.scriptFamilyOf(cp)).find((k) => k !== null) ?? null;
      const script = scriptKey === null ? undefined : byKey.get(scriptKey);
      if (script !== undefined && holds(script)) chosen = script;
      else if (holds(body)) chosen = body;
      else chosen = chooser.families.find(holds) ?? null;
      if (chosen === null) {
        missing.push(...cps.filter((cp) => !chooser.families.some((f) => f.covers(cp))));
        chosen = script ?? body;
      }
    }
    const last = runs[runs.length - 1];
    if (last !== undefined && last.family === chosen.key) last.text += cluster;
    else runs.push({ text: cluster, family: chosen.key });
    current = chosen;
  }
  return { runs, missing };
}

/** A stretch of text in one style. `style` is opaque here: only `measure` and `sameStyle` look inside it. */
export interface Span<S> { text: string; style: S }
export interface Piece<S> { text: string; family: string; style: S; width: number }
export interface Line<S> { pieces: Piece<S>[]; width: number }
export type Measure<S> = (text: string, family: string, style: S) => number;

/** An unbreakable stretch: a word, or the part of one before a hyphen. `space` says a space precedes it on a line. */
interface Atom<S> { pieces: Piece<S>[]; width: number; space: { style: S; width: number } | null }

const sameText = <S>(a: Piece<S>, b: Piece<S>, sameStyle: (x: S, y: S) => boolean): boolean => a.family === b.family && sameStyle(a.style, b.style);

/** Text after which a line may break with no space: a hyphen, dash or slash followed by more of the word. */
const SOFT_BREAK = /(?<=[\-/\u2010-\u2014])(?=[^\s\-/\u2010-\u2014])/u;

/**
 * Lay spans out into lines no wider than `maxWidth`. A `\n` in the text is a hard break.
 * Returns the lines and the code points no font holds.
 */
export function wrapSpans<S>(
  spans: readonly Span<S>[], maxWidth: number, chooser: FontChooser, measure: Measure<S>, sameStyle: (a: S, b: S) => boolean,
): { lines: Line<S>[]; missing: number[] } {
  const missing: number[] = [];
  const piecesOf = (text: string, style: S): Piece<S>[] => {
    const { runs, missing: m } = fontRuns(text, chooser);
    missing.push(...m);
    return runs.map((r) => ({ text: r.text, family: r.family, style, width: measure(r.text, r.family, style) }));
  };
  const spaceOf = (style: S): { style: S; width: number } => ({ style, width: measure(' ', chooser.families[0]?.key ?? 'body', style) });

  /* Paragraphs (split at \n), each a list of atoms. A word continuing across a span boundary stays one atom. */
  const paragraphs: Atom<S>[][] = [[]];
  let pendingSpace: { style: S; width: number } | null = null;
  let glue = false;
  for (const span of spans) {
    const tokens = span.text.replace(/\r\n?/g, '\n').split(/(\n|[^\S\n]+)/u);
    for (const token of tokens) {
      if (token === '') continue;
      const para = paragraphs[paragraphs.length - 1] ?? [];
      if (token === '\n') { paragraphs.push([]); pendingSpace = null; glue = false; continue; }
      if (/^\s+$/u.test(token)) { if (para.length > 0) pendingSpace = spaceOf(span.style); glue = false; continue; }
      token.split(SOFT_BREAK).forEach((part, i) => {
        const pieces = piecesOf(part, span.style);
        const width = pieces.reduce((n, p) => n + p.width, 0);
        const prev = para[para.length - 1];
        if (glue && i === 0 && prev !== undefined) {
          prev.pieces.push(...pieces);
          prev.width += width;
        } else {
          para.push({ pieces, width, space: i === 0 ? pendingSpace : null });
        }
        pendingSpace = null;
      });
      glue = true;
    }
  }

  const lines: Line<S>[] = [];
  for (const atoms of paragraphs) {
    let line: Line<S> = { pieces: [], width: 0 };
    const push = (pieces: Piece<S>[], width: number): void => {
      for (const p of pieces) {
        const last = line.pieces[line.pieces.length - 1];
        if (last !== undefined && sameText(last, p, sameStyle)) { last.text += p.text; last.width += p.width; }
        else line.pieces.push({ ...p });
      }
      line.width += width;
    };
    const flush = (): void => { lines.push(line); line = { pieces: [], width: 0 }; };
    for (const atom of atoms) {
      const gap = line.pieces.length > 0 && atom.space !== null ? atom.space.width : 0;
      if (line.pieces.length > 0 && line.width + gap + atom.width > maxWidth) flush();
      if (line.pieces.length > 0 && atom.space !== null) {
        push([{ text: ' ', family: chooser.families[0]?.key ?? 'body', style: atom.space.style, width: atom.space.width }], atom.space.width);
      }
      if (atom.width <= maxWidth || line.pieces.length > 0) { push(atom.pieces, atom.width); continue; }
      // Wider than the whole column: cut between clusters, filling each line.
      for (const piece of atom.pieces) {
        for (const cluster of clusters(piece.text)) {
          const w = measure(cluster, piece.family, piece.style);
          if (line.pieces.length > 0 && line.width + w > maxWidth) flush();
          push([{ text: cluster, family: piece.family, style: piece.style, width: w }], w);
        }
      }
    }
    flush();
  }
  return { lines, missing };
}

/** A line's text, as a reader would copy it. */
export const lineText = <S>(line: Line<S>): string => line.pieces.map((p) => p.text).join('');
