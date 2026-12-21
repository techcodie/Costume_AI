/**
 * THE BREAKDOWN AS A DOCUMENT FOR THE DIRECTOR — the pure half (0233).
 *
 * No database: the freeze, the provenance counts, the change list between two
 * versions and a version's state. Scene keys and costume keys only; the corpus
 * vocabulary only.
 */
import { describe, expect, it } from 'vitest';

import {
  LINK_DAYS, NothingToSend, changesBetween, checkDecision, checkLink, checkSend, decisionState, documentProvenance, freezeBreakdown,
  numbersAnyScene, sendRefusal, type FrozenBreakdown,
} from '../src/breakdown/approval-document.js';
import type { BreakdownExport, ExportCostume, ExportScene } from '../src/breakdown/export-view.js';

let rows = 0;
/** A scene as the export emits it, with a row id the freeze must drop. */
function scene(key: string, over: Partial<ExportScene> = {}): ExportScene {
  rows += 1;
  return {
    id: `0000000${rows % 10}-0000-4000-8000-0000000000${String(rows).padStart(2, '0')}`,
    key,
    identifier: String(rows),
    identifierFrom: 'position',
    slug: 'INT. WAR ROOM - NIGHT',
    intExt: 'INT.',
    location: 'WAR ROOM',
    timeOfDayRaw: 'NIGHT',
    timeOfDay: 'night',
    timeOfDayInherited: false,
    printedPageStart: null,
    pageStart: 1,
    pageFrom: 'physical',
    eighths: 3,
    eighthsSource: 'measured',
    omitted: false,
    storyDay: { index: 1, provenance: 'observed', openTransitions: 0, settledTransitions: 0 },
    cast: [{ name: 'VESNA', speaking: true }],
    costumes: [],
    brief: null,
    analysed: false,
    elements: [],
    ...over,
  };
}

function costume(key: string, over: Partial<ExportCostume> = {}): ExportCostume {
  return {
    key, character: 'VESNA', ordinal: 1, ofTotal: 1, firstSceneIdentifier: '1', firstSceneFrom: 'position',
    isFirstScene: true, sceneCount: 1, question: null,
    garments: [{ item: 'wool coat', specified: [{ kind: 'colour', word: 'grey' }], chosen: [], states: [], contingent: false }],
    note: null, described: true, ...over,
  };
}

function exported(scenes: ExportScene[]): BreakdownExport {
  return {
    scriptId: '11111111-1111-4111-8111-111111111111', filename: 'draft-3.fdx', projectTitle: 'Checks', parserVersion: '0.6.2',
    generatedAt: '2026-12-19T01:00:00.000Z', headingsTimed: { printed: scenes.length, resolved: scenes.length, scenes: scenes.length },
    storyDayCount: 1, scenes, scenesNotAnalysed: scenes.filter((s) => !s.analysed).length, unresolvableSpanKeys: 0,
    allEighthsMeasured: true, elementCategories: [],
  };
}

const studio = { studioName: 'Constraint Co', sample: false };
const freeze = (scenes: ExportScene[]): FrozenBreakdown => freezeBreakdown(exported(scenes), studio);

describe('freezeBreakdown', () => {
  it('drops every scene row id and keeps the derived key', () => {
    const doc = freeze([scene('p:fp-1'), scene('m:9c1e'), scene('a:3')]);
    expect(doc.scenes.map((s) => s.key)).toEqual(['p:fp-1', 'm:9c1e', 'a:3']);
    for (const s of doc.scenes) expect(Object.keys(s)).not.toContain('id');
    expect(JSON.stringify(doc)).not.toMatch(/"id"\s*:/);
    expect(doc.schema).toBe(1);
    expect(doc.studioName).toBe('Constraint Co');
    expect(doc.scriptFilename).toBe('draft-3.fdx');
    expect(doc.builtAt).toBe('2026-12-19T01:00:00.000Z');
    expect(Object.keys(doc)).not.toContain('scriptId');
  });

  it('throws on a key that is the row id, the fallback breakdownKeyOf takes without a fingerprint', () => {
    expect(() => freeze([scene('p:fp-1'), scene('3f0c1a52-7a1e-4b8e-9d0c-2b6f5e4a1c90')])).toThrow(/^impossible: .*not a derived key/);
    expect(() => freeze([scene('x:fp-1')])).toThrow(/^impossible:/);
    expect(() => freeze([scene('p:')])).toThrow(/^impossible:/);
  });

  it('throws on one key twice', () => {
    expect(() => freeze([scene('p:fp-1'), scene('p:fp-1')])).toThrow(/^impossible: the scene key p:fp-1 appears twice/);
  });

  it('refuses a breakdown of zero scenes rather than freezing one', () => {
    expect(() => freeze([])).toThrow(NothingToSend);
  });
});

