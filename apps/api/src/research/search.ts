/**
 * COSTUME AI RESEARCH'S SEARCH, ON THE SERVER — Update 5, Prompt 10a.
 *
 * A question's words matched against what the team keeps: its own glossary
 * terms and the 43 starter terms, the knowledge base, saved links, the
 * person's OWN research notes (they are private to their author, as
 * everywhere else), the inspiration board and every production's glossary.
 *
 * ── THE WORDS ARE THE PAGE'S, UNCHANGED ──
 *
 * `wordsOf` is the browser matcher's rule, moved here: four letters or more,
 * common words left out, a final "s" dropped from a word of five letters or
 * more. Each word becomes a PREFIX query, so "saree" finds "sarees" as the
 * old containment match did, and the words are OR'd: a source matching more
 * of them ranks higher.
 *
 * ── RANKED BY THE TEXT, THEN BY THE SOURCE'S OWN ORDER ──
 *
 * `ts_rank` first; ties keep each source's own order (its kind, then its
 * position or date, then its id). Never by where a row happened to come back.
 *
 * Every table's document is `app.research_doc(...)` with the same arguments
 * its GIN index was built on (0127), so the index and the query agree.
 */
import type { Membership, OrgTx } from '../org-context.js';
import { STARTER_TERMS } from '../knowledge/starter-terms.js';

export type ResearchKind = 'Glossary' | 'Knowledge base' | 'Saved link' | 'Research note' | 'Inspiration' | 'Production glossary'
  /* The research box's own (sources.ts): a file attached to the question, a book on the shelf, a kept YouTube transcript, the web. */
  | 'Attachment' | 'Book' | 'YouTube transcript' | 'Web';

export interface ResearchHit {
  kind: ResearchKind;
  /** Stable across visits: the kind and the item's own id or key, as the page has always keyed them. */
  id: string;
  title: string;
  excerpt: string;
  /** Where it lives in the app, or the outside link it saved. */
  href: string;
  /** How many of the question's words it holds. */
  hits: number;
  /** The whole text a model would be given (cut to length there, not here). */
  text: string;
}

/**
 * Words of four letters or more that name nothing. The design matched every
 * word over three letters, so "what" and "with" matched nearly every glossary
 * term; these are left out of the match. (Moved from apps/web/lib/research.ts.)
 */
const COMMON = new Set([
  'what', 'which', 'when', 'where', 'while', 'whom', 'whose', 'with', 'within', 'without', 'from', 'that', 'this',
  'these', 'those', 'there', 'their', 'theirs', 'they', 'them', 'then', 'than', 'have', 'having', 'does', 'doing',
  'done', 'were', 'been', 'being', 'about', 'into', 'onto', 'upon', 'over', 'under', 'would', 'could', 'should',
  'will', 'shall', 'your', 'yours', 'ours', 'some', 'such', 'very', 'also', 'just', 'more', 'most', 'much', 'many',
  'each', 'like', 'want', 'need', 'know', 'tell', 'show', 'give', 'please', 'other', 'another', 'only', 'even',
  'here', 'because', 'before', 'after', 'again', 'same',
]);

/** At most this many words go into one query: a pasted paragraph is not a question. */
const MAX_WORDS = 24;

