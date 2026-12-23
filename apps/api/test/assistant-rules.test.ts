/**
 * WHO SEES WHAT, MENU LINKS AND ANSWER OPTIONS, RULE BY RULE (src/assistant/rules.ts; 0247). No database: the rules are
 * pure. The engine runs for real on the library below, so "never reaches the search" is measured on what the search
 * returns — the passages it uses and the menus it suggests — not on the filter's own output alone.
 *
 * The library is written for these tests.
 */
import { describe, expect, it } from 'vitest';

import { ASSISTANT_OPTION_KEYS, type AssistantMenuLink, type AssistantOptions } from '../src/assistant/contract.js';
import { ask, split, type EngineItem, type EngineLane, type EngineMenu } from '../src/assistant/engine.js';
import {
  applyOptions, canSee, DEFAULT_OPTIONS, isRestricted, linkedTo, linkedVisit, linkTest, menusMatching, rulesPage, visibleTo, withLinks,
  type RulesPageInput, type RulesRead,
} from '../src/assistant/rules.js';

const MENUS: EngineMenu[] = [
  { id: 'menu-fabric', path: 'Design Studio › Fabrics', keywords: 'fabric weave cotton silk', href: '/components/fabrics', position: 0 },
  { id: 'menu-scene', path: 'Content Studio › Scene Studio', keywords: 'scene script character', href: '/scene', position: 1 },
  { id: 'menu-rent', path: 'Marketplace › Rentals', keywords: 'rent rental deposit hire', href: '/marketplace?mode=rent', position: 2 },
  { id: 'menu-video', path: 'Content Studio › Video analysis', keywords: 'video clip shot', href: '/video-analysis', position: 3 },
  { id: 'menu-desk', path: 'Team › Desk', keywords: 'desk', href: '/desk', position: 4 },
];
const P1 = 'project-1';
const item = (id: string, title: string, places: string[], text: string): EngineItem => ({ id, projectId: P1, title, places, passages: split(text) });
const LIBRARY: EngineItem[] = [
  item('i-weave', 'Weave notes', ['menu-fabric'], 'A twill weave shows diagonal ribs. It drapes better than a plain weave.'),
  item('i-members', 'Member price list', ['menu-rent'], 'Members pay a reduced deposit of forty percent on every rental.'),
  // Staff only, and the one item on the Desk menu: if it reached the search, the Desk would be suggested.
  item('i-staff', 'Internal margins', ['menu-desk'], 'The internal margin on a tailored gown is thirty percent for production houses.'),
];
const RESTRICTED: RulesRead['restricted'] = { 'i-members': 'members', 'i-staff': 'staff' };
const ALL: EngineLane = { id: 'lane-all', name: 'Ask anything', everything: true, menuIds: [], position: 0 };
const BASE = { menus: MENUS, topicWords: 'costume dress outfit garment design film', projectId: P1, attached: null, lane: ALL, page: null };

const searchAs = (audience: 'visitor' | 'member' | 'staff', question: string) => {
  const seen = visibleTo(LIBRARY, RESTRICTED, audience);
  return { outcome: ask({ ...BASE, library: seen.items, question }), hidden: seen.hidden };
};

