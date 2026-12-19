import { describe, expect, it } from 'vitest';

import {
  LINK_TOKEN, PREVIEW_LINES, changeLines, decisionLine, driftWords, linkStanding, remindWords, newestDecision, previewWords, provenanceGroups, readDocument, changeSceneLabel, sentToWords, stateWords,
  type ApprovalDecision, type DocumentProvenance, type SceneRef,
} from '../lib/breakdown-approval';
import { MODEL_BRIEF, MODEL_GARMENTS } from '../lib/model-marks';

/*
 * The guard in tests/no-model-claims.spec.ts, copied so the document's own
 * words are checked here, without a browser: a model word, a build verb and
 * something the parser owns in one sentence — and the same claim backwards.
 */
const MODEL = String.raw`(?:\bAI\b|\bA\.I\.|artificial intelligence|\ban? model\b|\bthe model\b|\bGPT\b|\bLLM\b)`;
const BUILDS = String.raw`(?:builds?|generates?|creates?|writes?|produces?|detects?|extracts?|breaks? down|figures? out|works? out)`;
const OWNED = String.raw`(?:breakdown|scene[- ]by[- ]scene|scenes?|scene boundaries|scene numbers|page ranges|speaking cast|cast list|characters?)`;
const NEGATION = String.raw`(?:nothing|never|neither|\bnot\b|\bno\b|\bnone\b|n't)`;
const gap = (n: number): string => String.raw`(?:(?!${NEGATION})[^.]){0,${n}}`;
const FORBIDDEN = [
  new RegExp(`${MODEL}${gap(80)}${BUILDS}${gap(80)}${OWNED}`, 'i'),
  new RegExp(`${OWNED}${gap(80)}(?:generated|built|created|written|produced)${gap(40)}by${gap(40)}${MODEL}`, 'i'),
];

const provenance: DocumentProvenance = {
  scenes: 12, numbersPrinted: 0, pagesPrinted: 0, scenesWithCast: 10, addedByHand: 1, mergedByHand: 2,
  storyDays: { observed: 7, assumed: 3, chosen: 1, none: 1 }, taggedElements: 9, taggedScenes: 4,
  chosenAttributes: 5, states: 2, costumes: 6, costumesDescribed: 4, briefs: 8, analysed: 11,
};

describe('changeSceneLabel', () => {
  it('marks our position as ours, and a scene made by hand as made by hand', () => {
    expect(changeSceneLabel({ key: 'p:fp-1', identifier: '12', identifierFrom: 'position' }, false)).toBe('Scene 12 (our count)');
    expect(changeSceneLabel({ key: 'p:fp-1', identifier: '47A', identifierFrom: 'printed' }, false)).toBe('Scene 47A');
    expect(changeSceneLabel({ key: 'a:3', identifier: '4', identifierFrom: 'position' }, false)).toBe('Scene 4 (our count) (added by hand)');
    expect(changeSceneLabel({ key: 'm:9c1e', identifier: '5', identifierFrom: 'position' }, false)).toBe('Scene 5 (our count) (merged by hand)');
  });
});

describe('changeLines', () => {
  it('names each scene by its label, keyed by its scene key, and says what changed', () => {
    const lines = changeLines({
      added: [{ key: 'a:9', identifier: '1', identifierFrom: 'position' }],
      removed: [{ key: 'p:fp-3', identifier: '3', identifierFrom: 'position' }],
      changed: [{ key: 'p:fp-2', identifier: '2', identifierFrom: 'position', parts: ['brief', 'costumes'] }],
      unchanged: 4,
    }, false);
    expect(lines).toEqual([
      { key: 'added:a:9', kind: 'added', text: 'Scene 1 (our count) (added by hand) — new in this version' },
      { key: 'removed:p:fp-3', kind: 'removed', text: 'Scene 3 (our count) — no longer in the breakdown' },
      { key: 'changed:p:fp-2', kind: 'changed', text: 'Scene 2 (our count) — brief, costumes changed' },
    ]);
  });

  it('keeps two scenes that print the same identifier apart by key', () => {
    const lines = changeLines({
      added: [], removed: [],
      changed: [
        { key: 'p:fp-1', identifier: '7', identifierFrom: 'printed', parts: ['brief'] },
        { key: 'p:fp-9', identifier: '7', identifierFrom: 'printed', parts: ['cast'] },
      ],
      unchanged: 0,
    }, true);
    expect(new Set(lines.map((l) => l.key)).size).toBe(2);
  });
});

