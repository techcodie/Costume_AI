/**
 * "WHAT DID SOMEBODY DO?" (src/assistant/people.ts): which questions are about a member, which member, and over what
 * period. Pure: members and the clock are passed in. The names below are placeholders written for these tests.
 */
import { describe, expect, it } from 'vitest';

import { periodOf, readPeopleQuestion, type Member } from '../src/assistant/people.js';

const NOW = new Date('2026-12-23T15:30:00Z'); // a Wednesday
const MEMBERS: Member[] = [
  { id: 'u-vesna', name: 'Vesna Petrovic' },
  { id: 'u-vesna-k', name: 'Vesna Kovac' },
  { id: 'u-dragutin', name: 'Dragutin Milosavljevic' },
  { id: 'u-mail', name: 'alexei.orlov@example.test' },
  { id: 'u-will', name: 'Will Turner' },
];

describe('readPeopleQuestion', () => {
  it('a member and a work word: that member, the last seven days assumed', () => {
    const r = readPeopleQuestion('What did Dragutin do?', MEMBERS, NOW);
    expect(r.kind).toBe('person');
    if (r.kind !== 'person') return;
    expect(r.person.id).toBe('u-dragutin');
    expect(r.period.assumed).toBe(true);
    expect(r.period.words).toBe('the last 7 days');
  });

  it('Hinglish and Hindi work words count', () => {
    expect(readPeopleQuestion('dragutin ne kya kaam kiya', MEMBERS, NOW).kind).toBe('person');
    expect(readPeopleQuestion('Dragutin ने क्या किया', MEMBERS, NOW).kind).toBe('person');
  });

  it('a first name two members share is asked back, with both', () => {
    const r = readPeopleQuestion('What did Vesna do this week?', MEMBERS, NOW);
    expect(r.kind).toBe('which');
    if (r.kind !== 'which') return;
    expect(r.people.map((p) => p.id).sort()).toEqual(['u-vesna', 'u-vesna-k']);
    expect(r.period.words).toBe('this week');
  });

  it('a full name decides over a shared first name', () => {
    const r = readPeopleQuestion('What did Vesna Kovac change today?', MEMBERS, NOW);
    expect(r.kind === 'person' ? r.person.id : r.kind).toBe('u-vesna-k');
  });

  it('a member known only by email is found by the name before the @', () => {
    const r = readPeopleQuestion('activity of alexei yesterday', MEMBERS, NOW);
    expect(r.kind === 'person' ? r.person.id : r.kind).toBe('u-mail');
  });

  it('a library question is not one, even when it names a member', () => {
    expect(readPeopleQuestion('How do I rent a costume?', MEMBERS, NOW).kind).toBe('none');
    expect(readPeopleQuestion('Who is Dragutin?', MEMBERS, NOW).kind).toBe('none');
  });

  it('a first name that is an everyday word is never taken for a person on its own', () => {
    expect(readPeopleQuestion('What will change this week?', MEMBERS, NOW).kind).toBe('none');
    expect(readPeopleQuestion('What did Will Turner do?', MEMBERS, NOW).kind).toBe('person');
  });

  it('a work word with no member named is not one', () => {
    expect(readPeopleQuestion('What changed this week?', MEMBERS, NOW).kind).toBe('none');
  });
});

describe('periodOf', () => {
  it('today, yesterday, kal and aaj are whole UTC days', () => {
    expect(periodOf('today', NOW)).toMatchObject({ from: new Date('2026-12-23T00:00:00Z'), to: NOW, words: 'today', assumed: false });
    expect(periodOf('kal kya kiya', NOW)).toMatchObject({ from: new Date('2026-12-22T00:00:00Z'), to: new Date('2026-12-23T00:00:00Z'), words: 'yesterday' });
    expect(periodOf('aaj', NOW).words).toBe('today');
  });

  it('this week starts on Monday; last week is the Monday-to-Monday before it', () => {
    expect(periodOf('this week', NOW)).toMatchObject({ from: new Date('2026-12-21T00:00:00Z'), to: NOW });
    expect(periodOf('pichle hafte', NOW)).toMatchObject({ from: new Date('2026-12-14T00:00:00Z'), to: new Date('2026-12-21T00:00:00Z'), words: 'last week' });
  });

  it('this month and last month are calendar months', () => {
    expect(periodOf('this month', NOW)).toMatchObject({ from: new Date('2026-12-01T00:00:00Z'), to: NOW });
    expect(periodOf('last month', NOW)).toMatchObject({ from: new Date('2026-11-01T00:00:00Z'), to: new Date('2026-12-01T00:00:00Z') });
  });

  it('the last N days, held between 1 and 365', () => {
    expect(periodOf('last 3 days', NOW)).toMatchObject({ from: new Date('2026-12-20T15:30:00Z'), to: NOW, words: 'the last 3 days' });
    expect(periodOf('last 1 day', NOW).words).toBe('the last 1 day');
    expect(periodOf('past 900 days', NOW).words).toBe('the last 365 days');
  });

  it('no period said: the last seven days, marked assumed', () => {
    expect(periodOf('what did they do', NOW)).toMatchObject({ from: new Date('2026-12-16T15:30:00Z'), to: NOW, assumed: true });
  });
});
