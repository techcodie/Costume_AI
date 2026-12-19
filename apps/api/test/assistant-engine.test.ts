/**
 * THE ASSISTANT'S ENGINE, RULE BY RULE (src/assistant/engine.ts) — sir's `toks`, `split`, `search`, `menusFor`,
 * `onTopic` and the checks in his `send` (design/uploads/assistant-v1-19-dec.html). No database: the engine is pure.
 *
 * The library below is written for these tests. It is not his demo's sample data, which is invented and never shown.
 */
import { describe, expect, it } from 'vitest';

import {
  ask, fill, inLane, isConfused, isGreeting, laneFor, menuName, menusFor, menuWord, onTopic, pageFor, pathOf, projectFor,
  search, split, toks, toReply, toTrace, uniq,
  type EngineItem, type EngineLane, type EngineMenu, type EnginePage,
} from '../src/assistant/engine.js';
import type { AssistantMessages } from '../src/assistant/contract.js';

const MENUS: EngineMenu[] = [
  { id: 'menu-fabric', path: 'Design Studio › Fabrics', keywords: 'fabric weave cotton silk', href: '/components/fabrics', position: 0 },
  { id: 'menu-scene', path: 'Content Studio › Scene Studio', keywords: 'scene script character', href: '/scene', position: 1 },
  { id: 'menu-rent', path: 'Marketplace › Rentals', keywords: 'rent rental deposit hire', href: '/marketplace?mode=rent', position: 2 },
  { id: 'menu-video', path: 'Content Studio › Video analysis', keywords: 'video clip shot', href: '/video-analysis', position: 3 },
];
const LANES: EngineLane[] = [
  { id: 'lane-scenes', name: 'Scenes only', everything: false, menuIds: ['menu-scene'], position: 2 },
  { id: 'lane-all', name: 'Ask anything', everything: true, menuIds: [], position: 0 },
  { id: 'lane-ideas', name: 'Costume ideas', everything: false, menuIds: ['menu-fabric'], position: 1 },
];
const PAGES: EnginePage[] = [
  { id: 'page-home', name: 'Home page', match: '/', menuId: null },
  { id: 'page-scene', name: 'Scene Studio', match: '/scene', menuId: 'menu-scene' },
  { id: 'page-market', name: 'Marketplace', match: '/marketplace', menuId: 'menu-rent' },
  { id: 'page-market-inbox', name: 'Marketplace inbox', match: '/marketplace/inbox', menuId: null },
];
const P1 = 'project-1';
const item = (id: string, title: string, places: string[], text: string, projectId = P1): EngineItem =>
  ({ id, projectId, title, places, passages: split(text) });
const LIBRARY: EngineItem[] = [
  item('i-weave', 'Weave notes', ['menu-fabric'], 'A twill weave shows diagonal ribs. It will drape better than a plain weave.'),
  item('i-scene', 'Breakdown guide', ['menu-scene'], 'A breakdown lists every character in each scene. Each costume change is counted per scene.'),
  item('i-deposit', 'Deposit rules', ['menu-rent'], 'A rental deposit is returned when the costume comes back undamaged. The owner sets the deposit.'),
  item('i-everywhere', 'House style', ['all'], 'Every costume sheet carries the production title. Sheets are printed on A4.'),
];
const BASE = { menus: MENUS, topicWords: 'costume dress outfit garment design film', projectId: P1, library: LIBRARY, attached: null };
const lane = (id: string): EngineLane => {
  const l = LANES.find((x) => x.id === id);
  if (l === undefined) throw new Error(`no lane ${id}`);
  return l;
};
const page = (id: string): EnginePage => {
  const p = PAGES.find((x) => x.id === id);
  if (p === undefined) throw new Error(`no page ${id}`);
  return p;
};
const MESSAGES: AssistantMessages = {
  greet: 'Hi! I am {bot}.', notfound: 'Nothing found.', refuse: 'Only costumes, please.', visit: 'You could also visit',
  nudge: 'Team or demo?', confused: 'Not sure where to start? {bot} can call the team.', team: 'Talk to our team', demo: 'Book a demo',
  fileOk: 'Got it.', fileType: 'PDF or Word only.', fileSize: 'Too big.',
};

