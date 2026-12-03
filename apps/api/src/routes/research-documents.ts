/**
 * THE RESEARCH BOX'S FILES AND LINKS — "Attach", "Search books" and "YouTube
 * research" (sir's 30 November file; 0156).
 *
 *   GET    /v1/research/capabilities                what the box can do on this server
 *   POST   /v1/research/documents {fileId, kind}    read a kept file's text for research: an attachment, or a book for the shelf
 *   GET    /v1/research/documents?kind=book         the shelf (or the attachments), newest first
 *   GET    /v1/research/documents/:id/open          a 60-second link to the file, and its type
 *   DELETE /v1/research/documents/:id               off the shelf; a book's file goes with it when nothing else uses it
 *   GET    /v1/research/youtube?url=                a video's title and channel, and the transcripts the studio keeps for it
 *
 * A file arrives the way every file does (POST /v1/files/presign, PUT,
 * /confirm, which checks its bytes name its type); this reads what was kept.
 * Its text is read once, here, and what it came to is recorded — a picture or
 * a scan has none, and says so, rather than being described by a model.
 */
import type { FastifyInstance } from 'fastify';

import type { OrgRouteWrapper } from '../app.js';
import type { Membership } from '../org-context.js';
import { DOCX_TYPE, ExtractTimeout, extractText } from '../research/extract.js';
import { MAX_ATTACHMENTS, type SourceDeps } from '../research/sources.js';
import { keptTranscripts, oembed } from '../research/youtube.js';
import type { Storage } from '../storage.js';
import { youtubeId } from './community.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What Attach and the shelf take: sir's "PDF, image, doc". */
export const RESEARCH_TYPES: readonly string[] = ['application/pdf', DOCX_TYPE, 'image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const KINDS = ['attachment', 'book'] as const;
type Kind = (typeof KINDS)[number];
const PASSAGE_BATCH = 500;
/** The most a file read for research may weigh — a document's upload cap (routes/files.ts), checked again before any byte is read. */
export const MAX_RESEARCH_BYTES = 20 * 1024 * 1024;

const READ_ONLY = 'Only the studio’s team adds files for research.';
const writer = (m: Membership): boolean => m.role !== 'viewer' && m.role !== 'guest';
const titleOf = (name: string): string => (name.replace(/\.[A-Za-z0-9]{1,5}$/, '').trim() || name).slice(0, 255);

interface DocRow { id: string; kind: Kind; title: string; content_type: string; pages_known: boolean; passage_count: number; text_state: string; file_id: string; created_at: Date }
const shown = (r: DocRow) => ({
  id: r.id, kind: r.kind, title: r.title, contentType: r.content_type, pagesKnown: r.pages_known,
  passages: r.passage_count, textState: r.text_state, fileId: r.file_id, createdAt: new Date(r.created_at).toISOString(),
});
const DOC_COLUMNS = 'id, kind, title, content_type, pages_known, passage_count, text_state, file_id, created_at';

export function registerResearchDocuments(app: FastifyInstance, orgRoute: OrgRouteWrapper, storage: Storage, deps: SourceDeps): void {
  app.get('/v1/research/capabilities', orgRoute(async ({ tx }) => {
    const [books] = await tx<{ n: number }[]>`select count(*)::int as n from research_documents where kind = 'book'`;
    return {
      web: deps.web === null ? { offered: false, provider: null } : { offered: true, provider: deps.web.name },
      books: { count: books?.n ?? 0 },
      attachments: { max: MAX_ATTACHMENTS, types: RESEARCH_TYPES },
    };
  }));

  app.post('/v1/research/documents', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const body = (request.body ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(body).filter((k) => k !== 'fileId' && k !== 'kind');
    if (unknown.length > 0) return reply.code(400).send({ error: `unknown field(s): ${unknown.join(', ')}` });
    const fileId = body['fileId'];
    const kind = body['kind'];
    if (typeof fileId !== 'string' || !UUID.test(fileId)) return reply.code(400).send({ error: 'fileId must be the id of a kept file' });
    if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) return reply.code(400).send({ error: 'kind must be attachment or book' });
    const [file] = await tx<{ id: string; storage_key: string; content_type: string; original_name: string; byte_size: string | number }[]>`
      select id, storage_key, content_type, original_name, byte_size from org_files where id = ${fileId}::uuid`;
    if (file === undefined) return reply.code(404).send({ error: 'file not found' });
    if (!RESEARCH_TYPES.includes(file.content_type)) return reply.code(400).send({ error: 'Attach a PDF, a Word document (.docx) or a picture.' });
    // Refused by its recorded size before it is fetched: a file kept under another kind's larger cap is not read whole into memory.
    if (Number(file.byte_size) > MAX_RESEARCH_BYTES) {
      return reply.code(413).send({ error: `A file for research may be up to ${MAX_RESEARCH_BYTES / 1024 / 1024} MB.` });
    }
    if (kind === 'book' && !file.content_type.startsWith('application/')) return reply.code(400).send({ error: 'A book is a PDF or a Word document: a picture has no text to search.' });
    // The same file read for the same use is the same document.
    const [had] = await tx<DocRow[]>`select ${tx.unsafe(DOC_COLUMNS)} from research_documents where kind = ${kind} and file_id = ${fileId}::uuid`;
    if (had !== undefined) return reply.code(200).send({ document: shown(had) });

    let read: Awaited<ReturnType<typeof extractText>>;
    try {
      read = await extractText(await storage.get(file.storage_key), file.content_type);
    } catch (error) {
      if (!(error instanceof ExtractTimeout)) throw error;
      return reply.code(422).send({ error: 'This file took too long to read, so nothing was kept. Try a smaller file, or one saved again from its own program.' });
    }
    /* The same file asked for twice at once (a double click): both read it, one inserts, and the other meets
       research_documents_one_per_file. That one is answered with the row the first wrote — the same 200 a later
       ask gets — not a 500. The savepoint keeps the transaction usable after the refusal. */
    let doc: DocRow | undefined;
    try {
      doc = await tx.savepoint(async (sp) => {
        const [row] = await sp<DocRow[]>`
          insert into research_documents (org_id, file_id, kind, title, content_type, pages_known, passage_count, text_state, created_by)
          values (${membership.orgId}, ${fileId}::uuid, ${kind}, ${titleOf(file.original_name)}, ${file.content_type}, ${read.pagesKnown},
                  ${read.passages.length}, ${read.state}, ${membership.userId})
          returning ${sp.unsafe(DOC_COLUMNS)}`;
        return row;
      });
    } catch (error) {
      const pg = error as { code?: string; constraint_name?: string };
      if (pg.code !== '23505' || pg.constraint_name !== 'research_documents_one_per_file') throw error;
      const [first] = await tx<DocRow[]>`select ${tx.unsafe(DOC_COLUMNS)} from research_documents where kind = ${kind} and file_id = ${fileId}::uuid`;
      if (first === undefined) throw new Error('impossible: research_documents_one_per_file refused a row nobody can read');
      return reply.code(200).send({ document: shown(first) });
    }
    if (doc === undefined) throw new Error('research document insert returned no row');
    for (let i = 0; i < read.passages.length; i += PASSAGE_BATCH) {
      const rows = read.passages.slice(i, i + PASSAGE_BATCH).map((p, j) => ({
        org_id: membership.orgId, document_id: doc.id, page_no: p.pageNo, seq: i + j + 1, text: p.text,
      }));
      await tx`insert into research_document_passages ${tx(rows, 'org_id', 'document_id', 'page_no', 'seq', 'text')}`;
    }
    return reply.code(201).send({ document: shown(doc) });
  }));

  app.get('/v1/research/documents', orgRoute(async ({ tx, request, reply }) => {
    const kind = (request.query as { kind?: unknown }).kind;
    if (typeof kind !== 'string' || !(KINDS as readonly string[]).includes(kind)) return reply.code(400).send({ error: 'kind must be attachment or book' });
    const rows = await tx<DocRow[]>`select ${tx.unsafe(DOC_COLUMNS)} from research_documents where kind = ${kind} order by created_at desc, id limit 500`;
    return { documents: rows.map(shown) };
  }));

  app.get('/v1/research/documents/:id/open', orgRoute(async ({ tx, request, reply }) => {
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'document not found' });
    const [row] = await tx<{ storage_key: string; content_type: string; title: string }[]>`
      select f.storage_key, f.content_type, d.title from research_documents d join org_files f on f.id = d.file_id where d.id = ${id}::uuid`;
    if (row === undefined) return reply.code(404).send({ error: 'document not found' });
    const url = storage.presignDownload(row.storage_key, 60);
    return { url: url.url, contentType: row.content_type, title: row.title };
  }));

  app.delete('/v1/research/documents/:id', orgRoute(async ({ tx, membership, request, reply }) => {
    if (!writer(membership)) return reply.code(403).send({ error: READ_ONLY });
    const id = (request.params as { id: string }).id;
    if (!UUID.test(id)) return reply.code(404).send({ error: 'document not found' });
    const [doc] = await tx<{ kind: Kind; file_id: string; storage_key: string }[]>`
      select d.kind, d.file_id, f.storage_key from research_documents d join org_files f on f.id = d.file_id where d.id = ${id}::uuid`;
    if (doc === undefined) return reply.code(404).send({ error: 'document not found' });
    await tx`delete from research_documents where id = ${id}::uuid`;
    // A book's file was kept for the shelf: it goes too, unless it is still read for another use or held by any other record.
    if (doc.kind === 'book') {
      const [still] = await tx<{ n: number }[]>`select count(*)::int as n from research_documents where file_id = ${doc.file_id}::uuid`;
      let removed = false;
      if ((still?.n ?? 0) === 0) {
        try {
          await tx.savepoint(async (sp) => { await sp`delete from org_files where id = ${doc.file_id}::uuid`; });
          removed = true;
        } catch (error) {
          if ((error as { code?: string }).code !== '23503') throw error;
        }
      }
      if (removed) {
        const [others] = await tx<{ n: number }[]>`select count(*)::int as n from org_files where storage_key = ${doc.storage_key}`;
        if ((others?.n ?? 0) === 0) await storage.delete(doc.storage_key);
      }
    }
    return reply.code(204).send(undefined);
  }));

  app.get('/v1/research/youtube', orgRoute(async ({ tx, request, reply }) => {
    const url = (request.query as { url?: unknown }).url;
    const videoId = typeof url === 'string' && url.length <= 500 ? youtubeId(url) ?? null : null;
    if (videoId === null) return reply.code(400).send({ error: 'That is not a YouTube link.' });
    const [meta, kept] = await Promise.all([oembed(videoId, deps.net), keptTranscripts(tx, videoId)]);
    return {
      videoId, url: `https://www.youtube.com/watch?v=${videoId}`,
      title: meta.kind === 'ok' ? meta.info.title : null, author: meta.kind === 'ok' ? meta.info.author : null, oembed: meta.kind,
      transcripts: kept.map((t) => ({ id: t.id, clientId: t.clientId, title: t.title, lines: t.lines.length })),
    };
  }));
}
