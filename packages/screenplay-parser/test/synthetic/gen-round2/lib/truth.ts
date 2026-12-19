/**
 * truth.json for the round-2 scripts, written from what the AUTHOR wrote —
 * never from a rendered file and never from the parser.
 *
 * The roster dedupes with the checker's own `norm` (imported, so the two
 * cannot drift): NFC, marks kept. gen-i-o's copy strips combining marks, and
 * on a Devanagari script it would quietly drop मोना from the roster as a
 * duplicate of मीना.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { norm } from '../../grade.mjs';
import type { AuthoredScene } from '../../gen-i-o/model.js';

export type Format = 'fountain' | 'fdx' | 'pdf' | 'txt';

export interface TruthScene {
  heading: string | null;
  number: string | null;
  speakers: string[];
  omitted: boolean;
  /** Not read by the checker: what this scene is testing. */
  trap?: string;
}

export interface TruthFile {
  id: string;
  kind: string;
  screenplay: boolean;
  formats: Format[];
  notes: string;
  scenes: TruthScene[];
  refusal?: string;
  password?: string;
}

/** A scene's truth from its authored blocks: every cue, in order of first cue, minus what the author marked as not a person. */
export function sceneTruth(s: AuthoredScene): TruthScene {
  const not = new Set(s.notCharacters ?? []);
  const speakers: string[] = [];
  for (const b of s.blocks) {
    // A joint cue (`A AND B`) is listed as printed, per the README.
    if (b.kind !== 'dialogue' || not.has(b.cue)) continue;
    if (!speakers.includes(b.cue)) speakers.push(b.cue);
  }
  return {
    heading: s.heading,
    number: s.number,
    speakers,
    omitted: false,
    ...(s.trap === undefined ? {} : { trap: s.trap }),
  };
}

export function roster(scenes: TruthScene[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of scenes) {
    for (const c of s.speakers) {
      if (seen.has(norm(c))) continue;
      seen.add(norm(c));
      out.push(c);
    }
  }
  return out;
}

/** One scene per line, like the hand-written truths beside these. */
export function truthJson(t: TruthFile): string {
  const scenes = t.scenes.map((s) => `    ${JSON.stringify(s)}`).join(',\n');
  return [
    '{',
    `  "id": ${JSON.stringify(t.id)},`,
    `  "kind": ${JSON.stringify(t.kind)},`,
    `  "screenplay": ${String(t.screenplay)},`,
    `  "formats": ${JSON.stringify(t.formats)},`,
    ...(t.refusal === undefined ? [] : [`  "refusal": ${JSON.stringify(t.refusal)},`]),
    ...(t.password === undefined ? [] : [`  "password": ${JSON.stringify(t.password)},`]),
    `  "notes": ${JSON.stringify(t.notes)},`,
    '  "scenes": [',
    scenes,
    '  ],',
    `  "characters": ${JSON.stringify(roster(t.scenes))}`,
    '}',
    '',
  ].join('\n');
}

export async function writeTruth(root: string, t: TruthFile): Promise<void> {
  await writeFile(path.join(root, t.id, 'truth.json'), truthJson(t));
}

// ---------------------------------------------------------------------------
// Self-checks: authoring mistakes, caught before the checker ever runs
// ---------------------------------------------------------------------------

const squash = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ');

/**
 * Every truth heading must be printed in the rendered text, and every truth
 * speaker must be printed as a cue somewhere in it. A heading the renderer
 * never printed would make the parser "miss" a scene nobody could see.
 */
export function checkPrinted(t: TruthFile, text: string): string[] {
  const body = squash(text);
  const problems: string[] = [];
  t.scenes.forEach((s, i) => {
    if (s.heading !== null && !body.includes(squash(s.heading))) problems.push(`scene ${i + 1}: heading "${s.heading}" is not printed`);
    for (const sp of s.speakers) if (!body.includes(squash(sp))) problems.push(`scene ${i + 1}: speaker "${sp}" is not printed`);
  });
  return problems;
}

/** Twins (one script in several containers) must carry one truth. */
export function checkTwins(a: TruthFile, b: TruthFile): string[] {
  const sa = JSON.stringify(a.scenes.map(({ heading, number, speakers, omitted }) => ({ heading, number, speakers, omitted })));
  const sb = JSON.stringify(b.scenes.map(({ heading, number, speakers, omitted }) => ({ heading, number, speakers, omitted })));
  return sa === sb ? [] : [`${a.id} and ${b.id} are twins but their scenes differ`];
}

export function report(id: string, problems: string[], summary: string): void {
  process.stdout.write(`${id}: ${summary}; self-check ${problems.length === 0 ? 'clean' : `${problems.length} PROBLEM(S)`}\n`);
  for (const p of problems) process.stdout.write(`    ${p}\n`);
  if (problems.length > 0) process.exitCode = 1;
}
