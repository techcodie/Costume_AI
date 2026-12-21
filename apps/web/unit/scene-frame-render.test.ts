/**
 * THE SCENE FRAME AND THE SCENE PANEL, RENDERED WITHOUT A BROWSER.
 *
 * react-dom/server turns the components into markup in plain node, so what a
 * frame says — its label, its accessible names, its cast circles, its refusals —
 * is checked on every unit run, not only when the Playwright spec
 * (tests/scene-frames.spec.ts) gets a browser. It sees markup, not layout:
 * whether anything overflows is the spec's question.
 *
 * Every fixture is invented: anonymised corpus names and placeholder headings.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { Scene, SceneCharacter, Script } from '../lib/api';
import { SceneCard } from '../components/SceneCard';
import { SceneContactSheet, type ContactSheetProps } from '../components/SceneContactSheet';
import { ScenePanel } from '../components/ScenePanel';
import { SceneFind } from '../components/SceneFind';
import { SceneStrip, stripStride, type StripGaps } from '../components/SceneStrip';
import { SceneStudio } from '../components/SceneStudio';
import { LAYOUT } from '../lib/tokens';

const person = (cue: string, physicallyPresent = true): SceneCharacter => ({
  cue, speaking: true, physicallyPresent, extensions: physicallyPresent ? [] : ['V.O.'], jointCues: [],
});

function scene(over: Partial<Scene> = {}): Scene {
  return {
    id: 'scene-a', scriptId: 'script-a', index: 2, displayNumber: '3',
    slug: 'INT. KITCHEN - NIGHT', intExt: 'INT', location: 'KITCHEN', locationParts: ['KITCHEN'],
    timeOfDay: 'NIGHT', timeOfDayRaw: 'NIGHT', timeOfDayInherited: false,
    pageStart: 2, pageEnd: 2, printedPageStart: null, printedPageEnd: null,
    eighths: 11, eighthsSource: 'measured', omitted: false, sceneKind: 'standard', intercutWith: [],
    revisionMarked: false, boundaryRuleId: 'slug.intext.v1',
    characters: [person('VESNA'), person('DRAGUTIN MILOSAVLJEVIC')],
    body: 'The kettle is on.\nVESNA\nSit down.',
    bodyElements: [
      { type: 'action', text: 'The kettle is on.' },
      { type: 'character', text: 'VESNA' },
      { type: 'dialogue', text: 'Sit down.' },
    ],
    moodTag: null, moodLabel: null, metadata: null,
    fingerprint: '0'.repeat(32), slugFingerprint: '1'.repeat(32), slugOccurrence: 0,
    origin: 'parsed', addedBySeq: null, approvedAt: null, isMerged: false, mergedFrom: null,
    mergedBySeq: null, pageContiguous: null, metadataInvalidated: false,
    ...over,
  };
}

const card = (s: Scene, extra: Partial<Parameters<typeof SceneCard>[0]> = {}): string => renderToStaticMarkup(
  createElement(SceneCard, { scene: s, selected: false, onSelect: () => {}, showNumbers: true, ...extra }),
);

/** How many times a piece of markup appears. */
const count = (html: string, needle: string): number => html.split(needle).length - 1;

