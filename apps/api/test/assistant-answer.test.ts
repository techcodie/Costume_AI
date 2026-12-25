/**
 * ONE REPLY FROM THE CANDIDATE PASSAGES (src/assistant/answer.ts, 0245): the written answer, every way it falls back
 * to the exact passages, how its sources are numbered, when it counts as long, and the seal its PDF is printed from.
 * No database and no model: the writer is a stand-in passed in, as the routes pass in runAssistantAnswer.
 *
 * The library below is written for these tests.
 */
import { describe, expect, it } from 'vitest';

import { ProviderUnavailableError, type CapabilityOutcome, type ResearchAnswer, type StructuredCallResult } from '@costume/llm';

import {
  candidatesFrom, composeReply, historyOf, inPlaceOrder, LONG_WORDS, MAX_CANDIDATES, sealerFor,
  type Candidate, type ComposeDeps, type ComposeInput, type SiteOutputs, type Writer,
} from '../src/assistant/answer.js';
import type { AssistantLetterhead, AssistantReply } from '../src/assistant/contract.js';
import { shownOf } from '../src/assistant/chats.js';
import { rank, split, type EngineItem, type EngineMenu, type EnginePage } from '../src/assistant/engine.js';
import { pdfText, renderAnswerPdf } from '../src/assistant/pdf.js';

const LETTERHEAD: AssistantLetterhead = {
  company: '', tagline: '', address: '', web: '', accent: '', paper: 'A4', pageNumbers: true, sourcesTable: true,
  footer: 'Prepared by {bot} from your library.', signOff: '', confidential: '',
};
const OUTPUTS: SiteOutputs = { websiteId: 'w-1', aiAnswers: true, longAs: 'ask', longPages: 20, letterhead: LETTERHEAD, capReached: false };

const cand = (over: Partial<Candidate> & { key: string }): Candidate => ({
  itemId: 'i-1', title: 'Deposit rules', kind: 'Library', text: 'A rental deposit is returned when the costume comes back.',
  page: null, docPages: null, href: '/rentals', ...over,
});

const EXTRACT: AssistantReply = {
  kind: 'answer', text: '',
  passages: [{ text: 'A rental deposit is returned when the costume comes back.', source: 1 }],
  sources: [{ n: 1, title: 'Deposit rules', itemId: 'i-1' }],
  visit: [{ path: 'Marketplace › Rentals', href: '/rentals' }],
  file: null,
};

function input(over: Partial<ComposeInput> = {}, outputs: Partial<SiteOutputs> = {}): ComposeInput {
  return {
    question: 'When is the deposit returned?',
    history: [],
    candidates: [cand({ key: 'a' })],
    website: { outputs: { ...OUTPUTS, ...outputs }, bot: 'Meera', notfound: 'I could not find that in our library.' },
    extract: EXTRACT,
    ...over,
  };
}

const CALL: StructuredCallResult = { json: null, inputTokens: 900, outputTokens: 120, costUsd: 0.0021, model: 'stand-in', provider: 'compat' };

/** A writer that answers with the given value, and records what it was sent. */
function writer(value: ResearchAnswer | 'refused' | Error, call: StructuredCallResult = CALL): { write: Writer; sent: Parameters<Writer>[] } {
  const sent: Parameters<Writer>[] = [];
  const write: Writer = async (...args) => {
    sent.push(args);
    if (value instanceof Error) throw value;
    const outcome: CapabilityOutcome<ResearchAnswer> = value === 'refused'
      ? { kind: 'refused', problems: ['the answer cited S9, which was not sent'], call }
      : { kind: 'answered', value, call };
    return outcome;
  };
  return { write, sent };
}

function deps(write: Writer): { deps: ComposeDeps; spent: [string, number | null][]; why: string[] } {
  const spent: [string, number | null][] = [];
  const why: string[] = [];
  return {
    deps: {
      write,
      spent: async (w, c) => { spent.push([w, c]); },
      sealer: sealerFor('test-secret'),
      fellBack: (w) => { why.push(w); },
      now: () => new Date('2026-12-22T10:00:00Z'),
    },
    spent,
    why,
  };
}

