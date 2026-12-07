import { describe, expect, it } from 'vitest';

import {
  agoWords, categoryLabel, daysBetween, inr, instagramUrl, isBooked, linkUrl, monthCells, priceLine, rentalQuote, sizeWords, spanHitsBooked,
} from '../lib/commerce';

describe('inr', () => {
  it('writes rupees with Indian grouping, whole when whole', () => {
    expect(inr(2_290_000)).toBe('₹22,900');
    expect(inr(180_000_000)).toBe('₹18,00,000');
    expect(inr(12_345)).toBe('₹123.45');
  });
});

describe('daysBetween', () => {
  it('counts both ends, across a month', () => {
    expect(daysBetween('2027-01-10', '2027-01-12')).toBe(3);
    expect(daysBetween('2027-01-31', '2027-02-01')).toBe(2);
    expect(daysBetween('2027-03-05', '2027-03-05')).toBe(1);
  });
});

describe('rentalQuote', () => {
  it('is the days at the day rate, the cover only when taken, and the deposit on top', () => {
    expect(rentalQuote(3, 223_000, 900_000, 6, true)).toEqual({ feeMinor: 669_000, coverMinor: 40_140, totalMinor: 1_609_140 });
    expect(rentalQuote(3, 223_000, 900_000, 6, false)).toEqual({ feeMinor: 669_000, coverMinor: 0, totalMinor: 1_569_000 });
  });
  it('rounds the cover to the paisa as the database does', () => {
    expect(rentalQuote(2, 333, 0, 6, true).coverMinor).toBe(40);
  });
});

describe('the calendar', () => {
  it('starts on Monday with blanks before the first', () => {
    // 1 December 2026 is a Tuesday: one blank, then the 1st.
    const cells = monthCells(2026, 11);
    expect(cells[0]).toBeNull();
    expect(cells[1]).toBe('2026-12-01');
    expect(cells.filter((c) => c !== null)).toHaveLength(31);
  });
  it('strikes a booked day and refuses a span that runs over one', () => {
    const booked = [{ startsOn: '2027-01-10', endsOn: '2027-01-12' }];
    expect(isBooked('2027-01-11', booked)).toBe(true);
    expect(isBooked('2027-01-13', booked)).toBe(false);
    expect(spanHitsBooked('2027-01-08', '2027-01-10', booked)).toBe(true);
    expect(spanHitsBooked('2027-01-13', '2027-01-15', booked)).toBe(false);
  });
});

describe('what his cards print', () => {
  it('prices by the day for anything rented and to buy otherwise', () => {
    expect(priceLine('sell', 2_290_000, null)).toEqual({ amount: '₹22,900', unit: 'to buy' });
    expect(priceLine('rent', 223_000, null)).toEqual({ amount: '₹2,230', unit: 'per day' });
    expect(priceLine('both', 144_000, 2_600_000)).toEqual({ amount: '₹1,440', unit: 'per day · or buy ₹26,000' });
  });
  it('names his categories, and the app’s own where he has none', () => {
    expect(categoryLabel('royal')).toBe('Royal & Mughal');
    expect(categoryLabel('modern')).toBe('Contemporary');
    expect(categoryLabel('embroidered')).toBe('Embroidered');
  });
  it('links only to a handle somebody stored, and to what they typed', () => {
    expect(instagramUrl('kalakar.costumes')).toBe('https://www.instagram.com/kalakar.costumes/');
    expect(linkUrl('facebook.com/kalakar')).toBe('https://facebook.com/kalakar');
    expect(linkUrl('https://kalakar.example')).toBe('https://kalakar.example');
  });
});

describe('My Library’s words', () => {
  it('prints a stored size, and nothing for a size nobody recorded', () => {
    expect(sizeWords(null)).toBe('');
    expect(sizeWords(0)).toBe('0 MB');
    expect(sizeWords(150_000)).toBe('146 KB');
    expect(sizeWords(640 * 1024 * 1024)).toBe('640 MB');
    expect(sizeWords(Math.round(4.9 * 1024 * 1024 * 1024))).toBe('4.9 GB');
  });
  it('says how long ago, and Never for a folder nothing was put in', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    expect(agoWords('2026-12-08T11:52:00Z', now)).toBe('8 min ago');
    expect(agoWords('2026-12-08T09:00:00Z', now)).toBe('3 h ago');
    expect(agoWords('2026-12-06T12:00:00Z', now)).toBe('2 d ago');
    expect(agoWords(null, now)).toBe('Never');
  });
});
