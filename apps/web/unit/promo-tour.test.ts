/**
 * PROMO TOURS: the format's rules, and the three shipped tours held to them.
 *
 * The recorder (scripts/promo/record.mts) cannot run here — it needs the app
 * and a browser — so everything a tour can get wrong before a frame is filmed
 * is checked in this file: identity over position, no invented numbers, no
 * claim that a model builds the breakdown, no path tricks, and a reel that
 * stays a Short. The tours' choices are also checked against the invented
 * script's hand-written truth, so a tour cannot quietly depend on a scene or a
 * character the script does not have.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { BUILDS, FORBIDDEN_CLAIMS, MODEL, NEGATION, OWNED, claimsModelBuilds, mentionsModel } from '../../../scripts/promo/claims';
import {
  DEFAULT_RUN_FORMAT, answerMismatch, caption, card, click, defineTour, fixture, pause, remember, takesFor, testId, type as typeInto,
  upload, waitFor, type Requirement, type Step, type Target, type Tour,
} from '../../../scripts/promo/tour';
import { TOURS } from '../../../scripts/promo/tours/index';
import { CHARACTER, SCRIPT_FIXTURE } from '../../../scripts/promo/tours/common';
import { BOOK_PAGES, QUESTION, researchBooks } from '../../../scripts/promo/tours/research-books';
import { moodboard } from '../../../scripts/promo/tours/moodboard';
import { OPENED_SCENE, sceneStudio } from '../../../scripts/promo/tours/scene-studio';
import { plannedMs, runProblems, validateTour } from '../../../scripts/promo/validate';

const FIXTURES = join(fileURLToPath(new URL('.', import.meta.url)), '../../../scripts/promo/fixtures');

/** A minimal tour that passes, for each refusal below to break in exactly one way. */
function tour(over: { steps?: readonly Step[]; setup?: readonly Step[]; cleanup?: readonly Step[]; requires?: readonly Requirement[]; formats?: Tour['formats'] } = {}): Tour {
  return defineTour({
    id: 'sample',
    title: 'Sample',
    start: '/scene',
    formats: over.formats ?? ['reel', 'landscape'],
    requires: over.requires ?? [],
    setup: over.setup ?? [],
    cleanup: over.cleanup ?? [],
    steps: over.steps ?? [card('Scene Studio', 'From a screenplay to a breakdown'), caption('Drop in a screenplay')],
    endCard: { title: 'Costume AI', tagline: 'Script breakdown and costume design for film and TV' },
  });
}

const withSteps = (...extra: Step[]): Tour => tour({ steps: [card('Scene Studio', 'A line'), caption('A caption'), ...extra] });

describe('the shipped tours', () => {
  it('are the three this stream ships, each once', () => {
    expect(TOURS.map((t) => t.id).sort()).toEqual(['moodboard', 'research-books', 'scene-studio']);
  });

  it.each(TOURS.map((t) => [t.id, t] as const))('%s validates clean', (_id, t) => {
    expect(validateTour(t)).toEqual([]);
  });

  it.each(TOURS.map((t) => [t.id, t] as const))('%s plans a reel under the Shorts limit, and says how long', (_id, t) => {
    const ms = plannedMs(t, 'reel');
    // A plan of zero would pass any limit while planning nothing.
    expect(ms).toBeGreaterThan(10_000);
    expect(ms).toBeLessThanOrEqual(170_000);
  });

  it('upload only files that exist in scripts/promo/fixtures', () => {
    const named = TOURS.flatMap((t) => [...t.setup, ...t.steps, ...t.cleanup])
      .flatMap((s) => (s.kind === 'upload' && s.file.kind === 'fixture' ? [s.file.name] : []));
    expect(named).toContain(SCRIPT_FIXTURE);
    for (const name of named) expect(existsSync(join(FIXTURES, name)), `${name} is missing from scripts/promo/fixtures`).toBe(true);
  });
});

