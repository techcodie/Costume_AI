/**
 * WHAT TALK SAYS FOR A REPLY (assistant/voice.ts), THE SHAPE OF A NOTE'S PICTURES (routes/assistant-media.ts
 * picturesIn) AND WHAT GOES WITH A REPLY (replyMedia, with the pictures read by a stand-in), held without a database.
 *
 * Pinned, each by what a listener would hear:
 *   - an answer is read as its passages, in order, each ending a sentence, with no [n] and no address spelled out;
 *   - any other reply is read as its fixed line;
 *   - nothing is reworded: every word of a passage that is not markup is in what is said;
 *   - a long answer stops at a whole sentence within 4,096 characters and says the rest is on the screen;
 *   - an answer whose pictures cannot be read still goes, with its words, and says its pictures are missing.
 *
 * Every library text here is invented for the test.
 */
import { describe, expect, it } from 'vitest';

import type { AssistantReply } from '../src/assistant/contract.js';
import { capped, speakable, spokenOf, SPOKEN_MAX, SPOKEN_REST } from '../src/assistant/voice.js';
import { picturesIn, replyMedia } from '../src/routes/assistant-media.js';

const answer = (...passages: string[]): AssistantReply => ({
  kind: 'answer', text: '', passages: passages.map((text, i) => ({ text, source: i + 1 })),
  sources: passages.map((_, i) => ({ n: i + 1, title: `Note ${i + 1}`, itemId: null })), visit: [], file: null,
});
const line = (kind: AssistantReply['kind'], text: string): AssistantReply => ({ kind, text, passages: [], sources: [], visit: [], file: null });

