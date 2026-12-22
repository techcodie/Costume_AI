/**
 * SIR'S MARKETING (Costume CMS, 14 December: the `mkx*` helpers): the shapes
 * the pages share, his labels, his audience defaults, his CSV reader, and the
 * hand-over between the composer, the templates and the email designer.
 *
 * Everything the pages show comes from 0215's functions
 * (routes/cms-marketing.ts); nothing here is a figure.
 */

/** His audience filter (`mkxA`). `reg` (Registered by) is not kept: who registered an account is not recorded. */
export interface Spec {
  groups: string[]; roles: string[]; cities: string[];
  joined: string; plan: string; sub: string; act: string; kyc: string;
  skip: boolean; tags: string[]; lists: string[];
}

export const specOf = (o: Partial<Spec> = {}): Spec => ({
  groups: ['Users'], roles: [], cities: [], joined: 'any', plan: 'any', sub: 'sub', act: 'any', kyc: 'any', skip: true, tags: [], lists: [], ...o,
});

/** A spec read back from the server, whatever it holds. */
export function asSpec(v: unknown): Spec {
  const o = typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const words = (k: string, d: string[]): string[] => (Array.isArray(o[k]) ? (o[k] as unknown[]).filter((x): x is string => typeof x === 'string') : d);
  const word = (k: string, d: string): string => (typeof o[k] === 'string' ? o[k] as string : d);
  return {
    groups: words('groups', []), roles: words('roles', []), cities: words('cities', []), joined: word('joined', 'any'), plan: word('plan', 'any'),
    sub: word('sub', 'any'), act: word('act', 'any'), kyc: word('kyc', 'any'), skip: o['skip'] !== false, tags: words('tags', []), lists: words('lists', []),
  };
}

/** His groups, less the two that hold no email address here. */
export const GROUPS = ['Users', 'Production houses', 'Tailor workshops', 'Freelancer profiles'] as const;
/** His kinds of user, as app.cms_role_of names them. His "Stylist" signs up as a Freelancer here. */
export const ROLES = ['Costume designer', 'Cast', 'Crew', 'Director', 'Student', 'Tailor', 'Freelancer', 'Production house'] as const;

export type CampaignType = 'newsletter' | 'promo' | 'welcome';
export type Wcat = 'joining' | 'subscribing' | 'paid' | 'non';
export const TY: Record<string, string> = { newsletter: 'Newsletter', promo: 'Promotional offer', welcome: 'Welcome email', whatsapp: 'WhatsApp' };
/** His three welcome emails, and the paid membership's. */
export const WC: Record<Wcat, string> = { joining: 'People joining', subscribing: 'People subscribing', paid: 'People who become paid members', non: 'People not subscribing' };
/** The three that go out by themselves, at their moment. */
export const AUTO: readonly Wcat[] = ['joining', 'subscribing', 'paid'];
export const isAuto = (w: string | null | undefined): boolean => w === 'joining' || w === 'subscribing' || w === 'paid';
export const MOMENT: Record<string, string> = {
  joining: 'Goes to each person the moment they sign up.',
  subscribing: 'Goes to each person the moment they subscribe to the newsletter.',
  paid: 'Goes to the owner of a studio the moment its subscription becomes a paid membership.',
};

/** His audience for each kind (`mkxPre`). */
export function presetOf(type: CampaignType, wcat: Wcat | null): Spec {
  if (type === 'welcome' && wcat === 'non') return specOf({ joined: 'w3', sub: 'non' });
  if (type === 'welcome') return specOf({ joined: 'w1', sub: 'any' });
  return specOf({ sub: 'sub' });
}

export interface Campaign {
  id: string; ref: string; ch: 'email' | 'whatsapp'; type: string; wcat: Wcat | null; name: string;
  subject: string | null; pre: string | null; msg: string | null; picture: string | null; tpl: string | null;
  status: 'Draft' | 'Scheduled' | 'Sent' | 'On' | 'Off'; at: string; count: number; delivered: number; failed: number; messages: number;
  html?: string | null; design?: unknown; audience?: unknown;
}

export interface Template { id: string; name: string; kind: CampaignType; html: string; design: unknown; at: string }
export interface Seg { id: string; name: string; spec: unknown; n: number }
export interface List { id: string; name: string; source: string; at: string; n: number; sample: string[] }
export interface Tag { name: string; n: number }
export interface Audiences { segs: Seg[]; lists: List[]; tags: Tag[]; subscribed: number; notSubscribed: number; unsubscribed: number; imported: number }

/** His sample fill-ins for a preview (`mkxSample`); {uid} is not one: nobody here has such an ID. */
export const sample = (h: string): string => h.replace(/\{name\}/g, 'Aanya').replace(/\{city\}/g, 'Mumbai').replace(/\{unsubscribe\}/g, '#');
/**
 * What an inbox shows of stored HTML: no email client runs a script, so a preview drops <script> blocks and on…=
 * handlers before the sandboxed frame gets it. The sandbox still refuses whatever this misses; this only keeps the
 * refusal from being needed, which the browser reports as a console error on every preview of such a template.
 */
