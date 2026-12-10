/**
 * UPLOADING A FILE THE TEAM WILL SHARE — Update 5, Prompt 2a.
 *
 * Hash in the browser, ask for an upload URL, PUT the bytes straight to
 * storage, then confirm. The server checks the size and the file's magic bytes
 * and answers with the stored row. The storage key is never sent: the server
 * derives it (apps/api/src/routes/files.ts).
 *
 * Every failure is returned as a sentence a person can act on — the API's own
 * where it gave one — never swallowed into "uploaded".
 */
import { sha256 } from './api';

export type FileKind = 'picture' | 'video' | 'audio' | 'document' | 'kyc';

export interface OrgFile {
  id: string; projectId: string | null; kind: FileKind; sha256: string; byteSize: number;
  contentType: string; originalName: string; createdBy: string; createdAt: string;
}

export type UploadResult = { ok: true; file: OrgFile } | { ok: false; error: string };

async function errorOf(r: Response, fallback: string): Promise<string> {
  try {
    const body = await r.json() as { error?: unknown };
    return typeof body.error === 'string' ? body.error : fallback;
  } catch {
    return fallback;
  }
}

export async function uploadFile(file: File, options: { kind: FileKind; projectId?: string | null }): Promise<UploadResult> {
  try {
    const claim = {
      kind: options.kind,
      projectId: options.projectId ?? null,
      sha256: await sha256(file),
      byteSize: file.size,
      contentType: file.type,
      name: file.name,
    };
    const headers = { 'content-type': 'application/json' };
    const presign = await fetch('/api/files/presign', { method: 'POST', headers, body: JSON.stringify(claim) });
    if (!presign.ok) return { ok: false, error: await errorOf(presign, 'The upload could not be started.') };
    const { uploadUrl } = await presign.json() as { uploadUrl: string };
    const put = await fetch(uploadUrl, { method: 'PUT', body: file });
    if (!put.ok) return { ok: false, error: 'The file did not finish uploading. The link may have expired — try again.' };
    const confirm = await fetch('/api/files/confirm', { method: 'POST', headers, body: JSON.stringify(claim) });
    if (!confirm.ok) return { ok: false, error: await errorOf(confirm, 'The upload could not be confirmed.') };
    return { ok: true, file: (await confirm.json() as { file: OrgFile }).file };
  } catch {
    return { ok: false, error: 'The upload could not reach the studio — check the connection and try again.' };
  }
}

/**
 * A SHORT-LIVED URL FOR A STORED FILE — many asked together (10 Dec).
 *
 * A page of thumbnails used to ask for each picture's URL separately: one round
 * trip through this server and one API transaction apiece, so a strip of forty
 * frames showed "Loading…" until the slowest of forty came back. Calls made in
 * the same moment (every picture's effect in one render) now go out as ONE
 * `POST /api/files/urls`, and an address handed out a few seconds ago is reused
 * — the same picture shown on two tabs, or again after going back, appears at
 * once, and the browser has its bytes already because the address is identical.
 *
 * Addresses live 60 seconds on the server, so one is reused for at most
 * REUSE_MS; a picture whose address expired before it loaded asks again with
 * `{ fresh: true }` (ServerMedia's retry), which never takes the reused one.
 */
const REUSE_MS = 40_000;
const BATCH_MAX = 100; // the API's MAX_URLS_PER_REQUEST
type UrlAnswer = { url: string } | { error: string };
const reused = new Map<string, { url: string; at: number }>();
let waiting: Map<string, Array<(answer: UrlAnswer) => void>> | null = null;

/** The one-file route, for when the many-at-once request itself could not be answered. */
async function singleUrl(fileId: string): Promise<UrlAnswer> {
  try {
    const r = await fetch(`/api/files/${encodeURIComponent(fileId)}/url`);
    if (!r.ok) return { error: await errorOf(r, 'The file could not be opened.') };
    return { url: (await r.json() as { url: string }).url };
  } catch {
    return { error: 'The file could not be opened — check the connection.' };
  }
}

/** `reusable` is the server's to say: an identity document is audited each time, so it is never reused. */
async function askMany(ids: readonly string[]): Promise<Map<string, UrlAnswer & { reusable?: boolean }>> {
  const answers = new Map<string, UrlAnswer & { reusable?: boolean }>();
  try {
    const r = await fetch('/api/files/urls', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }),
    });
    if (r.ok) {
      const body = await r.json() as { urls?: Record<string, { url: string; reusable?: boolean }>; errors?: Record<string, string> };
      for (const id of ids) {
        const got = body.urls?.[id];
        const error = body.errors?.[id];
        // Every id is answered one way or the other; one that is neither is said, not left loading.
        answers.set(id, got !== undefined ? { url: got.url, reusable: got.reusable === true } : { error: error ?? 'The file could not be opened.' });
      }
      return answers;
    }
  } catch {
    // fall through to one request per file, which says what went wrong for each
  }
  await Promise.all(ids.map(async (id) => { answers.set(id, await singleUrl(id)); }));
  return answers;
}

async function flush(): Promise<void> {
  const batch = waiting;
  waiting = null;
  if (batch === null) return;
  const ids = [...batch.keys()];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += BATCH_MAX) chunks.push(ids.slice(i, i + BATCH_MAX));
  await Promise.all(chunks.map(async (chunk) => {
    const answers = await askMany(chunk);
    const now = Date.now();
    for (const id of chunk) {
      const answer = answers.get(id) ?? { error: 'The file could not be opened.' };
      if ('url' in answer && answer.reusable === true) reused.set(id, { url: answer.url, at: now });
      const given: UrlAnswer = 'url' in answer ? { url: answer.url } : { error: answer.error };
      for (const resolve of batch.get(id) ?? []) resolve(given);
    }
  }));
}

/** A short-lived URL for a stored file, or the reason it cannot be had. `fresh` skips a reused one. */
export async function fileUrl(fileId: string, options: { fresh?: boolean } = {}): Promise<UrlAnswer> {
  // On the server there is no page to batch for and no visitor to reuse for: ask directly.
  if (typeof window === 'undefined') return singleUrl(fileId);
  const hit = reused.get(fileId);
  if (options.fresh === true) reused.delete(fileId);
  else if (hit !== undefined && Date.now() - hit.at < REUSE_MS) return { url: hit.url };
  return new Promise<UrlAnswer>((resolve) => {
    if (waiting === null) {
      waiting = new Map();
      setTimeout(() => { void flush(); }, 0);
    }
    const queue = waiting.get(fileId) ?? [];
    queue.push(resolve);
    waiting.set(fileId, queue);
  });
}

/** Remove an upload no record uses any more (the server refuses one that is still used). True when it is gone. */
export async function removeUploadedFile(fileId: string): Promise<boolean> {
  try {
    const r = await fetch(`/api/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
    return r.ok || r.status === 404;
  } catch {
    return false;
  }
}