describe('a version’s state and decisions', () => {
  const d = (id: string, kind: 'approved' | 'changes', at: string, comment: string | null = null): ApprovalDecision =>
    ({ id, kind, by: { userId: 'u', name: 'Vesna' }, viaLink: false, asRole: 'director', comment, at });

  it('says the state in sir’s words', () => {
    expect(stateWords('approved')).toBe('Approved');
    expect(stateWords('changes')).toBe('Changes requested');
    expect(stateWords('waiting')).toBe('Waiting for the director’s decision');
  });

  it('takes the newest decision by time, whatever the order of the list', () => {
    const early = d('a', 'changes', '2026-12-19T01:00:00.000Z', 'The coat in scene 2.');
    const late = d('b', 'approved', '2026-12-19T02:00:00.000Z');
    expect(newestDecision([early, late])?.id).toBe('b');
    expect(newestDecision([late, early])?.id).toBe('b');
    expect(newestDecision([])).toBeNull();
  });

  it('writes a decision line with who, in which role, and when', () => {
    expect(decisionLine(d('a', 'changes', '2026-12-19T03:05:00.000Z'))).toBe('Changes requested by Vesna (director) on 2026-12-19 03:05 UTC');
    expect(decisionLine(d('b', 'approved', '2026-12-19T04:10:00.000Z'))).toBe('Approved by Vesna (director) on 2026-12-19 04:10 UTC');
  });

  it('says when a decision came through a director’s link, so the name is read as the one the team typed', () => {
    const viaLink: ApprovalDecision = { ...d('c', 'changes', '2026-12-19T05:00:00.000Z', 'The boots.'), by: { userId: null, name: 'Dragutin Milosavljevic' }, viaLink: true };
    expect(decisionLine(viaLink)).toBe('Changes requested by Dragutin Milosavljevic (director, through the link sent to them) on 2026-12-19 05:00 UTC');
  });
});

describe('sentToWords — who a version went to', () => {
  /** Before every link below expires. */
  const NOW = Date.parse('2026-12-20T00:00:00.000Z');

  it('names each person, then each link, with whether it has been opened', () => {
    expect(sentToWords({
      to: [{ userId: 'u1', name: 'Vesna', firstOpenedAt: null }, { userId: 'u2', name: 'Mira', firstOpenedAt: '2026-12-19T01:00:00.000Z' }],
      links: [{ id: 'l1', name: 'Dragutin Milosavljevic', expiresAt: '2027-01-02T00:00:00.000Z', firstOpenedAt: null, revokedAt: null }],
    }, NOW)).toBe('Vesna (not opened yet), Mira (opened), Dragutin Milosavljevic, by link (not opened yet)');
  });

  it('says a withdrawn link is withdrawn, whether or not it was opened first', () => {
    const at = '2026-12-19T02:00:00.000Z';
    expect(sentToWords({ to: [], links: [
      { id: 'l1', name: 'Vesna', expiresAt: '2027-01-02T00:00:00.000Z', firstOpenedAt: at, revokedAt: at },
      { id: 'l2', name: 'Vesna', expiresAt: '2027-01-02T00:00:00.000Z', firstOpenedAt: null, revokedAt: at },
    ] }, NOW)).toBe('Vesna, by link (withdrawn), Vesna, by link (withdrawn)');
  });

  it('says a link past its end has expired — opened or not — and that withdrawn outranks expired', () => {
    const link = { id: 'l1', name: 'Vesna', expiresAt: '2026-12-19T00:00:00.000Z', firstOpenedAt: null, revokedAt: null };
    expect(linkStanding(link, NOW)).toBe('expired');
    expect(linkStanding({ ...link, firstOpenedAt: '2026-12-18T00:00:00.000Z' }, NOW)).toBe('expired');
    expect(linkStanding({ ...link, revokedAt: '2026-12-18T00:00:00.000Z' }, NOW)).toBe('withdrawn');
    // The instant it ends, it has ended: the server refuses at expires_at <= now() too.
    expect(linkStanding(link, Date.parse(link.expiresAt))).toBe('expired');
    expect(linkStanding(link, Date.parse(link.expiresAt) - 1)).toBe('not opened yet');
  });

  it('is a link alone when the version went only by link, and empty for nobody', () => {
    expect(sentToWords({ to: [], links: [{ id: 'l1', name: 'Vesna', expiresAt: '2027-01-02T00:00:00.000Z', firstOpenedAt: '2026-12-19T02:00:00.000Z', revokedAt: null }] }, NOW))
      .toBe('Vesna, by link (opened)');
    expect(sentToWords({ to: [], links: [] }, NOW)).toBe('');
  });
});

