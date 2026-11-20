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

/** A fresh, short-lived URL for a stored file. Null with the reason when it cannot be had. */
export async function fileUrl(fileId: string): Promise<{ url: string } | { error: string }> {
  try {
    const r = await fetch(`/api/files/${encodeURIComponent(fileId)}/url`);
    if (!r.ok) return { error: await errorOf(r, 'The file could not be opened.') };
    return { url: (await r.json() as { url: string }).url };
  } catch {
    return { error: 'The file could not be opened — check the connection.' };
  }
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
