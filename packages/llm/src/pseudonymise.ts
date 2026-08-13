/**
 * Consistent pseudonyms for a real script.
 *
 * The real cohort is gitignored and stays on one machine, so pseudonyms are
 * not the security boundary — the ignore rule is. They are the SECOND layer,
 * for the case the first cannot cover: someone runs `--report` on a real scene
 * and pastes it into a bug thread. That output is designed to be shared, and it
 * must be safe to share by construction rather than by remembering.
 *
 * PROSE IS OTHERWISE UNTOUCHED. Rewriting it would change what the eval
 * measures — the whole point of the real cohort is that it is not written the
 * way a model writes.
 */

/** Deterministic, so the same script yields the same names on every rebuild. */
function hashToIndex(value: string, modulo: number): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % modulo;
}

function generate(stems: string[], tails: string[]): string[] {
  const out: string[] = [];
  for (const tail of tails) for (const stem of stems) out.push(stem + tail);
  return out;
}

/**
 * Large enough not to run out.
 *
 * A 124-page feature has far more named people than a 25-name pool, and the
 * fallback produced `P_203` — which is unreadable as a person and makes a
 * pseudonymised scene useless for judging a costume brief.
 */
const GIVEN = [
  'ADLER', 'BRANNOCK', 'CASTELL', 'DRIMMER', 'ELVASTON', 'FENWICK', 'GARRAWAY',
  'HOLLOWAY', 'IRETON', 'JARDINE', 'KEELING', 'LANYON', 'MERRIVALE', 'NAYLOR',
  'ORFORD', 'PENHALE', 'QUAYLE', 'RUSHTON', 'SELBY', 'TREMAYNE', 'UPCOTT',
  'VANTAGE', 'WESTRAY', 'YARDLEY', 'ZENNOR', 'ABBOTT', 'BARLOW', 'CARVELL',
  'DENHAM', 'EASTLAKE', 'FAIRHURST', 'GRENFELL', 'HARBURY', 'INGRAM', 'JEFFRIES',
  'KELSALL', 'LATIMER', 'MOWBRAY', 'NORBURY', 'OAKLEY', 'PRESCOTT', 'QUINCEY',
  'RADCLIFFE', 'STANWICK', 'THORNBURY', 'UNDERHILL', 'VERNEY', 'WHITTAKER',
  'YOXALL', 'ZEALAND', 'ASHDOWN', 'BRAMWELL', 'CULLEN', 'DAWLISH', 'ENDERBY',
  'FOTHERGILL', 'GLADWIN', 'HANBURY', 'ILSLEY', 'JOSLIN', 'KIRKHAM', 'LUDLOW',
  'MARCHMONT', 'NETHERCOTT', 'OSGOOD', 'PARBURY', 'QUARLES', 'ROXBY', 'SALTREN',
  'TIVERTON', 'ULVERTON', 'VOSPER', 'WADHAM', 'YELVERTON', 'ZOUCHE', 'ARUNDEL',
  'BEVERSTON', 'CHADWICK', 'DUNSTAN', 'EDGWORTH', 'FALKNER', 'GORING', 'HASLAM',
  'INKPEN', 'JEPHSON', 'KNATCHBULL', 'LOVELL', 'MAINWARING', 'NORRINGTON',
  'OTTERBURN', 'PEVERELL', 'QUENNELL', 'RIVENHALL', 'SHERBORNE', 'TALLIS',
  'UFFINGTON', 'VENTRIS', 'WOLSTON', 'YATELEY', 'ZINNIA',
  // Plus a generated tail so the pool cannot be exhausted by a large cast.
  ...generate(
    ['ASH', 'BEL', 'CRAN', 'DEN', 'EAST', 'FEN', 'GAR', 'HAL', 'IRE', 'JAR',
     'KEL', 'LAN', 'MER', 'NOR', 'ORM', 'PEN', 'QUAR', 'RED', 'SEL', 'TRE'],
    ['WORTH', 'FIELD', 'STONE', 'BROOK', 'HAM', 'LEY', 'MAN', 'WOOD'],
  ),
];

const PLACE_STEMS = [
  'ALDER', 'BRIN', 'CARR', 'DUN', 'ELS', 'FAR', 'GLEN', 'HAVER', 'INS', 'JUN',
  'KIL', 'LOW', 'MARCH', 'NEW', 'OAK', 'PEN', 'QUEN', 'RAVENS', 'STELL', 'THIRL',
  'UPP', 'VEN', 'WEST', 'YAR', 'ZEN',
];
const PLACE_TAILS = ['TON', 'FORD', 'MERE', 'DALE', 'WICK', 'BURY', 'HOLT', 'COMBE'];

