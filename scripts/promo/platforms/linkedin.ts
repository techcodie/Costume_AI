/**
 * LINKEDIN: the Videos API for the file, the Posts API for the post.
 *
 * Read 19 Dec 2026:
 * - https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api
 *   MP4, "Three seconds to 30 minutes", "Between 75kb and 500MB". Initialize,
 *   PUT each part to its upload URL, keep each part's ETag, finalize with the
 *   ETags "in the same order as the order of parts in the upload instructions".
 * - https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api
 *   POST /rest/posts with content.media.id = the video URN; 201, and the post's
 *   URN in the x-restli-id header. w_member_social posts as a person;
 *   w_organization_social (a company page) needs LinkedIn's approval.
 * - Every call carries `Linkedin-Version: YYYYMM` and
 *   `X-Restli-Protocol-Version: 2.0.0`. Version 202601 is sunset on
 *   15 January 2027; the default here is 202611, the newest the pages list.
 * - Commentary is "little" text: | { } @ [ ] ( ) < > # \ * _ ~ are reserved and
 *   "need to be escaped with a backslash, even if those characters are not used".
 *   https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/little-text-format
 *
 * The part uploads go to pre-signed addresses and carry no token: the token is
 * sent only where LinkedIn's own examples send it.
 */
import {
  PlatformError, expectStatus, headerOf, jsonOf, objectField, stringField, type HttpRequest, type Sleep, type Transport,
} from './http';

export const LINKEDIN = 'LinkedIn';
export const LINKEDIN_API = 'https://api.linkedin.com/rest';
export const LINKEDIN_DEFAULT_VERSION = '202611';
export const LINKEDIN_POLL_MS = 5000;
export const LINKEDIN_MAX_POLLS = 60;

export interface LinkedinVideo {
  /** urn:li:person:… for a profile, urn:li:organization:… for a company page. */
  readonly author: string;
  readonly version: string;
  readonly bytes: Uint8Array;
  readonly title: string;
  /** Plain text; escaped into little format here, never by the caller. */
  readonly commentary: string;
}