describe('toks — his words', () => {
  it('keeps runs of three or more letters, lowercased, without his stop words, then cuts -ing, -ed, -es, -s', () => {
    expect(toks('What measurements fit size M?')).toEqual(['measurement', 'fit', 'size']);
    expect(toks('Dresses, clothing and DYED silks')).toEqual(['dress', 'cloth', 'dy', 'silk']);
  });

  it('drops a stop word before cutting its ending, as his file does — "uses" is not a stop word, "use" is', () => {
    expect(toks('use uses')).toEqual(['us']);
  });

  it('reads letters a to z only: digits and accents break a word', () => {
    expect(toks('size 42 café')).toEqual(['size', 'caf']);
  });

  it('uniq keeps the first of each, in order', () => {
    expect(uniq(['silk', 'weave', 'silk'])).toEqual(['silk', 'weave']);
  });
});

describe('split — two sentences to a passage, cut where his file cuts', () => {
  it('pairs sentences ended by . ! or ?, and a last sentence with no mark', () => {
    expect(split('One. Two! Three? Four')).toEqual(['One. Two!', 'Three? Four']);
  });

  it('a line break ends a sentence, and the passage reads it as a space rather than gluing two words', () => {
    expect(split('Line one\nLine two\nLine three')).toEqual(['Line one Line two', 'Line three']);
  });

  it('nothing to cut is no passage', () => {
    expect(split('')).toEqual([]);
    expect(split('...!?')).toEqual([]);
    expect(split('   \n  ')).toEqual([]);
  });
});

describe('the checks at the top of his send', () => {
  it('a greeting is the greeting and nothing more', () => {
    for (const q of ['hi', 'Hello!', 'hey.', 'Namaste', 'good morning', 'Good evening!!']) expect(isGreeting(q), q).toBe(true);
    for (const q of ['hi there', 'hello, what is twill?', 'good night']) expect(isGreeting(q), q).toBe(false);
  });

  it('confused unless the question names video, scene or size', () => {
    for (const q of ['I am confused', "I don't understand", 'not sure what to do', "I'm lost", 'stuck']) expect(isConfused(q), q).toBe(true);
    for (const q of ['stuck on the video', 'confused about scene numbers', 'not sure of my size', 'what is twill?']) expect(isConfused(q), q).toBe(false);
  });
});

describe('which lane, which project, which page', () => {
  it('with none asked, the first lane and the first project BY POSITION, wherever they sit in the list', () => {
    expect(laneFor(undefined, LANES)?.id).toBe('lane-all');
    expect(projectFor(undefined, [{ id: 'p-b', position: 3 }, { id: 'p-a', position: 1 }])?.id).toBe('p-a');
  });

  it('an id that is not a lane or a project is null, never another one', () => {
    expect(laneFor('lane-gone', LANES)).toBeNull();
    expect(projectFor('p-gone', [{ id: 'p-a', position: 0 }])).toBeNull();
    expect(laneFor('lane-ideas', LANES)?.name).toBe('Costume ideas');
  });

  it('a page matches its path and the paths below it, the longest match winning; "/" is the fallback', () => {
    expect(pageFor('/scene', PAGES)?.id).toBe('page-scene');
    expect(pageFor('/scene/flow', PAGES)?.id).toBe('page-scene');
    expect(pageFor('/scenery', PAGES)?.id).toBe('page-home');
    expect(pageFor('/marketplace/inbox/42', PAGES)?.id).toBe('page-market-inbox');
    expect(pageFor('/marketplace?mode=rent#top', PAGES)?.id).toBe('page-market');
    expect(pageFor(undefined, PAGES)?.id).toBe('page-home');
    expect(pageFor('https://elsewhere.example/scene', PAGES)?.id).toBe('page-home');
    expect(pageFor('/scene', PAGES.filter((p) => p.match !== '/' && p.match !== '/scene'))).toBeNull();
    expect(pathOf('/scene?x=1')).toBe('/scene');
  });
});

