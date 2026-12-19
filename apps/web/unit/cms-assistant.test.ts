/**
 * SIR'S ASSISTANT PAGE, ITS PURE RULES (components/cms/assistant/model.ts): the places tree, the file checks done
 * before anything is sent, his message list, and the Settings form's ranges.
 */
import { describe, expect, it } from 'vitest';

import { ASSISTANT_MESSAGE_KEYS, type AssistantLane, type AssistantMenu, type AssistantPage } from '../lib/assistant-contract';
import {
  ALL, autoTitle, base64Of, CHAT_EXTS, checkFile, cleanedLine, draftOf, emptyLibraryLine, fill, fmtBytes, groupState, homePage, laneReads, LIBRARY_EXTS, MB,
  menuGroups, menuWord, MESSAGE_GROUPS, mimeOf, normalisePath, placeName, placesSummary, pruneSel, quickList, settingsOf, SIRS_MESSAGES, toggleMenus,
} from '../components/cms/assistant/model';

const menu = (id: string, path: string, position: number): AssistantMenu => ({ id, path, keywords: '', href: `/${id}`, position });
const MENUS = [
  menu('m3', 'Content Studio › Scene Studio', 3),
  menu('m1', 'Design Studio › Size chart', 1),
  menu('m2', 'Design Studio › Product glossary', 2),
  menu('m4', 'Support', 4),
];

describe('the places tree', () => {
  it('groups menus by the words before "›", in the server’s order, whatever order they arrive in', () => {
    expect(menuGroups(MENUS)).toEqual([
      { name: 'Design Studio', menus: [{ id: 'm1', leaf: 'Size chart' }, { id: 'm2', leaf: 'Product glossary' }] },
      { name: 'Content Studio', menus: [{ id: 'm3', leaf: 'Scene Studio' }] },
      { name: 'Support', menus: [{ id: 'm4', leaf: 'Support' }] },
    ]);
  });

  it('ticking a menu leaves "All places", and a group ticks or unticks all of its menus', () => {
    expect(toggleMenus([ALL], ['m1'], true)).toEqual(['m1']);
    expect(toggleMenus(['m3'], ['m1', 'm2'], true)).toEqual(['m3', 'm1', 'm2']);
    expect(toggleMenus(['m3', 'm1', 'm2'], ['m1', 'm2'], false)).toEqual(['m3']);
    expect(toggleMenus(['m1'], ['m1'], true)).toEqual(['m1']);
  });

  it('a group is ticked, half-ticked or not, by its own menus', () => {
    expect(groupState(['m1', 'm2'], ['m1', 'm2'])).toBe('all');
    expect(groupState(['m1'], ['m1', 'm2'])).toBe('some');
    expect(groupState(['m3'], ['m1', 'm2'])).toBe('none');
  });

  it('says what is selected, and forgets menus that were removed', () => {
    expect(placesSummary([])).toBe('No place selected');
    expect(placesSummary([ALL])).toBe('All places selected');
    expect(placesSummary(['m1'])).toBe('1 place selected');
    expect(placesSummary(['m1', 'm2'])).toBe('2 places selected');
    expect(pruneSel(['m1', 'gone', ALL], MENUS)).toEqual(['m1', ALL]);
  });

  it('names a place by its menu, and says so when the menu is gone', () => {
    expect(placeName(ALL, MENUS, '?')).toBe('All places');
    expect(placeName('m2', MENUS, '?')).toBe('Design Studio › Product glossary');
    expect(placeName('gone', MENUS, '(removed menu)')).toBe('(removed menu)');
  });

  it('reads a ">" typed on a keyboard as his "›"', () => {
    expect(normalisePath('  Marketplace>Rentals ')).toBe('Marketplace › Rentals');
    expect(normalisePath('Design Studio ›  Size  chart')).toBe('Design Studio › Size chart');
  });
});