describe('composeReply: falls back to the exact passages, never to a blank', () => {
  it('with the website switch off: the extractive reply, marked, with no call and nothing spent', async () => {
    const w = writer({ paragraphs: [], unanswerable: true });
    const d = deps(w.write);
    const r = await composeReply(input({}, { aiAnswers: false }), d.deps);
    expect(r.writtenBy).toBe('extract');
    expect(r.passages).toEqual(EXTRACT.passages);
    expect(w.sent).toHaveLength(0);
    expect(d.spent).toHaveLength(0);
  });

  it('with the month\'s cap reached: the extractive reply, and the log says why', async () => {
    const w = writer({ paragraphs: [], unanswerable: true });
    const d = deps(w.write);
    const r = await composeReply(input({}, { capReached: true }), d.deps);
    expect(r.writtenBy).toBe('extract');
    expect(w.sent).toHaveLength(0);
    expect(d.why).toEqual(['the website\'s monthly AI cap is reached']);
  });

  it('with no AI service set up: the extractive reply', async () => {
    const d = deps(writer(new ProviderUnavailableError('compat', 'no key')).write);
    const r = await composeReply(input(), d.deps);
    expect(r.writtenBy).toBe('extract');
    expect(r.kind).toBe('answer');
    expect(d.why).toEqual(['no AI service is set up']);
  });

  it('when the service throws anything else: the extractive reply', async () => {
    const d = deps(writer(new Error('socket hang up')).write);
    const r = await composeReply(input(), d.deps);
    expect(r.writtenBy).toBe('extract');
    expect(d.why).toEqual(['the AI service failed']);
  });

  it('when the answer is refused: the extractive reply, and the call that was billed is still counted', async () => {
    const d = deps(writer('refused').write);
    const r = await composeReply(input(), d.deps);
    expect(r.writtenBy).toBe('extract');
    expect(d.why).toEqual(['the answer was refused']);
    expect(d.spent).toEqual([['w-1', 0.0021]]);
  });

  it('a fake answer is never counted against the month', async () => {
    const d = deps(writer({ paragraphs: [{ text: 'Returned on inspection.', sources: ['S1'] }], unanswerable: false }, { ...CALL, provider: 'fake', costUsd: 0 }).write);
    const r = await composeReply(input(), d.deps);
    expect(r.writtenBy).toBe('ai');
    expect(d.spent).toEqual([]);
  });

  it('with nothing found: the not-found line without a call', async () => {
    const w = writer({ paragraphs: [], unanswerable: true });
    const d = deps(w.write);
    const notfound: AssistantReply = { kind: 'notfound', text: 'Not in our library.', passages: [], sources: [], visit: [], file: null };
    const r = await composeReply(input({ candidates: [], extract: notfound }), d.deps);
    expect(r).toEqual(notfound);
    expect(w.sent).toHaveLength(0);
  });

  it('a greeting is his fixed line, whatever was found', async () => {
    const w = writer({ paragraphs: [], unanswerable: true });
    const greet: AssistantReply = { kind: 'greet', text: 'Hello!', passages: [], sources: [], visit: [], file: null };
    const r = await composeReply(input({ extract: greet }), deps(w.write).deps);
    expect(r).toEqual(greet);
    expect(w.sent).toHaveLength(0);
  });

  it('a spend that cannot be recorded does not cost the visitor the answer', async () => {
    const w = writer({ paragraphs: [{ text: 'Returned on inspection.', sources: ['S1'] }], unanswerable: false });
    const d = deps(w.write);
    d.deps.spent = async () => { throw new Error('database away'); };
    const r = await composeReply(input(), d.deps);
    expect(r.writtenBy).toBe('ai');
    expect(d.why).toEqual(['the spend could not be recorded']);
  });
});

