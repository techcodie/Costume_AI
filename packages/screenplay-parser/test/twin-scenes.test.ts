/**
 * TWIN SCENES — a scene repeated word for word — GET THEIR OWN FINGERPRINTS.
 *
 * The fingerprint is what a parsed scene's `p:<fingerprint>` key is made of, and every tag, analysis, costume span
 * and log entry anchors on that key. Two identical scenes used to share one, so whatever was attached to one landed
 * on the other. The rule (`sceneFingerprint` in src/scenes.ts): the first keeps the plain content hash, the n-th
 * identical repeat hashes `content#n`.
 *
 * What must NOT move is as important as what must: every scene that is not a repeat keeps exactly the hash it
 * always had, so no stored key on any script without twins changes. That is asserted over the whole corpus.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/parse.js';
import { normalizeName } from '../src/text-utils.js';
import type { Scene } from '../src/types.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPTS = path.join(HERE, 'corpus', 'scripts');

/** The formula every fingerprint used before twins were told apart — what a first occurrence must still equal. */
const plain = (s: Pick<Scene, 'slug' | 'body'>, suffix = ''): string =>
  createHash('sha256').update(`${normalizeName(s.slug)} ${normalizeName(s.body)}${suffix}`, 'utf8').digest('hex').slice(0, 32);

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);
const para = (type: string, text: string): string => `    <Paragraph Type="${type}">\n      <Text>${text}</Text>\n    </Paragraph>\n`;
const WAR_ROOM = para('Scene Heading', 'INT. WAR ROOM - NIGHT') + para('Action', 'VESNA studies the map.')
  + para('Character', 'VESNA') + para('Dialogue', 'November 3, 1991.');
const BRIDGE = para('Scene Heading', 'EXT. BRIDGE - DAY') + para('Action', 'DRAGUTIN MILOSAVLJEVIC crosses alone.')
  + para('Character', 'DRAGUTIN MILOSAVLJEVIC') + para('Dialogue', 'Not tonight.');
const FIELD = para('Scene Heading', 'EXT. FIELD - DAY') + para('Action', 'Wind across the wheat.');

/** The smallest FDX the extractor accepts — a structured format, so the boundaries are the paragraphs, not a margin guess. */
function fdx(...scenes: string[]): Uint8Array {
  return utf8('<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
    + '<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>\n'
    + scenes.join('') + '  </Content>\n</FinalDraft>\n');
}

async function scenesOf(...scenes: string[]): Promise<Scene[]> {
  const parsed = (await parseScreenplay(fdx(...scenes))).scenes;
  // A planted input that did not parse into the scenes it holds would make every assertion below about the INPUT.
  expect(parsed.map((s) => s.slug), 'the planted script did not parse into one scene per heading').toHaveLength(scenes.length);
  return parsed;
}