describe('readDocument', () => {
  it('reads the format it knows and refuses any other rather than guessing', () => {
    expect(readDocument({ schema: 1, scenes: [] })).not.toBeNull();
    expect(readDocument({ schema: 2, scenes: [] })).toBeNull();
    expect(readDocument({ schema: 1 })).toBeNull();
    expect(readDocument(null)).toBeNull();
    expect(readDocument('a breakdown')).toBeNull();
  });
});

describe('provenanceGroups', () => {
  it('gives every figure its denominator, and keeps the parser, people and the model apart', () => {
    const groups = provenanceGroups(provenance);
    expect(groups.map((g) => g.key)).toEqual(['parser', 'people', 'model']);
    const text = groups.flatMap((g) => g.lines).join('\n');
    expect(text).toContain('0 of the 9 scenes read from it; the rest of those are our count, marked (our count)');
    expect(text).toContain('4 of 6 costumes have one');
    expect(text).toContain('8 of 11 analysed scenes have one');
    expect(text).toContain(MODEL_GARMENTS);
    expect(text).toContain(MODEL_BRIEF);
  });

  /*
   * Twelve scenes: one added by hand (a:) and two merged by hand (m:), so nine were read from the script. A hand-made
   * scene carries a number the product made (47A, 12M) or our position, never one the script prints.
   */
  const handMade: DocumentProvenance = { ...provenance, scenes: 12, addedByHand: 1, mergedByHand: 2, numbersPrinted: 9 };
  const lines = (key: 'parser' | 'people' | 'model'): string => provenanceGroups(handMade).find((g) => g.key === key)?.lines.join('\n') ?? '';

  it('credits the parser with the scenes it read, never with scenes people added or merged', () => {
    expect(lines('parser')).toContain('9 of 12 scenes, their headings, page lengths and speaking cast, found by fixed rules');
    expect(lines('parser')).toContain('Scene numbers printed in the script: 9 of the 9 scenes read from it');
    expect(lines('people')).toContain('Scenes added by hand: 1; made by merging scenes by hand: 2; the numbers these carry are ours, not the script’s');
  });

  it('keeps the story days the rule observed or assumed with the script, and only the days a person set with people', () => {
    expect(lines('parser')).toContain('Story days: 7 of 12 scenes observed from the script, 3 assumed where nothing marks a day’s start, 1 with no time signal');
    expect(lines('people')).toContain('Story days set by a person: 1 of 12 scenes');
    expect(lines('people')).not.toMatch(/observed|assumed/);
  });

  it('never reads as a model building the breakdown — and the guard copied here does catch that sentence', () => {
    // Positive control first: a guard that matches nothing would pass every line below.
    expect(FORBIDDEN.some((p) => p.test('The model writes the scene list for you'))).toBe(true);
    expect(FORBIDDEN.some((p) => p.test('Each scene is generated by AI'))).toBe(true);
    const groups = provenanceGroups(provenance);
    const sentences = [
      'How this breakdown was made',
      ...groups.map((g) => g.title),
      ...groups.flatMap((g) => g.lines),
      `${MODEL_BRIEF}: A wet coat, collar up`,
      `(${MODEL_GARMENTS})`,
    ];
    for (const s of sentences) {
      for (const p of FORBIDDEN) expect(p.exec(s)?.[0] ?? null, s).toBeNull();
    }
    // And all of it run together, as innerText joins a page.
    const page = sentences.join('\n');
    for (const p of FORBIDDEN) expect(p.exec(page)?.[0] ?? null).toBeNull();
  });
});