describe('documentProvenance', () => {
  it('counts a costume ONCE however many scenes repeat it, and says which were described', () => {
    const coat = costume('c:VESNA:aa', { sceneCount: 3, garments: [{ item: 'wool coat', specified: [], chosen: [{ kind: 'colour', word: 'oxblood' }], states: ['bloodied'], contingent: false }] });
    const scarf = costume('c:DRAGUTIN MILOSAVLJEVIC:bb', { character: 'DRAGUTIN MILOSAVLJEVIC', described: false, garments: [] });
    const doc = freeze([
      scene('p:fp-1', { costumes: [coat, scarf], brief: 'Wet from the rain.', analysed: true }),
      scene('p:fp-2', { costumes: [{ ...coat, isFirstScene: false }], analysed: true }),
      scene('a:3', { costumes: [{ ...coat, isFirstScene: false }], storyDay: null, cast: [] }),
    ]);
    const p = documentProvenance(doc);
    expect(p.costumes).toBe(2);
    expect(p.costumesDescribed).toBe(1);
    expect(p.chosenAttributes).toBe(1);
    expect(p.states).toBe(1);
    expect(p.briefs).toBe(1);
    expect(p.analysed).toBe(2);
    expect(p.addedByHand).toBe(1);
    expect(p.mergedByHand).toBe(0);
    expect(p.scenesWithCast).toBe(2);
    expect(p.storyDays).toEqual({ observed: 2, assumed: 0, chosen: 0, none: 1 });
    expect(p.scenes).toBe(3);
  });

  it('counts a scene as having a speaker only when a character on camera in it speaks', () => {
    const doc = freeze([
      scene('p:fp-1', { cast: [{ name: 'VESNA', speaking: true }] }),
      // A cue with only a parenthetical under it: on camera, and nobody speaks.
      scene('p:fp-2', { cast: [{ name: 'ALEXEI', speaking: false }] }),
      scene('p:fp-3', { cast: [] }),
    ]);
    expect(doc.scenes).toHaveLength(3);
    expect(documentProvenance(doc).scenesWithCast).toBe(1);
  });

  it('counts a number as printed in the script only on a scene read from it — never 47A or 12M, which we made', () => {
    const doc = freeze([
      scene('p:fp-1', { identifier: '47', identifierFrom: 'printed' }),
      scene('a:2', { identifier: '47A', identifierFrom: 'printed' }),
      scene('m:h3', { identifier: '12M', identifierFrom: 'printed' }),
      scene('p:fp-5', { identifier: '4', identifierFrom: 'position' }),
    ]);
    const p = documentProvenance(doc);
    expect(p.numbersPrinted).toBe(1);
    expect(p.addedByHand).toBe(1);
    expect(p.mergedByHand).toBe(1);
  });

  it('counts tagged elements and the scenes that carry them', () => {
    const doc = freeze([
      scene('p:fp-1', { elements: [{ category: 'props', items: [{ text: 'radio', propagated: false, seq: 4 }, { text: 'map', propagated: true, seq: 5 }] }] }),
      scene('p:fp-2'),
    ]);
    const p = documentProvenance(doc);
    expect(p.taggedElements).toBe(2);
    expect(p.taggedScenes).toBe(1);
  });
});