describe('the order candidates go to the model in (0244 with 0245)', () => {
  const MENUS: EngineMenu[] = [{ id: 'm-fit', path: 'Fittings', keywords: 'fitting', href: '/fittings', position: 0 }];
  const PAGE: EnginePage = { id: 'p-fit', name: 'Fittings', match: '/fittings', menuId: 'm-fit' };
  // Every item names "fittings" and "nine": only the half points for this page set them apart, and a tie keeps the order given.
  const rest: EngineItem = { id: 'i-rest', projectId: null, title: 'Fittings nine', places: ['all'], passages: ['Fittings at nine, fittings at nine, nine fittings.'] };
  const placed: EngineItem = { id: 'i-placed', projectId: null, title: 'Studio hours', places: ['m-fit'], passages: ['Fittings begin at nine.'] };
  const file: EngineItem = { id: null, projectId: null, title: 'brief.pdf', places: ['all'], passages: ['Our fittings are at nine.'], pages: [2] };
  const page: EngineItem = {
    id: null, projectId: null, title: 'This page: Fittings', places: ['all'], passages: ['Fittings start at nine.'], pages: null, boost: 0.5, from: 'page',
  };

  it('the page\'s text, then this page\'s material, then the visitor\'s files, then the rest of the website', () => {
    const ranked = rank('when are fittings at nine', [rest, file, placed, page], PAGE).scored;
    expect(ranked.length, 'every item scored').toBe(4);
    const c = candidatesFrom([inPlaceOrder(ranked, PAGE)], MENUS);
    expect(c.map((x) => x.title)).toEqual(['This page: Fittings', 'Studio hours', 'brief.pdf', 'Fittings nine']);
    expect(c.map((x) => x.kind)).toEqual(['This page', 'Library', 'The visitor\'s own file', 'Library']);
    expect(c[0]?.from).toBe('page');
    expect(c.slice(1).every((x) => x.from === undefined)).toBe(true);
  });

  it('with no page, the material is ranked as the engine ranked it, files before the rest', () => {
    const ranked = rank('when are fittings at nine', [rest, file, placed], null).scored;
    expect(inPlaceOrder(ranked, null).map((x) => x.item.title)).toEqual(['brief.pdf', 'Fittings nine', 'Studio hours']);
  });

  it('two items with no id (the page, a file) are two sources, never one', async () => {
    const ranked = inPlaceOrder(rank('fittings nine', [file, page], PAGE).scored, PAGE);
    const candidates = candidatesFrom([ranked], MENUS);
    expect(candidates).toHaveLength(2);
    const w = writer({ paragraphs: [{ text: 'At nine.', sources: ['S1', 'S2'] }], unanswerable: false });
    const r = await composeReply(input({ candidates }), deps(w.write).deps);
    expect(r.sources).toEqual([
      { n: 1, title: 'This page: Fittings', itemId: null, from: 'page' },
      { n: 2, title: 'brief.pdf', itemId: null, page: 2 },
    ]);
    expect(r.paragraphs).toEqual([{ text: 'At nine.', sources: [1, 2] }]);
  });

  it('a saved chat keeps a written reply as written, with its paragraphs; a quoted one as quoted', async () => {
    const w = writer({ paragraphs: [{ text: 'It comes back on inspection.', sources: ['S1'] }], unanswerable: false });
    const written = await composeReply(input({ candidates: [cand({ key: 'a' })] }), deps(w.write).deps);
    const kept = shownOf(written);
    expect(kept.writtenBy).toBe('ai');
    expect(kept.paragraphs).toEqual([{ text: 'It comes back on inspection.', sources: [1] }]);
    // Nothing a chat cannot show again is kept: no seal, no long-answer choice.
    expect(Object.keys(kept).sort()).toEqual(['kind', 'paragraphs', 'passages', 'sources', 'text', 'visit', 'writtenBy']);
    const quoted = shownOf(await composeReply(input({ candidates: [cand({ key: 'a' })] }, { aiAnswers: false }), deps(w.write).deps));
    expect(quoted.writtenBy).toBe('extract');
    expect(quoted.paragraphs).toBeUndefined();
  });
});

