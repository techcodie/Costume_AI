/**
 * The mapping from a database refusal a request caused to the 4xx that tells the person — pure, no database.
 * The wiring into orgRoute and workshopRoute is in app.ts; the SQLSTATEs are Postgres's own (Appendix A).
 */
import { describe, expect, it } from 'vitest';

import { dbRefusal } from '../src/db-refusals.js';

const pg = (code: string, extra: Record<string, unknown> = {}): Error => Object.assign(new Error(`pg ${code}`), { code, ...extra });

describe('a database refusal a request caused is a 4xx that says so', () => {
  it('two writes of the same thing at once: 409, naming the rule', () => {
    expect(dbRefusal(pg('23505', { constraint_name: 'component_saves_one_per_type' }))).toEqual({
      status: 409,
      body: { error: 'conflict', message: 'That was changed at the same moment somewhere else. Read it again and try once more.', constraint: 'component_saves_one_per_type' },
    });
  });

  it('two bookings of one slot (0190, an exclusion constraint): 409, naming the rule', () => {
    expect(dbRefusal(pg('23P01', { constraint_name: 'call_requests_slot_free' }))).toEqual({
      status: 409,
      body: { error: 'conflict', message: 'That overlaps something already booked. Read it again and pick another.', constraint: 'call_requests_slot_free' },
    });
  });

  it('a pointer at something gone is a 409; a CHECK and a missing value are 400s', () => {
    expect(dbRefusal(pg('23503', { constraint_name: 'x_fk' }))?.status).toBe(409);
    expect(dbRefusal(pg('23514', { constraint_name: 'notepad_notes_body_bounded' }))).toEqual({
      status: 400, body: { error: 'refused', message: 'A value was refused by the rule notepad_notes_body_bounded.', constraint: 'notepad_notes_body_bounded' },
    });
    expect(dbRefusal(pg('23514'))?.body.message).toBe('A value was refused by one of the rules it must meet.');
    expect(dbRefusal(pg('23502', { column_name: 'title' }))?.body.message).toBe('title is required.');
  });

  it('a malformed value — an id that is not one, a date that does not exist, a NUL — is a 400', () => {
    for (const code of ['22P02', '22001', '22003', '22007', '22008', '22021', '22P05']) {
      const r = dbRefusal(pg(code));
      expect([code, r?.status, r?.body.error]).toEqual([code, 400, 'invalid_value']);
    }
  });

  it('anything a request cannot cause is NOT answered here, so it stays a loud 500', () => {
    // RLS refusal, the archived-production trigger's own code, syntax, lost connection, a raise with no code.
    for (const code of ['42501', '55000', '42601', '08006', 'P0001', '40001']) expect([code, dbRefusal(pg(code))]).toEqual([code, null]);
    expect(dbRefusal(new Error('impossible: a figure came out NaN'))).toBeNull();
    expect(dbRefusal(null)).toBeNull();
    expect(dbRefusal('23505')).toBeNull();
    expect(dbRefusal({ code: 23505 })).toBeNull();
    expect(dbRefusal({ code: 'ECONNREFUSED' })).toBeNull();
  });
});
