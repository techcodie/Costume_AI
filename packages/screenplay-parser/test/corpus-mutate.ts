/**
 * Mutation testing for the CORPUS.
 *
 * This measures the test suite, not the parser. It disables one mechanism at a
 * time — a slugline rule, a cleanup step, a profiling gate — re-runs every
 * fixture, and asks whether anything broke. If nothing did, that mechanism is
 * UNGUARDED: no document in the corpus depends on it, and it could be deleted
 * tomorrow without turning the board red.
 *
 * It exists because "all 30 fixtures pass at 1.000" is not evidence of
 * coverage. A suite that catches nothing also passes at 1.000, and the two are
 * indistinguishable from the outside. This is how you tell them apart.
 *
 * NOT part of the corpus gate, deliberately: a green corpus and a fully
 * guarded corpus are different claims and are worth reporting separately.
 *
 * The only correct response to an UNGUARDED entry is a NEW FIXTURE. Relaxing
 * the assertion, or deleting the mutation, converts a measurement into a
 * decoration.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { withDisabled } from '../src/mutation.js';
import { RULES } from '../src/rules/registry.js';
import { CORPUS_DIR, loadFixtures, runFixture, type Fixture } from './corpus-runner.js';

export interface AllowlistEntry {
  mutation: string;
  why: string;
  fixtureNeeded: string;
  owner: string;
}

/**
 * Known-unguarded mechanisms, with the fixture that would close each.
 *
 * A permanently-red command is a command nobody runs. The allowlist keeps the
 * signal alive: anything unguarded and NOT listed fails the run, and anything
 * listed is printed loudly on every run so the debt stays visible rather than
 * quietly becoming the status quo.
 */
export async function loadAllowlist(): Promise<AllowlistEntry[]> {
  const raw = await readFile(path.join(CORPUS_DIR, 'mutation-allowlist.json'), 'utf8');
  return (JSON.parse(raw) as { allowed: AllowlistEntry[] }).allowed;
}

export interface Mutation {
  id: string;
  label: string;
  /** What breaking this should look like, for the report. */
  expectation: string;
}

const CLEANUP_MUTATIONS: Mutation[] = [
  {
    id: 'cleanup:repetition',
    label: 'furniture: repetition across page edges',
    expectation: 'running headers and footers become scene content',
  },
  {
    id: 'cleanup:page-numbers',
    label: 'furniture: page numbers',
    expectation: 'page-number lines become content and pagination is lost',
  },
  {
    id: 'watermark:removal',
    label: 'watermark: removal before line reconstruction',
    expectation: 'diagonal and oversized watermark text corrupts the body lines it crosses',
  },
  {
    id: 'cleanup:repetition-slot',
    label: 'furniture: repetition keyed on (text, slot)',
    expectation: 'a scene heading recurring near a page top is deleted as a running header',
  },
  {
    id: 'lines:drop-whitespace',
    label: 'pdf lines: drop synthetic whitespace runs',
    expectation: 'pdfjs spacer items poison the cursor and insert spaces mid-word',
  },
  {
    id: 'eighths:derived-page',
    label: 'eighths: lines per page derived from paper and leading',
    expectation:
      'a document on paper other than US Letter, or set at other than 12pt leading, has '
      + 'every scene measured against a page it was never printed on — always short, never '
      + 'long, and the error drives the shooting schedule',
  },
  {
    id: 'pdf:modal-leading',
    label: 'pdf: modal leading per page',
    expectation: 'blankBefore drifts and blankBefore-dependent rules stop firing',
  },
  {
    id: 'margins:action-prose-rank',
    label: 'margins: action peak must carry prose',
    expectation: 'a column of short fragments left of the body takes the action role',
  },
  {
    id: 'margins:orphan-segregation',
    label: 'margins: segregate orphaned wrap fragments',
    expectation: 'an exporter that orphans line-final words builds a phantom margin',
  },
  {
    id: 'margins:heading-column',
    label: 'margins: assign the heading role to a left-of-action caps column',
    expectation:
      'an exporter that flattens the scene number and heading into one run leaves the ' +
      'heading column unassigned and every heading uncounted',
  },
  {
    id: 'lines:lenient-margin-number',
    label: 'pdf lines: lenient margin-number parse',
    expectation: 'a revision mark abutting the number makes the whole scene number unreadable',
  },
  {
    id: 'cleanup:more-contd',
    label: 'furniture: (MORE) / (CONT\'D) merge',
    expectation: 'a speech split by a page break counts as two appearances',
  },
  {
    id: 'cleanup:title-page',
    label: 'title-page detection',
    expectation: 'the title block becomes action, and may become scene one',
  },
  {
    id: 'classify:cue-nospeech',
    label: 'classify: a cue with no speech under it is a super, not a character',
    expectation:
      'superimposed dates, location cards and name plates set at the character margin ' +
      'are added to the cast, so a scene is costumed for people who do not exist',
  },
];

