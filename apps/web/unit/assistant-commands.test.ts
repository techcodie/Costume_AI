/**
 * WHAT A SPOKEN SENTENCE ASKS (lib/assistant-commands.ts), against the frame's real menus (lib/studio.ts) and the
 * places the human assistant knows by another name (lib/human-assistant.ts). Many phrasings each, English, Hinglish
 * and Hindi, and the near-misses that must stay questions.
 */
import { describe, expect, it } from 'vitest';

import { chooseLine, commandOf, helpLine, placeScore, type Place, type VoiceCommand } from '../lib/assistant-commands';
import { openingFor, placesFrom } from '../lib/human-assistant';

const PLACES: Place[] = placesFrom([]);
const hrefOf = (said: string): string | null => {
  const c = commandOf(said, PLACES);
  return c.kind === 'open' ? c.place.href : null;
};
const kindOf = (said: string): VoiceCommand['kind'] => commandOf(said, PLACES).kind;

describe('open a menu, by its name', () => {
  it.each([
    ['open video analysis', '/video-analysis'],
    ['Open Video Analysis.', '/video-analysis'],
    ['go to video analysis', '/video-analysis'],
    ['please take me to video analysis', '/video-analysis'],
    ['can you open the video analysis page for me', '/video-analysis'],
    ['video analysis kholo', '/video-analysis'],
    ['video analysis wala page kholo', '/video-analysis'],
    ['video analysis pe le chalo', '/video-analysis'],
    ['go to budget', '/budget'],
    ['open budgeting', '/budget'],
    ['budget kholo', '/budget'],
    ['budget pe chalo', '/budget'],
    ['take me to mood boards', '/moodboards'],
    ['take me to the moodboard', '/moodboards'],
    ['show me mood board', '/moodboards'],
    ['mood board dikhao', '/moodboards'],
    ['open scene studio', '/scene'],
    ['navigate to characters', '/characters'],
    ['I want to open the size universe', '/size-universe'],
    ['take me to the size chart', '/size-universe'],
    ['open rentals', '/marketplace?mode=rent'],
    ['go to the fashion law library', '/fashion-law'],
    ['open schedules', '/schedules'],
    ['okay open call sheets na', '/call-sheets'],
  ])('%s → %s', (said, href) => {
    expect(hrefOf(said)).toBe(href);
  });

  it('Hindi in Devanagari reaches a menu with a Devanagari name', () => {
    const places: Place[] = [...PLACES, { name: 'वीडियो एनालिसिस', href: '/video-analysis' }];
    const c = commandOf('वीडियो एनालिसिस खोलो', places);
    expect(c).toEqual({ kind: 'open', place: { name: 'वीडियो एनालिसिस', href: '/video-analysis' } });
  });

  it('one address under two names is one place; two addresses under one name are said back to choose from', () => {
    // "Inventory" is in the side menu and the Menu bar, at one address.
    expect(commandOf('open inventory', PLACES)).toMatchObject({ kind: 'open', place: { name: 'Inventory', href: '/designer/inventory' } });
    // "Brands" is the Shop's tab and the designer's page: two places.
    const c = commandOf('open brands', PLACES);
    expect(c.kind).toBe('choose');
    if (c.kind !== 'choose') return;
    expect(c.places.map((p) => p.href).sort()).toEqual(['/designer/brands', '/shop?tab=brands']);
    // Two places of one name are told apart by the menu each sits under.
    expect(chooseLine(c.places)).toMatch(/^Did you mean Brands under [A-Za-z &]+ or Brands under [A-Za-z &]+\?$/);
    expect(chooseLine([{ name: 'Budget', href: '/budget' }, { name: 'Budget plan', href: '/budget/plan' }])).toBe('Did you mean Budget or Budget plan?');
  });

  it('a name matched whole beats one it is only part of', () => {
    expect(placeScore(['mood', 'board'], { name: 'Mood board', href: '/moodboards' })).toBe(100);
    expect(placeScore(['mood', 'board'], { name: 'Pinterest mood board', href: '/designer/moodboards' })).toBe(60);
    expect(placeScore(['budget'], { name: 'Budgeting', href: '/budget' })).toBe(90);
    expect(placeScore(['silk'], { name: 'Budgeting', href: '/budget' })).toBe(0);
  });

  it('says where it is going in a sentence of its own', () => {
    expect(openingFor({ name: 'Video Analysis', href: '/video-analysis' })).toBe('Opening Video Analysis for you.');
  });
});

describe("in a website's frame (0242), only that website's menus", () => {
  const SITE = placesFrom([], [
    { path: 'Shop › Trail shoes', href: 'https://shop.example.com/trail' },
    { path: 'Delivery', href: 'https://shop.example.com/delivery' },
  ]);

  it('opens its own menus, by their last part or the whole path, on its own address', () => {
    expect(commandOf('take me to trail shoes', SITE)).toEqual({ kind: 'open', place: { name: 'Trail shoes', href: 'https://shop.example.com/trail' } });
    expect(commandOf('open delivery', SITE)).toEqual({ kind: 'open', place: { name: 'Delivery', href: 'https://shop.example.com/delivery' } });
  });

  // 0246: his tab 08's own example, on a website's menus, as it is said in English, Hinglish and Hindi.
  it('takes a visitor to its size chart however it is said', () => {
    const SHOP = placesFrom([], [{ path: 'Size chart', href: 'https://shop.example.com/sizes' }, { path: 'Delivery', href: 'https://shop.example.com/delivery' }]);
    const sizes = { kind: 'open', place: { name: 'Size chart', href: 'https://shop.example.com/sizes' } };
    for (const said of ['take me to the size chart', 'Take me to size chart.', 'open the size chart', 'size chart kholo', 'size chart pe le chalo', 'size chart खोलो', 'Meera, size chart dikhao please']) {
      expect(commandOf(said, SHOP, { name: 'Meera' }), said).toEqual(sizes);
    }
    expect(commandOf('take me to the returns page', SHOP)).toMatchObject({ kind: 'noPlace' });
    expect(commandOf('what is on the size chart for kurtas', SHOP)).toMatchObject({ kind: 'ask' });
  });

  it("never offers this app's own pages there", () => {
    expect(SITE.every((p) => p.href.startsWith('https://shop.example.com/'))).toBe(true);
    expect(SITE).toHaveLength(3);
    expect(commandOf('take me to mood boards', SITE)).toMatchObject({ kind: 'noPlace' });
  });
});