describe('a run never queues a take its own requirements are certain to refuse', () => {
  // Neither scene-studio nor moodboard can undo what it films (the script stays in the production; the app has
  // no way to delete a board), and each refuses to start while that is there. So a second format in the same
  // run, on the same account, can only be refused: the default run used to end "4 of 6 take(s) recorded".
  it('knows which tours leave a sample behind', () => {
    expect(TOURS.filter((t) => t.leavesBehind !== null).map((t) => t.id).sort()).toEqual(['moodboard', 'scene-studio']);
    expect(researchBooks.leavesBehind).toBeNull();
  });

  it('refuses both formats of such a tour in one run, naming what resets it', () => {
    const problems = runProblems(TOURS, ['reel', 'landscape']);
    expect(problems).toHaveLength(2);
    expect(problems.find((p) => p.startsWith('scene-studio:'))).toContain('a new promo account');
    expect(problems.find((p) => p.startsWith('moodboard:'))).toContain('a new promo account');
  });

  it('accepts the default run, one format of everything, and both formats of a tour that cleans up', () => {
    expect(runProblems(TOURS, [DEFAULT_RUN_FORMAT])).toEqual([]);
    expect(runProblems(TOURS, ['reel'])).toEqual([]);
    expect(runProblems([researchBooks], ['reel', 'landscape'])).toEqual([]);
  });

  it('plans the takes in tour order, each tour in the formats it records', () => {
    const landscapeOnly = defineTour({ ...sceneStudio, id: 'wide', leavesBehind: undefined, formats: ['landscape'] });
    expect(takesFor([researchBooks, landscapeOnly], ['reel', 'landscape']).map((t) => `${t.tour.id}:${t.format}`))
      .toEqual(['research-books:reel', 'research-books:landscape', 'wide:landscape']);
  });
});

describe('the tours against the invented script they upload', () => {
  interface Truth { characters: string[]; scenes: { heading: string; speakers: string[] }[] }
  const truth = JSON.parse(readFileSync(join(FIXTURES, 'web-series-episode.truth.json'), 'utf8')) as Truth;

  /** INT/EXT and time of day as the card's data-int-ext and data-tod carry them, from the printed heading. */
  const attrs = (heading: string): { 'data-int-ext': string; 'data-tod': string } => {
    const intExt = /^INT\.\/EXT\./.test(heading) ? 'int/ext' : /^INT\./.test(heading) ? 'int' : /^EXT\./.test(heading) ? 'ext' : '';
    const tod = (heading.split(' - ').pop() ?? '').trim().toLowerCase();
    return { 'data-int-ext': intExt, 'data-tod': tod };
  };

  it('follows a character the script really has', () => {
    expect(truth.characters).toContain(CHARACTER);
  });

  it('can reach that character as a chip: the cast filter shows six, and the script has no more', () => {
    expect(truth.characters.length).toBeGreaterThan(0);
    expect(truth.characters.length).toBeLessThanOrEqual(6);
  });

  it('opens exactly one of their scenes with the card attributes it names', () => {
    const theirs = truth.scenes.filter((s) => s.speakers.includes(CHARACTER));
    // COUNT BEFORE COLLECTION: an empty list would satisfy "exactly one match" vacuously below.
    expect(theirs.length).toBeGreaterThan(1);
    const matching = theirs.filter((s) => {
      const a = attrs(s.heading);
      return a['data-tod'] === OPENED_SCENE['data-tod'] && a['data-int-ext'] === OPENED_SCENE['data-int-ext'];
    });
    expect(matching.map((s) => s.heading)).toHaveLength(1);
  });
});

describe('the library tour asks a question its book answers on one page', () => {
  it('has every word of the question on page two and nowhere else', () => {
    const words = QUESTION.toLowerCase().split(/\s+/);
    expect(words.length).toBeGreaterThan(0);
    const pagesWith = BOOK_PAGES.map((p, i) => [i + 1, words.some((w) => p.toLowerCase().includes(w))] as const)
      .filter(([, hit]) => hit).map(([page]) => page);
    expect(pagesWith).toEqual([2]);
    for (const w of words) expect(BOOK_PAGES[1]?.toLowerCase()).toContain(w);
  });

  it('says on its first page that the book is a sample', () => {
    expect(BOOK_PAGES[0]).toMatch(/sample/i);
  });
});

