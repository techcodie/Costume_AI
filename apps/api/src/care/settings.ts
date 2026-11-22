/**
 * THE CARE DETAILS — Update 5, Prompt 12 (D19). Four platform settings, seeded
 * by 0129 with preview36's values and edited by platform administrators at
 * /admin/settings:
 *
 *   care.emailSoftware  "Software help"          always set
 *   care.emailDesigner  "Costume designer help"  always set; care messages and
 *                                                call requests are mailed here
 *   care.phone          the phone                NULL until set, and then shown
 *   care.hours          "Customer care · <hours>" always set
 *
 * The checks below are the API's, with a sentence a person can act on. The
 * database's CHECKs (0129) refuse the same values again by name, so a write
 * that skips this file still cannot store an address with no `@` or a phone
 * with no country code.
 */
export const CARE_KEYS = ['care.emailSoftware', 'care.emailDesigner', 'care.phone', 'care.hours'] as const;
export type CareKey = (typeof CARE_KEYS)[number];

export function isCareKey(key: string): key is CareKey {
  return (CARE_KEYS as readonly string[]).includes(key);
}

export interface CareContacts {
  emailSoftware: string;
  emailDesigner: string;
  /** NULL until a platform administrator sets it: the phone row is not shown. */
  phone: string | null;
  hours: string;
}

/** The address care messages and call requests go to (D19's "Costume designer help"). */
export const CARE_MAIL_KEY: CareKey = 'care.emailDesigner';

/**
 * The four values, from the rows that hold them. A missing row, or a value
 * that is not text, is a broken invariant — 0129 seeds every key and its
 * CHECK refuses anything else — and continuing would put no address, or the
 * wrong one, on every page. So it throws.
 */
export function contactsFrom(rows: readonly { key: string; value: unknown }[]): CareContacts {
  const by = new Map(rows.map((r) => [r.key, r.value]));
  const text = (key: CareKey): string => {
    const v = by.get(key);
    if (typeof v !== 'string') throw new Error(`impossible: the platform setting ${key} is ${by.has(key) ? 'not text' : 'missing'} (0129 seeds it; its CHECK requires text)`);
    return v;
  };
  if (!by.has('care.phone')) throw new Error('impossible: the platform setting care.phone is missing (0129 seeds it)');
  const phone = by.get('care.phone');
  if (phone !== null && typeof phone !== 'string') throw new Error('impossible: the platform setting care.phone is neither NULL nor text (its CHECK)');
  return { emailSoftware: text('care.emailSoftware'), emailDesigner: text('care.emailDesigner'), phone, hours: text('care.hours') };
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** A +, the country code first, digits in groups split by one space or hyphen: 0129's CHECK. */
const PHONE = /^\+[0-9]+([ -][0-9]+)*$/;

export const EMAIL_REFUSED = 'Write the whole email address, for example help@costumeai.studio.';
export const PHONE_REFUSED = 'Write the phone number with a + and its country code, 8 to 15 digits, with spaces or hyphens between groups — or leave it empty to hide the phone.';
export const HOURS_REFUSED = 'Write when the team answers, in up to 80 characters.';

/**
 * A value an administrator sent for one key: the value to store, or the
 * sentence that says why not. The phone alone may be cleared (null or empty),
 * which hides its row everywhere.
 */
export function readCareValue(key: CareKey, raw: unknown): { value: string | null } | { error: string } {
  if (key === 'care.phone') {
    if (raw === null || (typeof raw === 'string' && raw.trim() === '')) return { value: null };
    if (typeof raw !== 'string') return { error: PHONE_REFUSED };
    const v = raw.trim().replace(/\s+/g, ' ');
    const digits = v.replace(/[^0-9]/g, '').length;
    if (v.length > 30 || !PHONE.test(v) || digits < 8 || digits > 15) return { error: PHONE_REFUSED };
    return { value: v };
  }
  if (key === 'care.hours') {
    if (typeof raw !== 'string' || raw.trim() === '' || raw.trim().length > 80) return { error: HOURS_REFUSED };
    return { value: raw.trim() };
  }
  if (typeof raw !== 'string') return { error: EMAIL_REFUSED };
  const v = raw.trim();
  if (v.length > 254 || !EMAIL.test(v)) return { error: EMAIL_REFUSED };
  return { value: v };
}