/**
 * The mechanisms added on 2026-12-19 (headings, cues, extraction). Each was
 * covered by vitest when it landed and by nothing here: corpus:mutate cannot
 * measure a mechanism with no switch, so it was absent from the table rather
 * than unguarded in it. Each id names the corpus fixture written to guard it.
 */
const DEC19_MUTATIONS: Mutation[] = [
  {
    id: 'scenekeyword:abbreviation',
    label: 'scene keyword: SC / SC. / Sc. as well as SCENE',
    expectation: 'a scene numbered `Sc. 2` or `SC 4.` is read as action and merges into the scene before',
  },
  {
    id: 'scenekeyword:bare-above',
    label: 'scene keyword: a bare SCENE n numbers the heading below it',
    expectation: 'a number typed on the line above its heading is lost, or becomes a scene of its own',
  },
  {
    id: 'gate:relative-carrying-intext',
    label: 'profiling gate: a keyword heading carrying INT/EXT is not counted against intext',
    expectation: 'a script that mixes how its numbers are typed has its keyword style rejected and comes back as one scene',
  },
  {
    id: 'refuse:av-script',
    label: 'refuse a two-column AV script by its VIDEO|AUDIO header row',
    expectation: 'a commercial or documentary AV table is read as a screenplay and its column labels become cast',
  },
  {
    id: 'refuse:stage-play',
    label: 'refuse a stage play by inline speech and ACT/SCENE divisions',
    expectation: 'a play is read as a screenplay and its title or divisions become cast',
  },
  {
    id: 'classify:onscreen-keyword',
    label: 'classify: a cue naming on-screen text (SUPER, TITLE CARD ...) is not a character',
    expectation: 'SUPER and TITLE CARD join the cast, and the card under them is counted as a line',
  },
  {
    id: 'classify:dual-own-column',
    label: 'classify: a dual-dialogue cue\'s speech is looked for in its own column',
    expectation: 'every left-hand dual speaker is demoted to on-screen text, and lost when they never speak single-column',
  },
  {
    id: 'characters:joint-cue',
    label: 'characters: a joint cue whose names each speak alone is credited to both',
    expectation: '`A AND B` is a cast member of its own and A and B are missing from the scene',
  },
  {
    id: 'text:dual-dialogue',
    label: 'text: two speeches side by side in a plain-text export are dual dialogue',
    expectation: 'both cues read as one line of action, and two speakers vanish',
  },
  {
    id: 'cleanup:edge-walk',
    label: 'furniture: a repeated edge line is furniture only with nothing authored between it and the edge',
    expectation: 'a cue that lands in the slot above a repeating footer is deleted and its speech goes to the speaker before',
  },
  {
    id: 'pdf:leading-submultiple',
    label: 'pdf: leading is the smallest gap a page sets lines at, not the commonest',
    expectation: 'on a dialogue-heavy flush-left page every blank reads as none, and cues become capitalised action',
  },
  {
    id: 'pdf:page-break-blanks',
    label: 'pdf: blank rows across a page break are measured on a flush-left word-processor PDF',
    expectation: 'a cue at the foot of a page is cut off from its speech, which goes to the speaker before',
  },
  {
    id: 'fountain:lyric',
    label: 'fountain: a ~ lyric under a cue is that character\'s dialogue',
    expectation: 'a character who only sings has no lines and reads as not speaking',
  },
  {
    id: 'fountain:dual-caret',
    label: 'fountain: a trailing ^ on a cue is dual-dialogue markup, not part of the name',
    expectation: '`VESNA ^` is a second character beside VESNA',
  },
  // Added after review, 2026-12-19. Each guarded by a corpus fixture added the
  // same night; see test/corpus/CHANGELOG.md.
  {
    id: 'refuse:av-table-first',
    label: 'refuse an AV script only when no screenplay heading stands above its header row',
    expectation: 'a screenplay that quotes one VIDEO | AUDIO row is refused: no scenes and no cast',
  },
  {
    id: 'classify:heading-not-cue',
    label: 'classify: a heading line or a SCENE n line is never typed as a cue (content-only)',
    expectation: 'a flush-left SCENE n above its heading becomes a cast member and the document one scene',
  },
  {
    id: 'unnumbered:markers',
    label: 'slug.unnumbered.v1: montages, INTERCUT / SPLIT SCREEN anywhere in a marker line, bracketed markers and labels',
    expectation: 'montage shots and the far end of a trailing-INTERCUT call become unnumbered scenes',
  },
  {
    id: 'gate:relative-inserted-intext',
    label: 'profiling gate: an intext heading the wrapper reads as an inserted scene is not counted against it',
    expectation: 'one unnumbered INT/EXT heading in a long numbered script wins the document with one boundary',
  },
  {
    id: 'scenekeyword:number-word',
    label: 'scene keyword: SCENE NO. n, the word NO. between the keyword and the number',
    expectation: 'every heading typed `SCENE NO. n - INT. ...` is refused, and the document has no scenes',
  },
  {
    id: 'scenekeyword:dotted-number',
    label: 'scene keyword: a number carrying a dot, SCENE 5.1, kept whole as printed',
    expectation: 'every scene of `SCENE 5.n - INT. ...` is numbered 5 and its heading starts with the rest of the number',
  },
  {
    id: 'fdx:undeclared-headings',
    label: 'fdx: a file that declares no Scene Heading paragraph is read by the boundary rules',
    expectation: 'a Final Draft file whose headings are typed as Action comes back with no scenes',
  },
  {
    id: 'custom:needs-separation',
    label: 'profiling: slug.custom.v1 does not vote where the input records no blank lines (a Final Draft file)',
    expectation: 'an fdx with no Scene Heading reads its short first paragraph as the one heading of a one-scene document',
  },
  {
    id: 'custom:timed-peer',
    label: 'slug.custom.v1: a LOCATION - TIME line is a peer of a recurring one at its column, whatever its length',
    expectation: 'custom-style places visited once, shorter or longer than the recurring heading, are read as action',
  },
  {
    id: 'custom:timed-label',
    label: 'slug.custom.v1 timed peer: a line carrying a label colon (SUPER: PLACE - NIGHT) is not a LOCATION - TIME heading',
    expectation: 'an on-screen card ending in a time of day becomes a heading, inventing a scene that splits the real one',
  },
  {
    id: 'gate:density-sparse-intext',
    label: 'profiling gate: an intext reading rejected only for being sparse stands when no style can take the document',
    expectation: 'a measured long-take excerpt with two INT./EXT. headings comes back as one scene with no heading',
  },
  {
    id: 'gate:relative-timed-custom',
    label: 'profiling gate: a custom candidate in the PLACE - TIME form is not counted against intext',
    expectation: 'a custom-style script that types INT. on one recurring place loses its style to two INT. lines and becomes one scene',
  },
  // Added 2026-12-19 for invented scenes; guarded by text-continued-numbered.
  {
    id: 'cleanup:numbered-continued',
    label: 'furniture: a CONTINUED: page head carrying its scene number in the margins (41  CONTINUED:  41)',
    expectation: 'every continued page of an inserted scene, or of a short excerpt, becomes a second scene located at CONTINUED:',
  },
  // Added 2026-12-19 for invented scenes; guarded by fountain-notes.
  {
    id: 'fountain:notes',
    label: 'fountain: a [[note]], inline or over several lines, is never printed',
    expectation: 'a slugline inside a multi-line note becomes a scene, and a cue inside it a speaker',
  },
  // Added 2026-12-19 for Indic cues; guarded by text-combining-mark-names.
  {
    id: 'roster:keep-marks',
    label: 'roster key: a character name keeps its combining marks and is NFC',
    expectation: 'two people whose names differ only in a vowel sign become one cast member, and a scene loses a speaker',
  },
  // Added 2026-12-21 after review of roster:keep-marks; guarded by text-joiner-names.
  {
    id: 'roster:drop-joiners',
    label: 'roster key: ZWNJ and ZWJ (U+200C, U+200D) are deleted from a character name',
    expectation: 'one person whose name is typed with a joiner in one cue and without it in another becomes two cast members',
  },
];

