/**
 * The first half of the moodboard upload sequence, for any feature that stores
 * a file: hash it in the browser, ask `/api/uploads` for a presigned URL, PUT
 * the bytes. The SECOND half — telling the API to attach `{ sha256, mediaType }`
 * — is each feature's own call, and the API derives the storage key itself.
 * Only the URL from the presign is used; a key is never sent onward.
 */
import { sha256 } from './api';

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const;
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export async function uploadFile(
  file: File,
  accepted: readonly string[],
  maxBytes: number,
  /** The production the file belongs to, when it is not the one the session is in. */
  projectId?: string,
): Promise<{ sha256: string; mediaType: string } | { error: string }> {
  if (!accepted.includes(file.type)) {
    return { error: `That file type is not accepted here. Use ${accepted.map((t) => t.split('/')[1]?.toUpperCase()).join(', ')}.` };
  }
  if (file.size > maxBytes) {
    return { error: `That file is too large — up to ${Math.round(maxBytes / 1024 / 1024)} MB.` };
  }
  try {
    const digest = await sha256(file);
    const presigned = await fetch('/api/uploads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(projectId === undefined ? { sha256: digest } : { sha256: digest, projectId }),
    });
    if (!presigned.ok) return { error: 'Could not get an upload address. Nothing was saved — try again.' };
    const { url } = await presigned.json() as { url: string };
    const put = await fetch(url, { method: 'PUT', body: file });
    if (!put.ok) return { error: 'The upload did not finish. Nothing was saved — try again.' };
    return { sha256: digest, mediaType: file.type };
  } catch {
    return { error: 'The upload could not be sent. Nothing was saved — check the connection and try again.' };
  }
}

/**
 * Upload a file whose type the BROWSER cannot be trusted to name — a DXF is
 * reported as anything from `application/dxf` to an empty string. The extension
 * is checked here for a quick answer; the API decides the stored type from the
 * file's extension AND its first bytes, which is the check that counts.
 */
export async function uploadByExtension(
  file: File,
  extensions: readonly string[],
  maxBytes: number,
): Promise<{ sha256: string } | { error: string }> {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  if (!extensions.includes(ext)) return { error: `Use a ${extensions.map((e) => e.toUpperCase()).join(', ')} file.` };
  if (file.size > maxBytes) return { error: `That file is too large — up to ${Math.round(maxBytes / 1024 / 1024)} MB.` };
  try {
    const digest = await sha256(file);
    const presigned = await fetch('/api/uploads', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sha256: digest }),
    });
    if (!presigned.ok) return { error: 'Could not get an upload address. Nothing was saved — try again.' };
    const { url } = await presigned.json() as { url: string };
    const put = await fetch(url, { method: 'PUT', body: file });
    if (!put.ok) return { error: 'The upload did not finish. Nothing was saved — try again.' };
    return { sha256: digest };
  } catch {
    return { error: 'The upload could not be sent. Nothing was saved — check the connection and try again.' };
  }
}
