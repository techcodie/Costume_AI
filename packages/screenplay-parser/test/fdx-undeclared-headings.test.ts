/**
 * A Final Draft file whose headings are not Scene Heading paragraphs.
 *
 * Found by the synthetic script s13-fdx-headings-as-action (8 scenes): every
 * slugline was an ACTION paragraph, as happens when a writer types the heading
 * in the action element or pastes it in, and the parser returned NO SCENES.
 * A Final Draft file was read on its declared types alone, and a file that
 * declares no heading at all declared no boundary. That mechanism did not
 * describe the file; it answered "no scenes" anyway.
 *
 * The source is the corpus fixture fdx-headings-as-action, invented in the
 * corpus's anonymised vocabulary.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';
import { withDisabled } from '../src/mutation.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = path.join(HERE, 'corpus', 'scripts', 'fdx-headings-as-action.fdx');
const NO_HEADINGS = path.join(HERE, 'corpus', 'scripts', 'fdx-undeclared-no-headings.fdx');

/** A Final Draft file of these paragraphs, in order. */
function fdx(paragraphs: readonly (readonly [string, string])[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>',
    '<FinalDraft DocumentType="Script" Template="No" Version="5">',
    '<Content>',
    ...paragraphs.map(([type, text]) => `<Paragraph Type="${type}"><Text>${text}</Text></Paragraph>`),
    '</Content>',
    '</FinalDraft>',
  ].join('\n');
}

describe('an fdx with no Scene Heading paragraph', () => {
  it('reads its headings from the rules, with the declared cues kept', async () => {
    const r = await parseScreenplay(await readFile(FIXTURE, 'utf8'), { format: 'fdx' });
    expect(r.scenes.map((s) => ({ slug: s.slug, who: s.characters.map((c) => c.cue) }))).toEqual([
      { slug: "INT. VESNA'S FLAT - NIGHT", who: ['VESNA', 'ALEXEI'] },
      { slug: 'EXT. TRUCK DEPOT - DAY', who: ['DRAGUTIN', 'ALEXEI'] },
      { slug: 'INT. TRAM DEPOT OFFICE - NIGHT', who: ['VESNA', 'ALEXEI'] },
    ]);
  });

  it('a file that declares its headings is still read on its declared types', async () => {
    const source = (await readFile(FIXTURE, 'utf8')).replace(
      '<Paragraph Type="Action">\n      <Text>INT. VESNA',
      '<Paragraph Type="Scene Heading">\n      <Text>INT. VESNA',
    );
    const r = await parseScreenplay(source, { format: 'fdx' });
    // Pins WHERE THE PREMISE ENDS, not a claim that this outcome is right for
    // such a file: one declared heading keeps the file on its declared types,
    // so the two headings typed as Action start no scene, exactly as before
    // the fall-through existed. A file that mixes the two is not solved —
    // but it is no longer short in silence: the warning counts them.
    expect(r.scenes.map((s) => s.slug)).toEqual(["INT. VESNA'S FLAT - NIGHT"]);
    const mixed = r.warnings.filter((w) => w.code === 'mixed_header_styles');
    expect(mixed).toHaveLength(1);
    expect(mixed[0]?.message).toMatch(/^2 paragraphs are typed as Action/);
    // Named by line, never by text.
    expect(mixed[0]?.message).not.toContain('TRUCK DEPOT');
    const typedAsAction = r.lines
      .filter((l) => l.declaredType === 'action' && /^(?:INT|EXT)\./.test(l.text))
      .map((l) => l.index);
    expect(typedAsAction).toHaveLength(2);
    expect(mixed[0]?.lineIndex).toBe(typedAsAction[0]);
  });

  it('a file that declares every heading gets no such warning', async () => {
    const source = (await readFile(FIXTURE, 'utf8')).replace(
      /<Paragraph Type="Action">(\s*<Text>(?:INT|EXT)\.)/g,
      '<Paragraph Type="Scene Heading">$1',
    );
    const r = await parseScreenplay(source, { format: 'fdx' });
    expect(r.scenes).toHaveLength(3);
    expect(r.warnings.map((w) => w.code)).not.toContain('mixed_header_styles');
  });

  it('counts a SCENE n heading typed as Action too', async () => {
    const r = await parseScreenplay(fdx([
      ['Scene Heading', 'INT. TRAM DEPOT OFFICE - NIGHT'],
      ['Action', 'VESNA counts the tickets.'],
      ['Character', 'VESNA'],
      ['Dialogue', 'One short.'],
      ['Action', 'SCENE 2 - EXT. TRUCK DEPOT - DAY'],
      ['Action', 'ALEXEI waits by the gate.'],
      ['Character', 'ALEXEI'],
      ['Dialogue', 'Again.'],
    ]), { format: 'fdx' });
    expect(r.scenes).toHaveLength(1);
    const mixed = r.warnings.filter((w) => w.code === 'mixed_header_styles');
    expect(mixed).toHaveLength(1);
    expect(mixed[0]?.message).toMatch(/^1 paragraph is typed as Action/);
  });

  it('does not count a locations index before the first declared heading: front matter belongs to no scene', async () => {
    // Found on the synthetic zb-front-matter: a LOCATIONS page lists every
    // place as a slugline, typed as Action, before the first Scene Heading.
    // Nothing there is folded into a scene before it, so the warning's claim
    // would be false. The same lines AFTER a declared heading are counted,
    // which is what shows the rule reads them as headings at all.
    const INDEX = [
      ['Action', 'LOCATIONS'],
      ['Action', 'INT. TRAM DEPOT OFFICE'],
      ['Action', 'EXT. TRUCK DEPOT'],
    ] as const;
    const SCENE = [
      ['Scene Heading', 'INT. TRAM DEPOT OFFICE - NIGHT'],
      ['Action', 'VESNA counts the tickets.'],
      ['Character', 'VESNA'],
      ['Dialogue', 'One short.'],
    ] as const;
    const before = await parseScreenplay(fdx([...INDEX, ...SCENE]), { format: 'fdx' });
    expect(before.scenes).toHaveLength(1);
    expect(before.warnings.map((w) => w.code)).not.toContain('mixed_header_styles');

    const after = await parseScreenplay(fdx([...SCENE, ...INDEX]), { format: 'fdx' });
    const mixed = after.warnings.filter((w) => w.code === 'mixed_header_styles');
    expect(mixed).toHaveLength(1);
    expect(mixed[0]?.message).toMatch(/^2 paragraphs are typed as Action/);
  });
});

