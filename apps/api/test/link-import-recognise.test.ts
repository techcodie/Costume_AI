/**
 * WHAT A PASTED LINK IS RECOGNISED AS — every accepted shape and every
 * refusal, as one table. Pure: nothing here touches the network.
 */
import { describe, expect, it } from 'vitest';

import { classifyUrl, originalsVariant, recognise } from '../src/moodboards/link-import/recognise.js';

const PIN = (pinId: string) => ({ kind: 'pin', pinId });
const NOT = { kind: 'not_a_pinterest_link' };

const TABLE: [string, unknown][] = [
  // pin links, any Pinterest site
  ['https://www.pinterest.com/pin/123456789/', PIN('123456789')],
  ['https://pinterest.com/pin/123456789/', PIN('123456789')],
  ['https://in.pinterest.com/pin/123456789/', PIN('123456789')],
  ['https://uk.pinterest.com/pin/123456789', PIN('123456789')],
  ['https://pinterest.co.uk/pin/123456789/', PIN('123456789')],
  ['https://www.pinterest.com.au/pin/123456789/', PIN('123456789')],
  ['https://www.pinterest.co.kr/pin/123456789/', PIN('123456789')],
  // a title before the digits, and extra parts after them
  ['https://www.pinterest.com/pin/red-floral-dress--123456789/', PIN('123456789')],
  ['https://www.pinterest.com/pin/123456789/sent/?invite_code=abc&sender=42', PIN('123456789')],
  // inside share-sheet text, with trailing punctuation
  ['Check out this Pin https://www.pinterest.com/pin/987654321/.', PIN('987654321')],
  ['Check out this Pin https://pin.it/AbC12xYz', { kind: 'short', code: 'AbC12xYz' }],
  // short links: 3 to 20 letters or digits
  ['https://pin.it/abc', { kind: 'short', code: 'abc' }],
  ['https://pin.it/ab', NOT],
  ['https://pin.it/a1b2c3d4e5f6g7h8i9j0k', NOT],
  ['https://pin.it/AbC-12', NOT],
  // image addresses
  ['https://i.pinimg.com/736x/ab/cd/ef/abcdef0123.jpg',
    { kind: 'image', url: 'https://i.pinimg.com/736x/ab/cd/ef/abcdef0123.jpg' }],
  ['https://i.pinimg.com/originals/ab/cd/ef/x.webp', { kind: 'image', url: 'https://i.pinimg.com/originals/ab/cd/ef/x.webp' }],
  ['https://i.pinimg.com/736x/ab/cd/ef/abcdef0123.svg', NOT],
  ['https://i.pinimg.com/x.jpg', NOT],
  // a board link gets its own answer and is never fetched
  ['https://www.pinterest.com/somebody/costume-ideas/', { kind: 'board' }],
  ['https://in.pinterest.com/somebody/costume-ideas', { kind: 'board' }],
  // refusals: scheme, credentials, port, IP in any spelling, other hosts
  ['http://www.pinterest.com/pin/123456789/', NOT],
  ['https://user:pass@www.pinterest.com/pin/123456789/', NOT],
  ['https://user@www.pinterest.com/pin/123456789/', NOT],
  ['https://www.pinterest.com:8443/pin/123456789/', NOT],
  ['http://2130706433/', NOT],
  ['https://2130706433/pin/1/', NOT],
  ['https://0x7f.0.0.1/pin/1/', NOT],
  ['https://127.0.0.1/pin/123/', NOT],
  ['https://[::1]/pin/123/', NOT],
  ['https://www.pinterest.ru/pin/123456789/', NOT],
  ['https://pinterest.com.evil.example/pin/123456789/', NOT],
  ['https://www.pinterest.com.evil.example/pin/123456789/', NOT],
  ['https://evilpinterest.com/pin/123456789/', NOT],
  ['https://api.pinterest.com/pin/123456789/', NOT],
  ['https://www.example.com/pin/123456789/', NOT],
  // an over-long id (26 digits) is not a pin id
  [`https://www.pinterest.com/pin/${'1'.repeat(26)}/`, NOT],
  [`https://www.pinterest.com/pin/${'1'.repeat(25)}/`, PIN('1'.repeat(25))],
  // not links at all
  ['javascript:alert(1)', NOT],
  ['data:text/html,<script>alert(1)</script>', NOT],
  ['just some words', NOT],
  ['https://www.pinterest.com/', NOT],
];

describe('recognising pasted text', () => {
  it('has a table of at least 24 inputs, so a short table cannot pass', () => {
    expect(TABLE.length).toBeGreaterThanOrEqual(24);
  });

  it.each(TABLE)('%s', (input, expected) => {
    expect(recognise(input)).toEqual(expected);
  });

  it('reads only the first 2,000 characters', () => {
    expect(recognise(`${'x '.repeat(1000)}https://www.pinterest.com/pin/1/`)).toEqual(NOT);
    expect(recognise(`${'x '.repeat(980)}https://www.pinterest.com/pin/1/`)).toEqual(PIN('1'));
  });
});

describe('classifying a redirect hop', () => {
  it('knows the shortener hop, and only with the redirect path', () => {
    expect(classifyUrl('https://api.pinterest.com/url_shortener/AbC12xYz/redirect/'))
      .toEqual({ kind: 'shortener', code: 'AbC12xYz' });
    expect(classifyUrl('https://api.pinterest.com/v5/pins/1')).toEqual({ kind: 'other' });
  });

  it('calls the home page and a login wall Pinterest-but-not-a-pin', () => {
    expect(classifyUrl('https://www.pinterest.com/')).toEqual({ kind: 'pinterest_other' });
    expect(classifyUrl('https://www.pinterest.com/login/?next=/pin/1/')).toEqual({ kind: 'pinterest_other' });
  });
});

describe('the originals variant', () => {
  it('swaps a size part for originals, and leaves originals alone', () => {
    expect(originalsVariant('https://i.pinimg.com/736x/ab/cd/x.jpg')).toBe('https://i.pinimg.com/originals/ab/cd/x.jpg');
    expect(originalsVariant('https://i.pinimg.com/600x315/ab/cd/x.jpg')).toBe('https://i.pinimg.com/originals/ab/cd/x.jpg');
    expect(originalsVariant('https://i.pinimg.com/originals/ab/cd/x.jpg')).toBeNull();
  });
});