describe('search — his scoring', () => {
  it('scores one per question word found in the passage or its title, and keeps a passage only at 1 or more', () => {
    const r = search('Does a twill weave drape?', LIBRARY, null);
    expect(r.words).toEqual(['twill', 'weave', 'drape']);
    expect(r.used.map((u) => [u.item.id, u.score, u.hit])).toEqual([['i-weave', 3, ['twill', 'weave', 'drape']]]);
    expect(r.matched).toBe(1);
  });

  it('adds half a point for an item under the menu of the page the customer is on, which changes who ranks first', () => {
    const scene = item('i-scene-deposit', 'Scene deposits', ['menu-scene'], 'A deposit is held for each scene costume. Nothing else.');
    const rent = item('i-rent-deposit', 'Rent deposits', ['menu-rent'], 'A deposit is held for each hired costume. Nothing else.');
    const onScene = search('deposit', [rent, scene], page('page-scene'));
    expect(onScene.used.map((u) => [u.item.id, u.score])).toEqual([['i-scene-deposit', 1.5], ['i-rent-deposit', 1]]);
    const onMarket = search('deposit', [scene, rent], page('page-market'));
    expect(onMarket.used.map((u) => [u.item.id, u.score])).toEqual([['i-rent-deposit', 1.5], ['i-scene-deposit', 1]]);
  });

  it('keeps the best two, the second only at 0.6 of the first or more; matched counts every passage that scored', () => {
    const strong = item('i-strong', 'Strong', ['all'], 'Twill weave drape fold. End.');
    const weak = item('i-weak', 'Weak', ['all'], 'A drape. End.');
    const r = search('twill weave drape fold', [weak, strong], null);
    expect(r.used.map((u) => [u.item.id, u.score])).toEqual([['i-strong', 4]]);
    expect(r.matched).toBe(2);
  });

  it('equal scores keep the order the items came in (newest first, as his library lists them)', () => {
    const a = item('i-a', 'A', ['all'], 'Silk shines. End.');
    const b = item('i-b', 'B', ['all'], 'Silk creases. End.');
    expect(search('silk', [b, a], null).used.map((u) => u.item.id)).toEqual(['i-b', 'i-a']);
  });
});

describe('lanes and projects decide what is read', () => {
  it('a Scene Studio note never answers in a lane that does not read Scene Studio', () => {
    const q = 'What does a breakdown list for each character?';
    expect(ask({ ...BASE, question: q, lane: lane('lane-scenes'), page: null }).used.map((u) => u.item.id)).toEqual(['i-scene']);
    const ideas = ask({ ...BASE, question: q, lane: lane('lane-ideas'), page: null });
    expect(ideas.used.map((u) => u.item.id)).not.toContain('i-scene');
    expect(ideas.kind).not.toBe('answer');
  });

  it('an item in "all" places is in every lane; a lane that reads everything reads every item', () => {
    const everywhere = LIBRARY.find((i) => i.id === 'i-everywhere');
    if (everywhere === undefined) throw new Error('fixture');
    for (const l of LANES) expect(inLane(everywhere, l), l.id).toBe(true);
    for (const it of LIBRARY) expect(inLane(it, lane('lane-all')), it.id ?? '').toBe(true);
    expect(ask({ ...BASE, question: 'Which paper are sheets printed on?', lane: lane('lane-ideas'), page: null }).used.map((u) => u.item.id)).toEqual(['i-everywhere']);
  });

  it('a lane that reads only some menus does not read the others', () => {
    const deposit = LIBRARY.find((i) => i.id === 'i-deposit');
    if (deposit === undefined) throw new Error('fixture');
    expect(inLane(deposit, lane('lane-ideas'))).toBe(false);
    expect(inLane(deposit, lane('lane-scenes'))).toBe(false);
  });

  it('only the asked project is read', () => {
    const other = item('i-other', 'Other product', ['all'], 'Twill weave drapes in the other product. End.', 'project-2');
    const r = ask({ ...BASE, library: [other, ...LIBRARY], question: 'twill weave', lane: lane('lane-all'), page: null });
    expect(r.used.map((u) => u.item.id)).toEqual(['i-weave']);
    const r2 = ask({ ...BASE, projectId: 'project-2', library: [other, ...LIBRARY], question: 'twill weave', lane: lane('lane-all'), page: null });
    expect(r2.used.map((u) => u.item.id)).toEqual(['i-other']);
  });

  it('the customer’s own file is read with the library, whatever the lane, ahead of an equal library passage', () => {
    const attached: EngineItem = { id: null, projectId: null, title: 'Your file: brief.pdf', places: [], passages: split('The lead wears a twill weave coat. End.') };
    const r = ask({ ...BASE, attached, question: 'twill weave coat', lane: lane('lane-scenes'), page: null });
    expect(r.kind).toBe('answer');
    expect(r.used.map((u) => u.item.id)).toEqual([null]);
    const reply = toReply(r, MESSAGES, 'Costume assistant', '', null);
    expect(reply.sources).toEqual([{ n: 1, title: 'Your file: brief.pdf', itemId: null }]);
  });
});