// 2026-12-21. Each guarded by a corpus fixture added the same day; see
// test/corpus/CHANGELOG.md.
const DEC21_MUTATIONS: Mutation[] = [
  {
    id: 'refuse:inline-speech',
    label: 'refuse a document with no screenplay heading whose speech is mostly inline after the name',
    expectation: 'a content plan is read as a screenplay: its shot lines become scenes and its timestamps cast',
  },
  {
    id: 'pdf:indic-drawn-order',
    label: 'put Indic PDF text drawn in glyph order (pre-base sign first, reph last) back in Unicode order',
    expectation: 'a Devanagari cue extracted as drawn is a different person from the same name typed',
  },
];

const GATE_MUTATIONS: Mutation[] = [
  {
    id: 'gate:relative',
    label: 'profiling gate: relative rejection',
    expectation: 'a loose rule outvotes a stricter one and wins the document',
  },
  {
    id: 'gate:dialogue',
    label: 'profiling gate: structural (scenes contain cues)',
    expectation: 'a style carving the document into cue-less spans is accepted',
  },
  {
    id: 'gate:density',
    label: 'profiling gate: density ceiling',
    expectation: 'an implausible scenes-per-page ratio is accepted',
  },
];

export function allMutations(): Mutation[] {
  return [
    ...RULES.map((rule) => ({
      id: `rule:${rule.id}`,
      label: `rule ${rule.id}`,
      expectation: rule.description,
    })),
    ...CLEANUP_MUTATIONS,
    ...DEC19_MUTATIONS,
    ...DEC21_MUTATIONS,
    ...GATE_MUTATIONS,
  ];
}

