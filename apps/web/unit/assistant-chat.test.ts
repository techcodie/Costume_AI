/**
 * THE CHAT CORNER'S RULES (lib/assistant-chat.ts), HELD TO SIR'S ASSISTANT FILE (design/uploads/
 * assistant-v1-19-dec.html, its customer side): which files may be attached and how big, where the team and demo
 * buttons go, what the corner does after each kind of reply, and how a file's fate is said. The shapes read from
 * the API are checked too: a config or a reply missing a field is refused, not half-drawn.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  afterReply, attachProblem, fileReadLine, fillBot, formatBytes, isAssistantConfig, isAssistantReply, launcherLine, mimeOf, pageMark, safeHref,
  saysOff, withType,
} from '../lib/assistant-chat';
import { ASSISTANT_MESSAGE_KEYS, type AssistantConfig, type AssistantReply } from '../lib/assistant-contract';

const MB = 1024 * 1024;

describe('attaching a file', () => {
  it('takes PDF, Word and text, by extension and whatever the case', () => {
    for (const name of ['brief.pdf', 'notes.DOCX', 'old.doc', 'list.txt']) expect(attachProblem({ name, size: 10 }, 5), name).toBeNull();
  });

  it('refuses any other type before it looks at the size', () => {
    expect(attachProblem({ name: 'photo.png', size: 10 }, 5)).toEqual({ kind: 'type' });
    expect(attachProblem({ name: 'no-extension', size: 10 }, 5)).toEqual({ kind: 'type' });
    expect(attachProblem({ name: 'huge.exe', size: 99 * MB }, 5)).toEqual({ kind: 'type' });
  });

  it('refuses a file over the admin’s limit, and never allows more than 5 MB', () => {
    expect(attachProblem({ name: 'a.pdf', size: 2 * MB }, 2)).toBeNull();
    expect(attachProblem({ name: 'a.pdf', size: 2 * MB + 1 }, 2)).toEqual({ kind: 'size', limitMB: 2 });
    expect(attachProblem({ name: 'a.pdf', size: 5 * MB + 1 }, 9)).toEqual({ kind: 'size', limitMB: 5 });
  });

  it('says sizes as his file does', () => {
    expect(formatBytes(900)).toBe('900 B');
    expect(formatBytes(52_000)).toBe('51 KB');
    expect(formatBytes(5 * MB + 1)).toBe('5.0 MB');
  });

  it('sends the browser’s type, or the extension’s when the browser gives none', () => {
    expect(mimeOf('a.pdf', 'application/x-custom')).toBe('application/x-custom');
    expect(mimeOf('old.doc', '')).toBe('application/msword');
    expect(mimeOf('list.TXT', '')).toBe('text/plain');
  });
});

describe('the team and demo buttons', () => {
  it('add ?type= to the contact page, after a query and before a fragment', () => {
    expect(withType('/care', 'team')).toBe('/care?type=team');
    expect(withType('/consult?from=bot', 'demo')).toBe('/consult?from=bot&type=demo');
    expect(withType('/about/us#contact', 'team')).toBe('/about/us?type=team#contact');
  });

  it('follow only an address in the app or a web, mail or phone address', () => {
    expect(safeHref('/care')).toBe('/care');
    expect(safeHref('https://example.com/x')).toBe('https://example.com/x');
    expect(safeHref('mailto:team@example.com')).toBe('mailto:team@example.com');
    expect(safeHref('//evil.example')).toBeNull();
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('care')).toBeNull();
  });
});

describe('after a reply (his send)', () => {
  it('a second on-topic miss in a row brings the prompt; the first only starts the silence timer', () => {
    const first = afterReply('notfound', 0);
    expect(first).toEqual({ misses: 1, prompt: false, idle: true });
    expect(afterReply('notfound', first.misses)).toEqual({ misses: 2, prompt: true, idle: false });
  });

  it('an answer starts the count again; off topic neither counts nor clears it', () => {
    expect(afterReply('answer', 1)).toEqual({ misses: 0, prompt: false, idle: true });
    expect(afterReply('offtopic', 1)).toEqual({ misses: 1, prompt: false, idle: true });
    expect(afterReply('notfound', afterReply('offtopic', 1).misses).prompt).toBe(true);
  });

  it('a greeting starts no timer, and "confused" is the prompt itself', () => {
    expect(afterReply('greet', 1)).toEqual({ misses: 1, prompt: false, idle: false });
    expect(afterReply('confused', 0)).toEqual({ misses: 0, prompt: false, idle: false });
  });
});

describe('the words the corner adds', () => {
  it('fills {bot} in a page’s opening, every time it appears', () => {
    expect(fillBot('Hi, I am {bot}. {bot} quotes the library.', 'Costume assistant')).toBe('Hi, I am Costume assistant. Costume assistant quotes the library.');
  });

  it('says what became of a file, with the server’s reason when there is one', () => {
    expect(fileReadLine({ name: 'a.txt', read: 'text', reason: null })).toBe('Your file “a.txt” was read with your question.');
    expect(fileReadLine({ name: 'scan.pdf', read: 'no_text', reason: 'It is a scan.' })).toBe('Your file “scan.pdf” has no text that could be read: It is a scan.');
    expect(fileReadLine({ name: 'old.doc', read: 'unreadable', reason: null })).toBe('Your file “old.doc” could not be read.');
    expect(fileReadLine({ name: 'x.pdf', read: 'refused', reason: 'Over 5 MB' })).toBe('Your file “x.pdf” was not accepted: Over 5 MB');
  });

  it('a PDF’s page follows the source’s title as " · p. 47"; a source with no page gets nothing', () => {
    expect(pageMark(47)).toBe(' · p. 47');
    expect(pageMark(1)).toBe(' · p. 1');
    expect(pageMark(undefined)).toBe('');
    expect(pageMark(null)).toBe('');
    expect(`[1] House rules.pdf${pageMark(47)}`).toBe('[1] House rules.pdf · p. 47');
  });
});

const MESSAGES = Object.fromEntries(ASSISTANT_MESSAGE_KEYS.map((k) => [k, `line for ${k}`]));
const CONFIG: AssistantConfig = {
  on: true, bot: 'Costume assistant', idleSeconds: 8, contactHref: '/care', maxFileMB: 5,
  lanes: [{ id: 'l1', name: 'Ask anything' }],
  opening: { pageId: null, name: 'Home page', text: 'Hi, I am {bot}.', quick: ['What fits size M?'] },
  messages: MESSAGES as AssistantConfig['messages'],
};
const REPLY: AssistantReply = {
  kind: 'answer', text: '', passages: [{ text: 'Size M fits a 36 in bust.', source: 1 }],
  sources: [{ n: 1, title: 'Size chart', itemId: 'i1' }], visit: [{ path: 'Design Studio › Size chart', href: '/x' }], file: null,
};

describe('reading the API', () => {
  it('takes a whole config, and refuses one missing a message or with a bad lane', () => {
    expect(isAssistantConfig(CONFIG)).toBe(true);
    const fewer = Object.fromEntries(Object.entries(CONFIG.messages).filter(([k]) => k !== 'greet'));
    expect(isAssistantConfig({ ...CONFIG, messages: fewer })).toBe(false);
    expect(isAssistantConfig({ ...CONFIG, lanes: [{ id: 1, name: 'x' }] })).toBe(false);
    expect(isAssistantConfig({ ...CONFIG, maxFileMB: 0 })).toBe(false);
  });

  it('hears "off" only when the API says it', () => {
    expect(saysOff({ on: false })).toBe(true);
    expect(saysOff(CONFIG)).toBe(false);
    expect(saysOff(null)).toBe(false);
    expect(saysOff({ error: 'unreachable' })).toBe(false);
  });

  it('takes a whole reply, and refuses an unknown kind or file state', () => {
    expect(isAssistantReply(REPLY)).toBe(true);
    expect(isAssistantReply({ ...REPLY, file: { name: 'a.txt', read: 'text', reason: null } })).toBe(true);
    expect(isAssistantReply({ ...REPLY, kind: 'guess' })).toBe(false);
    expect(isAssistantReply({ ...REPLY, file: { name: 'a.txt', read: 'maybe', reason: null } })).toBe(false);
    expect(isAssistantReply({ ...REPLY, sources: [{ n: '1', title: 'x', itemId: null }] })).toBe(false);
  });

  it('takes a source with a page from 1, or with none, and refuses any other page', () => {
    const withPage = (page: unknown): unknown => ({ ...REPLY, sources: [{ n: 1, title: 'House rules.pdf', itemId: 'i1', page }] });
    expect(isAssistantReply(withPage(47))).toBe(true);
    expect(isAssistantReply(withPage(1))).toBe(true);
    // An item that names no pages: no key at all, as the API sends it.
    expect(isAssistantReply(REPLY)).toBe(true);
    for (const bad of [0, -3, 2.5, '47', null, Number.NaN]) expect(isAssistantReply(withPage(bad)), String(bad)).toBe(false);
  });
});

describe('the launcher', () => {
  it('says where the answers come from, in either mode, and promises neither speed nor being online', () => {
    expect(launcherLine(false)).toBe('Answers from the app’s guides');
    expect(launcherLine(true)).toBe('Answers from our library');
    for (const line of [launcherLine(false), launcherLine(true)]) expect(line).not.toMatch(/online|instant|immediate|second|minute|always/i);
  });

  it('is what the corner draws: the old line is gone from it', () => {
    const corner = readFileSync(join(__dirname, '..', 'components', 'studio', 'StudioChat.tsx'), 'utf8');
    expect(corner).toContain('data-testid="ai-helper-launcher-line">{launcherLine(on !== null)}</small>');
    expect(corner).not.toMatch(/replies instantly/i);
  });
});
