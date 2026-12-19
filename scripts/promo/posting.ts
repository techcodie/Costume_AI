/**
 * POSTING, THE PARTS THAT NEED NO NETWORK: which recording, what it says, where
 * it may go, and whether it has gone there already. publish.mts is the thin
 * command around these, so every rule here is unit-tested.
 *
 * Three rules hold the whole way through:
 *
 * 1. A RECORDING IS IDENTIFIED BY ITS SHA-256, not its file name. The manifest
 *    the recorder wrote names the hash; the file must still hash to it, or this
 *    is not the recording the manifest describes.
 * 2. THE POST TEXT IS THE VIDEO'S OWN WORDS — the captions that were on screen,
 *    from the manifest — plus the end card's line. Nothing is invented for the
 *    post, and the same honesty check the captions passed runs again on it.
 * 3. ONE POST PER RECORDING PER PLATFORM. posted.jsonl, beside the videos, keys
 *    on (sha-256, platform); a repeat is refused unless --again says it is meant.
 */
import { claimsModelBuilds, BRAND } from './claims';
import { LIMITS } from './formats';
import { instagramAccountProblems } from './platforms/instagram';
import { LINKEDIN_DEFAULT_VERSION, linkedinProblems } from './platforms/linkedin';
import { PRIVACIES, youtubeTextProblems, type Privacy } from './platforms/youtube';
import { END_CARD } from './tours/common';
import { tourById } from './tours/index';

export const PLATFORM_IDS = ['youtube', 'instagram', 'linkedin'] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

export interface PublishOptions {
  readonly video: string;
  readonly to: readonly PlatformId[];
  readonly post: boolean;
  readonly again: boolean;
  readonly privacy: Privacy;
  readonly videoUrl: string | null;
  readonly site: string | null;
}

export const PUBLISH_USAGE = `Post a finished recording. A DRY RUN unless --post is given.

  pnpm exec tsx scripts/promo/publish.mts --video <file.webm> --to youtube[,instagram,linkedin] [options]

  --video <file>       a recording from record.mts (its .json manifest must sit beside it)
  --to <list>          youtube, instagram, linkedin, comma-separated
  --post               actually send. Without it nothing leaves this machine: every check runs,
                       the MP4 is made if a platform needs one, and the first request for each
                       platform is printed with every secret cut to its last four characters
  --privacy <p>        YouTube only: private (default), unlisted or public
  --video-url <https>  Instagram only: a public address serving the MP4 this prints. It is
                       downloaded and must match byte for byte before anything is posted
  --site <text>        a web address to end the post text with
  --again              post a recording to a platform that already has it

  Secrets are read from the environment, by name:
    YouTube    YOUTUBE_CLIENT_ID  YOUTUBE_CLIENT_SECRET  YOUTUBE_REFRESH_TOKEN
    Instagram  INSTAGRAM_USER_ID  INSTAGRAM_ACCESS_TOKEN  IG_GRAPH_VERSION (e.g. v27.0)
    LinkedIn   LINKEDIN_ACCESS_TOKEN  LINKEDIN_AUTHOR_URN  LINKEDIN_VERSION (default 202611)
  Instagram and LinkedIn need an ffmpeg with libx264 and aac (FFMPEG_PATH, or ffmpeg on PATH).
  docs/promo-videos.md says how to get each one.`;

export function parsePublishArgs(argv: readonly string[]): PublishOptions | string {
  let video: string | null = null;
  let to: PlatformId[] = [];
  let post = false;
  let again = false;
  let privacy: Privacy = 'private';
  let videoUrl: string | null = null;
  let site: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = (): string | null => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) return null;
      i += 1;
      return v;
    };
    if (flag === '--post') post = true;
    else if (flag === '--again') again = true;
    else if (flag === '--video') video = value();
    else if (flag === '--video-url') videoUrl = value();
    else if (flag === '--site') site = value();
    else if (flag === '--privacy') {
      const v = value();
      const p = PRIVACIES.find((x) => x === v);
      if (p === undefined) return `--privacy takes ${PRIVACIES.join(', ')}`;
      privacy = p;
    } else if (flag === '--to') {
      const v = value();
      if (v === null) return '--to needs a list';
      const asked = v.split(',').map((s) => s.trim()).filter((s) => s !== '');
      const unknown = asked.filter((s) => !PLATFORM_IDS.some((p) => p === s));
      if (unknown.length > 0) return `unknown platform: ${unknown.join(', ')}`;
      to = PLATFORM_IDS.filter((p) => asked.includes(p));
    } else return `unknown option: ${flag ?? ''}`;
  }
  if (video === null) return '--video is required';
  if (to.length === 0) return '--to is required';
  return { video, to, post, again, privacy, videoUrl, site };
}

/** The manifest fields posting relies on, checked rather than trusted. */
export interface RecordingFacts {
  readonly tour: string;
  readonly title: string;
  readonly format: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly durationMs: number;
  readonly shortEligible: boolean;
  readonly captions: readonly string[];
}

