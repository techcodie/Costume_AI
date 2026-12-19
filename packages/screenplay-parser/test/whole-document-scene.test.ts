/**
 * THE WHOLE DOCUMENT AS ONE SCENE IS NEVER RETURNED QUIETLY.
 *
 * When no line can be confirmed as the start of a scene but something in the
 * document looked like a heading, the parser returns the document as ONE
 * scene — a best effort over observed evidence. For this product that is the
 * worst result a screenplay can get: an 8-scene film reads as "1 scene", with
 * every page and every speaker in it, and a costume director who finds one
 * missing scene stops trusting the tool.
 *
 * It was not always said. With no style surviving, `no_header_style_detected`
 * fired, and the page renders it as "scene boundaries are a best effort" —
 * which does not say there ARE no boundaries. And when a style WAS chosen but
 * no line could start a scene under it, nothing was said at all: the
 * two-column ad script came back as one scene with only a margin warning.
 *
 * So the one-scene result now carries `whole_document_one_scene`, in words
 * that say exactly that, wherever it is produced.
 */
import { describe, expect, it } from 'vitest';

import { parseScreenplay } from '../src/index.js';

const CUE = ' '.repeat(22);
const DIALOGUE = ' '.repeat(10);

const ONE = 'whole_document_one_scene';

describe('the whole-document scene always says what it is', () => {
  it('no style survived: one scene, and the warning says the whole document is one scene', async () => {
    // A heading-shaped line with no cue anywhere: intext finds a candidate,
    // the dialogue gate rejects it, nothing survives.
    const r = await parseScreenplay([
      'INT. HARBOUR OFFICE - NIGHT',
      '',
      'VESNA files a manifest in a navy wool coat. Nobody speaks.',
      '',
      'The clock ticks. The ship is late.',
      '',
    ].join('\n'));
    expect(r.scenes).toHaveLength(1);
    expect(r.scenes[0]?.boundaryRuleId).toBe('fallback.whole-document');
    const w = r.warnings.filter((x) => x.code === ONE);
    expect(w).toHaveLength(1);
    expect(w[0]?.severity).toBe('warn');
    expect(w[0]?.message).toMatch(/whole document is shown as ONE scene/);
  });

  it('a style was chosen but no line starts a scene under it: no longer silent', async () => {
    // Forcing a style the document does not use reaches the same branch an
    // upload reaches when profiling and promotion disagree. The heading has NO
    // time of day: under the numbered style slug.unnumbered.v1 reads a strict
    // unnumbered heading as a scene (next test), so the probe must not be one.
    const r = await parseScreenplay([
      'INT. HARBOUR OFFICE',
      '',
      'VESNA files a manifest.',
      '',
      `${CUE}VESNA`,
      `${DIALOGUE}The ship is late again.`,
      '',
    ].join('\n'), { forceHeaderStyle: 'numbered' });
    expect(r.scenes).toHaveLength(1);
    expect(r.scenes[0]?.boundaryRuleId).toBe('fallback.whole-document');
    const w = r.warnings.filter((x) => x.code === ONE);
    expect(w).toHaveLength(1);
    expect(w[0]?.message).toMatch(/"numbered"/);
  });

  it('with a time of day the same heading IS a scene under the numbered style — unnumbered, not a fallback', async () => {
    const r = await parseScreenplay([
      'INT. HARBOUR OFFICE - NIGHT',
      '',
      'VESNA files a manifest.',
      '',
      `${CUE}VESNA`,
      `${DIALOGUE}The ship is late again.`,
      '',
    ].join('\n'), { forceHeaderStyle: 'numbered' });
    expect(r.scenes.map((s) => [s.boundaryRuleId, s.displayNumber, s.slug])).toEqual([
      ['slug.unnumbered.v1', null, 'INT. HARBOUR OFFICE - NIGHT'],
    ]);
    expect(r.warnings.map((x) => x.code)).not.toContain(ONE);
    // Nothing in this script is numbered, so the warning must not say it is.
    const unnumbered = r.warnings.filter((x) => x.code === 'unnumbered_scene');
    expect(unnumbered).toHaveLength(1);
    expect(unnumbered[0]?.message).toContain('no scene in this script carries a printed number');
    expect(unnumbered[0]?.message).not.toContain('whose scenes are numbered');
  });

  it('nothing looked like a heading: zero scenes, and no claim that anything is one scene', async () => {
    const r = await parseScreenplay('A letter about the harbour.\n\nIt says nothing about scenes.\n');
    expect(r.scenes).toHaveLength(0);
    expect(r.warnings.map((x) => x.code)).not.toContain(ONE);
  });

  it('a script whose scenes were found does not carry it', async () => {
    const r = await parseScreenplay([
      'INT. HARBOUR OFFICE - NIGHT',
      '',
      `${CUE}VESNA`,
      `${DIALOGUE}The ship is late again.`,
      '',
      'EXT. QUAY - DAWN',
      '',
      `${CUE}DRAGUTIN MILOSAVLJEVIC`,
      `${DIALOGUE}It came in at four.`,
      '',
    ].join('\n'));
    expect(r.scenes).toHaveLength(2);
    expect(r.warnings.map((x) => x.code)).not.toContain(ONE);
  });
});