describe('changesBetween', () => {
  const base = (): ExportScene[] => [
    scene('p:fp-1', { identifier: '1', costumes: [costume('c:VESNA:aa')] }),
    scene('p:fp-2', { identifier: '2', brief: 'Dawn light.', analysed: true }),
    scene('p:fp-3', { identifier: '3' }),
  ];

  it('reports nothing when the same scenes arrive in another order', () => {
    const scenes = base();
    const older = freeze(scenes);
    const newer = freeze([...scenes].reverse());
    expect(changesBetween(older, newer)).toEqual({ added: [], removed: [], changed: [], unchanged: 3 });
  });

  it('never matches two scenes that share a slug: each is compared with its own key', () => {
    // Both scenes are headed INT. WAR ROOM - NIGHT. Only the second's brief changes.
    const older = freeze([scene('p:fp-1', { brief: null }), scene('p:fp-2', { brief: 'Shirt sleeves.', analysed: true })]);
    const newer = freeze([scene('p:fp-1', { brief: null }), scene('p:fp-2', { brief: 'Shirt sleeves, rolled.', analysed: true })]);
    const changes = changesBetween(older, newer);
    expect(changes.changed.map((c) => [c.key, c.parts])).toEqual([['p:fp-2', ['brief']]]);
    expect(changes.unchanged).toBe(1);
  });

  it('reports a brief edit on that key alone', () => {
    const scenes = base();
    const older = freeze(scenes);
    const edited = scenes.map((s) => (s.key === 'p:fp-2' ? { ...s, brief: 'Dawn light, coat open.' } : s));
    const changes = changesBetween(older, freeze(edited));
    expect(changes.changed).toEqual([{ key: 'p:fp-2', identifier: '2', identifierFrom: 'position', parts: ['brief'] }]);
    expect(changes.added).toEqual([]);
    expect(changes.removed).toEqual([]);
  });

  it('shows a scene whose fingerprint changed as removed and added, never as the same scene', () => {
    const scenes = base();
    const older = freeze(scenes);
    const reparsed = scenes.map((s) => (s.key === 'p:fp-3' ? { ...s, key: 'p:fp-3b' } : s));
    const changes = changesBetween(older, freeze(reparsed));
    expect(changes.removed.map((r) => r.key)).toEqual(['p:fp-3']);
    expect(changes.added.map((r) => r.key)).toEqual(['p:fp-3b']);
    expect(changes.unchanged).toBe(2);
  });

  it('does not report the scenes below an added one as renumbered when the numbers are our position', () => {
    const scenes = base();
    const older = freeze(scenes);
    const inserted = [scene('a:9', { identifier: '1' }), ...scenes.map((s, i) => ({ ...s, identifier: String(i + 2) }))];
    const changes = changesBetween(older, freeze(inserted));
    expect(changes.added.map((r) => r.key)).toEqual(['a:9']);
    expect(changes.changed).toEqual([]);
    expect(changes.unchanged).toBe(3);
  });

  it('does report a printed number that changed', () => {
    const older = freeze([scene('p:fp-1', { identifier: '47', identifierFrom: 'printed' })]);
    const newer = freeze([scene('p:fp-1', { identifier: '47A', identifierFrom: 'printed' })]);
    expect(changesBetween(older, newer).changed.map((c) => c.parts)).toEqual([['number']]);
  });

  it('reports a garment chosen differently as a costume change, and ignores an ordinal that only shifted', () => {
    const older = freeze([scene('p:fp-1', { costumes: [costume('c:VESNA:aa', { ordinal: 1, ofTotal: 1 })] })]);
    const shifted = freeze([scene('p:fp-1', { costumes: [costume('c:VESNA:aa', { ordinal: 2, ofTotal: 2 })] })]);
    expect(changesBetween(older, shifted).changed).toEqual([]);
    const chosen = freeze([scene('p:fp-1', { costumes: [costume('c:VESNA:aa', {
      garments: [{ item: 'wool coat', specified: [{ kind: 'colour', word: 'grey' }], chosen: [{ kind: 'material', word: 'tweed' }], states: [], contingent: false }],
    })] })]);
    expect(changesBetween(older, chosen).changed.map((c) => c.parts)).toEqual([['costumes']]);
  });

  it('refuses a version holding one key twice rather than guessing which row is meant', () => {
    const doc = freeze([scene('p:fp-1')]);
    const broken = { scenes: [...doc.scenes, ...doc.scenes] };
    expect(() => changesBetween(broken, doc)).toThrow(/^impossible: the older version names the scene p:fp-1 twice/);
  });
});