describe('a target is an identity, never a position', () => {
  const smuggle = (extra: Record<string, unknown>): Target => Object.assign(testId('scene-card'), extra);

  it.each([['nth', 2], ['first', true], ['last', true], ['css', '.scene-card:nth-child(3)']])('refuses a "%s" field', (field, value) => {
    const problems = validateTour(withSteps(click(smuggle({ [field]: value }))));
    expect(problems.join('\n')).toContain(`unknown target field "${field}"`);
  });

  it('refuses a styling hook as an attribute', () => {
    expect(validateTour(withSteps(click(testId('scene-card', { attr: { class: 'is-selected' } })))).join('\n'))
      .toContain('only the app\'s data- and aria- attributes');
  });

  it('refuses an element target with nothing to identify it', () => {
    expect(validateTour(withSteps(click({ by: 'element' }))).join('\n')).toContain('needs a test id or an attribute');
  });

  it('refuses hasText of screen text the tour did not enter', () => {
    const problems = validateTour(withSteps(click(testId('scene-card', { hasText: 'INT. SELVEDGE STUDIO - DAY' }))));
    expect(problems.join('\n')).toContain('is not text this tour typed or uploaded');
  });

  it('accepts hasText of text the tour typed, but only once it has typed it', () => {
    const name = 'Evening looks (sample)';
    expect(validateTour(withSteps(typeInto(testId('moodboards-new-name'), name), waitFor(testId('moodboards-board', { hasText: name }))))).toEqual([]);
    expect(validateTour(withSteps(waitFor(testId('moodboards-board', { hasText: name })), typeInto(testId('moodboards-new-name'), name))).join('\n'))
      .toContain('is not text this tour typed or uploaded');
  });

  it('accepts an uploaded file name with or without its extension', () => {
    expect(validateTour(withSteps(
      upload(testId('file-input'), fixture('web-series-episode.pdf')),
      waitFor(testId('script-name', { hasText: 'web-series-episode' })),
    ))).toEqual([]);
  });

  it('refuses a placeholder read before it is remembered, and a name remembered twice', () => {
    const used = testId('research-point', { attrPrefix: { 'data-source': 'book:{{bookId}}:' } });
    expect(validateTour(withSteps(waitFor(used))).join('\n')).toContain('{{bookId}} is used before a remember step reads it');
    const read = remember(testId('research-book', { attr: { 'data-state': 'text' } }), 'data-document', 'bookId');
    expect(validateTour(withSteps(read, waitFor(used)))).toEqual([]);
    expect(validateTour(withSteps(read, read)).join('\n')).toContain('remembered twice');
  });

  it('remembers only data- attributes', () => {
    expect(validateTour(withSteps(remember(testId('research-book'), 'href', 'link'))).join('\n')).toContain('reads a data- attribute');
  });
});

describe('what a caption may say', () => {
  it('refuses a digit: a number on screen comes from the app', () => {
    expect(validateTour(withSteps(caption('Six scenes in 2 seconds'))).join('\n')).toContain('has a digit');
  });

  it('refuses a model word without model provenance, and accepts it with', () => {
    expect(validateTour(withSteps(caption('AI suggests a mood for each scene'))).join('\n')).toContain('names a model');
    expect(validateTour(withSteps(caption('A model suggests a mood for each scene', 'model')))).toEqual([]);
  });

  it('refuses "AI builds the scene-by-scene breakdown" even with provenance', () => {
    expect(validateTour(withSteps(caption('AI builds the scene-by-scene breakdown', 'model'))).join('\n'))
      .toContain('credits a model with the parser\'s work');
  });

  it('refuses the brand as cover for the claim', () => {
    expect(claimsModelBuilds('Costume AI builds the breakdown for you')).not.toBeNull();
  });

  it('accepts the brand, and an honest denial, with no provenance', () => {
    expect(validateTour(withSteps(caption('Costume AI reads your screenplay')))).toEqual([]);
    expect(validateTour(withSteps(caption('Nothing here is written by a model')))).toEqual([]);
    expect(validateTour(withSteps(caption('No model reads your script')))).toEqual([]);
  });

  it('does not let a denial in one clause excuse a model in the next', () => {
    expect(mentionsModel('No guesswork: AI picks the mood')).toBe(true);
    expect(mentionsModel('A.I. picks the mood')).toBe(true);
  });

  it('does not let a negation excuse a model it does not govern', () => {
    // Mood and costume briefs ARE model output; a leading "No…" or "Never…" must not hide that.
    expect(validateTour(withSteps(caption('No guesswork, AI picks a mood for every scene'))).join('\n')).toContain('names a model');
    expect(validateTour(withSteps(caption('Never start from a blank page, a model drafts each costume brief'))).join('\n'))
      .toContain('names a model');
    expect(mentionsModel('No guesswork and AI picks the mood')).toBe(true);
    expect(mentionsModel('No model reads your script, but AI picks the mood')).toBe(true);
    // ...while the careful sentences stay quiet: the negation governs the model word it precedes.
    expect(mentionsModel('FAKE provider — no spend, and nothing written by a model')).toBe(false);
    expect(mentionsModel('No script leaves this laptop and no model reads it')).toBe(false);
    expect(mentionsModel('Neither the script nor a model decides the scenes')).toBe(false);
  });

  it('refuses angle brackets: the captions become the post, and YouTube refuses them there', () => {
    expect(validateTour(withSteps(caption('Script > breakdown, by fixed rules'))).join('\n')).toContain('YouTube refuses < and >');
    // The tour title becomes the post's title.
    expect(validateTour({ ...tour(), title: 'Script -> breakdown' }).join('\n')).toContain('YouTube refuses < and >');
  });

  it('refuses a caption too long to read on a phone', () => {
    expect(validateTour(withSteps(caption('a'.repeat(81)))).join('\n')).toContain('at most 80');
  });

  it('refuses on-screen words outside the filmed steps', () => {
    expect(validateTour(tour({ setup: [caption('Setting up')] })).join('\n')).toContain('would never be seen');
  });
});

