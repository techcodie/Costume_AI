/**
 * ONE HELPER QUESTION FITS ONE MINUTE OF A FREE PLAN (capabilities.ts,
 * `renderAskPrompt`).
 *
 * Groq's free plan caps a minute at 8,000 tokens and counts a request as its
 * prompt plus the answer allowance; on 22 December 2026 the helper's prompt
 * alone was "Requested 11692", so every question was refused with a 413.
 *
 * THE SIZE IS ASSERTED ON THE ESTIMATE, NOT ON THE SERVICE'S COUNT, because the
 * service's tokenizer is not here. The estimate is built to run high, and on
 * the day it was measured it did: the trimmed prompts of 6,132 and 10,859
 * characters estimated 2,094 and 3,684, and Groq counted 1,650 and 2,680
 * prompt tokens for them. So the bound below has that margin on top of the
 * 2,000 between ASK_REQUEST_TOKENS and the cap.
 *
 * Every size assertion here comes with one that the prompt still carries what
 * it must — a prompt held small by being empty passes any size bound.
 * apps/api/test/ask-size.test.ts holds the same bound over the app's real
 * guides, page by page.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  ASK_OVERHEAD_TOKENS, ASK_PAGE_TOKENS, ASK_PURPOSE_PAGES, ASK_REPLY, ASK_REQUEST_TOKENS, askInputTokens, askWords,
  highTokenEstimate, renderAskPrompt, runAskReply, type AskGuide, type AskTurn,
} from '../src/capabilities.js';

/** The free plan's cap on one minute, which one request may not pass (Groq, 22 December 2026). */
const FREE_PLAN_TOKENS_PER_MINUTE = 8_000;
/** The route's limits (apps/api/src/routes/ask.ts): a question or a turn of up to 1,000 characters, six turns. */
const MAX_MESSAGE = 1_000;
const MAX_HISTORY = 6;

const pad = (seed: string, n: number): string => (`${seed} `).repeat(Math.ceil(n / (seed.length + 1))).slice(0, n);
const between = (text: string, from: string, to: string | null): string => {
  const at = text.indexOf(from);
  if (at < 0) return '';
  const rest = text.slice(at + from.length);
  return to === null ? rest : rest.slice(0, rest.indexOf(to));
};

/**
 * A guide the shape of the app's (22 December: 69 pages, their names and paths
 * about 2,300 characters, purposes up to 112, the biggest page guide about
 * 1,250, lines of what is new up to about 1,000), with more pages and every
 * part as long as it gets, or longer.
 */
function worstGuide(): AskGuide {
  const pages = Array.from({ length: 75 }, (_, i) => ({
    name: `Department page ${i + 1}`,
    href: `/dept-${i + 1}`,
    purpose: pad(`Records the rails, fittings and measurements of page ${i + 1}`, 120),
  }));
  const months = ['December 2026', 'November 2026', 'October 2026'];
  const whatsNew = ['# What is new', '', 'Newest first.', '']
    .concat(months.flatMap((m) => [`## ${m}`, '', ...Array.from({ length: 60 }, (_, i) => `- ${pad(`${m} change ${i + 1}: rails, fittings and measurements`, 1_000)}`), '']))
    .join('\n');
  return {
    page: { name: 'Measurements library', href: '/dept-1', purpose: pad('Sizes for the cast', 120), about: pad('Every measurement of every character', 6_000), steps: Array.from({ length: 12 }, (_, i) => pad(`Step ${i + 1}`, 300)) },
    pages,
    whatsNew,
  };
}

const ascii = (n: number): string => pad('Where do I print the rails, fittings and measurements sheet for VESNA', n);
const nonAscii = (n: number): string => 'कपड़ों का नाप'.repeat(Math.ceil(n / 12)).slice(0, n);
const history = (text: (i: number) => string): AskTurn[] => Array.from({ length: MAX_HISTORY }, (_, i) => ({ from: i % 2 === 0 ? 'person' : 'helper', text: text(i) }));

