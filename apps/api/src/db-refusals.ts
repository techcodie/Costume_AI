/**
 * WHEN THE DATABASE REFUSES WHAT A REQUEST ASKED FOR, THE PERSON IS TOLD — NOT GIVEN A 500.
 *
 * Every route validates its body before it writes, and the schema's constraints are the second line behind that.
 * When the second line is what catches a request — two people saving the same thing at the same moment, an id in a
 * URL that is not an id, a value one of the CHECKs refuses — the transaction has already rolled back, nothing was
 * written, and the honest answer is a 4xx that says so. Until this, each of those answered 500 "Internal Server
 * Error", which says the server broke when it did exactly its job.
 *
 * Only SQLSTATEs a request can cause are answered here. Anything else — a missing org context, a row-level security
 * refusal, a syntax error, a lost connection — is still thrown, and stays a loud 500.
 */

export interface DbRefusal { status: 400 | 409; body: { error: string; message: string; constraint?: string } }

/** The fields `postgres` puts on a PostgresError, read defensively: anything thrown can reach here. */
function pgFields(error: unknown): { code: string; constraint: string | null; column: string | null } | null {
  if (typeof error !== 'object' || error === null) return null;
  const e = error as { code?: unknown; constraint_name?: unknown; column_name?: unknown };
  if (typeof e.code !== 'string' || !/^[0-9A-Z]{5}$/.test(e.code)) return null;
  return {
    code: e.code,
    constraint: typeof e.constraint_name === 'string' && e.constraint_name !== '' ? e.constraint_name : null,
    column: typeof e.column_name === 'string' && e.column_name !== '' ? e.column_name : null,
  };
}

/** The 4xx for a database refusal a request caused, or null when the error is not one (and must be thrown on). */
export function dbRefusal(error: unknown): DbRefusal | null {
  const pg = pgFields(error);
  if (pg === null) return null;
  const named = pg.constraint === null ? {} : { constraint: pg.constraint };
  switch (pg.code) {
    case '23505': // unique_violation — the same thing written twice at once
      return { status: 409, body: { error: 'conflict', message: 'That was changed at the same moment somewhere else. Read it again and try once more.', ...named } };
    case '23P01': // exclusion_violation — two things that may not overlap (0190: a booked call's slot)
      return { status: 409, body: { error: 'conflict', message: 'That overlaps something already booked. Read it again and pick another.', ...named } };
    case '23503': // foreign_key_violation — it points at something gone
      return { status: 409, body: { error: 'conflict', message: 'That refers to something that is no longer there. Read it again and try once more.', ...named } };
    case '23514': // check_violation
      return { status: 400, body: { error: 'refused', message: pg.constraint === null ? 'A value was refused by one of the rules it must meet.' : `A value was refused by the rule ${pg.constraint}.`, ...named } };
    case '23502': // not_null_violation
      return { status: 400, body: { error: 'refused', message: pg.column === null ? 'A value that is required is missing.' : `${pg.column} is required.` } };
    case '22P02': // invalid_text_representation — e.g. "abc"::uuid from a URL
      return { status: 400, body: { error: 'invalid_value', message: 'A value is not in the form it must be (an id, a number or a date).' } };
    case '22001': // string_data_right_truncation
      return { status: 400, body: { error: 'invalid_value', message: 'A value is longer than is allowed.' } };
    case '22003': // numeric_value_out_of_range
      return { status: 400, body: { error: 'invalid_value', message: 'A number is outside the range that can be kept.' } };
    case '22007': // invalid_datetime_format
    case '22008': // datetime_field_overflow
      return { status: 400, body: { error: 'invalid_value', message: 'A date or time is not a real one.' } };
    case '22021': // character_not_in_repertoire — U+0000 in text
    case '22P05': // untranslatable_character — U+0000 in jsonb
      return { status: 400, body: { error: 'invalid_value', message: 'Some text holds a character that cannot be kept (a NUL).' } };
    default:
      return null;
  }
}
