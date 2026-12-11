/**
 * The call invitation's text and parameter values (RFC 5545 §3.2, §3.3.11).
 *
 * A TEXT value escapes `\ ; ,` and newlines with a backslash. A PARAMETER
 * value (CN) has no escapes at all: it is quoted, and a DQUOTE or a control
 * character is dropped. A name holding `;` used to end the parameter early and
 * turn the rest of the name into a parameter of its own.
 */
import { describe, expect, it } from 'vitest';

import { callInvite } from '../src/mail/ics.js';

const base = {
  uid: 'u1', date: '2027-01-05', time: '10:30', timeZone: 'Asia/Kolkata', minutes: 30,
  organiser: 'care@example.com', createdAt: new Date('2027-01-01T00:00:00Z'),
};

/** The unfolded value of the first line starting with `name`. */
function line(ics: string, name: string): string {
  const unfolded = ics.replace(/\r\n /g, '');
  const found = unfolded.split('\r\n').find((l) => l.startsWith(name));
  if (found === undefined) throw new Error(`no ${name} line in the invitation`);
  return found;
}

describe('callInvite', () => {
  it('escapes a semicolon, a comma and a newline in the summary text', () => {
    const ics = callInvite({ ...base, topic: 'Fittings; budget, and\nschedule', attendee: { name: 'VESNA', email: 'v@example.com' } });
    expect(line(ics, 'SUMMARY:')).toBe('SUMMARY:CostumeAI call — Fittings\\; budget\\, and\\nschedule');
  });

  it('quotes the attendee name, so a semicolon, colon or comma in it stays inside CN', () => {
    const ics = callInvite({ ...base, topic: 'AI services', attendee: { name: 'Milosavljevic; Dragutin: Studio, Ltd', email: 'd@example.com' } });
    expect(line(ics, 'ATTENDEE')).toBe('ATTENDEE;CN="Milosavljevic; Dragutin: Studio, Ltd";RSVP=TRUE:mailto:d@example.com');
  });

  it('drops a double quote or a control character from the name, which a quoted parameter cannot hold', () => {
    const ics = callInvite({ ...base, topic: 'AI services', attendee: { name: 'VESNA "V"\r\nX', email: 'v@example.com' } });
    expect(line(ics, 'ATTENDEE')).toBe('ATTENDEE;CN="VESNA VX";RSVP=TRUE:mailto:v@example.com');
  });
});