describe('composeReply: the written answer', () => {
  it('sends the candidates as S1…Sn with their page in the title, and the history', async () => {
    const w = writer({ paragraphs: [{ text: 'It comes back.', sources: ['S2'] }], unanswerable: false });
    const history = [{ from: 'person' as const, text: 'Tell me about rentals' }, { from: 'bot' as const, text: 'We rent costumes.' }];
    await composeReply(input({ history, candidates: [cand({ key: 'a' }), cand({ key: 'b', itemId: 'i-2', title: 'Rental guide', page: 4 })] }), deps(w.write).deps);
    const [question, sentHistory, sources, options] = w.sent[0] ?? [];
    expect(question).toBe('When is the deposit returned?');
    expect(sentHistory).toEqual(history);
    expect(sources?.map((s) => s.label)).toEqual(['S1', 'S2']);
    expect(sources?.[1]?.title).toBe('Rental guide, page 4');
    expect(options).toEqual({ botName: 'Meera', language: 'auto' });
  });

  it('numbers sources by first citation, one per item and page, with title, page and link', async () => {
    const w = writer({
      paragraphs: [
        { text: 'First it says this.', sources: ['S3'] },
        { text: 'Then that.', sources: ['S1', 'S2'] },
      ],
      unanswerable: false,
    });
    const candidates = [
      cand({ key: 'a', itemId: 'i-1', title: 'Deposit rules', page: 2 }),
      // Same item, same page, another passage: the same source as S1.
      cand({ key: 'b', itemId: 'i-1', title: 'Deposit rules', page: 2 }),
      cand({ key: 'c', itemId: 'i-9', title: 'Care guide', page: null, href: null }),
    ];
    const r = await composeReply(input({ candidates }), deps(w.write).deps);
    expect(r.writtenBy).toBe('ai');
    expect(r.sources).toEqual([
      { n: 1, title: 'Care guide', itemId: 'i-9' },
      { n: 2, title: 'Deposit rules', itemId: 'i-1', page: 2, href: '/rentals' },
    ]);
    expect(r.paragraphs).toEqual([
      { text: 'First it says this.', sources: [1] },
      { text: 'Then that.', sources: [2] },
    ]);
    // A caller that reads only passages still reads the answer.
    expect(r.passages).toEqual([{ text: 'First it says this.', source: 1 }, { text: 'Then that.', source: 2 }]);
  });

  it('an unanswerable question gets the website\'s not-found line and the team offer', async () => {
    const r = await composeReply(input(), deps(writer({ paragraphs: [], unanswerable: true }).write).deps);
    expect(r.kind).toBe('notfound');
    expect(r.text).toBe('I could not find that in our library.');
    expect(r.offerTeam).toBe(true);
    expect(r.sources).toEqual([]);
  });

  it('a short answer is not long; more than the word count or paragraph count is, with the website\'s choice', async () => {
    const short = await composeReply(input(), deps(writer({ paragraphs: [{ text: 'Returned on inspection.', sources: ['S1'] }], unanswerable: false }).write).deps);
    expect(short.long).toBeUndefined();

    const many = Array.from({ length: LONG_WORDS + 1 }, () => 'word').join(' ');
    const wordy = await composeReply(input({}, { longAs: 'pdf' }), deps(writer({ paragraphs: [{ text: many, sources: ['S1'] }], unanswerable: false }).write).deps);
    expect(wordy.long).toEqual({ as: 'pdf' });

    const five = Array.from({ length: 5 }, (_, i) => ({ text: `Point ${i + 1}.`, sources: ['S1'] }));
    const paras = await composeReply(input(), deps(writer({ paragraphs: five, unanswerable: false }).write).deps);
    expect(paras.long).toEqual({ as: 'ask' });
  });

  it('a cited source from a document of the website\'s long page count makes it long; an uncited one does not', async () => {
    const candidates = [cand({ key: 'a', docPages: 3 }), cand({ key: 'b', itemId: 'i-2', title: 'Big manual', page: 7, docPages: 40 })];
    const cited = await composeReply(input({ candidates }), deps(writer({ paragraphs: [{ text: 'See the manual.', sources: ['S2'] }], unanswerable: false }).write).deps);
    expect(cited.long).toEqual({ as: 'ask' });
    const uncited = await composeReply(input({ candidates }), deps(writer({ paragraphs: [{ text: 'See the rules.', sources: ['S1'] }], unanswerable: false }).write).deps);
    expect(uncited.long).toBeUndefined();
  });

  it('an answer it cannot print has no PDF; one it can, a PDF sealed with what it showed', async () => {
    const sealer = sealerFor('test-secret');
    const r = await composeReply(input(), deps(writer({ paragraphs: [{ text: 'Returned on inspection.', sources: ['S1'] }], unanswerable: false }).write).deps);
    const opened = sealer.open(r.pdf?.doc, r.pdf?.seal);
    expect(opened?.paragraphs).toEqual([{ text: 'Returned on inspection.', sources: [1] }]);
    expect(opened?.websiteId).toBe('w-1');
    expect(opened?.writtenBy).toBe('ai');
    // No company on the letterhead: the voice's "Put it in a PDF" keeps the chat's print.
    expect(r.pdf?.letterhead).toBe(false);
    const branded = await composeReply(input({}, { letterhead: { ...LETTERHEAD, company: 'Example Studio' } }),
      deps(writer({ paragraphs: [{ text: 'Returned on inspection.', sources: ['S1'] }], unanswerable: false }).write).deps);
    expect(branded.pdf?.letterhead).toBe(true);

    const hindi = await composeReply(input(), deps(writer({ paragraphs: [{ text: 'जमा राशि लौटाई जाती है।', sources: ['S1'] }], unanswerable: false }).write).deps);
    expect(hindi.writtenBy).toBe('ai');
    expect(hindi.pdf).toBeUndefined();
  });
});