describe('a frame, rendered', () => {
  it('carries its id, its tone and its label, and names its band the way the caption reads', () => {
    const html = card(scene());
    expect(html).toContain('data-scene-id="scene-a"');
    expect(html).toContain('data-tone="night"');
    expect(html).toContain('<span data-testid="scene-number">3</span>');
    expect(html).toContain('aria-label="scene 3: INT. KITCHEN - NIGHT"');
    // The band is the one control, and nothing interactive sits inside it.
    const start = html.indexOf('<button type="button" class="scene-frame__pic"');
    expect(start, 'the band is a button').toBeGreaterThanOrEqual(0);
    const inner = html.slice(html.indexOf('>', start) + 1, html.indexOf('</button>', start));
    expect(inner).toContain('scene-frame__chip');
    expect(inner).not.toContain('<button');
    expect(inner).not.toContain('<a ');
    expect(inner).not.toContain('<input');
  });

  it('draws the story day a series heading prints as the chip', () => {
    const series = scene({
      slug: 'DAY 3 OLD HOUSE', intExt: null, location: 'OLD HOUSE', locationParts: ['OLD HOUSE'],
      timeOfDay: null, timeOfDayRaw: null,
    });
    const html = card(series);
    expect(html).toMatch(/data-testid="frame-chip"[^>]*>DAY 3<\/span>/);
    // No time was read, so the band is the plain one: the day does not colour it.
    expect(html).toContain('data-tone="unknown"');
    // The heading already says it, so the band's name does not say it twice.
    expect(html).toContain('aria-label="scene 3: DAY 3 OLD HOUSE"');
  });

  it('names the band with what it draws and the heading does not say: a carried time, the kind, a revision mark', () => {
    const html = card(scene({
      slug: 'INT. KITCHEN - CONTINUOUS', timeOfDayRaw: 'CONTINUOUS', timeOfDayInherited: true,
      sceneKind: 'montage', revisionMarked: true,
    }));
    expect(html).toContain(
      'aria-label="scene 3: INT. KITCHEN - CONTINUOUS, NIGHT carried from the previous scene, montage, a line carries a revision mark"',
    );
    // The same three facts are drawn in the band the name replaces.
    expect(html).toContain('scene-card__inherited');
    expect(html).toContain('data-testid="scene-kind"');
    expect(html).toContain('scene-card__revision');
  });

  it('draws an omitted scene by its printed number, and a missing one as missing rather than a dash', () => {
    const omitted = card(scene({ omitted: true, displayNumber: '47A' }));
    expect(omitted).toContain('data-omitted="true"');
    expect(omitted).toMatch(/data-testid="scene-number"[^>]*>47A</);
    expect(omitted).toContain('aria-label="scene 47A, omitted"');
    const unnumbered = card(scene({ omitted: true, displayNumber: null }));
    expect(unnumbered).toMatch(/data-testid="scene-number"[^>]*>no number</);
    expect(unnumbered).not.toMatch(/data-testid="scene-number"[^>]*>—</);
  });

  it('marks our count with its # everywhere it is said, on a script that numbers nothing', () => {
    const html = card(scene({ displayNumber: null }), { showNumbers: false });
    expect(html).toContain('data-from="position"');
    expect(html).toContain('aria-label="scene #3: INT. KITCHEN - NIGHT"');
    expect(html).toMatch(/data-testid="scene-number"[^>]*>#3</);
  });

  it('says "no number" for an unnumbered scene in a numbered script, and draws no big number', () => {
    const html = card(scene({ displayNumber: null }));
    expect(html).toMatch(/data-testid="scene-number"[^>]*>no number</);
    expect(html).not.toContain('scene-frame__big');
    expect(html).toContain('aria-label="scene with no number: INT. KITCHEN - NIGHT"');
  });

  it('draws four faces and "+10" for a crowd of fourteen and a voice, and says how many speak', () => {
    const crowd = Array.from({ length: 14 }, (_, i) => person(`GUEST ${String.fromCharCode(65 + i)}`));
    const html = card(scene({ characters: [...crowd, person('NARRATOR', false)] }));
    expect(count(html, 'class="scene-frame__av is-t')).toBe(4);
    expect(html).toContain('>+10</span>');
    expect(html).toContain('15 speaking in all');
    expect(count(html, 'data-testid="voice-only"')).toBe(1);
  });

  it('says a silent scene has no speaking cast, and draws no faces', () => {
    const html = card(scene({ characters: [] }));
    expect(html).toContain('no speaking cast');
    expect(html).not.toContain('scene-frame__av');
  });

  it('marks Devanagari, and gives a heading with no time the plain band', () => {
    const html = card(scene({ slug: 'आंतरिक. पुराना घर - रात', intExt: null, timeOfDay: null, timeOfDayRaw: null }));
    expect(html).toContain('data-script="deva"');
    expect(html).toContain('data-tone="unknown"');
    expect(html).not.toContain('data-testid="frame-chip"');
  });

  it('says an empty heading instead of drawing nothing, as what was found rather than what the script holds', () => {
    const html = card(scene({ slug: '   ' }));
    expect(html).toContain('no heading found');
    expect(html).toContain('aria-label="scene 3: no heading found"');
    expect(html).not.toContain('no heading in the script');
  });

  it('carries each speaker\'s cue on their name, voice-only ones too, so a name cut short still compares whole', () => {
    const html = card(scene({ characters: [person('VESNA'), person('NARRATOR', false)] }));
    expect(count(html, 'data-cue="')).toBe(2);
    expect(html).toMatch(/<span class="scene-card__cue" [^>]*data-cue="VESNA"[^>]*>VESNA</);
    expect(html).toMatch(/<span class="scene-card__cue is-voice" data-testid="voice-only" [^>]*data-cue="NARRATOR"/);
  });

  it('says a length that was never recorded, rather than a zero', () => {
    const html = card(scene({ eighths: null, eighthsSource: null }));
    expect(html).toMatch(/data-testid="scene-eighths"[^>]*>length not recorded</);
  });

  it('in merge mode the band is a picture, and the tick names the scene as the caption does', () => {
    const html = card(scene({ displayNumber: null }), {
      showNumbers: false,
      merge: { checked: false, blockedReason: 'not adjacent to the selection', onToggle: () => {} },
    });
    expect(html).not.toContain('<button type="button" class="scene-frame__pic"');
    expect(html).toContain('aria-label="Include in merge: scene #3"');
    expect(html).toContain('aria-describedby="merge-blocked-scene-a"');
    expect(html).toContain('id="merge-blocked-scene-a"');
    expect(html).toContain('not adjacent to the selection');
  });

  /*
   * The API refuses to approve a scene added by hand (409 cannot_approve_added): an approval is recorded
   * against the scene's parsed identity, which an added scene does not have. A working Approve on one is a
   * button that always fails, so it is drawn disabled and says why, to the eye and to a screen reader alike.
   */
  it('draws Approve disabled on a scene added by hand, and says why in its title and its name', () => {
    const actions = { busy: false, onApprove: () => {}, onReanalyse: () => {} };
    const added = card(scene({ id: 'scene-3a', displayNumber: '3A', origin: 'added' }), { actions });
    const button = /<button[^>]*data-testid="approve"[^>]*>/.exec(added)?.[0] ?? '';
    expect(button).not.toBe('');
    expect(button).toContain('disabled=""');
    const title = /title="([^"]*)"/.exec(button)?.[1] ?? '';
    const name = /aria-label="([^"]*)"/.exec(button)?.[1] ?? '';
    expect(title).toMatch(/added by hand/);
    expect(name).toBe(`Approve scene 3A: ${title}`);

    // A parsed scene keeps a working Approve, named by what it says.
    const parsed = card(scene(), { actions });
    const working = /<button[^>]*data-testid="approve"[^>]*>/.exec(parsed)?.[0] ?? '';
    expect(working).not.toBe('');
    expect(working).not.toContain('disabled');
    expect(working).not.toContain('title=');
  });
});