export function recordingFacts(manifestText: string): RecordingFacts | string {
  let m: unknown;
  try {
    m = JSON.parse(manifestText);
  } catch {
    return 'the manifest is not JSON';
  }
  if (typeof m !== 'object' || m === null) return 'the manifest is not an object';
  const o = m as Record<string, unknown>;
  const video = typeof o['video'] === 'object' && o['video'] !== null ? o['video'] as Record<string, unknown> : null;
  if (o['error'] !== null) return 'the manifest records a failed take; only a finished recording is posted';
  const { tour, title, format, durationMs, shortEligible, cues } = o;
  if (typeof tour !== 'string' || typeof title !== 'string' || typeof format !== 'string') return 'the manifest has no tour, title or format';
  if (video === null || typeof video['sha256'] !== 'string' || !/^[0-9a-f]{64}$/.test(video['sha256'])) return 'the manifest has no video hash';
  if (typeof video['bytes'] !== 'number' || video['bytes'] <= 0) return 'the manifest has no video size';
  if (typeof durationMs !== 'number' || durationMs <= 0) return 'the manifest has no duration';
  if (!Array.isArray(cues)) return 'the manifest has no cues';
  const captions: string[] = [];
  for (const c of cues as unknown[]) {
    if (typeof c !== 'object' || c === null) return 'the manifest has a malformed cue';
    const { kind, text } = c as Record<string, unknown>;
    if (typeof text !== 'string') return 'the manifest has a cue with no text';
    // The same caption shown twice (held across a scroll) is said once.
    if (kind === 'caption' && !captions.includes(text)) captions.push(text);
  }
  return {
    tour, title, format, sha256: video['sha256'], bytes: video['bytes'], durationMs,
    shortEligible: shortEligible === true, captions,
  };
}

export interface PostText {
  readonly title: string;
  readonly description: string;
}

const sentence = (s: string): string => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

/** The words the video showed, then the end card's line, then the site if given. */
export function postText(r: RecordingFacts, site: string | null): PostText {
  const tagline = tourById(r.tour)?.endCard.tagline ?? END_CARD.tagline;
  const lines = [...r.captions.map(sentence), '', sentence(tagline)];
  if (site !== null && site.trim() !== '') lines.push(site.trim());
  return { title: `${r.title} | ${BRAND}`, description: lines.join('\n') };
}

/** The forbidden claim, checked on the post as it was on every caption. */
export function postTextProblems(t: PostText): string[] {
  return [t.title, t.description].flatMap((s) => {
    const why = claimsModelBuilds(s);
    return why === null ? [] : [`the post text makes a claim this product does not make (${why})`];
  });
}

/** What a platform cannot take about this recording, before any file is made or sent. */
export function platformProblems(p: PlatformId, r: RecordingFacts): string[] {
  const s = r.durationMs / 1000;
  const lim = p === 'youtube' ? LIMITS.youtube : p === 'instagram' ? LIMITS.instagramReel : LIMITS.linkedin;
  const out: string[] = [];
  if (s < lim.minSeconds || s > lim.maxSeconds) out.push(`${p} takes ${lim.minSeconds} s to ${lim.maxSeconds} s; this is ${s.toFixed(1)} s`);
  if (p === 'instagram' && r.format !== 'reel') out.push('Instagram gets the vertical reel format, not landscape');
  return out;
}

/** Size limits on the file that will actually be sent: the WebM for YouTube, the MP4 for the others. */
export function fileProblems(p: PlatformId, bytes: number): string[] {
  const lim = p === 'youtube' ? LIMITS.youtube : p === 'instagram' ? LIMITS.instagramReel : LIMITS.linkedin;
  const out: string[] = [];
  if (bytes > lim.maxBytes) out.push(`${p} takes at most ${lim.maxBytes} bytes; this file is ${bytes}`);
  // LinkedIn: "Between 75kb and 500MB".
  if (p === 'linkedin' && bytes < 75_000) out.push(`LinkedIn takes at least 75 KB; this file is ${bytes} bytes`);
  return out;
}

export const SECRET_NAMES: Readonly<Record<PlatformId, readonly string[]>> = {
  youtube: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'],
  instagram: ['INSTAGRAM_USER_ID', 'INSTAGRAM_ACCESS_TOKEN', 'IG_GRAPH_VERSION'],
  linkedin: ['LINKEDIN_ACCESS_TOKEN', 'LINKEDIN_AUTHOR_URN'],
};

export type Env = Readonly<Record<string, string | undefined>>;

/** Names, never values, of what a platform needs and the environment lacks. */
export function missingSecrets(p: PlatformId, env: Env): string[] {
  return SECRET_NAMES[p].filter((n) => (env[n] ?? '').trim() === '');
}

const fromEnv = (env: Env, name: string): string => (env[name] ?? '').trim();

