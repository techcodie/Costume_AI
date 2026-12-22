/**
 * A VISITOR'S FILE, READ IN THE BACKGROUND (0244) — in this process, one file at a time, as the transcription
 * runner does: live has no queue server, and one at a time keeps a small server answering questions while a
 * 1,000-page book is read.
 *
 *   1. The file's bytes are read from storage (the browser put them there; this process never received them).
 *   2. Its pages are read one by one — a PDF's text layer, a Word file's page breaks, a text file's form feeds — and
 *      its progress ("page 340 of 1000") is written about once a second, for the corner to show.
 *   3. Its running headers and footers are left out, its pages cut into passages with their page numbers, and the
 *      passages written in batches. Only then is it ready, so a search never sees half a book.
 *
 * Every failure ends as a file that says why, in the visitor's words. A server that stops mid-read leaves the file
 * 'reading'; the next boot reads it again from the start (`resume`), clearing what the first start wrote.
 */
import type postgres from 'postgres';

import { DOCX_TYPE, ExtractTimeout, extractPdfPages, extractText, toPassages, zipEntry } from '../research/extract.js';
import type { Storage } from '../storage.js';
import { pagePassages } from './chats.js';
import { clean, docxPages, NO_TEXT, NOT_UTF8, txtPages, UNREADABLE } from './files.js';
import { dropFurniture, dropRepeats } from './furniture.js';

export type ChatFileKind = 'pdf' | 'word' | 'txt';
export interface ReadJob { id: string; kind: ChatFileKind; storageKey: string }

/** A big book may take minutes: the reader gives up after fifteen. */
const READ_TIME_MS = 15 * 60_000;
const BATCH = 500;
const DOCX_XML_MAX = 200 * 1024 * 1024;

export const SCANNED = 'No text could be read from this file. Scanned pages and photos can\'t be read yet.';
export const MISSING = 'The file did not arrive. Add it again.';
export const TOO_SLOW = 'This file took too long to read. Try a smaller file.';
export const BROKEN = 'This file could not be read. Add it again, or save it again from its own program.';

export interface ChatReader {
  read(job: ReadJob): void;
  /** Files a stopped server left 'reading', read again. */
  resume(): Promise<number>;
  /** Resolves when every file queued so far is read (tests, and shutdown). */
  idle(): Promise<void>;
  stop(): Promise<void>;
}

class Failed extends Error {}

export function createChatReader(options: { sql: postgres.Sql; storage: Storage; log: (line: string) => void }): ChatReader {
  const { sql, storage, log } = options;
  const queue: ReadJob[] = [];
  const queued = new Set<string>();
  let running: Promise<void> | null = null;
  let stopped = false;

  const mark = async (id: string, status: 'reading' | 'ready' | 'failed', done: number, total: number | null, passages: number, reason: string | null): Promise<void> => {
    await sql`select app.assistant_chat_file_mark(${id}::uuid, ${status}::text, ${done}::integer, ${total}::integer, ${passages}::integer, ${reason}::text)`;
  };

  /** The file's pages, from the first; progress is written as a PDF's pages are read. */
  async function pagesOf(job: ReadJob, bytes: Uint8Array): Promise<string[]> {
    if (job.kind === 'txt') {
      try {
        return txtPages(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      } catch {
        throw new Failed(NOT_UTF8);
      }
    }
    if (job.kind === 'word') {
      const got = await extractText(bytes, DOCX_TYPE, READ_TIME_MS);
      if (got.state === 'no_text') throw new Failed(NO_TEXT);
      if (got.state === 'unreadable') throw new Failed(UNREADABLE);
      const xml = zipEntry(bytes, 'word/document.xml', DOCX_XML_MAX);
      if (xml === null) throw new Failed(BROKEN);
      return docxPages(new TextDecoder('utf-8').decode(xml));
    }
    let seen = { done: 0, total: 0 };
    let written = { done: -1, total: -1 };
    const flush = async (): Promise<void> => {
      if (seen.done === written.done && seen.total === written.total) return;
      written = seen;
      await mark(job.id, 'reading', seen.done, seen.total, 0, null);
    };
    const timer = setInterval(() => { void flush().catch(() => undefined); }, 1000);
    try {
      const got = await extractPdfPages(bytes, READ_TIME_MS, (done, total) => { seen = { done, total }; });
      if (got.state === 'no_text') throw new Failed(SCANNED);
      if (got.state === 'unreadable') throw new Failed(UNREADABLE);
      // Pages are read 1 to n in order; a gap would put every passage after it on the wrong page, confidently.
      if (got.pages.some((p, i) => p.pageNo !== i + 1)) throw new Error('impossible: a PDF was read with a page missing or out of order');
      return got.pages.map((p) => p.text);
    } finally {
      clearInterval(timer);
    }
  }

  async function run(job: ReadJob): Promise<void> {
    await mark(job.id, 'reading', 0, null, 0, null);
    await sql`select app.assistant_chat_chunks_clear(${job.id}::uuid)`;
    let bytes: Uint8Array;
    try {
      bytes = await storage.get(job.storageKey);
    } catch {
      throw new Failed(MISSING);
    }
    const pages = await pagesOf(job, bytes);
    const total = pages.length;
    const furnished = dropFurniture(pages.map(clean));
    // A PDF's lines end where the page ran out of width: run together first (as the library's reader does), then cut.
    const bodies = job.kind === 'pdf' ? furnished.pages.map((p) => toPassages(p).join('\n')) : furnished.pages;
    const { kept } = dropRepeats(bodies.flatMap((b, i) => pagePassages(b).map((text) => ({ text, page: i + 1 }))));
    if (kept.length === 0) throw new Failed(job.kind === 'pdf' ? SCANNED : NO_TEXT);
    for (let from = 0; from < kept.length; from += BATCH) {
      const batch = kept.slice(from, from + BATCH);
      await sql`select app.assistant_chat_chunks_put(${job.id}::uuid, ${from}::integer, ${sql.array(batch.map((p) => p.page))}::integer[], ${sql.array(batch.map((p) => p.text))}::text[])`;
    }
    await mark(job.id, 'ready', total, total, kept.length, null);
  }

  async function drain(): Promise<void> {
    for (let job = queue.shift(); job !== undefined && !stopped; job = queue.shift()) {
      try {
        await run(job);
      } catch (error) {
        const reason = error instanceof Failed ? error.message : error instanceof ExtractTimeout ? TOO_SLOW : BROKEN;
        if (!(error instanceof Failed) && !(error instanceof ExtractTimeout)) log(`assistant chat file ${job.id} could not be read: ${String(error)}`);
        await mark(job.id, 'failed', 0, null, 0, reason).catch((e: unknown) => log(`assistant chat file ${job.id}: its failure could not be written: ${String(e)}`));
      } finally {
        queued.delete(job.id);
      }
    }
  }

  const kick = (): void => {
    if (running !== null || stopped) return;
    running = drain().finally(() => { running = null; if (queue.length > 0) kick(); });
  };

  return {
    read(job) {
      if (stopped || queued.has(job.id)) return;
      queued.add(job.id);
      queue.push(job);
      kick();
    },
    async resume() {
      const [row] = await sql<{ v: ReadJob[] }[]>`select app.assistant_chat_files_reading() as v`;
      const jobs = row?.v ?? [];
      for (const j of jobs) this.read(j);
      return jobs.length;
    },
    async idle() {
      while (running !== null) await running;
    },
    async stop() {
      stopped = true;
      queue.length = 0;
      if (running !== null) await running;
    },
  };
}