describe('the panel, rendered', () => {
  const panel = (s: Scene, nav?: { prev: Scene | null; next: Scene | null }): string => renderToStaticMarkup(
    createElement(ScenePanel, {
      scene: s, previous: null, hasSceneNumbers: true,
      ...(nav === undefined ? {} : { nav: { ...nav, onPick: () => {} } }),
    }),
  );

  it('draws the printed story day on the plate, as on the frame, and says it among the heading\'s facts', () => {
    const html = panel(scene({ slug: 'DAY 3 OLD HOUSE', intExt: null, timeOfDay: null, timeOfDayRaw: null }));
    expect(html).toMatch(/class="panel-scene__plate-chip">DAY 3</);
    expect(html).toMatch(/data-testid="panel-story-day">DAY 3</);
    // A heading that prints no story day has no such row: most scripts never print one.
    expect(panel(scene())).not.toContain('panel-story-day');
  });

  it('names Previous and Next by the scene they go to, and disables them at the ends', () => {
    const html = panel(scene(), { prev: null, next: scene({ id: 'scene-b', index: 3, displayNumber: '4' }) });
    expect(html).toMatch(/data-testid="panel-prev"[^>]*disabled=""/);
    expect(html).toContain('aria-label="Next: scene 4"');
    expect(html).not.toMatch(/\b\d+ of \d+\b/);
  });

  it('says "not resolved" for a time the heading printed but the parser left open, "not read from the heading" for none', () => {
    const later = panel(scene({ slug: 'INT. KITCHEN - LATER', timeOfDay: null, timeOfDayRaw: 'LATER' }));
    expect(later).toMatch(/data-testid="panel-time-absent"[^>]*>not resolved</);
    expect(later).toContain('as printed: LATER');
    const none = panel(scene({ slug: 'INT. KITCHEN', timeOfDay: null, timeOfDayRaw: null }));
    expect(none).toMatch(/data-testid="panel-time-absent"[^>]*>not read from the heading</);
    expect(none).not.toContain('as printed');
  });

  it('says an added scene\'s heading facts were never read from a script, not that its heading lacks them', () => {
    const html = panel(scene({
      origin: 'added', slug: 'INT. GENERATOR ROOM - NIGHT', intExt: null, location: null, locationParts: [],
      timeOfDay: null, timeOfDayRaw: null,
    }));
    expect(html).not.toContain('not in the heading');
    expect(count(html, 'added by hand, not read from a script')).toBe(3);
  });

  it('says a heading the parser could not read was not read, rather than that it prints nothing', () => {
    const html = panel(scene({
      slug: 'आंतरिक. पुराना घर - रात', intExt: null, location: null, locationParts: [], timeOfDay: null, timeOfDayRaw: null,
    }));
    expect(html).not.toContain('not in the heading');
    expect(count(html, 'not read from the heading')).toBe(3);
    expect(html).toMatch(/data-testid="panel-time-absent"[^>]*>not read from the heading</);
  });

  it('calls an empty heading "no heading found"', () => {
    const html = panel(scene({ slug: '' }));
    expect(html).toMatch(/data-testid="panel-slug"[^>]*><span class="scene-frame__missing">no heading found</);
    expect(html).not.toContain('no heading in the script');
  });

  it('says ADDED and Approved in words outside the hidden plate, so a screen reader hears what the eye sees', () => {
    /** The panel with its aria-hidden plate cut out: what assistive technology reads. */
    const heard = (html: string): string => {
      const at = html.indexOf('data-testid="panel-plate"');
      expect(at, 'the plate is drawn').toBeGreaterThan(0);
      return html.slice(0, at) + html.slice(html.indexOf('<header', at));
    };
    const added = panel(scene({ origin: 'added' }));
    expect(added).toContain('panel-scene__plate-chip is-added');
    expect(heard(added)).toMatch(/data-testid="panel-added"[^>]*>Added by hand · not in the script</);
    const approved = panel(scene({ approvedAt: '2026-12-18T10:00:00.000Z' }));
    expect(approved).toContain('panel-scene__plate-chip is-approved');
    expect(heard(approved)).toMatch(/data-testid="panel-approved"[^>]*><span aria-hidden="true">✓<\/span> Approved</);
    // A parsed scene nobody approved says neither.
    const plain = heard(panel(scene()));
    expect(plain).not.toContain('panel-added');
    expect(plain).not.toContain('panel-approved');
  });

  it('says a length never recorded in the panel as on the frame', () => {
    const html = panel(scene({ eighths: null, eighthsSource: null }));
    expect(html).toMatch(/data-testid="panel-eighths-absent"[^>]*>length not recorded</);
  });
});

