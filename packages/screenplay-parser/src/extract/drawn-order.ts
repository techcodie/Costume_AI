/**
 * PDF TEXT IN DRAWN ORDER, PUT BACK IN THE ORDER UNICODE STORES IT.
 *
 * Unicode stores an Indic syllable consonant first: कि is क then the vowel
 * sign ि. A font DRAWS that sign to the left of its consonant, and a PDF's text
 * layer often maps glyphs back to text in the order they were drawn, so the
 * page reads किरण and the text layer holds िकरण. A name extracted that way
 * matches nothing typed, and the same name in a Final Draft file of the same
 * script is a different person. The synthetic Indic scripts set by pdfkit show
 * it (build-indic.mts), and so does text copied out of many Hindi PDFs.
 *
 * Three drawn orders are undone here, each a rule of the script itself:
 *
 *   PRE-BASE VOWEL SIGNS. // A pre-base sign is drawn before the consonant
 *     // cluster it follows in Unicode: Devanagari ि, Bengali ি ে ৈ, Gurmukhi
 *     // ਿ, Gujarati િ, Oriya େ ୈ, Tamil ெ ே ை, Malayalam െ േ ൈ. A two-part
 *     // sign (Bengali ো = ে + া) is drawn around the cluster: typed as its
 *     // parts, they are joined again once the first is moved back; drawn with
 *     // the whole sign's text on its first glyph (Malayalam കൊ drawn ൊകാ), the
 *     // second glyph's repeat is dropped, and a first-part glyph with no
 *     // second part after its cluster is the first part alone (കെ drawn ൊക).
 *
 *   DEVANAGARI REPH. // र + ् before a consonant is drawn as a hook ABOVE the
 *     // end of the syllable it starts (मार्च), so in drawn order it comes after
 *     // that syllable's consonants and signs (माचर्).
 *
 *   TELUGU AND KANNADA SUBJOINED CONSONANTS. // A consonant after a virama is
 *     // drawn below the cluster, after the vowel sign (లక్ష్మి drawn లక్షి్మ).
 *
 * WHEN TO UNDO THE FIRST TWO IS A DECISION ABOUT THE WHOLE DOCUMENT, because a
 * single word cannot say: िलिखत read in Unicode order is a misspelling, read
 * in drawn order it is लिखित, and its second ि sits after a consonant either
 * way. So each script is tested both ways and the order with fewer
 * impossibilities wins, ties to Unicode order (nothing is changed):
 *
 *   in Unicode order a pre-base sign must FOLLOW a consonant (or a nukta);
 *   in drawn order it must PRECEDE one.
 *
 * A word-initial ि is impossible in Unicode order and normal in drawn order; a
 * word-final one (कि, रवि) is the reverse. Neither hypothesis needs a threshold.
 *
 * The subjoined-consonant order needs no decision: a vowel sign or a virama
 * followed by a virama is impossible in Unicode order (a virama follows a
 * consonant), so every such pair is drawn order wherever it appears.
 *
 * Applied to PDF text only. Typed text — Final Draft, Fountain, a text file —
 * is in Unicode order by construction.
 */
import { isDisabled } from '../mutation.js';

interface ScriptRule {
  name: string;
  /** Consonants, nukta letters included. */
  consonant: RegExp;
  nukta: string | null;
  virama: string;
  /** Vowel signs drawn before their cluster. */
  preBase: string;
  /** First part + second part -> the two-part sign, when the script has any. */
  twoPart: Readonly<Record<string, string>>;
  /** The reph's letter, when this script's reph is drawn after its syllable here. */
  reph: string | null;
}

const RULES: readonly ScriptRule[] = [
  {
    name: 'devanagari',
    consonant: /[\u0915-\u0939\u0958-\u095F\u0978-\u097F]/u,
    nukta: '\u093C',
    virama: '\u094D',
    preBase: '\u093F\u094E',
    twoPart: {},
    reph: '\u0930',
  },
  {
    name: 'bengali',
    consonant: /[\u0995-\u09B9\u09DC-\u09DF\u09F0\u09F1]/u,
    nukta: '\u09BC',
    virama: '\u09CD',
    preBase: '\u09BF\u09C7\u09C8',
    twoPart: { '\u09C7\u09BE': '\u09CB', '\u09C7\u09D7': '\u09CC' },
    reph: null,
  },
  {
    name: 'gurmukhi',
    consonant: /[\u0A15-\u0A39\u0A59-\u0A5E]/u,
    nukta: '\u0A3C',
    virama: '\u0A4D',
    preBase: '\u0A3F',
    twoPart: {},
    reph: null,
  },
  {
    name: 'gujarati',
    consonant: /[\u0A95-\u0AB9\u0AF9]/u,
    nukta: '\u0ABC',
    virama: '\u0ACD',
    preBase: '\u0ABF',
    twoPart: {},
    reph: null,
  },
  {
    name: 'oriya',
    consonant: /[\u0B15-\u0B39\u0B5C-\u0B5F\u0B71]/u,
    nukta: '\u0B3C',
    virama: '\u0B4D',
    preBase: '\u0B47\u0B48',
    twoPart: { '\u0B47\u0B3E': '\u0B4B', '\u0B47\u0B57': '\u0B4C' },
    reph: null,
  },
  {
    name: 'tamil',
    consonant: /[\u0B95-\u0BB9]/u,
    nukta: null,
    virama: '\u0BCD',
    preBase: '\u0BC6\u0BC7\u0BC8',
    twoPart: { '\u0BC6\u0BBE': '\u0BCA', '\u0BC7\u0BBE': '\u0BCB', '\u0BC6\u0BD7': '\u0BCC' },
    reph: null,
  },
  {
    name: 'malayalam',
    consonant: /[\u0D15-\u0D3A]/u,
    nukta: null,
    virama: '\u0D4D',
    preBase: '\u0D46\u0D47\u0D48',
    twoPart: { '\u0D46\u0D3E': '\u0D4A', '\u0D47\u0D3E': '\u0D4B', '\u0D46\u0D57': '\u0D4C' },
    reph: null,
  },
];