/** The Instagram account values --post sends, read from the environment in this one place. */
export function instagramAccount(env: Env): { readonly userId: string; readonly version: string } {
  return { userId: fromEnv(env, 'INSTAGRAM_USER_ID'), version: fromEnv(env, 'IG_GRAPH_VERSION') };
}

/** The LinkedIn values --post sends: the version falls back to the default here, exactly as it is sent. */
export function linkedinAccount(env: Env): { readonly author: string; readonly version: string } {
  return { author: fromEnv(env, 'LINKEDIN_AUTHOR_URN'), version: fromEnv(env, 'LINKEDIN_VERSION') || LINKEDIN_DEFAULT_VERSION };
}

/**
 * Each platform module's own refusals, run on the values --post will send.
 * Without them a dry run printed "ready" for settings the post then refused —
 * for YouTube, only after spending a token request. Instagram's video address
 * is checked where publish.mts uses it, once there is an MP4 to put there.
 */
export function requestProblems(p: PlatformId, r: RecordingFacts, text: PostText, env: Env): string[] {
  switch (p) {
    case 'youtube': return youtubeTextProblems(text);
    case 'instagram': return instagramAccountProblems({ ...instagramAccount(env), caption: text.description });
    case 'linkedin': return linkedinProblems({ ...linkedinAccount(env), title: r.title });
  }
}

/** One line of posted.jsonl. */
export interface PostRecord {
  readonly platform: PlatformId;
  /** The recording's sha-256: its identity. */
  readonly recording: string;
  readonly file: string;
  readonly postedAt: string;
  readonly id: string | null;
  readonly url: string | null;
}

/**
 * The post log, read strictly. A line that does not parse throws: a log that
 * cannot be read cannot say what was posted, and guessing "nothing" is how a
 * video goes up twice.
 */
export function readPostLog(text: string): PostRecord[] {
  const out: PostRecord[] = [];
  for (const [n, line] of text.split('\n').entries()) {
    if (line.trim() === '') continue;
    let v: unknown;
    try {
      v = JSON.parse(line);
    } catch {
      throw new Error(`posted.jsonl line ${n + 1} is not JSON; fix or move the file before posting again`);
    }
    const o = typeof v === 'object' && v !== null ? v as Record<string, unknown> : {};
    const platform = PLATFORM_IDS.find((p) => p === o['platform']);
    const { recording, file, postedAt, id, url } = o;
    if (platform === undefined || typeof recording !== 'string' || typeof file !== 'string' || typeof postedAt !== 'string'
      || (id !== null && typeof id !== 'string') || (url !== null && typeof url !== 'string')) {
      throw new Error(`posted.jsonl line ${n + 1} is not a post record; fix or move the file before posting again`);
    }
    out.push({ platform, recording, file, postedAt, id, url });
  }
  return out;
}

export function alreadyPosted(log: readonly PostRecord[], recording: string, platform: PlatformId): PostRecord | null {
  return log.find((r) => r.recording === recording && r.platform === platform) ?? null;
}

/**
 * Everything that can refuse a platform before a file is made or sent. The dry
 * run and --post both ask this first, so a platform the dry run calls ready is
 * one --post will try.
 */
export function readinessProblems(
  p: PlatformId, r: RecordingFacts, text: PostText, env: Env, log: readonly PostRecord[], again: boolean,
): string[] {
  const issues = [...platformProblems(p, r)];
  const prior = alreadyPosted(log, r.sha256, p);
  if (prior !== null && !again) {
    issues.push(`already posted on ${prior.postedAt} (${prior.url ?? prior.id ?? 'no address came back'}); --again posts it a second time`);
  }
  const missing = missingSecrets(p, env);
  if (missing.length > 0) issues.push(`not set: ${missing.join(', ')}`);
  issues.push(...requestProblems(p, r, text, env));
  return issues;
}

export function postLine(r: PostRecord): string {
  return `${JSON.stringify(r)}\n`;
}

/** What became of one platform in a run. */
export type PlatformOutcome = 'not ready' | 'ready' | 'posted' | 'posted, not logged' | 'failed';

/**
 * The run's closing line and its exit code. A post that went up IS posted,
 * even when posted.jsonl could not be written: called a failure, it gets re-run,
 * and with its log line missing it goes up twice. So it is counted as posted,
 * named as not logged, and the exit stays non-zero, because a line still has to
 * be added by hand.
 */
export function closing(outcomes: readonly PlatformOutcome[], post: boolean): { readonly line: string; readonly exitCode: number } {
  const count = (o: PlatformOutcome): number => outcomes.filter((x) => x === o).length;
  const unlogged = count('posted, not logged');
  const done = post ? count('posted') + unlogged : count('ready');
  const line = `${done} of ${outcomes.length} platform(s) ${post ? 'posted' : 'ready'}.`;
  return {
    line: unlogged === 0 ? line : `${line} ${unlogged} not logged: add the line(s) above to posted.jsonl by hand before posting again.`,
    exitCode: done === outcomes.length && unlogged === 0 ? 0 : 1,
  };
}