describe('what Talk says for an answer', () => {
  it('reads the passages in order, each ending a sentence, and nothing else', () => {
    const said = spokenOf(answer('Twill is a weave with diagonal ribs', 'Press it on the wrong side.')).text;
    expect(said).toBe('Twill is a weave with diagonal ribs. Press it on the wrong side.');
  });

  it('never reads a citation marker, ours or one the source printed', () => {
    expect(spokenOf(answer('Khadi breathes in heat [12] and softens with washing [3].')).text)
      .toBe('Khadi breathes in heat and softens with washing.');
    expect(speakable('Size M fits a 96 cm bust [1]')).toBe('Size M fits a 96 cm bust');
  });

  it('says "a link" for a web address and keeps the sentence’s own full stop', () => {
    expect(speakable('The care guide is at https://example.org/care/silk-saree?x=1. Read it first.'))
      .toBe('The care guide is at a link. Read it first.');
    expect(speakable('See www.example.org, then call us')).toBe('See a link, then call us');
  });

  it('drops markup and bullets but keeps apostrophes, hyphens and numbers', () => {
    expect(speakable('**Don’t** tumble-dry _silk_ above 30 °C')).toBe('Don’t tumble-dry silk above 30 °C');
    expect(speakable('- Measure the bust\n2. Then the waist')).toBe('Measure the bust Then the waist');
  });

  it('reads a menu path as a pause rather than a symbol', () => {
    expect(speakable('Open Design Studio › Size chart')).toBe('Open Design Studio, Size chart');
    expect(speakable('Open Design Studio -> Size chart')).toBe('Open Design Studio, Size chart');
  });

  it('says a sign that carries meaning in a measurement, and drops only markup', () => {
    expect(speakable('Ease at bust: < 2 cm; hem allowance ~5 cm')).toBe('Ease at bust: less than 2 cm; hem allowance about 5 cm');
    expect(speakable('Chest >= 38 in, waist <=32 in, sleeve >60 cm')).toBe('Chest at least 38 in, waist at most 32 in, sleeve more than 60 cm');
    expect(speakable('<b>Bold</b> lining<br/> and ~~old~~ new')).toBe('Bold lining and new');
    // A quoted line's "> " is markup; before a number, ">" is "more than", at a line's start or after a bullet too: a
    // sign is never dropped, even where the line might have been a quote.
    expect(speakable('> Press on the wrong side.')).toBe('Press on the wrong side.');
    expect(speakable('> 2 layers of muslin under the silk.')).toBe('more than 2 layers of muslin under the silk.');
    expect(speakable('> 2.5 mtrs of georgette')).toBe('more than 2.5 mtrs of georgette');
    expect(speakable('- > 40 waist')).toBe('more than 40 waist');
    expect(speakable('> 42. Use XXL')).toBe('more than 42. Use XXL');
    expect(speakable('> - Fold the hem')).toBe('Fold the hem');
    expect(speakable('> 42 in chest: size XXL')).toBe('more than 42 in chest: size XXL');
    expect(speakable('- > 2 cm ease at bust')).toBe('more than 2 cm ease at bust');
    expect(speakable('>  2 inches, two spaces')).toBe('more than 2 inches, two spaces');
    expect(speakable('>5 cm at the hem')).toBe('more than 5 cm at the hem');
    // A word in angle brackets is a word; a tag is a tag only with its closing tag, an attribute, or as a line break.
    expect(speakable('Sizes <S>, <M> and <P> only')).toBe('Sizes S, M and P only');
    expect(speakable('Sizes <s>, <m> and <l>; or <Small>, <Medium> and <Large>')).toBe('Sizes s, m and l; or Small, Medium and Large');
    expect(speakable('Available in <S M L> and <a few> more; use <strong interfacing> here')).toBe('Available in S M L and a few more; use strong interfacing here');
    expect(speakable('<p class="note">Lined</p> <a href="x">here</a>')).toBe('Lined here');
    expect(speakable('<span data-v-7ba5bd90="">Lined</span><BR>Unlined <DIV hidden>too</DIV>')).toBe('Lined Unlined too');
    expect(speakable('<a href=http://example.org/x>here</a> and <a href="https://example.org">there</a>')).toBe('here and there');
    expect(speakable('<p><b>Bold</b> inside</p></li>')).toBe('Bold inside');
    expect(speakable('<ul><li>Lined<li>Unlined</ul>')).toBe('Lined Unlined');
    // A word in brackets never pairs with a real tag further on, and a strike takes only what it strikes.
    expect(speakable('Sizes <s>, <m> and <l>. Old: <s>32</s> 34')).toBe('Sizes s, m and l. Old: 34');
    expect(speakable('Available in <a few> colours; see <a href="x">here</a>')).toBe('Available in a few colours; see here');
    // Over lines too: a struck value is not said, and a tag's name is never read out.
    expect(speakable('Hem <del>\n5 cm\n</del> 4 cm')).toBe('Hem 4 cm');
    expect(speakable('<p>Line one\nline two</p> <strong>Note:\nlined</strong>')).toBe('Line one line two Note: lined');
    expect(speakable('<table>\n<tr><td>S</td><td>32</td></tr>\n</table>')).toBe('S 32');
    // A tag's name inside a longer word, or before something no attribute looks like, is words.
    expect(speakable('Use <pre-shrunk cotton> for the lining; fabric <code 4B>')).toBe('Use pre-shrunk cotton for the lining; fabric code 4B');
    // A range, a full stop, and a struck-out value: none of them a sign, and the struck value is not said, however
    // it was struck.
    expect(speakable('Let out the waist 30 -> 32 in, then 32 --> 34')).toBe('Let out the waist 30 to 32 in, then 32 to 34');
    expect(speakable('see below ~. and > ...then press')).toBe('see below. and...then press');
    expect(speakable('hem ~~5 cm~~ 3 cm, ~.5 cm ease')).toBe('hem 3 cm, about .5 cm ease');
    expect(speakable('hem <del>5 cm</del> 3 cm, <s>old</s> <STRIKE>gone</STRIKE> new')).toBe('hem 3 cm, new');
    // Two unrelated "~~" are not a strike: the words between them are said.
    expect(speakable('ease ~~2 cm and hem ~~5 cm')).toBe('ease 2 cm and hem 5 cm');
  });

  it('adds no full stop after a sentence that already ends, in English or Hindi', () => {
    expect(spokenOf(answer('Is it lined?', 'यह रेशम है।')).text).toBe('Is it lined? यह रेशम है।');
  });

  it('every word of the passages is in what is said: nothing is reworded', () => {
    const passages = ['A kurta is a long tunic, worn loose.', 'An angarkha ties at the side; it was court dress.'];
    const said = spokenOf(answer(...passages)).text;
    for (const word of passages.join(' ').split(/\s+/)) expect(said, word).toContain(word.replace(/[.;,]$/, ''));
  });

  it('an answer with no words says nothing', () => {
    expect(spokenOf(answer('[1]', '   ')).text).toBe('');
  });
});

describe('what Talk says for any other reply', () => {
  it('reads the admin’s fixed line, as the screen shows it', () => {
    expect(spokenOf(line('notfound', 'I could not find this in our material. Try other words, or ask our team.')).text)
      .toBe('I could not find this in our material. Try other words, or ask our team.');
    expect(spokenOf(line('greet', 'Hi! I am Costume assistant')).text).toBe('Hi! I am Costume assistant.');
  });
});