describe('questions stay questions', () => {
  it.each([
    'show me silk sarees',
    'open a silk saree shop near me',
    'video analysis',
    'how does video analysis work',
    'what is the budget for scene 4',
    'stop stitching the hem before the fitting',
    'what is the slowest drying fabric',
    'can you tell me about pdf patterns',
    'go to the market and buy khadi',
    'who is on the team for wardrobe',
    'what does a demo of khadi look like',
    'repeat patterns in block prints',
    'hello, which fabric suits a summer scene',
    'thanks to whom is this credited',
  ])('%s', (said) => {
    expect(commandOf(said, PLACES)).toEqual({ kind: 'ask', question: said });
  });

  it('an empty sentence is asked as it was, and asks nothing', () => {
    expect(commandOf('   ', PLACES)).toEqual({ kind: 'ask', question: '' });
    expect(commandOf('please', PLACES)).toEqual({ kind: 'ask', question: 'please' });
  });
});

describe('her commands (assistant v2, tab 08)', () => {
  it.each<[string, VoiceCommand['kind']]>([
    ['stop', 'stop'], ['Stop.', 'stop'], ['please stop', 'stop'], ['wait', 'stop'], ['hold on', 'stop'], ['one moment please', 'stop'],
    ['bas', 'stop'], ['bas karo', 'stop'], ['ruko', 'stop'], ['रुको', 'stop'], ['chup', 'stop'],
    ['switch to chat', 'chat'], ['back to chat', 'chat'], ['go back', 'chat'], ['close', 'chat'], ['bye', 'chat'], ['that\'s all', 'chat'],
    ['text mode', 'chat'], ['I will type', 'chat'], ['end talk', 'chat'], ['chat pe wapas', 'chat'],
    ['say that again', 'repeat'], ['read that again', 'repeat'], ['repeat', 'repeat'], ['can you repeat that', 'repeat'], ['phir se bolo', 'repeat'],
    ['dobara', 'repeat'], ['pardon', 'repeat'],
    ['slower', 'slower'], ['speak slower', 'slower'], ['could you speak a little slower please', 'slower'], ['slow down', 'slower'],
    ['dheere bolo', 'slower'], ['thoda dheere', 'slower'], ['too fast', 'slower'],
    ['faster', 'faster'], ['speak a bit faster', 'faster'], ['speed up', 'faster'], ['jaldi bolo', 'faster'], ['tez bolo', 'faster'],
    ['put it in a PDF', 'report'], ['put that in a pdf', 'report'], ['make a report', 'report'], ['can you make me a pdf', 'report'],
    ['save the chat as pdf', 'report'], ['pdf', 'report'], ['pdf bana do', 'report'], ['report bana do', 'report'],
    ['read the summary', 'summary'], ['summary', 'summary'], ['in short', 'summary'], ['summarise that', 'summary'], ['summary sunao', 'summary'],
    ['give me the short version', 'summary'],
    ['what did I ask', 'history'], ['what have I asked so far', 'history'], ['my questions', 'history'], ['maine kya poocha', 'history'],
    ['talk to your team', 'team'], ['talk to the team', 'team'], ['I want to talk to a person', 'team'], ['connect me with the team', 'team'],
    ['team se baat karao', 'team'], ['call me', 'team'],
    ['book a demo', 'demo'], ['book a call', 'demo'], ['I want a demo', 'demo'], ['show me a demo', 'demo'], ['demo book karo', 'demo'],
    ['what can I do here', 'help'], ['help', 'help'], ['what can you do', 'help'], ['yahan kya kar sakte hain', 'help'],
    ['hi', 'hello'], ['hello there'.replace(' there', ''), 'hello'], ['namaste', 'hello'], ['good morning', 'hello'], ['hey hi', 'hello'],
    ['thank you', 'thanks'], ['thanks a lot', 'thanks'], ['shukriya', 'thanks'], ['dhanyavaad', 'thanks'],
    ['I am confused', 'confused'], ["I don't understand", 'confused'], ['samajh nahi aaya', 'confused'], ["I'm lost", 'confused'],
  ])('%s → %s', (said, kind) => {
    expect(kindOf(said)).toBe(kind);
  });
});

describe('what can I do here', () => {
  it('reads the page\'s opening line and its quick questions, and says how to open a menu', () => {
    expect(helpLine('Ask me about sizes and fabrics', ['What is twill?', 'Where can I rent a costume?']))
      .toBe('Ask me about sizes and fabrics. You could ask: What is twill? Where can I rent a costume? Or say open, and a menu\'s name, to go there.');
    expect(helpLine('', [])).toBe('Ask me anything about costumes, sizes or scenes. You can also say open, and a menu\'s name, to go there.');
  });
});