/** The words of a question worth matching, each once. */
export function wordsOf(question: string): string[] {
  const words = question.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4 && !COMMON.has(w))
    .map((w) => (w.length >= 5 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
  return [...new Set(words)].slice(0, MAX_WORDS);
}

/**
 * The tsquery: each word as a prefix, OR'd. Safe to build as text because a
 * word holds only letters and digits — the split above removed everything the
 * query syntax gives meaning to.
 */
export function tsQueryFor(words: readonly string[]): string | null {
  return words.length === 0 ? null : words.map((w) => `${w}:*`).join(' | ');
}

const glossaryHref = (termKey: string): string => `/designer/articles?tab=glossary&term=${encodeURIComponent(termKey)}`;

function excerptOf(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 260 ? `${t.slice(0, 260)}…` : t;
}

/** The kinds this file's search reads from the library itself. */
type LibraryKind = Exclude<ResearchKind, 'Attachment' | 'Book' | 'YouTube transcript' | 'Web'>;

interface Row {
  kind: LibraryKind; ref: string; ref2: string | null; title: string; text: string; url: string | null;
  rank: number; hits: number; kind_order: number; ord1: number; ord2: Date | string | null;
}

/**
 * Everything that matches, best first. `limit` bounds what comes back; the
 * answer takes its twelve from the top of this.
 */
export async function searchLibrary(tx: OrgTx, membership: Membership, question: string, limit = 200): Promise<{ words: string[]; hits: ResearchHit[] }> {
  const words = wordsOf(question);
  const query = tsQueryFor(words);
  if (query === null) return { words, hits: [] };
  const starters = STARTER_TERMS.map((t, i) => ({ key: t.key, term: t.term, definition: t.definition, on_set: t.onSet, detail: t.detail, ord: i }));
  const rows = await tx<Row[]>`
    with q as (select to_tsquery('simple', ${query}) as query, ${words}::text[] as words)
    select * from (
      select 'Glossary' as kind, 's:' || t.key as ref, null as ref2, t.term as title,
             t.definition || ' ' || t.on_set || ' ' || t.detail as text, null as url,
             ts_rank(app.research_doc(t.term, t.definition, t.on_set || ' ' || t.detail, NULL::text[]), q.query) as rank,
             (select count(*)::int from unnest(q.words) w where app.research_doc(t.term, t.definition, t.on_set || ' ' || t.detail, NULL::text[]) @@ to_tsquery('simple', w || ':*')) as hits,
             1 as kind_order, t.ord as ord1, null::timestamptz as ord2
        from jsonb_to_recordset(${tx.json(starters)}::jsonb) as t(key text, term text, definition text, on_set text, detail text, ord int), q
        where app.research_doc(t.term, t.definition, t.on_set || ' ' || t.detail, NULL::text[]) @@ q.query
      union all
      select 'Glossary', 'o:' || g.client_id, null, g.term, coalesce(g.definition, '') || ' ' || coalesce(g.on_set, ''), null,
             ts_rank(app.research_doc(g.term, g.definition, g.on_set, NULL::text[]), q.query),
             (select count(*)::int from unnest(q.words) w where app.research_doc(g.term, g.definition, g.on_set, NULL::text[]) @@ to_tsquery('simple', w || ':*')),
             2, g.position, g.created_at
        from glossary_terms g, q
        where app.research_doc(g.term, g.definition, g.on_set, NULL::text[]) @@ q.query
      union all
      select 'Knowledge base', a.client_id, f.client_id, a.title, coalesce(a.body, '') || ' ' || array_to_string(a.tags, ' '), null,
             ts_rank(app.research_doc(a.title, a.body, NULL::text, a.tags), q.query),
             (select count(*)::int from unnest(q.words) w where app.research_doc(a.title, a.body, NULL::text, a.tags) @@ to_tsquery('simple', w || ':*')),
             3, a.position, a.created_at
        from kb_articles a join kb_folders f on f.id = a.folder_id, q
        where app.research_doc(a.title, a.body, NULL::text, a.tags) @@ q.query
      union all
      select 'Saved link', s.id::text, null, s.title, concat_ws(' ', s.note, s.publisher, array_to_string(s.tags, ' ')), s.url,
             ts_rank(app.research_doc(s.title, s.note, s.publisher, s.tags), q.query),
             (select count(*)::int from unnest(q.words) w where app.research_doc(s.title, s.note, s.publisher, s.tags) @@ to_tsquery('simple', w || ':*')),
             4, 0, s.created_at
        from saved_articles s, q
        where app.research_doc(s.title, s.note, s.publisher, s.tags) @@ q.query
      union all
      select 'Research note', n.id::text, null, n.title, coalesce(n.body, '') || ' ' || array_to_string(n.tags, ' '), null,
             ts_rank(app.research_doc(n.title, n.body, NULL::text, n.tags), q.query),
             (select count(*)::int from unnest(q.words) w where app.research_doc(n.title, n.body, NULL::text, n.tags) @@ to_tsquery('simple', w || ':*')),
             5, 0, n.created_at
        from research_notes n, q
        where n.created_by = ${membership.userId}::uuid
          and app.research_doc(n.title, n.body, NULL::text, n.tags) @@ q.query
      union all
      select 'Inspiration', i.client_id, null, coalesce(i.caption, i.url, 'Inspiration'), i.category, i.url,
             ts_rank(app.research_doc(i.caption, i.category, NULL::text, NULL::text[]), q.query),
             (select count(*)::int from unnest(q.words) w where app.research_doc(i.caption, i.category, NULL::text, NULL::text[]) @@ to_tsquery('simple', w || ':*')),
             6, i.position, i.created_at
        from inspiration_items i, q
        where app.research_doc(i.caption, i.category, NULL::text, NULL::text[]) @@ q.query
      union all
      select 'Production glossary', pt.client_id, pt.project_id::text, pt.word || ' (' || p.title || ')', coalesce(pt.meaning, ''), null,
             ts_rank(app.research_doc(pt.word, pt.meaning, NULL::text, NULL::text[]), q.query),
             (select count(*)::int from unnest(q.words) w where app.research_doc(pt.word, pt.meaning, NULL::text, NULL::text[]) @@ to_tsquery('simple', w || ':*')),
             7, pt.position, pt.created_at
        from project_terms pt join projects p on p.id = pt.project_id, q
        where app.research_doc(pt.word, pt.meaning, NULL::text, NULL::text[]) @@ q.query
    ) s
    order by rank desc, kind_order, ord1, ord2 nulls first, ref
    limit ${limit}`;
  return { words, hits: rows.map(toHit) };
}

function toHit(r: Row): ResearchHit {
  const text = r.text.trim();
  const base = { kind: r.kind, title: r.title, excerpt: excerptOf(text), hits: r.hits, text };
  switch (r.kind) {
    case 'Glossary':
      return { ...base, id: `g:${r.ref}`, href: glossaryHref(r.ref) };
    case 'Knowledge base':
      return { ...base, id: `kb:${r.ref}`, href: `/designer/articles?folder=${encodeURIComponent(r.ref2 ?? '')}&article=${encodeURIComponent(r.ref)}` };
    case 'Saved link':
      return { ...base, id: `link:${r.ref}`, href: r.url ?? '/designer/articles?tab=links' };
    case 'Research note':
      return { ...base, id: `note:${r.ref}`, href: '/designer/research' };
    case 'Inspiration':
      return { ...base, id: `insp:${r.ref}`, href: r.url ?? '/content?tab=inspiration' };
    case 'Production glossary':
      return { ...base, id: `term:${r.ref2 ?? ''}:${r.ref}`, href: `/projects/${encodeURIComponent(r.ref2 ?? '')}/glossary` };
  }
}
