/**
 * Corpus consistency linter.
 *
 * WHAT THIS IS: a check that two HAND-WRITTEN artifacts agree with each other —
 * the fixture in scripts/ and its expectation in expected/. Both are authored
 * by a human. This file reads them and reports where they contradict.
 *
 * WHAT THIS IS NOT, AND MUST NEVER BECOME: a generator of expectations. It
 * never writes, never proposes a value to paste in, and has no --fix flag. The
 * moment a tool can produce the expected output, the corpus stops being an
 * independent statement of what the parser owes us and becomes a record of
 * what the parser already does — which is the one failure mode this whole
 * harness exists to prevent.
 *
 * The distinction in one line: it asserts the fixture and its expectation
 * agree, and authors neither.
 *
 * It exists because a human promise ("I backfilled those") is not a control.
 * Two expectations were wrong for several review rounds behind exactly such a
 * promise; see test/corpus/CHANGELOG.md.
 *
 * Every finding is a hard failure. Exit code 1, loudly, naming both sides.
 */

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { decodeXmlEntities, normalizeName } from '../src/text-utils.js';
import {
  EXPECTED_DIR,
  SCRIPTS_DIR,
  resolveCharacter,
  sourceAssertionLines,
  type ExpectedDoc,
} from './corpus-runner.js';

/** Extensions meaning the character is heard but never seen. Mirrors characters.ts. */
const ABSENT_EXTENSIONS = new Set(['V.O.', 'VO', 'VOICE OVER', 'FILTERED', 'FILTER']);

export interface LintFinding {
  fixture: string;
  check: string;
  detail: string;
}

/** Printed lines of a source file, markup stripped for fdx. */
function printedLines(scriptPath: string, source: string): string[] {
  if (scriptPath.endsWith('.fdx')) {
    return [...source.matchAll(/<Text\b[^>]*>([\s\S]*?)<\/Text>/g)].map((m) =>
      decodeXmlEntities(m[1] ?? '').trim(),
    );
  }
  return source.split(/\r?\n/).map((l) => l.trim());
}

interface CueAppearance {
  name: string;
  voiceOnly: boolean;
}

/** Parse a printed line that looks like a cue into a name and its extensions. */
function asCue(line: string): CueAppearance | null {
  const match = /^([^()]+?)\s*((?:\([^)]*\)\s*)+)$/.exec(line);
  if (!match) return null;
  const rawName = (match[1] ?? '').trim();
  const name = normalizeName(rawName);
  if (!name) return null;
  // A cue is short and has no sentence punctuation. This is deliberately
  // conservative: a false cue here would raise a false lint failure, and a
  // linter that cries wolf gets switched off.
  if (rawName.length > 40 || /[.!?,]$/.test(rawName)) return null;
  const extensions = [...(match[2] ?? '').matchAll(/\(([^)]*)\)/g)].map((m) =>
    (m[1] ?? '').trim().toUpperCase(),
  );
  return { name, voiceOnly: extensions.some((e) => ABSENT_EXTENSIONS.has(e)) };
}

/**
 * Derive, from the SOURCE alone, which cues are voice-only within their scene.
 *
 * Scene boundaries are approximated by the expectation's own slug list, found
 * verbatim in the source. That is sound here because the slug-verbatim check
 * below independently asserts those lines exist.
 */
function voiceOnlyByScene(lines: string[], expected: ExpectedDoc): Map<number, Set<string>> {
  const slugSet = new Set(expected.scenes.map((s) => s.slug.trim()));
  const boundaries: number[] = [];
  lines.forEach((line, i) => {
    if (slugSet.has(line)) boundaries.push(i);
  });

  const result = new Map<number, Set<string>>();
  for (let s = 0; s < boundaries.length; s += 1) {
    const from = boundaries[s] ?? 0;
    const to = boundaries[s + 1] ?? lines.length;
    const present = new Set<string>();
    const voiced = new Set<string>();
    const bare = new Set<string>();
    for (let i = from; i < to; i += 1) {
      const line = lines[i] ?? '';
      const cue = asCue(line);
      if (cue) {
        if (cue.voiceOnly) voiced.add(cue.name);
        else present.add(cue.name);
        continue;
      }
      // A cue with NO extension at all is just the bare name on its own line.
      // Recording these matters: without them a character who speaks plainly
      // in one beat and V.O. in another reads as voice-only for the whole
      // scene, and the linter fails a correct expectation. A linter that
      // cries wolf gets switched off, which costs more than it saves.
      if (line.length > 0 && line.length <= 40) bare.add(normalizeName(line));
    }
    for (const name of present) voiced.delete(name);
    for (const name of bare) voiced.delete(name);
    result.set(s, voiced);
  }
  return result;
}