describe('his replies when nothing is found', () => {
  it('nothing matched and no costume word: off topic, with his refuse line', () => {
    const o = ask({ ...BASE, question: 'Who won the cricket match?', lane: lane('lane-all'), page: null });
    expect(o.kind).toBe('offtopic');
    expect(toReply(o, MESSAGES, 'Costume assistant', '', null)).toEqual({ kind: 'offtopic', text: 'Only costumes, please.', passages: [], sources: [], visit: [], file: null });
  });

  it('nothing matched but a costume or menu word: not found, with his notfound line', () => {
    expect(ask({ ...BASE, question: 'Which outfit for a wedding?', lane: lane('lane-all'), page: null }).kind).toBe('notfound');
    // A menu keyword counts as on topic too.
    expect(ask({ ...BASE, question: 'clip', lane: lane('lane-all'), page: null }).kind).toBe('notfound');
    expect(onTopic(['clip'], MENUS, '')).toBe(true);
    expect(onTopic(['cricket'], MENUS, 'costume')).toBe(false);
  });

  it('greeting and confused come before any search, with their own lines and {bot} filled', () => {
    const hi = ask({ ...BASE, question: 'hello', lane: lane('lane-all'), page: null });
    expect(toReply(hi, MESSAGES, 'Costume assistant', '', null).text).toBe('Hi! I am Costume assistant.');
    const lost = ask({ ...BASE, question: 'I am confused about weave', lane: lane('lane-all'), page: null });
    expect(lost.kind).toBe('confused');
    expect(toReply(lost, MESSAGES, 'Ada', '', null).text).toBe('Not sure where to start? Ada can call the team.');
  });
});

describe('menusFor — "You could also visit"', () => {
  it('scores keyword hits, adds two for each used passage’s menus, and keeps three, ties in the menus’ order', () => {
    const r = search('silk weave', LIBRARY, null);
    // menu-fabric: silk + weave = 2, plus 2 for i-weave's passage.
    expect(menusFor('silk weave', r.used, MENUS).map((m) => m.id)).toEqual(['menu-fabric']);
    expect(menusFor('scene video rent clip', [], MENUS).map((m) => m.id)).toEqual(['menu-video', 'menu-scene', 'menu-rent']);
  });

  it('an item in "all" places adds no menu', () => {
    const r = search('production title', LIBRARY, null);
    expect(r.used.map((u) => u.item.id)).toEqual(['i-everywhere']);
    expect(menusFor('production title', r.used, MENUS)).toEqual([]);
  });

  it('refuses a passage placed under a menu that is not in the list — that cannot happen, so it is not skipped', () => {
    const stray = item('i-stray', 'Stray', ['menu-gone'], 'Silk. End.');
    expect(() => menusFor('silk', search('silk', [stray], null).used, MENUS)).toThrow(/impossible/);
  });
});