describe('the size of one request', () => {
  it('the limit leaves the free plan room for a second question in the same minute', () => {
    expect(askInputTokens() + ASK_REPLY.maxOutputTokens + ASK_OVERHEAD_TOKENS).toBe(ASK_REQUEST_TOKENS);
    expect(ASK_REQUEST_TOKENS).toBeLessThanOrEqual(6_000);
    expect(ASK_REQUEST_TOKENS).toBeLessThan(FREE_PLAN_TOKENS_PER_MINUTE);
  });

  it('the estimate counts a token for three ASCII characters, rounded up, and one for any other character', () => {
    expect(highTokenEstimate('')).toBe(0);
    expect(highTokenEstimate('abc')).toBe(1);
    expect(highTokenEstimate('abcd')).toBe(2);
    expect(highTokenEstimate('a — b')).toBe(3); // four ASCII characters and an em dash
    expect(highTokenEstimate('नाप')).toBe(3);
  });

  it.each([
    ['English', ascii],
    ['Hindi', nonAscii],
  ])('the longest question, the longest history and the biggest page, in %s, stay inside the limit', (_lang, text) => {
    const message = text(MAX_MESSAGE);
    const turns = history((i) => `${i}${text(MAX_MESSAGE - 1)}`);
    const p = renderAskPrompt(message, turns, worstGuide());
    expect(p.estimatedTokens).toBe(highTokenEstimate(p.system) + highTokenEstimate(p.user));
    expect(p.estimatedTokens).toBeLessThanOrEqual(askInputTokens());

    // ...and it is not small by being empty: the question whole, the newest turn, the page, every page's path.
    expect(p.user).toContain(`Their question now: ${message.trim()}`);
    expect(p.user).toContain((turns.at(-1)?.text ?? 'missing').slice(0, 40));
    expect(p.sent.historyTurns.sent).toBeGreaterThan(0);
    expect(p.system).toContain('THE PAGE THEY ARE ON: Measurements library (/dept-1)');
    for (const page of worstGuide().pages) expect(p.system).toContain(`- ${page.name} — ${page.href}`);
  });

  it('the English worst case still carries the nearest pages, and a short question all of its share of what is new', () => {
    const worst = renderAskPrompt(ascii(MAX_MESSAGE), history((i) => `${i}${ascii(MAX_MESSAGE - 1)}`), worstGuide());
    expect(worst.sent.purposes.sent).toBe(ASK_PURPOSE_PAGES);
    const short = renderAskPrompt('Where are the fittings?', [], worstGuide());
    expect(short.sent.whatsNewLines.sent).toBeGreaterThan(0);
    expect(short.estimatedTokens).toBeLessThanOrEqual(askInputTokens());
  });

  it('a page guide past its share is cut, and says so with an ellipsis', () => {
    const p = renderAskPrompt('How do I use this page?', [], worstGuide());
    const page = between(p.system, 'THE PAGE THEY ARE ON:', "\n\nTHE APP'S PAGES:");
    expect(page.endsWith('…')).toBe(true);
    expect(highTokenEstimate(`THE PAGE THEY ARE ON:${page}`)).toBeLessThanOrEqual(ASK_PAGE_TOKENS);
  });
});

const GUIDE: AskGuide = {
  page: { name: 'Image workspace', href: '/image-workspace', purpose: 'Briefs for an image.', about: 'A reference, markers and words.', steps: ['Pick a picture.'] },
  pages: [
    { name: 'Image workspace', href: '/image-workspace', purpose: 'Briefs for an image.' },
    { name: 'Budget', href: '/budget', purpose: 'What the department plans to spend, line by line.' },
    { name: 'Inventory', href: '/inventory', purpose: 'Every garment the department holds, by rail and box.' },
    { name: 'Video transcription', href: '/transcription', purpose: 'Transcripts of videos, line by line.' },
  ],
  whatsNew: [
    '# What is new', '', 'Newest first.', '',
    '## December 2026', '', '- Scene Studio tags props, vehicles and music in a scene.', '- Characters are photo cards.', '',
    '## November 2026', '', ...Array.from({ length: 40 }, (_, i) => `- ${pad(`Older change ${i + 1} to fittings`, 400)}`),
    `- ${pad('Zardozi embroidery is a garment detail you can now tag', 400)}`, '',
  ].join('\n'),
};

