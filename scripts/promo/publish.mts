/**
 * POST A FINISHED RECORDING to YouTube, Instagram and LinkedIn.
 *
 *   pnpm exec tsx scripts/promo/publish.mts --video ~/costume-promo-videos/<name>.webm --to youtube
 *
 * A DRY RUN UNLESS --post IS GIVEN. The dry run is a full readiness check: the
 * file against its manifest, the post text against the honesty rule, each
 * platform's limits, the secrets by name, each platform module's own checks on
 * the values --post will send, ffmpeg, the MP4, and the public copy Instagram
 * needs. It prints the first request each platform would get, with
 * every secret cut to its last four characters, and sends nothing. Exit 0 means
 * every platform asked for is ready.
 *
 * With --post, each platform is tried in turn; one failing does not stop the
 * next. Every success is appended to posted.jsonl beside the video, keyed by the
 * recording's sha-256, and a second post of the same recording to the same
 * platform is refused without --again.
 *
 * The rules are in posting.ts and platforms/*.ts and are unit-tested there
 * (apps/web/unit/promo-platforms.test.ts). This file only wires them to the
 * disk, the environment and the network.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { outputDirProblem } from './guards.ts';
import { describeRequest, fetchTransport, realSleep, scrub, type HttpResponse, type Transport } from './platforms/http.ts';
import { instagramContainerRequest, instagramProblems, instagramPublish, type InstagramReel } from './platforms/instagram.ts';
import { linkedinInitRequest, linkedinPublish } from './platforms/linkedin.ts';
import { youtubeAccessToken, youtubeTokenRequest, youtubeUpload } from './platforms/youtube.ts';
import {
  PUBLISH_USAGE, closing, fileProblems, instagramAccount, linkedinAccount, parsePublishArgs, postLine, postText, postTextProblems, readPostLog,
  readinessProblems, recordingFacts, type PlatformId, type PlatformOutcome, type PostRecord, type PostText, type PublishOptions,
  type RecordingFacts,
} from './posting.ts';
import { encodersMissing, findFfmpeg, mp4Args, mp4PathFor } from './transcode.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const env = (name: string): string => (process.env[name] ?? '').trim();

/** The values to cut from anything printed. Identifiers (account ids, URNs, the client id) are not secrets. */
function secrets(): string[] {
  return ['YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN', 'INSTAGRAM_ACCESS_TOKEN', 'LINKEDIN_ACCESS_TOKEN'].map(env).filter((s) => s !== '');
}

interface Mp4 { readonly file: string; readonly bytes: Uint8Array; readonly sha256: string; readonly reused: boolean }

/**
 * The MP4 for a recording, made once and reused only while it is provably the
 * same: a record beside it names the recording it came from and its own hash,
 * and both are checked. A file merely being there proves nothing.
 */
function mp4For(webm: string, recording: string): Mp4 | string {
  const out = mp4PathFor(webm);
  const recordFile = `${out}.json`;
  if (existsSync(out) && existsSync(recordFile)) {
    try {
      const rec = JSON.parse(readFileSync(recordFile, 'utf8')) as { source?: unknown; sha256?: unknown };
      const bytes = readFileSync(out);
      if (rec.source === recording && rec.sha256 === sha256(bytes)) return { file: out, bytes, sha256: sha256(bytes), reused: true };
    } catch {
      // An unreadable record means the MP4 is remade below, never trusted.
    }
  }
  const ffmpeg = findFfmpeg();
  if (ffmpeg === null) return 'needs an ffmpeg with libx264 and aac to make the MP4, and none was found (set FFMPEG_PATH, or put ffmpeg on PATH)';
  const listing = spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  const lacking = encodersMissing(`${listing.stdout}`);
  if (listing.status !== 0 || lacking.length > 0) {
    return `${ffmpeg} cannot make the MP4: it lacks ${lacking.join(' and ') || 'a working encoder list'} (Playwright's own ffmpeg is one of these)`;
  }
  const part = `${out}.part.mp4`;
  const run = spawnSync(ffmpeg, mp4Args(webm, part), { stdio: ['ignore', 'inherit', 'inherit'] });
  if (run.status !== 0) {
    rmSync(part, { force: true });
    return `ffmpeg failed making the MP4 (exit ${run.status ?? 'signal'})`;
  }
  renameSync(part, out);
  const bytes = readFileSync(out);
  const hash = sha256(bytes);
  writeFileSync(recordFile, `${JSON.stringify({ source: recording, sha256: hash, args: mp4Args('<recording>.webm', '<this>.mp4') }, null, 2)}\n`);
  return { file: out, bytes, sha256: hash, reused: false };
}

/**
 * Instagram fetches the video itself, so the public copy must be this exact file.
 * The one request that follows a redirect: it carries nothing secret, and a
 * storage address that redirects to its CDN is still serving the file.
 */