describe('the reply and the trace', () => {
  it('quotes the passages with numbered sources, one number per item, and the menus to visit', () => {
    const two = item('i-two', 'Twill sheet', ['menu-fabric'], 'Twill is a weave. It has ribs. Twill weave hides wear. It lasts.');
    const o = ask({ ...BASE, library: [two], question: 'twill weave', lane: lane('lane-all'), page: null });
    expect(o.kind).toBe('answer');
    const reply = toReply(o, MESSAGES, 'Costume assistant', '', null);
    expect(reply.passages).toEqual([{ text: 'Twill is a weave. It has ribs.', source: 1 }, { text: 'Twill weave hides wear. It lasts.', source: 1 }]);
    expect(reply.sources).toEqual([{ n: 1, title: 'Twill sheet', itemId: 'i-two' }]);
    expect(reply.visit).toEqual([{ path: 'Design Studio › Fabrics', href: '/components/fabrics' }]);
    expect(reply.text).toBe('');
  });

  it('the trace names the lane, the page, the words, each passage’s places and score, and the menus offered', () => {
    const o = ask({ ...BASE, question: 'Does a twill weave drape?', lane: lane('lane-ideas'), page: page('page-scene') });
    expect(toTrace(o, lane('lane-ideas'), page('page-scene'), MENUS)).toEqual({
      lane: 'Costume ideas', page: 'Scene Studio', words: ['twill', 'weave', 'drape'], matched: 1,
      used: [{ source: 1, title: 'Weave notes', places: ['Design Studio › Fabrics'], hit: ['twill', 'weave', 'drape'], score: 3 }],
      menus: ['Design Studio › Fabrics'],
    });
    const all = ask({ ...BASE, question: 'production title', lane: lane('lane-all'), page: null });
    expect(toTrace(all, lane('lane-all'), null, MENUS).used.map((u) => u.places)).toEqual([['All places']]);
  });

  it('a PDF’s passage says its page: one PDF quoted from pages 3 and 47 is two sources; two passages from one page are one', () => {
    const pdf: EngineItem = {
      id: 'i-pdf', projectId: P1, title: 'House rules.pdf', places: ['all'],
      passages: ['Twill weave is pressed on the reverse.', 'Twill weave is never bleached.', 'A twill weave lining is hand sewn.'],
      pages: [3, 47, 3],
    };
    const o = ask({ ...BASE, library: [pdf], question: 'twill weave', lane: lane('lane-all'), page: null });
    expect(o.kind).toBe('answer');
    expect(o.used.map((u) => u.page)).toEqual([3, 47]);
    const reply = toReply(o, MESSAGES, 'Costume assistant', '', null);
    expect(reply.sources).toEqual([
      { n: 1, title: 'House rules.pdf', itemId: 'i-pdf', page: 3 },
      { n: 2, title: 'House rules.pdf', itemId: 'i-pdf', page: 47 },
    ]);
    expect(reply.passages.map((p) => p.source)).toEqual([1, 2]);
    // The trace's numbers are the reply's, so the admin's trace finds each passage's page by its source number.
    expect(toTrace(o, lane('lane-all'), null, MENUS).used.map((u) => u.source)).toEqual([1, 2]);

    const samePage: EngineItem = { ...pdf, pages: [3, 3, 3] };
    const one = toReply(ask({ ...BASE, library: [samePage], question: 'twill weave', lane: lane('lane-all'), page: null }), MESSAGES, 'Costume assistant', '', null);
    expect(one.sources).toEqual([{ n: 1, title: 'House rules.pdf', itemId: 'i-pdf', page: 3 }]);
    expect(one.passages.map((p) => p.source)).toEqual([1, 1]);
  });

  it('a source with no pages carries no page at all — absent, not null or undefined', () => {
    const o = ask({ ...BASE, question: 'production title', lane: lane('lane-all'), page: null });
    const reply = toReply(o, MESSAGES, 'Costume assistant', '', null);
    expect(reply.sources).toHaveLength(1);
    for (const s of reply.sources) expect(Object.keys(s).sort()).toEqual(['itemId', 'n', 'title']);
    const nulled: EngineItem = { ...item('i-null', 'Null pages', ['all'], 'Twill weave rules. End.'), pages: null };
    const r = toReply(ask({ ...BASE, library: [nulled], question: 'twill weave', lane: lane('lane-all'), page: null }), MESSAGES, 'Costume assistant', '', null);
    expect(r.sources).toHaveLength(1);
    for (const s of r.sources) expect('page' in s).toBe(false);
  });

  it('pages that do not match the passages one for one are refused — a wrong page would be cited with confidence', () => {
    const short: EngineItem = { id: 'i-short', projectId: P1, title: 'Short.pdf', places: ['all'], passages: ['Twill weave one.', 'Twill weave two.'], pages: [1] };
    expect(() => search('twill weave', [short], null)).toThrow(/impossible/);
  });

  it('fill puts in the bot’s name and the page’s menu name', () => {
    expect(menuName('Content Studio › Scene Studio')).toBe('Scene Studio');
    expect(menuWord(page('page-scene'), MENUS)).toBe('Scene Studio');
    expect(menuWord(page('page-home'), MENUS)).toBe('Home page');
    expect(menuWord(null, MENUS)).toBe('');
    expect(fill('I am {bot}, on {menu}. {bot}!', 'Ada', 'Rentals')).toBe('I am Ada, on Rentals. Ada!');
  });
});