describe('files, checked before anything is read or sent', () => {
  it('refuses by kind first, then by size; the library takes .txt and the chat does not', () => {
    expect(checkFile({ name: 'Fit.PDF', size: 10 }, LIBRARY_EXTS, 5)).toBe('ok');
    expect(checkFile({ name: 'notes.txt', size: 10 }, LIBRARY_EXTS, 5)).toBe('ok');
    expect(checkFile({ name: 'notes.txt', size: 10 }, CHAT_EXTS, 5)).toBe('type');
    expect(checkFile({ name: 'photo.jpg', size: 99 * MB }, LIBRARY_EXTS, 5)).toBe('type');
    expect(checkFile({ name: 'big.docx', size: 5 * MB }, LIBRARY_EXTS, 5)).toBe('ok');
    expect(checkFile({ name: 'big.docx', size: 5 * MB + 1 }, LIBRARY_EXTS, 5)).toBe('size');
    expect(checkFile({ name: 'big.docx', size: 2 * MB + 1 }, CHAT_EXTS, 2)).toBe('size');
    expect(checkFile({ name: 'no-extension', size: 1 }, LIBRARY_EXTS, 5)).toBe('type');
  });

  it('names a file’s type when the browser does not, and sends only the base64', () => {
    expect(mimeOf('a.docx', '')).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    expect(mimeOf('a.pdf', 'application/pdf')).toBe('application/pdf');
    expect(base64Of('data:application/pdf;base64,JVBERi0=')).toBe('JVBERi0=');
  });

  it('prints sizes as his file does', () => {
    expect([fmtBytes(900), fmtBytes(52_000), fmtBytes(Math.round(1.3 * MB))]).toEqual(['900 B', '51 KB', '1.3 MB']);
  });
});

describe('his words', () => {
  it('his tab 05 lists every message the contract has, once each', () => {
    const listed = MESSAGE_GROUPS.flatMap(([, rows]) => rows.map(([k]) => k));
    expect([...listed].sort()).toEqual([...ASSISTANT_MESSAGE_KEYS].sort());
    expect(Object.keys(SIRS_MESSAGES).sort()).toEqual([...ASSISTANT_MESSAGE_KEYS].sort());
  });

  it('fills the bot’s name, and marks where a menu’s name will go', () => {
    expect(fill('Hi, I am {bot}. {bot} again; see {menu}.', 'Costume assistant')).toBe('Hi, I am Costume assistant. Costume assistant again; see ‹menu name›.');
  });

  it('{menu} on a page is its menu’s last part, else the page’s own name, as the server fills it', () => {
    const page = (menuId: string | null): AssistantPage => ({ id: 'p', name: 'Rentals page', match: '/rentals', menuId, opening: '', quick: [], position: 0 });
    expect([menuWord(page('m2'), MENUS), menuWord(page(null), MENUS), menuWord(page('gone'), MENUS), menuWord(null, MENUS)])
      .toEqual(['Product glossary', 'Rentals page', 'Rentals page', '']);
  });

  it('quick questions are the non-empty lines; a note with no title takes its first forty characters', () => {
    expect(quickList('  What fits size M?\n\n Where can I rent one?  \n')).toEqual(['What fits size M?', 'Where can I rent one?']);
    expect(autoTitle('short')).toBe('short');
    expect(autoTitle('x'.repeat(41))).toBe(`${'x'.repeat(40)}…`);
  });

  it('a lane says what it reads', () => {
    const lane = (everything: boolean, menuIds: string[]): AssistantLane => ({ id: 'l', name: 'L', everything, menuIds, position: 0 });
    expect(laneReads(lane(true, ['m1']), MENUS)).toBe('reads everything');
    expect(laneReads(lane(false, []), MENUS)).toBe('reads no menu yet');
    expect(laneReads(lane(false, ['m1', 'm4']), MENUS)).toBe('reads Design Studio › Size chart, Support');
  });

  it('the chat opens on the page for "/", else the first the server lists', () => {
    const page = (id: string, match: string, position: number): AssistantPage => ({ id, name: id, match, menuId: null, opening: '', quick: [], position });
    expect(homePage([page('a', '/sizes', 0), page('home', '/', 5)])?.id).toBe('home');
    expect(homePage([page('b', '/b', 2), page('a', '/a', 1)])?.id).toBe('a');
    expect(homePage([])).toBeNull();
  });
});