describe('who can see each item: removed before the search', () => {
  it('everyone sees an item for everyone; members and staff see a members item; only staff see a staff item', () => {
    expect([canSee('visitor', 'everyone'), canSee('member', 'everyone'), canSee('staff', 'everyone')]).toEqual([true, true, true]);
    expect([canSee('visitor', 'members'), canSee('member', 'members'), canSee('staff', 'members')]).toEqual([false, true, true]);
    expect([canSee('visitor', 'staff'), canSee('member', 'staff'), canSee('staff', 'staff')]).toEqual([false, false, true]);
  });

  it('a staff-only item is never used for a visitor or a member, nor its menu suggested; staff are answered from it', () => {
    const q = 'internal margin tailored gown production houses';
    for (const who of ['visitor', 'member'] as const) {
      const r = searchAs(who, q);
      expect(r.outcome.used.map((u) => u.item.id), who).not.toContain('i-staff');
      expect(r.outcome.visit.map((m) => m.id), `${who}: the staff item's menu was suggested`).not.toContain('menu-desk');
    }
    const staff = searchAs('staff', q);
    expect(staff.outcome.kind).toBe('answer');
    expect(staff.outcome.used.map((u) => u.item.id)).toContain('i-staff');
    // The control that makes the two lines above mean something: reaching the search DOES suggest its menu.
    expect(staff.outcome.visit.map((m) => m.id)).toContain('menu-desk');
  });

  it('a members item is used for a member and staff, never for a visitor', () => {
    const q = 'reduced deposit members rental';
    expect(searchAs('visitor', q).outcome.used.map((u) => u.item.id)).not.toContain('i-members');
    expect(searchAs('member', q).outcome.used.map((u) => u.item.id)).toContain('i-members');
    expect(searchAs('staff', q).outcome.used.map((u) => u.item.id)).toContain('i-members');
  });

  it('counts what it left out, keeps the order of what it kept, and keeps a visitor\'s own file (no item id)', () => {
    const own: EngineItem = { id: null, projectId: null, title: 'Your file: sizes.txt', places: ['all'], passages: ['Chest 38.'] };
    const v = visibleTo([...LIBRARY, own], RESTRICTED, 'visitor');
    expect(v.hidden).toBe(2);
    expect(v.items.map((i) => i.id)).toEqual(['i-weave', null]);
    expect(visibleTo(LIBRARY, RESTRICTED, 'member').hidden).toBe(1);
    expect(visibleTo(LIBRARY, RESTRICTED, 'staff').hidden).toBe(0);
  });

  it('a reply resting on an item not for everyone is restricted; one resting on public items or a visitor\'s file is not', () => {
    expect(isRestricted([{ n: 1, title: 'Member price list', itemId: 'i-members' }], RESTRICTED)).toBe(true);
    expect(isRestricted([{ n: 1, title: 'Weave notes', itemId: 'i-weave' }, { n: 2, title: 'Your file', itemId: null }], RESTRICTED)).toBe(false);
    expect(isRestricted([], RESTRICTED)).toBe(false);
  });
});

const link = (id: string, a: string, b: string, position: number, name = `Link ${id}`): AssistantMenuLink => ({ id, a, b, name, reason: '', position });

describe('menu links', () => {
  const LINKS = [link('l2', 'menu-video', 'menu-fabric', 1, 'Footage and cloth'), link('l1', 'menu-fabric', 'menu-scene', 0, 'Scenes read fabrics')];

  it('a menu\'s links, whichever end it is, in the links\' own order', () => {
    expect(linkedTo('menu-fabric', LINKS).map((l) => l.menuId)).toEqual(['menu-scene', 'menu-video']);
    expect(linkedTo('menu-scene', LINKS).map((l) => l.menuId)).toEqual(['menu-fabric']);
    expect(linkedTo('menu-rent', LINKS)).toEqual([]);
  });

  it('a lane that reads a menu also reads its linked menus, one step only; a lane that reads everything is unchanged', () => {
    const ideas: EngineLane = { id: 'lane-ideas', name: 'Costume ideas', everything: false, menuIds: ['menu-scene'], position: 1 };
    const w = withLinks(ideas, LINKS);
    // Scene → Fabrics; Fabrics → Video is a second step and is not taken.
    expect(w.lane.menuIds).toEqual(['menu-scene', 'menu-fabric']);
    expect(w.added).toEqual(['menu-fabric']);
    expect(withLinks(ALL, LINKS).lane).toBe(ALL);
    // And the engine, given the linked lane, answers from the linked menu's item.
    const q = 'twill weave diagonal ribs';
    expect(ask({ ...BASE, library: LIBRARY, lane: ideas, question: q }).used.map((u) => u.item.id)).toEqual([]);
    expect(ask({ ...BASE, library: LIBRARY, lane: w.lane, question: q }).used.map((u) => u.item.id)).toEqual(['i-weave']);
  });

  it('"You could also visit": each menu offered brings its linked menus right after it, three at most', () => {
    const fabric = MENUS.find((m) => m.id === 'menu-fabric');
    const rent = MENUS.find((m) => m.id === 'menu-rent');
    if (fabric === undefined || rent === undefined) throw new Error('the test menus changed');
    const lv = linkedVisit([fabric], LINKS, MENUS);
    expect(lv.visit.map((m) => m.id)).toEqual(['menu-fabric', 'menu-scene', 'menu-video']);
    expect(lv.added.map((m) => m.id)).toEqual(['menu-scene', 'menu-video']);
    expect(linkedVisit([rent, fabric], LINKS, MENUS).visit.map((m) => m.id)).toEqual(['menu-rent', 'menu-fabric', 'menu-scene']);
    // A link to a menu this version does not have is passed over.
    expect(linkedVisit([fabric], [link('lx', 'menu-fabric', 'menu-gone', 0)], MENUS).visit.map((m) => m.id)).toEqual(['menu-fabric']);
  });

  it('"Test a question": the menus the words match, then the menus their links add, with the link\'s name', () => {
    expect(menusMatching('silk weave for a scene', MENUS).map((m) => m.id)).toEqual(['menu-fabric', 'menu-scene']);
    const t = linkTest('which silk weave', MENUS, LINKS);
    expect(t.answering).toEqual([{ id: 'menu-fabric', path: 'Design Studio › Fabrics' }]);
    expect(t.added).toEqual([
      { id: 'menu-scene', path: 'Content Studio › Scene Studio', link: 'Scenes read fabrics' },
      { id: 'menu-video', path: 'Content Studio › Video analysis', link: 'Footage and cloth' },
    ]);
    expect(linkTest('nothing matches here', MENUS, LINKS)).toEqual({ answering: [], added: [] });
  });
});