/** Every reserved character backslash-escaped, so the text posts exactly as written. */
export function littleText(text: string): string {
  return text.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`);
}

export function linkedinProblems(v: Pick<LinkedinVideo, 'author' | 'version' | 'title'>): string[] {
  const out: string[] = [];
  if (!/^urn:li:(person|organization):[A-Za-z0-9_-]+$/.test(v.author)) out.push('LINKEDIN_AUTHOR_URN must be urn:li:person:<id> or urn:li:organization:<id>');
  if (!/^\d{6}$/.test(v.version)) out.push('LINKEDIN_VERSION must be YYYYMM, e.g. 202611');
  if (v.title.trim() === '') out.push('the video title is empty');
  return out;
}

const headers = (token: string, version: string): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  'Linkedin-Version': version,
  'X-Restli-Protocol-Version': '2.0.0',
  'Content-Type': 'application/json',
});

export function linkedinInitRequest(v: LinkedinVideo, token: string): HttpRequest {
  return {
    method: 'POST',
    url: `${LINKEDIN_API}/videos?action=initializeUpload`,
    headers: headers(token, v.version),
    body: JSON.stringify({
      initializeUploadRequest: { owner: v.author, fileSizeBytes: v.bytes.byteLength, uploadCaptions: false, uploadThumbnail: false },
    }),
  };
}

export interface Part {
  readonly uploadUrl: string;
  readonly firstByte: number;
  readonly lastByte: number;
}

/**
 * The upload instructions, checked to cover the file exactly once, in order.
 * LinkedIn says they are "sorted by non-overlapping byte-range"; if they are
 * not, the ETag order cannot be trusted either, so this throws before any byte
 * is sent rather than re-sorting and guessing.
 */
export function partsOf(instructions: unknown, size: number): Part[] {
  if (!Array.isArray(instructions) || instructions.length === 0) {
    throw new PlatformError(LINKEDIN, 'starting the upload', 'no upload instructions');
  }
  const parts: Part[] = [];
  let next = 0;
  for (const raw of instructions as unknown[]) {
    const i: Record<string, unknown> = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : {};
    const { uploadUrl, firstByte, lastByte } = i;
    if (typeof uploadUrl !== 'string' || !uploadUrl.startsWith('https://')
      || typeof firstByte !== 'number' || typeof lastByte !== 'number'
      || !Number.isInteger(firstByte) || !Number.isInteger(lastByte)) {
      throw new PlatformError(LINKEDIN, 'starting the upload', 'an upload instruction without an https address and whole byte numbers');
    }
    if (firstByte !== next || lastByte < firstByte) {
      throw new PlatformError(LINKEDIN, 'starting the upload', `part ${parts.length + 1} covers ${firstByte}-${lastByte}; expected it to start at ${next}`);
    }
    parts.push({ uploadUrl, firstByte, lastByte });
    next = lastByte + 1;
  }
  if (next !== size) throw new PlatformError(LINKEDIN, 'starting the upload', `the parts cover ${next} bytes of ${size}`);
  return parts;
}

export interface LinkedinResult {
  readonly video: string;
  /** Null when LinkedIn said 201 Created but named no post: the post is up, its id unknown. */
  readonly post: string | null;
  readonly url: string | null;
  readonly parts: number;
  readonly polls: number;
}

export async function linkedinPublish(
  v: LinkedinVideo, token: string, transport: Transport, sleep: Sleep,
  poll: { readonly everyMs: number; readonly max: number } = { everyMs: LINKEDIN_POLL_MS, max: LINKEDIN_MAX_POLLS },
): Promise<LinkedinResult> {
  const problems = linkedinProblems(v);
  if (problems.length > 0) throw new PlatformError(LINKEDIN, 'checking the request', problems.join('; '));
  const secrets = [token];

  const init = await transport(linkedinInitRequest(v, token));
  expectStatus(init, [200], LINKEDIN, 'starting the upload', secrets);
  const value = objectField(jsonOf(init, LINKEDIN, 'starting the upload'), 'value', LINKEDIN, 'starting the upload');
  const video = stringField(value, 'video', LINKEDIN, 'starting the upload');
  // The examples show an empty upload token, so empty is allowed; absent is not.
  const uploadToken = value['uploadToken'];
  if (typeof uploadToken !== 'string') throw new PlatformError(LINKEDIN, 'starting the upload', 'the reply has no "uploadToken"');
  const parts = partsOf(value['uploadInstructions'], v.bytes.byteLength);

  const etags: string[] = [];
  for (const [n, part] of parts.entries()) {
    const res = await transport({
      method: 'PUT',
      url: part.uploadUrl,
      headers: { 'Content-Type': 'application/octet-stream' },
      body: v.bytes.subarray(part.firstByte, part.lastByte + 1),
    });
    expectStatus(res, [200, 201], LINKEDIN, `sending part ${n + 1} of ${parts.length}`, secrets);
    const etag = headerOf(res, 'etag');
    if (etag === null || etag === '') throw new PlatformError(LINKEDIN, `sending part ${n + 1} of ${parts.length}`, 'no ETag came back');
    // `ETag: "abc"` is finalised as "abc": the quotes are HTTP's, not the id's.
    etags.push(etag.replace(/^"(.*)"$/, '$1'));
  }

  const fin = await transport({
    method: 'POST',
    url: `${LINKEDIN_API}/videos?action=finalizeUpload`,
    headers: headers(token, v.version),
    body: JSON.stringify({ finalizeUploadRequest: { video, uploadToken, uploadedPartIds: etags } }),
  });
  expectStatus(fin, [200], LINKEDIN, 'finishing the upload', secrets);

  // Post only once the video is playable, so the post never goes up empty.
  let polls = 0;
  for (;;) {
    if (polls >= poll.max) {
      throw new PlatformError(LINKEDIN, 'waiting for processing', `not AVAILABLE after ${polls} checks; nothing was posted (video ${video})`);
    }
    await sleep(poll.everyMs);
    polls += 1;
    const res = await transport({ method: 'GET', url: `${LINKEDIN_API}/videos/${encodeURIComponent(video)}`, headers: headers(token, v.version) });
    expectStatus(res, [200], LINKEDIN, 'checking processing', secrets);
    const body = jsonOf(res, LINKEDIN, 'checking processing');
    const status = body['status'];
    if (status === 'AVAILABLE') break;
    if (status === 'PROCESSING_FAILED') {
      const why = typeof body['processingFailureReason'] === 'string' ? ` — ${body['processingFailureReason']}` : '';
      throw new PlatformError(LINKEDIN, 'processing', `the video failed processing${why}; nothing was posted`);
    }
    if (status !== 'PROCESSING' && status !== 'WAITING_UPLOAD') {
      throw new PlatformError(LINKEDIN, 'checking processing', `unexpected status ${JSON.stringify(status)}; stopped before posting`);
    }
  }

  const res = await transport({
    method: 'POST',
    url: `${LINKEDIN_API}/posts`,
    headers: headers(token, v.version),
    body: JSON.stringify({
      author: v.author,
      commentary: littleText(v.commentary),
      visibility: 'PUBLIC',
      distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
      content: { media: { title: v.title, id: video } },
      lifecycleState: 'PUBLISHED',
      isReshareDisabledByAuthor: false,
    }),
  });
  expectStatus(res, [201], LINKEDIN, 'posting', secrets);
  // 201 means the post exists. Without an id it is still recorded as posted — a throw here would let a re-run post it twice.
  const id = headerOf(res, 'x-restli-id');
  const post = id !== null && /^urn:li:(share|ugcPost):/.test(id) ? id : null;
  return { video, post, url: post === null ? null : `https://www.linkedin.com/feed/update/${post}/`, parts: parts.length, polls };
}
