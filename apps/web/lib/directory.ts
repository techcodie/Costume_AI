/** Client Directory, Vendor Directory and My Contacts: the shapes, and the pure work of filtering and importing. */

export type Category = 'client' | 'vendor' | 'own';

export interface Contact {
  id: string;
  category: Category;
  name: string;
  type: string | null;
  segment: string | null;
  location: string | null;
  teamSize: string | null;
  description: string | null;
  response: string | null;
  orderValue: string | null;
  phone: string | null;
  company: string | null;
  email: string | null;
  linkedin: string | null;
  instagram: string | null;
  facebook: string | null;
  youtube: string | null;
  indiamart: string | null;
  tags: string[];
  saved: boolean;
}

export const CATEGORY_NAME: Record<Category, string> = { client: 'Client Directory', vendor: 'Vendor Directory', own: 'My Contacts' };
export const TYPES: Record<Category, readonly string[]> = {
  client: ['Production House', 'Boutique', 'Retail Chain', 'Costume Department', 'Stylist', 'Wedding Planner', 'Distributor', 'Individual Buyer'],
  vendor: ['Manufacturer', 'Supplier', 'Wholesaler', 'Artisan Studio', 'Printer', 'Embroidery Studio', 'Trader'],
  own: ['Contact'],
};
export const SEGMENTS = ['Textiles', 'Garments', 'Costumes', 'Printing', 'Embroidery', 'Accessories', 'Styling', 'Footwear', 'Jewellery', 'Other'] as const;
export const SOCIALS = [
  { key: 'linkedin', label: 'LinkedIn' }, { key: 'instagram', label: 'Instagram' }, { key: 'facebook', label: 'Facebook' },
  { key: 'youtube', label: 'YouTube' }, { key: 'indiamart', label: 'IndiaMART' },
] as const;

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0)).join('').toUpperCase() || '--';
}

/** A link typed without its scheme is made https, which is the only scheme stored. */
export function httpsLink(typed: string): string {
  const t = typed.trim();
  return t === '' ? '' : `https://${t.replace(/^[a-z]+:\/\//i, '')}`;
}

export function matching(list: readonly Contact[], query: string, type: string): Contact[] {
  const q = query.trim().toLowerCase();
  return list.filter((c) => (type === '' || c.type === type) && (q === ''
    || [c.name, c.type, c.segment, c.location, c.description, c.company, c.phone, c.email, ...c.tags].join(' ').toLowerCase().includes(q)));
}

const escapeCard = (v: string): string => v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[;,]/g, '\\$&');

export function vcard(list: readonly Contact[]): string {
  return list.map((c) => ['BEGIN:VCARD', 'VERSION:3.0', `FN:${escapeCard(c.name)}`,
    ...(c.company === null ? [] : [`ORG:${escapeCard(c.company)}`]),
    ...(c.phone === null ? [] : [`TEL:${escapeCard(c.phone)}`]),
    ...(c.email === null ? [] : [`EMAIL:${c.email}`]),
    'END:VCARD'].join('\r\n')).join('\r\n');
}

export interface Imported { name: string; phone?: string; email?: string; company?: string; location?: string }

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** One row, cut to what the table holds; a row with no name is dropped, and an address that is not one is left out. */
function tidy(row: Record<string, string>): Imported | null {
  const cut = (v: string | undefined, n: number): string => (v ?? '').trim().slice(0, n).trim();
  const name = cut(row['name'], 120);
  if (name === '') return null;
  const out: Imported = { name };
  const phone = cut(row['phone'], 60), email = cut(row['email'], 200), company = cut(row['company'], 120), location = cut(row['location'], 120);
  if (phone !== '') out.phone = phone;
  if (EMAIL.test(email)) out.email = email;
  if (company !== '') out.company = company;
  if (location !== '') out.location = location;
  return out;
}

function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch === '"' && text.charAt(i + 1) === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length > 0) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const COLUMN: Record<string, RegExp> = {
  name: /^(full ?)?name$|^contact( name)?$/i, phone: /phone|mobile|number/i, email: /e-?mail/i,
  company: /company|organi[sz]ation/i, location: /city|location|address/i,
};

/** A phone book, as a vCard file or a CSV whose first line names its columns. */
export function parseContacts(text: string): Imported[] {
  const clean = text.replace(/^\uFEFF/, '');
  if (/BEGIN:VCARD/i.test(clean)) {
    const unfolded = clean.replace(/\r?\n[ \t]/g, '');
    return unfolded.split(/END:VCARD/i).map((card) => {
      const get = (k: string): string => (new RegExp(`^(?:item\\d+\\.)?${k}(?:;[^:\\n]*)?:(.*)$`, 'im').exec(card)?.[1] ?? '')
        .replace(/\\n/gi, ' ').replace(/\\([;,\\])/g, '$1').trim();
      return tidy({ name: get('FN'), phone: get('TEL'), email: get('EMAIL'), company: get('ORG').split(';')[0] ?? '' });
    }).filter((r): r is Imported => r !== null);
  }
  const [head, ...rows] = csvRows(clean);
  if (head === undefined) return [];
  const at = new Map<string, number>();
  for (const [key, pattern] of Object.entries(COLUMN)) {
    const i = head.findIndex((h) => pattern.test(h.trim()));
    if (i >= 0) at.set(key, i);
  }
  if (!at.has('name')) return [];
  return rows.map((r) => tidy(Object.fromEntries([...at].map(([key, i]) => [key, r[i] ?? '']))))
    .filter((r): r is Imported => r !== null);
}