describe('answer options', () => {
  it('every option is on until an admin saves, and the defaults name every option the contract lists', () => {
    expect(Object.keys(DEFAULT_OPTIONS).sort()).toEqual([...ASSISTANT_OPTION_KEYS].sort());
    for (const k of ASSISTANT_OPTION_KEYS) expect(DEFAULT_OPTIONS[k], k).toBe(true);
  });

  const page: EngineItem = { id: null, projectId: null, title: 'This page', places: ['all'], passages: ['Page text.'], from: 'page' };
  const saved: EngineItem = { id: null, projectId: null, title: 'Your file: sizes.txt', places: ['all'], passages: ['Chest 38.'] };
  const asked = { history: [{ from: 'person' as const, text: 'What is twill?' }], file: { name: 'brief.pdf', data: 'x' } };
  const off = (k: keyof AssistantOptions): AssistantOptions => ({ ...DEFAULT_OPTIONS, [k]: false });

  it('with every option on, nothing is taken away', () => {
    const o = applyOptions(DEFAULT_OPTIONS, asked, { items: [page, saved], libraryOff: true });
    expect(o.a).toBe(asked);
    expect(o.extra).toEqual({ items: [page, saved], libraryOff: true });
    expect(o.refusedFile).toBeNull();
  });

  it('follow-ups off: the turns before are not read', () => {
    expect(applyOptions(off('followUps'), asked, undefined).a.history).toEqual([]);
  });

  it('visitors\' files off: an attached file is not read and is named, and saved files are not searched; the page still is', () => {
    const o = applyOptions(off('visitorFiles'), asked, { items: [page, saved], libraryOff: false });
    expect(o.a.file).toBeUndefined();
    expect(o.refusedFile).toBe('brief.pdf');
    expect(o.extra?.items.map((i) => i.title)).toEqual(['This page']);
  });

  it('a voice note\'s words answer to "Voice notes", not to "Visitors\' files"', () => {
    const note: EngineItem = { id: null, projectId: null, title: 'Voice note, 0:42 · hem.m4a', places: ['all'], passages: ['Take the hem up two inches.'], pages: null, voice: true };
    expect(applyOptions(off('visitorFiles'), asked, { items: [page, saved, note], libraryOff: false }).extra?.items.map((i) => i.title))
      .toEqual(['This page', 'Voice note, 0:42 · hem.m4a']);
    expect(applyOptions(off('voiceNotes'), asked, { items: [page, saved, note], libraryOff: false }).extra?.items.map((i) => i.title))
      .toEqual(['This page', saved.title]);
  });

  it('this page first off: the page is not read, and "only this page" falls back to the library', () => {
    const o = applyOptions(off('pageFirst'), asked, { items: [page, saved], libraryOff: true });
    expect(o.extra).toEqual({ items: [saved], libraryOff: false });
    expect(applyOptions(off('pageFirst'), asked, { items: [page], libraryOff: true }).extra).toBeUndefined();
  });
});