export interface MutationResult {
  mutation: Mutation;
  broken: string[];
  guarded: boolean;
}

async function runAll(fixtures: Fixture[]): Promise<string[]> {
  const failed: string[] = [];
  for (const fixture of fixtures) {
    const { report } = await runFixture(fixture);
    if (!report.passed) failed.push(fixture.name);
  }
  return failed;
}

export async function runMutations(): Promise<{
  baseline: string[];
  results: MutationResult[];
}> {
  const fixtures = await loadFixtures();
  const baseline = await runAll(fixtures);

  const results: MutationResult[] = [];
  for (const mutation of allMutations()) {
    const failed = await withDisabled(mutation.id, () => runAll(fixtures));
    // Only NEW failures count. A fixture already failing at baseline proves
    // nothing about the mutation.
    const broken = failed.filter((name) => !baseline.includes(name));
    results.push({ mutation, broken, guarded: broken.length > 0 });
  }
  return { baseline, results };
}

function table(rows: string[][]): string {
  const widths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, cell.length);
    });
  }
  return rows
    .map((row) => row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join('  ').trimEnd())
    .join('\n');
}

export async function main(): Promise<number> {
  const { baseline, results } = await runMutations();

  if (baseline.length > 0) {
    process.stdout.write(
      `NOTE: ${baseline.length} fixture(s) already fail at baseline and are excluded ` +
        `from every mutation: ${baseline.join(', ')}\n\n`,
    );
  }

  const header = ['MUTATION', 'FIXTURES BROKEN', 'N', 'VERDICT'];
  const body = results.map((r) => [
    r.mutation.label,
    r.broken.length === 0 ? '(none)' : r.broken.slice(0, 3).join(', ') + (r.broken.length > 3 ? ` +${r.broken.length - 3}` : ''),
    String(r.broken.length),
    r.guarded ? 'GUARDED' : 'UNGUARDED',
  ]);
  const rendered = table([header, ...body]).split('\n');
  const rule = '-'.repeat(Math.max(...rendered.map((l) => l.length)));
  process.stdout.write(`${[rendered[0] ?? '', rule, ...rendered.slice(1)].join('\n')}\n\n`);

  const allowlist = await loadAllowlist();
  const allowed = new Map(allowlist.map((e) => [e.mutation, e]));
  const unguarded = results.filter((r) => !r.guarded);
  const known = unguarded.filter((r) => allowed.has(r.mutation.id));
  const unexpected = unguarded.filter((r) => !allowed.has(r.mutation.id));

  // Printed EVERY run, pass or fail. Debt that scrolls past silently stops
  // being debt and becomes the shape of the thing.
  if (known.length > 0) {
    process.stdout.write(`KNOWN GAPS — ${known.length} allowlisted, tracked in test/corpus/mutation-allowlist.json\n\n`);
    for (const r of known) {
      const entry = allowed.get(r.mutation.id) as AllowlistEntry;
      process.stdout.write(`  ${r.mutation.id}\n`);
      process.stdout.write(`    why:     ${entry.why}\n`);
      process.stdout.write(`    fixture: ${entry.fixtureNeeded}\n`);
      process.stdout.write(`    owner:   ${entry.owner}\n\n`);
    }
  }

  // An allowlist entry for a mechanism that IS now guarded is stale: it hides
  // a future regression behind a permission that is no longer needed.
  const stale = allowlist.filter(
    (e) => results.find((r) => r.mutation.id === e.mutation)?.guarded === true,
  );
  if (stale.length > 0) {
    process.stdout.write(
      `STALE ALLOWLIST ENTRIES — now guarded, remove them so a regression is caught:\n` +
        stale.map((e) => `  ${e.mutation}\n`).join(''),
    );
    return 1;
  }

  if (unexpected.length === 0) {
    process.stdout.write(
      `GUARDED: ${results.length - unguarded.length} of ${results.length}, ` +
        `${known.length} allowlisted gap(s), 0 unexpected\n`,
    );
    return 0;
  }

  process.stdout.write(`UNEXPECTED UNGUARDED: ${unexpected.length}\n\n`);
  for (const r of unexpected) {
    process.stdout.write(`  ${r.mutation.id}\n    ${r.mutation.expectation}\n`);
  }
  process.stdout.write(
    '\nEach needs a NEW FIXTURE that depends on the mechanism. Relaxing an assertion, ' +
      'deleting a mutation, or allowlisting it without writing the fixture turns this ' +
      'measurement into a decoration.\n',
  );
  return 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  process.exitCode = await main();
}