/**
 * // Bengali, Gujarati, Oriya and Kannada draw their reph after its syllable too.
 * A PDF seldom has text for that glyph, so in most files there is nothing to put
 * back; text repaired from the font's tables (pdf-text-repair.ts) does have it.
 */
const REPAIRED_RULES: readonly ScriptRule[] = [
  ...RULES.map((rule) => ({ ...rule, reph: { bengali: '\u09B0', gujarati: '\u0AB0', oriya: '\u0B30' }[rule.name] ?? rule.reph })),
  { name: 'kannada', consonant: /[\u0C95-\u0CB9\u0CDE]/u, nukta: '\u0CBC', virama: '\u0CCD', preBase: '', twoPart: {}, reph: '\u0CB0' },
];

/**
 * A two-part sign, keyed by the sign: its first part and its second.
 * Derived from `twoPart`, so the two cannot disagree.
 */
function partsOf(rule: ScriptRule, sign: string): [string, string] | null {
  for (const [pair, joined] of Object.entries(rule.twoPart)) {
    if (joined === sign) return [[...pair][0] ?? '', [...pair][1] ?? ''];
  }
  return null;
}

/** A sign drawn before its cluster: a pre-base sign, or a two-part sign whose first part is. */
function drawnBefore(rule: ScriptRule, c: string): boolean {
  return rule.preBase.includes(c) || partsOf(rule, c) !== null;
}

/** Zero width joiner: र + virama + ZWJ is an eyelash ra, not a reph. */
const ZWJ = '\u200D';

/**
 * The consonant cluster starting at `i`: C [nukta] (virama C [nukta])*.
 * Returns the index just past it, or `i` when no consonant starts there.
 */
function clusterEnd(chars: readonly string[], i: number, rule: ScriptRule): number {
  let j = i;
  if (!rule.consonant.test(chars[j] ?? '')) return i;
  j += 1;
  if (rule.nukta !== null && chars[j] === rule.nukta) j += 1;
  while (chars[j] === rule.virama && rule.consonant.test(chars[j + 1] ?? '')) {
    j += 2;
    if (rule.nukta !== null && chars[j] === rule.nukta) j += 1;
  }
  return j;
}

/**
 * How many pre-base signs, and how many rephs, each order makes impossible.
 *
 * Pre-base sign: in Unicode order it follows a consonant or a nukta; in drawn
 * order it precedes a consonant. Reph (`र्`): in Unicode order it is followed
 * by the consonant it sits on (or a joiner); in drawn order it comes after
 * that syllable, so it is preceded by a consonant or a sign.
 */
function violations(chars: readonly string[], rule: ScriptRule): {
  preBase: { unicodeOrder: number; drawnOrder: number };
  reph: { unicodeOrder: number; drawnOrder: number };
} {
  const preBase = { unicodeOrder: 0, drawnOrder: 0 };
  const reph = { unicodeOrder: 0, drawnOrder: 0 };
  chars.forEach((c, i) => {
    const before = chars[i - 1] ?? '';
    if (drawnBefore(rule, c)) {
      if (!rule.consonant.test(before) && before !== rule.nukta) preBase.unicodeOrder += 1;
      if (!rule.consonant.test(chars[i + 1] ?? '')) preBase.drawnOrder += 1;
    } else if (rule.reph !== null && c === rule.reph && chars[i + 1] === rule.virama) {
      const after = chars[i + 2] ?? '';
      if (!rule.consonant.test(after) && after !== ZWJ) reph.unicodeOrder += 1;
      if (!rule.consonant.test(before) && !/\p{M}/u.test(before)) reph.drawnOrder += 1;
    }
  });
  return { preBase, reph };
}