describe('"How this chat works"', () => {
  const input = (over: Partial<RulesPageInput>): RulesPageInput => ({
    text: 'Opens the chat.\n\n  Picks a lane.  \n', options: DEFAULT_OPTIONS, audience: 'visitor', home: true, restricted: {},
    prefs: { keepDays: 30, visitorFileMB: 5, memberFileMB: 50, answerFrom: 'first' }, idleSeconds: 25, writes: false, lanes: ['Ask anything'],
    voice: { forVisitors: false, forMembers: true, maxMinutes: 10 }, ...over,
  });
  const fact = (r: ReturnType<typeof rulesPage>, key: string): string => r.facts.find((f) => f.key === key)?.text ?? `(no ${key} fact)`;

  it('the admin\'s steps, one a line, blank lines dropped', () => {
    expect(rulesPage(input({})).steps).toEqual(['Opens the chat.', 'Picks a lane.']);
  });

  it('the files a person may attach and their limit come from the settings, and say so when files are off', () => {
    expect(fact(rulesPage(input({})), 'files')).toContain('up to 5 MB (signed in, up to 50 MB)');
    expect(fact(rulesPage(input({ audience: 'member' })), 'files')).toContain('up to 50 MB.');
    expect(fact(rulesPage(input({ home: false, prefs: { keepDays: 7, visitorFileMB: 3, memberFileMB: 50, answerFrom: 'first' } })), 'files')).toContain('up to 3 MB.');
    expect(fact(rulesPage(input({ options: { ...DEFAULT_OPTIONS, visitorFiles: false } })), 'files')).toBe('Files cannot be attached to this chat.');
  });

  it('how long chats are kept comes from the settings', () => {
    expect(fact(rulesPage(input({ prefs: { keepDays: 1, visitorFileMB: 5, memberFileMB: 50, answerFrom: 'first' } })), 'keep')).toMatch(/^Chats are kept for 1 day after/);
    expect(fact(rulesPage(input({})), 'keep')).toMatch(/^Chats are kept for 30 days after/);
  });

  it('who sees what is said for the person reading, and another website\'s visitors are told they are visitors', () => {
    const restricted: RulesRead['restricted'] = { a: 'members', b: 'staff' };
    expect(fact(rulesPage(input({})), 'who')).toBe('Every answer uses material that anyone may read.');
    expect(fact(rulesPage(input({ restricted })), 'who')).toContain('until you sign in');
    expect(fact(rulesPage(input({ restricted, audience: 'member' })), 'who')).toContain('Material for our staff only is left out.');
    expect(fact(rulesPage(input({ restricted, audience: 'staff' })), 'who')).toContain('signed in as staff');
    expect(fact(rulesPage(input({ restricted, home: false })), 'who')).toContain('answered as a visitor');
  });

  it('a follow-up is promised only when answers are written by AI and follow-ups are on', () => {
    expect(fact(rulesPage(input({ writes: true })), 'followUps')).toContain('follow-up');
    expect(fact(rulesPage(input({ writes: false })), 'followUps')).toBe('Each question is answered on its own.');
    expect(fact(rulesPage(input({ writes: true, options: { ...DEFAULT_OPTIONS, followUps: false } })), 'followUps')).toBe('Each question is answered on its own.');
  });

  it('suggestions off leaves out the line that promises them', () => {
    expect(rulesPage(input({})).facts.map((f) => f.key)).toContain('visit');
    expect(rulesPage(input({ options: { ...DEFAULT_OPTIONS, menuSuggestions: false } })).facts.map((f) => f.key)).not.toContain('visit');
  });

  it('voice notes: who may send one, how long, and the switch', () => {
    expect(fact(rulesPage(input({ audience: 'member' })), 'voice')).toBe('You can send a voice note of up to 10 minutes: its words are written out and answered like a typed question.');
    expect(fact(rulesPage(input({})), 'voice')).toBe('Signed in, you can send a voice note.');
    expect(fact(rulesPage(input({ home: false })), 'voice')).toBe('Voice notes are not taken in this chat.');
    expect(fact(rulesPage(input({ home: false, voice: { forVisitors: true, forMembers: true, maxMinutes: 1 } })), 'voice')).toContain('up to 1 minute:');
    expect(fact(rulesPage(input({ audience: 'member', options: { ...DEFAULT_OPTIONS, voiceNotes: false } })), 'voice')).toBe('Voice notes are not taken in this chat.');
  });

  it('pasted links: on, the page is read and its links are not; off, a link is not opened', () => {
    expect(fact(rulesPage(input({})), 'links')).toMatch(/reads that one page .* never the pages it links to/);
    expect(fact(rulesPage(input({ options: { ...DEFAULT_OPTIONS, pastedLinks: false } })), 'links')).toBe('A link pasted in the chat is not opened.');
  });
});
