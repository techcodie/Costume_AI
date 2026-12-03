/**
 * WHAT THE RESEARCH BOX HANDS THE RESEARCH PAGE (sir's 30 November file): the
 * question, the files attached to it, a YouTube link, whether to search the
 * books and the web, and the output asked for — carried in the address, so the
 * page asks exactly what the box was given and a reload asks it again.
 *
 *   /research?q=…&att=<doc>,<doc>&yt=<link>&books=1&web=1&out=pdf|word|image
 *
 * No React here: the box, the page and a spec all read it.
 */

/** His YouTube mark's red in the research box (his markup writes it inline). */
export const YOUTUBE_RED = '#e11';

export type ResearchOutput = 'pdf' | 'word' | 'image';
export const RESEARCH_OUTPUTS: readonly ResearchOutput[] = ['pdf', 'word', 'image'];
export const MAX_ATTACHMENTS = 4;

export interface ResearchRequest {
  q: string;
  /** The research documents attached to the question (POST /v1/research/documents). */
  attachments: string[];
  youtube: string | null;
  books: boolean;
  web: boolean;
  out: ResearchOutput | null;
}

export const EMPTY_REQUEST: ResearchRequest = { q: '', attachments: [], youtube: null, books: false, web: false, out: null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The page's address for a request; the bare page when nothing was asked. */
export function researchHref(r: ResearchRequest): string {
  const p = new URLSearchParams();
  const q = r.q.trim();
  if (q !== '') p.set('q', q.slice(0, 500));
  if (r.attachments.length > 0) p.set('att', r.attachments.slice(0, MAX_ATTACHMENTS).join(','));
  if (r.youtube !== null && r.youtube.trim() !== '') p.set('yt', r.youtube.trim());
  if (r.books) p.set('books', '1');
  if (r.web) p.set('web', '1');
  if (r.out !== null) p.set('out', r.out);
  const s = p.toString();
  return s === '' ? '/research' : `/research?${s}`;
}

/** A request from the page's address; anything malformed is left out rather than trusted. */
export function readResearchRequest(params: Readonly<Record<string, string | string[] | undefined>>): ResearchRequest {
  const one = (k: string): string => { const v = params[k]; return typeof v === 'string' ? v : ''; };
  const out = one('out');
  return {
    q: one('q').slice(0, 500),
    attachments: [...new Set(one('att').split(',').filter((x) => UUID.test(x)))].slice(0, MAX_ATTACHMENTS),
    youtube: one('yt').trim() === '' ? null : one('yt').trim().slice(0, 500),
    books: one('books') === '1',
    web: one('web') === '1',
    out: (RESEARCH_OUTPUTS as readonly string[]).includes(out) ? out as ResearchOutput : null,
  };
}

/** The search's query string for a request (the server reads the same names). */
export function searchQuery(r: ResearchRequest): string {
  const p = new URLSearchParams({ q: r.q });
  if (r.books) p.set('books', '1');
  if (r.web) p.set('web', '1');
  if (r.attachments.length > 0) p.set('att', r.attachments.join(','));
  if (r.youtube !== null) p.set('yt', r.youtube);
  return p.toString();
}