describe('the find box, rendered', () => {
  const find = (value: string, matched: number): string => renderToStaticMarkup(
    createElement(SceneFind, { value, onChange: () => {}, matched, disabled: false }),
  );

  it('is labelled "Find" by id, and says nothing until something is typed', () => {
    const html = find('', 64);
    expect(html).toContain('<label class="ss-find-label" for="scene-find-input">Find</label>');
    expect(html).toContain('id="scene-find-input"');
    expect(html).toMatch(/data-testid="scene-find-result"[^>]*><\/span>/);
    expect(html).not.toContain('scene-find-clear');
  });

  it('counts what matches, and says when nothing does', () => {
    expect(find('guest', 1)).toContain('1 scene matches');
    expect(find('room', 12)).toContain('12 scenes match');
    expect(find('zzz', 0)).toContain('No scene matches “zzz”');
    expect(find('zzz', 0)).toContain('scene-find-clear');
  });
});

describe('the strip, rendered before it has measured itself', () => {
  const many = Array.from({ length: 64 }, (_, i) => scene({ id: `scene-${i}`, index: i, displayNumber: `${i + 1}` }));
  const strip = (list: Scene[], selectedId: string | null): string => renderToStaticMarkup(
    createElement(SceneStrip, { scenes: list, selectedId, onSelect: () => {}, showNumbers: true }),
  );

  it('reports every scene, draws a window of them, and places each frame by its stride', () => {
    const html = strip(many, 'scene-0');
    expect(html).toContain('data-total="64"');
    const rendered = Number(/data-rendered="(\d+)"/.exec(html)?.[1] ?? -1);
    // Some, and not all: the window, before a width is known.
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(64);
    expect(count(html, 'data-testid="scene-card"')).toBe(rendered);
    const stride = LAYOUT.cardWidth + LAYOUT.cardGap;
    // The second frame sits one stride after the first, 8px in from the edge.
    expect(html).toContain(`left:${8 + stride}px`);
    expect(html).toContain(`width:${(64 * stride) - LAYOUT.cardGap + 16}px`);
  });

  it('starts with "Earlier scenes" disabled and "Later scenes" enabled, and selects by id', () => {
    const html = strip(many, 'scene-1');
    expect(html).toMatch(/aria-label="Earlier scenes" disabled=""/);
    expect(html).not.toMatch(/aria-label="Later scenes" disabled=""/);
    expect(count(html, 'aria-current="true"')).toBe(1);
    expect(html).toMatch(/data-scene-id="scene-1"[^>]*>(?:(?!data-scene-id).)*aria-current="true"/);
  });

  it('draws sir\'s "+" after every frame and "⇄" between neighbours, each named for its scenes', () => {
    const three = [0, 1, 2].map((i) => scene({ id: `scene-${i}`, index: i, displayNumber: `${i + 1}` }));
    const gaps: StripGaps = { busy: false, onAddAfter: () => {}, onMergeWithNext: () => {} };
    const html = renderToStaticMarkup(
      createElement(SceneStrip, { scenes: three, selectedId: null, onSelect: () => {}, showNumbers: true, gaps }),
    );
    expect(count(html, 'data-testid="strip-gap"')).toBe(3);
    expect(count(html, 'data-testid="gap-add"')).toBe(3);
    // After the last frame there is nothing to merge with.
    expect(count(html, 'data-testid="gap-merge"')).toBe(2);
    expect(html).toContain('aria-label="Add a scene after scene 1"');
    expect(html).toContain('aria-label="Merge scene 1 and scene 2"');
    expect(html).toContain('aria-label="Merge scene 2 and scene 3"');
    expect(html).not.toContain('aria-label="Merge scene 3');
    // Found by the scene it follows, never by its place.
    expect(html).toMatch(/data-testid="strip-gap" data-after="scene-2"/);
    // The column widens the stride, and the strip says by how much.
    const wide = stripStride(true);
    expect(wide).toBe(LAYOUT.cardWidth + LAYOUT.cardGap + 30 + LAYOUT.cardGap);
    expect(html).toContain(`data-stride="${wide}"`);
    expect(html).toContain(`left:${8 + wide}px`);
    expect(html).toContain(`left:${8 + LAYOUT.cardWidth + LAYOUT.cardGap}px;width:30px`);
    expect(html).toContain(`width:${(3 * wide) - LAYOUT.cardGap + 16}px`);
  });

  it('marks our count in the column\'s names too, on a script that numbers nothing', () => {
    const two = [0, 1].map((i) => scene({ id: `scene-${i}`, index: i, displayNumber: null }));
    const gaps: StripGaps = { busy: true, onAddAfter: () => {}, onMergeWithNext: () => {} };
    const html = renderToStaticMarkup(
      createElement(SceneStrip, { scenes: two, selectedId: null, onSelect: () => {}, showNumbers: false, gaps }),
    );
    expect(html).toContain('aria-label="Add a scene after scene #1"');
    expect(html).toContain('aria-label="Merge scene #1 and scene #2"');
    // While a write is under way, neither can start another.
    expect(html).toMatch(/data-testid="gap-add" aria-label="Add a scene after scene #1" title="[^"]*" disabled=""/);
  });

  it('draws no working "⇄" either side of an omitted scene, and says why; a scene may still follow it', () => {
    const list = [
      scene({ id: 'scene-12', index: 11, displayNumber: '12' }),
      scene({ id: 'scene-13', index: 12, displayNumber: '13', omitted: true }),
      scene({ id: 'scene-14', index: 13, displayNumber: '14' }),
    ];
    const gaps: StripGaps = { busy: false, onAddAfter: () => {}, onMergeWithNext: () => {} };
    const html = renderToStaticMarkup(
      createElement(SceneStrip, { scenes: list, selectedId: null, onSelect: () => {}, showNumbers: true, gaps }),
    );
    expect(count(html, 'data-testid="gap-merge"')).toBe(2);
    expect(html).toMatch(
      /data-testid="gap-merge" aria-label="Merge scene 12 and scene 13" title="Cannot merge scene 12 and scene 13: [^"]*omitted[^"]*" disabled=""/,
    );
    expect(html).toMatch(
      /data-testid="gap-merge" aria-label="Merge scene 13 and scene 14" title="Cannot merge scene 13 and scene 14: [^"]*omitted[^"]*" disabled=""/,
    );
    // Adding after an omitted scene is an ordinary add: its number is a parsed anchor.
    expect(html).toContain('data-testid="gap-add" aria-label="Add a scene after scene 13" title="Add a scene after scene 13">');
  });

  it('draws no working "+" after a scene added by hand, nor "⇄" either side of one, and says why', () => {
    const list = [
      scene({ id: 'scene-3', index: 2, displayNumber: '3' }),
      scene({ id: 'scene-3a', index: 3, displayNumber: '3A', origin: 'added' }),
      scene({ id: 'scene-4', index: 4, displayNumber: '4' }),
    ];
    const gaps: StripGaps = { busy: false, onAddAfter: () => {}, onMergeWithNext: () => {} };
    const html = renderToStaticMarkup(
      createElement(SceneStrip, { scenes: list, selectedId: null, onSelect: () => {}, showNumbers: true, gaps }),
    );
    expect(html).toMatch(
      /data-testid="gap-add" aria-label="Add a scene after scene 3A" title="Cannot add a scene after scene 3A: [^"]*after a scene the parser found[^"]*" disabled=""/,
    );
    expect(html).toMatch(
      /data-testid="gap-merge" aria-label="Merge scene 3 and scene 3A" title="Cannot merge scene 3 and scene 3A: [^"]*added by hand[^"]*" disabled=""/,
    );
    expect(html).toMatch(
      /data-testid="gap-merge" aria-label="Merge scene 3A and scene 4" title="Cannot merge scene 3A and scene 4: [^"]*added by hand[^"]*" disabled=""/,
    );
    // The parsed scenes either side keep their "+".
    expect(html).toContain('data-testid="gap-add" aria-label="Add a scene after scene 3" title="Add a scene after scene 3">');
    expect(html).toContain('data-testid="gap-add" aria-label="Add a scene after scene 4" title="Add a scene after scene 4">');
  });

  it('draws no column without it, at the plain stride', () => {
    const html = strip(many.slice(0, 3), null);
    expect(html).not.toContain('strip-gap');
    expect(html).toContain(`data-stride="${stripStride(false)}"`);
    expect(stripStride(false)).toBe(LAYOUT.cardWidth + LAYOUT.cardGap);
  });

  it('has nowhere to go either way with no scenes', () => {
    const html = strip([], null);
    expect(html).toContain('data-total="0"');
    expect(html).toMatch(/aria-label="Earlier scenes" disabled=""/);
    expect(html).toMatch(/aria-label="Later scenes" disabled=""/);
  });
});

