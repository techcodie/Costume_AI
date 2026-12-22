/**
 * THE ONE SPEAKING MODULE'S RULES (lib/voice.ts), held without a browser: which voice reads a text, what of the text
 * is read, and how it is cut into pieces.
 *
 * The voice lists are shaped like the ones real browsers give — names, languages, voiceURIs and whether a voice runs on
 * the device — for Chrome and Edge on Windows and for Safari and Chrome on a Mac. Every choice is asserted over every
 * order a list could arrive in, because the choice is by name and language and never by place in the list.
 */
import { describe, expect, it } from 'vitest';

import {
  cleanForSpeech, fallbackLine, fallbackReason, hasDevanagari, OWN_FILE_NOT_SENT, ownFileLine, pickVoice, serverPieces, SERVER_FIRST_PIECE,
  SERVER_PIECE, speakingRate, speechChunks, VOICE_BY_OPENAI, voiceByLine, voiceScore, VOICE_TIER, type VoiceLike,
} from '../lib/voice';

const v = (name: string, lang: string, extra: Partial<VoiceLike> = {}): VoiceLike => ({ name, lang, voiceURI: name, localService: true, default: false, ...extra });
const online = { localService: false };
const permutations = <T,>(xs: readonly T[]): T[][] => (xs.length <= 1 ? [[...xs]]
  : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
/** Every order of a list too long to permute: each rotation, forwards and backwards. */
const orders = <T,>(xs: readonly T[]): T[][] => xs.flatMap((_, i) => {
  const r = [...xs.slice(i), ...xs.slice(0, i)];
  return [r, [...r].reverse()];
});

/** The desktop voices Windows ships: on the device, and the robotic ones. */
const WINDOWS_DESKTOP = [
  v('Microsoft David - English (United States)', 'en-US', { default: true }), v('Microsoft Zira - English (United States)', 'en-US'),
  v('Microsoft Heera - English (India)', 'en-IN'), v('Microsoft Ravi - English (India)', 'en-IN'),
  v('Microsoft Kalpana - Hindi (India)', 'hi-IN'),
];
/** Chrome on Windows adds Google's voices, which run on Google's servers. It has no Indian English one. */
const CHROME_WINDOWS = [
  ...WINDOWS_DESKTOP,
  v('Google US English', 'en-US', online), v('Google UK English Female', 'en-GB', online), v('Google UK English Male', 'en-GB', online),
  v('Google हिन्दी', 'hi-IN', online), v('Google Deutsch', 'de-DE', online),
];
/** Edge on Windows adds Microsoft's online natural voices. */
const EDGE_WINDOWS = [
  ...WINDOWS_DESKTOP,
  v('Microsoft Aria Online (Natural) - English (United States)', 'en-US', online),
  v('Microsoft Prabhat Online (Natural) - English (India)', 'en-IN', online),
  v('Microsoft Neerja Online (Natural) - English (India)', 'en-IN', online),
  v('Microsoft Swara Online (Natural) - Hindi (India)', 'hi-IN', online),
  v('Microsoft Madhur Online (Natural) - Hindi (India)', 'hi-IN', online),
];
/** Safari on a Mac, as it comes: compact voices, and the joke ones. */
const SAFARI_MAC = [
  v('Samantha', 'en-US', { voiceURI: 'com.apple.voice.compact.en-US.Samantha', default: true }),
  v('Daniel', 'en-GB', { voiceURI: 'com.apple.voice.compact.en-GB.Daniel' }),
  v('Rishi', 'en-IN', { voiceURI: 'com.apple.voice.compact.en-IN.Rishi' }),
  v('Lekha', 'hi-IN', { voiceURI: 'com.apple.voice.compact.hi-IN.Lekha' }),
  v('Zarvox', 'en-US', { voiceURI: 'com.apple.speech.synthesis.voice.Zarvox' }),
  v('Bad News', 'en-US', { voiceURI: 'com.apple.speech.synthesis.voice.BadNews' }),
];
/** The same Mac once its owner has downloaded the better voices (System Settings › Accessibility › Spoken Content). */
const SAFARI_MAC_ENHANCED = [
  ...SAFARI_MAC,
  v('Veena (Enhanced)', 'en-IN', { voiceURI: 'com.apple.voice.enhanced.en-IN.Veena' }),
  v('Lekha (Enhanced)', 'hi-IN', { voiceURI: 'com.apple.voice.enhanced.hi-IN.Lekha' }),
];
/** Chrome on a Mac: the Mac's voices and Google's. */
const CHROME_MAC = [
  ...SAFARI_MAC,
  v('Google US English', 'en-US', online), v('Google UK English Female', 'en-GB', online), v('Google हिन्दी', 'hi-IN', online),
];

describe('which voice reads', () => {
  const cases: [string, VoiceLike[], string, string, string | null, string | null][] = [
    // name, voices, English, Hindi, English on the device only, Hindi on the device only
    ['Edge on Windows', EDGE_WINDOWS, 'Microsoft Neerja Online (Natural) - English (India)', 'Microsoft Madhur Online (Natural) - Hindi (India)',
      'Microsoft Heera - English (India)', 'Microsoft Kalpana - Hindi (India)'],
    ['Chrome on Windows', CHROME_WINDOWS, 'Google UK English Female', 'Google हिन्दी', 'Microsoft Heera - English (India)', 'Microsoft Kalpana - Hindi (India)'],
    ['Safari on a Mac', SAFARI_MAC, 'Rishi', 'Lekha', 'Rishi', 'Lekha'],
    ['Safari on a Mac with better voices', SAFARI_MAC_ENHANCED, 'Veena (Enhanced)', 'Lekha (Enhanced)', 'Veena (Enhanced)', 'Lekha (Enhanced)'],
    ['Chrome on a Mac', CHROME_MAC, 'Google UK English Female', 'Google हिन्दी', 'Rishi', 'Lekha'],
  ];
  for (const [device, voices, english, hindi, englishHere, hindiHere] of cases) {
    it(`${device}: the most human voice for English and for Hindi, whatever order the list arrives in`, () => {
      for (const order of orders(voices)) {
        expect(pickVoice(order, { hindi: false })?.name, device).toBe(english);
        expect(pickVoice(order, { hindi: true })?.name, device).toBe(hindi);
        expect(pickVoice(order, { hindi: false, deviceOnly: true })?.name ?? null, device).toBe(englishHere);
        expect(pickVoice(order, { hindi: true, deviceOnly: true })?.name ?? null, device).toBe(hindiHere);
      }
    });
  }

  it('a natural voice beats a robotic one, even one in Indian English; within a tier Indian English comes first', () => {
    const aria = v('Microsoft Aria Online (Natural) - English (United States)', 'en-US', online);
    const heera = v('Microsoft Heera - English (India)', 'en-IN');
    const neerja = v('Microsoft Neerja Online (Natural) - English (India)', 'en-IN', online);
    expect(pickVoice([heera, aria], { hindi: false })?.name).toBe(aria.name);
    expect(pickVoice([aria, heera, neerja], { hindi: false })?.name).toBe(neerja.name);
    expect(voiceScore(neerja, { hindi: false })).toBe(VOICE_TIER.NATURAL + 60);
    expect(voiceScore(heera, { hindi: false })).toBe(VOICE_TIER.DEVICE + 60);
  });

  it('every word that marks a natural voice counts, and a compact voice is marked down', () => {
    for (const name of ['Isha (Premium)', 'Veena (Enhanced)', 'Some Neural Voice', 'Microsoft Neerja Online (Natural) - English (India)']) {
      expect(voiceScore(v(name, 'en-IN'), { hindi: false }), name).toBe(VOICE_TIER.NATURAL + 60);
    }
    expect(voiceScore(v('Rishi', 'en-IN', { voiceURI: 'com.apple.voice.compact.en-IN.Rishi' }), { hindi: false })).toBe(VOICE_TIER.COMPACT + 60);
    expect(pickVoice([v('Veena (Compact)', 'en-IN'), v('Rishi', 'en-IN')], { hindi: false })?.name).toBe('Rishi');
  });

  it('a Hindi text gets a Hindi voice and never an English one; an English text never a Hindi one', () => {
    expect(hasDevanagari('यह रेशम है')).toBe(true);
    expect(hasDevanagari('This is silk')).toBe(false);
    expect(pickVoice([v('Rishi', 'en-IN')], { hindi: true })).toBeNull();
    expect(pickVoice([v('Lekha', 'hi-IN')], { hindi: false })).toBeNull();
    expect(pickVoice([v('Hindi', 'hi'), v('Lekha', 'hi-IN')], { hindi: true })?.name).toBe('Lekha');
  });

  it('reads the language as browsers spell it, en_IN or EN-in', () => {
    expect(voiceScore(v('Veena', 'en_IN'), { hindi: false })).toBe(VOICE_TIER.DEVICE + 60);
    expect(voiceScore(v('Veena', 'EN-in'), { hindi: false })).toBe(VOICE_TIER.DEVICE + 60);
    expect(voiceScore(v('Lekha', 'hi_IN'), { hindi: true })).toBe(VOICE_TIER.DEVICE + 60);
  });

  it('never chooses a joke voice or a language that cannot read the text', () => {
    expect(pickVoice([v('Zarvox', 'en-US'), v('Bad News', 'en-US'), v('Whisper', 'en-US'), v('Thomas', 'fr-FR')], { hindi: false })).toBeNull();
    expect(pickVoice([], { hindi: false })).toBeNull();
  });

  it('on the device only: a voice on the browser maker\'s servers is never chosen', () => {
    const voices = [v('Google UK English Female', 'en-GB', online), v('Google हिन्दी', 'hi-IN', online)];
    expect(pickVoice(voices, { hindi: false, deviceOnly: true })).toBeNull();
    expect(pickVoice(voices, { hindi: true, deviceOnly: true })).toBeNull();
    expect(voiceScore(v('Google हिन्दी', 'hi-IN', online), { hindi: true, deviceOnly: true })).toBeNull();
  });

  it('breaks a tie by name, then by voiceURI', () => {
    for (const order of permutations([v('Veena', 'en-IN'), v('Rishi', 'en-IN'), v('Rishi', 'en-IN', { voiceURI: 'a.rishi' })])) {
      expect(pickVoice(order, { hindi: false })?.voiceURI).toBe('Rishi');
    }
  });

  it('a natural voice keeps its own pace; an older one is slowed a little', () => {
    expect(speakingRate(v('Veena (Enhanced)', 'en-IN'))).toBe(1);
    expect(speakingRate(v('Microsoft Heera - English (India)', 'en-IN'))).toBe(0.95);
    expect(speakingRate(null)).toBe(0.95);
  });
});

describe('what a voice reads', () => {
  it('plain sentences come back as they were, whitespace collapsed', () => {
    const plain = 'An angarkha is a long coat tied at the side. It is worn over churidar, and it reaches the knee!';
    expect(cleanForSpeech(plain)).toBe(plain);
    expect(cleanForSpeech('  Spaces   and\nnew lines\tcollapse.  ')).toBe('Spaces and new lines collapse.');
    expect(cleanForSpeech('Don\'t cut the bias-cut panel.')).toBe('Don\'t cut the bias-cut panel.');
  });

  it('markdown marks go and their words stay', () => {
    expect(cleanForSpeech('Use **French seams** on _silk_ and `georgette`.')).toBe('Use French seams on silk and georgette.');
    expect(cleanForSpeech('## Fitting\nPin the hem first.')).toBe('Fitting. Pin the hem first.');
    expect(cleanForSpeech('> Measure twice.')).toBe('Measure twice.');
    expect(cleanForSpeech('~~5 cm~~ 4 cm seam allowance.')).toBe('4 cm seam allowance.');
  });

  it('a bullet or a numbered line ends its own sentence, so the voice pauses where the screen breaks', () => {
    expect(cleanForSpeech('Steps:\n- Measure the chest\n- Cut the panel\n* Tack the hem')).toBe('Steps: Measure the chest. Cut the panel. Tack the hem.');
    expect(cleanForSpeech('1. Wash\n2) Press\n• Fold')).toBe('Wash. Press. Fold.');
  });

  it('a link is its words; a bare address is "a link"; a picture is nothing', () => {
    expect(cleanForSpeech('Open [the size chart](https://example.org/sizes) first.')).toBe('Open the size chart first.');
    expect(cleanForSpeech('See https://example.org/a/b?c=1 for more.')).toBe('See a link for more.');
    expect(cleanForSpeech('See www.example.org.')).toBe('See a link.');
    expect(cleanForSpeech('![a sketch](/img/sketch.png) The sketch is attached.')).toBe('The sketch is attached.');
  });

  it('emoji, stars and citation markers are never read', () => {
    expect(cleanForSpeech('✦ Costume AI 👗 is ready 🎉!')).toBe('Costume AI is ready!');
    expect(cleanForSpeech('Hand wash silk [1]. Dry flat [2][3].')).toBe('Hand wash silk. Dry flat.');
    expect(cleanForSpeech('👍🏽 Done ✅')).toBe('Done');
  });

  it('a table is read row by row, its cells a pause apart, and its rule not at all', () => {
    expect(cleanForSpeech('| Size | Chest |\n|---|---|\n| M | 40 in |')).toBe('Size, Chest. M, 40 in.');
  });

  it('a sign before a number is said as its word, never dropped', () => {
    expect(cleanForSpeech('Keep the ease < 2 cm and the hem > 3 cm.')).toBe('Keep the ease less than 2 cm and the hem more than 3 cm.');
    expect(cleanForSpeech('About ~5 cm, at most <=4, at least >= 6.')).toBe('About about 5 cm, at most at most 4, at least at least 6.');
    expect(cleanForSpeech('Chest 30 -> 32 in.')).toBe('Chest 30 to 32 in.');
    expect(cleanForSpeech('Design Studio › Size chart')).toBe('Design Studio, Size chart');
    expect(cleanForSpeech('Scene #3 needs a shawl.')).toBe('Scene number 3 needs a shawl.');
  });

  it('keeps Hindi as written, its danda included', () => {
    const hindi = 'दुपट्टे का बॉर्डर ज़री वाला चाहिए। रेशम को हाथ से धोएं।';
    expect(cleanForSpeech(hindi)).toBe(hindi);
  });

  it('reads the same twice: cleaning a cleaned text changes nothing', () => {
    for (const t of ['## Fit\n- **Chest** < 2 cm [1]\n- See https://example.org 🎉', '| a | b |\n|--|--|\n| 1 | 2 |', 'Plain text.']) {
      const once = cleanForSpeech(t);
      expect(cleanForSpeech(once), t).toBe(once);
    }
  });

  it('a text that is only marks has nothing to read', () => {
    expect(cleanForSpeech('🎉 ✦ ---')).toBe('');
    expect(cleanForSpeech('')).toBe('');
  });
});

describe('cutting a text into pieces', () => {
  const texts = [
    'Short.',
    'A kurta is a long tunic. It is worn loose. It reaches the knee.',
    `${'Silk georgette drapes well and needs a French seam to stop it fraying, '.repeat(6)}which is why it is lined.`,
    Array.from({ length: 120 }, (_, i) => `weave${i}`).join(' '),
    `Look up ${'x'.repeat(300)} in the glossary.`,
    '  Spaces   and\nnew lines\tcollapse.  ',
    `${'Silk is hand washed in cold water and dried flat in the shade. '.repeat(40)}`,
  ];

  it('the pieces, joined with single spaces, are exactly the text with its whitespace collapsed', () => {
    for (const t of texts) {
      expect(speechChunks(t).join(' '), t.slice(0, 40)).toBe(t.replace(/\s+/g, ' ').trim());
      expect(serverPieces(t).join(' '), t.slice(0, 40)).toBe(t.replace(/\s+/g, ' ').trim());
    }
  });

  it('no piece is longer than the limit unless it is one word that is', () => {
    for (const t of texts) {
      const chunks = speechChunks(t, 180);
      expect(chunks.length, t.slice(0, 40)).toBeGreaterThan(0);
      for (const c of chunks) expect(c.length <= 180 || !c.includes(' '), c.slice(0, 40)).toBe(true);
    }
  });

  it('keeps short sentences together and breaks a long one at a comma', () => {
    expect(speechChunks('A kurta is a long tunic. It is worn loose.', 180)).toEqual(['A kurta is a long tunic. It is worn loose.']);
    expect(speechChunks('One two three, four five six.', 16)).toEqual(['One two three,', 'four five six.']);
    expect(speechChunks('', 180)).toEqual([]);
  });

  it('the server\'s voice gets a short first piece, so it starts soon, then longer ones the API takes', () => {
    const long = texts[6] ?? '';
    const pieces = serverPieces(long);
    expect(pieces.length).toBeGreaterThan(2);
    const [first, ...rest] = pieces;
    expect((first ?? '').length).toBeLessThanOrEqual(SERVER_FIRST_PIECE);
    for (const p of rest) expect(p.length).toBeLessThanOrEqual(SERVER_PIECE);
    // The API refuses more than 1,000 characters (apps/api/src/speech/provider.ts SPEECH_MAX_CHARS).
    expect(SERVER_PIECE).toBeLessThanOrEqual(1_000);
    expect(serverPieces('   ')).toEqual([]);
    expect(serverPieces('One sentence only.')).toEqual(['One sentence only.']);
  });
});

describe('when the browser reads instead', () => {
  it('says why in one plain line, from what the API answered', () => {
    expect(fallbackReason(503)).toBe('off');
    expect(fallbackReason(429)).toBe('limit');
    for (const status of [null, 400, 401, 500, 502]) expect(fallbackReason(status)).toBe('other');
    for (const reason of ['off', 'limit', 'other'] as const) {
      const line = fallbackLine(reason);
      expect(line).toMatch(/your browser’s own voice is reading/);
      expect(line.split(/[.!?](?:\s|$)/).filter((s) => s.trim() !== '')).toHaveLength(1);
    }
  });
});

/* ── the human assistant (her settings, 0243): the English she speaks, the service's own limit, whose voice it is ── */

describe('the English she is set to speak', () => {
  it('reads in the English her settings name, over the others, whatever order the list arrives in', () => {
    for (const order of orders(SAFARI_MAC)) {
      expect(pickVoice(order, { hindi: false })?.name).toBe('Rishi');
      expect(pickVoice(order, { hindi: false, prefer: 'en-IN' })?.name).toBe('Rishi');
      expect(pickVoice(order, { hindi: false, prefer: 'en-GB' })?.name).toBe('Daniel');
      expect(pickVoice(order, { hindi: false, prefer: 'en-US' })?.name).toBe('Samantha');
      // A Hindi text is read by a Hindi voice, whatever English she speaks.
      expect(pickVoice(order, { hindi: true, prefer: 'en-GB' })?.name).toBe('Lekha');
    }
  });
});

describe('pieces no longer than the server says one request reads', () => {
  const LONG_TEXT = Array.from({ length: 12 }, (_, i) => `Sentence ${i + 1} says how the silk is cut, pressed and stitched by hand in the workshop.`).join(' ');

  it('never sends a piece longer than the server says one request takes, and loses nothing', () => {
    const pieces = serverPieces(LONG_TEXT, 200);
    expect(pieces.length).toBeGreaterThan(2);
    for (const p of pieces) expect(p.length, p).toBeLessThanOrEqual(200);
    expect(pieces.join(' ')).toBe(LONG_TEXT);
    // Without a limit, as before.
    expect(serverPieces(LONG_TEXT)).toEqual(serverPieces(LONG_TEXT, null));
  });

  it('keeps a piece at 40 characters at the least, so a tiny limit cannot cut words to nothing', () => {
    const pieces = serverPieces(LONG_TEXT, 10);
    for (const p of pieces) expect(p.length, p).toBeLessThanOrEqual(40);
    expect(pieces.some((p) => p.length > 10)).toBe(true);
    expect(pieces.join(' ')).toBe(LONG_TEXT);
  });
});

describe('whose voice it is', () => {
  it('OpenAI is said in the words its usage policies ask for; any other voice the server names by that name', () => {
    expect(voiceByLine('OpenAI')).toBe(VOICE_BY_OPENAI);
    expect(ownFileLine('OpenAI')).toBe(OWN_FILE_NOT_SENT);
    expect(voiceByLine('the fake voice')).toBe('Voice by the fake voice: an AI-generated voice, not a person. Answers read aloud are sent to the fake voice to be spoken.');
    expect(ownFileLine('the fake voice')).toBe('An answer that quotes your own file is never sent to the fake voice.');
  });
});