describe('what the library row says was left out of a file', () => {
  it('names the lines repeated across pages and the repeated passages, in plain words', () => {
    expect(cleanedLine({ repeatedLines: 398, duplicatePassages: 3 }))
      .toBe('Left out 398 lines repeated across pages (headers, footers, page numbers) and 3 repeated passages.');
    expect(cleanedLine({ repeatedLines: 1, duplicatePassages: 0 })).toBe('Left out 1 line repeated across pages (headers, footers, page numbers).');
    expect(cleanedLine({ repeatedLines: 0, duplicatePassages: 1 })).toBe('Left out 1 repeated passage.');
    expect(cleanedLine({ repeatedLines: 12000, duplicatePassages: 0 })).toBe('Left out 12,000 lines repeated across pages (headers, footers, page numbers).');
  });

  it('says nothing when nothing was left out, or for a note or an item read before this was counted', () => {
    expect(cleanedLine({ repeatedLines: 0, duplicatePassages: 0 })).toBeNull();
    expect(cleanedLine(undefined)).toBeNull();
  });
});

describe('the line that says members still see the help guide', () => {
  const settings = { onSite: true };
  const projects = [{ id: 'p1', name: 'CostumeAI Studio' }, { id: 'p2', name: 'Second project' }];
  // The corner's own reading, as the server gives it: the project it answers from, and whether anything there is searched.
  const unstocked = { projectId: 'p1', stocked: false };
  const LINE = 'The assistant is on, but nothing in CostumeAI Studio, the project the chat corner answers from, is searchable yet, so members '
    + 'still see the help guide. Add data to CostumeAI Studio, or add the app’s help guides.';

  it('is shown while the switch is on and the corner’s project has nothing searched, naming that project', () => {
    expect(emptyLibraryLine({ settings, corner: unstocked, projects })).toBe(LINE);
  });

  it('follows the corner’s reading, not the item list: a searched item in another project does not hide it', () => {
    // The corner asks with no project and is answered from the first; an item searched in p2 is never quoted to it.
    const admin = { settings, corner: unstocked, projects, items: [{ status: 'indexed' as const, passages: 3, projectId: 'p2' }] };
    expect(emptyLibraryLine(admin)).toBe(LINE);
  });

  it('never calls a library that holds items empty: scans and unreadable files are in it, and nothing quotes them', () => {
    const held = [{ status: 'no_text' as const, passages: 0, projectId: 'p1' }, { status: 'unreadable' as const, passages: 0, projectId: 'p1' }];
    const admin = { settings, corner: unstocked, projects, items: held };
    const line = emptyLibraryLine(admin);
    expect(line).toBe(LINE);
    expect(line).not.toMatch(/\bempty\b/);
  });

  it('goes once the corner’s project has something searched', () => {
    expect(emptyLibraryLine({ settings, corner: { projectId: 'p1', stocked: true }, projects })).toBeNull();
  });

  it('is not shown with the switch off: the corner is the helper then, and the switch says so', () => {
    expect(emptyLibraryLine({ settings: { onSite: false }, corner: unstocked, projects })).toBeNull();
  });
});

describe('Settings, checked before Save', () => {
  const ok = { bot: 'Costume assistant', idleSeconds: 8, contactHref: '/contact-us', maxFileMB: 5, topicWords: 'costume  dress', onSite: true };

  it('takes the contract’s ranges, and tidies the topic words', () => {
    expect(settingsOf(draftOf(ok))).toEqual({ value: { ...ok, topicWords: 'costume dress' } });
  });

  it('refuses what the contract would, with a sentence', () => {
    const bad = (patch: Partial<ReturnType<typeof draftOf>>): boolean => 'error' in settingsOf({ ...draftOf(ok), ...patch });
    expect([
      bad({ bot: '  ' }), bad({ idleSeconds: '' }), bad({ idleSeconds: '2' }), bad({ idleSeconds: '601' }), bad({ idleSeconds: '8.5' }),
      bad({ maxFileMB: '0' }), bad({ maxFileMB: '6' }), bad({ maxFileMB: '' }), bad({ contactHref: 'contact-us' }),
    ]).toEqual([true, true, true, true, true, true, true, true, true]);
    expect([bad({ idleSeconds: '3' }), bad({ idleSeconds: '600' }), bad({ maxFileMB: '1' })]).toEqual([false, false, false]);
  });
});
