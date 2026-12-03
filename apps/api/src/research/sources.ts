/**
 * THE RESEARCH BOX'S OTHER SOURCES — what a question can be researched from
 * besides the library (search.ts): its attachments, the studio's books, a
 * YouTube video's kept transcript, and the web.
 *
 * Every one becomes a `ResearchHit` like the library's, with an id that is
 * stable for what it points at, so a source chosen from one search is found
 * again by the answer's own search:
 *
 *   att:<document>:<seq>    a passage of a file attached to the question
 *   book:<document>:<seq>   a passage of a book on the studio's shelf
 *   yt:<transcript>:<n>     a passage of a kept transcript of the video
 *   web:<sha of the link>   a page the web search found (never stored)
 *
 * The order a question's sources come in is: what was attached to it, the
 * video's transcript, the books it asked to search, the web, then the
 * library — the person named the first ones for this question.
 */
import type { NetDeps } from '../moodboards/link-import/net.js';
import type { OrgTx } from '../org-context.js';
import { toPassages } from './extract.js';
import type { ResearchHit } from './search.js';
import { WEB_OFF, searchWeb, type WebSearchConfig } from './web.js';
import { keptTranscripts, oembed } from './youtube.js';
import { youtubeId } from '../routes/community.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_ATTACHMENTS = 4;
/** A question's books: at most this many passages, the closest first. */
const BOOK_PASSAGES = 6;
/** An attachment's passages: at most this many, the closest to the question first. */
const PER_ATTACHMENT = 2;
const TRANSCRIPT_PASSAGES = 2;

export interface ResearchOptions {
  books: boolean;
  web: boolean;
  attachments: string[];
  /** The YouTube link pasted with the question, as pasted. */
  youtube: string | null;
}

export const NO_OPTIONS: ResearchOptions = { books: false, web: false, attachments: [], youtube: null };

/** Read the options from a search's query or an answer's body; a message naming what is wrong otherwise. */
export function readOptions(raw: Record<string, unknown>, from: 'query' | 'body'): ResearchOptions | { error: string } {
  const flag = (v: unknown): boolean | null => {
    if (v === undefined || v === null || v === false || v === '0' || v === '') return false;
    if (v === true || v === '1') return true;
    return null;
  };
  const books = flag(raw['books']);
  const web = flag(raw['web']);
  if (books === null || web === null) return { error: 'books and web are on (1) or off (0)' };
  const att = raw['attachments'] ?? raw['att'];
  let attachments: string[] = [];
  if (att !== undefined && att !== null && att !== '') {
    const list = from === 'query' && typeof att === 'string' ? att.split(',') : att;
    if (!Array.isArray(list) || !list.every((x) => typeof x === 'string' && UUID.test(x))) return { error: 'attachments are the ids of the documents attached' };
    attachments = [...new Set(list as string[])];
    if (attachments.length > MAX_ATTACHMENTS) return { error: `Attach up to ${MAX_ATTACHMENTS} files to one question.` };
  }
  const yt = raw['youtube'] ?? raw['yt'];
  let youtube: string | null = null;
  if (yt !== undefined && yt !== null && yt !== '') {
    if (typeof yt !== 'string' || yt.length > 500 || (youtubeId(yt) ?? null) === null) return { error: 'That is not a YouTube link.' };
    youtube = yt.trim();
  }
  return { books, web, attachments, youtube };
}

export type WebState =
  | { state: 'unasked' }
  | { state: 'not_offered'; message: string }
  | { state: 'ok'; provider: string; count: number }
  | { state: 'failed'; provider: string; message: string };

export interface YouTubeState {
  videoId: string;
  url: string;
  /** YouTube's own title and channel; null when it did not say. */
  title: string | null;
  author: string | null;
  oembed: 'ok' | 'not_found' | 'unavailable';
  transcripts: { id: string; clientId: string; title: string; lines: number }[];
}

export interface Gathered {
  hits: ResearchHit[];
  web: WebState;
  youtube: YouTubeState | null;
  /** The attached documents, as their reading came out — a picture or a scan says it had no text. */
  attachments: { id: string; title: string; textState: string; passages: number }[];
  books: { count: number } | null;
}

interface PassageRow { doc_id: string; title: string; pages_known: boolean; page_no: number | null; seq: number; text: string; hits: number }

const docTitle = (r: PassageRow): string => `${r.title}, ${r.pages_known && r.page_no !== null ? `p. ${r.page_no}` : `part ${r.seq}`}`;
const excerpt = (t: string): string => { const s = t.replace(/\s+/g, ' ').trim(); return s.length > 260 ? `${s.slice(0, 260)}…` : s; };

function passageHit(kind: 'Attachment' | 'Book', prefix: 'att' | 'book', r: PassageRow): ResearchHit {
  return {
    kind, id: `${prefix}:${r.doc_id}:${r.seq}`, title: docTitle(r), excerpt: excerpt(r.text), hits: r.hits, text: r.text,
    href: `/research/documents/${r.doc_id}${r.page_no === null ? '' : `?page=${r.page_no}`}`,
  };
}

/** The books' passages that match the question, the closest first. */
async function bookHits(tx: OrgTx, words: string[], query: string | null): Promise<ResearchHit[]> {
  if (query === null) return [];
  const rows = await tx<PassageRow[]>`
    with q as (select to_tsquery('simple', ${query}) as query, ${words}::text[] as words)
    select d.id as doc_id, d.title, d.pages_known, p.page_no, p.seq, p.text,
           (select count(*)::int from unnest(q.words) w where app.research_doc(NULL::text, p.text, NULL::text, NULL::text[]) @@ to_tsquery('simple', w || ':*')) as hits
      from research_document_passages p join research_documents d on d.id = p.document_id, q
     where d.kind = 'book' and app.research_doc(NULL::text, p.text, NULL::text, NULL::text[]) @@ q.query
     order by ts_rank(app.research_doc(NULL::text, p.text, NULL::text, NULL::text[]), q.query) desc, d.created_at, d.id, p.seq
     limit ${BOOK_PASSAGES}`;
  return rows.map((r) => passageHit('Book', 'book', r));
}

