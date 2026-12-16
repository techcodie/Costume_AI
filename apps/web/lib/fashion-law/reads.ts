/**
 * THE LAW LIBRARY'S OTHER READS, AND ASKING IT (lib/fashion-law/contract.ts), for the Law library tab and the
 * chapter reader.
 *
 *   readChapter(code)   GET /chapters/:code   one chapter whole, where it sits, and "Check also"
 *   readBook(id)        GET /books/:id        one book whole, for its PDF, Word and HTML
 *   askLibrary(req)     POST /ask             the answer, and who wrote it
 *
 * A chapter and a book are the library's own text, the same for everyone, so a read that came back is kept for the
 * page's life and not asked again. A read or an answer that is not the shape this page reads is a failure, said as
 * one; a refusal carries the server's own words.
 */
import type { AskAnswer, AskRequest, BookRead, ChapterRead } from './contract';
import { LAW_API } from './paths';

export type LawReadResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string; readonly httpStatus: number | null; readonly aborted: boolean };

const UNREACHABLE = 'The law library could not be reached. Check the connection, then try again.';
const UNSHAPED = 'The server’s answer was not in the shape this page reads.';

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStrings = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

async function call(path: string, init: RequestInit): Promise<LawReadResult<unknown>> {
  let response: Response;
  try {
    response = await fetch(`${LAW_API}${path}`, { cache: 'no-store', ...init });
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError';
    return { ok: false, error: UNREACHABLE, httpStatus: null, aborted };
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return { ok: false, error: UNREACHABLE, httpStatus: null, aborted: true };
    body = null;
  }
  if (!response.ok) {
    const said = isObject(body) && typeof body['error'] === 'string' && body['error'].trim() !== '' ? body['error'] : `The server answered ${response.status}.`;
    return { ok: false, error: said, httpStatus: response.status, aborted: false };
  }
  return { ok: true, value: body };
}

function shaped<T>(r: LawReadResult<unknown>, check: (x: unknown) => x is T): LawReadResult<T> {
  if (!r.ok) return r;
  return check(r.value) ? { ok: true, value: r.value } : { ok: false, error: UNSHAPED, httpStatus: null, aborted: false };
}

const isChapterBody = (c: unknown): boolean => isObject(c) && typeof c['code'] === 'string' && typeof c['title'] === 'string'
  && typeof c['summary'] === 'string' && typeof c['keywords'] === 'string' && typeof c['source'] === 'string'
  && isStrings(c['body']) && isStrings(c['points']);

const isRef = (r: unknown): boolean => r === null || (isObject(r) && typeof r['code'] === 'string' && typeof r['title'] === 'string');

export function isChapterRead(x: unknown): x is ChapterRead {
  return isObject(x) && isChapterBody(x['chapter']) && isObject(x['book']) && typeof x['book']['id'] === 'string'
    && typeof x['book']['name'] === 'string' && typeof x['index'] === 'number' && typeof x['count'] === 'number'
    && isRef(x['prev']) && isRef(x['next'])
    && Array.isArray(x['related']) && (x['related'] as unknown[]).every((r) => isRef(r) && isObject(r) && typeof r['book'] === 'string' && typeof r['cat'] === 'string');
}

export function isBookRead(x: unknown): x is BookRead {
  return isObject(x) && isObject(x['book']) && typeof x['book']['id'] === 'string' && typeof x['book']['name'] === 'string'
    && Array.isArray(x['book']['chapters']) && (x['book']['chapters'] as unknown[]).every(isChapterBody);
}

export function isAskAnswer(x: unknown): x is AskAnswer {
  if (!isObject(x)) return false;
  const by = x['writtenBy'];
  const label = x['modelLabel'];
  return typeof x['question'] === 'string' && typeof x['answer'] === 'string' && isStrings(x['chapters'])
    // Who wrote it is said exactly: the library names no model, and a model's answer names its model.
    && ((by === 'library' && label === null) || (by === 'model' && typeof label === 'string' && label.trim() !== ''))
    && typeof x['tagged'] === 'boolean' && (x['note'] === null || typeof x['note'] === 'string')
    && typeof x['matter'] === 'string' && typeof x['askedOn'] === 'string';
}

const chapters = new Map<string, ChapterRead>();
const books = new Map<string, BookRead>();

/** One chapter whole (GET /chapters/:code). */
export async function readChapter(code: string): Promise<LawReadResult<ChapterRead>> {
  const kept = chapters.get(code);
  if (kept !== undefined) return { ok: true, value: kept };
  const r = shaped(await call(`/chapters/${encodeURIComponent(code)}`, { method: 'GET' }), isChapterRead);
  if (r.ok) chapters.set(code, r.value);
  return r;
}

/** One book whole (GET /books/:id). */
export async function readBook(id: string): Promise<LawReadResult<BookRead>> {
  const kept = books.get(id);
  if (kept !== undefined) return { ok: true, value: kept };
  const r = shaped(await call(`/books/${encodeURIComponent(id)}`, { method: 'GET' }), isBookRead);
  if (r.ok) books.set(id, r.value);
  return r;
}

/** Asks the library (POST /ask). `signal` stops it: the result is then a failure with `aborted` true. */
export async function askLibrary(request: AskRequest, signal: AbortSignal): Promise<LawReadResult<AskAnswer>> {
  return shaped(await call('/ask', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request), signal,
  }), isAskAnswer);
}