async function publicCopyProblem(url: string, expected: string, transport: Transport): Promise<string | null> {
  let res: HttpResponse;
  try {
    res = await transport({ method: 'GET', url, headers: {}, followRedirects: true });
  } catch (e) {
    return `could not download ${url}: ${e instanceof Error ? e.message : String(e)}`;
  }
  if (res.status !== 200) return `${url} answered HTTP ${res.status}; Instagram needs it to serve the MP4`;
  const got = sha256(res.body);
  return got === expected ? null : `${url} serves different bytes (sha-256 ${got.slice(0, 12)}…) from the MP4 checked here (${expected.slice(0, 12)}…)`;
}

interface Ready {
  readonly platform: PlatformId;
  readonly bytes: Uint8Array;
  readonly mime: 'video/webm' | 'video/mp4';
}

/** The reel exactly as --post hands it to Instagram, so the check and the post read the same values. */
const reelOf = (videoUrl: string, text: PostText): InstagramReel => ({ ...instagramAccount(process.env), videoUrl, caption: text.description });

async function prepare(
  p: PlatformId, opts: PublishOptions, webm: Uint8Array, r: RecordingFacts, text: PostText, log: readonly PostRecord[],
): Promise<Ready | string[]> {
  const issues = readinessProblems(p, r, text, process.env, log, opts.again);
  if (issues.length > 0) return issues;

  if (p === 'youtube') {
    const sizes = fileProblems(p, webm.byteLength);
    return sizes.length > 0 ? sizes : { platform: p, bytes: webm, mime: 'video/webm' };
  }
  const mp4 = mp4For(path.resolve(opts.video), r.sha256);
  if (typeof mp4 === 'string') return [mp4];
  console.log(`  MP4 ${mp4.reused ? 'reused' : 'made'}: ${mp4.file}\n  sha-256 ${mp4.sha256}`);
  const sizes = fileProblems(p, mp4.bytes.byteLength);
  if (sizes.length > 0) return sizes;
  if (p === 'instagram') {
    if (opts.videoUrl === null) return ['needs --video-url: put the MP4 above at a public https address first (see docs/promo-videos.md)'];
    if (!opts.videoUrl.startsWith('https://')) return ['--video-url must be https: Instagram fetches it, and so does this check'];
    const refused = instagramProblems(reelOf(opts.videoUrl, text));
    if (refused.length > 0) return refused;
    const copy = await publicCopyProblem(opts.videoUrl, mp4.sha256, fetchTransport);
    if (copy !== null) return [copy];
  }
  return { platform: p, bytes: mp4.bytes, mime: 'video/mp4' };
}

/** What a dry run prints for a ready platform: its first request, secrets cut. */
function firstRequest(p: PlatformId, ready: Ready, opts: PublishOptions, text: PostText, r: RecordingFacts): string {
  const cut = secrets();
  if (p === 'youtube') {
    const token = youtubeTokenRequest({ clientId: env('YOUTUBE_CLIENT_ID'), clientSecret: env('YOUTUBE_CLIENT_SECRET'), refreshToken: env('YOUTUBE_REFRESH_TOKEN') });
    const shortNote = r.shortEligible ? 'vertical and under three minutes, so YouTube makes it a Short' : 'an ordinary video';
    return `${describeRequest(token, cut)}\n  then: start a resumable upload as "${opts.privacy}", send ${ready.bytes.byteLength} bytes (${shortNote})`;
  }
  if (p === 'instagram') {
    const req = instagramContainerRequest(reelOf(opts.videoUrl ?? '', text), env('INSTAGRAM_ACCESS_TOKEN'));
    return `${describeRequest(req, cut)}\n  then: check processing once a minute for up to five minutes, then publish`;
  }
  const req = linkedinInitRequest({
    ...linkedinAccount(process.env), bytes: ready.bytes, title: r.title, commentary: text.description,
  }, env('LINKEDIN_ACCESS_TOKEN'));
  return `${describeRequest(req, cut)}\n  then: send the parts, finish the upload, wait until it plays, then post`;
}

async function send(ready: Ready, opts: PublishOptions, text: PostText, r: RecordingFacts): Promise<{ id: string | null; url: string | null }> {
  if (ready.platform === 'youtube') {
    const token = await youtubeAccessToken({ clientId: env('YOUTUBE_CLIENT_ID'), clientSecret: env('YOUTUBE_CLIENT_SECRET'), refreshToken: env('YOUTUBE_REFRESH_TOKEN') }, fetchTransport);
    const done = await youtubeUpload({ bytes: ready.bytes, mime: ready.mime, title: text.title, description: text.description, privacy: opts.privacy }, token, fetchTransport);
    return done;
  }
  if (ready.platform === 'instagram') {
    const done = await instagramPublish(reelOf(opts.videoUrl ?? '', text), env('INSTAGRAM_ACCESS_TOKEN'), fetchTransport, realSleep);
    return { id: done.id, url: done.url };
  }
  const done = await linkedinPublish({
    ...linkedinAccount(process.env), bytes: ready.bytes, title: r.title, commentary: text.description,
  }, env('LINKEDIN_ACCESS_TOKEN'), fetchTransport, realSleep);
  if (done.post === null) console.log(`  LinkedIn created the post but named no id; the video is ${done.video}`);
  return { id: done.post, url: done.url };
}