describe('numbersAnyScene — the send preview reads it from every scene', () => {
  const printed = { identifierFrom: 'printed' as const };
  const position = { identifierFrom: 'position' as const };

  it('one printed number anywhere makes the script a numbered one, whichever scenes a change list names', () => {
    // 1-20 printed, one heading inserted unnumbered: the inserted scene alone would read as a spec script.
    const scenes = [...Array.from({ length: 12 }, () => printed), position, ...Array.from({ length: 8 }, () => printed)];
    expect(scenes).toHaveLength(21);
    expect(numbersAnyScene({ scenes })).toBe(true);
    expect(numbersAnyScene({ scenes: [position] })).toBe(false);
  });

  it('a script that prints no number, and an empty one, number nothing', () => {
    expect(numbersAnyScene({ scenes: [position, position] })).toBe(false);
    expect(numbersAnyScene({ scenes: [] })).toBe(false);
  });
});

describe('sendRefusal — a parse that says it is not a breakdown is not sent as one', () => {
  it('refuses the whole document returned as one scene, in words that say why and what to do', () => {
    const why = sendRefusal([{ code: 'low_margin_confidence', severity: 'warning', message: 'x' }, { code: 'whole_document_one_scene', severity: 'warning', message: 'y' }]);
    expect(why).not.toBeNull();
    expect(why ?? '').toMatch(/one scene/);
    expect(why ?? '').toMatch(/not a breakdown/);
    expect(why ?? '').toMatch(/heading format/);
  });

  it('refuses a document read as not a screenplay, naming what it was read as', () => {
    expect(sendRefusal([{ code: 'two_column_av_script' }]) ?? '').toMatch(/audio\/visual/);
    expect(sendRefusal([{ code: 'stage_play_script' }]) ?? '').toMatch(/stage play/);
    expect(sendRefusal([{ code: 'inline_speech_no_headings' }]) ?? '').toMatch(/no scene headings/);
  });

  it('lets every other warning through, and a missing or malformed list too', () => {
    expect(sendRefusal([{ code: 'low_margin_confidence' }, { code: 'unnumbered_scene' }])).toBeNull();
    expect(sendRefusal([])).toBeNull();
    expect(sendRefusal(null)).toBeNull();
    expect(sendRefusal([null, 'whole_document_one_scene', { code: 7 }])).toBeNull();
  });
});

describe('decisionState', () => {
  const approved = { kind: 'approved', at: '2026-12-19T02:00:00.000Z', id: 'b' };
  const changes = { kind: 'changes', at: '2026-12-19T01:00:00.000Z', id: 'a' };

  it('is waiting with no decision', () => {
    expect(decisionState([])).toBe('waiting');
  });

  it('follows the NEWEST decision by time, whatever order the rows arrive in', () => {
    expect(decisionState([changes, approved])).toBe('approved');
    expect(decisionState([approved, changes])).toBe('approved');
  });

  it('breaks a tie in time by id, the same way every time', () => {
    const sameTime = { kind: 'changes', at: approved.at, id: 'c' };
    expect(decisionState([approved, sameTime])).toBe('changes');
    expect(decisionState([sameTime, approved])).toBe('changes');
  });

  it('throws on a kind it does not know rather than calling it approved', () => {
    expect(() => decisionState([{ kind: 'maybe', at: approved.at, id: 'z' }])).toThrow(/^impossible/);
  });
});

