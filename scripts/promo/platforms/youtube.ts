/**
 * YOUTUBE: a resumable upload, from the file the recorder wrote.
 *
 * Read 19 Dec 2026:
 * - videos.insert takes `video/*`, so the recorder's WebM goes up as it is —
 *   no ffmpeg needed for YouTube.
 *   https://developers.google.com/youtube/v3/docs/videos/insert
 * - It is charged to its own quota bucket, "1 unit per call, with default limits
 *   of 100 uploads per day and 100 per minute per project" (same page; the
 *   bucket arrived 1 June 2026, per the revision history).
 * - Since 2 November 2026 uploads from unverified API projects "are no longer
 *   restricted to private viewing mode" (revision history). This code still
 *   sends `private` unless told otherwise, so a person looks before the world
 *   does.
 *   https://developers.google.com/youtube/v3/revision_history
 * - The protocol: POST the metadata to start a session, read the session URI
 *   from `Location`, PUT the bytes there; 201 with the video resource.
 *   https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
 *
 * A vertical video of three minutes or less becomes a Short on its own; there
 * is no separate Shorts call.
 */
import {
  PlatformError, expectStatus, headerOf, idOf, jsonOf, stringField, type HttpRequest, type Transport,
} from './http';

export const YOUTUBE = 'YouTube';
export const YOUTUBE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const YOUTUBE_UPLOAD_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';
/** "Science & Technology". */
export const YOUTUBE_CATEGORY = '28';

export type Privacy = 'private' | 'unlisted' | 'public';
export const PRIVACIES: readonly Privacy[] = ['private', 'unlisted', 'public'];

export interface YoutubeAuth {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string;
}

export interface YoutubeVideo {
  readonly bytes: Uint8Array;
  readonly mime: 'video/webm' | 'video/mp4';
  readonly title: string;
  readonly description: string;
  readonly privacy: Privacy;
}

/** YouTube refuses angle brackets in both fields and caps the title at 100 characters and the description at 5000 bytes. */
export function youtubeTextProblems(v: Pick<YoutubeVideo, 'title' | 'description'>): string[] {
  const out: string[] = [];
  if (v.title.trim() === '') out.push('the title is empty');
  if ([...v.title].length > 100) out.push(`the title is ${[...v.title].length} characters; YouTube takes 100`);
  if (new TextEncoder().encode(v.description).byteLength > 5000) out.push('the description is over 5000 bytes');
  if (/[<>]/.test(v.title) || /[<>]/.test(v.description)) out.push('YouTube refuses < and > in a title or description');
  return out;
}

export function youtubeTokenRequest(auth: YoutubeAuth): HttpRequest {
  const form = new URLSearchParams({
    client_id: auth.clientId,
    client_secret: auth.clientSecret,
    refresh_token: auth.refreshToken,
    grant_type: 'refresh_token',
  });
  return {
    method: 'POST',
    url: YOUTUBE_TOKEN_URL,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  };
}

export function youtubeStartRequest(v: YoutubeVideo, accessToken: string): HttpRequest {
  return {
    method: 'POST',
    url: YOUTUBE_UPLOAD_URL,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Length': String(v.bytes.byteLength),
      'X-Upload-Content-Type': v.mime,
    },
    body: JSON.stringify({
      snippet: { title: v.title, description: v.description, categoryId: YOUTUBE_CATEGORY },
      status: { privacyStatus: v.privacy, selfDeclaredMadeForKids: false },
    }),
  };
}

/** A short-lived access token from the long-lived refresh token. */
export async function youtubeAccessToken(auth: YoutubeAuth, transport: Transport): Promise<string> {
  const secrets = [auth.clientSecret, auth.refreshToken];
  const res = await transport(youtubeTokenRequest(auth));
  expectStatus(res, [200], YOUTUBE, 'getting an access token', secrets);
  return stringField(jsonOf(res, YOUTUBE, 'getting an access token'), 'access_token', YOUTUBE, 'getting an access token');
}

export interface YoutubeResult {
  /** Null when YouTube accepted the bytes but its reply named no video: the upload is real, its id unknown. */
  readonly id: string | null;
  readonly url: string | null;
}

export async function youtubeUpload(v: YoutubeVideo, accessToken: string, transport: Transport): Promise<YoutubeResult> {
  const problems = youtubeTextProblems(v);
  if (problems.length > 0) throw new PlatformError(YOUTUBE, 'checking the text', problems.join('; '));
  const secrets = [accessToken];

  const start = await transport(youtubeStartRequest(v, accessToken));
  expectStatus(start, [200], YOUTUBE, 'starting the upload', secrets);
  const session = headerOf(start, 'location');
  if (session === null || !session.startsWith('https://')) {
    throw new PlatformError(YOUTUBE, 'starting the upload', 'no https session address in the Location header');
  }

  const done = await transport({
    method: 'PUT',
    url: session,
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': v.mime },
    body: v.bytes,
  });
  expectStatus(done, [200, 201], YOUTUBE, 'sending the video', secrets);
  // From here the video exists. A reply this code cannot read must not turn it into a failure a re-run would repeat.
  const id = idOf(done);
  return { id, url: id === null ? null : `https://www.youtube.com/watch?v=${encodeURIComponent(id)}` };
}
