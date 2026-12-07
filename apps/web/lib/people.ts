/**
 * SIR'S 7 DECEMBER PEOPLE PAGES — the pure helpers the Discussion room, the
 * Global forum, Tailor Requests and Freelance gigs share (0177). No React.
 *
 * His file draws avatars from a hash of a name, writes times as WhatsApp does
 * ("09:21 PM", "Yesterday", "6 Dec"), and opens WhatsApp with a message ready
 * to send. The same here — except that a WhatsApp link is built only from a
 * number its owner wrote with + or 00, never from a guessed country.
 */

/** His `hs` (Community): a stable number from a string, for an avatar's hue. */
export function hueHash(s: string): number {
  let x = 7;
  for (const c of s) x = (x * 33 + c.charCodeAt(0)) % 100003;
  return x;
}

/** His tailor directory's hash (`h*31>>>0`), for a workshop card's colour. */
export function workshopHash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** Up to two initials, upper case: "Kavya Rao" → "KR". */
export function initialsOf(name: string): string {
  return name.split(/\s+/).filter((w) => w !== '').slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase();
}

/** The first word of a name, for "Kavya: Lunch order closes…". */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** "09:21 PM" — his `tm`: the reader's own clock, as his file asks the browser for it. */
export function clockOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** "Today", "Yesterday", or "Dec 6" — his `dayL`, in the reader's own way of writing a date. */
export function dayOf(iso: string, now: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date(now);
  const yesterday = new Date(now - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "just now", "12 min ago", "3 h ago", "2 days ago" — his `agoT`, from a time. */
export function agoOf(iso: string | null, now: number): string {
  if (iso === null) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const min = Math.max(0, (now - t) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${Math.round(min)} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  const days = Math.round(min / 1440);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** "today" or "3 days ago": how his gig card dates a posting. */
export function postedOf(iso: string | null, now: number): string {
  if (iso === null) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const days = Math.floor((now - t) / 86_400_000);
  return days <= 0 ? 'today' : `${days} day${days === 1 ? '' : 's'} ago`;
}

/**
 * A number WhatsApp can open, or null: written with + or 00, then digits only
 * once spaces, dashes, dots and brackets are dropped — the API's own rule.
 */
export function whatsappNumber(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const compact = raw.trim().replace(/[\s().-]/g, '');
  return /^(\+|00)[1-9][0-9]{6,14}$/.test(compact) ? compact : null;
}

/** https://wa.me/<digits>?text=… for a number that passed `whatsappNumber`, else null. */
export function whatsappLink(raw: string | null | undefined, text: string): string | null {
  const n = whatsappNumber(raw);
  if (n === null) return null;
  const digits = n.startsWith('+') ? n.slice(1) : n.slice(2);
  return `https://wa.me/${digits}${text === '' ? '' : `?text=${encodeURIComponent(text)}`}`;
}

/** "₹14,500" from paise — his `inr`; null when nothing was recorded. */
export function rupees(minor: number | null, currency: string | null = 'INR'): string | null {
  if (minor === null) return null;
  const whole = minor / 100;
  const text = whole.toLocaleString('en-IN', { maximumFractionDigits: whole % 1 === 0 ? 0 : 2 });
  return currency === 'INR' || currency === null ? `₹${text}` : `${currency} ${text}`;
}

/** A forum country's code from a person's place, as the API reads it (0177 `app.forum_online`). */
const COUNTRY_CODES: Readonly<Record<string, string>> = {
  india: 'IN', in: 'IN', 'united states': 'US', 'united states of america': 'US', usa: 'US', us: 'US',
  'united kingdom': 'GB', uk: 'GB', 'great britain': 'GB', england: 'GB', gb: 'GB', france: 'FR', fr: 'FR', italy: 'IT', it: 'IT',
  japan: 'JP', jp: 'JP', 'united arab emirates': 'AE', uae: 'AE', ae: 'AE', germany: 'DE', de: 'DE', spain: 'ES', es: 'ES',
  nigeria: 'NG', ng: 'NG', 'south korea': 'KR', korea: 'KR', 'republic of korea': 'KR', kr: 'KR',
};
export function countryCode(country: string | null | undefined): string | null {
  if (country === null || country === undefined) return null;
  return COUNTRY_CODES[country.trim().toLowerCase()] ?? null;
}

/** His tailor request types, from the app's kinds (0111). */
export const REQUEST_KIND_LABEL: Readonly<Record<string, string>> = {
  manual: 'Request', looks: 'Looks', measurement_guide: 'Measurements', glossary: 'Glossary', moodboard: 'Moodboard',
  pattern: 'Pattern', raw_material: 'Raw material', inventory: 'Inventory', budget: 'Budget', shipment: 'Shipment', proposal: 'Proposal',
};

/** A call to one of the app's proxies: the answer, or the API's own sentence. */
export async function people<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<{ ok: true; value: T } | { ok: false; error: string }> {
  try {
    const r = await fetch(path, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const answer = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: (answer as { error?: string }).error ?? `The studio answered ${r.status}.` };
    return { ok: true, value: answer as T };
  } catch {
    return { ok: false, error: 'The studio could not be reached.' };
  }
}
