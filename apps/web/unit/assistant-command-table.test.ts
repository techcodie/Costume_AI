/**
 * THE COMMAND TABLE — every line is a transcript as a speech service might write it, and the one thing it must do
 * (lib/assistant-commands.ts, lib/assistant-phrases.ts). English, Hinglish in Latin letters, Hindi in Devanagari, and
 * mixed; with "please", "zara" and her name around them; and with the small mis-hearings a recogniser makes ("fir",
 * "summery", "p d f", a word said twice). Then the sentences that must NOT be a command: questions that merely hold a
 * command's word ("stop", "PDF", "summary") inside them.
 *
 * Places are the frame's real menus (lib/studio.ts) and the names she knows them by (lib/human-assistant.ts).
 */
import { describe, expect, it } from 'vitest';

import { answerOf, commandOf, type VoiceCommand } from '../lib/assistant-commands';
import { placesFrom } from '../lib/human-assistant';

const PLACES = placesFrom([]);

/** What a command did, as one word: its kind, an open's address, a not-found's words. */
function outcome(c: VoiceCommand): string {
  if (c.kind === 'open') return `open ${c.place.href}`;
  if (c.kind === 'noPlace') return `noPlace ${c.said}`;
  if (c.kind === 'choose') return `choose ${c.places.map((p) => p.href).sort().join(' ')}`;
  return c.kind;
}

const COMMANDS: readonly [string, string][] = [
  // English
  ['stop', 'stop'],
  ['Stop!', 'stop'],
  ['please stop talking', 'stop'],
  ['Meera, stop.', 'stop'],
  ['stop stop', 'stop'],
  ['say that again', 'repeat'],
  ['Can you say that again please?', 'repeat'],
  ['say that agan', 'repeat'],
  ['repeat', 'repeat'],
  ['slower', 'slower'],
  ['could you speak a bit slower, Meera', 'slower'],
  ['slow down please', 'slower'],
  ['faster', 'faster'],
  ['speak a little faster', 'faster'],
  ['speed it up', 'faster'],
  ['put it in a PDF', 'report'],
  ['put it in a p.d.f.', 'report'],
  ['Put that in a P D F please', 'report'],
  ['make me a pdf', 'report'],
  ['read the summary', 'summary'],
  ['read the summery', 'summary'],
  ['give me the short version', 'summary'],
  ['what did I ask?', 'history'],
  ['what did I ask so far, Meera?', 'history'],
  ['switch to chat', 'chat'],
  ['back to chat please', 'chat'],
  ['talk to your team', 'team'],
  ['connect me with someone', 'team'],
  ['book a demo', 'demo'],
  ['can you book a demo for me', 'demo'],
  ['what can I do here', 'help'],
  ['take me to video analysis', 'open /video-analysis'],
  ['go to budget', 'open /budget'],
  ['take me to the moon', 'noPlace the moon'],
  ['open brands', 'choose /designer/brands /shop?tab=brands'],
  // Hinglish, in Latin letters
  ['ruko', 'stop'],
  ['bas', 'stop'],
  ['stop karo', 'stop'],
  ['zara ruko', 'stop'],
  ['phir se bolo', 'repeat'],
  ['fir se bolo', 'repeat'],
  ['dobara', 'repeat'],
  ['dubara bolo', 'repeat'],
  ['dheere bolo', 'slower'],
  ['dhire bolo please', 'slower'],
  ['thoda slow bolo', 'slower'],
  ['tez bolo', 'faster'],
  ['jaldi bolo', 'faster'],
  ['pdf bana do', 'report'],
  ['PDF mein do', 'report'],
  ['pdf me de do', 'report'],
  ['summary sunao', 'summary'],
  ['maine kya pucha', 'history'],
  ['team se baat karao', 'team'],
  ['team se baat karwao', 'team'],
  ['demo book karo', 'demo'],
  ['chat pe wapas', 'chat'],
  ['video analysis kholo', 'open /video-analysis'],
  ['budget pe le chalo', 'open /budget'],
  // Hindi, in Devanagari
  ['रुको', 'stop'],
  ['बस करो', 'stop'],
  ['फिर से बोलो', 'repeat'],
  ['दोबारा बोलो', 'repeat'],
  ['धीरे बोलो', 'slower'],
  ['तेज़ बोलो', 'faster'],
  ['पीडीएफ बना दो', 'report'],
  ['सारांश सुनाओ', 'summary'],
  ['मैंने क्या पूछा', 'history'],
  ['टीम से बात कराओ', 'team'],
  ['डेमो बुक करो', 'demo'],
  ['मीरा, रुको', 'stop'],
  // Mixed, with filler words and her name
  ['Meera please PDF bana do', 'report'],
  ['okay meera stop', 'stop'],
  ['please zara dheere bolo', 'slower'],
  ['Meera ji, phir se bolo', 'repeat'],
  ['umm what did I ask', 'history'],
  ['hey Meera, talk to the team', 'team'],
];

