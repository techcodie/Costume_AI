import { describe, expect, it } from 'vitest';

import { agoOf, countryCode, dayOf, firstName, hueHash, initialsOf, postedOf, rupees, whatsappLink, whatsappNumber, workshopHash } from '../lib/people';

describe('whatsappNumber', () => {
  it('keeps a number written with + or 00, digits only', () => {
    expect(whatsappNumber('+91 98765 43210')).toBe('+919876543210');
    expect(whatsappNumber('0091-98765-43210')).toBe('00919876543210');
    expect(whatsappNumber(' +1 (415) 555-0100 ')).toBe('+14155550100');
  });
  it('refuses a number without its country, rather than guessing one', () => {
    expect(whatsappNumber('98765 43210')).toBeNull();
    expect(whatsappNumber('09876543210')).toBeNull();
    expect(whatsappNumber('+0123456789')).toBeNull();
    expect(whatsappNumber('+91 98765 ext 4')).toBeNull();
    expect(whatsappNumber('')).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
    expect(whatsappNumber(undefined)).toBeNull();
  });
});

describe('whatsappLink', () => {
  it('opens wa.me with the digits after + or 00, and the message encoded', () => {
    expect(whatsappLink('+91 98765 43210', 'Hi there & thanks')).toBe('https://wa.me/919876543210?text=Hi%20there%20%26%20thanks');
    expect(whatsappLink('0044 20 7946 0958', '')).toBe('https://wa.me/442079460958');
  });
  it('is no link at all for a number that is not one', () => {
    expect(whatsappLink('98765 43210', 'Hi')).toBeNull();
  });
});

describe('names and colours', () => {
  it('initials are up to two, upper case, whatever the spacing', () => {
    expect(initialsOf('Kavya Rao')).toBe('KR');
    expect(initialsOf('  lakshmi   embroidery works ')).toBe('LE');
    expect(initialsOf('Vesna')).toBe('V');
  });
  it('a first name is the first word', () => {
    expect(firstName('Kavya Rao')).toBe('Kavya');
    expect(firstName('Vesna')).toBe('Vesna');
  });
  it('a hash is the same for the same name, and his two hashes differ', () => {
    expect(hueHash('Kavya Rao')).toBe(hueHash('Kavya Rao'));
    expect(hueHash('Kavya Rao')).not.toBe(hueHash('Rohan Mehta'));
    expect(hueHash('Kavya Rao')).toBeLessThan(100003);
    expect(workshopHash('Zari House')).toBe(workshopHash('Zari House'));
  });
});

describe('times', () => {
  const now = new Date('2026-12-08T15:00:00').getTime();
  it('a day line says Today, Yesterday, or the date', () => {
    expect(dayOf('2026-12-08T09:21:00', now)).toBe('Today');
    expect(dayOf('2026-12-07T23:59:00', now)).toBe('Yesterday');
    expect(dayOf('2026-12-06T10:00:00', now)).not.toMatch(/Today|Yesterday/);
    expect(dayOf('not a date', now)).toBe('');
  });
  it('how long ago, in his words', () => {
    expect(agoOf('2026-12-08T14:59:40', now)).toBe('just now');
    expect(agoOf('2026-12-08T14:48:00', now)).toBe('12 min ago');
    expect(agoOf('2026-12-08T12:00:00', now)).toBe('3 h ago');
    expect(agoOf('2026-12-06T15:00:00', now)).toBe('2 days ago');
    expect(agoOf(null, now)).toBe('');
  });
  it('a posting is today or so many days ago', () => {
    expect(postedOf('2026-12-08T01:00:00', now)).toBe('today');
    expect(postedOf('2026-12-07T14:00:00', now)).toBe('1 day ago');
    expect(postedOf('2026-12-01T15:00:00', now)).toBe('7 days ago');
  });
});

describe('rupees', () => {
  it('paise to rupees, and nothing for nothing recorded', () => {
    expect(rupees(1_450_000)).toBe('₹14,500');
    expect(rupees(150)).toBe('₹1.5');
    expect(rupees(null)).toBeNull();
    expect(rupees(500, 'USD')).toBe('USD 5');
  });
});

describe('countryCode', () => {
  it('a place names one of the forum\'s countries, or none', () => {
    expect(countryCode('India')).toBe('IN');
    expect(countryCode(' united kingdom ')).toBe('GB');
    expect(countryCode('UAE')).toBe('AE');
    expect(countryCode('Atlantis')).toBeNull();
    expect(countryCode(null)).toBeNull();
  });
});