async function main(argv: readonly string[]): Promise<number> {
  if (argv.includes('--help')) {
    console.log(PUBLISH_USAGE);
    return 0;
  }
  const opts = parsePublishArgs(argv);
  if (typeof opts === 'string') {
    console.error(`${opts}\n\n${PUBLISH_USAGE}`);
    return 2;
  }

  const webmPath = path.resolve(opts.video);
  if (!webmPath.endsWith('.webm') || webmPath.endsWith('.failed.webm')) {
    console.error('refused: --video takes a finished recording (.webm), never a .failed.webm');
    return 1;
  }
  if (!existsSync(webmPath)) {
    console.error(`refused: ${webmPath} does not exist`);
    return 1;
  }
  // The MP4 and the post log are written beside the video, so it must be outside the repository too.
  const inside = outputDirProblem(ROOT, path.dirname(webmPath), realpathSync);
  if (inside !== null) {
    console.error(`refused: ${inside}`);
    return 1;
  }
  const manifestPath = `${webmPath.slice(0, -'.webm'.length)}.json`;
  if (!existsSync(manifestPath)) {
    console.error(`refused: no manifest at ${manifestPath}; post only what record.mts wrote`);
    return 1;
  }
  const facts = recordingFacts(readFileSync(manifestPath, 'utf8'));
  if (typeof facts === 'string') {
    console.error(`refused: ${facts}`);
    return 1;
  }
  const webm = readFileSync(webmPath);
  if (sha256(webm) !== facts.sha256) {
    console.error('refused: this file is not the recording its manifest describes (the sha-256 differs). Re-record rather than post an edited file.');
    return 1;
  }
  const text = postText(facts, opts.site);
  const dishonest = postTextProblems(text);
  if (dishonest.length > 0) {
    console.error(dishonest.map((d) => `refused: ${d}`).join('\n'));
    return 1;
  }
  const logPath = path.join(path.dirname(webmPath), 'posted.jsonl');
  const log = readPostLog(existsSync(logPath) ? readFileSync(logPath, 'utf8') : '');

  console.log(`${opts.post ? 'POSTING' : 'DRY RUN, nothing is sent'}: ${path.basename(webmPath)}`);
  console.log(`  ${facts.format}, ${(facts.durationMs / 1000).toFixed(1)} s, sha-256 ${facts.sha256.slice(0, 12)}…`);
  console.log(`  title: ${text.title}\n  text:\n${text.description.split('\n').map((l) => `    ${l}`).join('\n')}`);

  const outcomes: PlatformOutcome[] = [];
  for (const p of opts.to) {
    console.log(`\n${p}`);
    const ready = await prepare(p, opts, webm, facts, text, log);
    if (Array.isArray(ready)) {
      outcomes.push('not ready');
      for (const issue of ready) console.log(`  not ready: ${issue}`);
      continue;
    }
    if (!opts.post) {
      console.log(firstRequest(p, ready, opts, text, facts));
      console.log('  ready. Nothing sent (dry run).');
      outcomes.push('ready');
      continue;
    }
    let done: { id: string | null; url: string | null };
    try {
      done = await send(ready, opts, text, facts);
    } catch (e) {
      outcomes.push('failed');
      const message = e instanceof Error ? e.message : String(e);
      console.log(`  FAILED: ${scrub(message, secrets())}`);
      continue;
    }
    console.log(`  posted: ${done.url ?? `id ${done.id ?? 'not returned'}; the address could not be read back`}`);
    const record: PostRecord = {
      platform: p, recording: facts.sha256, file: path.basename(webmPath), postedAt: new Date().toISOString(), id: done.id, url: done.url,
    };
    try {
      appendFileSync(logPath, postLine(record));
      outcomes.push('posted');
    } catch (e) {
      // The post is real. A log that could not be written is said loudly, with the line to add by hand.
      outcomes.push('posted, not logged');
      console.log(`  POSTED, BUT ${logPath} could not be written (${e instanceof Error ? e.message : String(e)}).`);
      console.log(`  Add this line to it before posting again, or the next run will post a second copy:
  ${postLine(record).trim()}`);
    }
  }
  const end = closing(outcomes, opts.post);
  console.log(`\n${end.line}`);
  return end.exitCode;
}

const invokedDirectly = process.argv[1] !== undefined && /publish\.mts$/.test(process.argv[1]);
if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (e: unknown) => { console.error(scrub(e instanceof Error ? e.stack ?? e.message : String(e), secrets())); process.exitCode = 1; },
  );
}