describe('what is sent, when not everything can be', () => {
  it('only the pages that share a word with the question say what they are for; every page keeps its name and path', () => {
    const p = renderAskPrompt('Where do I find the garments we hold?', [], GUIDE);
    expect(p.system).toContain('- Inventory — /inventory — Every garment the department holds, by rail and box.');
    expect(p.system).toContain('- Budget — /budget\n');
    expect(p.system).not.toContain('What the department plans to spend');
    expect(p.system).toContain('Only the pages nearest the question also say what they are for.');
    expect(p.sent.purposes).toEqual({ sent: 1, of: 3 });
  });

  it('the earlier turns cannot crowd out a page the question itself names', () => {
    // Ten pages share five words with the helper's last answer and none with the question; Inventory shares one
    // with the question. Scored together, the ten outranked it and took every slot (the browser journey found it).
    const rails = Array.from({ length: 10 }, (_, i) => ({ name: `Rail ${i + 1}`, href: `/rail-${i + 1}`, purpose: 'Fittings, rails, boxes, labels and sizes.' }));
    const guide: AskGuide = { ...GUIDE, page: null, pages: [...rails, ...GUIDE.pages] };
    const turns: AskTurn[] = [{ from: 'person', text: 'How do I use this page?' }, { from: 'helper', text: 'Fittings, rails, boxes, labels and sizes are kept here.' }];
    const p = renderAskPrompt('Where do I find the garments?', turns, guide);
    expect(p.system).toContain('- Inventory — /inventory — Every garment the department holds, by rail and box.');
    expect(p.sent.purposes.sent).toBe(ASK_PURPOSE_PAGES);
  });

  it('two pages at one path: only the one with a purpose says it, and no line ends in a bare dash', () => {
    const guide: AskGuide = { ...GUIDE, page: null, pages: [
      { name: 'Scene Studio', href: '/scene', purpose: 'Upload a script and check every scene.' },
      { name: 'Scene tab', href: '/scene', purpose: '' },
    ] };
    const p = renderAskPrompt('How do I check a scene?', [], guide);
    expect(p.system).toContain('- Scene Studio — /scene — Upload a script and check every scene.\n- Scene tab — /scene\n');
    expect(p.system.split('\n').filter((l) => l.trimEnd().endsWith('—'))).toEqual([]);
  });

  it('is the same prompt every time for the same question', () => {
    const a = renderAskPrompt('Where do I find the garments we hold?', [{ from: 'person', text: 'And the budget?' }], GUIDE);
    const b = renderAskPrompt('Where do I find the garments we hold?', [{ from: 'person', text: 'And the budget?' }], GUIDE);
    expect(a).toEqual(b);
  });

  it('"What is new?" ranks nothing, so it is answered from the newest lines, newest first', () => {
    expect(askWords('What is new in the app?').size).toBe(0);
    const p = renderAskPrompt('What is new?', [], GUIDE);
    const news = between(p.system, 'WHAT IS NEW:', null).split('\n').filter((l) => l.startsWith('- '));
    expect(news[0]).toBe('- Scene Studio tags props, vehicles and music in a scene.');
    expect(news.length).toBe(p.sent.whatsNewLines.sent);
    expect(p.sent.whatsNewLines.sent).toBeGreaterThan(1);
    expect(p.sent.whatsNewLines.sent).toBeLessThan(p.sent.whatsNewLines.of);
    expect(p.system).toContain(`${p.sent.whatsNewLines.sent} of ${p.sent.whatsNewLines.of}. The rest are not given here.`);
  });

  it('an older line of what is new that the question names is sent, under its month', () => {
    const p = renderAskPrompt('Can I tag zardozi embroidery?', [], GUIDE);
    const news = between(p.system, 'WHAT IS NEW:', null);
    expect(news).toContain('- Zardozi embroidery is a garment detail you can now tag');
    expect(news).toContain('## November 2026');
    expect(news).not.toContain('Older change 40 ');
  });

  it('a long conversation keeps its newest turns whole and says the older ones are left out', () => {
    const turns = history((i) => `Turn ${i}: ${ascii(MAX_MESSAGE - 10)}`);
    const p = renderAskPrompt('And the size sheet?', turns, GUIDE);
    expect(p.user.startsWith('Earlier in this conversation (older turns are left out):\n')).toBe(true);
    expect(p.user).toContain(`Costume AI: ${(turns.at(-1)?.text ?? 'missing').replace(/\s+/g, ' ').trim()}`);
    expect(p.user).not.toContain('Turn 0:');
    expect(p.sent.historyTurns.sent).toBeGreaterThan(0);
    expect(p.sent.historyTurns.sent).toBeLessThan(MAX_HISTORY);
  });

  it('a short conversation is sent whole', () => {
    const p = renderAskPrompt('And the budget?', [{ from: 'person', text: 'Where are garments?' }, { from: 'helper', text: 'In Inventory.' }], GUIDE);
    expect(p.user).toBe('Earlier in this conversation:\nPerson: Where are garments?\nCostume AI: In Inventory.\n\nTheir question now: And the budget?');
  });
});

describe('the fake reads the trimmed prompt as the model does', () => {
  const env = { ...process.env };
  beforeEach(() => { delete process.env['LLM_PROVIDER']; delete process.env['NODE_ENV']; });
  afterEach(() => { process.env = { ...env }; });

  it('a page sent by name and path alone can still be offered', async () => {
    const guide: AskGuide = { page: null, pages: [{ name: 'Inventory', href: '/inventory', purpose: '' }], whatsNew: '' };
    expect(renderAskPrompt('Where is the inventory?', [], guide).system).toContain('- Inventory — /inventory\n');
    const outcome = await runAskReply('Where is the inventory?', [], guide);
    expect(outcome.kind === 'answered' && outcome.value.goTo).toBe('/inventory');
  });
});