/**
 * Pools are GENERATED, not listed. A hand-written list of twenty-five ran out
 * on a 124-page feature and the fallback produced `P_203`, unreadable as a
 * person and useless for judging a costume brief.
 */
const PLACES = generate(PLACE_STEMS, PLACE_TAILS);

export interface PseudonymMap {
  /** Original (upper) -> pseudonym. Kept in memory only; never written out. */
  people: Map<string, string>;
  places: Map<string, string>;
}

export function newPseudonymMap(): PseudonymMap {
  return { people: new Map(), places: new Map() };
}

function assign(
  original: string,
  map: Map<string, string>,
  pool: string[],
  salt: string,
): string {
  const key = original.toUpperCase();
  const existing = map.get(key);
  if (existing !== undefined) return existing;
  // Probe from a hashed start so the same name lands the same way each rebuild,
  // and step on collision so two originals never share a pseudonym.
  let index = hashToIndex(key + salt, pool.length);
  const taken = new Set(map.values());
  for (let i = 0; i < pool.length; i += 1) {
    const candidate = pool[(index + i) % pool.length] as string;
    if (!taken.has(candidate)) {
      map.set(key, candidate);
      return candidate;
    }
  }
  const fallback = `${salt.toUpperCase()}_${map.size + 1}`;
  map.set(key, fallback);
  return fallback;
}

/**
 * Words that are capitalised in a screenplay and are not names.
 *
 * TWO FAILURES, both mine, both instructive:
 *
 *   UNDER-REDACTION. The first version mapped only cues and location parts.
 *   A script writes "GLEN" above dialogue and "Glen Whitehouse, plastered,
 *   yells" in the action — the surname appears only in prose and is invisible
 *   to a roster-driven map. It leaked.
 *
 *   OVER-REDACTION. The fix swept every ALL-CAPS token and replaced
 *   case-insensitively. In a 124-page script almost every common word appears
 *   in caps somewhere — signage, emphasis, a shouted line — so "GOT" entered
 *   the map and every "got" in the film became a pseudonym. The prose the real
 *   cohort exists to preserve was destroyed.
 *
 * So: EVIDENCE ONLY. A token is a name because the parser called it a cue, or
 * because it stands immediately beside one. And replacement is case-EXACT on
 * the two forms a screenplay actually uses, never a blanket regex.
 */
const COMMON_WORDS = new Set(
  ('the and but for his her its they them this that with from into over back down out off then when what who why how she him you your our all one two not now yes no okay sir madam mom mother father god christ jesus more beat angle close wide continuous later same night day dawn dusk morning evening afternoon int ext est cut fade dissolve montage intercut flashback continued omitted got get had has have was were been will would could should did does do said says say goes went come came look looks looked take takes took turn turns turned walk walks walked stand stands stood sit sits sat door room house car man woman boy girl hand eyes face head time year years old new young little big long way thing things nothing something someone anyone everyone here there where inside outside behind before after again still just only even very much many some any each other another own same such only').split(' '),
);

function looksLikeName(token: string): boolean {
  return (
    token.length >= 4 &&
    /^\p{Lu}\p{L}+$/u.test(token) &&
    !COMMON_WORDS.has(token.toLowerCase())
  );
}

/**
 * Harvest surnames that sit beside an already-known name.
 *
 * Nothing else. The cues and location parts are supplied by the parser and are
 * trustworthy; this adds the one class they miss, and adds nothing else.
 */
