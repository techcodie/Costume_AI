import { describe, expect, it } from 'vitest';

import { NO_PHONE, cardFigures, phoneLine, whatsappHref } from '../lib/pc-card';

describe('phoneLine', () => {
  it('shows the number as typed', () => {
    expect(phoneLine('+91 98200 11111')).toBe('+91 98200 11111');
    expect(phoneLine('  98200 11111 ')).toBe('98200 11111');
  });
  it('says "No phone yet" for nothing typed, never a made-up number', () => {
    expect(phoneLine(null)).toBe(NO_PHONE);
    expect(phoneLine(undefined)).toBe(NO_PHONE);
    expect(phoneLine('   ')).toBe(NO_PHONE);
  });
});

describe('whatsappHref', () => {
  it('links a number that names its country, with "+" or "00"', () => {
    expect(whatsappHref(null, '+91 98200 11111')).toBe('https://wa.me/919820011111');
    expect(whatsappHref(null, '0044 (20) 7946-0018')).toBe('https://wa.me/442079460018');
    expect(whatsappHref(null, '+1.415.555.0100')).toBe('https://wa.me/14155550100');
  });
  it('prefers the WhatsApp number over the phone when both are typed', () => {
    expect(whatsappHref('+91 99999 00000', '+91 98200 11111')).toBe('https://wa.me/919999900000');
    expect(whatsappHref('  ', '+91 98200 11111')).toBe('https://wa.me/919820011111');
  });
  it('makes no link from a number without its country: it would open a stranger’s chat', () => {
    expect(whatsappHref(null, '98200 11111')).toBeNull();
    expect(whatsappHref('9820011111', null)).toBeNull();
    expect(whatsappHref(null, '0 98200 11111')).toBeNull();
  });
  it('makes no link from anything that is not a number', () => {
    expect(whatsappHref(null, null)).toBeNull();
    expect(whatsappHref(null, '+91 98200 11111 ext 4')).toBeNull();
    expect(whatsappHref(null, '+ask the agent')).toBeNull();
    expect(whatsappHref(null, '+91 98200 +11111')).toBeNull();
  });
  it('refuses a length no international number has', () => {
    expect(whatsappHref(null, '+12345')).toBeNull();
    expect(whatsappHref(null, '+1234567890123456')).toBeNull();
    expect(whatsappHref(null, '+0 98200 11111')).toBeNull();
  });
});

describe('cardFigures', () => {
  const base = { actors: [] as string[], sceneCount: 12, costumeCount: 1, measured: 2 };
  it('counts scenes, costumes and measurements, singular for one', () => {
    expect(cardFigures(base, 21)).toBe('12 scenes · 1 costume · 2/21 measured');
    expect(cardFigures({ ...base, sceneCount: 1, costumeCount: 0 }, 21)).toBe('1 scene · 0 costumes · 2/21 measured');
  });
  it('names who plays them first, as his 4 December card does', () => {
    expect(cardFigures({ ...base, actors: ['Anika Rao'] }, 21)).toBe('Anika Rao · 12 scenes · 1 costume · 2/21 measured');
    expect(cardFigures({ ...base, actors: ['A', 'B'] }, 21)).toBe('A, B · 12 scenes · 1 costume · 2/21 measured');
  });
});