describe('previewWords — what a send would change, before it is sent', () => {
  const ref = (n: number): SceneRef => ({ key: `p:fp-${n}`, identifier: String(n), identifierFrom: 'printed' });

  it('a first send compares with nothing, and promises no version number', () => {
    const w = previewWords({ sceneCount: 2, numbered: true, previous: null, changes: null });
    expect(w).toEqual({ headline: 'Nothing has been sent for approval yet: this sends all 2 scenes.', lines: [], more: 0 });
    expect(w.headline).not.toMatch(/version \d/i);
  });

  it('an unchanged breakdown says so, naming the version it was compared with', () => {
    const w = previewWords({ sceneCount: 2, numbered: true, previous: { id: 'v1', version: 1 }, changes: { added: [], removed: [], changed: [], unchanged: 2 } });
    expect(w).toEqual({ headline: 'No scene has changed since version 1: all 2 scenes read as they did.', lines: [], more: 0 });
  });

  it('counts every scene in either version once, and lists the first few by key', () => {
    // Twelve on screen, two of them new; one only the earlier version had; seven changed; three as they were.
    const changes = {
      added: [ref(11), ref(12)],
      removed: [ref(99)],
      changed: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ ...ref(n), parts: ['brief'] })),
      unchanged: 3,
    };
    const w = previewWords({ sceneCount: 12, numbered: true, previous: { id: 'v3', version: 3 }, changes });
    // The rule's own impossibility first: every scene is either listed or counted as unchanged.
    expect(changeLines(changes, false).length + changes.unchanged).toBe(12 + changes.removed.length);
    expect(w.headline).toBe('Since version 3, 10 of 13 scenes differ; 3 are as they were.');
    expect(w.lines).toHaveLength(PREVIEW_LINES);
    expect(w.more).toBe(10 - PREVIEW_LINES);
    expect(new Set(w.lines.map((l) => l.key)).size).toBe(w.lines.length);
    expect(w.lines.map((l) => l.key).slice(0, 3)).toEqual(['added:p:fp-11', 'added:p:fp-12', 'removed:p:fp-99']);
  });

  it('a version saved in another format is named, and not compared', () => {
    const w = previewWords({ sceneCount: 4, numbered: true, previous: { id: 'v2', version: 2 }, changes: null });
    expect(w.headline).toBe('Version 2 was saved in another format, so what changed since it is not worked out here.');
    expect(w.lines).toEqual([]);
  });

  it('whether the script numbers its scenes comes from the whole breakdown, not from the scenes it lists', () => {
    // A script numbered 1-20 with one heading inserted unnumbered after 12: the 13th by our count, beside the scene
    // printed 13. Only its brief changed, so it is the only scene listed — and none listed prints a number.
    const inserted: SceneRef = { key: 'p:fp-inserted', identifier: '13', identifierFrom: 'position' };
    const changes = { added: [], removed: [], changed: [{ ...inserted, parts: ['brief'] }], unchanged: 20 };
    const numbered = previewWords({ sceneCount: 21, numbered: true, previous: { id: 'v1', version: 1 }, changes });
    expect(numbered.lines).toHaveLength(1);
    expect(numbered.lines.map((l) => l.text)).toEqual(['Scene no number — brief changed']);
    // A script that numbers no scene: the same scene is our count, marked as ours.
    const spec = previewWords({ sceneCount: 21, numbered: false, previous: { id: 'v1', version: 1 }, changes });
    expect(spec.lines.map((l) => l.text)).toEqual(['Scene 13 (our count) — brief changed']);
  });
});