describe('the studio, rendered with a breakdown', () => {
  const script = (sceneCount: number, warnings: Script['warnings'] = []): Script => ({
    id: 'script-a', filename: 'frames.fountain', status: 'ready', sourceFormat: 'fountain', mime: null,
    parserVersion: '0.6.2', currentParserVersion: '0.6.2', stale: false, pageCount: 3, sceneCount,
    truncated: false, warnings, error: null,
    parseProfile: {
      style: 'intext', confidence: 0.97, hasSceneNumbers: true, isShootingScript: false,
      candidateCounts: { intext: sceneCount, custom: 0, numbered: 0, scene_keyword: 0, none: 0 },
    },
  });
  const studio = (scenes: Scene[], warnings: Script['warnings'] = []): string => renderToStaticMarkup(
    createElement(SceneStudio, { initialScript: script(scenes.length, warnings), initialScenes: scenes, initialDrafts: [] }),
  );

  it('keeps a profile with something to qualify above the frames, and the upload box below them', () => {
    const html = studio(
      [scene({ id: 'scene-a', index: 0, displayNumber: '1' })],
      [{ code: 'low_confidence', severity: 'warn', message: 'Headings were hard to tell apart.' }],
    );
    const at = (id: string): number => html.indexOf(`data-testid="${id}"`);
    const order = ['warning-strip', 'profile-strip', 'scene-count', 'scene-strip', 'about-breakdown', 'generator'];
    for (const id of order) expect(at(id), `${id} is on the page`).toBeGreaterThanOrEqual(0);
    const positions = order.map(at);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // Rendered once each: the profile and the upload box are moved, never copied.
    expect(count(html, 'data-testid="profile-strip"')).toBe(1);
    expect(count(html, 'data-testid="generator"')).toBe(1);
  });

  it('puts the frames first, then sir\'s order: the scene, its budget, its checks, and the draft details last', () => {
    const html = studio([
      scene({ id: 'scene-a', index: 0, displayNumber: '1' }),
      scene({ id: 'scene-b', index: 1, displayNumber: '2', slug: 'EXT. HARBOUR WALL - DAY', location: 'HARBOUR WALL' }),
    ]);
    const at = (id: string): number => html.indexOf(`data-testid="${id}"`);
    const order = [
      'scene-count', 'location-count', 'scene-find', 'scene-strip', 'scene-workspace', 'sstudio-budget', 'to-costume',
      'scene-checks', 'about-breakdown', 'profile-strip', 'generator',
    ];
    expect(count(html, 'data-testid="profile-strip"')).toBe(1);
    expect(count(html, 'data-testid="generator"')).toBe(1);
    for (const id of order) expect(at(id), `${id} is on the page`).toBeGreaterThanOrEqual(0);
    const positions = order.map(at);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(html).toMatch(/data-testid="scene-count"[^>]*>2 scenes</);
    expect(html).toMatch(/data-testid="location-count"[^>]*>2 locations</);
    // The first scene is open in its workspace, and its frame is the current one. Its reading view is one click away.
    expect(html).toContain('data-testid="scene-workspace" data-scene-id="scene-a"');
    expect(html).not.toContain('data-testid="scene-panel"');
    expect(count(html, 'aria-current="true"')).toBe(1);
    // Sir's column between the frames, and his key to it in the strip's head.
    expect(count(html, 'data-testid="gap-add"')).toBe(2);
    expect(count(html, 'data-testid="gap-merge"')).toBe(1);
    expect(html).toContain('aria-label="Merge scene 1 and scene 2"');
    expect(html).toContain('data-testid="gap-hint"');
    expect(at('gap-hint')).toBeLessThan(at('scene-strip'));
  });

  it('opens on the reading view, "Full script & breakdown", when asked for it, with the way back and Approve', () => {
    const html = renderToStaticMarkup(createElement(SceneStudio, {
      initialScript: script(1), initialScenes: [scene({ id: 'scene-a', index: 0, displayNumber: '1' })], initialDrafts: [],
      initialView: 'script',
    }));
    expect(html).toContain('data-testid="scene-panel" data-scene-id="scene-a"');
    expect(html).not.toContain('data-testid="scene-workspace"');
    expect(html).toContain('data-testid="ws-back"');
    expect(count(html, 'data-testid="ws-approve"')).toBe(1);
    // The story-day question is drawn by whichever view is open, never twice.
    expect(count(html, 'data-testid="story-day-bar"')).toBeLessThanOrEqual(1);
  });

  it('offers sir\'s Undo and Redo, both closed until this page has written something, and saying so', () => {
    const html = studio([scene({ id: 'scene-a', index: 0, displayNumber: '1' })]);
    expect(html).toMatch(/data-testid="undo"[^>]*disabled=""[^>]*title="Nothing written on this page is left to undo"|data-testid="undo"[^>]*title="Nothing written on this page is left to undo"[^>]*disabled=""/);
    expect(html).toMatch(/data-testid="redo"[^>]*disabled=""[^>]*title="Nothing undone to redo"|data-testid="redo"[^>]*title="Nothing undone to redo"[^>]*disabled=""/);
    // The arrows are decoration; the words are the names.
    expect(html).toContain('<span aria-hidden="true">↶</span> Undo</button>');
    expect(html).toContain('<span aria-hidden="true">↷</span> Redo</button>');
  });

  it('will not open the add form after a scene added by hand, and says why', () => {
    const html = studio([
      scene({ id: 'scene-a', index: 0, displayNumber: '1A', origin: 'added' }),
      scene({ id: 'scene-b', index: 1, displayNumber: '2' }),
    ]);
    expect(html).toContain('data-testid="scene-workspace" data-scene-id="scene-a"');
    expect(html).toMatch(/data-testid="add-start" disabled="" title="[^"]*after a scene the parser found[^"]*"/);
    // After a parsed scene it opens.
    const parsed = studio([scene({ id: 'scene-a', index: 0, displayNumber: '1' })]);
    expect(parsed).not.toMatch(/data-testid="add-start" disabled=""/);
  });

  it('offers "Print frames", and mounts no print copy until the browser prints', () => {
    const html = studio([scene({ id: 'scene-a', index: 0, displayNumber: '1' })]);
    expect(html).toMatch(/<button[^>]*data-testid="print-frames"[^>]*>Print frames<\/button>/);
    expect(html).not.toMatch(/data-testid="print-frames"[^>]*disabled/);
    expect(html).not.toContain('data-testid="strip-print"');
  });

  it('with no scenes says so, and draws no strip, no find box and no scene', () => {
    const html = studio([]);
    expect(html).toContain('No scenes were found in this script');
    for (const id of ['scene-strip', 'scene-find', 'scene-panel', 'location-count']) {
      expect(html, `${id} is not drawn`).not.toContain(`data-testid="${id}"`);
    }
  });
});

