/**
 * KEPT RECORDS: THE SCREEN'S SHAPE IN, THE SCREEN'S SHAPE OUT — Update 5.
 *
 * Shared by a production's records (Prompt 3) and the organisation's
 * knowledge (Prompt 4). The screens keep strings ("" for not set, rupees as
 * typed). A field spec converts one kept field to its column and back: blank
 * becomes NULL, rupees become paise, a date must be YYYY-MM-DD, a scene must
 * be a derived key, a file or a character must be readable in this
 * organisation (a foreign key alone would accept another organisation's id —
 * FK checks do not pass through RLS). Anything that will not convert is
 * refused with the field's name and the reason.
 */
import type { OrgTx } from './org-context.js';
import type { Storage } from './storage.js';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SCENE_KEY = /^(p|m|a):[0-9a-z]+$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MAX_ITEMS = 500;
const TERM_KEY = /^(s:[a-z0-9-]{1,80}|o:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

type FileKind = 'picture' | 'audio' | 'video' | 'document';

export type Kind =
  | { kind: 'text'; max: number; required?: boolean; pattern?: RegExp; says?: string }
  | { kind: 'int'; min: number; max: number }
  | { kind: 'date' }
  | { kind: 'money' }
  | { kind: 'bool' }
  | { kind: 'enum'; options: readonly string[]; required?: boolean; fallback?: string }
  | { kind: 'scene' }
  | { kind: 'https'; max: number }
  | { kind: 'email' }
  | { kind: 'file'; fileKind: FileKind | readonly FileKind[]; required?: boolean }
  | { kind: 'row'; table: string; noun: string; required?: boolean }
  | { kind: 'num'; min: number; max: number; integer?: boolean; above?: boolean; required?: boolean }
  | { kind: 'link'; max: number }
  | { kind: 'parent'; table: string; noun: string; optional?: boolean; keep?: boolean }
  | { kind: 'termkey' }
  | { kind: 'character' }
  | { kind: 'percent' }
  | { kind: 'sizes' }
  | { kind: 'textlist'; max: number; items: number; joined?: boolean };

export interface Field { key: string; column: string; spec: Kind }

const MERCH_SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;

export class Refused extends Error {}

export const blank = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

/** One field from the screen's shape to its column value. Throws Refused with a sentence. */
export async function toColumn(tx: OrgTx, projectId: string | null, f: Field, raw: unknown): Promise<unknown> {
  const s = f.spec;
  const say = (why: string): never => { throw new Refused(`${f.key} ${why}`); };
  switch (s.kind) {
    case 'text': {
      if (blank(raw)) return s.required === true ? say('is required') : null;
      if (typeof raw !== 'string') return say('must be text');
      const v = raw.trim();
      if (s.pattern !== undefined && !s.pattern.test(v)) return say(s.says ?? 'is not in the right form');
      return v.length > s.max ? say(`must be ${s.max} characters or fewer`) : v;
    }
    case 'int': {
      if (blank(raw)) return null;
      const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
      if (!Number.isInteger(n)) return say('must be a whole number');
      return n < s.min || n > s.max ? say(`must be between ${s.min} and ${s.max}`) : n;
    }
    case 'date':
      if (blank(raw)) return null;
      if (typeof raw !== 'string' || !DAY.test(raw.trim()) || Number.isNaN(Date.parse(raw.trim()))) return say('must be a date (YYYY-MM-DD)');
      return raw.trim();
    case 'money': {
      if (blank(raw)) return null;
      const n = Number(String(raw).replace(/[,\s₹]/g, ''));
      if (!Number.isFinite(n) || n < 0) return say('must be an amount of zero or more');
      return Math.round(n * 100);
    }
    case 'bool':
      return raw === true;
    case 'enum':
      if (blank(raw)) return s.required === true ? (s.fallback ?? say('is required')) : null;
      return typeof raw === 'string' && s.options.includes(raw) ? raw : say(`must be one of ${s.options.join(', ')}`);
    case 'scene':
      if (blank(raw)) return null;
      return typeof raw === 'string' && SCENE_KEY.test(raw) ? raw : say('must name a scene of the breakdown');
    case 'https':
      if (blank(raw)) return null;
      if (typeof raw !== 'string' || !/^https:\/\/\S+$/.test(raw.trim())) return say('must be an https:// link');
      return raw.trim().length > s.max ? say(`must be ${s.max} characters or fewer`) : raw.trim();
    case 'email':
      if (blank(raw)) return null;
      return typeof raw === 'string' && EMAIL.test(raw.trim()) && raw.trim().length <= 200 ? raw.trim() : say('must be an email address');
    case 'file': {
      if (blank(raw)) return s.required === true ? say('is required') : null;
      if (typeof raw !== 'string' || !UUID.test(raw)) return say('must be an uploaded file');
      const [row] = await tx<{ kind: string }[]>`select kind from org_files where id = ${raw}::uuid`;
      if (row === undefined) return say('names a file that is not in this studio');
      const kinds: readonly string[] = typeof s.fileKind === 'string' ? [s.fileKind] : s.fileKind;
      return kinds.includes(row.kind) ? raw : say(`must be a ${kinds.join(' or a ')} file`);
    }
    case 'character': {
      if (blank(raw)) return null;
      if (projectId === null) return say('cannot name a character outside a production');
      if (typeof raw !== 'string' || !UUID.test(raw)) return say('must name a character');
      const [row] = await tx<{ id: string }[]>`select id from characters where id = ${raw}::uuid and project_id = ${projectId}::uuid`;
      return row === undefined ? say('names a character that is not in this production') : raw;
    }
    case 'link':
      if (blank(raw)) return null;
      if (typeof raw !== 'string' || !/^https?:\/\/\S+$/.test(raw.trim())) return say('must be a web link (http:// or https://)');
      return raw.trim().length > s.max ? say(`must be ${s.max} characters or fewer`) : raw.trim();
    case 'row': {
      if (blank(raw)) return s.required === true ? say(`must name a ${s.noun}`) : null;
      if (typeof raw !== 'string' || !UUID.test(raw)) return say(`must name a ${s.noun}`);
      const [row] = await tx.unsafe<{ id: string }[]>(`select id from ${s.table} where id = $1::uuid`, [raw]);
      return row === undefined ? say(`names a ${s.noun} that is not in this studio`) : raw;
    }
    case 'num': {
      if (blank(raw)) return s.required === true ? say('is required') : null;
      const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
      if (!Number.isFinite(n) || (s.integer === true && !Number.isInteger(n))) return say(s.integer === true ? 'must be a whole number' : 'must be a number');
      const low = s.above === true ? n <= s.min : n < s.min;
      return low || n > s.max ? say(`must be ${s.above === true ? 'more than' : 'at least'} ${s.min} and at most ${s.max}`) : n;
    }
    case 'parent': {
      // The kept shape names its parent by the parent's client id; the column holds the parent's row id.
      if (blank(raw) && s.optional === true) return null;
      if (blank(raw) || typeof raw !== 'string') return say(`must name its ${s.noun}`);
      const [row] = await tx.unsafe<{ id: string }[]>(`select id from ${s.table} where client_id = $1`, [raw]);
      return row === undefined ? say(`names a ${s.noun} that is not in this studio`) : row.id;
    }
    case 'termkey': {
      if (typeof raw !== 'string' || !TERM_KEY.test(raw)) return say('must name a glossary term (s:<starter> or o:<own term id>)');
      if (raw.startsWith('o:')) {
        const [row] = await tx<{ id: string }[]>`select id from glossary_terms where client_id = ${raw.slice(2)}`;
        if (row === undefined) return say('names a term that is not in this studio’s glossary');
      }
      return raw;
    }
    case 'percent': {
      if (blank(raw)) return null;
      const n = Number(String(raw).trim());
      return Number.isFinite(n) && n >= 0 && n <= 28 ? n : say('must be a GST rate between 0 and 28');
    }
    case 'sizes': {
      const out: Record<string, number> = {};
      const given = (raw ?? {}) as Record<string, unknown>;
      if (typeof given !== 'object' || Array.isArray(given)) return say('must give pieces per size');
      for (const size of MERCH_SIZES) {
        const v = given[size];
        if (blank(v)) continue;
        const n = Number(String(v).trim());
        if (!Number.isInteger(n) || n < 0) say(`for ${size} must be a whole number of pieces`);
        out[size] = n;
      }
      return out;
    }
    case 'textlist': {
      if (blank(raw)) return [];
      const list = Array.isArray(raw) ? raw : String(raw).split(',');
      const items = list.map((x) => String(x).trim()).filter((x) => x !== '');
      if (items.length > s.items) return say(`can hold up to ${s.items} names`);
      if (items.some((x) => x.length > s.max)) return say(`names must be ${s.max} characters or fewer`);
      return items;
    }
  }
}

/** One column value back to the screen's shape. */
export function toKept(f: Field, v: unknown): unknown {
  switch (f.spec.kind) {
    case 'money': return v === null || v === undefined ? '' : String(Number(v) / 100);
    case 'num': return v === null || v === undefined ? null : Number(v);
    case 'int': case 'percent': return v === null || v === undefined ? '' : String(Number(v));
    case 'bool': return v === true;
    case 'date': return v === null || v === undefined ? '' : (v instanceof Date ? isoDay(v) : String(v).slice(0, 10));
    case 'sizes': {
      const got = (v ?? {}) as Record<string, number>;
      return Object.fromEntries(MERCH_SIZES.map((size) => [size, got[size] === undefined ? '' : String(got[size])]));
    }
    case 'textlist': {
      const list = Array.isArray(v) ? v as string[] : [];
      return f.spec.joined === true ? list.join(', ') : list;
    }
    case 'enum':
      return v ?? '';
    default: return v ?? '';
  }
}

function isoDay(d: Date): string {
  // postgres.js reads a `date` as UTC midnight; its UTC parts are the day that was stored, in any time zone.
  return d.toISOString().slice(0, 10);
}

/** Files a row owned, deleted with it (A.7): only those no other row still names. */
export async function dropFiles(tx: OrgTx, storage: Storage, fileIds: string[]): Promise<void> {
  for (const id of fileIds) {
    const [f] = await tx<{ storage_key: string }[]>`delete from org_files where id = ${id}::uuid returning storage_key`;
    if (f === undefined) continue;
    const [others] = await tx<{ n: number }[]>`select count(*)::int as n from org_files where storage_key = ${f.storage_key}`;
    if ((others?.n ?? 0) === 0) await storage.delete(f.storage_key);
  }
}