describe('LINK_TOKEN — what the proxies pass on to the API', () => {
  // Made up, in the API's shape: a lowercase org id, a dot, 43 base64url characters. Not a real link.
  const ORG = '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';
  const SECRET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJ-_01234';

  it('accepts a token in the shape the API mints', () => {
    expect(SECRET.length).toBe(43);
    expect(LINK_TOKEN.test(`${ORG}.${SECRET}`)).toBe(true);
  });

  it('refuses anything else, so it is answered as a link nobody holds', () => {
    for (const t of [
      `${ORG.toUpperCase()}.${SECRET}`,
      `${ORG}.${SECRET.slice(1)}`,
      `${ORG}.${SECRET}A`,
      `${ORG}.${SECRET.slice(1)}=`,
      `${ORG}.${SECRET}/decisions`,
      `${ORG}${SECRET}`,
      SECRET,
      '',
    ]) expect(LINK_TOKEN.test(t), t).toBe(false);
  });
});

describe('driftWords — the breakdown on screen against the newest version sent', () => {
  const newest = { id: 'v2', version: 2 };
  const ref = (key: string): SceneRef => ({ key, identifier: key.slice(2), identifierFrom: 'printed' });
  const none = { added: [], removed: [], changed: [], unchanged: 4 };

  it('says the breakdown reads as the version did when no scene differs', () => {
    expect(driftWords({ sceneCount: 4, numbered: true, previous: newest, changes: none }, newest))
      .toEqual({ state: 'same', text: 'The breakdown on screen reads as version 2 did.' });
  });

  it('counts every scene that differs, out of every scene in either', () => {
    const w = driftWords({
      sceneCount: 4, numbered: true, previous: newest,
      changes: { added: [ref('p:a')], removed: [ref('p:b')], changed: [{ ...ref('p:c'), parts: ['costumes'] }], unchanged: 2 },
    }, newest);
    expect(w?.state).toBe('changed');
    expect(w?.text).toBe('The breakdown on screen has changed since version 2: 3 of 5 scenes differ. Version 2 does not have these changes; send a new version for the director to see them.');
  });

  it('claims nothing it could not work out, and nothing about another version', () => {
    expect(driftWords({ sceneCount: 4, numbered: true, previous: newest, changes: null }, newest)?.state).toBe('unknown');
    // Compared with version 1 because version 2 arrived meanwhile: no words at all, never words about version 2.
    expect(driftWords({ sceneCount: 4, numbered: true, previous: { id: 'v1', version: 1 }, changes: none }, newest)).toBeNull();
    expect(driftWords({ sceneCount: 4, numbered: true, previous: null, changes: null }, newest)).toBeNull();
  });
});

describe('remindWords — what the card says after Remind', () => {
  const mira = { userId: 'u-mira', name: 'Mira' };
  const vesna = { userId: 'u-vesna', name: 'Vesna' };

  it('names who was reminded, and who was told too recently, each once', () => {
    expect(remindWords({ reminded: [mira], toldRecently: [] }, 2)).toBe('Reminded Mira about version 2.');
    expect(remindWords({ reminded: [], toldRecently: [mira] }, 1))
      .toBe('Mira was told about version 1 less than a day ago; a reminder can go a day after that.');
    expect(remindWords({ reminded: [mira], toldRecently: [vesna] }, 3))
      .toBe('Reminded Mira about version 3. Vesna was told about version 3 less than a day ago; a reminder can go a day after that.');
    expect(remindWords({ reminded: [], toldRecently: [mira, vesna] }, 1))
      .toBe('Mira, Vesna were told about version 1 less than a day ago; a reminder can go a day after that.');
  });
});
