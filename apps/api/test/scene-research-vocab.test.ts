/**
 * SCENE RESEARCH — the vocabulary against the database. vocab.ts says 0157's CHECKs list the same keys; this holds
 * it to that, so a key added on one side cannot reach the page and then fail as a 500 on the first write.
 * Pure: it reads the migration file, not a database.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { DIALOGUE_RULE, EMOTION_KEYS, INTENT_KEYS, SAT_MAX, SAT_MIN, SHAPES, SHAPE_KEYS, SILHOUETTES, SKIN, dialogueLevelOf } from '../src/scene-research/vocab.js';

const SQL = readFileSync(fileURLToPath(new URL('../../../packages/db/migrations/0157_scene_research.sql', import.meta.url)), 'utf8');

/** The quoted values of the IN (...) list in the named constraint. */
function listIn(constraint: string): string[] {
  const at = SQL.indexOf(`"${constraint}"`);
  if (at < 0) throw new Error(`0157 has no constraint ${constraint}`);
  const list = /IN\s*\(([^)]*)\)/.exec(SQL.slice(at))?.[1];
  if (list === undefined) throw new Error(`${constraint} has no IN list`);
  return [...list.matchAll(/'([^']*)'/g)].map((m) => m[1] ?? '');
}
const same = (a: readonly string[], b: readonly string[]): void => {
  expect(a.length).toBeGreaterThan(0);
  expect([...a].sort()).toEqual([...b].sort());
};

describe('the vocabulary is the database\'s', () => {
  it('lists the emotions, intents, shapes, silhouettes and dialogue levels 0157 admits — no more, no fewer', () => {
    same(listIn('scene_research_scenes_emotion_valid'), EMOTION_KEYS);
    same(listIn('scene_research_scenes_intent_valid'), INTENT_KEYS);
    same(listIn('scene_research_story_shape_valid'), SHAPE_KEYS);
    same(listIn('scene_research_looks_silhouette_valid'), SILHOUETTES);
    same(listIn('scene_research_scenes_dialogue_valid'), DIALOGUE_RULE.map((r) => r.level));
  });
  it('has as many skin tones as 0157 admits', () => {
    expect(SQL).toMatch(/"skin_tone" BETWEEN 1 AND 6/);
    expect(SKIN).toHaveLength(6);
  });
});

describe('the rules the page states', () => {
  it('turns the script\'s line count into a level at the stated boundaries', () => {
    expect([0, 1, 9, 10, 24, 25, 400].map(dialogueLevelOf)).toEqual(['silent', 'light', 'light', 'medium', 'medium', 'heavy', 'heavy']);
  });
  it('keeps every story shape\'s curve inside 0–1, so no target can leave his saturation band', () => {
    expect(SHAPES).toHaveLength(8);
    for (const s of SHAPES) {
      for (let i = 0; i <= 200; i += 1) {
        const v = s.f(i / 200);
        if (!(Number.isFinite(v) && v >= 0 && v <= 1)) throw new Error(`impossible: ${s.key} gives ${v} at t=${i / 200}`);
      }
    }
    expect(SAT_MIN).toBeLessThan(SAT_MAX);
  });
});