export async function lintCorpus(): Promise<LintFinding[]> {
  const findings: LintFinding[] = [];
  const entries = (await readdir(SCRIPTS_DIR)).filter((f) => !f.startsWith('.')).sort();

  for (const entry of entries) {
    const name = entry.replace(/\.[^.]+$/, '');
    const scriptPath = path.join(SCRIPTS_DIR, entry);
    if (scriptPath.endsWith('.pdf')) continue;

    const source = await readFile(scriptPath, 'utf8');
    const expected = JSON.parse(
      await readFile(path.join(EXPECTED_DIR, `${name}.json`), 'utf8'),
    ) as ExpectedDoc;
    const add = (check: string, detail: string): void => {
      findings.push({ fixture: name, check, detail });
    };

    // --- 1. notes ---------------------------------------------------------
    if (!expected.notes || expected.notes.trim().length < 40) {
      add('notes-present', 'notes is missing or too short to describe the trap this fixture sets');
    } else if (!/EIGHTHS/i.test(expected.notes)) {
      add(
        'notes-eighths',
        'notes must state whether eighths is covered and why. An unstated eighths ' +
          'value is an estimate that nobody flagged as one.',
      );
    }

    // --- 2. mustNotSplitOn resolves ---------------------------------------
    const candidates = sourceAssertionLines(scriptPath, source);
    for (const forbidden of expected.mustNotSplitOn ?? []) {
      if (!candidates.has(forbidden)) {
        add(
          'mustnotsplit-resolves',
          `mustNotSplitOn ${JSON.stringify(forbidden)} matches no trimmed line in ${entry}. ` +
            'It can never fire, so it guards nothing while reading as coverage.',
        );
      }
    }

    for (const forbidden of expected.mustNotAppearInBody ?? []) {
      if (!candidates.has(forbidden) && !source.includes(forbidden)) {
        add(
          'mustnotappear-resolves',
          `mustNotAppearInBody ${JSON.stringify(forbidden)} does not occur in ${entry}, ` +
            'so it can never be leaked and the assertion guards nothing.',
        );
      }
    }

    // Same trap: a super the source never prints is an assertion that can only
    // ever pass, sitting in the file looking like coverage.
    for (const text of expected.expectedSupers ?? []) {
      if (!candidates.has(text)) {
        add(
          'expectedsupers-resolves',
          `expectedSupers ${JSON.stringify(text)} matches no trimmed line in ${entry}, ` +
            'so it names a line that does not exist and guards nothing.',
        );
      }
    }

    // --- 3. every expected slug appears verbatim in the source ------------
    const lines = printedLines(scriptPath, source);
    const lineSet = new Set(lines);
    for (const scene of expected.scenes) {
      if (scene.omitted) continue; // "47 OMITTED" prints differently from its slug
      if (scene.slug === '') continue; // synthetic whole-document scene
      if (lineSet.has(scene.slug.trim())) continue;
      // Numbered and keyword styles print affixes the slug deliberately drops.
      const embedded = lines.some((l) => l.includes(scene.slug.trim()));
      if (!embedded) {
        add(
          'slug-verbatim-in-source',
          `expected slug ${JSON.stringify(scene.slug)} appears nowhere in ${entry}. ` +
            'Either the slug was mistyped or the fixture was edited without the expectation.',
        );
      }
    }

    // --- 4. voice-only cues must be marked absent -------------------------
    const voiceOnly = voiceOnlyByScene(lines, expected);
    expected.scenes.forEach((scene, i) => {
      const shouldBeAbsent = voiceOnly.get(i);
      if (!shouldBeAbsent || shouldBeAbsent.size === 0) return;
      for (const character of scene.characters) {
        const resolved = resolveCharacter(character);
        if (!shouldBeAbsent.has(resolved.name)) continue;
        if (resolved.physicallyPresent) {
          add(
            'voice-only-presence',
            `scene ${i} (${JSON.stringify(scene.slug)}): every cue for ${resolved.name} in the ` +
              'SOURCE carries V.O. or FILTERED, so the character is heard and never seen, but ' +
              'the EXPECTATION marks physicallyPresent: true. One of the two is wrong. ' +
              'Fix the expectation only with the owner\'s approval, and log it in CHANGELOG.md.',
          );
        }
      }
    });
  }

  return findings;
}

export async function main(): Promise<number> {
  const findings = await lintCorpus();
  if (findings.length === 0) {
    process.stdout.write('CORPUS LINT CLEAN\n');
    return 0;
  }
  process.stdout.write(`CORPUS LINT FAILED — ${findings.length} finding(s)\n\n`);
  for (const f of findings) {
    process.stdout.write(`  ${f.fixture}  [${f.check}]\n    ${f.detail}\n\n`);
  }
  process.stdout.write(
    'These are contradictions between a fixture and its expectation. This tool does ' +
      'not fix them and never will — see the comment at the top of test/corpus-lint.ts.\n',
  );
  return 1;
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  process.exitCode = await main();
}