export function harvestNames(fullText: string, map: PseudonymMap): void {
  const known = new Set([...map.people.keys(), ...map.places.keys()]);
  // EVERY word, in order — not only the capitalised ones. Matching adjacency in
  // a capitalised-token stream is not adjacency in the text: it made
  // "Goddamnit" a neighbour of a character name three words away and mapped it.
  const words = fullText.match(/\p{L}+(?:'\p{L}+)?/gu) ?? [];
  const found = new Set<string>();
  for (let i = 0; i < words.length; i += 1) {
    const token = words[i] as string;
    if (!looksLikeName(token) || known.has(token.toUpperCase())) continue;
    const before = words[i - 1];
    const after = words[i + 1];
    const beside =
      (before !== undefined && known.has(before.toUpperCase())) ||
      (after !== undefined && known.has(after.toUpperCase()));
    if (beside) found.add(token.toUpperCase());
  }
  // Pass 2: RECURRING proper nouns that never sit beside a known name —
  // company names, signage, place names. "LaRiviere Co." leaked straight
  // through an adjacency-only sweep because its neighbour is "Co".
  //
  // The signal is appearing mid-sentence: an ordinary word capitalised at the
  // start of a sentence is not a proper noun, and requiring at least one
  // occurrence preceded by a lowercase word separates the two without the
  // over-redaction that a bare frequency count caused.
  // A PROPER NOUN IS ALWAYS CAPITALISED. That ratio is the discriminator, and
  // it is the one that survives a vocabulary list being incomplete: "well"
  // appears capitalised at the head of a line of dialogue and lowercase in
  // "well-digging", so it fails the ratio however many stoplists it dodges.
  // Without it, a frequency sweep turned "well-digging" into "Treham-digging"
  // and destroyed the prose.
  const counts = new Map<string, { capitalised: number; lower: number; midSentence: number }>();
  for (let i = 0; i < words.length; i += 1) {
    const token = words[i] as string;
    if (token.length < 4) continue;
    const key = token.toUpperCase();
    if (known.has(key) || found.has(key)) continue;
    if (COMMON_WORDS.has(token.toLowerCase())) continue;
    const cell = counts.get(key) ?? { capitalised: 0, lower: 0, midSentence: 0 };
    if (/^\p{Lu}/u.test(token)) {
      cell.capitalised += 1;
      const previous = words[i - 1];
      if (previous !== undefined && /^\p{Ll}/u.test(previous)) cell.midSentence += 1;
    } else {
      cell.lower += 1;
    }
    counts.set(key, cell);
  }
  for (const [name, cell] of counts) {
    const total = cell.capitalised + cell.lower;
    if (total < 3 || cell.midSentence < 1) continue;
    if (cell.capitalised / total < 0.8) continue;
    found.add(name);
  }

  // EVERY candidate, from both passes, must clear the always-capitalised test.
  // Adjacency alone admitted "Open" because it sat beside a character name in
  // one line, and the case-insensitive replace then ate "an open cab grader".
  const capitalisation = new Map<string, { upper: number; lower: number }>();
  for (const token of words) {
    if (token.length < 4) continue;
    const key = token.toUpperCase();
    const cell = capitalisation.get(key) ?? { upper: 0, lower: 0 };
    if (/^\p{Lu}/u.test(token)) cell.upper += 1;
    else cell.lower += 1;
    capitalisation.set(key, cell);
  }
  for (const name of found) {
    const cell = capitalisation.get(name);
    if (cell !== undefined) {
      const total = cell.upper + cell.lower;
      // A name that also appears lowercase in the script is an ordinary word.
      if (total > 0 && cell.upper / total < 0.9) continue;
    }
    pseudonymPerson(name, map);
  }
}

export function pseudonymPerson(name: string, map: PseudonymMap): string {
  return assign(name, map.people, GIVEN, 'p');
}

export function pseudonymPlace(name: string, map: PseudonymMap): string {
  return assign(name, map.places, PLACES, 'l');
}

/**
 * Replace every occurrence of the known names in a block of prose.
 *
 * Longest first, so `CAPT. VIKTORIA` is replaced before `VIKTORIA` and does not
 * leave a half-substituted string behind. Case-insensitive with the original
 * casing preserved, because a screenplay writes a name in caps in action and in
 * mixed case in dialogue and both have to go.
 */
export function applyPseudonyms(text: string, map: PseudonymMap): string {
  const pairs = [...map.people.entries(), ...map.places.entries()]
    .sort((a, b) => b[0].length - a[0].length);
  let out = text;
  for (const [original, replacement] of pairs) {
    if (original.length < 3) continue;
    const escaped = original.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Case-INSENSITIVE, but only for keys long enough and distinctive enough
    // to be a name. The earlier disaster came from short common words like
    // "GOT" entering the map from a sign and then eating every lowercase
    // "got" in the film; the map no longer admits those, and case-exact
    // matching missed camel-cased names like "LaRiviere" entirely.
    const distinctive = original.length >= 4 && !COMMON_WORDS.has(original.toLowerCase());
    if (distinctive) {
      out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), (match) =>
        match === match.toUpperCase() ? replacement : titleCase(replacement),
      );
    } else {
      out = out.replace(new RegExp(`\\b${escaped}\\b`, 'g'), replacement);
    }
  }
  return out;
}

function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}
