/**
 * YOUTUBE RESEARCH — the research box's "Paste a YouTube link to research
 * from" (sir's 30 November file).
 *
 * D16 still holds: YouTube's terms do not allow downloading a video, so no
 * video is fetched and nothing is transcribed from YouTube here. What a link
 * gives research is:
 *
 *   - the video's title and channel, from YouTube's public oEmbed endpoint
 *     (the metadata YouTube publishes for embedding), through the guarded GET;
 *   - the lines of any transcript the studio already keeps for that video on
 *     Video transcription (typed, or pasted from YouTube's own transcript) —
 *     those lines are a source the answer may cite;
 *   - when there is none, nothing more: the page offers to start one on Video
 *     transcription, holding the link.
 */
import { guardedGet, type NetDeps } from '../moodboards/link-import/net.js';
import type { OrgTx } from '../org-context.js';
import { youtubeId } from '../routes/community.js';

export const YOUTUBE_HOST = 'www.youtube.com';

export interface YouTubeInfo { title: string; author: string }

/** The video's title and channel, or null when YouTube has no public video at that id (private, removed) or did not answer. */
export async function oembed(videoId: string, deps: NetDeps): Promise<{ kind: 'ok'; info: YouTubeInfo } | { kind: 'not_found' } | { kind: 'unavailable' }> {
  const target = new URL(`https://${YOUTUBE_HOST}/oembed`);
  target.searchParams.set('url', `https://www.youtube.com/watch?v=${videoId}`);
  target.searchParams.set('format', 'json');
  const got = await guardedGet(target, {
    allowedHosts: new Set([YOUTUBE_HOST]), maxBytes: 64 * 1024, overCap: 'fail', connectTimeoutMs: 5_000, requestTimeoutMs: 10_000,
    headers: { accept: 'application/json' },
  }, deps);
  if (got.kind !== 'response') return { kind: 'unavailable' };
  if (got.status === 401 || got.status === 403 || got.status === 404) return { kind: 'not_found' };
  if (got.status !== 200) return { kind: 'unavailable' };
  try {
    const o = JSON.parse(got.body.toString('utf8')) as Record<string, unknown>;
    const title = typeof o['title'] === 'string' ? o['title'].trim().slice(0, 300) : '';
    const author = typeof o['author_name'] === 'string' ? o['author_name'].trim().slice(0, 200) : '';
    return title === '' ? { kind: 'unavailable' } : { kind: 'ok', info: { title, author } };
  } catch {
    return { kind: 'unavailable' };
  }
}

export interface KeptTranscript { id: string; clientId: string; title: string; lines: string[] }

/**
 * The transcripts the studio keeps for this video, by its id — however the link to it was written. Every form
 * of a YouTube link carries the id verbatim, so only links containing it are read (and their lines gathered);
 * `youtubeId` then decides, so a link that merely contains those characters elsewhere is not taken for it.
 */
export async function keptTranscripts(tx: OrgTx, videoId: string): Promise<KeptTranscript[]> {
  if (videoId === '') return [];
  const rows = await tx<{ id: string; client_id: string; title: string; video_url: string; lines: string[] | null }[]>`
    select t.id, t.client_id, t.title, v.video_url,
           (select array_agg(l.text order by l.position, l.created_at, l.id) from transcript_lines l where l.transcript_id = t.id) as lines
      from transcripts t join transcript_videos v on v.id = t.video_id
     where v.video_url is not null and strpos(v.video_url, ${videoId}) > 0
     order by t.position, t.created_at, t.id`;
  return rows
    .filter((r) => youtubeId(r.video_url) === videoId)
    .map((r) => ({ id: r.id, clientId: r.client_id, title: r.title, lines: (r.lines ?? []).filter((l) => l.trim() !== '') }));
}