describe('checkSend and checkDecision', () => {
  const director = '22222222-2222-4222-8222-222222222222';
  const scriptId = '11111111-1111-4111-8111-111111111111';

  it('takes a script, people (once each) and a trimmed message; a blank message is none', () => {
    expect(checkSend({ scriptId, to: [director, director.toUpperCase()], message: '  For Friday.  ' }))
      .toEqual({ ok: true, value: { scriptId, to: [director], message: 'For Friday.', link: null } });
    expect(checkSend({ scriptId, to: [director], message: '   ' })).toEqual({ ok: true, value: { scriptId, to: [director], message: null, link: null } });
  });

  it('may go by link alone, to a director without an account, or by link and to people both', () => {
    const link = { name: 'Vesna', email: 'Vesna@Example.TEST' };
    expect(checkSend({ scriptId, link })).toEqual({ ok: true, value: { scriptId, to: [], message: null, link: { name: 'Vesna', email: 'vesna@example.test' } } });
    expect(checkSend({ scriptId, to: [], link })).toMatchObject({ ok: true, value: { to: [] } });
    expect(checkSend({ scriptId, to: [director], link })).toMatchObject({ ok: true, value: { to: [director], link: { name: 'Vesna' } } });
    // A link that would be refused is refused here, with its own words, rather than dropped and sent to nobody.
    expect(checkSend({ scriptId, link: { name: 'Vesna', email: 'vesna' } })).toEqual({ ok: false, error: 'Enter the email address to send the link to.' });
    expect(checkSend({ scriptId, to: [director], link: { name: '', email: 'vesna@example.test' } }).ok).toBe(false);
    expect(checkSend({ scriptId, to: [], link: null })).toEqual({
      ok: false, error: 'Choose the director to send it to, or send it by link to a director without an account.',
    });
  });

  it('refuses no script, nobody, somebody who is not an id, too many people, and too long a message', () => {
    expect(checkSend({ to: [director] }).ok).toBe(false);
    expect(checkSend({ scriptId, to: [] }).ok).toBe(false);
    expect(checkSend({ scriptId, to: ['VESNA'] }).ok).toBe(false);
    const many = Array.from({ length: 21 }, (_, i) => `22222222-2222-4222-8222-2222222222${String(i).padStart(2, '0')}`);
    expect(checkSend({ scriptId, to: many }).ok).toBe(false);
    expect(checkSend({ scriptId, to: [director], message: 'm'.repeat(2001) }).ok).toBe(false);
  });

  it('keeps a comment of many words whole, and needs one to ask for changes', () => {
    const comment = 'Scene 2: the coat should be the grey one from scene 1, not the new one.';
    expect(checkDecision({ kind: 'changes', comment })).toEqual({ ok: true, value: { kind: 'changes', comment } });
    expect(checkDecision({ kind: 'changes', comment: '   ' })).toEqual({ ok: false, error: 'Say what should change.' });
    expect(checkDecision({ kind: 'changes' })).toEqual({ ok: false, error: 'Say what should change.' });
    expect(checkDecision({ kind: 'approved' })).toEqual({ ok: true, value: { kind: 'approved', comment: null } });
    expect(checkDecision({ kind: 'maybe' }).ok).toBe(false);
  });
});

describe('checkLink — a director without an account', () => {
  it('takes a name (spaces folded) and an address (lower-cased), each trimmed', () => {
    expect(checkLink({ name: '  Dragutin   Milosavljevic ', email: ' Dragutin@Example.TEST ' }))
      .toEqual({ ok: true, value: { name: 'Dragutin Milosavljevic', email: 'dragutin@example.test' } });
  });

  it('refuses no name, a blank one, an overlong one, and an address the database would refuse', () => {
    expect(checkLink({ email: 'vesna@example.test' })).toEqual({ ok: false, error: 'Enter the name of the director the link is for.' });
    expect(checkLink({ name: '   ', email: 'vesna@example.test' }).ok).toBe(false);
    expect(checkLink({ name: 'n'.repeat(121), email: 'vesna@example.test' }).ok).toBe(false);
    for (const email of [undefined, '', 'vesna', 'vesna@', '@example.test', 'vesna@example', 'ves na@example.test', `${'v'.repeat(320)}@example.test`]) {
      expect(checkLink({ name: 'Vesna', email }), String(email)).toEqual({ ok: false, error: 'Enter the email address to send the link to.' });
    }
    expect(checkLink(null).ok).toBe(false);
  });

  it('keeps a link shorter than the thirty days the database allows', () => {
    expect(LINK_DAYS * 24).toBeLessThanOrEqual(720);
    expect(LINK_DAYS).toBeGreaterThan(0);
  });
});