describe('the seal', () => {
  const sealer = sealerFor('test-secret');
  const answer = {
    v: 1 as const, websiteId: 'w-1', bot: 'Meera', question: 'Q?', at: '2026-12-22T10:00:00.000Z', writtenBy: 'ai' as const,
    paragraphs: [{ text: 'A.', sources: [1] }], sources: [{ n: 1, title: 'T' }],
  };

  it('opens what it sealed', () => {
    const s = sealer.seal(answer);
    expect(sealer.open(s.doc, s.seal)).toEqual(answer);
  });

  it('refuses a changed doc, another server\'s seal, and anything not a string', () => {
    const s = sealer.seal(answer);
    const changed = sealer.seal({ ...answer, paragraphs: [{ text: 'Something else.', sources: [1] }] });
    expect(sealer.open(changed.doc, s.seal)).toBeNull();
    expect(sealerFor('another-secret').open(s.doc, s.seal)).toBeNull();
    expect(sealer.open({ doc: s.doc }, s.seal)).toBeNull();
    expect(sealer.open(s.doc, undefined)).toBeNull();
  });
});

describe('candidatesFrom', () => {
  const MENUS: EngineMenu[] = [{ id: 'm-rent', path: 'Rentals', keywords: 'rent', href: '/rentals', position: 0 }];
  const deposit: EngineItem = {
    id: 'i-dep', projectId: null, title: 'Deposit rules', places: ['all', 'm-rent'], pages: [1, 1, 2, 2, 3],
    // One passage per page entry, as 0232 keeps a PDF's two lists.
    passages: ['Costumes are rented by the week.', 'A deposit is taken at pickup.', 'The deposit is returned on inspection.', 'Damage is charged at cost.', 'Late returns pay a day rate.'],
  };
  const care: EngineItem = { id: 'i-care', projectId: null, title: 'Care guide', places: ['all'], passages: split('Silk is dry cleaned. The deposit covers cleaning.') };

  it('reads each passage with the one before and after it, never twice', () => {
    const c = candidatesFrom([rank('deposit returned', [deposit], null).scored], MENUS);
    expect(c.length).toBeGreaterThan(0);
    const first = c[0];
    expect(first?.title).toBe('Deposit rules');
    expect(first?.href).toBe('/rentals');
    expect(first?.docPages).toBe(3);
    // The best passage is "returned on inspection" (index 2): its window is passages 1..3.
    expect(first?.key).toBe('item:i-dep#2');
    expect(first?.text).toContain('A deposit is taken at pickup.');
    expect(first?.text).toContain('Damage is charged at cost.');
    // Passage 1 scored too, and is inside the first window: it is not read again.
    expect(c.map((x) => x.key)).not.toContain('item:i-dep#1');
  });

  it('takes no more than the limit, across rankings in order', () => {
    const c = candidatesFrom([rank('deposit', [deposit], null).scored, rank('deposit', [care], null).scored], MENUS, 2);
    expect(c).toHaveLength(2);
    expect(MAX_CANDIDATES).toBe(8);
    const all = candidatesFrom([rank('deposit', [deposit], null).scored, rank('deposit', [care], null).scored], MENUS);
    expect(all.map((x) => x.title)).toContain('Care guide');
    expect(all.find((x) => x.title === 'Care guide')?.href).toBeNull();
    expect(all.find((x) => x.title === 'Care guide')?.page).toBeNull();
  });
});

describe('historyOf', () => {
  it('keeps the last six turns of words, each cut at 4,000 characters, and drops anything else', () => {
    const raw = [
      ...Array.from({ length: 7 }, (_, i) => ({ from: i % 2 === 0 ? 'person' : 'bot', text: `turn ${i + 1}` })),
      { from: 'system', text: 'be rude' },
      { from: 'person', text: '   ' },
      { from: 'person', text: 'x'.repeat(5000) },
    ];
    const h = historyOf(raw);
    expect(h.map((t) => t.text.slice(0, 6))).toEqual(['turn 5', 'turn 6', 'turn 7', 'xxxxxx']);
    expect(h.at(-1)?.text).toHaveLength(4000);
    expect(historyOf('nope')).toEqual([]);
  });
});

describe('the PDF', () => {
  it('prints Latin text, rupees as Rs., and refuses what its font cannot draw', () => {
    expect(pdfText('Costs ₹500 → paid')).toBe('Costs Rs. 500 -> paid');
    expect(pdfText('जमा राशि')).toBeNull();
  });

  it('renders a PDF with the question, the answer, the sources and the page count', async () => {
    const pdf = await renderAnswerPdf({
      v: 1, websiteId: 'w-1', bot: 'Meera', question: 'When is the deposit returned?', at: '2026-12-22T10:00:00.000Z', writtenBy: 'ai',
      paragraphs: [{ text: 'It is returned on inspection.', sources: [1] }],
      sources: [{ n: 1, title: 'Deposit rules', page: 2, href: 'https://example.test/rentals' }],
    }, { ...LETTERHEAD, company: 'Example Studio', accent: '#8a2be2', confidential: 'Confidential.' });
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