describe('a long answer', () => {
  const sentence = 'Silk georgette drapes well and needs a French seam to stop it fraying at the edge. ';

  it('stops at a whole sentence within 4,096 characters and says the rest is on the screen', () => {
    const long = sentence.repeat(80).trim();
    expect(long.length).toBeGreaterThan(SPOKEN_MAX);
    const said = spokenOf(answer(long)).text;
    expect(said.length).toBeLessThanOrEqual(SPOKEN_MAX);
    expect(said.endsWith(`edge. ${SPOKEN_REST}`)).toBe(true);
    // Whole sentences only: what comes before the closing line is the same sentence, repeated whole.
    const body = said.slice(0, -SPOKEN_REST.length).trim();
    expect(body.split('. ').every((s) => s.replace(/\.$/, '') === sentence.trim().replace(/\.$/, ''))).toBe(true);
  });

  it('with no sentence end in reach, stops after a whole word', () => {
    const words = Array.from({ length: 900 }, (_, i) => `weave${i}`).join(' ');
    const said = capped(words);
    expect(said.length).toBeLessThanOrEqual(SPOKEN_MAX);
    expect(said.endsWith(` ${SPOKEN_REST}`)).toBe(true);
    const last = said.slice(0, -SPOKEN_REST.length).trim().split(' ').pop() ?? '';
    expect(last).toMatch(/^weave\d+$/);
    expect(words.split(' ')).toContain(last);
  });

  it('one unbroken run with no space in reach is cut at the limit, never between the halves of a character', () => {
    const room = SPOKEN_MAX - SPOKEN_REST.length - 1;
    // The limit falls on the first half of an emoji: the cut steps back a unit rather than leave half of it.
    const said = capped(`${'x'.repeat(room - 1)}${'\u{1F457}'.repeat(50)}`);
    const head = said.slice(0, -SPOKEN_REST.length).trimEnd();
    expect(head).toBe('x'.repeat(room - 1));
    expect(said.length).toBeLessThanOrEqual(SPOKEN_MAX);
    // Off by one the other way, the limit falls between two whole emoji, and the cut is there.
    expect(capped(`${'x'.repeat(room - 2)}${'\u{1F457}'.repeat(50)}`).slice(0, -SPOKEN_REST.length).trimEnd()).toBe(`${'x'.repeat(room - 2)}\u{1F457}`);
  });

  it('a text at the limit is left whole', () => {
    const exact = 'a'.repeat(SPOKEN_MAX);
    expect(capped(exact)).toBe(exact);
  });
});

describe('a note’s pictures as the PUT sends them', () => {
  const sha = (c: string): string => c.repeat(64);

  it('takes up to four, each a sha256 with a caption or none', () => {
    expect(picturesIn({ pictures: [{ sha256: sha('a'), caption: 'Front of the kurta' }, { sha256: sha('b') }] }))
      .toEqual([{ sha256: sha('a'), caption: 'Front of the kurta' }, { sha256: sha('b'), caption: null }]);
    expect(picturesIn({ pictures: [] })).toEqual([]);
  });

  it('refuses five, a missing list, a sha that is not one, and a caption that is not words', () => {
    expect(picturesIn({ pictures: ['a', 'b', 'c', 'd', 'e'].map((c) => ({ sha256: sha(c), caption: null })) })).toBeNull();
    expect(picturesIn({})).toBeNull();
    expect(picturesIn(null)).toBeNull();
    expect(picturesIn({ pictures: [{ sha256: 'cms/abc', caption: null }] })).toBeNull();
    expect(picturesIn({ pictures: [{ sha256: sha('A'), caption: null }] })).toBeNull();
    expect(picturesIn({ pictures: [{ sha256: sha('a'), caption: 7 }] })).toBeNull();
  });
});

describe('what goes with a reply', () => {
  const NOTE = '11111111-1111-4111-8111-111111111111';
  const quoting = (itemIds: readonly (string | null)[]): AssistantReply => ({
    ...answer(...itemIds.map((_, i) => `Passage ${i + 1}.`)),
    sources: itemIds.map((itemId, i) => ({ n: i + 1, title: `Note ${i + 1}`, itemId })),
  });
  const pic = { itemId: NOTE, sha256: 'a'.repeat(64), position: 0, caption: null };
  const nothingMissing = (err: unknown): void => { throw new Error(`nothing should be missing: ${String(err)}`); };

  it('reads the pictures once, for exactly the notes the sources name, each note once', async () => {
    const asked: (readonly string[])[] = [];
    const m = await replyMedia(quoting([NOTE, null, NOTE]), { talk: false, read: async (ids) => { asked.push(ids); return [pic]; }, missing: nothingMissing });
    expect(asked).toEqual([[NOTE]]);
    expect(m).toEqual({ pictures: [pic] });
  });

  it('does not read at all when the reply quotes no note, and sends no empty list', async () => {
    let reads = 0;
    const counted = async (): Promise<never[]> => { reads += 1; return []; };
    expect(await replyMedia(quoting([null]), { talk: false, read: counted, missing: nothingMissing })).toEqual({});
    expect(reads).toBe(0);
    expect(await replyMedia(quoting([NOTE]), { talk: false, read: counted, missing: nothingMissing })).toEqual({});
    expect(reads).toBe(1);
  });

  it('when the pictures cannot be read, the answer still goes, with its words to say, and says its pictures are missing', async () => {
    const why: unknown[] = [];
    const reply = quoting([NOTE]);
    const m = await replyMedia(reply, { talk: true, read: async () => { throw new Error('statement timeout'); }, missing: (err) => { why.push(err); } });
    expect(m).toEqual({ spoken: spokenOf(reply), picturesMissing: true });
    expect(why).toHaveLength(1);
  });
});