/**
 * Each attached document's passages closest to the question — and its first
 * ones when none matches, because the person attached it to be read.
 */
async function attachmentHits(tx: OrgTx, ids: string[], words: string[], query: string | null): Promise<ResearchHit[]> {
  if (ids.length === 0) return [];
  const rows = await tx<PassageRow[]>`
    with q as (select case when ${query}::text is null then null else to_tsquery('simple', ${query}) end as query, ${words}::text[] as words),
    ranked as (
      select d.id as doc_id, d.title, d.pages_known, p.page_no, p.seq, p.text,
             coalesce(ts_rank(app.research_doc(NULL::text, p.text, NULL::text, NULL::text[]), q.query), 0) as rank,
             (select count(*)::int from unnest(q.words) w where app.research_doc(NULL::text, p.text, NULL::text, NULL::text[]) @@ to_tsquery('simple', w || ':*')) as hits,
             array_position(${ids}::uuid[], d.id) as pos
        from research_document_passages p join research_documents d on d.id = p.document_id, q
       where d.id = any(${ids}::uuid[])
    )
    select doc_id, title, pages_known, page_no, seq, text, hits from (
      select r.*, row_number() over (partition by r.doc_id order by r.rank desc, r.seq) as n from ranked r
    ) x where n <= ${PER_ATTACHMENT}
    order by pos, rank desc, seq`;
  return rows.map((r) => passageHit('Attachment', 'att', r));
}

/** The passages of the video's kept transcripts closest to the question — the first ones when none matches. */
function transcriptHits(state: YouTubeState, kept: { id: string; clientId: string; title: string; lines: string[] }[], words: string[]): ResearchHit[] {
  const out: (ResearchHit & { order: number })[] = [];
  for (const t of kept) {
    toPassages(t.lines.join(' ')).forEach((text, i) => {
      const lower = text.toLowerCase();
      const hits = words.filter((w) => lower.includes(w)).length;
      out.push({
        kind: 'YouTube transcript', id: `yt:${t.id}:${i + 1}`, title: `${state.title ?? t.title} — transcript, part ${i + 1}`,
        excerpt: excerpt(text), hits, text, href: `/transcription?tab=transcripts&transcript=${encodeURIComponent(t.clientId)}`, order: out.length,
      });
    });
  }
  return out.sort((a, b) => b.hits - a.hits || a.order - b.order).slice(0, TRANSCRIPT_PASSAGES).map(({ order: _o, ...h }) => h);
}

export interface SourceDeps { web: WebSearchConfig | null; net: NetDeps }

/** Everything a question's options add, in the order they come first. Attachments that are not this studio's are refused by the caller. */
export async function gatherSources(tx: OrgTx, question: string, words: string[], query: string | null, options: ResearchOptions, deps: SourceDeps): Promise<Gathered> {
  const attachments = options.attachments.length === 0 ? [] : await tx<{ id: string; title: string; text_state: string; passage_count: number }[]>`
    select id, title, text_state, passage_count from research_documents where id = any(${options.attachments}::uuid[])`;
  const attHits = await attachmentHits(tx, attachments.map((a) => a.id), words, query);

  let youtube: YouTubeState | null = null;
  let ytHits: ResearchHit[] = [];
  if (options.youtube !== null) {
    const videoId = youtubeId(options.youtube) ?? '';
    const [meta, kept] = await Promise.all([oembed(videoId, deps.net), keptTranscripts(tx, videoId)]);
    youtube = {
      videoId, url: `https://www.youtube.com/watch?v=${videoId}`,
      title: meta.kind === 'ok' ? meta.info.title : null, author: meta.kind === 'ok' ? meta.info.author : null, oembed: meta.kind,
      transcripts: kept.map((t) => ({ id: t.id, clientId: t.clientId, title: t.title, lines: t.lines.length })),
    };
    ytHits = transcriptHits(youtube, kept, words);
  }

  let books: Gathered['books'] = null;
  let bookList: ResearchHit[] = [];
  if (options.books) {
    const [n] = await tx<{ n: number }[]>`select count(*)::int as n from research_documents where kind = 'book'`;
    books = { count: n?.n ?? 0 };
    bookList = await bookHits(tx, words, query);
  }

  let web: WebState = { state: 'unasked' };
  let webHits: ResearchHit[] = [];
  if (options.web) {
    if (deps.web === null) {
      web = { state: 'not_offered', message: WEB_OFF };
    } else {
      const found = await searchWeb(deps.web, question, deps.net);
      if (found.kind === 'failed') {
        web = { state: 'failed', provider: deps.web.name, message: found.message };
      } else {
        web = { state: 'ok', provider: deps.web.name, count: found.results.length };
        webHits = found.results.map((r) => ({
          kind: 'Web', id: r.id, title: r.title, excerpt: excerpt(r.description), hits: words.filter((w) => `${r.title} ${r.description}`.toLowerCase().includes(w)).length,
          text: `${r.title}. ${r.description}`, href: r.url,
        }));
      }
    }
  }

  return {
    hits: [...attHits, ...ytHits, ...bookList, ...webHits],
    web, youtube, books,
    attachments: attachments
      .sort((a, b) => options.attachments.indexOf(a.id) - options.attachments.indexOf(b.id))
      .map((a) => ({ id: a.id, title: a.title, textState: a.text_state, passages: a.passage_count })),
  };
}