describe('twin scenes have their own fingerprints', () => {
  it('the first keeps the plain hash; the second and third repeats are #2 and #3; none collide', async () => {
    const [w1, bridge, w2, w3] = await scenesOf(WAR_ROOM, BRIDGE, WAR_ROOM, WAR_ROOM);
    if (w1 === undefined || bridge === undefined || w2 === undefined || w3 === undefined) throw new Error('four scenes asserted above');
    // They ARE twins: same slug, same body — otherwise this test would prove nothing about twins.
    expect([w2.slug, w2.body, w3.slug, w3.body]).toEqual([w1.slug, w1.body, w1.slug, w1.body]);

    expect(w1.fingerprint).toBe(plain(w1));
    expect(bridge.fingerprint).toBe(plain(bridge));
    expect(w2.fingerprint).toBe(plain(w1, '#2'));
    expect(w3.fingerprint).toBe(plain(w1, '#3'));
    expect(new Set([w1, bridge, w2, w3].map((s) => s.fingerprint)).size).toBe(4);
    // Still the parser's 32-hex shape, so every p: key check keeps accepting it.
    for (const s of [w2, w3]) expect(s.fingerprint).toMatch(/^[0-9a-f]{32}$/);
  });

  it('adding, removing or moving a scene that is not a twin moves no fingerprint, the twins included', async () => {
    const before = (await scenesOf(WAR_ROOM, BRIDGE, WAR_ROOM, WAR_ROOM)).map((s) => s.fingerprint);
    const added = (await scenesOf(FIELD, WAR_ROOM, BRIDGE, WAR_ROOM, WAR_ROOM)).map((s) => s.fingerprint);
    const removed = (await scenesOf(WAR_ROOM, WAR_ROOM, WAR_ROOM)).map((s) => s.fingerprint);
    const moved = (await scenesOf(WAR_ROOM, WAR_ROOM, BRIDGE, WAR_ROOM)).map((s) => s.fingerprint);

    expect(added.slice(1)).toEqual(before);
    expect(removed).toEqual([before[0], before[2], before[3]]);
    expect(moved).toEqual([before[0], before[2], before[1], before[3]]);
  });

  it('on every corpus script, every first occurrence keeps exactly the plain hash it always had; repeats follow the rule', async () => {
    const files = (JSON.parse(readFileSync(path.join(HERE, 'corpus', 'parser-baseline.json'), 'utf8')) as { fixtures: string[] }).fixtures;
    let firsts = 0;
    let repeats = 0;
    let scripts = 0;
    for (const file of files) {
      let scenes: Scene[];
      try {
        scenes = (await parseScreenplay(new Uint8Array(readFileSync(path.join(SCRIPTS, file))))).scenes;
      } catch {
        continue; // the deliberately hostile fixtures (encrypted, no ToUnicode) — parser-version.test.ts records those
      }
      scripts += 1;
      const seen = new Map<string, number>();
      for (const s of scenes) {
        const content = `${normalizeName(s.slug)} ${normalizeName(s.body)}`;
        const ordinal = (seen.get(content) ?? 0) + 1;
        seen.set(content, ordinal);
        // The whole-document fallback hashes the text alone (no slug); it is always the only scene, so never a twin.
        const expected = s.boundaryRuleId === 'fallback.whole-document'
          ? createHash('sha256').update(normalizeName(s.body), 'utf8').digest('hex').slice(0, 32)
          : plain(s, ordinal === 1 ? '' : `#${ordinal}`);
        expect([file, s.index, s.fingerprint]).toEqual([file, s.index, expected]);
        if (ordinal === 1) firsts += 1; else repeats += 1;
      }
    }
    // Non-vacuous: a corpus that parsed into nothing would pass the loops above having checked nothing. Observed when
    // written: 54 scripts, 336 first occurrences, 1 repeat (text-omitted.txt's second OMITTED placeholder).
    expect(scripts).toBeGreaterThanOrEqual(54);
    expect(firsts).toBeGreaterThanOrEqual(336);
    expect(repeats).toBeGreaterThanOrEqual(1);
    // Every corpus script, parsed in one test: the default 5s timed out under load, and each fixture adds to it.
  }, 120_000);

  it('two OMITTED placeholders — the twin a shooting script actually has — are two scenes, not one', async () => {
    // text-omitted.txt prints 47 OMITTED and 48 OMITTED: the same slug and no body, so the same content. Matched by
    // the production's own numbers, never by position.
    const scenes = (await parseScreenplay(new Uint8Array(readFileSync(path.join(SCRIPTS, 'text-omitted.txt'))))).scenes;
    const omitted = scenes.filter((s) => s.omitted);
    expect(omitted.map((s) => s.displayNumber)).toEqual(['47', '48']);
    const [s47, s48] = omitted;
    if (s47 === undefined || s48 === undefined) throw new Error('two omitted scenes asserted above');
    expect([s47.slug, s47.body]).toEqual([s48.slug, s48.body]);
    expect(s47.fingerprint).toBe(plain(s47));
    expect(s48.fingerprint).toBe(plain(s47, '#2'));
  });
});