const QUESTIONS: readonly string[] = [
  'what is the PDF size limit',
  'how do I stop a hem from fraying',
  'can I repeat a pattern on silk',
  'is the summary of the script ready',
  'what does slow fashion mean',
  'who is on the team for wardrobe',
  'can I get a PDF of the size chart for my actor',
  'stop stitching the hem before the fitting',
  'how fast does khadi dry',
  'tell me about demo costumes for the trailer',
  'what did the director ask for in scene four',
  'kya PDF mein photo aa sakti hai',
  'रुकिए, कुर्ता कितना लंबा होना चाहिए',
  'open a silk saree shop near me',
  'show me silk sarees',
  'go to the market and buy khadi',
];

describe('a command, from every way of saying it', () => {
  it(`holds at least 60 transcripts (${COMMANDS.length})`, () => {
    expect(COMMANDS.length).toBeGreaterThanOrEqual(60);
  });
  it.each(COMMANDS)('%s → %s', (said, want) => {
    expect(outcome(commandOf(said, PLACES, { name: 'Meera' }))).toBe(want);
  });
});

describe('no command: a question that merely holds a command word', () => {
  it(`holds at least 10 (${QUESTIONS.length})`, () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(10);
  });
  it.each(QUESTIONS)('%s', (said) => {
    expect(commandOf(said, PLACES, { name: 'Meera' })).toEqual({ kind: 'ask', question: said });
  });
});

describe('her questions back: "Did you mean A or B?" and "Shall I …? Say yes or no"', () => {
  it('after "Did you mean", the name alone, or the menu it sits under, opens that one; anything else is taken as said', () => {
    const c = commandOf('open brands', PLACES);
    expect(c.kind).toBe('choose');
    if (c.kind !== 'choose') return;
    const shop = c.places.find((p) => p.href === '/shop?tab=brands');
    expect(shop?.where, 'the Shop\'s Brands names its menu').toBeTruthy();
    const said = shop?.where ?? '';
    expect(outcome(commandOf(said, PLACES, { choosing: c.places }))).toBe('open /shop?tab=brands');
    expect(outcome(commandOf(`${said} wala`, PLACES, { choosing: c.places }))).toBe('open /shop?tab=brands');
    expect(outcome(commandOf('stop', PLACES, { choosing: c.places }))).toBe('stop');
    expect(outcome(commandOf('what is twill', PLACES, { choosing: c.places }))).toBe('ask');
  });

  it.each<[string, 'yes' | 'no' | null]>([
    ['yes', 'yes'], ['Yes please', 'yes'], ['okay', 'yes'], ['haan', 'yes'], ['haan ji', 'yes'], ['हाँ', 'yes'], ['ठीक है', 'yes'],
    ['no', 'no'], ['no thanks', 'no'], ['nahi', 'no'], ['nahin', 'no'], ['नहीं', 'no'], ['not now', 'no'], ['cancel', 'no'],
    ['what is twill', null], ['take me to budget', null], ['', null],
  ])('%s → %s', (said, want) => {
    expect(answerOf(said)).toBe(want);
  });
});
