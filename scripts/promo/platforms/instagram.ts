/**
 * INSTAGRAM REELS, through the Instagram API with Instagram Login.
 *
 * Read 19 Dec 2026, https://developers.facebook.com/docs/instagram-platform/content-publishing
 * and its Instagram Login twin:
 * - A professional (business or creator) account. With Instagram Login the host
 *   is graph.instagram.com and the permissions are instagram_business_basic and
 *   instagram_business_content_publish; no Facebook Page is needed.
 * - Three calls: POST /<IG_ID>/media with media_type=REELS and video_url, which
 *   makes a container; GET /<CONTAINER>?fields=status_code until FINISHED ("once
 *   per minute, for no more than 5 minutes"); POST /<IG_ID>/media_publish with
 *   creation_id.
 * - THE VIDEO MUST BE AT A PUBLIC ADDRESS: "the media must be hosted on a publicly
 *   accessible server at the time of the attempt". Uploading a file from this
 *   machine (rupload.facebook.com) is "Only for apps that have implemented
 *   Facebook Login for Business", which this does not use. So publish.mts
 *   downloads the public address first and refuses unless it serves exactly the
 *   bytes that were checked.
 * - "Instagram accounts are limited to 100 API-published posts within a 24-hour
 *   moving period" (the carousel section of the same page says 50).
 * - The example URLs carry v27.0. The version is NOT defaulted here: it is
 *   IG_GRAPH_VERSION, so an old one fails loudly instead of quietly aging.
 */
import {
  PlatformError, expectStatus, idOf, jsonOf, stringField, type HttpRequest, type Sleep, type Transport,
} from './http';

export const INSTAGRAM = 'Instagram';
export const INSTAGRAM_HOST = 'https://graph.instagram.com';
/** Meta's own advice: check once a minute, for at most five minutes. */
export const INSTAGRAM_POLL_MS = 60_000;
export const INSTAGRAM_MAX_POLLS = 5;
export const INSTAGRAM_CAPTION_MAX = 2200;

export interface InstagramReel {
  readonly userId: string;
  readonly version: string;
  /** A public https address serving the MP4. */
  readonly videoUrl: string;
  readonly caption: string;
}

/** What Instagram refuses about the account and the caption: everything but the video's address. */
export function instagramAccountProblems(r: Pick<InstagramReel, 'userId' | 'version' | 'caption'>): string[] {
  const out: string[] = [];
  if (!/^\d+$/.test(r.userId)) out.push('INSTAGRAM_USER_ID must be the numeric Instagram account id');
  if (!/^v\d+\.\d+$/.test(r.version)) out.push('IG_GRAPH_VERSION must look like v27.0');
  if ([...r.caption].length > INSTAGRAM_CAPTION_MAX) out.push(`the caption is over ${INSTAGRAM_CAPTION_MAX} characters`);
  return out;
}

export function instagramProblems(r: InstagramReel): string[] {
  const out = instagramAccountProblems(r);
  let url: URL | null = null;
  try { url = new URL(r.videoUrl); } catch { out.push('the video address is not a URL'); }
  if (url !== null && url.protocol !== 'https:') out.push('the video address must be https');
  return out;
}

const api = (r: Pick<InstagramReel, 'version'>, p: string): string => `${INSTAGRAM_HOST}/${r.version}/${p}`;
const auth = (token: string): Record<string, string> => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

export function instagramContainerRequest(r: InstagramReel, token: string): HttpRequest {
  return {
    method: 'POST',
    url: api(r, `${r.userId}/media`),
    headers: auth(token),
    body: JSON.stringify({ media_type: 'REELS', video_url: r.videoUrl, caption: r.caption, share_to_feed: true }),
  };
}

export interface InstagramResult {
  /** Null when Instagram said the publish succeeded but named no post: the post is live, its id unknown. */
  readonly id: string | null;
  /** Null when the post went up but its address could not be read back: the post is still real. */
  readonly url: string | null;
  readonly polls: number;
}

export async function instagramPublish(
  r: InstagramReel, token: string, transport: Transport, sleep: Sleep,
  poll: { readonly everyMs: number; readonly max: number } = { everyMs: INSTAGRAM_POLL_MS, max: INSTAGRAM_MAX_POLLS },
): Promise<InstagramResult> {
  const problems = instagramProblems(r);
  if (problems.length > 0) throw new PlatformError(INSTAGRAM, 'checking the request', problems.join('; '));
  const secrets = [token];

  const made = await transport(instagramContainerRequest(r, token));
  expectStatus(made, [200], INSTAGRAM, 'making the container', secrets);
  const container = stringField(jsonOf(made, INSTAGRAM, 'making the container'), 'id', INSTAGRAM, 'making the container');

  let polls = 0;
  let finished = false;
  while (!finished) {
    if (polls >= poll.max) {
      throw new PlatformError(INSTAGRAM, 'waiting for processing',
        `still not FINISHED after ${polls} checks ${poll.everyMs / 1000} s apart; nothing was published (container ${container})`);
    }
    await sleep(poll.everyMs);
    polls += 1;
    const res = await transport({
      method: 'GET', url: `${api(r, container)}?fields=status_code,status`, headers: { Authorization: `Bearer ${token}` },
    });
    expectStatus(res, [200], INSTAGRAM, 'checking processing', secrets);
    const body = jsonOf(res, INSTAGRAM, 'checking processing');
    const code = body['status_code'];
    if (code === 'FINISHED') finished = true;
    else if (code === 'ERROR' || code === 'EXPIRED') {
      const detail = typeof body['status'] === 'string' ? ` — ${body['status']}` : '';
      throw new PlatformError(INSTAGRAM, 'processing', `the container is ${code}${detail}; nothing was published`);
    } else if (code !== 'IN_PROGRESS') {
      // PUBLISHED here would mean somebody else published this container; anything else is a state this code does not know.
      throw new PlatformError(INSTAGRAM, 'checking processing', `unexpected status_code ${JSON.stringify(code)}; stopped before publishing`);
    }
  }

  const pub = await transport({
    method: 'POST', url: api(r, `${r.userId}/media_publish`), headers: auth(token), body: JSON.stringify({ creation_id: container }),
  });
  expectStatus(pub, [200], INSTAGRAM, 'publishing', secrets);
  // The post is live from here on. Nothing after this line may report it as a failed post, or a re-run posts it twice.
  const id = idOf(pub);
  if (id === null) return { id: null, url: null, polls };

  let url: string | null = null;
  try {
    const link = await transport({ method: 'GET', url: `${api(r, id)}?fields=permalink`, headers: { Authorization: `Bearer ${token}` } });
    if (link.status === 200) {
      const p = jsonOf(link, INSTAGRAM, 'reading the address')['permalink'];
      url = typeof p === 'string' && p.startsWith('https://') ? p : null;
    }
  } catch {
    url = null;
  }
  return { id, url, polls };
}