describe('the contact sheet on paper, rendered', () => {
  const sheet = (scenes: Scene[], over: Partial<ContactSheetProps> = {}): string => renderToStaticMarkup(
    createElement(SceneContactSheet, {
      scenes, total: scenes.length, filename: 'SCRIPT-A.fountain', showNumbers: true,
      counts: { scenes: scenes.length, added: 0, places: 2 }, narrowedTo: null, query: '', ...over,
    }),
  );
  /** The marks the sheet's key explains, in its order. */
  const marks = (html: string): string[] => [...html.matchAll(/data-mark="([^"]*)"/g)].map((m) => m[1] ?? '');
  /** What each mark looks like where a frame draws it. */
  const DRAWN: Record<string, string> = {
    '#': '>#', ADDED: '>ADDED<', '↩': '↩', '↔ N': '↔', '✳': '✳', 'phys.': 'phys.', 'meas.': 'meas.', 'est.': 'est.', '◌': '◌',
  };
  /** The key explains a mark exactly when some frame on the sheet draws it. */
  const keyMatchesFrames = (html: string): void => {
    const at = html.indexOf('class="strip-print__grid"');
    expect(at, 'the sheet has its frames').toBeGreaterThan(0);
    const frames = html.slice(at);
    const explained = marks(html);
    for (const [mark, drawn] of Object.entries(DRAWN)) {
      expect(frames.includes(drawn), `${mark} is drawn exactly when the key explains it`).toBe(explained.includes(mark));
    }
  };
  const printed = { printedPageStart: '2', printedPageEnd: '2' };

  it('holds every frame it is given, by id and in order — not a window of them', () => {
    const many = Array.from({ length: 64 }, (_, i) => scene({ id: `scene-${i}`, index: i, displayNumber: String(i + 1) }));
    const html = sheet(many);
    expect(count(html, 'data-testid="print-frame"')).toBe(64);
    expect(count(html, 'data-testid="scene-card"')).toBe(64);
    const ids = [...html.matchAll(/data-testid="print-frame" data-scene="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(many.map((s) => s.id));
    expect(html).toContain('data-testid="strip-print" data-total="64"');
  });

  it('wears sir\'s page classes, so a frame printed outside his page keeps its look', () => {
    expect(sheet([scene()])).toMatch(/^<div class="ss-root ss-own ss-scene strip-print"/);
  });

  it('says what it is, how many scenes and places, and who read them', () => {
    const html = sheet([scene()], { counts: { scenes: 12, added: 2, places: 5 } });
    expect(html).toContain('<h1 class="strip-print__title">SCRIPT-A.fountain</h1>');
    expect(html).toMatch(/data-testid="print-counts">Contact sheet · 12 scenes \+ 2 added by hand · 5 locations</);
    expect(html).toContain(
      'Headings, numbers, pages, lengths and who speaks are the parser’s reading of the script. Nothing on this sheet was written by a model.',
    );
    expect(html, 'every frame is on it, so it says nothing about narrowing').not.toContain('data-testid="print-scope"');
    expect(sheet([scene()], { counts: { scenes: 1, added: 0, places: 0 } }))
      .toMatch(/data-testid="print-counts">Contact sheet · 1 scene</);
    expect(sheet([scene()], { filename: null })).toContain('<h1 class="strip-print__title">A script stored without a file name</h1>');
  });

  it('says whose a frame marked ADDED is, when one is on it', () => {
    expect(sheet([scene({ origin: 'added' })])).toContain(
      'reading of the script, except in a frame marked ADDED, which a person added. Nothing on this sheet',
    );
  });

  it('says when it is not every frame, and what narrowed it', () => {
    const html = sheet([scene()], { total: 66, narrowedTo: 'VESNA', query: ' kitchen ' });
    expect(html).toMatch(/data-testid="print-scope">1 of 66 frames: the scenes VESNA speaks in, matching “kitchen”</);
  });

  it('writes down the meaning of every mark its frames draw, and of none they do not', () => {
    const plain = sheet([scene({ ...printed })]);
    expect(marks(plain)).toEqual(['meas.']);
    keyMatchesFrames(plain);

    const busy = sheet([
      scene({
        id: 'a', index: 0, displayNumber: null, origin: 'added', eighths: null, eighthsSource: 'unmeasurable',
        characters: [person('VESNA'), person('NARRATOR', false)],
      }),
      scene({
        id: 'b', index: 1, displayNumber: null, timeOfDayInherited: true, sceneKind: 'intercut', intercutWith: ['HALL'],
        revisionMarked: true, eighthsSource: 'estimated',
      }),
      scene({ id: 'c', index: 2, displayNumber: null, ...printed }),
    ], { showNumbers: false });
    expect(marks(busy)).toEqual(['#', 'ADDED', '↩', '↔ N', '✳', 'phys.', 'meas.', 'est.', '◌']);
    keyMatchesFrames(busy);
  });

  it('explains only the label of an omitted scene: nothing else of it is drawn', () => {
    const html = sheet([scene({ omitted: true, displayNumber: null, revisionMarked: true, origin: 'added' })], { showNumbers: false });
    expect(marks(html)).toEqual(['#']);
    keyMatchesFrames(html);
  });

  it('draws nothing a sheet of paper cannot press, and no frame as the current one', () => {
    const html = sheet([scene({ metadata: null })]);
    for (const id of ['approve', 'reanalyse', 'merge-check', 'gap-add', 'strip-prev']) {
      expect(html, `${id} is not on paper`).not.toContain(`data-testid="${id}"`);
    }
    expect(html).not.toContain('aria-current');
  });
});
