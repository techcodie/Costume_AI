/**
 * RE-PARSING A DRAFT WHOSE TWIN SCENES WERE STORED UNDER ONE FINGERPRINT.
 *
 * The parser now tells twins apart (`sceneFingerprint` in packages/screenplay-parser/src/scenes.ts): the first keeps
 * the plain content hash, the n-th identical repeat hashes `content#n`. A draft parsed BEFORE that holds every twin
 * under the plain hash. When it is re-parsed, the first new twin must meet the FIRST old row and the later twins
 * their own rows by heading and occurrence — `matchScenes` used to keep the LAST old row per fingerprint, which
 * matched the first twin to the last and crossed the twins' approvals and edits.
 *
 * Pure: `matchScenes` takes rows and parsed scenes, no database.
 */
import { describe, expect, it } from 'vitest';
import { parseScreenplay, type Scene } from '@costume/screenplay-parser';

import { matchScenes } from '../src/reparse.js';

const para = (type: string, text: string): string => `    <Paragraph Type="${type}">\n      <Text>${text}</Text>\n    </Paragraph>\n`;
const WAR_ROOM = para('Scene Heading', 'INT. WAR ROOM - NIGHT') + para('Action', 'VESNA studies the map.')
  + para('Character', 'VESNA') + para('Dialogue', 'November 3, 1991.');
const BRIDGE = para('Scene Heading', 'EXT. BRIDGE - DAY') + para('Action', 'DRAGUTIN MILOSAVLJEVIC crosses alone.');
const fdx = (...scenes: string[]): Uint8Array => new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
  + '<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>\n' + scenes.join('') + '  </Content>\n</FinalDraft>\n');

/**
 * The fingerprints a parser before the twin rule stored: the plain content hash, the same for every twin. The first
 * occurrence still carries exactly that hash (the parser's twin-scenes test pins it), so each scene's old fingerprint
 * is the fingerprint of the first scene with its slug and body — taken from the parser, not re-implemented here.
 */
function before(scenes: Scene[]): string[] {
  const first = new Map<string, string>();
  return scenes.map((s) => {
    const content = `${s.slug}\u0001${s.body}`;
    const fp = first.get(content) ?? s.fingerprint;
    first.set(content, fp);
    return fp;
  });
}

describe('a re-parse meets each twin with its own old row', () => {
  it('a draft stored before twins were told apart: first twin by fingerprint to the FIRST row, the others by heading', async () => {
    const parsed = (await parseScreenplay(fdx(WAR_ROOM, BRIDGE, WAR_ROOM, WAR_ROOM))).scenes;
    expect(parsed.map((s) => s.slug)).toEqual(['INT. WAR ROOM - NIGHT', 'EXT. BRIDGE - DAY', 'INT. WAR ROOM - NIGHT', 'INT. WAR ROOM - NIGHT']);
    // The old parse, row by row, in order_key order; the three twins share one fingerprint, as stored before the rule.
    const names = ['war-room-first', 'bridge', 'war-room-second', 'war-room-third'];
    const old = before(parsed);
    const existing = parsed.map((s, i) => ({
      id: names[i] ?? 'unnamed', scene_index: i, fingerprint: old[i] ?? 'missing',
      slug_fingerprint: s.slugFingerprint, slug_occurrence: s.slugOccurrence, status: 'draft',
    }));
    // The premise: the old rows really do share a fingerprint, and the new parse really does not.
    expect(new Set(existing.map((e) => e.fingerprint)).size).toBe(2);
    expect(new Set(parsed.map((s) => s.fingerprint)).size).toBe(4);

    const matched = matchScenes(existing, parsed).map((m) => [m.old?.id ?? null, m.how]);
    expect(matched).toEqual([
      ['war-room-first', 'fingerprint'],
      ['bridge', 'fingerprint'],
      ['war-room-second', 'slug'],
      ['war-room-third', 'slug'],
    ]);
  });

  it('a draft stored after the rule: every twin is met by its own fingerprint', async () => {
    const parsed = (await parseScreenplay(fdx(WAR_ROOM, BRIDGE, WAR_ROOM))).scenes;
    expect(parsed).toHaveLength(3);
    const names = ['war-room-first', 'bridge', 'war-room-second'];
    const existing = parsed.map((s, i) => ({
      id: names[i] ?? 'unnamed', scene_index: i, fingerprint: s.fingerprint,
      slug_fingerprint: s.slugFingerprint, slug_occurrence: s.slugOccurrence, status: 'approved',
    }));
    expect(matchScenes(existing, parsed).map((m) => [m.old?.id ?? null, m.how])).toEqual([
      ['war-room-first', 'fingerprint'], ['bridge', 'fingerprint'], ['war-room-second', 'fingerprint'],
    ]);
  });
});
