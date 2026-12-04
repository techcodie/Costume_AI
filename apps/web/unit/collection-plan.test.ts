import { describe, expect, it } from 'vitest';

import { ENSEMBLE, LOOK_STATUS, budgetFill, inr, lookWho, minorToRupees, planCsv, rupeesToMinor, type PlanLook } from '../lib/collection-plan';

describe('rupeesToMinor', () => {
  it('reads rupees as people write them, to paise', () => {
    expect(rupeesToMinor('86000')).toBe(8_600_000);
    expect(rupeesToMinor('₹18,00,000')).toBe(180_000_000);
    expect(rupeesToMinor(' 1234.5 ')).toBe(123_450);
    expect(rupeesToMinor('0.05')).toBe(5);
  });
  it('blank is "not set", never zero', () => {
    expect(rupeesToMinor('')).toBeNull();
    expect(rupeesToMinor('  ')).toBeNull();
  });
  it('refuses what is not an amount rather than guessing', () => {
    expect(rupeesToMinor('-5')).toBeUndefined();
    expect(rupeesToMinor('12.345')).toBeUndefined();
    expect(rupeesToMinor('ten thousand')).toBeUndefined();
    expect(rupeesToMinor('1e5')).toBeUndefined();
  });
});

describe('minorToRupees and inr', () => {
  it('writes whole rupees without decimals, else two places', () => {
    expect(minorToRupees(8_600_000)).toBe('86000');
    expect(minorToRupees(123_450)).toBe('1234.50');
    expect(minorToRupees(null)).toBe('');
  });
  it('groups money the Indian way', () => {
    expect(inr(180_000_000)).toBe('₹18,00,000');
    expect(inr(0)).toBe('₹0');
    expect(inr(123_450)).toBe('₹1,234.50');
  });
});

describe('budgetFill', () => {
  it('is planned over budget, capped at 100', () => {
    expect(budgetFill(50, 200)).toBe(25);
    expect(budgetFill(500, 200)).toBe(100);
  });
  it('fills nothing when no budget is set', () => {
    expect(budgetFill(500, null)).toBe(0);
    expect(budgetFill(500, 0)).toBe(0);
  });
});

describe('lookWho and planCsv', () => {
  const look = (over: Partial<PlanLook>): PlanLook => ({
    id: 'x', characterId: null, characterName: null, scene: null, description: null, garments: 1, costMinor: 0, status: 'idea', position: 0, ...over,
  });
  it('names a look nobody in particular wears his "Ensemble"', () => {
    expect(lookWho(look({}))).toBe(ENSEMBLE);
    expect(lookWho(look({ characterName: 'VESNA' }))).toBe('VESNA');
  });
  it('writes the production, the budget, then a row per look, quoting what needs it', () => {
    const csv = planCsv('Winter "Letters"', 180_000_000, [
      look({ characterName: 'VESNA', scene: 'Sc 12', description: 'Greatcoat, wool', garments: 3, costMinor: 8_600_000, status: 'in_stitching' }),
      look({}),
    ]);
    expect(csv.split('\n')).toEqual([
      '"Project","Winter ""Letters"""',
      '"Budget (₹)","1800000"',
      '',
      '"Character","Scene","Look","Garments","Cost (₹)","Status"',
      '"VESNA","Sc 12","Greatcoat, wool","3","86000","In stitching"',
      '"Ensemble","","","1","0","Idea"',
    ]);
  });
  it('leaves the budget empty when none is set', () => {
    expect(planCsv('Film', null, []).split('\n')[1]).toBe('"Budget (₹)",""');
  });
  it('has his six steps in his order', () => {
    expect(LOOK_STATUS.map((s) => s.label)).toEqual(['Idea', 'Sketched', 'Sourcing', 'In stitching', 'Fitted', 'Ready']);
  });
});