describe('the forbidden-claim patterns mirror tests/no-model-claims.spec.ts', () => {
  it.each([
    'Tell us about the project — or paste a script. AI builds the scene-by-scene breakdown automatically.',
    'The breakdown is generated by AI',
    'The model extracts the speaking cast',
    'Scene Generator',
  ])('flags "%s"', (s) => {
    expect(claimsModelBuilds(s)).not.toBeNull();
  });

  it.each([
    'FAKE provider — no spend, and nothing written by a model',
    'What a model contributed: a mood for this scene',
    'Generate reference images',
    'Costume AI',
  ])('passes "%s"', (s) => {
    expect(claimsModelBuilds(s)).toBeNull();
  });

  /*
   * The spec keeps its patterns inline and unexported, so they are read from
   * it as text: its four String.raw definitions, its gap, and each FORBIDDEN
   * pattern, rebuilt from those and compared with the promo's own RegExps.
   * Add, remove or change a pattern on either side and this fails.
   */
  const SPEC = readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '../tests/no-model-claims.spec.ts'), 'utf8');
  const specRaw = (name: string): string => {
    const m = new RegExp(String.raw`const ${name} = String\.raw\x60([^\x60]*)\x60;`).exec(SPEC);
    if (m?.[1] === undefined) throw new Error(`no-model-claims.spec.ts no longer defines ${name} as a String.raw`);
    return m[1];
  };

  it('defines the same model words, build verbs, owned things and negations', () => {
    expect(specRaw('MODEL')).toBe(MODEL);
    expect(specRaw('BUILDS')).toBe(BUILDS);
    expect(specRaw('OWNED')).toBe(OWNED);
    expect(specRaw('NEGATION')).toBe(NEGATION);
  });

  it('forbids exactly the same patterns, in the same order', () => {
    const gapTemplate = /const gap = \(n: number\): string => String\.raw`([^`]*)`;/.exec(SPEC)?.[1];
    if (gapTemplate === undefined) throw new Error('no-model-claims.spec.ts no longer defines gap(n) as a String.raw');
    const vars: Readonly<Record<string, string>> = { MODEL: specRaw('MODEL'), BUILDS: specRaw('BUILDS'), OWNED: specRaw('OWNED'), NEGATION: specRaw('NEGATION') };
    const expand = (template: string): string => template
      .replace(/\$\{gap\((\d+)\)\}/g, (_m, n: string) => expand(gapTemplate.replace('${n}', n)))
      .replace(/\$\{([A-Z]+)\}/g, (_m, name: string) => {
        const v = vars[name];
        if (v === undefined) throw new Error(`the spec's pattern uses \${${name}}, which this test does not know`);
        return v;
      });
    const block = /const FORBIDDEN[^=]*= \[([\s\S]*?)\n\];/.exec(SPEC)?.[1] ?? '';
    const spec = [...block.matchAll(/pattern:\s*(?:new RegExp\(`([^`]*)`,\s*'([a-z]*)'\)|\/((?:[^/\\\n]|\\.)+)\/([a-z]*))/g)]
      .map((m) => (m[1] === undefined ? new RegExp(m[3] ?? '', m[4]) : new RegExp(expand(m[1]), m[2])));
    // COUNT FIRST: a block this test failed to read would otherwise compare two empty lists.
    expect(spec).toHaveLength(FORBIDDEN_CLAIMS.length);
    expect(spec.length).toBeGreaterThan(0);
    expect(spec.map((r) => [r.source, r.flags])).toEqual(FORBIDDEN_CLAIMS.map((f) => [f.pattern.source, f.pattern.flags]));
  });
});

describe('the shape of a tour', () => {
  it('refuses a tour that does not open on a title card', () => {
    expect(validateTour(tour({ steps: [caption('A caption'), card('Late', 'A line')] })).join('\n')).toContain('must be a title card');
  });

  it('refuses a tour with no caption', () => {
    expect(validateTour(tour({ steps: [card('Scene Studio', 'A line'), pause(500)] })).join('\n')).toContain('no caption');
  });

  it.each(['../secret.pdf', 'scripts/a.pdf', 'Script.PDF', 'script.docx', '.pdf'])('refuses the fixture name %s', (name) => {
    expect(validateTour(withSteps(upload(testId('file-input'), fixture(name)))).join('\n')).toContain('must be a plain file name');
  });

  it('refuses a goto that leaves the app', () => {
    expect(validateTour(withSteps({ kind: 'goto', path: 'https://example.com/' })).join('\n')).toContain('a path on the app');
    expect(validateTour(withSteps({ kind: 'goto', path: '//example.com/' })).join('\n')).toContain('a path on the app');
  });

  it('refuses a step for a format the tour does not record', () => {
    const t = tour({ formats: ['landscape'], steps: [card('Scene Studio', 'A line'), caption('A caption'), { kind: 'pause', ms: 500, only: 'reel' }] });
    expect(validateTour(t).join('\n')).toContain('which this tour does not record');
  });

  it('refuses a reel planned over the Shorts limit', () => {
    const long = Array.from({ length: 20 }, () => pause(10_000));
    expect(validateTour(withSteps(...long)).join('\n')).toContain('so it stays a Short');
  });

  it('refuses a requirement that says nothing about how to set it up', () => {
    const t = tour({ requires: [{ kind: 'present', target: testId('empty'), state: 'visible', timeoutMs: 1000, why: ' ' }] });
    expect(validateTour(t).join('\n')).toContain('say what to set up');
  });
});

describe('a requirement the page reads only after hydration is asked of the app itself', () => {
  it('the mood board tour asks the consent API, not the page, whether a person has agreed', () => {
    // The board list is rendered on the server and the consent is fetched after hydration, so "the consent
    // form is absent once the boards have loaded" passed whenever the fetch took longer than the settle.
    const consent = moodboard.requires.filter((r) => r.kind === 'answer');
    expect(consent).toEqual([expect.objectContaining({ kind: 'answer', path: '/api/reference-consent', expect: { accepted: true } })]);
    const standIn = moodboard.requires.filter((r) => r.kind === 'absent' && r.target.by === 'element' && r.target.testId === 'ref-consent');
    expect(standIn).toEqual([]);
  });

  it('reads the answer strictly: every expected field, with exactly that value', () => {
    expect(answerMismatch({ version: '2026-12-14', accepted: true, name: 'Promo' }, { accepted: true })).toBeNull();
    expect(answerMismatch({ accepted: false }, { accepted: true })).toBe('accepted is false, not true');
    expect(answerMismatch({ accepted: 'true' }, { accepted: true })).toBe('accepted is "true", not true');
    expect(answerMismatch({}, { accepted: true })).toBe('accepted is missing, not true');
    expect(answerMismatch(null, { accepted: true })).toBe('the answer is not a JSON object');
    expect(answerMismatch([true], { accepted: true })).toBe('the answer is not a JSON object');
  });

  it('refuses an answer that is not an /api/ path, or that expects nothing', () => {
    const ask = (path: string, expected: Record<string, boolean>): Tour => tour({
      requires: [{ kind: 'answer', path, expect: expected, timeoutMs: 1000, why: 'agree to it first' }],
    });
    expect(validateTour(ask('/api/reference-consent', { accepted: true }))).toEqual([]);
    expect(validateTour(ask('https://example.com/api/x', { accepted: true })).join('\n')).toContain('an /api/ path on the app');
    expect(validateTour(ask('/moodboards', { accepted: true })).join('\n')).toContain('an /api/ path on the app');
    expect(validateTour(ask('/api/reference-consent', {})).join('\n')).toContain('expects nothing');
  });
});