/**
 * THE FALL-THROUGH RUNS THE RULES THAT READ A HEADING BY ITS TEXT, NOT THE
 * CUSTOM STYLE.
 *
 * slug.custom.v1 reads a bare heading by the blank line above it, and a Final
 * Draft file records no blank lines: only the first paragraph passed, so a
 * file with no heading at all came back as ONE scene headed by its first
 * paragraph, at full confidence, with no warning. The same words as text come
 * back with no scenes and a warning, and so must the fdx.
 */
describe('an fdx with no heading of any kind', () => {
  it('comes back with no scenes and says no heading format was found', async () => {
    const r = await parseScreenplay(await readFile(NO_HEADINGS, 'utf8'), { format: 'fdx' });
    expect(r.profile.style).toBe('none');
    expect(r.profile.candidateCounts.custom).toBe(0);
    expect(r.scenes).toHaveLength(0);
    expect(r.warnings.map((w) => w.code)).toContain('no_header_style_detected');
  });

  it('is the separation premise that keeps it so: disabled, the first paragraph heads one scene', async () => {
    const r = await withDisabled('custom:needs-separation', async () =>
      parseScreenplay(await readFile(NO_HEADINGS, 'utf8'), { format: 'fdx' }));
    expect(r.profile.style).toBe('custom');
    expect(r.scenes).toHaveLength(1);
  });

  it('the text form of the same words agrees: no scenes', async () => {
    // The fixture's paragraphs, set as a text file with cues and dialogue at
    // their margins and a blank line between paragraphs.
    const source = await readFile(NO_HEADINGS, 'utf8');
    const paragraphs = [...source.matchAll(/<Paragraph Type="([^"]+)">\s*<Text>([^<]*)<\/Text>/g)]
      .map((m) => [m[1] ?? '', m[2] ?? ''] as const);
    expect(paragraphs.length).toBeGreaterThan(4);
    const text = paragraphs.map(([type, words]) =>
      type === 'Character' ? `${' '.repeat(22)}${words}` : type === 'Dialogue' ? `${' '.repeat(10)}${words}\n` : `${words}\n`,
    ).join('\n');
    const r = await parseScreenplay(text, { format: 'text' });
    expect(r.scenes).toHaveLength(0);
  });
});

/**
 * THE NAMED REFUSAL IS REACHABLE FROM AN FDX NOW. A file that declares no
 * heading is no longer read on its declared types, so recogniseNonScreenplay
 * runs on it as on a text file. A stage play pasted into Final Draft as
 * Action paragraphs — speech after the speaker's name on the same line, ACT
 * and SCENE divisions — is refused by name, with no scenes and no cast,
 * where it came back with no scenes and no warning.
 */
describe('a stage play pasted into an fdx as Action paragraphs', () => {
  it('is refused by name as a stage play', async () => {
    const play = fdx([
      ['Action', 'ACT ONE'],
      ['Action', 'SCENE 1'],
      ['Action', 'A drawing room. Evening.'],
      ['Action', 'VESNA. You are late.'],
      ['Action', 'ALEXEI. The trams were stopped at the bridge.'],
      ['Action', 'VESNA. They are always stopped at the bridge.'],
      ['Action', 'ALEXEI. Then I am always late.'],
      ['Action', 'SCENE 2'],
      ['Action', 'The same room. Later.'],
      ['Action', 'VESNA. Still late.'],
      ['Action', 'ALEXEI. Still the trams.'],
    ]);
    const r = await parseScreenplay(play, { format: 'fdx' });
    expect(r.warnings.map((w) => w.code)).toContain('stage_play_script');
    expect(r.scenes).toHaveLength(0);
    expect(r.characters).toHaveLength(0);
  });
});

/**
 * AN UNFORMATTED PASTE — EVERY PARAGRAPH GENERAL — FALLS THROUGH TOO, AND IS
 * NOT SOLVED. Pinned so a change to it is seen, not as the right answer.
 *
 * General declares no cue either, so the dialogue gate finds no cue under any
 * of the intext candidates and refuses them all. The result is the
 * whole-document scene, and it says so (whole_document_one_scene) — where
 * before the fall-through it was no scenes and no warning.
 */
describe('an fdx whose every paragraph is General', () => {
  it('ends as the whole-document scene, and says so', async () => {
    const source = (await readFile(FIXTURE, 'utf8')).replace(/Paragraph Type="[^"]+"/g, 'Paragraph Type="General"');
    expect(source).not.toMatch(/Paragraph Type="(?!General)/);
    const r = await parseScreenplay(source, { format: 'fdx' });
    expect(r.profile.candidateCounts.intext).toBe(3);
    expect(r.profile.gates.rejections).toContainEqual({ style: 'intext', by: 'dialogue' });
    expect(r.scenes).toHaveLength(1);
    expect(r.scenes[0]?.boundaryRuleId).toBe('fallback.whole-document');
    expect(r.warnings.map((w) => w.code)).toContain('whole_document_one_scene');
  });
});
