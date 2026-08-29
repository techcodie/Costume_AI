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
