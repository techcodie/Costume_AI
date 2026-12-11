/**
 * A CALENDAR INVITATION FOR A REQUESTED CALL (RFC 5545) — Update 5, Prompt 7.
 *
 * One VEVENT: the start in the requester's own zone (`DTSTART;TZID=<zone>:`),
 * the length as a DURATION, the topic in the SUMMARY, the care address as the
 * ORGANIZER and the requester as an ATTENDEE. Lines end CRLF and are folded
 * at 75 octets, as the RFC requires; text values escape `\ ; , ` and newlines.
 */
const esc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/**
 * RFC 5545 §3.2: a PARAMETER value (such as CN) has no backslash escapes. One
 * holding `:`, `;` or `,` must be DQUOTE-quoted, and a DQUOTE or a control
 * character may not appear in it at all — so those are dropped and the value
 * is always quoted.
 */
const param = (s: string): string => `"${s.replace(/[\x00-\x1f\x7f"]/g, '')}"`;

/** RFC 5545 §3.1: a line longer than 75 octets continues on the next, after a CRLF and one space. */
function fold(line: string): string {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let at = 0;
  let first = true;
  while (at < bytes.length) {
    const room = first ? 75 : 74;
    let end = Math.min(at + room, bytes.length);
    while (end < bytes.length && (bytes[end] ?? 0) >= 0x80 && (bytes[end] ?? 0) < 0xc0) end -= 1; // not inside a UTF-8 sequence
    parts.push(bytes.subarray(at, end).toString('utf8'));
    at = end;
    first = false;
  }
  return parts.join('\r\n ');
}

export interface CallInvite {
  uid: string;
  /** YYYY-MM-DD and HH:MM, in `timeZone`. */
  date: string;
  time: string;
  timeZone: string;
  minutes: number;
  topic: string;
  organiser: string;
  attendee: { name: string; email: string };
  createdAt: Date;
}

export function callInvite(c: CallInvite): string {
  const stamp = c.createdAt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const local = `${c.date.replace(/-/g, '')}T${c.time.replace(':', '')}00`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CostumeAI//Calls//EN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${c.uid}@costumeai`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=${c.timeZone}:${local}`,
    `DURATION:PT${c.minutes}M`,
    `SUMMARY:${esc(`CostumeAI call — ${c.topic}`)}`,
    `ORGANIZER;CN=CostumeAI:mailto:${c.organiser}`,
    `ATTENDEE;CN=${param(c.attendee.name)};RSVP=TRUE:mailto:${c.attendee.email}`,
    'STATUS:TENTATIVE',
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n';
}