export const previewHtml = (h: string): string => sample(h)
  .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
  /* Inside a tag only, so a sentence such as "an onion = a vegetable" is left whole; after a space or a slash. */
  .replace(/<[a-z][^>]*>/gi, (tag) => tag.replace(/[\s/]on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, ''));

/** His CSV reader (`mkxCsv`): quotes, commas, tabs or semicolons, one row a line. */
export function readCsv(t: string): string[][] {
  const rows: string[][] = [];
  let r: string[] = [];
  let f = '';
  let q = false;
  for (let i = 0; i < t.length; i += 1) {
    const c = t[i] ?? '';
    if (q) {
      if (c === '"' && t[i + 1] === '"') { f += '"'; i += 1; } else if (c === '"') q = false; else f += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t' || c === ';') { r.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i += 1;
      r.push(f); f = '';
      if (r.some((x) => x.trim() !== '')) rows.push(r);
      r = [];
    } else f += c;
  }
  r.push(f);
  if (r.some((x) => x.trim() !== '')) rows.push(r);
  return rows;
}

export interface CsvRow { name: string; email: string; phone: string; city: string }
export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** His `mkxMap`: name, email, phone, city, by heading when the first row has one; the server checks every row again. */
export function mapCsv(text: string): { rows: CsvRow[]; bad: number; dup: number } {
  const rows = readCsv(text);
  if (rows.length === 0) return { rows: [], bad: 0, dup: 0 };
  const h = (rows[0] ?? []).map((x) => x.trim().toLowerCase());
  const hasH = h.some((x) => /mail/.test(x));
  const ix = (k: string): number => h.findIndex((x) => x.includes(k));
  const body = hasH ? rows.slice(1) : rows;
  // Without headings his reader takes email first, while his dialog asks for name first; the first row says which it is.
  const first = rows[0] ?? [];
  const nameFirst = !hasH && !EMAIL.test((first[0] ?? '').trim().toLowerCase()) && EMAIL.test((first[1] ?? '').trim().toLowerCase());
  const ie = hasH ? ix('mail') : nameFirst ? 1 : 0;
  const inm = hasH ? ix('name') : nameFirst ? 0 : 1;
  const ip = hasH ? (ix('phone') >= 0 ? ix('phone') : ix('whats')) : 2;
  const ic = hasH ? ix('city') : 3;
  const seen = new Set<string>();
  const out: CsvRow[] = [];
  let bad = 0;
  let dup = 0;
  const at = (r: string[], i: number): string => (i >= 0 ? (r[i] ?? '').trim() : '');
  for (const r of body) {
    const email = at(r, ie).toLowerCase();
    if (!EMAIL.test(email)) { bad += 1; continue; }
    if (seen.has(email)) { dup += 1; continue; }
    seen.add(email);
    out.push({ name: at(r, inm), email, phone: at(r, ip), city: at(r, ic) });
  }
  return { rows: out, bad, dup };
}

/** A file the browser saves (his `gxFile`). */
export function saveFile(name: string, body: string, type: string): void {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const csvLine = (a: (string | null | undefined)[]): string => a.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',');

/*
 * THE HAND-OVER between pages: "Use" on a template, the email designer's "Use in this email" and "Create a
 * campaign", and the composer's "Open the email designer". One value in this tab's sessionStorage, read once.
 */
export interface ComposeSeed {
  id: string | null; type: CampaignType; wcat: Wcat | null; name: string; subject: string; pre: string;
  html: string; design: unknown; tpl: string | null; audience: Spec;
}
export interface DesignSeed { design: unknown; name: string; tid: string | null; ret: 'composer' | 'tpl'; starter: string | null }
interface Seeds { compose: ComposeSeed; design: DesignSeed }
type Handoff = { [K in keyof Seeds]: { kind: K; seed: Seeds[K] } }[keyof Seeds];
const KEY = 'cms-marketing-handoff';

export function handOver(h: Handoff): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(h)); } catch { /* a private window without storage: the next page starts fresh */ }
}

export function takeHandoff<K extends keyof Seeds>(kind: K): Seeds[K] | null {
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(KEY); } catch { return null; }
  if (raw === null) return null;
  let h: { kind?: unknown; seed?: unknown } | null = null;
  try { h = JSON.parse(raw) as { kind?: unknown; seed?: unknown } | null; } catch { return null; }
  if (h === null || h.kind !== kind || typeof h.seed !== 'object' || h.seed === null) return null;
  sessionStorage.removeItem(KEY);
  return h.seed as Seeds[K];
}

/** The composer as it was when its email designer was opened, for "Use in this email" to come back to. */
const COMPOSER = 'cms-marketing-composer';
export function keepComposer(seed: ComposeSeed): void {
  try { sessionStorage.setItem(COMPOSER, JSON.stringify(seed)); } catch { /* no storage: the designer offers "Create a campaign" instead */ }
}
export function takeComposer(): ComposeSeed | null {
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(COMPOSER); sessionStorage.removeItem(COMPOSER); } catch { return null; }
  if (raw === null) return null;
  try { return JSON.parse(raw) as ComposeSeed; } catch { return null; }
}