/** The index of the consonant that ends at `chars[k]` (itself, or before its nukta), or -1. */
function consonantEndsAt(chars: readonly string[], k: number, rule: ScriptRule): number {
  if (rule.consonant.test(chars[k] ?? '')) return k;
  if (rule.nukta !== null && chars[k] === rule.nukta && rule.consonant.test(chars[k - 1] ?? '')) return k - 1;
  return -1;
}

/** Pre-base signs in drawn order, put after the cluster they were drawn before. */
function undoPreBase(text: string, rule: ScriptRule): string {
  const chars = [...text];
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += 1) {
    const c = chars[i] ?? '';
    if (drawnBefore(rule, c)) {
      const end = clusterEnd(chars, i + 1, rule);
      if (end > i + 1) {
        out.push(...chars.slice(i + 1, end));
        const parts = partsOf(rule, c);
        const after = chars[end] ?? '';
        if (parts !== null) {
          // The whole two-part sign's text on a glyph drawn before the cluster.
          // A two-part sign is drawn around its cluster, so its second part
          // must follow: when it does, the pair is the sign. When it does not,
          // the second part was never drawn and the glyph was the first part
          // alone — one glyph has one text, and a font whose first-part glyph
          // also serves the two-part sign labels it with the two-part sign.
          if (after === parts[1]) {
            out.push(c);
            i = end;
          } else {
            out.push(parts[0]);
            i = end - 1;
          }
          continue;
        }
        // A two-part sign typed as its parts: the second was drawn after the cluster.
        const joined = rule.twoPart[c + after];
        if (joined !== undefined) {
          out.push(joined);
          i = end;
        } else {
          out.push(c);
          i = end - 1;
        }
        continue;
      }
    }
    out.push(c);
  }
  return out.join('');
}

/** A reph drawn after its syllable, put back in front of the syllable's consonants. */
function undoReph(text: string, rule: ScriptRule): string {
  if (rule.reph === null) return text;
  const chars = [...text];
  const result: string[] = [];
  for (let i = 0; i < chars.length; i += 1) {
    const c = chars[i] ?? '';
    if (c === rule.reph && chars[i + 1] === rule.virama && chars[i + 2] !== ZWJ) {
      // Back over the syllable's signs (not a virama), then its cluster.
      let k = result.length - 1;
      while (k >= 0 && /\p{M}/u.test(result[k] ?? '') && result[k] !== rule.virama && result[k] !== rule.nukta) k -= 1;
      let base = consonantEndsAt(result, k, rule);
      if (base >= 0) {
        while (result[base - 1] === rule.virama) {
          const previous = consonantEndsAt(result, base - 2, rule);
          if (previous < 0) break;
          base = previous;
        }
        result.splice(base, 0, rule.reph, rule.virama);
        i += 1;
        continue;
      }
    }
    result.push(c);
  }
  return result.join('');
}

/**
 * Telugu, then Kannada: a vowel sign or a virama followed by virama +
 * consonant pairs. A virama follows a consonant in Unicode order, so a sign
 * or a second virama before one is impossible there: the pairs were drawn
 * after the sign and belong before it (జీన్్స is జీన్స్ drawn).
 */
const SUBJOINED_RE: readonly RegExp[] = [
  /([\u0C3E-\u0C4D\u0C55\u0C56\u0C62\u0C63])((?:\u0C4D[\u0C15-\u0C39\u0C58-\u0C5A])+)/gu,
  /([\u0CBE-\u0CCD\u0CD5\u0CD6\u0CE2\u0CE3])((?:\u0CCD[\u0C95-\u0CB9\u0CDE])+)/gu,
];

function undoSubjoined(text: string): string {
  return SUBJOINED_RE.reduce((t, re) => t.replace(re, (_m, sign: string, pairs: string) => `${pairs}${sign}`), text);
}

/**
 * Every line of one PDF, in Unicode order. `lines` are the document's
 * reconstructed line texts; each script's decision is taken over all of them
 * together, the pre-base signs and the reph each on their own evidence.
 */
export function toUnicodeOrder(lines: readonly string[], repaired = false): string[] {
  if (isDisabled('pdf:indic-drawn-order')) return [...lines];
  const chars = [...lines.join('\n')];
  const decided = (repaired ? REPAIRED_RULES : RULES).map((rule) => {
    const v = violations(chars, rule);
    return {
      rule,
      preBase: v.preBase.unicodeOrder > v.preBase.drawnOrder,
      reph: v.reph.unicodeOrder > v.reph.drawnOrder,
    };
  }).filter((d) => d.preBase || d.reph);
  return lines.map((line) => {
    let text = undoSubjoined(line);
    for (const d of decided) {
      if (d.preBase) text = undoPreBase(text, d.rule);
      if (d.reph) text = undoReph(text, d.rule);
    }
    return text;
  });
}
